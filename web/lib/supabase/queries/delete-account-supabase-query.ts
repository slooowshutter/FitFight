import type { Sql } from "postgres";
import { revokeAppleRefreshToken } from "@/lib/apple/apple-sign-in";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import type { FightImageRunner } from "@/lib/types/fight-images/fight-image";
import { readStoredAppleRefreshToken } from "./apple-sign-in-supabase-query";
import { endFriendFight } from "./friend-fights-supabase-query";
import { removeStoragePaths } from "./media-supabase-query";
import { removeProviderInboxObjects } from "./provider-uploads-supabase-query";

/** Remove the account and its owned fights, including fights with other participants. */
export async function deleteAccount(
    userId: string,
    database: Sql = createDatabaseClient(),
): Promise<boolean> {
    try {
        let appleRefreshToken: string | null = null;
        try {
            appleRefreshToken = await readStoredAppleRefreshToken(
                userId,
                database,
            );
        } catch (error) {
            console.error(
                "apple_authorization_read_failed",
                error instanceof Error ? error.name : "unknown",
            );
        }

        await removeProviderInboxObjects(userId, database);
        await database.begin("read write", async (sql) => {
            const [profile] = await sql<{ user_id: string }[]>`
                select id as user_id from public.profiles
                where id = ${userId} and deleted_at is null
                for update
            `;
            if (!profile) {
                throw new ApiError(
                    404,
                    ERROR_CODES.not_found,
                    "Account not found",
                );
            }
            // Each friend round ends as on unfriending. A series the friend owns stays theirs, unpaired
            // so it no longer references this account; one this account owns goes with its fights below.
            const friendSeries = await sql<{ friend_low: string; friend_high: string }[]>`
                select friend_low, friend_high from public.fight_series
                where friend_low = ${userId} or friend_high = ${userId}
            `;
            for (const pair of friendSeries) {
                await endFriendFight(sql, pair.friend_low, pair.friend_high);
            }
            await sql`
                update public.fight_series set friend_low = null, friend_high = null
                where (friend_low = ${userId} or friend_high = ${userId}) and owner_id <> ${userId}
            `;
            const media = await sql<{ object_path: string }[]>`
                select object_path from public.media_objects where owner_id = ${userId} for update
            `;
            // Keep the account and object paths available for another deletion attempt if Storage fails.
            await removeStoragePaths(media.map((row) => row.object_path));

            await sql`
                update private.special_editions set state = 'available', account_id = null, attempt_id = null
                where state = 'reserved' and account_id = (select id from private.special_accounts where user_id = ${userId})
            `;
            await sql`update private.custom_character_purchases
                set description = null, avatar_action_key = null, fitness_action_key = null, name = null, line = null
                where account_id = (select id from private.special_accounts where user_id = ${userId})`;
            // Serializes claims and copies into new rounds until the membership deletion commits.
            await sql`select pg_advisory_xact_lock(hashtext('fitfight:fight-images'))`;
            const pictures = await sql<
                {
                    id: string;
                    runners: FightImageRunner[] | null;
                    inputs: unknown;
                    attempt_log: unknown;
                    error: string | null;
                }[]
            >`
                select id, runners, inputs, attempt_log, error from private.fight_group_images
                where runners @> jsonb_build_array(jsonb_build_object('userId', ${userId}::text))
                    or fight_id in (select id from public.fights where owner_id = ${userId})
                    -- Older workers only saved the roster after the drawing started.
                    or (status = 'running' and runners is null and fight_id in (
                        select fight_id from public.fight_members where user_id = ${userId} and state in ('accepted', 'withdrawn')
                    ))
                order by id
                for update
            `;
            if (pictures.length > 0) {
                const details = pictures
                    .flatMap((picture) => picture.runners ?? [])
                    .filter((runner) => runner.userId === userId && runner.kind === "custom")
                    .flatMap((runner) => [runner.rosterName, runner.description, runner.artUrl ?? ""]);
                const alternatives = [userId, ...new Set(details)]
                    .filter((detail) => detail.length > 0)
                    .sort((left, right) => right.length - left.length)
                    .map((detail) => detail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
                // Whole words only, in any case: the count check may write the name differently.
                const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join("|")})(?![\\p{L}\\p{N}])`, "giu");
                const redact = (key: string, item: unknown): unknown => {
                    if (typeof item !== "string" || key === "run_id") return item;
                    return item.replace(pattern, "");
                };
                const blank = (value: unknown) => value === null ? null : JSON.stringify(value, (key, item) => {
                    // Count checks are JSON inside a string, both in the attempt log and the text step output.
                    if ((key === "check" || key === "") && typeof item === "string") {
                        try {
                            return JSON.stringify(JSON.parse(item), redact);
                        } catch {
                            return null;
                        }
                    }
                    return redact(key, item);
                });
                const ids = sql.array(pictures.map((picture) => picture.id));
                // An owned fight takes the only mapping between its runs and the other runners with it.
                const steps = await sql<{ id: string; input: unknown; output: unknown; error: string | null; owned: boolean }[]>`
                    select step.id, step.input, step.output, step.error, runs.owned
                    from private.ai_steps step
                    join (
                        select run.id, bool_or(fight.owner_id = ${userId}) as owned
                        from private.fight_group_images image
                        join public.fights fight on fight.id = image.fight_id
                        cross join lateral (
                            select image.run_id as id
                            union all
                            select entry ->> 'run_id' from jsonb_array_elements(image.attempt_log) as entry
                        ) run
                        where image.id = any(${ids}::uuid[])
                        group by run.id
                    ) runs on runs.id = step.run_id
                    where step.request_id is null
                    order by step.id
                    for update of step
                `;
                for (const step of steps) {
                    await sql`
                        update private.ai_steps
                        set input = ${step.owned ? "{}" : blank(step.input)}::text::jsonb,
                            output = ${step.owned ? null : blank(step.output)}::text::jsonb,
                            error = ${step.owned ? null : step.error?.replace(pattern, "") ?? null}
                        where id = ${step.id}
                    `;
                }
                for (const picture of pictures) {
                    // A late workflow still decodes cancelled images. A blank user ID would invalidate the entire roster.
                    const remaining = picture.runners?.filter((runner) => runner.userId !== userId);
                    await sql`
                        update private.fight_group_images
                        set status = 'cancelled',
                            error = case when status in ('ready', 'running') then 'a runner deleted their account'
                                else ${picture.error?.replace(pattern, "") ?? null} end,
                            finished_at = case when status = 'running' then now() else finished_at end,
                            runners = ${remaining ? sql.json(remaining) : null}, inputs = ${blank(picture.inputs)}::text::jsonb,
                            attempt_log = ${blank(picture.attempt_log)}::text::jsonb
                        where id = ${picture.id} and status <> 'waiting'
                    `;
                }
            }
            await sql`delete from public.feedback_votes where user_id = ${userId}`;
            await sql`delete from public.feedback_comments where author_id = ${userId}`;
            await sql`delete from public.feedback_posts where author_id = ${userId}`;
            await sql`delete from private.feedback_post_reports where reporter_id = ${userId}`;
            await sql`delete from private.feedback_blocks where blocker_id = ${userId} or blocked_id = ${userId}`;
            await sql`delete from private.fight_post_reports where reporter_id = ${userId}`;
            await sql`delete from private.fight_post_comment_reports where reporter_id = ${userId}`;
            await sql`delete from private.feed_blocks where blocker_id = ${userId} or blocked_id = ${userId}`;
            await sql`delete from public.fight_post_comments where author_id = ${userId}`;
            await sql`delete from public.fight_post_reactions where user_id = ${userId}`;
            await sql`delete from public.fight_post_tags where user_id = ${userId}`;
            await sql`delete from public.fight_posts where author_id = ${userId}`;
            await sql`delete from public.media_objects where owner_id = ${userId}`;

            await sql`
                update public.fight_series
                set paused_at = coalesce(paused_at, now())
                where owner_id = ${userId}
            `;

            await sql`delete from public.fights where owner_id = ${userId}`;
            await sql`delete from public.fight_series where owner_id = ${userId}`;
            await sql`delete from public.fight_series_members where user_id = ${userId}`;
            await sql`delete from private.fight_score_snapshots where user_id = ${userId}`;
            await sql`delete from private.activity_metrics where user_id = ${userId}`;
            await sql`delete from private.activity_raw where user_id = ${userId}`;
            await sql`delete from private.metric_observations where user_id = ${userId}`;
            await sql`delete from private.provider_events where user_id = ${userId}`;
            await sql`delete from private.provider_uploads where user_id = ${userId}`;
            await sql`delete from private.healthkit_step_source_days where user_id = ${userId}`;
            await sql`delete from private.healthkit_step_sample_deletions where user_id = ${userId}`;
            await sql`delete from private.healthkit_step_samples where user_id = ${userId}`;
            await sql`delete from private.healthkit_step_syncs where user_id = ${userId}`;
            await sql`delete from private.healthkit_activity_days where user_id = ${userId}`;
            await sql`delete from private.healthkit_workouts where user_id = ${userId}`;
            await sql`delete from public.metric_days where user_id = ${userId}`;
            await sql`delete from public.step_days where user_id = ${userId}`;
            await sql`delete from public.fight_members where user_id = ${userId}`;
            await sql`delete from public.fight_invites where invited_user_id = ${userId}`;
            await sql`
                delete from public.friendships
                where requester_id = ${userId} or addressee_id = ${userId}
            `;
            await sql`delete from public.data_sources where user_id = ${userId}`;
            await sql`delete from private.fight_join_attempts where user_id = ${userId}`;
            await sql`delete from auth.sessions where user_id = ${userId}`;
            await sql`delete from auth.refresh_tokens where user_id = ${userId}`;
            await sql`delete from auth.identities where user_id = ${userId}`;

            await sql`delete from auth.users where id = ${userId}`;
        });

        if (!appleRefreshToken) {
            return false;
        }
        try {
            await revokeAppleRefreshToken(appleRefreshToken);
            return true;
        } catch (error) {
            console.error(
                "apple_authorization_revoke_failed",
                error instanceof Error ? error.name : "unknown",
            );
            return false;
        }
    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        console.error(
            "account_delete_failed",
            error instanceof Error ? error.name : "unknown",
        );
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not delete account",
        );
    }
}
