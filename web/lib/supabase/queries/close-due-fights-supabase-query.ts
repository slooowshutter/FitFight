import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
import { fightNeedsCloserTick } from "@/lib/scoring/fight-clock";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    fightMaintenanceCandidateSchema,
    userFightMaintenanceSchema,
    type FightMaintenanceCandidate,
} from "@/lib/types/fights/fight-snapshot";
import {
    mintDueRecurringFights,
    mintNextRecurringFight,
} from "./mint-recurring-fight-supabase-query";
import { processNotificationOutbox } from "./process-notification-outbox-supabase-query";
import { enqueueScheduledNotifications } from "./scheduled-notifications-supabase-query";
import { GAP_SETTLE_HOURS, recalculateFight } from "./recalculate-fight-supabase-query";

const BATCH = 25;

/**
 * When an awaiting Fight can finalize: now if no missing final sync can change a rank (Steps only go
 * up, so only a lone missing leader may still be missing), else at its deadline, else never.
 * recalculateFight decides; this keeps Fights still waiting for someone out of every tick.
 * A member scored from daily Steps with round dates missing holds it until GAP_SETTLE_HOURS after their
 * latest snapshot, picked as recalculateFight picks it. A held lone leader waits too: a harmless delay.
 */
function awaitingDueAt(database: Sql) {
    return database`case
        when (
            select count(*) > 0 and (
                count(*) filter (where not racer.final_steps_complete) = 0
                or (fight.outcome_rule = 'highest_total' and count(*) > 1
                    and count(*) filter (where not racer.final_steps_complete) = 1
                    and max(coalesce(racer.current_value, 0)) filter (where not racer.final_steps_complete)
                        > max(coalesce(racer.current_value, 0)) filter (where racer.final_steps_complete))
            )
            from public.fight_members as racer
            where racer.fight_id = fight.id and racer.state = 'accepted'
        ) then least(
            greatest(fight.ends_at, (
                select max(snapshot.created_at) + make_interval(hours => ${GAP_SETTLE_HOURS})
                from public.fight_members as racer
                cross join lateral (
                    select latest.cutoff_at, latest.created_at, latest.step_checkpoints
                    from private.fight_score_snapshots as latest
                    where latest.fight_id = fight.id and latest.user_id = racer.user_id
                        and latest.source_id = racer.selected_source_id and latest.cutoff_at <= fight.ends_at
                    order by latest.cutoff_at desc, latest.created_at desc, latest.id desc
                    limit 1
                ) as snapshot
                where racer.fight_id = fight.id and racer.state = 'accepted'
                    and snapshot.cutoff_at = fight.ends_at
                    and case when fight.friends or racer.user_id = fight.host_id then
                        jsonb_array_length(snapshot.step_checkpoints)
                            < (fight.ends_at at time zone fight.time_zone)::date
                                - (fight.starts_at at time zone fight.time_zone)::date
                        else false end
            )),
            case when fight.closes_after_grace
                then fight.ends_at + fight.final_sync_grace_seconds * interval '1 second' end
        )
        when fight.closes_after_grace then fight.ends_at + fight.final_sync_grace_seconds * interval '1 second'
    end`;
}
/** The cron route allows 60 s and first spends up to 20 s on received activity. */
const CLOSE_BUDGET_MS = 30_000;

export type CloseDueResult = {
    checked: number;
    closed: number;
    fightIds: string[];
    /** New rounds of repeating fights. */
    minted: string[];
    notifications: Awaited<ReturnType<typeof processNotificationOutbox>>;
};

function dueIds(rows: FightMaintenanceCandidate[], nowMs: number): string[] {
    return rows
        .filter((row) =>
            fightNeedsCloserTick({
                state: row.state,
                nowMs,
                startsAtMs: Date.parse(row.starts_at),
                endsAtMs: Date.parse(row.ends_at),
            }),
        )
        .map((row) => row.id);
}

async function recalculateIds(
    fightIds: string[],
    now: Date,
    database?: Sql,
): Promise<string[]> {
    const closed: string[] = [];
    for (const fightId of fightIds.slice(0, BATCH)) {
        await recalculateFight(fightId, now, database);
        closed.push(fightId);
    }
    return closed;
}

