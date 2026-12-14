import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import postgres from "postgres";
import { randomJoinCode } from "@/lib/domain/fights/join-code";
import type { AiStepRecord } from "@/lib/types/ai/step";
import type { FightImageRunner } from "@/lib/types/fight-images/fight-image";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { insertAiStep } from "./ai-steps-supabase-query";
import { deleteAccount } from "./delete-account-supabase-query";
import {
    claimFightImage,
    claimFightImageRetry,
    enqueueChangedFightImages,
    finishFightImageAttempt,
    readFightImage,
    readOpenFightImageIds,
    readUnconvertedFightImages,
    recordFightImageRetry,
    recordFightImageWebpFailure,
    saveFightImageRun,
} from "./fight-images-supabase-query";
import { readFightSnapshot } from "./fight-snapshot-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SECRET_KEY = env.SUPABASE_TEST_SERVICE_KEY;
const database = postgres(env.DATABASE_URL, { max: 2 });
after(() => database.end());

const image = "https://supabase.tryblend.ai/storage/v1/object/public/generated/a/group.png";
const webp = "http://127.0.0.1:54321/storage/v1/object/public/fight-group-images/group.webp";

test("a fight image waits for two runners, folds changes, respects the daily allowance and shows only to members", async (t) => {
    const [owner, peer, outsider] = [randomUUID(), randomUUID(), randomUUID()];
    const fight = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fight}`;
        await database`delete from auth.users where id in (${owner}, ${peer}, ${outsider})`;
    });
    await database`insert into auth.users (id) values (${owner}), (${peer}), (${outsider})`;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fight}, ${owner}, 'Group image', 'live', now() - interval '1 day', now() + interval '6 days',
            'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at)
        values (${fight}, ${owner}, 'accepted', now() - interval '1 minute')
    `;
    const rows = () => database`
        select status, due_at > now() + interval '59 minutes' as waits_an_hour, attempts, error
        from private.fight_group_images where fight_id = ${fight} order by created_at, id
    `;

    await enqueueChangedFightImages({ fightIds: [fight] }, database);
    assert.equal((await rows()).length, 0, "one runner gets no image");

    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at)
        values (${fight}, ${peer}, 'invited', null)
    `;
    await enqueueChangedFightImages({ fightIds: [fight] }, database);
    assert.equal((await rows()).length, 0, "an invitation is not a runner");

    await database`update public.fight_members set state = 'accepted', accepted_at = now() where fight_id = ${fight} and user_id = ${peer}`;
    assert.deepEqual(await enqueueChangedFightImages({ userId: outsider }, database), [], "a user's scope is only the fights they run in");
    const [opened] = await enqueueChangedFightImages({ userId: peer }, database);
    assert.ok(opened);
    await database`update public.profiles set companion_id = 'fox' where id = ${peer}`;
    const levels = randomUUID();
    const [resting, fit] = ["resting", "fit"].map((stage) => `https://supabase.tryblend.ai/storage/v1/object/public/generated/a/${stage}.png`);
    await database`
        insert into private.ai_library_images (request_id, user_id, workflow, description, stage, image_url)
        values (${levels}, ${owner}, 'fitness', 'Dog', 'resting', ${resting}), (${levels}, ${owner}, 'fitness', 'Dog', 'fit', ${fit})
    `;
    await database`update public.profiles set companion_id = 'custom', companion_prompt = 'Dog', companion_image_url = ${resting} where id = ${owner}`;
    assert.deepEqual(await enqueueChangedFightImages({ fightIds: [fight] }, database), []);
    assert.deepEqual(
        (await rows()).map((row) => [row.status, row.waits_an_hour]),
        [["waiting", true]],
        "a join and a companion change inside the hour fold into one image",
    );
    assert.ok((await readOpenFightImageIds(database)).includes(opened));
    assert.equal((await readFightImage(opened, database))?.status, "waiting");
    const early = await claimFightImage(opened, database);
    assert.equal(early?.status === "waiting" && early.wakeAt.getTime() > Date.now() + 59 * 60_000, true, "nothing starts before the hour");

    await database`update private.fight_group_images set due_at = now() - interval '1 second' where fight_id = ${fight}`;
    const claimed = await claimFightImage(opened, database);
    if (claimed?.status !== "running") assert.fail("a due image is claimed");
    assert.equal(claimed.job.status, "running");
    assert.equal(claimed.job.attempts, 1);
    assert.deepEqual(claimed.job.runners?.map((runner) => runner.userId), [owner, peer]);
    assert.deepEqual(
        claimed.cast.map((row) => [row.user_id, row.is_owner, row.companion_id, row.companion_image_url]),
        [[owner, true, "custom", fit], [peer, false, "fox", null]],
        "a custom character runs in its Pushing pose, not the equipped Resting one",
    );
    await saveFightImageRun(
        claimed.job.id,
        { layout: "trail", runners: [{ userId: owner }, { userId: peer }], workflowId: "workflow", inputs: {}, runId: "run-1" },
        database,
    );
    await finishFightImageAttempt(claimed.job.id, { runId: "run-1", imageUrl: image, check: "{}", problems: [], pass: true }, database);

    assert.equal(
        (await readFightSnapshot(peer, "UTC", database)).fights.find((item) => item.id === fight)?.group_image_url,
        image,
        "Blend's PNG shows until the WebP copy exists",
    );
    assert.ok((await readUnconvertedFightImages(database)).some((row) => row.id === claimed.job.id));
    await database`update private.fight_group_images set webp_url = ${webp} where id = ${claimed.job.id}`;
    assert.ok(!(await readUnconvertedFightImages(database)).some((row) => row.id === claimed.job.id));
    const member = await readFightSnapshot(peer, "UTC", database);
    assert.equal(member.fights.find((item) => item.id === fight)?.group_image_url, webp, "the WebP copy is served once it exists");
    const ready = member.fights.find((item) => item.id === fight)?.group_image;
    if (!ready) assert.fail("a ready image comes with group_image");
    const { drawn_at: drawnAt, ...drawn } = ready;
    assert.deepEqual(
        drawn,
        { url: webp, runner_ids: [owner, peer], next_at: null, drawing: false },
        "group_image names the runners drawn on it while nothing waits or draws",
    );
    const [finished] = await database`
        select to_jsonb(finished_at) #>> '{}' as drawn_at from private.fight_group_images where id = ${claimed.job.id}
    `;
    assert.equal(drawnAt, finished.drawn_at, "drawn_at is when the image finished");
    for (const role of ["anon", "authenticated"]) {
        await assert.rejects(database.begin(async (sql) => {
            await sql`set local role ${sql(role)}`;
            await sql`select * from private.fight_group_images`;
        }), /permission denied/);
    }
    const outsiderSees = () => database.begin(async (sql) => {
        await sql`set local role fitfight_backend_reader`;
        await sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: outsider, role: "authenticated" })}, true)`;
        return sql`select status, image_url, due_at, runners from private.fight_group_images where fight_id = ${fight}`;
    });
    assert.equal((await outsiderSees()).length, 0, "the backend reader sees an image only for a member");
    await assert.rejects(database.begin(async (sql) => {
        await sql`set local role fitfight_backend_reader`;
        await sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: peer, role: "authenticated" })}, true)`;
        await sql`select inputs from private.fight_group_images where fight_id = ${fight}`;
    }), /permission denied/, "the backend reader still sees only the columns the snapshot reads");
    const groupImage = async () =>
        (await readFightSnapshot(peer, "UTC", database)).fights.find((item) => item.id === fight)?.group_image;

    await enqueueChangedFightImages({ fightIds: [fight] }, database);
    assert.equal((await rows()).length, 1, "the same runners and companions do not draw again");

    const restingKey = createHash("md5").update([`${owner}:custom:${resting}`, `${peer}:fox:`].sort().join(",")).digest("hex");
    await database`update private.fight_group_images set cast_key = ${restingKey} where id = ${claimed.job.id}`;
    const [secondId] = await enqueueChangedFightImages({ fightIds: [fight] }, database);
    assert.equal((await rows()).length, 2, "an image drawn from the Resting picture draws again from the Pushing one");

    await database`update public.profiles set companion_id = 'otter', companion_prompt = null where id = ${owner}`;
    assert.deepEqual(await enqueueChangedFightImages({ fightIds: [fight] }, database), [], "the waiting image takes the change");
    const waiting = await groupImage();
    const [due] = await database`
        select to_jsonb(due_at) #>> '{}' as next_at from private.fight_group_images where id = ${secondId}
    `;
    assert.equal(waiting?.next_at, due.next_at, "next_at is when the waiting image is due");
    assert.deepEqual([waiting?.url, waiting?.drawing], [webp, false], "the ready image stays while the next one waits");
    assert.equal((await outsiderSees()).length, 0, "an outsider does not see the waiting image");
    await database`update private.fight_group_images set due_at = now() - interval '1 second' where fight_id = ${fight} and status = 'waiting'`;
    const second = await claimFightImage(secondId, database);
    if (second?.status !== "running") assert.fail("the second image is claimed");
    const running = await groupImage();
    assert.deepEqual([running?.url, running?.next_at, running?.drawing], [webp, null, true], "drawing is true while the next image runs");
    assert.equal((await outsiderSees()).length, 0, "an outsider does not see the running image");
    await database`
        insert into public.fight_members (fight_id, user_id, state)
        values (${fight}, ${outsider}, 'invited')
    `;
    const invited = (await readFightSnapshot(outsider, "UTC", database)).fights.find((item) => item.id === fight);
    assert.equal(invited?.group_image_url, webp, "invitees keep the photo URL used by older builds");
    assert.equal(invited?.group_image, null, "pending invitations do not reveal runner IDs or drawing details");

    await database`update private.fight_group_images set run_id = 'run-2' where id = ${second.job.id}`;
    const failure = { imageUrl: null, check: null, problems: ["facing left: 1"], pass: false };
    await finishFightImageAttempt(second.job.id, { ...failure, runId: "run-older" }, database);
    const [stillRunning] = await database`select status from private.fight_group_images where id = ${second.job.id}`;
    assert.equal(stillRunning.status, "running", "a step holding an older run cannot close the current attempt");
    await finishFightImageAttempt(second.job.id, { ...failure, runId: "run-2" }, database);
    assert.deepEqual(await groupImage(), ready, "a failed image leaves the last ready one with nothing waiting or drawing");

    await database`update public.profiles set companion_id = 'fox' where id = ${owner}`;
    const [thirdId] = await enqueueChangedFightImages({ fightIds: [fight] }, database);
    await database`update private.fight_group_images set due_at = now() - interval '1 second' where fight_id = ${fight} and status = 'waiting'`;
    const third = await claimFightImage(thirdId, database);
    assert.equal(third?.status === "waiting" && third.wakeAt.getTime() > Date.now() + 23 * 3_600_000, true, "a third image in 24 hours waits");
    const [held] = await database`
        select due_at > now() + interval '23 hours' as next_day from private.fight_group_images
        where fight_id = ${fight} and status = 'waiting'
    `;
    assert.equal(held.next_day, true, "it is pushed to when the first of the two frees");
    assert.equal(
        member.fights.find((item) => item.id === fight)?.group_image_url,
        (await readFightSnapshot(owner, "UTC", database)).fights.find((item) => item.id === fight)?.group_image_url,
        "a failed image keeps the last ready one",
    );

    await database`update private.fight_group_images set due_at = now() - interval '1 second' where fight_id = ${fight} and status = 'waiting'`;
    await database`update private.fight_group_images set started_at = now() - interval '25 hours' where fight_id = ${fight} and status <> 'waiting'`;
    await database`update public.fights set ends_at = now() - interval '1 minute' where id = ${fight}`;
    assert.deepEqual(await claimFightImage(thirdId, database), { status: "cancelled" });
    assert.deepEqual(
        (await rows()).map((row) => row.status),
        ["ready", "failed", "cancelled"],
        "a fight that ended cancels its waiting image and keeps every row",
    );
});

