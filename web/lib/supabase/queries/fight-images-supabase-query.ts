import type { Fragment, JSONValue, Sql } from "postgres";
import { z } from "zod";
import { fightImageRunners } from "@/lib/domain/fight-images/plan";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    fightImageCastRowSchema,
    fightImageConfiguration,
    fightImageJobRowSchema,
    fightImageWebpSourceRowSchema,
    type FightImageCastRow,
    type FightImageJobRow,
    type FightImageScope,
    type FightImageWebpSourceRow,
} from "@/lib/types/fight-images/fight-image";

const BUCKET = "fight-group-references";
const WEBP_BUCKET = "fight-group-images";
const SIGNED_SECONDS = 7 * 24 * 60 * 60;
const activeFightStates = ["scheduled", "live"];

/**
 * The picture a runner is drawn from, for queries with `member` and `profile` in scope. The app equips a custom
 * character's Resting level (in an armchair, under a blanket), which shows no clothes, so the image model drew it
 * naked or in a made-up outfit. The Pushing level of the same character stands in the FitFight running kit.
 */
function runningArt(sql: Sql) {
    return sql`coalesce((
        select running.image_url
        from private.ai_library_images as equipped
        join private.ai_library_images as running on running.request_id = equipped.request_id and running.stage = 'fit'
        where equipped.user_id = member.user_id and equipped.image_url = profile.companion_image_url
        limit 1
    ), profile.companion_image_url)`;
}

/** md5 of a fight's accepted runners and the art they are drawn from; it changes when anyone joins, leaves or switches. */
function castKey(sql: Sql, fightId: Fragment | string) {
    return sql`(
        select md5(string_agg(
            member.user_id::text || ':' || coalesce(profile.companion_id, '') || ':' || coalesce(${runningArt(sql)}, ''),
            ',' order by member.user_id
        ))
        from public.fight_members as member
        join public.profiles as profile on profile.id = member.user_id and profile.deleted_at is null
        where member.fight_id = ${fightId} and member.state = 'accepted'
    )`;
}

/**
 * Opens a waiting image, due in an hour, for every running or upcoming fight in scope with at least two runners
 * whose runners or companions differ from its last finished image. A fight already waiting or running is left
 * alone, so changes inside the hour fold into the one image. A new round of a repeating fight first reuses, at
 * once, the series' last ready image when its runners and companions are the same. Returns the waiting images.
 */
export async function enqueueChangedFightImages(
    scope: FightImageScope,
    database: Sql = createDatabaseClient(),
): Promise<string[]> {
    return database.begin(async (sql) => {
        await sql`select pg_advisory_xact_lock(hashtext('fitfight:fight-images'))`;
        const scoped =
            scope === "all"
                ? sql``
                : "fightIds" in scope
                  ? sql`and fight.id = any(${sql.array(scope.fightIds)}::uuid[])`
                  : sql`and exists (
                        select 1 from public.fight_members as runner
                        where runner.fight_id = fight.id and runner.user_id = ${scope.userId} and runner.state = 'accepted'
                    )`;
        await sql`
            insert into private.fight_group_images (fight_id, status, due_at, finished_at, cast_key, layout, runners, image_url, webp_url, attempt_log)
            select fight.id, 'ready', now(), now(), previous.cast_key, previous.layout, previous.runners, previous.image_url,
                previous.webp_url, jsonb_build_array(jsonb_build_object('reused_from', previous.id))
            from public.fights as fight
            join lateral (
                select image.id, image.cast_key, image.layout, image.runners, image.image_url, image.webp_url
                from private.fight_group_images as image
                join public.fights as round on round.id = image.fight_id
                where round.series_id = fight.series_id and round.id <> fight.id and image.status = 'ready'
                order by image.finished_at desc, image.id desc
                limit 1
            ) as previous on true
            where fight.series_id is not null and fight.state::text = any(${activeFightStates}) and fight.ends_at > now()
                and not exists (select 1 from private.fight_group_images as own where own.fight_id = fight.id)
                and ${castKey(sql, sql`fight.id`)} = previous.cast_key
                ${scoped}
        `;
        const rows = await sql`
            insert into private.fight_group_images (fight_id, due_at)
            select fight.id, now() + ${fightImageConfiguration.waitMinutes} * interval '1 minute'
            from public.fights as fight
            where fight.state::text = any(${activeFightStates}) and fight.ends_at > now()
                ${scoped}
                and (
                    select count(*) from public.fight_members as member
                    join public.profiles as profile on profile.id = member.user_id and profile.deleted_at is null
                    where member.fight_id = fight.id and member.state = 'accepted'
                ) >= 2
                and not exists (
                    select 1 from private.fight_group_images as open
                    where open.fight_id = fight.id and open.status in ('waiting', 'running')
                )
                and ${castKey(sql, sql`fight.id`)} is distinct from (
                    select last.cast_key from private.fight_group_images as last
                    where last.fight_id = fight.id and last.status in ('ready', 'failed')
                    order by last.created_at desc, last.id desc
                    limit 1
                )
            on conflict (fight_id) where status in ('waiting', 'running') do nothing
            returning id
        `;
        return rows.map((row) => fightImageJobRowSchema.shape.id.parse(row.id));
    });
}

