import { lockFightSeries } from "./fight-series-lock-supabase-query";
import type { Sql } from "postgres";
import { ApiError } from "@/lib/http";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { departureFightSchema, departureMemberSchema } from "@/lib/types/fights/membership-departure";

/** The capture trigger records the cause in the same transaction as the membership change. */
export async function departFightMemberships(actorId: string, fightId: string, targetId: string, database: Sql = createDatabaseClient(), newOwnerId?: string) {
    return database.begin(async (sql) => {
        await lockFightSeries(sql, fightId);
        const fights = departureFightSchema.array().parse(await sql`
            select id, owner_id, state::text, series_id, host_id, friends from public.fights
            where id = ${fightId} or id = (
                select series.current_fight_id from public.fights original
                join public.fight_series series on series.id = original.series_id where original.id = ${fightId}
            ) order by id for update
        `);
        const fight = fights.find((item) => item.id === fightId);
        if (!fight) throw new ApiError(404, "not_found", "Fight not found");
        const voluntary = actorId === targetId;
        // A founder or friend series is one against one: anyone leaving ends it, with no successor.
        if (voluntary && fight.owner_id === actorId && !fight.host_id && !fight.friends) {
            if (!newOwnerId) throw new ApiError(403, "forbidden", "The owner cannot leave this fight");
            const [successor] = await sql`
                select 1 from public.fight_members where fight_id = ${fightId} and user_id = ${newOwnerId}
                    and user_id <> ${actorId} and state in ('accepted', 'deferred')
            `;
            if (!successor) throw new ApiError(409, "conflict", "Choose another member of this fight as the new owner");
            await sql`update public.fights set owner_id = ${newOwnerId} where owner_id = ${actorId} and series_id = ${fight.series_id}
                and state not in ('final', 'cancelled')`;
            await sql`update public.fight_series set owner_id = ${newOwnerId} where id = ${fight.series_id}`;
        }
        if (!voluntary && (fight.owner_id !== actorId || targetId === fight.owner_id)) throw new ApiError(403, "forbidden", "Only the owner can remove another participant");
        if (!voluntary && ["final", "cancelled", "awaiting_final_sync"].includes(fight.state)) throw new ApiError(409, "conflict", "This fight can no longer be edited");
        const members = departureMemberSchema.array().parse(await sql`
            select fight_id, state::text from public.fight_members where user_id = ${targetId}
                and fight_id = any(${sql.array(fights.map((item) => item.id))}::uuid[]) order by fight_id for update
        `);
        const original = members.find((member) => member.fight_id === fightId);
        if (voluntary && !original) throw new ApiError(403, "forbidden", "You are not in this fight");
        if (voluntary && original && !["accepted", "deferred", "withdrawn"].includes(original.state)) throw new ApiError(409, "conflict", "This membership cannot be left");
        await sql`select set_config('fitfight.membership_departure', ${voluntary ? "voluntary" : "removed"}, true)`;
        const active = members.filter((member) => member.state === "accepted" || member.state === "deferred" || (!voluntary && member.state === "invited"));
        if (active.length > 0) {
            await sql`update public.fight_members set state = 'withdrawn' where user_id = ${targetId}
                and fight_id = any(${sql.array(active.map((member) => member.fight_id))}::uuid[])`;
            // A Strava total is shown only to joined members, and someone who left no longer shares it.
            await sql`update public.fight_members as member
                set current_value = null, rank = null, garmin_sourced = false
                from public.fights as fight
                where fight.id = member.fight_id and fight.metric_source = 'strava'
                    and member.user_id = ${targetId} and member.finalized_at is null
                    and member.fight_id = any(${sql.array(active.map((member) => member.fight_id))}::uuid[])`;
            if (!voluntary) {
                await sql`update public.fight_invites set revoked_at = coalesce(revoked_at, now())
                    where invited_user_id = ${targetId} and fight_id = any(${sql.array(active.map((member) => member.fight_id))}::uuid[])`;
            }
        }
        if (fight.series_id) {
            await sql`update public.fight_series_members set state = 'withdrawn' where series_id = ${fight.series_id} and user_id = ${targetId}`;
            if (fight.host_id || fight.friends) {
                await sql`update public.fight_series set paused_at = coalesce(paused_at, now()) where id = ${fight.series_id}`;
            }
        }
        return { fight, changed: active.map((member) => member.fight_id) };
    });
}