test("a fight whose image could not start queues again; a judged failure waits for a new change", async (t) => {
    const [owner, peer] = [randomUUID(), randomUUID()];
    const fight = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fight}`;
        await database`delete from auth.users where id in (${owner}, ${peer})`;
    });
    await database`insert into auth.users (id) values (${owner}), (${peer})`;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fight}, ${owner}, 'Group image retry', 'scheduled', now() + interval '1 day', now() + interval '8 days',
            'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at)
        values (${fight}, ${owner}, 'accepted', now() - interval '2 minutes'), (${fight}, ${peer}, 'accepted', now())
    `;
    const open = () => enqueueChangedFightImages({ fightIds: [fight] }, database);
    const claimAndFail = async (id: string, requeue: boolean) => {
        await database`update private.fight_group_images set due_at = now() - interval '1 second' where id = ${id}`;
        const claimed = await claimFightImage(id, database);
        if (claimed?.status !== "running") assert.fail("the image is claimed");
        assert.equal(claimed.job.fight_id, fight);
        await finishFightImageAttempt(
            claimed.job.id,
            { runId: null, imageUrl: null, check: null, problems: ["start failed: Blend 502"], pass: false, requeue },
            database,
        );
    };

    const [first] = await open();
    await claimAndFail(first, true);
    const [again] = await open();
    assert.ok(again, "a start that never reached Blend tries again");
    await claimAndFail(again, false);
    assert.deepEqual(await open(), [], "a judged failure keeps the previous image until the runners change");
});