/** One image as its workflow sees it, or null when it does not exist. */
export async function readFightImage(id: string, database: Sql = createDatabaseClient()): Promise<FightImageJobRow | null> {
    const [row] = await database`
        select id, fight_id, status, attempts, layout, workflow_id, run_id, inputs, runners, due_at, updated_at
        from private.fight_group_images
        where id = ${id}
    `;
    return row ? fightImageJobRowSchema.parse(row) : null;
}

/** Every image still waiting or running, for the hourly sweep to give each a workflow. */
export async function readOpenFightImageIds(database: Sql = createDatabaseClient()): Promise<string[]> {
    const rows = await database`
        select id from private.fight_group_images
        where status in ('waiting', 'running')
        order by due_at, id
    `;
    return rows.map((row) => fightImageJobRowSchema.shape.id.parse(row.id));
}

/** Until when Blend asked every caller to stop, or null. */
export async function readBlendBlockedUntil(database: Sql = createDatabaseClient()): Promise<Date | null> {
    const [row] = await database`select blocked_until from private.ai_provider_budget where provider = 'blend'`;
    return row ? z.date().nullable().parse(row.blocked_until) : null;
}

/**
 * Claims a waiting image and marks it running with its first attempt, under one lock so parallel workflows
 * cannot pass the app-wide ceilings together. An image not yet due, held by a ceiling or by its fight's daily
 * allowance stays waiting until wakeAt (the allowance also moves its due time). An image whose fight ended or
 * has fewer than two runners is cancelled. Returns null when the image is no longer waiting.
 */
export async function claimFightImage(
    id: string,
    database: Sql = createDatabaseClient(),
): Promise<
    | { status: "waiting"; wakeAt: Date }
    | { status: "cancelled" }
    | { status: "running"; job: FightImageJobRow; cast: FightImageCastRow[] }
    | null
