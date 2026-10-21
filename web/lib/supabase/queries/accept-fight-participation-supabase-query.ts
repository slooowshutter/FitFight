import { recordSharedFightParticipation } from "./profile-events-supabase-query";
import { profileCountRowSchema } from "@/lib/types/profiles/shared-profile";
import type { Sql } from "postgres";
import { canDeferFightJoin, fightJoinMemberState } from "@/lib/domain/fights/join-start";
import { STRAVA_FIGHT_MESSAGES, stravaFightAccess } from "@/lib/domain/fights/strava-fight-access";
import { ApiError } from "@/lib/http";
import { STRAVA_SHARE_CONSENT_VERSION } from "@/lib/strava/strava-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { acceptingFightSchema, acceptingInviteSchema } from "@/lib/types/fights/participation-acceptance";
import { joiningMemberRowSchema, joiningSeriesRowSchema } from "@/lib/types/fights/joinable-fight";
import type { FightJoinStart } from "@/lib/types/fights/join-start";
import type { StravaFightAccess } from "@/lib/types/fights/strava-score";
import { publishDistanceFightScores } from "./activity-pipeline-supabase-query";
import { ensureAppleHealthSource } from "./apple-health-source-supabase-query";
import { lockFightSeries } from "./fight-series-lock-supabase-query";
import { recalculateFight } from "./recalculate-fight-supabase-query";
import {
    appendStravaShareConsent,
    requireStravaMember,
    scoreStravaFights,
} from "./strava-fights-supabase-query";

/**
 * Token and in-app acceptance commit participation, invitation, and series membership together.
 * `client.metrics`: the caller sent the fight-metrics feature, so it can show a Fight that does not
 * count Steps. A Strava Fight also needs a connected tester who tapped Share and join on these words.
 */
