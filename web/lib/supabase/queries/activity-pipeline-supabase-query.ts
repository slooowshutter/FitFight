import { createHash } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { ApiError, ERROR_CODES } from "@/lib/http";
import {
    ACTIVITY_RESOLVER_VERSION,
    measurementFromRaw,
    workoutDayMeasurements,
    workoutDayMetricValues,
} from "@/lib/domain/activity/activity-measurements";
import { stepRuleSchema } from "@/lib/types/healthkit/healthkit-aggregate";
import { scoreFight } from "@/lib/scoring/score-fight";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    activityMeasurementSchema,
    activityRawIdSchema,
    claimedActivityRawSchema,
    fightScoreTotalSchema,
    fightTotalPayloadSchema,
    selectedActivityRawSchema,
    type ActivityMeasurement,
    type ActivityRawRecord,
    type ClaimedActivityRaw,
    type FightScoreTotal,
    type JsonValue,
    type SelectedActivityRaw,
} from "@/lib/types/activity/activity-pipeline";
import {
    healthKitTotalMetricValues,
    healthKitSampleMetricValues,
    healthKitAffectedSampleSchema,
    type ActivityProcessing,
    type HealthKitActivityBatch,
    type HealthKitActivityBatchResponse,
} from "@/lib/types/healthkit/healthkit-activity-batch";
import {
    healthKitAggregateFightSchema,
    healthKitAggregateMemberSchema,
} from "@/lib/types/healthkit/healthkit-aggregate-database";
import { skipGraceNotificationsForMember } from "./notification-intents-supabase-query";
import { SETTLED_FINAL_SYNC_DAYS } from "./provider-uploads-supabase-query";
import { GAP_SETTLE_HOURS } from "./recalculate-fight-supabase-query";

const MAX_PROCESSING_ATTEMPTS = 5;

/**
 * Durable intake. Identical content from a retry or a second device is one row. A newer re-read of
 * that content returns it to pending, so a total that goes A, B, then A again selects A.
 * Returns the row for every record, including content that was already stored.
 */
export async function insertActivityRaw(
    sql: Sql | TransactionSql,
    userId: string,
    sourceId: string,
    collectedAt: string,
    records: ActivityRawRecord[],
): Promise<{ received: number; ids: string[] }> {
    if (records.length === 0) {
        return { received: 0, ids: [] };
    }
    const rows = records.map((record) => ({
        ...record,
        payload_hash: createHash("sha256")
            .update(JSON.stringify(record.payload))
            .digest("hex"),
    }));
    // NOTE: Every part of one statement shares a snapshot, so stored rows come from the
    // join and new or refreshed rows come from returning.
    const stored = activityRawIdSchema.array().parse(await sql`
        with incoming as (
            select * from jsonb_to_recordset(${sql.json(rows)}::jsonb) as record (
                record_kind text, record_type text, record_key text, starts_at timestamptz,
                ends_at timestamptz, time_zone text, payload jsonb, payload_hash text
            )
        ), written as (
            insert into private.activity_raw (
                user_id, source_id, record_kind, record_type, record_key, starts_at, ends_at,
                time_zone, payload, payload_hash, collected_at, processing_state, processed_at
            )
            select ${userId}, ${sourceId}, record.record_kind, record.record_type, record.record_key,
                record.starts_at, record.ends_at, record.time_zone, record.payload, record.payload_hash,
                ${collectedAt},
                case when record.record_type = 'step_history' then 'processed' else 'pending' end,
                case when record.record_type = 'step_history' then now() end
            from incoming as record
            on conflict (source_id, record_kind, record_type, record_key, payload_hash) do update
            set collected_at = excluded.collected_at,
                processing_state = excluded.processing_state,
                processed_at = excluded.processed_at,
                processing_attempts = 0,
                processing_error = null,
                lease_expires_at = null
            where private.activity_raw.collected_at < excluded.collected_at
            returning id
        )
        select id from written
        union
        select raw.id from private.activity_raw as raw
        join incoming as record on raw.source_id = ${sourceId} and raw.record_type = record.record_type
            and raw.record_key = record.record_key and raw.record_kind = record.record_kind
            and raw.payload_hash = record.payload_hash
    `);
    return { received: records.length, ids: stored.map((row) => row.id) };
}