> {
    return database.begin(async (sql) => {
        await sql`select pg_advisory_xact_lock(hashtext('fitfight:fight-images'))`;
        const [image] = await sql`
            select image.fight_id, image.due_at, image.due_at <= now() as due,
                fight.state::text as fight_state, fight.ends_at > now() as open
            from private.fight_group_images as image
            join public.fights as fight on fight.id = image.fight_id
            where image.id = ${id} and image.status = 'waiting'
            for update of image
        `;
        if (!image) return null;
        if (!image.due) return { status: "waiting", wakeAt: z.date().parse(image.due_at) };
        const [limits] = await sql`
            select count(*) filter (where status = 'running')::int as running,
                count(*) filter (where started_at > now() - interval '7 days')::int as started,
                min(started_at) filter (where started_at > now() - interval '7 days') + interval '7 days' as week_frees_at,
                now() + ${fightImageConfiguration.runningCapWaitMinutes} * interval '1 minute' as running_retry_at
            from private.fight_group_images
            where status = 'running' or started_at > now() - interval '7 days'
        `;
        if (limits.running >= fightImageConfiguration.maxRunning) {
            return { status: "waiting", wakeAt: z.date().parse(limits.running_retry_at) };
        }
        if (limits.started >= fightImageConfiguration.globalPerWeek) {
            return { status: "waiting", wakeAt: z.date().parse(limits.week_frees_at) };
        }
        const [allowance] = await sql`
            select count(*)::int as used, min(started_at) + interval '24 hours' as frees_at
            from (
                select started_at from private.fight_group_images
                where fight_id = ${image.fight_id} and started_at > now() - interval '24 hours'
                order by started_at desc
                limit ${fightImageConfiguration.perFightPerDay}
            ) as recent
        `;
        if (allowance.used >= fightImageConfiguration.perFightPerDay) {
            await sql`update private.fight_group_images set due_at = ${allowance.frees_at} where id = ${id}`;
            return { status: "waiting", wakeAt: z.date().parse(allowance.frees_at) };
        }
        const cast = (
            await sql`
                select member.user_id, member.user_id = fight.owner_id as is_owner, member.accepted_at,
                    profile.companion_id, profile.companion_prompt, ${runningArt(sql)} as companion_image_url
                from public.fight_members as member
                join public.fights as fight on fight.id = member.fight_id
                join public.profiles as profile on profile.id = member.user_id and profile.deleted_at is null
                where member.fight_id = ${image.fight_id} and member.state = 'accepted'
                order by member.accepted_at nulls last, member.user_id
            `
        ).map((row) => fightImageCastRowSchema.parse(row));
        if (!activeFightStates.includes(image.fight_state) || !image.open || cast.length < 2) {
            await sql`
                update private.fight_group_images
                set status = 'cancelled', finished_at = now(), error = 'fight ended or has fewer than two runners'
                where id = ${id}
            `;
            return { status: "cancelled" };
        }
        // A runner can leave and delete their account before the workflow resolves custom names.
        const runners = fightImageRunners(cast, new Map());
        const [job] = await sql`
            update private.fight_group_images
            set status = 'running', attempts = 1, started_at = now(), run_id = null,
                runners = ${sql.json(runners)}, cast_key = ${castKey(sql, image.fight_id)}
            where id = ${id}
            returning id, fight_id, status, attempts, layout, workflow_id, run_id, inputs, runners, due_at, updated_at
        `;
        return { status: "running", job: fightImageJobRowSchema.parse(job), cast };
    });
}

/**
 * Records the reference sheets and inputs of an image and the Blend run of its current attempt. An image cancelled
 * meanwhile, because a runner deleted their account, keeps none of it.
 */
export async function saveFightImageRun(
    id: string,
    run: {
        layout: string;
        runners: JSONValue;
        workflowId: string;
        inputs: JSONValue;
        runId: string;
    },
    database: Sql = createDatabaseClient(),
) {
    await database`
        update private.fight_group_images
        set layout = ${run.layout}, runners = ${database.json(run.runners)},
            workflow_id = ${run.workflowId}, inputs = ${database.json(run.inputs)}, run_id = ${run.runId}
        where id = ${id} and status = 'running'
    `;
}

/**
 * Only the current run can finish an image. An interrupted start clears the cast key so the fight can queue again.
 */
export async function finishFightImageAttempt(
    id: string,
    attempt: {
        runId: string | null;
        imageUrl: string | null;
        check: string | null;
        problems: string[];
        pass: boolean;
        requeue?: boolean;
    },
    database: Sql = createDatabaseClient(),
) {
    const log = { run_id: attempt.runId, image_url: attempt.imageUrl, check: attempt.check, problems: attempt.problems };
    if (attempt.pass) {
        await database`
            update private.fight_group_images
            set status = 'ready', image_url = ${attempt.imageUrl}, finished_at = now(),
                attempt_log = attempt_log || ${database.json([log])}::jsonb
            where id = ${id} and status = 'running' and run_id is not distinct from ${attempt.runId}
        `;
    } else {
        await database`
            update private.fight_group_images
            set status = 'failed', finished_at = now(), error = ${attempt.problems.join("; ").slice(0, 2000)},
                cast_key = case when ${attempt.requeue === true} then null else cast_key end,
                attempt_log = attempt_log || ${database.json([log])}::jsonb
            where id = ${id} and status = 'running' and run_id is not distinct from ${attempt.runId}
        `;
    }
}

