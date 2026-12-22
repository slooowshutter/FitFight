import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test, type TestContext } from "node:test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { civilDayBounds, civilDayStamp } from "@/lib/scoring/civil-day";
import type { FightStepCheckpoint } from "@/lib/types/fights/fight-step-checkpoint";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { healthKitActivityBatchSchema } from "@/lib/types/healthkit/healthkit-activity-batch";
import { healthKitAggregateSyncSchema } from "@/lib/types/healthkit/healthkit-aggregate";
import {
    processActivity,
    receiveHealthKitActivity,
} from "./activity-pipeline-supabase-query";
import { closeDueFightsForUser } from "./close-due-fights-supabase-query";
import { syncHealthKitAggregates } from "./healthkit-aggregates-supabase-query";
import { activateStepScoring, getProviderUploadContext } from "./provider-uploads-supabase-query";
import { readSharedProfile } from "./shared-profiles-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
const database = postgres(env.DATABASE_URL, { max: 5 });
after(() => database.end());

const zone = "Europe/Paris";

async function fixture(t: TestContext) {
    const owner = randomUUID();
    const rival = randomUUID();
    const fightId = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fightId}`;
        await database`delete from auth.users where id in (${owner}, ${rival})`;
    });
    await database`insert into auth.users (id) values (${owner}), (${rival})`;
    const [fight] = await database<{ starts_at: string; ends_at: string }[]>`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fightId}, ${owner}, 'Pipeline fixture', 'live',
            date_trunc('day', now() - interval '2 days'), date_trunc('day', now() + interval '5 days'),
            ${zone}, 'highest_total', 'shared')
        returning starts_at::text, ends_at::text
    `;
    for (const userId of [owner, rival]) {
        await database`
            insert into public.fight_members (fight_id, user_id, state, accepted_at)
            values (${fightId}, ${userId}, 'accepted', now())
        `;
    }
    return {
        owner,
        rival,
        fightId,
        startsAt: new Date(fight.starts_at).toISOString(),
        endsAt: new Date(fight.ends_at).toISOString(),
    };
}

function dayTotal(metric: string, day: string, value: number, collectedAt: string) {
    const bounds = civilDayBounds(day, zone);
    return {
        metric,
        day,
        starts_at: bounds.startsAt.toISOString(),
        ends_at: new Date(
            Math.min(bounds.endsAt.getTime(), Date.parse(collectedAt)),
        ).toISOString(),
        value,
        unit: metric === "steps" ? "steps" : "kcal",
    };
}

function workout(id: string, startedAt: string, minutes: number, type = "running") {
    return {
        healthkit_uuid: id,
        started_at: startedAt,
        ended_at: new Date(Date.parse(startedAt) + minutes * 60_000).toISOString(),
        activity_type: type,
        duration_seconds: minutes * 60,
        distance_m: minutes * 150,
        energy_kcal: minutes * 10,
    };
}

async function metrics(userId: string) {
    return database<{ scope: string; scope_key: string; metric: string; value: number }[]>`
        select scope, scope_key, metric, value::float8 as value
        from private.activity_metrics where user_id = ${userId}
        order by scope, scope_key, metric
    `;
}

test("an installed build's Steps upload is received, resolved, and published like before", async (t) => {
    const f = await fixture(t);
    const completeThrough = new Date(Date.now() - 1_000).toISOString();
    const today = civilDayStamp(new Date(completeThrough), zone);
    const request = healthKitAggregateSyncSchema.parse({
        complete_through: completeThrough,
        time_zone: zone,
        merged_days: [dayTotal("steps", today, 4_321, completeThrough)].map(
            ({ day, starts_at, ends_at, value }) => ({ day, starts_at, ends_at, steps: value }),
        ),
        fight_aggregates: [
            {
                fight_id: f.fightId,
                starts_at: f.startsAt,
                ends_at: f.endsAt,
                cutoff_at: completeThrough,
                steps: 12_000,
            },
        ],
        activity_days: [
            { ...dayTotal("active_energy", today, 480, completeThrough) },
            { ...dayTotal("active_energy", today, 480, completeThrough), metric: "workout_count", value: 9, unit: "count" },
        ],
        workouts: [workout(randomUUID(), new Date(Date.now() - 3_600_000).toISOString(), 30)],
    });

    const first = await syncHealthKitAggregates(f.owner, request, database);
    assert.equal(first.processing, "processed");
    const [member] = await database`
        select current_value::float8 as value, rank, selected_source_id is not null as sourced
        from public.fight_members where fight_id = ${f.fightId} and user_id = ${f.owner}
    `;
    assert.deepEqual(member, { value: 12_000, rank: 1, sourced: true });
    const [mirror] = await database`select steps from public.step_days where user_id = ${f.owner} and day = ${today}`;
    assert.equal(mirror.steps, 4_321, "Older builds still read Fight-day calendar Steps");
    const resolved = await metrics(f.owner);
    assert.ok(resolved.some((row) => row.scope === "fight_window" && row.value === 12_000));
    assert.ok(resolved.some((row) => row.metric === "steps" && row.scope === "day" && row.value === 4_321));
    assert.ok(resolved.some((row) => row.metric === "active_energy" && row.value === 480));
    const count = resolved.find((row) => row.metric === "workout_count");
    assert.equal(count?.value, 1, "Workout counts come from workout records, not the client's sum");

    const [before] = await database`select count(*)::int as rows from private.activity_raw where user_id = ${f.owner}`;
    const second = await syncHealthKitAggregates(f.owner, request, database);
    assert.equal(second.processing, "processed");
    const [afterRetry] = await database`select count(*)::int as rows from private.activity_raw where user_id = ${f.owner}`;
    assert.equal(afterRetry.rows, before.rows, "An exact retry adds no raw rows");
    assert.deepEqual(await metrics(f.owner), resolved, "A retry never increments a total");
});

test("source scoring starts once, preserves older rounds and rejects legacy replays on both scoring paths", async (t) => {
    const older = await fixture(t);
    const current = await fixture(t);
    const friends = await fixture(t);
    const founder = await fixture(t);
    await database`update public.fights set host_id = ${founder.owner} where id = ${founder.fightId}`;
    await database`update public.fights set friends = true where id = ${friends.fightId}`;
    await database`update public.fights set starts_at = starts_at - interval '1 millisecond' where id = ${older.fightId}`;
    assert.equal((await getProviderUploadContext(current.owner, database)).source_steps_from, undefined);
    assert.equal((await getProviderUploadContext(friends.owner, database)).daily_steps_from, friends.startsAt);
    await database`insert into private.step_scoring_release (build, created_at) values (500, ${current.startsAt})`;
    t.after(() => database`delete from private.step_scoring_release where build = 500`);
    await activateStepScoring(501, database);
    assert.equal((await getProviderUploadContext(current.owner, database)).source_steps_from, current.startsAt);

    const at = new Date(Date.now() - 3_000).toISOString();
    const later = new Date(Date.now() - 1_000).toISOString();
    const checkpoints: FightStepCheckpoint[] = [];
    let cursor = Date.parse(current.startsAt);
    while (cursor < Date.parse(at)) {
        const day = civilDayStamp(new Date(cursor), zone);
        cursor = Math.min(civilDayBounds(day, zone).endsAt.getTime(), Date.parse(at));
        checkpoints.push({ day, cutoff_at: new Date(cursor).toISOString(), steps: 4_500 });
    }
    const upload = async (owner: string, time: string, updated: boolean) => {
        const { fight_windows } = await getProviderUploadContext(owner, database, new Date(time));
        return syncHealthKitAggregates(owner, healthKitAggregateSyncSchema.parse({
            complete_through: time, time_zone: zone, merged_days: [],
            fight_aggregates: fight_windows.map(({ fight_id, starts_at, ends_at, cutoff_at }) => ({
                fight_id, starts_at, ends_at, cutoff_at, steps: updated ? 4_500 : 9_000,
                ...(updated && { step_rule: "apple_device_v1", step_checkpoints: checkpoints }),
            })),
        }), database);
    };
    assert.equal((await upload(older.owner, at, false)).synced_fights, 1);
    assert.equal((await upload(current.owner, later, false)).synced_fights, 0);
    assert.equal((await upload(current.owner, at, true)).synced_fights, 1);
    assert.equal((await upload(current.owner, later, false)).synced_fights, 0);

    const day = civilDayStamp(new Date(Date.parse(at) - 86_400_000), zone);
    const synced = new Map<string, string>();
    for (const [time, value, updated] of [[at, 9_000, false], [at, 9_000, true], [later, 10_000, false]] as const) {
        const page = healthKitActivityBatchSchema.parse({
            collected_at: time, time_zone: zone,
            totals: [{ ...dayTotal("steps", day, value, time), ...(updated && { apple_steps: 4_500 }) }],
        });
        for (const user of [friends.owner, founder.owner]) {
            assert.deepEqual(await receiveHealthKitActivity(user, page, database),
                { received: 1, processing: "processed" });
            const [member] = await database<{ at: string }[]>`
                select last_synced_at::text as at from public.fight_members where user_id = ${user}
            `;
            if (updated) {
                assert.ok(member.at);
                synced.set(user, member.at);
            }
            if (time === later) assert.equal(member.at, synced.get(user), "Old days cannot refresh the score");
        }
        if (time === at && !updated) {
            await database`
                update public.fight_members as member set selected_source_id = source.id
                from public.data_sources as source
                where member.fight_id = ${founder.fightId} and member.user_id = ${founder.owner}
                    and source.user_id = member.user_id and source.provider = 'apple_health'
            `;
        }
    }
    assert.equal((await metrics(friends.owner)).find((row) => row.metric === "steps")?.value, 10_000);
    await database`update public.profiles set time_zone = ${zone} where user_id = ${friends.owner}`;
    const shared = await readSharedProfile(friends.owner, friends.owner, undefined, database);
    assert.equal(shared.step_statistics?.best_day?.steps, 4_500, "A later legacy upload cannot replace Apple steps");
    for (const f of [older, current, friends, founder]) {
        const [member] = await database`
            select current_value::int as steps, rank from public.fight_members
            where fight_id = ${f.fightId} and user_id = ${f.owner}
        `;
        assert.deepEqual(member, { steps: f === older ? 9_000 : 4_500, rank: 1 });
        const snapshots = await database`
            select 1 from private.fight_score_snapshots where fight_id = ${f.fightId} and user_id = ${f.owner}
        `;
        assert.equal(snapshots.length, 1, "Only the eligible reading can publish a snapshot");
    }

    const admin = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    for (const daily of [false, true]) {
        const f = await fixture(t);
        await database`update public.fights set friends = ${daily}, closes_after_grace = false where id = ${f.fightId}`;
        await database`update public.fight_members set accepted_at = ${f.startsAt} where fight_id = ${f.fightId}`;
        for (const user of [f.owner, f.rival]) {
            assert.equal((await upload(user, at, false)).synced_fights, 0);
        }
        const check = (hours: number) => closeDueFightsForUser(
            f.owner, admin, new Date(Date.parse(f.endsAt) + hours * 3_600_000), database,
        );
        assert.deepEqual((await check(0)).fightIds, [f.fightId]);
        assert.deepEqual((await check(23)).fightIds, []);
        assert.deepEqual((await check(24)).fightIds, []);
        assert.deepEqual((await check(72)).fightIds, []);
        const [result] = await database`select state from public.fights where id = ${f.fightId}`;
        assert.equal(result.state, "awaiting_final_sync");
    }
});

test("quarter hours and imported steps stay private and cannot produce scores", async (t) => {
    const f = await fixture(t);
    const at = new Date(Date.now() - 1_000).toISOString();
    const day = civilDayStamp(new Date(Date.now() - 86_400_000), zone);
    const { startsAt, endsAt } = civilDayBounds(day, zone);
    const apple = Array((endsAt.getTime() - startsAt.getTime()) / 900_000).fill(null);
    apple[10] = 500;
    const history = {
        day, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), part: 0, apple,
        entries: ["whoop", "other", "manual"].map((source) => ({
            source, start: startsAt.getTime(), end: endsAt.getTime() + 60_000, steps: 15_000,
        })),
    };
    const input = healthKitActivityBatchSchema.parse({ collected_at: at, time_zone: zone, step_history: [history] });
    for (let i = 0; i < 2; i++) {
        assert.deepEqual(await receiveHealthKitActivity(f.owner, input, database), { received: 1, processing: "processed" });
    }
    const raw = await database`
        select payload, processing_state from private.activity_raw
        where user_id = ${f.owner} and record_type = 'step_history'
    `;
    assert.equal(raw.length, 1);
    assert.deepEqual(raw[0].payload, history);
    assert.equal(raw[0].processing_state, "processed");
    assert.equal((await metrics(f.owner)).length, 0);
    const [scores] = await database`select count(*)::int as rows from private.fight_score_snapshots where user_id = ${f.owner}`;
    assert.equal(scores.rows, 0);
});

test("raw HealthKit samples retain provenance, delete by UUID, and never add to merged Steps", async (t) => {
    const f = await fixture(t);
    const at = new Date(Date.now() - 1_000).toISOString();
    const day = civilDayStamp(new Date(Date.now() - 86_400_000), zone);
    const startedAt = new Date(civilDayBounds(day, zone).startsAt.getTime() + 9 * 3_600_000).toISOString();
    const sample = {
        healthkit_uuid: randomUUID(), metric: "steps", started_at: startedAt,
        ended_at: new Date(Date.parse(startedAt) + 600_000).toISOString(),
        value: 250, unit: "steps", source_bundle_id: "com.apple.health",
        source_name: "Apple Watch", source_version: "12.0", device_model: "Watch",
    };
    const page = healthKitActivityBatchSchema.parse({
        collected_at: at, time_zone: zone,
        totals: [dayTotal("steps", day, 9_000, at)], samples: [sample],
    });
    assert.deepEqual(await receiveHealthKitActivity(f.owner, page, database),
        { received: 2, processing: "processed" });
    const [stored] = await database<{ payload: Record<string, unknown> }[]>`
        select payload from private.activity_raw where user_id = ${f.owner}
            and record_kind = 'sample'
    `;
    assert.equal(stored.payload.source_bundle_id, "com.apple.health");
    assert.ok((await metrics(f.owner)).some((row) => row.scope === "sample" && row.value === 250));
    assert.equal((await metrics(f.owner)).find((row) => row.scope === "day" && row.metric === "steps")?.value,
        9_000, "Raw samples cannot inflate Apple's total");

    await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: new Date().toISOString(), time_zone: zone, samples: [sample],
    }), database);
    const [count] = await database`
        select count(*)::int as n from private.activity_raw
        where user_id = ${f.owner} and record_kind = 'sample'
    `;
    assert.equal(count.n, 1, "A second device with the same UUID and content is idempotent");

    const deleted = await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: new Date().toISOString(), time_zone: zone,
        deleted_samples: [{ healthkit_uuid: sample.healthkit_uuid, metric: "steps" }],
    }), database);
    assert.deepEqual(deleted.affected_samples, [{
        metric: "steps", starts_at: sample.started_at, ends_at: sample.ended_at,
    }]);
    await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: new Date().toISOString(), time_zone: zone, samples: [sample],
    }), database);
    assert.ok(!(await metrics(f.owner)).some((row) => row.scope === "sample"),
        "A delayed sample replay cannot resurrect a deletion");
    assert.equal((await metrics(f.owner)).find((row) => row.scope === "day" && row.metric === "steps")?.value,
        9_000, "The official total is replaced only by an explicit merged reading");
});

test("two devices, deletions, stale replays and corrections converge on one effective history", async (t) => {
    const f = await fixture(t);
    const collectedAt = new Date(Date.now() - 60_000).toISOString();
    const later = new Date(Date.now() - 1_000).toISOString();
    const yesterday = civilDayStamp(new Date(Date.now() - 86_400_000), zone);
    const run = workout(randomUUID(), civilDayBounds(yesterday, zone).startsAt.toISOString().replace(/T.*/, "T09:00:00.000Z"), 40);
    const walk = workout(randomUUID(), run.ended_at, 20, "walking");

    const phone = healthKitActivityBatchSchema.parse({
        collected_at: collectedAt,
        time_zone: zone,
        totals: [dayTotal("steps", yesterday, 9_000, collectedAt)],
        workouts: [run, walk],
    });
    assert.deepEqual(await receiveHealthKitActivity(f.owner, phone, database), { received: 3, processing: "processed" });
    const watch = healthKitActivityBatchSchema.parse({ ...phone, collected_at: later, totals: [] });
    await receiveHealthKitActivity(f.owner, watch, database);
    const workoutRows = await database`
        select record_key from private.activity_raw where user_id = ${f.owner} and record_kind = 'workout'
    `;
    assert.equal(workoutRows.length, 2, "The same workout from a second device is one record");
    let resolved = await metrics(f.owner);
    assert.equal(resolved.find((row) => row.metric === "workout_count")?.value, 2);
    assert.equal(resolved.find((row) => row.metric === "workout_time")?.value, 3_600);
    assert.ok(resolved.some((row) => row.scope === "workout" && row.metric === "distance" && row.value === 6_000));
    assert.ok(resolved.some((row) => row.scope === "workout" && row.metric === "active_energy" && row.value === 400));

    await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: later, time_zone: zone, deleted_workouts: [run.healthkit_uuid.toUpperCase()],
    }), database);
    await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: new Date().toISOString(), time_zone: zone, workouts: [run],
    }), database);
    resolved = await metrics(f.owner);
    assert.equal(new Set(resolved.filter((row) => row.scope === "workout").map((row) => row.scope_key)).size,
        1, "A replay cannot resurrect a deleted workout");
    assert.equal(resolved.find((row) => row.metric === "workout_count")?.value, 1);
    assert.equal(resolved.find((row) => row.metric === "walk_run_workout_distance")?.value, 3_000);

    await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: new Date(Date.now() + 1_000).toISOString(),
        time_zone: zone,
        workouts: [{ ...walk, distance_m: null }],
    }), database);
    resolved = await metrics(f.owner);
    assert.ok(!resolved.some((row) => row.scope === "workout" && row.metric === "distance"),
        "A corrected workout removes an absent measurement");
    assert.ok(!resolved.some((row) => row.metric === "walk_run_workout_distance"),
        "Derived distance disappears when its only input is removed");

    for (const [value, at] of [[9_500, later], [9_000, new Date().toISOString()]] as const) {
        await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
            collected_at: at, time_zone: zone, totals: [dayTotal("steps", yesterday, value, at)],
        }), database);
    }
    resolved = await metrics(f.owner);
    assert.equal(
        resolved.find((row) => row.scope === "day" && row.metric === "steps")?.value,
        9_000,
        "A correction that returns to an earlier total selects it again",
    );
    await database`update public.profiles set time_zone = ${zone} where user_id = ${f.owner}`;
    const shared = await readSharedProfile(f.owner, f.owner, undefined, database);
    assert.equal(shared.step_statistics?.best_day?.steps, 9_000, "Profiles read the corrected measurement");
});

test("a processing failure keeps the received page, and the worker resumes it", async (t) => {
    const f = await fixture(t);
    const collectedAt = new Date(Date.now() - 1_000).toISOString();
    const day = civilDayStamp(new Date(collectedAt), zone);
    await database`alter table private.activity_metrics add constraint activity_metrics_test_block check (metric <> 'active_energy')`;
    t.after(() => database`alter table private.activity_metrics drop constraint if exists activity_metrics_test_block`);
    const page = healthKitActivityBatchSchema.parse({
        collected_at: collectedAt,
        time_zone: zone,
        totals: [dayTotal("active_energy", day, 300, collectedAt)],
    });
    assert.deepEqual(await receiveHealthKitActivity(f.owner, page, database), { received: 1, processing: "pending" });
    const [failed] = await database`select processing_state, processing_error is not null as has_error from private.activity_raw where user_id = ${f.owner}`;
    assert.deepEqual(failed, { processing_state: "failed", has_error: true });
    await database`update private.activity_raw set processing_attempts = 5 where user_id = ${f.owner}`;
    assert.equal(await processActivity({ userId: f.owner }, database), "processed",
        "Exhausted failures are never claimed again, so they cannot keep the acknowledgement pending");
    const [exhausted] = await database`select processing_state from private.activity_raw where user_id = ${f.owner}`;
    assert.equal(exhausted.processing_state, "failed", "An exhausted failure stays recorded as failed");
    await database`update private.activity_raw set processing_attempts = 1 where user_id = ${f.owner}`;

    await database`alter table private.activity_metrics drop constraint activity_metrics_test_block`;
    assert.deepEqual(await receiveHealthKitActivity(f.owner, page, database), { received: 1, processing: "processed" },
        "Resending an acknowledged page adds nothing and lets the pending work finish");
    await processActivity({ limit: 500, budgetMs: 1_000 }, database);
    const [processed] = await database`select processing_state from private.activity_raw where user_id = ${f.owner}`;
    assert.equal(processed.processing_state, "processed");
    assert.equal((await metrics(f.owner)).find((row) => row.metric === "active_energy")?.value, 300);
});

test("a Steps upload resolves only its own readings and leaves the activity import to its worker", async (t) => {
    const f = await fixture(t);
    const first = new Date(Date.now() - 60_000).toISOString();
    const later = new Date(Date.now() - 1_000).toISOString();
    const upload = (completeThrough: string, steps: number) =>
        syncHealthKitAggregates(f.owner, healthKitAggregateSyncSchema.parse({
            complete_through: completeThrough, time_zone: zone, merged_days: [],
            fight_aggregates: [{ fight_id: f.fightId, starts_at: f.startsAt, ends_at: f.endsAt, cutoff_at: completeThrough, steps }],
        }), database);
    assert.equal((await upload(first, 3_000)).processing, "processed");
    const day = civilDayStamp(new Date(first), zone);
    const energy = { ...dayTotal("active_energy", day, 610, first), time_zone: zone };
    const [imported] = await database<{ id: string }[]>`
        insert into private.activity_raw (user_id, source_id, record_kind, record_type, record_key, starts_at, ends_at,
            time_zone, payload, payload_hash, collected_at)
        select ${f.owner}, id, 'total', 'active_energy', ${`day:${day}`}, ${energy.starts_at}, ${energy.ends_at}, ${zone},
            ${database.json(energy)}, repeat('b', 64), ${first}
        from public.data_sources where user_id = ${f.owner}
        returning id
    `;
    const importState = async () => (await database<{ processing_state: string }[]>`
        select processing_state from private.activity_raw where id = ${imported.id}
    `)[0].processing_state;

    assert.equal((await upload(later, 4_000)).processing, "processed");
    const [member] = await database`select current_value::float8 as value from public.fight_members
        where fight_id = ${f.fightId} and user_id = ${f.owner}`;
    assert.equal(member.value, 4_000);
    assert.equal(await importState(), "pending", "A Steps upload never claims the activity import's rows");

    const ownReading = database`
        update private.activity_raw set processing_state = 'processing', lease_expires_at = now() + interval '5 minutes'
        where user_id = ${f.owner} and record_key = ${`fight:${f.fightId}`} and collected_at = ${later}
    `;
    assert.equal((await ownReading).count, 1);
    assert.equal((await upload(later, 4_000)).processing, "pending",
        "An exact replay reports its reading while another worker still holds it");
    await database`
        update private.activity_raw set processing_state = 'pending', lease_expires_at = null
        where user_id = ${f.owner} and record_key = ${`fight:${f.fightId}`} and collected_at = ${later}
    `;
    assert.equal((await upload(later, 4_000)).processing, "processed",
        "An exact replay resumes its own interrupted reading");
    const [replayed] = await database`select processing_state from private.activity_raw
        where user_id = ${f.owner} and record_key = ${`fight:${f.fightId}`} and collected_at = ${later}`;
    assert.equal(replayed.processing_state, "processed");
    assert.equal(await importState(), "pending");

    assert.equal(await processActivity({ userId: f.owner }, database), "processed");
    assert.equal(await importState(), "processed");
    assert.equal((await metrics(f.owner)).find((row) => row.metric === "active_energy")?.value, 610);
});

test("late data cannot change a final Fight, and workouts never add to merged daily totals", async (t) => {
    const f = await fixture(t);
    const completeThrough = new Date(Date.now() - 1_000).toISOString();
    const aggregate = {
        fight_id: f.fightId, starts_at: f.startsAt, ends_at: f.endsAt, cutoff_at: completeThrough, steps: 5_000,
    };
    await syncHealthKitAggregates(f.owner, healthKitAggregateSyncSchema.parse({
        complete_through: completeThrough, time_zone: zone, merged_days: [], fight_aggregates: [aggregate],
    }), database);
    await database`update public.fights set state = 'final' where id = ${f.fightId}`;
    const lateAt = new Date().toISOString();
    await database`
        insert into private.activity_raw (user_id, source_id, record_kind, record_type, record_key, starts_at, ends_at,
            time_zone, payload, payload_hash, collected_at)
        select ${f.owner}, id, 'total', 'steps', ${`fight:${f.fightId}`}, ${f.startsAt}, ${lateAt}, ${zone},
            ${database.json({ ...aggregate, cutoff_at: lateAt, time_zone: zone, steps: 99_999, step_checkpoints: null })},
            repeat('a', 64), ${lateAt}
        from public.data_sources where user_id = ${f.owner}
    `;
    await processActivity({ userId: f.owner }, database);
    const [member] = await database`select final_value::float8 as value from public.fight_members where fight_id = ${f.fightId} and user_id = ${f.owner}`;
    assert.equal(member.value, 5_000, "A finalized result keeps its frozen value");

    const day = civilDayStamp(new Date(completeThrough), zone);
    await receiveHealthKitActivity(f.owner, healthKitActivityBatchSchema.parse({
        collected_at: completeThrough,
        time_zone: zone,
        totals: [dayTotal("active_energy", day, 700, completeThrough)],
        workouts: [workout(randomUUID(), new Date(Date.now() - 7_200_000).toISOString(), 30)],
    }), database);
    const resolved = await metrics(f.owner);
    assert.equal(resolved.find((row) => row.metric === "active_energy")?.value, 700,
        "Workout energy is never added to Apple's merged daily energy");
});

test("the newest reading is published without finalizing, and an exact-end reading completes the member", async (t) => {
    const f = await fixture(t);
    const midFight = new Date(Date.now() - 1_000).toISOString();
    const upload = (completeThrough: string, cutoffAt: string, steps: number) =>
        syncHealthKitAggregates(f.owner, healthKitAggregateSyncSchema.parse({
            complete_through: completeThrough, time_zone: zone, merged_days: [],
            fight_aggregates: [{ fight_id: f.fightId, starts_at: f.startsAt, ends_at: f.endsAt, cutoff_at: cutoffAt, steps }],
        }), database);
    await upload(midFight, midFight, 7_000);
    let [member] = await database`
        select current_value::float8 as value, final_value, finalized_at, final_steps_complete, rank
        from public.fight_members where fight_id = ${f.fightId} and user_id = ${f.owner}
    `;
    assert.deepEqual(member, { value: 7_000, final_value: null, finalized_at: null, final_steps_complete: false, rank: 1 });

    await database`
        insert into private.notification_intents (idempotency_key, user_id, fight_id, kind, slot, not_before, expires_at, route, copy_key)
        values (${`test:${f.fightId}`}, ${f.owner}, ${f.fightId}, 'grace_reminder', 't12', now(), now() + interval '1 day', '/', 'test')
    `;
    await database`update public.fights set ends_at = ${midFight}::timestamptz + interval '1 second', state = 'awaiting_final_sync' where id = ${f.fightId}`;
    const [ended] = await database<{ ends_at: string }[]>`select ends_at::text from public.fights where id = ${f.fightId}`;
    const endsAt = new Date(ended.ends_at).toISOString();
    await syncHealthKitAggregates(f.owner, healthKitAggregateSyncSchema.parse({
        complete_through: new Date().toISOString(), time_zone: zone, merged_days: [],
        fight_aggregates: [{ fight_id: f.fightId, starts_at: f.startsAt, ends_at: endsAt, cutoff_at: endsAt, steps: 7_500 }],
    }), database);
    [member] = await database`
        select current_value::float8 as value, finalized_at, final_steps_complete
        from public.fight_members where fight_id = ${f.fightId} and user_id = ${f.owner}
    `;
    assert.deepEqual(member, { value: 7_500, finalized_at: null, final_steps_complete: true });
    const [intent] = await database`select status from private.notification_intents where fight_id = ${f.fightId}`;
    assert.equal(intent.status, "skipped", "Complete members get no grace reminder");
});