export async function receiveHealthKitActivity(
    userId: string,
    input: HealthKitActivityBatch,
    database: Sql = createDatabaseClient(),
): Promise<HealthKitActivityBatchResponse> {
    const intake = await database.begin("read write", async (sql) => {
        const [source] = await sql<{ id: string; server_now: string }[]>`
            insert into public.data_sources (
                user_id, provider, source_label, connection_route, capabilities,
                status, consent_version, connected_at, last_success_at
            ) values (
                ${userId}, 'apple_health', 'Apple Health', 'healthkit',
                ${sql.array([...new Set([...healthKitTotalMetricValues,
                    ...healthKitSampleMetricValues, ...workoutDayMetricValues])])}::text[],
                'healthy', 1, now(), now()
            )
            on conflict (user_id, provider, connection_route) do update
            set status = 'healthy', revoked_at = null, last_success_at = now(),
                last_error_code = null
            returning id, clock_timestamp()::text as server_now
        `;
        // NOTE: the phone stamps collection with the API server clock; allow small skew from Postgres.
        if (
            Date.parse(input.collected_at) >
            Date.parse(source.server_now) + 60_000
        ) {
            throw new ApiError(
                400,
                ERROR_CODES.validation,
                "collected_at cannot be in the future",
            );
        }
        const affectedSamples = input.deleted_samples.length === 0 ? [] :
            healthKitAffectedSampleSchema.array().parse(await sql`
                select distinct on (raw.record_type, raw.record_key)
                    raw.record_type as metric, raw.starts_at::text as starts_at,
                    raw.ends_at::text as ends_at
                from private.activity_raw as raw
                join unnest(
                    ${sql.array(input.deleted_samples.map((sample) => sample.metric))}::text[],
                    ${sql.array(input.deleted_samples.map((sample) => sample.healthkit_uuid))}::text[]
                ) as wanted (metric, healthkit_uuid)
                    on wanted.metric = raw.record_type and wanted.healthkit_uuid = raw.record_key
                where raw.source_id = ${source.id} and raw.record_kind = 'sample'
                order by raw.record_type, raw.record_key, raw.collected_at desc
            `);
        const days: ActivityRawRecord[] = [];
        for (const total of input.totals) {
            const day = {
                record_kind: "total" as const,
                record_type: total.metric,
                record_key: `day:${total.day}`,
                starts_at: total.starts_at,
                ends_at: total.ends_at,
                time_zone: input.time_zone,
                payload: {
                    metric: total.metric,
                    day: total.day,
                    starts_at: new Date(total.starts_at).toISOString(),
                    ends_at: new Date(total.ends_at).toISOString(),
                    time_zone: input.time_zone,
                    value: total.value,
                    unit: total.unit,
                },
            };
            days.push(day);
            // Separate identities keep a legacy daily refresh from replacing a scored day.
            if (total.apple_steps !== undefined) {
                days.push({
                    ...day,
                    record_type: "apple_steps",
                    payload: { ...day.payload, metric: "apple_steps", value: total.apple_steps },
                });
            }
        }
        const { received } = await insertActivityRaw(sql, userId, source.id, input.collected_at, [
            ...days,
            // History is private evidence. It never enters the measurement or scoring queue.
            ...(input.step_history ?? []).map((page) => ({
                record_kind: "total" as const,
                record_type: "step_history",
                record_key: `history:${page.day}:${page.part}`,
                starts_at: page.starts_at,
                ends_at: page.ends_at,
                time_zone: input.time_zone,
                payload: page,
            })),
            ...input.workouts.map((workout) => ({
                record_kind: "workout" as const,
                record_type: "workout",
                record_key: workout.healthkit_uuid,
                starts_at: workout.started_at,
                ends_at: workout.ended_at,
                time_zone: input.time_zone,
                payload: workoutPayload(workout),
            })),
            ...input.samples.map((sample) => ({
                record_kind: "sample" as const,
                record_type: sample.metric,
                record_key: sample.healthkit_uuid,
                starts_at: sample.started_at,
                ends_at: sample.ended_at,
                time_zone: input.time_zone,
                payload: {
                    healthkit_uuid: sample.healthkit_uuid,
                    metric: sample.metric,
                    started_at: new Date(sample.started_at).toISOString(),
                    ended_at: new Date(sample.ended_at).toISOString(),
                    value: sample.value,
                    unit: sample.unit,
                    source_bundle_id: sample.source_bundle_id,
                    source_name: sample.source_name,
                    source_version: sample.source_version ?? null,
                    device_model: sample.device_model ?? null,
                    external_uuid: sample.external_uuid ?? null,
                    sync_identifier: sample.sync_identifier ?? null,
                    sync_version: sample.sync_version ?? null,
                },
            })),
            ...input.deleted_samples.map((sample) => ({
                record_kind: "deletion" as const,
                record_type: sample.metric,
                record_key: sample.healthkit_uuid,
                starts_at: null,
                ends_at: null,
                time_zone: input.time_zone,
                payload: sample,
            })),
            ...input.deleted_workouts.map((id) => ({
                record_kind: "deletion" as const,
                record_type: "workout",
                record_key: id,
                starts_at: null,
                ends_at: null,
                time_zone: input.time_zone,
                payload: { healthkit_uuid: id },
            })),
        ]);
        return {
            received: received - days.length + input.totals.length,
            affectedSamples,
        };
    });
    if (intake.received === input.step_history?.length) {
        return { received: intake.received, processing: "processed" };
    }
    const processing = await processActivity({ userId }, database);
    return intake.affectedSamples.length > 0
        ? { received: intake.received, processing,
            affected_samples: intake.affectedSamples.map((sample) => ({
                metric: sample.metric,
                starts_at: new Date(sample.starts_at).toISOString(),
                ends_at: new Date(sample.ends_at).toISOString(),
            })) }
        : { received: intake.received, processing };
}