/**
 * Closes the failed attempt of run runId and opens the next one, before its run is paid for. Returns true only
 * to the step that still sees runId as the current run, so overlapping steps start one retry. run_id stays null
 * until recordFightImageRetry; if the step stops in between, the timeout fails the image as an interrupted start.
 */
export async function claimFightImageRetry(
    id: string,
    attempt: { runId: string; imageUrl: string | null; check: string | null; problems: string[] },
    database: Sql = createDatabaseClient(),
) {
    const log = { run_id: attempt.runId, image_url: attempt.imageUrl, check: attempt.check, problems: attempt.problems };
    const rows = await database`
        update private.fight_group_images
        set attempts = attempts + 1, run_id = null, attempt_log = attempt_log || ${database.json([log])}::jsonb
        where id = ${id} and status = 'running' and run_id = ${attempt.runId}
        returning id
    `;
    return rows.length === 1;
}

/** Saves the run of the retry claimFightImageRetry opened. */
export async function recordFightImageRetry(id: string, runId: string, database: Sql = createDatabaseClient()) {
    await database`
        update private.fight_group_images set run_id = ${runId}
        where id = ${id} and status = 'running' and run_id is null
    `;
}

/** Stores one reference sheet privately and returns a week-long signed link Blend can read. */
export async function uploadFightReferenceSheet(imageId: string, index: number, png: Buffer) {
    const storage = createAdminClient().storage.from(BUCKET);
    const path = `${imageId}/sheet-${index + 1}.png`;
    const uploaded = await storage.upload(path, png, { contentType: "image/png", upsert: true });
    if (uploaded.error) throw uploaded.error;
    const signed = await storage.createSignedUrl(path, SIGNED_SECONDS);
    if (signed.error || !signed.data) throw signed.error ?? new Error("reference sheet was not signed");
    return signed.data.signedUrl;
}

/**
 * Ready images still served as their PNG, newest first so a fresh image converts before old ones. An image whose
 * copy failed webpAttempts times keeps its PNG and is skipped, so a dead link stops costing every pass time.
 */
export async function readUnconvertedFightImages(database: Sql = createDatabaseClient()): Promise<FightImageWebpSourceRow[]> {
    const rows = await database`
        select id, image_url from private.fight_group_images
        where status = 'ready' and image_url is not null and webp_url is null
            and (
                select count(*) from jsonb_array_elements(attempt_log) as entry where entry ? 'webp_failed'
            ) < ${fightImageConfiguration.webpAttempts}
        order by finished_at desc, id
    `;
    return rows.map((row) => fightImageWebpSourceRowSchema.parse(row));
}

/** Logs a failed WebP copy in the image's attempt log, which readUnconvertedFightImages counts. */
export async function recordFightImageWebpFailure(imageId: string, message: string, database: Sql = createDatabaseClient()) {
    await database`
        update private.fight_group_images
        set attempt_log = attempt_log || jsonb_build_array(jsonb_build_object('webp_failed', ${message.slice(0, 500)}::text, 'at', now()))
        where id = ${imageId} and webp_url is null
    `;
}

/** Stores an image's WebP copy publicly, cached for a year (its path never changes), and serves it from then on. */
export async function saveFightImageWebp(imageId: string, webp: Buffer, database: Sql = createDatabaseClient()) {
    const storage = createAdminClient().storage.from(WEBP_BUCKET);
    const path = `${imageId}.webp`;
    const uploaded = await storage.upload(path, webp, { contentType: "image/webp", cacheControl: "31536000", upsert: true });
    if (uploaded.error) throw uploaded.error;
    const url = storage.getPublicUrl(path).data.publicUrl;
    await database`update private.fight_group_images set webp_url = ${url} where id = ${imageId}`;
}