test("one step claims a retry before paying, and a retry that never started after no answer queues the fight again", async (t) => {
    const [owner, peer] = [randomUUID(), randomUUID()];
    const fight = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fight}`;
        await database`delete from auth.users where id in (${owner}, ${peer})`;
    });
    await database`insert into auth.users (id) values (${owner}), (${peer})`;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fight}, ${owner}, 'Group image claim', 'live', now() - interval '1 day', now() + interval '6 days',
            'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at)
        values (${fight}, ${owner}, 'accepted', now() - interval '2 minutes'), (${fight}, ${peer}, 'accepted', now())
    `;
    const [imageId] = await enqueueChangedFightImages({ fightIds: [fight] }, database);
    await database`update private.fight_group_images set due_at = now() - interval '1 second' where fight_id = ${fight}`;
    const claimed = await claimFightImage(imageId, database);
    assert.ok(claimed?.status === "running");
    assert.equal(claimed?.job.fight_id, fight);
    await saveFightImageRun(claimed.job.id, { layout: "trail", runners: [], workflowId: "workflow", inputs: {}, runId: "run-1" }, database);
    const row = async () => {
        const [current] = await database`
            select status, attempts, run_id, jsonb_array_length(attempt_log)::int as logged
            from private.fight_group_images where id = ${claimed.job.id}
        `;
        return { ...current };
    };

    const timedOut = { runId: "run-1", imageUrl: null, check: null, problems: ["run timed out"] };
    assert.equal(await claimFightImageRetry(claimed.job.id, timedOut, database), true);
    assert.equal(await claimFightImageRetry(claimed.job.id, timedOut, database), false, "a second step holding the same run starts nothing");
    assert.deepEqual(await row(), { status: "running", attempts: 2, run_id: null, logged: 1 });
    await finishFightImageAttempt(claimed.job.id, { ...timedOut, imageUrl: image, problems: [], pass: true }, database);
    assert.equal((await row()).status, "running", "a step holding the claimed run cannot close the new attempt");

    await recordFightImageRetry(claimed.job.id, "run-2", database);
    await recordFightImageRetry(claimed.job.id, "run-other", database);
    assert.equal((await row()).run_id, "run-2", "only the claimed retry records its run");

    assert.equal(await claimFightImageRetry(claimed.job.id, { ...timedOut, runId: "run-2" }, database), true);
    await finishFightImageAttempt(
        claimed.job.id,
        { runId: null, imageUrl: null, check: null, problems: ["retry start failed: ai_start_unconfirmed"], pass: false, requeue: true },
        database,
    );
    assert.deepEqual(await row(), { status: "failed", attempts: 3, run_id: null, logged: 3 });
    await enqueueChangedFightImages({ fightIds: [fight] }, database);
    const [open] = await database`
        select count(*)::int as n from private.fight_group_images where fight_id = ${fight} and status = 'waiting'
    `;
    assert.equal(open.n, 1, "the fight queues again for a new picture");
});

