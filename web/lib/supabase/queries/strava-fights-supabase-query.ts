import type { Sql, TransactionSql } from "postgres";
import {
    STRAVA_FIGHT_MESSAGES,
    stravaFightAccess,
    stravaMayJoinFights,
} from "@/lib/domain/fights/strava-fight-access";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { scoreStravaActivities } from "@/lib/scoring/strava-score";
import { STRAVA_SHARE_CONSENT_VERSION, stravaSettings } from "@/lib/strava/strava-settings";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    stravaFinalSnapshotRowSchema,
    stravaLatestSnapshotRowSchema,
    stravaScoreActivityRowSchema,
    stravaScoreFightRowSchema,
    stravaScoreMemberRowSchema,
    stravaScoreTargetRowSchema,
    type StravaFightAccess,
} from "@/lib/types/fights/strava-score";
import type {
    StravaScoreScope,
    StravaSettings,
    StravaSharingRequest,
    StravaSharingResponse,
} from "@/lib/types/strava/strava";
import { recalculateFight } from "./recalculate-fight-supabase-query";
import { readStravaConnectionState } from "./strava-supabase-query";

/**
 * The person may start, join or share a Strava Fight now, connected with an activity scope, and agreed
 * to the current sharing words. Returns their Strava source for fight_members.selected_source_id.
 */
export async function requireStravaMember(
    userId: string,
    shareConsentVersion: number | undefined,
    access: StravaFightAccess,
    database: Sql = createDatabaseClient(),
): Promise<string> {
    const state = await readStravaConnectionState(userId, database);
    if (!state || !stravaMayJoinFights(state.handle, access)) {
        throw new ApiError(403, ERROR_CODES.strava_unavailable, STRAVA_FIGHT_MESSAGES.unavailable);
    }
    if (!state.connected || !state.activity_scope || state.source_id === null) {
        throw new ApiError(409, ERROR_CODES.strava_required, STRAVA_FIGHT_MESSAGES.required);
    }
    if (shareConsentVersion !== STRAVA_SHARE_CONSENT_VERSION) {
        throw new ApiError(409, ERROR_CODES.strava_consent_required, STRAVA_FIGHT_MESSAGES.consent);
    }
    return state.source_id;
}

/** The consent log is append-only: the newest row per Fight and person is the current choice. */
export async function appendStravaShareConsent(
    sql: TransactionSql,
    fightId: string,
    userId: string,
    action: "share" | "stop",
): Promise<void> {
    await sql`
        insert into private.strava_share_consents (fight_id, user_id, action, consent_version)
        values (${fightId}, ${userId}, ${action}, ${STRAVA_SHARE_CONSENT_VERSION})
    `;
}

/**
 * Serializes every score write for one person (a webhook and the hourly tick never interleave), then
 * locks the Fight before the member, in the same order as recalculateFight.
 */
async function lockStravaMember(sql: TransactionSql, fightId: string, userId: string) {
    await sql`select pg_advisory_xact_lock(hashtextextended(${`strava-score:${userId}`}, 0))`;
    const [fight] = await sql`
        select id, state::text, starts_at, ends_at, time_zone, metric, metric_aggregation, sport_types,
            effort_distance, manual_activities
        from public.fights where id = ${fightId} and metric_source = 'strava'
        for share
    `;
    const [member] = await sql`
        select state::text, score_state, selected_source_id, finalized_at, final_value::text
        from public.fight_members where fight_id = ${fightId} and user_id = ${userId}
        for update
    `;
    return {
        fight: fight ? stravaScoreFightRowSchema.parse(fight) : null,
        member: member ? stravaScoreMemberRowSchema.parse(member) : null,
    };
}

