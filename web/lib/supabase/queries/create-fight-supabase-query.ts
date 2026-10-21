import type { SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
import {
    fightMetricAllowed,
    fightMetricLabel,
    stravaSportTypesFor,
} from "@/lib/domain/fights/fight-metrics";
import { randomJoinCode } from "@/lib/domain/fights/join-code";
import {
    StravaInviteeError,
    stravaFightAccess,
    stravaMayJoinFights,
} from "@/lib/domain/fights/strava-fight-access";
import { ApiError, ERROR_CODES } from "@/lib/http";
import {
    STRAVA_FINAL_GRACE_SECONDS,
    STRAVA_HIDDEN_STAT_METRICS_ENABLED,
    STRAVA_SHARE_CONSENT_VERSION,
} from "@/lib/strava/strava-settings";
import { addCalendarDay, civilDayBounds, civilDayStamp } from "@/lib/scoring/civil-day";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import type { FightRow, ProfileRow } from "@/lib/types/database";
import type { CreateFightInput } from "@/lib/types/fights/create-fight";
import type { FightMetricChoice } from "@/lib/types/fights/fight-metric";
import type { StravaFightAccess } from "@/lib/types/fights/strava-score";
import { publishDistanceFightScores } from "./activity-pipeline-supabase-query";
import { ensureAppleHealthSource } from "./apple-health-source-supabase-query";
import { lookupProfileByHandle } from "./create-invite-supabase-query";
import { fightSummary } from "./fight-access-supabase-query";
import { enqueueFightInviteNotifications } from "./notification-intents-supabase-query";
import {
    appendStravaShareConsent,
    requireStravaMember,
    scoreStravaFights,
} from "./strava-fights-supabase-query";

/** A Fight that does not count Steps passes its catalog label ("Ride distance") as the default name. */
export function storedFightIdentity(
    name: string | undefined,
    actionText: string | undefined,
    label?: string,
): { name: string; actionText: string | null } {
    const title = name?.trim() ?? "";
    const action = actionText?.trim() ?? "";
    return {
        name: title || (label ?? (action || "Steps Fight")),
        actionText: action.length > 0 ? action : null,
    };
}

const IDEMPOTENCY_WINDOW_MS = 2 * 60 * 1000;
const JOIN_CODE_ATTEMPTS = 8;

export async function allocateJoinCode(admin: SupabaseClient): Promise<string> {
    for (let attempt = 0; attempt < JOIN_CODE_ATTEMPTS; attempt += 1) {
        const code = randomJoinCode();
        const { data, error } = await admin
            .from("fight_series")
            .select("id")
            .eq("join_code", code)
            .maybeSingle();
        if (error) {
            throw new ApiError(
                500,
                ERROR_CODES.db_error,
                "Could not allocate join code",
            );
        }
        if (!data) {
            return code;
        }
    }
    throw new ApiError(
        500,
        ERROR_CODES.db_error,
        "Could not allocate join code",
    );
}

/**
 * Steps (the default), Apple Health distance, or a Strava metric (plan A.3 and C.3). A Strava Fight is
 * private, one-off and highest total; its creator and every invitee must be able to share Strava totals.
 */
export async function createFight(
    userId: string,
    input: CreateFightInput,
    database: Sql = createDatabaseClient(),
    access: StravaFightAccess = stravaFightAccess(),
) {
    const choice: FightMetricChoice = {
        source: input.source ?? "apple_health",
        metric: input.metric ?? "steps",
        aggregation: input.aggregation ?? "total",
        sportGroup: input.sportGroup ?? null,
        effortDistance: input.effortDistance ?? null,
    };
    if (!fightMetricAllowed(choice, STRAVA_HIDDEN_STAT_METRICS_ENABLED)) {
        throw new ApiError(
            400,
            ERROR_CODES.invalid_metric,
            "This Fight cannot measure that",
        );
    }
    const steps = choice.metric === "steps";
    const strava = choice.source === "strava";
    if (!steps && (input.outcomeRule !== "highest_total" || input.stakeKind === "money")) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "Only Steps Fights can split a pot or use goals",
        );
    }
    if (strava && (input.visibility !== "invite_only" || input.recurring)) {
        throw new ApiError(
            400,
            ERROR_CODES.validation,
            "A Strava Fight is private and does not repeat",
        );
    }
    const stravaSourceId = strava
        ? await requireStravaMember(userId, input.shareConsentVersion, access, database)
        : null;

    const admin = createAdminClient();
    const { data: profileData, error: profileError } = await admin
        .from("profiles")
        .select("user_id:id, handle, display_name, time_zone")
        .eq("id", userId)
        .maybeSingle();
    if (profileError) {
        throw new ApiError(500, ERROR_CODES.db_error, "Could not load profile");
    }
    const profile = profileData as ProfileRow | null;
    if (!profile) {
        throw new ApiError(
            400,
            ERROR_CODES.profile_missing,
            "Profile is missing",
        );
    }

    let startsAt = new Date(input.startsAt).toISOString();
    let endsAt = new Date(input.endsAt).toISOString();
    if (!steps && !strava) {
        // NOTE: Apple Health sends distance as one total per day, so a distance Fight covers whole days
        // in its zone: its first day counts from midnight, and it ends at midnight starting its end day.
        // The app snaps the same way, so the window it shows is the one that counts.
        const firstDay = civilDayStamp(new Date(startsAt), input.timeZone);
        const endDay = civilDayStamp(new Date(endsAt), input.timeZone);
        startsAt = civilDayBounds(firstDay, input.timeZone).startsAt.toISOString();
        endsAt = civilDayBounds(endDay > firstDay ? endDay : addCalendarDay(firstDay), input.timeZone)
            .startsAt.toISOString();
    }
    const since = new Date(Date.now() - IDEMPOTENCY_WINDOW_MS).toISOString();
    const stored = storedFightIdentity(
        input.name,
        input.actionText,
        steps ? undefined : fightMetricLabel(choice),
    );

    const { data: existingData, error: existingError } = await admin
        .from("fights")
        .select("id, state")
        .eq("owner_id", userId)
        .eq("name", stored.name)
        .eq("starts_at", startsAt)
        .eq("ends_at", endsAt)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (existingError) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not check existing fight",
        );
    }
    if (existingData) {
        return fightSummary(existingData as Pick<FightRow, "id" | "state">);
    }

    const handles = (input.inviteHandles ?? [])
        .map((handle) => handle.trim())
        .filter((handle) => handle.length > 0);
    const inviteeIds = new Set<string>();
    const ineligible = new Set<string>();
    for (const handle of handles) {
        const invitee = await lookupProfileByHandle(admin, handle);
        if (invitee.user_id === userId) {
            throw new ApiError(
                400,
                ERROR_CODES.validation,
                "Cannot invite yourself",
            );
        }
        if (strava && !stravaMayJoinFights(invitee.handle, access)) {
            ineligible.add(invitee.handle);
        }
        inviteeIds.add(invitee.user_id);
    }
    if (ineligible.size > 0) {
        throw new StravaInviteeError([...ineligible]);
    }
    const invitees = [...inviteeIds];
    const state = input.start === "now" ? "live" : "scheduled";
    const source =
        stravaSourceId === null
            ? await ensureAppleHealthSource(userId, { admin })
            : { id: stravaSourceId, sourceLabel: "Strava" };
    const joinCode = await allocateJoinCode(admin);
    const durationSeconds = Math.round(
        (Date.parse(endsAt) - Date.parse(startsAt)) / 1000,
    );
    const ownerName = profile.display_name?.replace(/\s+/g, " ").trim();

    // One transaction: a failure can no longer leave a series without its round, a
    // round without its owner, or only some of the invitations.
    const inserted = await database.begin(async (sql) => {
        const [series] = await sql<{ id: string }[]>`
            insert into public.fight_series (
                owner_id, join_code, visibility, recurring, duration_seconds,
                name, action_text, time_zone
            )
            values (
                ${userId}, ${joinCode}, ${input.visibility}, ${input.recurring}, ${durationSeconds},
                ${stored.name}, ${stored.actionText}, ${input.timeZone}
            )
            returning id
        `;
        // A Steps Fight waits for everyone's final Steps; other Fights close a day after the end, since
        // nobody is asked to send final steps for them.
        const [fight] = await sql<Pick<FightRow, "id" | "state">[]>`
            insert into public.fights (
                owner_id, name, state, starts_at, ends_at, time_zone, metric,
                outcome_rule, goal_policy, default_goal_value, stake_kind,
                stake_minor, currency, action_text, series_id, closes_after_grace,
                metric_source, metric_aggregation, sport_group, sport_types, effort_distance,
                metric_definition_version, final_sync_grace_seconds
            )
            values (
                ${userId}, ${stored.name}, ${state}, ${startsAt}, ${endsAt}, ${input.timeZone}, ${choice.metric},
                ${input.outcomeRule}, ${input.goalPolicy}, ${input.defaultGoalValue ?? null}, ${input.stakeKind},
                ${input.stakeMinor ?? null},
                ${input.stakeKind === "money" ? input.currency : (input.currency ?? null)},
                ${stored.actionText}, ${series.id}, ${!steps},
                ${choice.source}, ${choice.aggregation}, ${choice.sportGroup},
                ${strava && choice.sportGroup !== "runs_walks" && choice.sportGroup !== null
                    ? stravaSportTypesFor(choice.sportGroup)
                    : null},
                ${choice.effortDistance}, ${steps ? 1 : 2},
                ${strava ? STRAVA_FINAL_GRACE_SECONDS : 86_400}
            )
            returning id, state::text as state
        `;
        await sql`
            update public.fight_series set current_fight_id = ${fight.id} where id = ${series.id}
        `;
        const now = new Date().toISOString();
        await sql`
            insert into public.fight_members (
                fight_id, user_id, state, accepted_at, selected_source_id, source_label,
                acceptance_copy_version, score_state
            )
            values (
                ${fight.id}, ${userId}, 'accepted', ${now}, ${source.id}, ${source.sourceLabel},
                ${strava ? STRAVA_SHARE_CONSENT_VERSION : null}, ${strava ? "counting" : null}
            )
        `;
        if (strava) {
            await appendStravaShareConsent(sql, fight.id, userId, "share");
        } else if (!steps) {
            await publishDistanceFightScores(sql, userId, source.id, fight.id);
        }
        await sql`
            insert into public.fight_series_members (series_id, user_id, state, joined_at)
            values (${series.id}, ${userId}, 'accepted', ${now})
        `;
        if (invitees.length > 0) {
            await sql`
                insert into public.fight_members (fight_id, user_id, state)
                select ${fight.id}, profile.user_id, 'invited'
                from public.profiles as profile
                where profile.user_id in ${sql(invitees)}
            `;
            await sql`
                insert into public.fight_series_members (series_id, user_id, state)
                select ${series.id}, profile.user_id, 'invited'
                from public.profiles as profile
                where profile.user_id in ${sql(invitees)}
            `;
            // New Fights are joined by id, so the invite token itself is never shown.
            await sql`
                insert into public.fight_invites (fight_id, invited_user_id, token_hash, expires_at)
                select ${fight.id}, profile.user_id,
                    encode(sha256(gen_random_bytes(32)), 'hex'), ${endsAt}::timestamptz
                from public.profiles as profile
                where profile.user_id in ${sql(invitees)}
            `;
            await enqueueFightInviteNotifications(sql, {
                fightId: fight.id,
                fightName: stored.name,
                actorName: ownerName ? ownerName : profile.handle,
                userIds: invitees,
            });
        }
        return fight;
    });
    if (strava) {
        await scoreStravaFights({ fightId: inserted.id }, database, access.settings);
    }

    return fightSummary(inserted as Pick<FightRow, "id" | "state">);
}