/** Normalized workout content, so the same workout hashes equally from every client. */
export function workoutPayload(
    workout: HealthKitActivityBatch["workouts"][number],
): Record<string, JsonValue> {
    return {
        healthkit_uuid: workout.healthkit_uuid,
        started_at: new Date(workout.started_at).toISOString(),
        ended_at: new Date(workout.ended_at).toISOString(),
        activity_type: workout.activity_type,
        duration_seconds: workout.duration_seconds,
        active_minutes: workout.active_minutes ?? null,
        distance_m: workout.distance_m ?? null,
        energy_kcal: workout.energy_kcal ?? null,
        effort: workout.effort ?? null,
    };
}

/**
 * Resolve received activity in bounded batches. Claimed rows carry a lease, so work interrupted by a
 * crash or timeout is claimed again later. Fight totals resolve in their own transaction first, so
 * a failure in other activity never blocks standings. Raw IDs limit the claim, and the status, to
 * one upload's rows.
 */
export async function processActivity(
    options: { userId?: string; rawIds?: string[]; limit?: number; budgetMs?: number } = {},
    database: Sql = createDatabaseClient(),
): Promise<ActivityProcessing> {
    const limit = options.limit ?? 5_000;
    const startedAt = Date.now();
    const userId = options.userId ?? null;
    const rawIds = options.rawIds ? database.array(options.rawIds) : null;
    let failed = false;
    for (;;) {
        const claimed = claimedActivityRawSchema.array().parse(
            await database`
                update private.activity_raw as raw
                set processing_state = 'processing',
                    processing_attempts = raw.processing_attempts + 1,
                    lease_expires_at = now() + interval '5 minutes'
                where raw.id in (
                    select candidate.id
                    from private.activity_raw as candidate
                    where candidate.processing_state <> 'processed'
                        and (candidate.processing_state <> 'processing'
                            or candidate.lease_expires_at < now())
                        and (candidate.processing_state <> 'failed'
                            or candidate.processing_attempts < ${MAX_PROCESSING_ATTEMPTS})
                        -- WHOOP rows are stored raw and wait for their own cleaner; this resolver reads Apple Health.
                        and not starts_with(candidate.record_type, 'whoop_')
                        and (${userId}::uuid is null or candidate.user_id = ${userId}::uuid)
                        and (${rawIds}::uuid[] is null or candidate.id = any(${rawIds}::uuid[]))
                    order by candidate.received_at, candidate.id
                    limit ${limit}
                    for update skip locked
                )
                returning raw.id, raw.user_id, raw.source_id, raw.record_kind,
                    raw.record_type, raw.record_key
            `,
        );
        const bySource = new Map<string, ClaimedActivityRaw[]>();
        for (const row of claimed) {
            bySource.set(row.source_id, [
                ...(bySource.get(row.source_id) ?? []),
                row,
            ]);
        }
        for (const rows of bySource.values()) {
            const fights = rows.filter((row) =>
                row.record_key.startsWith("fight:"),
            );
            const others = rows.filter(
                (row) => !row.record_key.startsWith("fight:"),
            );
            for (const group of [fights, others]) {
                if (group.length === 0) {
                    continue;
                }
                try {
                    await database.begin("read write", (sql) =>
                        resolveActivity(sql, group),
                    );
                } catch (error) {
                    failed = true;
                    console.error(
                        "fitfight_activity_processing_failed",
                        error instanceof Error ? error.name : "unknown",
                    );
                    await database`
                        update private.activity_raw
                        set processing_state = 'failed',
                            processing_error = ${error instanceof Error ? error.message.slice(0, 500) : "unknown"},
                            lease_expires_at = null
                        where id = any(${database.array(group.map((row) => row.id))}::uuid[])
                            and processing_state = 'processing'
                    `;
                }
            }
        }
        if (
            claimed.length < limit ||
            Date.now() - startedAt >= (options.budgetMs ?? 0)
        ) {
            break;
        }
    }
    if (failed || userId === null) {
        return failed ? "pending" : "processed";
    }
    // Rows that exhausted their retries are never claimed again, so they cannot keep the status pending.
    const [remaining] = await database<{ count: number }[]>`
        select count(*)::integer as count
        from private.activity_raw
        where user_id = ${userId}
            and (${rawIds}::uuid[] is null or id = any(${rawIds}::uuid[]))
            and not starts_with(record_type, 'whoop_')
            and processing_state <> 'processed'
            and (processing_state <> 'failed'
                or processing_attempts < ${MAX_PROCESSING_ATTEMPTS})
    `;
    return remaining.count === 0 ? "processed" : "pending";
}