/** Server job: process only due transitions, using `now` so tests can pin time. */
export async function closeDueFights(
    admin: SupabaseClient = createAdminClient(),
    now: Date = new Date(),
    database: Sql = createDatabaseClient(),
): Promise<CloseDueResult> {
    // Every monthly friend round ends at the same moment, so keep closing batches until none is due or the
    // budget runs out. A fight already tried this run is not picked again, even if it stayed due.
    const startedAt = Date.now();
    const fightIds: string[] = [];
    let checked = 0;
    while (Date.now() - startedAt < CLOSE_BUDGET_MS) {
        const rows = fightMaintenanceCandidateSchema.pick({ id: true }).array().parse(await database`
            with candidates as (
                select fight.id,
                    case fight.state
                        when 'scheduled' then fight.starts_at
                        when 'live' then fight.ends_at
                        when 'awaiting_final_sync' then ${awaitingDueAt(database)}
                    end as next_transition_at
                from public.fights as fight
                where fight.state in ('scheduled', 'live', 'awaiting_final_sync')
                    and not (fight.id = any(${database.array(fightIds)}::uuid[]))
            )
            select id
            from candidates
            where next_transition_at <= ${now.toISOString()}::timestamptz
            order by next_transition_at, id
            limit ${BATCH}
        `);
        checked += rows.length;
        fightIds.push(...await recalculateIds(rows.map((row) => row.id), now, database));
        if (rows.length < BATCH) break;
    }
    const minted = await mintDueRecurringFights(admin, now);
    await enqueueScheduledNotifications(database, now);
    const deliveryTime = new Date(now.getTime() + (Date.now() - startedAt));
    const notifications = await processNotificationOutbox(deliveryTime, database);
    return {
        checked,
        closed: fightIds.length,
        fightIds,
        minted,
        notifications,
    };
}

/** Reminders, digests, and pushes for every account. No Fight snapshot reads them. */
export async function processDueNotifications(
    now: Date,
    database: Sql,
): Promise<CloseDueResult["notifications"]> {
    const startedAt = Date.now();
    await enqueueScheduledNotifications(database, now);
    return processNotificationOutbox(new Date(now.getTime() + (Date.now() - startedAt)), database);
}

/** Opening the app: close this user's due fights even if cron has not run. */
export async function closeDueFightsForUser(
    userId: string,
    admin: SupabaseClient = createAdminClient(),
    now: Date = new Date(),
    database: Sql = createDatabaseClient(),
): Promise<Omit<CloseDueResult, "notifications">> {
    const [row] = await database`
        select coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', fight.id, 'state', fight.state,
                'starts_at', fight.starts_at, 'ends_at', fight.ends_at
            ) order by fight.ends_at, fight.id)
            from public.fights fight
            join public.fight_members member on member.fight_id = fight.id
            where member.user_id = ${userId} and member.state = 'accepted'
                and fight.state in ('live', 'scheduled', 'awaiting_final_sync')
                and fight.host_id is distinct from ${userId}
                and (fight.state <> 'awaiting_final_sync'
                    or ${awaitingDueAt(database)} <= ${now.toISOString()}::timestamptz)
        ), '[]'::jsonb) as candidates,
        coalesce((
            select jsonb_agg(series.current_fight_id order by current_fight.ends_at, series.id)
            from public.fight_series series
            join public.fights current_fight on current_fight.id = series.current_fight_id
            where series.recurring and series.paused_at is null
                and current_fight.ends_at <= ${now.toISOString()}
                and series.host_id is distinct from ${userId}
                and (series.owner_id = ${userId} or exists (
                    select 1 from public.fight_series_members member
                    where member.series_id = series.id and member.user_id = ${userId}
                        and member.state = 'accepted'
                ))
        ), '[]'::jsonb) as recurring
    `;
    const { candidates, recurring } = userFightMaintenanceSchema.parse(row);
    const fightIds = await recalculateIds(
        dueIds(candidates, now.getTime()),
        now,
        database,
    );
    const minted: string[] = [];
    for (const previousFightId of recurring.slice(0, BATCH)) {
        const nextId = await mintNextRecurringFight(previousFightId, now, database);
        if (nextId && nextId !== previousFightId) minted.push(nextId);
    }
    return {
        checked: candidates.length,
        closed: fightIds.length,
        fightIds,
        minted,
    };
}
