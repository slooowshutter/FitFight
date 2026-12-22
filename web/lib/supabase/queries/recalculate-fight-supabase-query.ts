import type { Sql } from "postgres";
import { nextFightState } from "@/lib/scoring/fight-clock";
import { scoreFight } from "@/lib/scoring/score-fight";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    fightCalculationRowSchema,
    fightCalculationMemberSchema,
    fightCalculationSnapshotSchema,
} from "@/lib/types/fights/fight-calculation";
import {
    enqueueAwaitingFinalSyncNotifications,
    enqueueFightFinalizedNotifications,
    enqueueFriendsResultsNotifications,
    enqueueFriendsSyncNotifications,
    supersedeGraceNotifications,
} from "./notification-intents-supabase-query";

/**
 * A member scored from daily Steps (friend rounds, a founder round's host) has final Steps once any
 * later date is stored, but a first Apple Health import sends the last 7 days before the older ones.
 * With some round dates missing, they settle only after their score stays unchanged this long; a
 * date with no Steps then counts as none.
 * NOTE: awaitingDueAt in the closer waits for the same hold.
 */
export const GAP_SETTLE_HOURS = 6;

/** Serialize score reads and finalization with the aggregate upload transaction. */
export async function recalculateFight(
    fightId: string,
    now: Date = new Date(),
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database.begin("read write", async (sql) => {
        // Without closes_after_grace the Fight has no deadline: it waits for everyone's final Steps.
        const fights = await sql`
            select state::text, starts_at::text, ends_at::text,
                exists (select 1 from private.step_scoring_release where created_at <= fight.starts_at)
                    as source_steps_required,
                (case when closes_after_grace
                    then ends_at + final_sync_grace_seconds * interval '1 second' end)::text as grace_ends_at,
                outcome_rule::text, stake_minor, default_goal_value::text, host_id, friends,
                case when friends or host_id is not null then
                    (ends_at at time zone time_zone)::date - (starts_at at time zone time_zone)::date
                    else 0 end as round_days
            from public.fights as fight where id = ${fightId}
            for update
        `;
        if (!fights[0]) return;
        const fight = fightCalculationRowSchema.parse(fights[0]);
        if (["final", "cancelled", "draft", "inviting"].includes(fight.state))
            return;

        const members = fightCalculationMemberSchema.array().parse(
            await sql`
            select user_id, personal_target::text, input_revision
            from public.fight_members
            where fight_id = ${fightId} and state = 'accepted'
            order by user_id
            for update
        `,
        );
        const snapshots = fightCalculationSnapshotSchema.array().parse(
            await sql`
            select distinct on (snapshot.user_id)
                snapshot.id, snapshot.user_id, snapshot.value::text, snapshot.cutoff_at::text,
                snapshot.created_at::text,
                -- publishCivilDayScores writes one checkpoint per stored round date.
                jsonb_array_length(snapshot.step_checkpoints) as stored_days
            from private.fight_score_snapshots as snapshot
            join public.fight_members as member
                on member.fight_id = snapshot.fight_id and member.user_id = snapshot.user_id
                and member.selected_source_id = snapshot.source_id and member.state = 'accepted'
            where snapshot.fight_id = ${fightId} and snapshot.cutoff_at <= ${fight.ends_at}
            order by snapshot.user_id, snapshot.cutoff_at desc, snapshot.created_at desc, snapshot.id desc
        `,
        );
        const byUser = new Map(
            snapshots.map((snapshot) => [snapshot.user_id, snapshot]),
        );
        const endsAtMs = Date.parse(fight.ends_at);
        const scoreInput = {
            outcomeRule: fight.outcome_rule,
            stakeMinor: fight.stake_minor,
            defaultGoalValue: fight.default_goal_value,
            members: members.map((member) => {
                const snapshot = byUser.get(member.user_id);
                return {
                    userId: member.user_id,
                    value: snapshot?.value ?? 0,
                    personalTarget: member.personal_target,
                    complete:
                        snapshot !== undefined &&
                        Date.parse(snapshot.cutoff_at) === endsAtMs &&
                        (!(fight.friends || member.user_id === fight.host_id) ||
                            snapshot.stored_days === null ||
                            snapshot.stored_days >= fight.round_days ||
                            now.getTime() - Date.parse(snapshot.created_at) >=
                                GAP_SETTLE_HOURS * 3_600_000),
                };
            }),
        };
        // A late overlap can lower a filtered score. Only earlier rounds can settle a lone leader.
        // awaitingDueAt in the closer mirrors these rules.
        const missing = scoreInput.members.filter((member) => !member.complete);
        const graceEndsMs = fight.grace_ends_at === null ? null : Date.parse(fight.grace_ends_at);
        const nextState = nextFightState({
            state: fight.state,
            nowMs: now.getTime(),
            startsAtMs: Date.parse(fight.starts_at),
            endsAtMs,
            graceEndsMs,
            resultSettled:
                members.length > 0 &&
                (missing.length === 0 ||
                    (!fight.source_steps_required && fight.outcome_rule === "highest_total" &&
                        missing.length === 1 &&
                        scoreInput.members.length > 1 &&
                        scoreInput.members.every(
                            (member) =>
                                member === missing[0] ||
                                member.value < missing[0].value,
                        ))),
        });
        const final = nextState === "final";
        const scores = scoreFight(scoreInput);
        const revision =
            Math.max(
                0,
                ...members.map((member) => member.input_revision ?? 0),
            ) + 1;
        const scoredMembers = scores.map((score) => {
            const snapshot = byUser.get(score.userId);
            return {
                user_id: score.userId,
                current_value: score.currentValue,
                rank: score.rank,
                outcome_minor: score.outcomeMinor,
                final_steps_complete:
                    snapshot !== undefined &&
                    Date.parse(snapshot.cutoff_at) === endsAtMs,
            };
        });
        if (scoredMembers.length > 0) {
            await sql`
                update public.fight_members as member
                set current_value = score.current_value, rank = score.rank,
                    outcome_minor = score.outcome_minor, input_revision = ${revision},
                    final_steps_complete = score.final_steps_complete
                from jsonb_to_recordset(${sql.json(scoredMembers)}::jsonb) as score (
                    user_id uuid, current_value numeric, rank integer, outcome_minor integer,
                    final_steps_complete boolean
                )
                where member.fight_id = ${fightId}
                    and member.user_id = score.user_id
                    and member.finalized_at is null
            `;
        }
        if (final && snapshots.length > 0) {
            await sql`
                update private.fight_score_snapshots set is_final = true
                where id = any(${sql.array(snapshots.map((snapshot) => snapshot.id))}::uuid[])
            `;
        }
        if (nextState !== fight.state) {
            await sql`update public.fights set state = ${nextState} where id = ${fightId}`;
            const notificationMembers = scoredMembers
                .filter((member) => member.user_id !== fight.host_id)
                .map((member) => ({
                    user_id: member.user_id,
                    final_steps_complete: member.final_steps_complete,
                }));
            if (nextState === "awaiting_final_sync") {
                if (fight.friends) {
                    await enqueueFriendsSyncNotifications(sql, fightId);
                } else {
                    await enqueueAwaitingFinalSyncNotifications(
                        sql,
                        fightId,
                        fight.ends_at,
                        notificationMembers,
                    );
                }
            } else if (nextState === "final") {
                await supersedeGraceNotifications(sql, fightId);
                if (fight.friends) {
                    await enqueueFriendsResultsNotifications(sql, fightId, now);
                } else {
                    await enqueueFightFinalizedNotifications(
                        sql,
                        fightId,
                        now,
                        graceEndsMs,
                        notificationMembers,
                    );
                }
            }
        }
    });
}