async function resolveActivity(
    sql: TransactionSql,
    claimed: ClaimedActivityRaw[],
): Promise<void> {
    const { user_id: userId, source_id: sourceId } = claimed[0];
    // One resolver per source at a time: a later-committed stale choice cannot overwrite a newer one.
    await sql`select pg_advisory_xact_lock(hashtextextended(${`fitfight_activity:${sourceId}`}, 0))`;
    const identities = [
        ...new Map(
            claimed.map((row) => [
                `${row.record_type}\n${row.record_key}`,
                row,
            ]),
        ).values(),
    ];
    // A deletion outranks every version (HealthKit never reuses a UUID, so no replay resurrects it).
    // Otherwise the reading that covers the most time wins, then the newest collection.
    const selected = selectedActivityRawSchema.array().parse(
        await sql`
            select distinct on (raw.record_type, raw.record_key)
                raw.id, raw.record_kind, raw.record_type, raw.record_key, raw.time_zone,
                raw.payload, raw.payload_hash, raw.collected_at::text as collected_at
            from private.activity_raw as raw
            join unnest(
                ${sql.array(identities.map((row) => row.record_type))}::text[],
                ${sql.array(identities.map((row) => row.record_key))}::text[]
            ) as wanted (record_type, record_key)
                on wanted.record_type = raw.record_type and wanted.record_key = raw.record_key
            where raw.source_id = ${sourceId}
            order by raw.record_type, raw.record_key, (raw.record_kind = 'deletion') desc,
                raw.ends_at desc nulls last, raw.collected_at desc, raw.received_at desc, raw.id desc
        `,
    );
    const measurements = selected.flatMap(measurementFromRaw);
    const sampleIds = selected.filter((raw) => raw.record_kind === "sample" ||
        (raw.record_kind === "deletion" && raw.record_type !== "workout"));
    if (sampleIds.length > 0) {
        await sql`
            delete from private.activity_metrics as current
            using unnest(
                ${sql.array(sampleIds.map((raw) => raw.record_type))}::text[],
                ${sql.array(sampleIds.map((raw) => raw.record_key))}::text[]
            ) as selected_sample (metric, healthkit_uuid)
            where current.source_id = ${sourceId} and current.scope = 'sample'
                and current.metric = selected_sample.metric
                and current.scope_key = selected_sample.healthkit_uuid
                and not exists (
                    select 1 from jsonb_to_recordset(${sql.json(measurements)}::jsonb)
                        as incoming (scope text, scope_key text, metric text)
                    where incoming.scope = 'sample'
                        and incoming.scope_key = current.scope_key
                        and incoming.metric = current.metric
                )
        `;
    }
    const workoutKeys = selected
        .filter((raw) => raw.record_type === "workout")
        .map((raw) => raw.record_key);
    const previousWorkoutDays = workoutKeys.length
        ? (
              await sql<{ day: string }[]>`
                  select day::text as day from private.activity_metrics
                  where source_id = ${sourceId} and scope = 'workout'
                      and scope_key = any(${sql.array(workoutKeys)}::text[])
              `
          ).map((row) => row.day)
        : [];

    if (workoutKeys.length > 0) {
        await sql`
            delete from private.activity_metrics as current
            where current.source_id = ${sourceId} and current.scope = 'workout'
                and current.scope_key = any(${sql.array(workoutKeys)}::text[])
                and not exists (
                    select 1
                    from jsonb_to_recordset(${sql.json(measurements)}::jsonb) as incoming (
                        scope text, scope_key text, metric text
                    )
                    where incoming.scope = 'workout'
                        and incoming.scope_key = current.scope_key
                        and incoming.metric = current.metric
                )
        `;
    }
    await saveMeasurements(sql, userId, sourceId, measurements);
    const workoutDays = [
        ...new Set([
            ...previousWorkoutDays,
            ...measurements
                .filter((measurement) => measurement.scope === "workout")
                .map((measurement) => measurement.day as string),
        ]),
    ];
    if (workoutDays.length > 0) {
        const dayWorkouts = activityMeasurementSchema.array().parse(
            await sql`
                select scope, scope_key, metric, starts_at::text, ends_at::text,
                    observed_through::text, day::text, time_zone, fight_id, value::float8 as value,
                    unit, details, input_ids::text[] as input_ids
                from private.activity_metrics
                where source_id = ${sourceId} and scope = 'workout'
                    and day = any(${sql.array(workoutDays)}::date[])
                order by starts_at, scope_key
            `,
        );
        const derived = workoutDayMeasurements(dayWorkouts, new Date());
        await sql`
            delete from private.activity_metrics
            where user_id = ${userId} and source_id = ${sourceId} and scope = 'day'
                and metric = any(${sql.array([...workoutDayMetricValues])}::text[])
                and day = any(${sql.array(workoutDays)}::date[])
                and not ((metric, scope_key) in (
                    select * from unnest(
                        ${sql.array(derived.map((measurement) => measurement.metric))}::text[],
                        ${sql.array(derived.map((measurement) => measurement.scope_key))}::text[]
                    )
                ))
        `;
        await saveMeasurements(sql, userId, sourceId, derived);
    }

    const fightReadings = selected.filter((raw) =>
        raw.record_key.startsWith("fight:"),
    );
    if (fightReadings.length > 0) {
        await publishFightScores(sql, userId, sourceId, fightReadings.map((raw) => ({
            ...fightTotalPayloadSchema.parse(raw.payload),
            // A later re-read that returns to an earlier total becomes the newest revision again.
            input_hash: createHash("sha256")
                .update(`${raw.payload_hash}:${raw.collected_at}`)
                .digest("hex"),
        })));
    }
    const refreshed = ["steps", "apple_steps"].filter((metric) =>
        measurements.some((measurement) => measurement.scope === "day" && measurement.metric === metric),
    );
    if (refreshed.length > 0) {
        // A friend round can start before its member ever synced; their first day Steps give it a source.
        await sql`
            update public.fight_members as member
            set selected_source_id = ${sourceId}, source_label = 'Apple Health'
            from public.fights as fight
            where fight.id = member.fight_id and fight.friends
                and fight.state in ('live', 'awaiting_final_sync')
                and member.user_id = ${userId} and member.state = 'accepted'
                and member.selected_source_id is null
        `;
        await publishCivilDayScores(sql, userId, sourceId, null, refreshed);
    }
    await mirrorLegacyStepDays(sql, userId, sourceId, selected);

    await sql`
        update private.activity_raw
        set processing_state = 'processed',
            processing_version = ${ACTIVITY_RESOLVER_VERSION},
            processing_error = null,
            lease_expires_at = null,
            processed_at = now()
        where id = any(${sql.array(claimed.map((row) => row.id))}::uuid[])
            and processing_state = 'processing'
    `;
}

