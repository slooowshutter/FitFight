import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import postgres from "postgres";
import { randomJoinCode } from "@/lib/domain/fights/join-code";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import {
    claimFightImage,
    enqueueChangedFightImages,
    finishFightImageAttempt,
    readFightImage,
    readOpenFightImageIds,
    readUnconvertedFightImages,
    saveFightImageRun,
} from "./fight-images-supabase-query";
import { readFightSnapshot } from "./fight-snapshot-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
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