/**
 * Rescores Strava Fights from private.strava_activities: one Fight, or every live and awaiting Strava
 * Fight of userId whose window contains startDate (all of them when startDate is null). Scores accepted
 * members with score_state 'counting', one transaction per (Fight, member) under
 * pg_advisory_xact_lock(hashtextextended('strava-score:' || user_id, 0)), skips the insert when the
 * input hash is unchanged, updates garmin_sourced, then calls recalculateFight after the commit.
 * Finished Fights in the same scope keep their places: an activity of the final total that stops counting
 * after the result (deleted on Strava, made private or flagged) removes that member's number (plan D11).
 * Returns the Fights it rescored. A user with no Strava Fight returns { fightIds: [] }.
 */
export async function scoreStravaFights(
    scope: StravaScoreScope,
    database: Sql = createDatabaseClient(),
    settings: StravaSettings = stravaSettings(),
    now: Date = new Date(),
): Promise<{ fightIds: string[] }> {
    const targets = stravaScoreTargetRowSchema.array().parse(await database`
        select member.fight_id, member.user_id
        from public.fight_members as member
        join public.fights as fight on fight.id = member.fight_id
        where fight.metric_source = 'strava'
            and fight.state in ('live', 'awaiting_final_sync', 'final')
            and member.state = 'accepted' and member.score_state = 'counting'
            and ${"fightId" in scope
                ? database`fight.id = ${scope.fightId}`
                : database`member.user_id = ${scope.userId} and (${scope.startDate}::timestamptz is null
                    or (fight.starts_at <= ${scope.startDate}::timestamptz
                        and ${scope.startDate}::timestamptz < fight.ends_at))`}
        order by member.user_id, member.fight_id
    `);
    const open = new Set<string>();
    for (const target of targets) {
        const state = await database.begin(async (sql) => {
            const { fight, member } = await lockStravaMember(sql, target.fight_id, target.user_id);
            if (
                !fight || !member || member.state !== "accepted" || member.score_state !== "counting"
                || member.selected_source_id === null
                || !["live", "awaiting_final_sync", "final"].includes(fight.state)
            ) {
                return null;
            }
            const activities = stravaScoreActivityRowSchema.array().parse(await sql`
                select strava_activity_id::text, sport_type, start_date, distance_m::float8 as distance_m,
                    moving_time_s, elapsed_time_s, elevation_gain_m::float8 as elevation_gain_m,
                    calories::float8 as calories, hidden_stats, best_efforts, manual, flagged, visibility, garmin
                from private.strava_activities
                where user_id = ${target.user_id} and source_id = ${member.selected_source_id}
                    and removed_at is null
                    and start_date >= ${fight.starts_at} and start_date < ${fight.ends_at}
                order by start_date, strava_activity_id
            `);
            const score = scoreStravaActivities(fight, activities, now);
            if (fight.state === "final") {
                if (member.finalized_at === null || member.final_value === null) {
                    return null;
                }
                // NOTE: places are frozen after the result. The number is removed exactly when an activity
                // the final total counted stops counting (deleted on Strava, made private, flagged, moved
                // to another sport). A late upload never changes a finished Fight, even when it overlaps a
                // counted activity and so marks it a duplicate.
                const [finalRow] = await sql`
                    select counted_activity_ids::text[] from private.fight_score_snapshots
                    where fight_id = ${fight.id} and user_id = ${target.user_id} and is_final
                        and cutoff_at <= ${fight.ends_at}
                    order by cutoff_at desc, created_at desc, id desc
                    limit 1
                `;
                const counted = finalRow
                    ? stravaFinalSnapshotRowSchema.parse(finalRow).counted_activity_ids ?? []
                    : [];
                const left = counted.some((id) => {
                    const reason = score.reasons.get(id);
                    return reason === undefined || (reason !== null && reason !== "duplicate");
                });
                if (!left) {
                    return null;
                }
                await sql`select set_config('fitfight.allow_score_correction', 'on', true)`;
                await sql`
                    update public.fight_members
                    set score_state = 'removed', current_value = null, final_value = null, garmin_sourced = false
                    where fight_id = ${fight.id} and user_id = ${target.user_id}
                `;
                await sql`
                    update private.fight_participation_records set final_value = null
                    where fight_id = ${fight.id} and user_id = ${target.user_id}
                `;
                return fight.state;
            }
            const [latestRow] = await sql`
                select id, input_hash from private.fight_score_snapshots
                where fight_id = ${fight.id} and user_id = ${target.user_id}
                    and source_id = ${member.selected_source_id}
                order by cutoff_at desc, created_at desc, id desc
                limit 1
            `;
            const latest = latestRow ? stravaLatestSnapshotRowSchema.parse(latestRow) : null;
            if (latest?.input_hash === score.inputHash) {
                await sql`update private.fight_score_snapshots set updated_at = now() where id = ${latest.id}`;
            } else if (score.value !== null || latest !== null) {
                // NOTE: a Longest or Fastest member whose every counted activity left gets a value-0
                // snapshot without checkpoints, which recalculateFight reads as no value. After the end
                // every snapshot shares cutoff_at = ends_at, so a set of activities that comes back (made
                // private, then public again) meets its own older row, which becomes the newest again.
                const counted = [...score.reasons].flatMap(([id, reason]) => (reason === null ? [String(id)] : []));
                await sql`
                    insert into private.fight_score_snapshots (
                        fight_id, user_id, source_id, upload_id, cutoff_at, value, input_hash,
                        calculation_version, is_final, created_at, step_checkpoints, metric_checkpoints,
                        counted_activity_ids
                    ) values (
                        ${fight.id}, ${target.user_id}, ${member.selected_source_id}, null,
                        ${new Date(Math.min(now.getTime(), fight.ends_at.getTime()))}, ${score.value ?? 0},
                        ${score.inputHash}, 1, false, clock_timestamp(), null, ${sql.json(score.checkpoints)},
                        ${sql.array(counted)}::bigint[]
                    )
                    on conflict (fight_id, user_id, cutoff_at, input_hash) do update set created_at = clock_timestamp()
                `;
            }
            await sql`
                update public.fight_members
                set garmin_sourced = ${score.garmin}, last_synced_at = now(), freshness = 'recent'
                where fight_id = ${fight.id} and user_id = ${target.user_id} and finalized_at is null
            `;
            return fight.state;
        });
        if (state === "live" || state === "awaiting_final_sync") {
            open.add(target.fight_id);
        }
    }
    for (const fightId of open) {
        await recalculateFight(fightId, now, database, settings);
    }
    return { fightIds: [...new Set(targets.map((target) => target.fight_id))] };
}