test("a ready picture whose WebP copy fails three times keeps its PNG and is no longer picked", async (t) => {
    const owner = randomUUID();
    const fight = randomUUID();
    const imageId = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fight}`;
        await database`delete from auth.users where id = ${owner}`;
    });
    await database`insert into auth.users (id) values (${owner})`;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fight}, ${owner}, 'Group image WebP', 'live', now() - interval '1 day', now() + interval '6 days',
            'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into private.fight_group_images (id, fight_id, status, due_at, finished_at, image_url)
        values (${imageId}, ${fight}, 'ready', now(), now(), ${image})
    `;
    const picked = async () => (await readUnconvertedFightImages(database)).some((row) => row.id === imageId);

    await recordFightImageWebpFailure(imageId, "image 404", database);
    await recordFightImageWebpFailure(imageId, "The operation was aborted due to timeout", database);
    assert.equal(await picked(), true, "two failed passes still try again");
    await recordFightImageWebpFailure(imageId, "image 404", database);
    assert.equal(await picked(), false, "the third failure stops the retries");
    const [stored] = await database`select webp_url, attempt_log from private.fight_group_images where id = ${imageId}`;
    assert.equal(stored.webp_url, null, "the PNG stays the served picture");
    assert.deepEqual(
        stored.attempt_log.map((entry: { webp_failed: string }) => entry.webp_failed),
        ["image 404", "The operation was aborted due to timeout", "image 404"],
    );
});