async function saveMeasurements(
    sql: TransactionSql,
    userId: string,
    sourceId: string,
    measurements: ActivityMeasurement[],
): Promise<void> {
    if (measurements.length === 0) {
        return;
    }
    await sql`
        insert into private.activity_metrics (
            user_id, source_id, scope, scope_key, metric, starts_at, ends_at, observed_through,
            day, time_zone, fight_id, value, unit, details, input_ids, calculation_version
        )
        select ${userId}, ${sourceId}, measurement.scope, measurement.scope_key,
            measurement.metric, measurement.starts_at, measurement.ends_at,
            measurement.observed_through, measurement.day, measurement.time_zone,
            measurement.fight_id, measurement.value, measurement.unit, measurement.details,
            measurement.input_ids, ${ACTIVITY_RESOLVER_VERSION}
        from jsonb_to_recordset(${sql.json(measurements)}::jsonb) as measurement (
            scope text, scope_key text, metric text, starts_at timestamptz, ends_at timestamptz,
            observed_through timestamptz, day date, time_zone text, fight_id uuid, value numeric,
            unit text, details jsonb, input_ids uuid[]
        )
        on conflict (source_id, scope, scope_key, metric) do update
        set starts_at = excluded.starts_at,
            ends_at = excluded.ends_at,
            observed_through = excluded.observed_through,
            day = excluded.day,
            time_zone = excluded.time_zone,
            fight_id = excluded.fight_id,
            value = excluded.value,
            unit = excluded.unit,
            details = excluded.details,
            input_ids = excluded.input_ids,
            calculation_version = excluded.calculation_version
        where (
            private.activity_metrics.starts_at, private.activity_metrics.ends_at,
            private.activity_metrics.observed_through, private.activity_metrics.day,
            private.activity_metrics.time_zone, private.activity_metrics.value,
            private.activity_metrics.unit, private.activity_metrics.details,
            private.activity_metrics.input_ids, private.activity_metrics.calculation_version
        ) is distinct from (
            excluded.starts_at, excluded.ends_at, excluded.observed_through, excluded.day,
            excluded.time_zone, excluded.value, excluded.unit, excluded.details,
            excluded.input_ids, excluded.calculation_version
        )
    `;
}