/**
 * After a Strava disconnect (in app, deauthorization on Strava, or a refused refresh): in the user's live
 * and awaiting_final_sync Strava Fights, sets score_state 'disconnected', nulls current_value and rank,
 * sets garmin_sourced false, and recalculates. Finished Fights stay as they are. Keeps every row.
 * Idempotent.
 */
export async function stravaMemberDisconnected(
    userId: string,
    database: Sql = createDatabaseClient(),
    settings: StravaSettings = stravaSettings(),
    now: Date = new Date(),
): Promise<{ fightIds: string[] }> {
    const fights = stravaScoreTargetRowSchema.array().parse(await database`
        select member.fight_id, member.user_id
        from public.fight_members as member
        join public.fights as fight on fight.id = member.fight_id
        where member.user_id = ${userId} and member.state = 'accepted'
            and fight.metric_source = 'strava'
            and fight.state in ('scheduled', 'live', 'awaiting_final_sync')
        order by member.fight_id
    `);
    for (const target of fights) {
        await database.begin(async (sql) => {
            await lockStravaMember(sql, target.fight_id, userId);
            await sql`
                update public.fight_members
                set score_state = 'disconnected', current_value = null, rank = null, garmin_sourced = false
                where fight_id = ${target.fight_id} and user_id = ${userId}
                    and state = 'accepted' and finalized_at is null
            `;
        });
        await recalculateFight(target.fight_id, now, database, settings);
    }
    return { fightIds: fights.map((target) => target.fight_id) };
}