test("a new round of a repeating fight reuses the last image at once until its runners change", async (t) => {
    const [owner, peer, newcomer] = [randomUUID(), randomUUID(), randomUUID()];
    const [series, first, second, third] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    t.after(async () => {
        await database`delete from public.fights where series_id = ${series}`;
        await database`delete from public.fight_series where id = ${series}`;
        await database`delete from auth.users where id in (${owner}, ${peer}, ${newcomer})`;
    });
    await database`insert into auth.users (id) values (${owner}), (${peer}), (${newcomer})`;
    await database`
        insert into public.fight_series (id, owner_id, name, visibility, recurring, duration_seconds, time_zone, join_code)
        values (${series}, ${owner}, 'Weekly', 'invite_only', true, 604800, 'UTC', ${randomJoinCode()})
    `;
    await database`
        insert into public.fights (id, owner_id, name, series_id, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values
            (${first}, ${owner}, 'Weekly', ${series}, 'live', now() - interval '6 days', now() + interval '1 hour', 'UTC', 'highest_total', 'shared'),
            (${second}, ${owner}, 'Weekly', ${series}, 'scheduled', now() + interval '1 hour', now() + interval '8 days', 'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at) values
            (${first}, ${owner}, 'accepted', now()), (${first}, ${peer}, 'accepted', now())
    `;
    const [firstImage] = await enqueueChangedFightImages({ fightIds: [first] }, database);
    await database`update private.fight_group_images set due_at = now() - interval '1 second' where fight_id = ${first}`;
    const claimed = await claimFightImage(firstImage, database);
    if (claimed?.status !== "running") assert.fail("the first round's image is claimed");
    assert.equal(claimed.job.fight_id, first);
    await saveFightImageRun(
        claimed.job.id,
        { layout: "trail", runners: [{ userId: owner }, { userId: peer }], workflowId: "workflow", inputs: {}, runId: "run-1" },
        database,
    );
    await finishFightImageAttempt(claimed.job.id, { runId: "run-1", imageUrl: image, check: "{}", problems: [], pass: true }, database);
    await database`update private.fight_group_images set webp_url = ${webp} where id = ${claimed.job.id}`;

    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at) values
            (${second}, ${owner}, 'accepted', now()), (${second}, ${peer}, 'accepted', now())
    `;
    assert.deepEqual(await enqueueChangedFightImages({ fightIds: [second] }, database), [], "a reused image needs no workflow");
    const reused = await database`select status, image_url, webp_url, started_at from private.fight_group_images where fight_id = ${second}`;
    assert.deepEqual(
        reused.map((row) => [row.status, row.image_url, row.webp_url, row.started_at]),
        [["ready", image, webp, null]],
        "the same runners keep the picture with no wait and no new drawing",
    );
    const reusedImage = (await readFightSnapshot(peer, "UTC", database)).fights.find((item) => item.id === second)?.group_image;
    assert.deepEqual(
        [reusedImage?.url, reusedImage?.runner_ids, reusedImage?.drawing],
        [webp, [owner, peer], false],
        "a reused image names the same runners",
    );

    await database`
        insert into public.fights (id, owner_id, name, series_id, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${third}, ${owner}, 'Weekly', ${series}, 'scheduled', now() + interval '8 days', now() + interval '15 days', 'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at) values
            (${third}, ${owner}, 'accepted', now()), (${third}, ${peer}, 'accepted', now()), (${third}, ${newcomer}, 'accepted', now())
    `;
    await enqueueChangedFightImages({ fightIds: [third] }, database);
    const drawn = await database`select status from private.fight_group_images where fight_id = ${third}`;
    assert.deepEqual(drawn.map((row) => row.status), ["waiting"], "a new runner gets a new picture");
});

test("deleting an account withdraws every picture that drew it and blanks its character, keeping every other row", async (t) => {
    const [sam, alex, bob] = [randomUUID(), randomUUID(), randomUUID()];
    const [ended, live, claimed, owned, other] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const runs = { failed: randomUUID(), ended: randomUUID(), live: randomUUID(), owned: randomUUID(), late: randomUUID(), other: randomUUID() };
    const art = "https://supabase.tryblend.ai/storage/v1/object/public/generated/sam/fit.png";
    const older = "https://supabase.tryblend.ai/storage/v1/object/public/generated/a/older.png";
    const description = "A tall otter in a red cape";
    const runner = (userId: string, kind: "custom" | "stock", rosterName: string, detail: string, artUrl: string): FightImageRunner => ({
        userId, isOwner: false, acceptedAt: null, kind, companionKey: kind === "custom" ? `custom:${artUrl}` : rosterName.toLowerCase(),
        rosterName, description: detail, artUrl,
    });
    const samRunner = runner(sam, "custom", 'Captain "Sam"', description, art);
    const alexRunner = runner(alex, "stock", "Fox", "A small orange fox", "https://supabase.tryblend.ai/storage/v1/object/public/generated/fox.png");
    const bobRunner = runner(bob, "stock", "Otter", "A sleek brown otter", "https://supabase.tryblend.ai/storage/v1/object/public/generated/otter.png");
    const roster = (runners: FightImageRunner[]) =>
        [`Total characters: ${runners.length}`, ...runners.map((item) => `${item.rosterName}: ${item.description}`)].join("\n");
    const check = (runners: FightImageRunner[]) =>
        JSON.stringify({ total: runners.length, counts: runners.map((item) => ({ name: item.rosterName, count: 1 })) });
    let account = "";
    t.after(async () => {
        await database`delete from public.fights where id in (${ended}, ${live}, ${claimed}, ${owned}, ${other})`;
        await database`delete from private.ai_steps where run_id in ${database(Object.values(runs))}`;
        await database`delete from private.custom_character_purchases where account_id = ${account}`;
        await database`delete from private.special_accounts where id = ${account}`;
        await database`delete from auth.users where id in (${sam}, ${alex}, ${bob})`;
    });
    await database`insert into auth.users (id) values (${sam}), (${alex}), (${bob})`;
    await database`update public.profiles set companion_id = 'custom', companion_prompt = ${description}, companion_image_url = ${art} where id = ${sam}`;
    [{ id: account }] = await database`insert into private.special_accounts (user_id, environment) values (${sam}, 'Sandbox') returning id`;
    await database`
        insert into private.custom_character_purchases (account_id, environment, free_claim_key, description, avatar_action_key, name, line)
        values (${account}, 'Sandbox', ${randomUUID()}, ${description}, ${randomUUID()}, 'Captain Sam', 'Never skips leg day')
    `;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        select id, owner_id, 'Pictures', 'live', now() - interval '1 day', now() + interval '6 days', 'UTC', 'highest_total', 'shared'
        from (values (${ended}::uuid, ${alex}::uuid), (${live}, ${alex}), (${claimed}, ${alex}), (${owned}, ${sam}), (${other}, ${alex})) as fight(id, owner_id)
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state, accepted_at)
        select fight_id, user_id, 'accepted', now()
        from (values (${ended}::uuid, ${alex}::uuid), (${ended}, ${sam}), (${live}, ${alex}), (${live}, ${bob}), (${live}, ${sam}),
            (${claimed}, ${alex}), (${claimed}, ${bob}), (${claimed}, ${sam}), (${owned}, ${sam}), (${owned}, ${alex}),
            (${other}, ${alex}), (${other}, ${bob})) as member(fight_id, user_id)
    `;
    await database`update public.fights set ends_at = now() - interval '1 minute' where id = ${ended}`;
    const drawn = (fight: string, runners: FightImageRunner[], run: string, url: string, hoursAgo: number) => database`
        insert into private.fight_group_images
            (fight_id, status, due_at, started_at, finished_at, layout, runners, inputs, run_id, attempts, attempt_log, image_url, webp_url)
        values (${fight}, 'ready', now(), now() - ${hoursAgo + 1} * interval '1 hour', now() - ${hoursAgo} * interval '1 hour', 'trail',
            ${database.json(runners)}, ${database.json({ portraits: [], cast_roster: roster(runners), scene: "A trail" })}, ${run}, 1,
            ${database.json([{ run_id: run, image_url: url, check: check(runners), problems: [] }])}, ${url}, null)
    `;
    await drawn(ended, [samRunner, alexRunner], runs.ended, image, 1);
    await drawn(live, [alexRunner, bobRunner], randomUUID(), older, 48);
    await drawn(live, [samRunner, alexRunner, bobRunner], runs.live, image, 1);
    await drawn(live, [samRunner, alexRunner, bobRunner], runs.failed, image, 2);
    await database`update private.fight_group_images set status = 'failed' where run_id = ${runs.failed}`;
    await drawn(owned, [samRunner, alexRunner], runs.owned, image, 1);
    const [{ id: claimedImage }] = await database`
        insert into private.fight_group_images (fight_id, due_at) values (${claimed}, now()) returning id
    `;
    assert.equal((await claimFightImage(claimedImage, database))?.status, "running");
    await database`update public.fight_members set state = 'withdrawn' where fight_id = ${claimed} and user_id = ${sam}`;
    await database`
        insert into private.fight_group_images (fight_id, status, due_at, started_at, layout, runners, inputs, run_id, attempts)
        values (${other}, 'running', now(), now(), 'trail', ${database.json([alexRunner, bobRunner])}, ${database.json({ cast_roster: "Fox, Otter" })},
            ${runs.other}, 1)
    `;
    const step: AiStepRecord = {
        request_id: null, run_id: runs.ended, workflow: "trail", step: "Count the runners", step_id: randomUUID(), attempt: 1, kind: "text",
        provider: "openrouter", model: "test-model", model_used: null, upstream: null, status: "completed", error: null,
        started_at: new Date(), duration_ms: 100, first_token_ms: null, input_tokens: null, output_tokens: null, reasoning_tokens: null,
        cached_tokens: null, cost_usd: 0.01, cost_source: "provider",
        input: { prompt: `Count these runners.\n${roster([samRunner, alexRunner])}`, images: [image] },
        output: check([samRunner, alexRunner]), code_version: "test",
    };
    const logKeepsPrompt = async (run: string) => {
        const stepId = randomUUID();
        await insertAiStep({ ...step, run_id: run, step_id: stepId }, database);
        const [row] = await database`select input <> '{}'::jsonb and output is not null as kept from private.ai_steps where step_id = ${stepId}`;
        return row.kept;
    };
    for (const run of [runs.ended, runs.live, runs.owned]) assert.equal(await logKeepsPrompt(run), true, "a picture's run logs its prompt");

    await deleteAccount(sam, database);

    const [ownerLog] = await database`select input, output from private.ai_steps where run_id = ${runs.owned}`;
    assert.deepEqual(ownerLog.input, {});
    assert.equal(ownerLog.output, null);
    const [purchase] = await database`select name, line, description from private.custom_character_purchases where account_id = ${account}`;
    assert.deepEqual({ ...purchase }, { name: null, line: null, description: null }, "the character's name and line go too");
    const shown = new Map((await readFightSnapshot(alex, "UTC", database)).fights.map((fight) => [fight.id, fight.group_image_url]));
    assert.equal(shown.get(ended), null, "an ended fight is never redrawn, so it shows no picture");
    assert.equal(shown.get(live), older, "a live fight falls back to its last picture without the deleted runner");
    assert.equal(shown.get(claimed), null);
    assert.equal(shown.has(owned), false, "the deleted account's own fight is gone");
    const [cancelled] = await database`select id from private.fight_group_images where run_id = ${runs.live}`;
    const cancelledJob = await readFightImage(cancelled.id, database);
    assert.equal(cancelledJob?.status, "cancelled");
    assert.deepEqual(cancelledJob.runners, [alexRunner, bobRunner], "a late workflow can still read the other runners");
    const errorStepId = randomUUID();
    await insertAiStep({ ...step, step_id: errorStepId, run_id: runs.late, status: "failed", error: description }, database);
    const [lateError] = await database`select error from private.ai_steps where step_id = ${errorStepId}`;
    assert.equal(lateError.error, null, "an error after account deletion cannot put the character back in the logs");
    const statuses = await database`
        select fight_id, status, error from private.fight_group_images
        where fight_id in (${ended}, ${live}, ${claimed}, ${other}) order by fight_id, created_at
    `;
    assert.deepEqual(
        statuses.map((row) => [row.fight_id, row.status, row.error]).sort(),
        [
            [ended, "cancelled", "a runner deleted their account"],
            [live, "ready", null],
            [live, "cancelled", null],
            [live, "cancelled", "a runner deleted their account"],
            [claimed, "cancelled", "a runner deleted their account"],
            [other, "running", null],
        ].sort(),
        "pictures with the deleted runner stop showing; every row stays",
    );

    const cast = [samRunner, alexRunner, bobRunner];
    await saveFightImageRun(claimedImage, { layout: "trail", runners: cast, workflowId: "fitfight:trail", inputs: { cast_roster: roster(cast) }, runId: runs.late }, database);
    const [refused] = await database`select runners, inputs, run_id from private.fight_group_images where id = ${claimedImage}`;
    assert.deepEqual(refused.runners.map((runner: FightImageRunner) => runner.userId).sort(), [alex, bob].sort());
    assert.deepEqual([refused.inputs, refused.run_id], [null, null], "a cancelled picture rejects a late run");
    assert.equal(await logKeepsPrompt(runs.failed), false, "a timed-out run cannot log a deleted runner again");
    assert.equal(await logKeepsPrompt(runs.late), false, "a run that started for a cancelled picture logs no prompt");
    assert.equal(await logKeepsPrompt(runs.owned), false, "nor does a run whose picture went with the deleted account's fight");
    assert.equal(await logKeepsPrompt(runs.other), true, "a picture still being drawn logs as before");

    const [checked] = await database`select attempt_log -> 0 ->> 'check' as result from private.fight_group_images where run_id = ${runs.ended}`;
    assert.deepEqual(JSON.parse(checked.result).counts.map((entry: { name: string }) => entry.name), ["", "Fox"]);
    const records = JSON.stringify([
        ...(await database`select runners, inputs, attempt_log, error from private.fight_group_images where fight_id in (${ended}, ${live}, ${claimed})`),
        ...(await database`select input, output, error from private.ai_steps where run_id in (${runs.ended}, ${runs.live}, ${runs.owned}, ${runs.late})`),
    ]).toLowerCase();
    for (const detail of ['captain "sam"', description, art, sam]) assert.equal(records.includes(detail.toLowerCase()), false, detail);
    assert.ok(records.includes("fox: a small orange fox"), "the other runners keep their details");
    assert.equal(
        (await database`select count(*)::int as count from private.ai_steps where run_id in (${runs.ended}, ${runs.live}, ${runs.owned})`)[0].count,
        4,
        "the model logs stay, including those of the deleted account's own fight",
    );

    await enqueueChangedFightImages({ fightIds: [ended] }, database);
    const [redrawn] = await database`select count(*)::int as count from private.fight_group_images where fight_id = ${ended}`;
    assert.equal(redrawn.count, 1, "no new paid drawing for an ended fight");
});
