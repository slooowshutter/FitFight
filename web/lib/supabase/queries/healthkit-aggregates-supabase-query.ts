import type { Sql } from "postgres";
import { workoutDayMetricValues } from "@/lib/domain/activity/activity-measurements";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { civilDayBounds, civilDayStamp } from "@/lib/scoring/civil-day";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { SETTLED_FINAL_SYNC_DAYS } from "./provider-uploads-supabase-query";
import {
    healthKitAggregateFightSchema,
    healthKitAggregateSourceSchema,
} from "@/lib/types/healthkit/healthkit-aggregate-database";
import type {
    HealthKitAggregateSync,
    HealthKitAggregateSyncResponse,
} from "@/lib/types/healthkit/healthkit-aggregate";
import {
    insertActivityRaw,
    processActivity,
    workoutPayload,
} from "./activity-pipeline-supabase-query";

export async function syncHealthKitAggregates(
    userId: string,
    input: HealthKitAggregateSync,
    database: Sql = createDatabaseClient(),
): Promise<HealthKitAggregateSyncResponse> {
    // A friend-only sync can have no windows. Its rule still identifies a compatible reader.
    const filtered = Boolean(input.step_rule) || input.fight_aggregates.some((aggregate) => aggregate.step_rule);
    const intake = await database.begin("read write", async (sql) => {
        const [sourceRow] = await sql`
            insert into public.data_sources (
                user_id, provider, source_label, connection_route, capabilities,
                status, consent_version, connected_at, last_success_at, complete_through, source_steps_through
            ) values (
                ${userId}, 'apple_health', 'Apple Health', 'healthkit',
                array[
                    'steps','active_energy','resting_energy','walking_running_distance','exercise_minutes',
                    'stand_minutes','stand_hours','flights_climbed','cycling_distance',
                    'swimming_distance','move_time_minutes','wheelchair_distance',
                    'wheelchair_pushes','swimming_strokes','rowing_distance','paddle_distance',
                    'skating_distance','cross_country_ski_distance','downhill_snow_distance',
                    'workout_count','workout_time','walk_run_workout_distance'
                ]::text[],
                'healthy', 1, now(), now(), ${input.complete_through}, ${filtered ? input.complete_through : null}
            )
            on conflict (user_id, provider, connection_route) do update
            set status = 'healthy', revoked_at = null, last_success_at = now(),
                capabilities = excluded.capabilities,
                complete_through = greatest(
                    coalesce(public.data_sources.complete_through, excluded.complete_through),
                    excluded.complete_through
                ),
                source_steps_through = greatest(public.data_sources.source_steps_through, excluded.source_steps_through),
                last_error_code = null
            returning id, complete_through::text as complete_through,
                source_steps_through::text as source_steps_through,
                clock_timestamp()::text as server_now
        `;
        if (!sourceRow) {
            throw new ApiError(
                500,
                ERROR_CODES.db_error,
                "Could not save Apple Health source",
            );
        }
        const source = healthKitAggregateSourceSchema.parse(sourceRow);
        if (
            Date.parse(input.complete_through) > Date.parse(source.server_now)
        ) {
            throw new ApiError(
                400,
                ERROR_CODES.validation,
                "complete_through cannot be in the future",
            );
        }
        const stale = Date.parse(source.complete_through) > Date.parse(input.complete_through);
        if (stale && (!filtered || source.source_steps_through === null ||
            Date.parse(source.source_steps_through) > Date.parse(input.complete_through))) {
            throw new ApiError(
                409,
                ERROR_CODES.conflict,
                "Sync is older than current Apple Health data",
            );
        }

        const fightIds = input.fight_aggregates.map(
            (aggregate) => aggregate.fight_id,
        );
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
                and fight.state in ('live', 'awaiting_final_sync')
                and fight.host_id is distinct from ${userId}
                and not fight.friends
                and not (fight.state = 'awaiting_final_sync' and member.final_steps_complete
                    and fight.ends_at < now() - make_interval(days => ${SETTLED_FINAL_SYNC_DAYS}))
            order by fight.id
            for update of fight, member
        `,
        );
        const submittedFightIds = new Set(fightIds);
        if (
            fights.length !== submittedFightIds.size ||
            fights.some((fight) => !submittedFightIds.has(fight.fight_id))
        ) {
            throw new ApiError(
                400,
                ERROR_CODES.validation,
                "Fight aggregate set does not match sync context",
            );
        }
        const fightsById = new Map(
            fights.map((fight) => [fight.fight_id, fight]),
        );
        const eligible: HealthKitAggregateSync["fight_aggregates"] = [];
        for (const aggregate of input.fight_aggregates) {
            const fight = fightsById.get(aggregate.fight_id);
            const expectedCutoff = fight
                ? Math.min(
                      Date.parse(input.complete_through),
                      Date.parse(fight.ends_at),
                  )
                : Number.NaN;
            if (
                !fight ||
                Date.parse(aggregate.starts_at) !==
                    Date.parse(fight.starts_at) ||
                Date.parse(aggregate.ends_at) !== Date.parse(fight.ends_at) ||
                Date.parse(aggregate.cutoff_at) !== expectedCutoff
            ) {
                throw new ApiError(
                    400,
                    ERROR_CODES.validation,
                    "Fight aggregate does not match sync context",
                );
            }
            // Older phones submit every window but can only score earlier rounds.
            if (fight.source_steps_required !== Boolean(aggregate.step_rule)) {
                if (filtered) {
                    throw new ApiError(400, ERROR_CODES.validation, "Fight step rule does not match sync context");
                }
            } else if (!stale || aggregate.step_rule) {
                eligible.push(aggregate);
            }
            if (aggregate.step_checkpoints) {
                let cursor = Date.parse(fight.starts_at);
                for (const point of aggregate.step_checkpoints) {
                    const day = civilDayStamp(
                        new Date(cursor),
                        fight.time_zone,
                    );
                    const cutoff = Math.min(
                        civilDayBounds(day, fight.time_zone).endsAt.getTime(),
                        expectedCutoff,
                    );
                    if (
                        point.day !== day ||
                        Date.parse(point.cutoff_at) !== cutoff
                    ) {
                        throw new ApiError(
                            400,
                            ERROR_CODES.validation,
                            "Fight checkpoints must cover each Fight day",
                        );
                    }
                    cursor = cutoff;
                }
            }
        }

        for (const day of input.merged_days) {
            const overlapsSubmittedFight = fights.some(
                (fight) =>
                    Date.parse(day.starts_at) <
                        Math.min(
                            Date.parse(fight.ends_at),
                            Date.parse(input.complete_through),
                        ) &&
                    Date.parse(day.ends_at) > Date.parse(fight.starts_at),
            );
            if (!overlapsSubmittedFight) {
                throw new ApiError(
                    400,
                    ERROR_CODES.validation,
                    "Merged day does not overlap a submitted Fight",
                );
            }
        }

        const derivedMetrics: readonly string[] = workoutDayMetricValues;
        const { ids } = await insertActivityRaw(sql, userId, source.id, input.complete_through, [
            ...eligible.map((aggregate) => {
                const zone =
                    fightsById.get(aggregate.fight_id)?.time_zone ??
                    input.time_zone;
                return {
                    record_kind: "total" as const,
                    record_type: "steps",
                    record_key: `fight:${aggregate.fight_id}`,
                    starts_at: aggregate.starts_at,
                    ends_at: aggregate.cutoff_at,
                    time_zone: zone,
                    payload: {
                        fight_id: aggregate.fight_id,
                        starts_at: new Date(aggregate.starts_at).toISOString(),
                        ends_at: new Date(aggregate.ends_at).toISOString(),
                        cutoff_at: new Date(aggregate.cutoff_at).toISOString(),
                        time_zone: zone,
                        steps: aggregate.steps,
                        ...(aggregate.step_rule && { step_rule: aggregate.step_rule }),
                        step_checkpoints: aggregate.step_checkpoints ?? null,
                    },
                };
            }),
            ...[
                ...(stale ? [] : input.merged_days).map((day) => ({
                    metric: "steps",
                    day: day.day,
                    starts_at: day.starts_at,
                    ends_at: day.ends_at,
                    value: day.steps,
                    unit: "steps",
                })),
                // Workout day totals are derived from workout records, never taken from a client sum.
                ...(stale ? [] : input.activity_days ?? []).filter(
                    (day) => !derivedMetrics.includes(day.metric),
                ),
            ].map((day) => ({
                record_kind: "total" as const,
                record_type: day.metric,
                record_key: `day:${day.day}`,
                starts_at: day.starts_at,
                ends_at: day.ends_at,
                time_zone: input.time_zone,
                payload: {
                    metric: day.metric,
                    day: day.day,
                    starts_at: new Date(day.starts_at).toISOString(),
                    ends_at: new Date(day.ends_at).toISOString(),
                    time_zone: input.time_zone,
                    value: day.value,
                    unit: day.unit,
                },
            })),
            // Installed builds send no deletions: a workout missing from their list is not deleted.
            ...(stale ? [] : input.workouts ?? []).map((workout) => ({
                record_kind: "workout" as const,
                record_type: "workout",
                record_key: workout.healthkit_uuid,
                starts_at: workout.started_at,
                ends_at: workout.ended_at,
                time_zone: input.time_zone,
                payload: workoutPayload(workout),
            })),
        ]);
        return { ids, synced: eligible.length, syncedDays: stale ? 0 : input.merged_days.length };
    });

    return {
        complete_through: input.complete_through,
        synced_days: intake.syncedDays,
        synced_fights: intake.synced,
        // The activity import resolves its own backlog; a Steps upload waits only for its readings.
        processing: await processActivity({ userId, rawIds: intake.ids }, database),
    };
}