/**
 * A founder fight's host and both members of a friend round never upload a window total. Their
 * score is the sum of their stored daily Steps for the round's dates, published through the same
 * path as a phone upload. Dates, not instants, so each person's own local days count and a day
 * still counts while the phone is in another zone; the round is complete once its last date is.
 */
export async function publishCivilDayScores(
    sql: TransactionSql,
    userId: string,
    sourceId: string,
    fightId: string | null = null,
    refreshed: string[] = ["steps", "apple_steps"],
): Promise<void> {
    const totals = fightScoreTotalSchema.array().parse(await sql`
        with days as (
            select fight.id as fight_id, day.metric, day.day, day.value, day.observed_through, day.updated_at,
                least(day.ends_at, day.observed_through, fight.ends_at) as cutoff_at,
                day.day = (fight.ends_at at time zone fight.time_zone)::date - 1
                    and day.observed_through >= day.ends_at as completes_round,
                sum(day.value) over (partition by fight.id order by day.day)::bigint as steps
            from public.fights as fight
            join public.fight_members as member
                on member.fight_id = fight.id and member.user_id = ${userId}
            join private.activity_metrics as day
                on day.source_id = member.selected_source_id and day.scope = 'day'
                and day.metric = any(${sql.array(refreshed)}::text[])
                and day.metric = case when fight.starts_at >= (select created_at from private.step_scoring_release)
                    then 'apple_steps' else 'steps' end
                and day.day >= (fight.starts_at at time zone fight.time_zone)::date
                and day.day < (fight.ends_at at time zone fight.time_zone)::date
            where (fight.host_id = ${userId} or fight.friends)
                and fight.state in ('live', 'awaiting_final_sync')
                and member.state = 'accepted'
                and member.finalized_at is null
                and member.selected_source_id = ${sourceId}
                and (${fightId}::uuid is null or fight.id = ${fightId}::uuid)
                and not (fight.state = 'awaiting_final_sync' and member.final_steps_complete
                    and fight.ends_at < now() - make_interval(days => ${SETTLED_FINAL_SYNC_DAYS})
                    -- Within the hold, a history import may still be sending the rest of the round.
                    and not exists (
                        select 1 from private.fight_score_snapshots as recent
                        where recent.fight_id = fight.id and recent.user_id = member.user_id
                            and recent.created_at > now() - make_interval(hours => ${GAP_SETTLE_HOURS})
                    ))
        )
        select fight.id as fight_id, fight.starts_at::text as starts_at, fight.ends_at::text as ends_at,
            case when days.metric = 'apple_steps' then ${stepRuleSchema.value}::text end as step_rule,
            -- Only a fully observed last date completes the round. A phone west of the round's zone
            -- passes ends_at before its own last day ends, so an incomplete cutoff stays below it.
            -- A date without Steps stores no day, so a stored later date also proves the last one ended.
            (case when bool_or(days.completes_round) or exists (
                    select 1 from private.activity_metrics as later
                    where later.source_id = ${sourceId} and later.scope = 'day' and later.metric = days.metric
                        and later.day >= (fight.ends_at at time zone fight.time_zone)::date
                ) then fight.ends_at
                else least(fight.ends_at - interval '1 millisecond', max(days.observed_through)) end)::text as cutoff_at,
            max(days.steps)::integer as steps,
            jsonb_agg(jsonb_build_object(
                'day', days.day::text, 'cutoff_at', days.cutoff_at, 'steps', days.steps
            ) order by days.day) as step_checkpoints,
            encode(sha256(convert_to(string_agg(
                concat_ws(':', days.day, days.value, days.observed_through, days.updated_at),
                ',' order by days.day), 'UTF8')), 'hex') as input_hash
        from days
        join public.fights as fight on fight.id = days.fight_id
        group by fight.id, days.metric
    `);
    if (totals.length > 0) {
        await publishFightScores(sql, userId, sourceId, totals);
    }
}

