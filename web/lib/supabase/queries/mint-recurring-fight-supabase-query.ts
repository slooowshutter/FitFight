import { recordSharedFightParticipation } from "./profile-events-supabase-query";
import type { Sql } from "postgres";
import { rollingWindow } from "@/lib/domain/fights/join-code";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { FRIEND_FIGHT_WEEK_SECONDS } from "@/lib/types/fights/friend-fight";
import { recurringRoundSchema, recurringSeriesSchema } from "@/lib/types/fights/recurring-round";
import { lockFightSeries } from "./fight-series-lock-supabase-query";
import { calendarMonthWindow } from "./friend-fights-supabase-query";

/** Creates a round and copies its accepted series roster in one transaction. */
export async function mintNextRecurringFight(
    previousFightId: string,
    now: Date = new Date(),
    database: Sql = createDatabaseClient(),
): Promise<string | null> {
    return database.begin(async (sql) => {
        await lockFightSeries(sql, previousFightId);
        const [row] = await sql`select id, series_id, starts_at::text, ends_at::text, state::text, time_zone, friends from public.fights where id = ${previousFightId} for update`;
        if (!row) return null;
        const previous = recurringRoundSchema.parse(row);
        if (!previous.series_id || Date.parse(previous.ends_at) > now.getTime() || previous.state === "cancelled") return null;
        const [seriesRow] = await sql`select recurring, paused_at, current_fight_id, duration_seconds from public.fight_series where id = ${previous.series_id}`;
        const series = recurringSeriesSchema.parse(seriesRow);
        if (!series.recurring || series.paused_at) return null;
        // A friend round runs 7 days on a weekly series, otherwise to the end of the next calendar
        // month, whatever the last one's length.
        const window = !previous.friends
            ? rollingWindow(previous.starts_at, previous.ends_at)
            : series.duration_seconds === FRIEND_FIGHT_WEEK_SECONDS
                ? {
                    startsAt: previous.ends_at,
                    endsAt: new Date(Date.parse(previous.ends_at) + FRIEND_FIGHT_WEEK_SECONDS * 1000).toISOString(),
                }
                : { startsAt: previous.ends_at, endsAt: calendarMonthWindow(new Date(previous.ends_at), previous.time_zone).endsAt };
        const [existing] = await sql`select id from public.fights where series_id = ${previous.series_id} and starts_at = ${window.startsAt}`;
        if (existing) {
            const existingId = recurringRoundSchema.shape.id.parse(existing.id);
            if (series.current_fight_id === previous.id) {
                await sql`update public.fight_series set current_fight_id = ${existingId} where id = ${previous.series_id}`;
            }
            return existingId;
        }
        if (series.current_fight_id !== previous.id) return null;
        const [inserted] = await sql`
            insert into public.fights(owner_id, name, state, starts_at, ends_at, time_zone, metric,
                outcome_rule, goal_policy, default_goal_value, stake_kind, stake_minor, currency, action_text, series_id, host_id, friends,
                closes_after_grace, metric_source, metric_aggregation, sport_group, sport_types, effort_distance,
                manual_activities, metric_definition_version, final_sync_grace_seconds)
            select owner_id, name, 'live', ${window.startsAt}, ${window.endsAt}, time_zone, metric,
                outcome_rule, goal_policy, default_goal_value, stake_kind, stake_minor, currency, action_text, series_id, host_id, friends,
                closes_after_grace, metric_source, metric_aggregation, sport_group, sport_types, effort_distance,
                manual_activities, metric_definition_version, final_sync_grace_seconds
            from public.fights where id = ${previous.id} returning id
        `;
        const nextId = recurringRoundSchema.shape.id.parse(inserted.id);
        await sql`
            insert into public.data_sources(user_id, provider, source_label, connection_route, capabilities, status, consent_version, connected_at)
            select user_id, 'apple_health', 'Apple Health', 'healthkit', array['steps'], 'healthy', 1, ${now}
            from public.fight_series_members where series_id = ${previous.series_id} and state = 'accepted'
                and not ${previous.friends}
            on conflict (user_id, provider, connection_route) do nothing
        `;
        // A friend never gets a made-up source: one who has not synced joins without one until their first day Steps.
        await sql`
            insert into public.fight_members(fight_id, user_id, state, accepted_at, selected_source_id, source_label)
            select ${nextId}, member.user_id, 'accepted', ${now}, source.id, source.source_label
            from public.fight_series_members member
            left join public.data_sources source on source.user_id = member.user_id and source.provider = 'apple_health' and source.connection_route = 'healthkit'
            where member.series_id = ${previous.series_id} and member.state = 'accepted'
                and (source.id is not null or ${previous.friends})
        `;
        await sql`update public.fight_series set current_fight_id = ${nextId} where id = ${previous.series_id}`;
        await recordSharedFightParticipation(sql, nextId, null);
        return nextId;
    });
}

export async function mintDueRecurringFights(
    admin = createAdminClient(),
    now: Date = new Date(),
): Promise<string[]> {
    const { data, error } = await admin
        .from("fight_series")
        .select("id, current_fight_id")
        .eq("recurring", true)
        .is("paused_at", null);
    if (error) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not load recurring series",
        );
    }
    const minted: string[] = [];
    for (const row of data ?? []) {
        const currentId = row.current_fight_id as string | null;
        if (!currentId) {
            continue;
        }
        const nextId = await mintNextRecurringFight(currentId, now);
        if (nextId && nextId !== currentId) {
            minted.push(nextId);
        }
    }
    return minted;
}