export async function acceptFightParticipation(
    userId: string, fightId: string, personalTarget: number | undefined, start: FightJoinStart,
    now: Date, tokenHash?: string, database: Sql = createDatabaseClient(), admin = createAdminClient(),
    client: { metrics: boolean; shareConsentVersion?: number } = { metrics: false },
    access: StravaFightAccess = stravaFightAccess(),
) {
    const source = await ensureAppleHealthSource(userId, { admin });
    const strava = await database.begin(async (sql) => {
        await lockFightSeries(sql, fightId);
        const [row] = await sql`select id, state::text, starts_at, ends_at, time_zone, series_id, metric, metric_source from public.fights where id = ${fightId} for update`;
        if (!row) throw new ApiError(404, "not_found", "Fight not found");
        const fight = acceptingFightSchema.parse(row);
        const [seriesRow] = fight.series_id ? await sql`select id, visibility::text, recurring, paused_at, current_fight_id, join_code from public.fight_series where id = ${fight.series_id}` : [];
        const series = seriesRow ? joiningSeriesRowSchema.parse(seriesRow) : null;
        const [memberRow] = await sql`select state::text from public.fight_members where fight_id = ${fightId} and user_id = ${userId} for update`;
        const member = memberRow ? joiningMemberRowSchema.parse(memberRow) : null;
        if (tokenHash) {
            const [inviteRow] = await sql`select id, fight_id, invited_user_id, expires_at, revoked_at from public.fight_invites where token_hash = ${tokenHash} and fight_id = ${fightId} for update`;
            if (!inviteRow) throw new ApiError(404, "not_found", "Invite not found");
            const invite = acceptingInviteSchema.parse(inviteRow);
            if (invite.revoked_at) throw new ApiError(410, "invite_revoked", "Invite was revoked");
            if (invite.expires_at <= now) throw new ApiError(410, "invite_expired", "Invite expired");
            if (invite.invited_user_id && invite.invited_user_id !== userId) throw new ApiError(403, "invite_wrong_user", "This invite belongs to another user");
        } else if (!member) {
            throw new ApiError(403, "forbidden", "You were not invited to this fight");
        }
        if (["final", "cancelled", "awaiting_final_sync"].includes(fight.state) || fight.ends_at <= now) throw new ApiError(409, "conflict", "Fight is no longer joinable");
        if (member?.state === "accepted" || member?.state === "deferred") return false;
        if (!tokenHash && member?.state !== "invited") throw new ApiError(409, "conflict", "This membership cannot be accepted");
        if (series && (series.paused_at || series.current_fight_id !== fightId)) throw new ApiError(409, "conflict", "Fight is no longer joinable");
        // Installed builds never list these Fights; joining one would leave a Fight they cannot show.
        if (fight.metric !== "steps" && !client.metrics) {
            throw fight.metric_source === "strava"
                ? new ApiError(409, "strava_required", STRAVA_FIGHT_MESSAGES.required)
                : new ApiError(409, "conflict", STRAVA_FIGHT_MESSAGES.updateRequired);
        }
        const stravaSourceId = fight.metric_source === "strava"
            ? await requireStravaMember(userId, client.shareConsentVersion, access, sql)
            : null;
        const [capacity] = await sql`select count(*)::int n from public.fight_members where fight_id = ${fightId} and state in ('accepted', 'deferred')`;
        if (profileCountRowSchema.parse(capacity).n >= 50) throw new ApiError(409, "fight_full", "This fight is full");
        const state = fightJoinMemberState(start, canDeferFightJoin({
            recurring: series?.recurring ?? false, paused: series?.paused_at != null,
            startsAt: fight.starts_at.toISOString(), timeZone: fight.time_zone, now,
        }));
        if (!state) throw new ApiError(409, "conflict", "This fight does not have a next round to join");
        const sourceId = stravaSourceId ?? source.id;
        const sourceLabel = stravaSourceId === null ? source.sourceLabel : "Strava";
        const copyVersion = stravaSourceId === null ? 1 : STRAVA_SHARE_CONSENT_VERSION;
        const scoreState = stravaSourceId === null ? null : "counting";
        await sql`
            insert into public.fight_members(fight_id, user_id, state, accepted_at, selected_source_id, source_label, personal_target, target_origin, acceptance_copy_version, score_state)
            values (${fightId}, ${userId}, ${state}, ${now}, ${sourceId}, ${sourceLabel}, ${personalTarget ?? null}, ${personalTarget !== undefined ? "user" : null}, ${copyVersion}, ${scoreState})
            on conflict (fight_id, user_id) do update set state = excluded.state, accepted_at = excluded.accepted_at,
                selected_source_id = excluded.selected_source_id, source_label = excluded.source_label,
                personal_target = excluded.personal_target, target_origin = excluded.target_origin,
                acceptance_copy_version = excluded.acceptance_copy_version, score_state = excluded.score_state
        `;
        if (stravaSourceId !== null) await appendStravaShareConsent(sql, fightId, userId, "share");
        if (fight.metric === "distance" && fight.metric_source === "apple_health" && state === "accepted") {
            await publishDistanceFightScores(sql, userId, source.id, fightId);
        }
        await sql`update public.fight_invites set accepted_at = ${now} where fight_id = ${fightId}
            and (invited_user_id = ${userId} or token_hash = ${tokenHash ?? null}) and accepted_at is null`;
        if (fight.series_id) {
            await sql`insert into public.fight_series_members(series_id, user_id, state, joined_at)
                values (${fight.series_id}, ${userId}, 'accepted', ${now})
                on conflict (series_id, user_id) do update set state = 'accepted', joined_at = excluded.joined_at`;
        }
        if (state === "accepted") await recordSharedFightParticipation(sql, fightId, userId);
        return stravaSourceId !== null;
    });
    if (strava) {
        await scoreStravaFights({ fightId }, database, access.settings, now);
    } else {
        await recalculateFight(fightId, now, database, access.settings);
    }
    const [updated] = await database`select state::text from public.fights where id = ${fightId}`;
    return { id: fightId, state: acceptingFightSchema.shape.state.parse(updated.state) };
}