/**
 * Publish exact-window totals as the member's newest score revisions, then rescore.
 * Final or changed Fights are skipped: their frozen result follows the finalization policy.
 */
async function publishFightScores(
    sql: TransactionSql,
    userId: string,
    sourceId: string,
    totals: FightScoreTotal[],
): Promise<void> {
    const fights = healthKitAggregateFightSchema.array().parse(
        await sql`
            select fight.id as fight_id, fight.starts_at::text as starts_at,
                fight.ends_at::text as ends_at, fight.time_zone,
                exists (select 1 from private.step_scoring_release where created_at <= fight.starts_at)
                    as source_steps_required,
                fight.outcome_rule::text as outcome_rule,
                fight.stake_minor,
                fight.default_goal_value::text as default_goal_value
            from public.fights as fight
            join public.fight_members as member on member.fight_id = fight.id
            where member.user_id = ${userId}
                and member.state = 'accepted'
                and member.finalized_at is null
                and fight.state in ('live', 'awaiting_final_sync')
                and fight.id = any(${sql.array(totals.map((total) => total.fight_id))}::uuid[])
            order by fight.id
            for update of fight, member
        `,
    );
    const snapshots = totals.flatMap((total) => {
        const fight = fights.find((row) => row.fight_id === total.fight_id);
        if (
            !fight ||
            fight.source_steps_required !== Boolean(total.step_rule) ||
            Date.parse(fight.starts_at) !== Date.parse(total.starts_at) ||
            Date.parse(fight.ends_at) !== Date.parse(total.ends_at)
        ) {
            return [];
        }
        return [
            {
                fight_id: total.fight_id,
                cutoff_at: total.cutoff_at,
                value: total.steps,
                step_checkpoints: total.step_checkpoints,
                input_hash: total.input_hash,
                final_steps_complete:
                    Date.parse(total.cutoff_at) >= Date.parse(fight.ends_at),
            },
        ];
    });
    if (snapshots.length === 0) {
        return;
    }
    const fightIds = snapshots.map((snapshot) => snapshot.fight_id);
    await sql`
        insert into private.fight_score_snapshots (
            fight_id, user_id, source_id, cutoff_at, value,
            input_hash, calculation_version, is_final, created_at, step_checkpoints
        )
        select snapshot.fight_id, ${userId}, ${sourceId}, snapshot.cutoff_at,
            snapshot.value, snapshot.input_hash, 1, false, clock_timestamp(), snapshot.step_checkpoints
        from jsonb_to_recordset(${sql.json(snapshots)}::jsonb) as snapshot (
            fight_id uuid, cutoff_at timestamptz, value numeric, input_hash text, step_checkpoints jsonb
        )
        on conflict (fight_id, user_id, cutoff_at, input_hash) do nothing
    `;
    // A separate statement sees the inserted snapshots, including replayed/corrected totals.
    await sql`
        with latest as (
            select distinct on (fight_id) fight_id, value
            from private.fight_score_snapshots
            where fight_id = any(${sql.array(fightIds)}::uuid[])
                and user_id = ${userId}
                and source_id = ${sourceId}
            order by fight_id, cutoff_at desc, created_at desc, id desc
        )
        update public.fight_members as member
        set current_value = latest.value,
            selected_source_id = ${sourceId},
            source_label = 'Apple Health',
            freshness = 'recent',
            last_synced_at = now(),
            final_steps_complete = member.final_steps_complete or snapshot.final_steps_complete,
            input_revision = case
                when member.current_value is distinct from latest.value
                    or member.selected_source_id is distinct from ${sourceId}
                    or member.source_label is distinct from 'Apple Health'
                    or member.freshness is distinct from 'recent'
                then coalesce(member.input_revision, 0) + 1
                else member.input_revision
            end
        from latest
        join jsonb_to_recordset(${sql.json(snapshots)}::jsonb) as snapshot (
            fight_id uuid, final_steps_complete boolean
        ) on snapshot.fight_id = latest.fight_id
        where member.fight_id = latest.fight_id
            and member.user_id = ${userId}
            and member.state = 'accepted'
            and member.finalized_at is null
    `;
    for (const snapshot of snapshots) {
        if (snapshot.final_steps_complete) {
            await skipGraceNotificationsForMember(sql, snapshot.fight_id, userId);
        }
    }
    const members = healthKitAggregateMemberSchema.array().parse(
        await sql`
            select fight_id, user_id, current_value::text, final_value::text, personal_target::text
            from public.fight_members
            where fight_id = any(${sql.array(fightIds)}::uuid[]) and state = 'accepted'
            order by fight_id, user_id
            for update
        `,
    );
    const scores = fights
        .filter((fight) => fightIds.includes(fight.fight_id))
        .flatMap((fight) =>
            scoreFight({
                outcomeRule: fight.outcome_rule,
                stakeMinor: fight.stake_minor,
                defaultGoalValue: fight.default_goal_value,
                members: members
                    .filter((member) => member.fight_id === fight.fight_id)
                    .map((member) => ({
                        userId: member.user_id,
                        value: member.current_value ?? member.final_value ?? 0,
                        personalTarget: member.personal_target,
                    })),
            }).map((score) => ({
                fight_id: fight.fight_id,
                user_id: score.userId,
                rank: score.rank,
                outcome_minor: score.outcomeMinor,
            })),
        );
    if (scores.length > 0) {
        await sql`
            update public.fight_members as member
            set rank = score.rank, outcome_minor = score.outcome_minor
            from jsonb_to_recordset(${sql.json(scores)}::jsonb) as score (
                fight_id uuid, user_id uuid, rank integer, outcome_minor integer
            )
            where member.fight_id = score.fight_id
                and member.user_id = score.user_id
                and member.finalized_at is null
        `;
    }
}