/**
 * After a Strava reconnect that allows activities: in the user's open Strava Fights, a member a disconnect
 * stopped follows their latest choice for that Fight again (Share counts, Stop does not), and those Fights
 * are rescored. Finished Fights stay as they are. Idempotent.
 */
export async function stravaMemberReconnected(
    userId: string,
    database: Sql = createDatabaseClient(),
    settings: StravaSettings = stravaSettings(),
    now: Date = new Date(),
): Promise<{ fightIds: string[] }> {
    const state = await readStravaConnectionState(userId, database);
    if (!state?.connected || !state.activity_scope) {
        return { fightIds: [] };
    }
    const fights = stravaScoreTargetRowSchema.array().parse(await database`
        select member.fight_id, member.user_id
        from public.fight_members as member
        join public.fights as fight on fight.id = member.fight_id
        where member.user_id = ${userId} and member.state = 'accepted' and member.score_state = 'disconnected'
            and member.finalized_at is null and fight.metric_source = 'strava'
            and fight.state in ('scheduled', 'live', 'awaiting_final_sync')
        order by member.fight_id
    `);
    for (const target of fights) {
        await database.begin(async (sql) => {
            await lockStravaMember(sql, target.fight_id, userId);
            await sql`
                update public.fight_members as member
                set score_state = case when (
                    select consent.action from private.strava_share_consents as consent
                    where consent.fight_id = member.fight_id and consent.user_id = member.user_id
                    order by consent.created_at desc, consent.id desc
                    limit 1
                ) = 'share' then 'counting' else 'not_sharing' end
                where fight_id = ${target.fight_id} and user_id = ${userId}
                    and state = 'accepted' and score_state = 'disconnected' and finalized_at is null
            `;
        });
    }
    if (fights.length > 0) {
        await scoreStravaFights({ userId, startDate: null }, database, settings, now);
    }
    return { fightIds: fights.map((target) => target.fight_id) };
}

/**
 * Share and join again, or Stop sharing, in one Strava Fight. Stop keeps the member in the Fight
 * (they still lose) and removes their number and place at once. Every choice is logged.
 */
export async function setStravaSharing(
    userId: string,
    fightId: string,
    input: StravaSharingRequest,
    access: StravaFightAccess = stravaFightAccess(),
    database: Sql = createDatabaseClient(),
    now: Date = new Date(),
): Promise<StravaSharingResponse> {
    await database.begin(async (sql) => {
        const { fight, member } = await lockStravaMember(sql, fightId, userId);
        if (!fight) {
            throw new ApiError(404, ERROR_CODES.not_found, "This Fight has no Strava sharing");
        }
        if (["final", "cancelled"].includes(fight.state)) {
            throw new ApiError(409, ERROR_CODES.conflict, "This Fight is over");
        }
        if (member?.state !== "accepted") {
            throw new ApiError(403, ERROR_CODES.forbidden, "Join this Fight first");
        }
        const sourceId = input.share
            ? await requireStravaMember(userId, input.shareConsentVersion, access, sql)
            : null;
        await appendStravaShareConsent(sql, fightId, userId, input.share ? "share" : "stop");
        await sql`
            update public.fight_members
            set score_state = ${input.share ? "counting" : "not_sharing"},
                selected_source_id = coalesce(${sourceId}::uuid, selected_source_id),
                source_label = case when ${input.share} then 'Strava' else source_label end,
                current_value = case when ${input.share} then current_value end,
                rank = case when ${input.share} then rank end,
                garmin_sourced = ${input.share} and garmin_sourced
            where fight_id = ${fightId} and user_id = ${userId} and finalized_at is null
        `;
    });
    if (input.share) {
        await scoreStravaFights({ fightId }, database, access.settings, now);
    } else {
        await recalculateFight(fightId, now, database, access.settings);
    }
    return { fight_id: fightId, score_state: input.share ? "counting" : "not_sharing" };
}