/**
 * Installed builds before the checkpoint charts read calendar Steps for Fight days from step_days.
 * Keep that mirror, including its day freeze, for Steps days inside the user's open Fights.
 */
async function mirrorLegacyStepDays(
    sql: TransactionSql,
    userId: string,
    sourceId: string,
    selected: SelectedActivityRaw[],
): Promise<void> {
    const days = selected.flatMap((raw) => {
        const measurement =
            raw.record_type === "steps" && raw.record_key.startsWith("day:")
                ? measurementFromRaw(raw)[0]
                : null;
        return measurement?.time_zone
            ? [
                  {
                      day: measurement.day,
                      time_zone: measurement.time_zone,
                      starts_at: measurement.starts_at,
                      observed_through: measurement.observed_through,
                      value: measurement.value,
                      input_hash: raw.payload_hash,
                      finalized_at:
                          Date.parse(measurement.observed_through) >=
                          Date.parse(measurement.ends_at)
                              ? raw.collected_at
                              : null,
                  },
              ]
            : [];
    });
    if (days.length === 0) {
        return;
    }
    const mirrored = await sql<{ day: string }[]>`
        insert into public.metric_days (
            user_id, source_id, metric, day, time_zone, value, unit, input_hash,
            normalization_version, calculation_version, finalized_at
        )
        select ${userId}, ${sourceId}, 'steps', day.day, day.time_zone, day.value, 'steps',
            day.input_hash, 1, 1, day.finalized_at
        from jsonb_to_recordset(${sql.json(days)}::jsonb) as day (
            day date, time_zone text, starts_at timestamptz, observed_through timestamptz,
            value numeric, input_hash text, finalized_at timestamptz
        )
        where exists (
            select 1
            from public.fights as fight
            join public.fight_members as member on member.fight_id = fight.id
            where member.user_id = ${userId}
                and member.state = 'accepted'
                and fight.state in ('live', 'awaiting_final_sync')
                and day.starts_at < fight.ends_at
                and day.observed_through > fight.starts_at
        )
        on conflict (user_id, source_id, metric, day) do update
        set value = excluded.value,
            time_zone = excluded.time_zone,
            input_hash = excluded.input_hash,
            normalization_version = excluded.normalization_version,
            calculation_version = excluded.calculation_version,
            finalized_at = case
                when public.metric_days.finalized_at is not null then public.metric_days.finalized_at
                else excluded.finalized_at
            end,
            updated_at = now()
        where public.metric_days.finalized_at is null
        returning day::text as day
    `;
    if (mirrored.length === 0) {
        return;
    }
    await sql`
        insert into public.step_days (user_id, day, steps, updated_at)
        select user_id, day, value::integer, updated_at
        from public.metric_days
        where user_id = ${userId}
            and source_id = ${sourceId}
            and metric = 'steps'
            and day = any(${sql.array(mirrored.map((row) => row.day))}::date[])
        on conflict (user_id, day) do update
        set steps = excluded.steps, updated_at = excluded.updated_at
    `;
}
