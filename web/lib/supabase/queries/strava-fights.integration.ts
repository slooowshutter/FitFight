import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { after, test, type TestContext } from "node:test";
import postgres from "postgres";
import { STRAVA_FIGHT_MESSAGES, StravaInviteeError } from "@/lib/domain/fights/strava-fight-access";
import { ApiError } from "@/lib/http";
import { civilDayBounds, civilDayStamp } from "@/lib/scoring/civil-day";
import { createFightSchema, type CreateFightInput } from "@/lib/types/fights/create-fight";
import { updateFightRequestSchema } from "@/lib/types/fights/update-fight";
import type { FightMetricSnapshot } from "@/lib/types/fights/fight-snapshot";
import type { StravaFightAccess } from "@/lib/types/fights/strava-score";
import { healthKitActivityBatchSchema } from "@/lib/types/healthkit/healthkit-activity-batch";
import { healthKitAggregateSyncSchema } from "@/lib/types/healthkit/healthkit-aggregate";
import type { StravaSettings } from "@/lib/types/strava/strava";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { acceptFightParticipation } from "./accept-fight-participation-supabase-query";
import { receiveHealthKitActivity } from "./activity-pipeline-supabase-query";
import { readAdminDashboard } from "./admin-dashboard-supabase-query";
import { administerFight } from "./administer-fight-supabase-query";
import { closeDueFightsForUser } from "./close-due-fights-supabase-query";
import { createFight } from "./create-fight-supabase-query";
import { createInvite } from "./create-invite-supabase-query";
import { readDailyStatusRecap } from "./daily-status-supabase-query";
import { declineMembership } from "./decline-membership-supabase-query";
import { readFightSnapshot } from "./fight-snapshot-supabase-query";
import { syncHealthKitAggregates } from "./healthkit-aggregates-supabase-query";
import { updateFight } from "./update-fight-supabase-query";
import {
    getJoinableFightByCode,
    joinCodeCountsStrava,
    joinFight,
    listJoinableFights,
} from "./join-fight-supabase-query";
import { departFightMemberships } from "./membership-departure-supabase-query";
import { getProviderUploadContext } from "./provider-uploads-supabase-query";
import { recalculateFight } from "./recalculate-fight-supabase-query";
import { loadProfileFightFacts } from "./shared-profiles-supabase-query";
import {
    scoreStravaFights,
    setStravaSharing,
    stravaMemberDisconnected,
    stravaMemberReconnected,
} from "./strava-fights-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SECRET_KEY = env.SUPABASE_TEST_SERVICE_KEY;
const database = postgres(env.DATABASE_URL, { max: 5 });
after(() => database.end());

const zone = "Europe/Paris";
const on: StravaSettings = { connect: "testers", friendDisplay: true, webhook: false, origin: "http://127.0.0.1:3000" };
const off: StravaSettings = { ...on, friendDisplay: false };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Person = { id: string; handle: string };

async function people(t: TestContext, count: number): Promise<Person[]> {
    const ids = Array.from({ length: count }, () => randomUUID());
    t.after(async () => {
        await database`delete from public.fights where owner_id = any(${database.array(ids)}::uuid[])`;
        await database`delete from public.fight_series where owner_id = any(${database.array(ids)}::uuid[])`;
        await database`delete from auth.users where id = any(${database.array(ids)}::uuid[])`;
    });
    for (const id of ids) {
        await database`insert into auth.users (id) values (${id})`;
    }
    const rows = await database<Person[]>`
        select user_id as id, handle from public.profiles where user_id = any(${database.array(ids)}::uuid[])
    `;
    return ids.map((id) => rows.find((row) => row.id === id) as Person);
}

/** A Strava login with sealed tokens and every scope, as the connection worker stores it. */
async function connect(person: Person): Promise<string> {
    const [source] = await database<{ id: string }[]>`
        insert into public.data_sources (user_id, provider, source_label, connection_route, capabilities, status)
        values (${person.id}, 'strava', 'Strava', 'oauth', array['read', 'activity:read_all'], 'healthy')
        returning id
    `;
    await database`
        insert into private.strava_connections (
            user_id, source_id, strava_athlete_id, tokens_ciphertext, tokens_iv, tokens_tag,
            access_token_expires_at, granted_scopes, connected_at
        ) values (
            ${person.id}, ${source.id}, ${randomInt(1, 2 ** 47)}, 'c', 'i', 't', now() + interval '6 hours',
            array['read', 'read_all', 'profile:read_all', 'activity:read_all'], now()
        )
    `;
    return source.id;
}

function access(testers: Person[], settings: StravaSettings = on): StravaFightAccess {
    return { settings, testers: testers.map((person) => person.handle), clientId: 1 };
}

/** One synthetic activity; never a copy of a live Strava response. */
async function activity(
    person: Person,
    sourceId: string,
    startDate: Date,
    fields: { distance?: number; sport?: string; garmin?: boolean; manual?: boolean; elapsed?: number } = {},
): Promise<number> {
    const id = randomInt(1, 2 ** 47);
    await database`
        insert into private.strava_activities (
            user_id, source_id, strava_activity_id, name, sport_type, start_date, start_date_local, time_zone,
            distance_m, moving_time_s, elapsed_time_s, elevation_gain_m, manual, flagged, visibility,
            device_name, garmin, summary_fetched_at, last_seen_in_list_at
        ) values (
            ${person.id}, ${sourceId}, ${id}, 'Morning Ride', ${fields.sport ?? "Ride"}, ${startDate},
            ${startDate.toISOString().slice(0, 19)}, ${zone}, ${fields.distance ?? 40_000}, 3_600, ${fields.elapsed ?? 3_900}, 250,
            ${fields.manual ?? false}, false, 'everyone', ${fields.garmin ? "Garmin Edge 1030" : null},
            ${fields.garmin ?? false}, now(), now()
        )
    `;
    return id;
}

function stravaBody(fields: Partial<CreateFightInput> & { startsAt: string; endsAt: string }): CreateFightInput {
    return createFightSchema.parse({
        name: "October Ride",
        timeZone: zone,
        outcomeRule: "highest_total",
        stakeKind: "action",
        actionText: "Buys the croissants",
        visibility: "invite_only",
        recurring: false,
        metric: "distance",
        source: "strava",
        aggregation: "total",
        sportGroup: "rides",
        shareConsentVersion: 1,
        ...fields,
    });
}

function apiError(code: string, status?: number) {
    return (error: unknown) =>
        error instanceof ApiError && error.code === code && (status === undefined || error.status === status);
}

async function members(fightId: string) {
    return database<{ user_id: string; state: string; current_value: number | null; rank: number | null;
        final_value: number | null; score_state: string | null; garmin_sourced: boolean }[]>`
        select user_id, state::text, current_value::float8 as current_value, rank, final_value::float8 as final_value,
            score_state, garmin_sourced
        from public.fight_members where fight_id = ${fightId} order by user_id
    `;
}

function memberOf(snapshot: FightMetricSnapshot, fightId: string, userId: string) {
    const member = snapshot.members.find((row) => row.fight_id === fightId && row.user_id === userId);
    assert.ok(member, `member ${userId} is listed`);
    return member;
}

test("only connected testers who agreed to share start a Strava Fight, and only testers are invited", async (t) => {
    const [alex, leo, theo] = await people(t, 3);
    const window = { startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: new Date(Date.now() + 6 * DAY).toISOString() };
    const testers = access([alex, leo]);
    const body = stravaBody({ ...window, inviteHandles: [leo.handle] });

    await assert.rejects(createFight(alex.id, body, database, access([leo])), apiError("strava_unavailable", 403));
    await assert.rejects(createFight(alex.id, body, database, access([alex, leo], off)), apiError("strava_unavailable", 403));
    await assert.rejects(createFight(alex.id, body, database, testers), apiError("strava_required", 409));
    const alexSource = await connect(alex);
    await assert.rejects(
        createFight(alex.id, { ...body, shareConsentVersion: undefined }, database, testers),
        apiError("strava_consent_required", 409),
    );
    await assert.rejects(createFight(alex.id, { ...body, visibility: "joinable" }, database, testers), apiError("validation", 400));
    await assert.rejects(createFight(alex.id, { ...body, recurring: true }, database, testers), apiError("validation", 400));
    await assert.rejects(
        createFight(alex.id, { ...body, metric: "calories" }, database, testers),
        apiError("invalid_metric", 400),
        "calories wait for the hidden-stats check",
    );
    await assert.rejects(
        createFight(alex.id, { ...body, inviteHandles: [leo.handle, theo.handle] }, database, testers),
        (error: unknown) => error instanceof StravaInviteeError && error.handles.join() === theo.handle,
    );

    const created = await createFight(alex.id, body, database, testers);
    assert.equal(created.state, "live");
    const [fight] = await database`
        select fight.name, fight.metric, fight.metric_source, fight.metric_aggregation, fight.sport_group,
            fight.sport_types, fight.closes_after_grace, fight.final_sync_grace_seconds, fight.metric_definition_version,
            series.visibility::text as visibility, series.recurring
        from public.fights as fight join public.fight_series as series on series.id = fight.series_id
        where fight.id = ${created.id}
    `;
    assert.deepEqual(fight, {
        name: "October Ride", metric: "distance", metric_source: "strava", metric_aggregation: "total",
        sport_group: "rides", sport_types: ["Ride", "GravelRide", "MountainBikeRide", "VirtualRide", "Velomobile", "Handcycle"],
        closes_after_grace: true, final_sync_grace_seconds: 86_400, metric_definition_version: 2,
        visibility: "invite_only", recurring: false,
    });
    const [owner] = await database`
        select score_state, selected_source_id, source_label, acceptance_copy_version
        from public.fight_members where fight_id = ${created.id} and user_id = ${alex.id}
    `;
    assert.deepEqual(owner, { score_state: "counting", selected_source_id: alexSource, source_label: "Strava", acceptance_copy_version: 1 });
    const consents = await database`
        select action, consent_version from private.strava_share_consents where fight_id = ${created.id}
    `;
    assert.deepEqual(consents.map((row) => ({ ...row })), [{ action: "share", consent_version: 1 }]);
    await assert.rejects(
        createInvite(alex.id, created.id, theo.handle, undefined, undefined, testers),
        (error: unknown) => error instanceof StravaInviteeError && error.handles.join() === theo.handle,
        "a later invite also needs someone in the Strava test",
    );
    const [unnamed] = await database`
        select name from public.fights where id = ${(await createFight(
            alex.id, { ...body, name: undefined, startsAt: new Date(Date.now() - 2 * DAY).toISOString() }, database, testers,
        )).id}
    `;
    assert.equal(unnamed.name, "Ride distance", "the catalog label is the default name");
});

test("members join only by username, share on these words, and see totals only while everyone shares", async (t) => {
    const [alex, leo, nina, sam, theo] = await people(t, 5);
    const testers = access([alex, leo, nina, sam]);
    const now = Date.now();
    const sources = new Map<string, string>();
    for (const person of [alex, leo, sam]) sources.set(person.id, await connect(person));
    const { id: fightId } = await createFight(alex.id, stravaBody({
        startsAt: new Date(now - 3 * DAY).toISOString(), endsAt: new Date(now + 4 * DAY).toISOString(),
        inviteHandles: [leo.handle, nina.handle, sam.handle],
    }), database, testers);

    const [{ join_code: code }] = await database<{ join_code: string }[]>`
        select series.join_code from public.fights as fight
        join public.fight_series as series on series.id = fight.series_id where fight.id = ${fightId}
    `;
    for (const metrics of [false, true]) {
        await assert.rejects(
            getJoinableFightByCode(theo.id, code, undefined, undefined, metrics),
            (error: unknown) => error instanceof ApiError && error.status === 404 && error.message === STRAVA_FIGHT_MESSAGES.codeRefused,
        );
        await assert.rejects(
            joinFight(theo.id, { code, start: "now" }, null, undefined, undefined, database, metrics),
            (error: unknown) => error instanceof ApiError && error.status === 404 && error.message === STRAVA_FIGHT_MESSAGES.codeRefused,
        );
    }
    assert.equal(await joinCodeCountsStrava(code, database), true, "/j/[code] explains instead of offering a join");
    const savedAdmin = process.env.FITFIGHT_ADMIN_USER_ID;
    process.env.FITFIGHT_ADMIN_USER_ID = alex.id;
    t.after(() => {
        if (savedAdmin === undefined) delete process.env.FITFIGHT_ADMIN_USER_ID;
        else process.env.FITFIGHT_ADMIN_USER_ID = savedAdmin;
    });
    await assert.rejects(administerFight(alex.id, fightId, { visibility: "joinable" }, database), apiError("conflict", 409));

    const accept = (person: Person, client: { metrics: boolean; shareConsentVersion?: number }) =>
        acceptFightParticipation(person.id, fightId, undefined, "now", new Date(), undefined, database, undefined, client, testers);
    await assert.rejects(accept(leo, { metrics: false, shareConsentVersion: 1 }), (error: unknown) =>
        error instanceof ApiError && error.code === "strava_required" && error.message === STRAVA_FIGHT_MESSAGES.required);
    await assert.rejects(accept(leo, { metrics: true }), apiError("strava_consent_required", 409));
    await assert.rejects(accept(leo, { metrics: true, shareConsentVersion: 2 }), apiError("strava_consent_required", 409));
    await assert.rejects(accept(nina, { metrics: true, shareConsentVersion: 1 }), apiError("strava_required", 409),
        "Nina has not connected Strava yet");
    await assert.rejects(
        acceptFightParticipation(leo.id, fightId, undefined, "now", new Date(), undefined, database, undefined,
            { metrics: true, shareConsentVersion: 1 }, access([alex, leo], off)),
        apiError("strava_unavailable", 403),
    );
    await accept(leo, { metrics: true, shareConsentVersion: 1 });
    await accept(sam, { metrics: true, shareConsentVersion: 1 });

    const day = (offset: number, hour: number) => new Date(now - offset * DAY + hour * HOUR);
    await activity(alex, sources.get(alex.id)!, day(2, 0), { distance: 42_000 });
    await activity(alex, sources.get(alex.id)!, day(1, 0), { distance: 56_500 });
    await activity(alex, sources.get(alex.id)!, day(1, 4), { distance: 40_000, manual: true });
    await activity(leo, sources.get(leo.id)!, day(2, 1), { distance: 61_000, garmin: true });
    await activity(leo, sources.get(leo.id)!, day(1, 1), { distance: 61_400, garmin: true });
    await activity(leo, sources.get(leo.id)!, day(1, 1.05), { distance: 61_300, sport: "VirtualRide" });
    await activity(sam, sources.get(sam.id)!, day(1, 2), { distance: 12_000, sport: "EBikeRide" });
    assert.deepEqual(await scoreStravaFights({ fightId }, database, on), { fightIds: [fightId] });

    const scored = new Map((await members(fightId)).map((row) => [row.user_id, row]));
    assert.deepEqual(
        [alex, leo, sam].map((person) => [scored.get(person.id)?.current_value, scored.get(person.id)?.rank]),
        [[98_500, 2], [122_400, 1], [0, 3]],
        "a typed-in ride, a duplicate recording and an e-bike ride do not count",
    );
    assert.equal(scored.get(leo.id)?.garmin_sourced, true);
    const snapshotCount = async () => (await database<{ n: number }[]>`
        select count(*)::int as n from private.fight_score_snapshots where fight_id = ${fightId}
    `)[0].n;
    const before = await snapshotCount();
    await scoreStravaFights({ fightId }, database, on);
    assert.equal(await snapshotCount(), before, "an unchanged input hash stores no new snapshot");

    const legacy = await readFightSnapshot(alex.id, zone, database);
    assert.ok(!legacy.fights.some((fight) => fight.id === fightId), "installed builds never receive a Strava Fight");
    const alexView = await readFightSnapshot(alex.id, zone, database, false, false, true, on);
    const fight = alexView.fights.find((row) => row.id === fightId);
    assert.deepEqual(fight?.metric, {
        key: "distance", source: "strava", aggregation: "total", unit: "meters", sport_group: "rides",
        sport_types: ["Ride", "GravelRide", "MountainBikeRide", "VirtualRide", "Velomobile", "Handcycle"],
        effort_distance: null, lower_wins: false, sharing: "on", garmin_data: true,
    });
    assert.equal(alexView.series.find((series) => series.id === fight?.series_id)?.join_code, null);
    assert.equal(memberOf(alexView, fightId, leo.id).current_value, 122_400);
    assert.equal(memberOf(alexView, fightId, leo.id).value_state, "shown");
    assert.equal(memberOf(alexView, fightId, leo.id).step_checkpoints, null);
    assert.deepEqual(
        memberOf(alexView, fightId, alex.id).metric_checkpoints?.map((point) => point.value),
        [0, 42_000, 98_500, 98_500],
    );
    assert.equal(memberOf(alexView, fightId, nina.id).value_state, "hidden", "invitees show names only");
    assert.ok(!alexView.step_days.length || alexView.step_days.every((row) => row.user_id === alex.id));

    // Database rules already hide the lineup from an invitee; any row that does reach them carries no number.
    const othersSeenBy = async (person: Person) =>
        (await readFightSnapshot(person.id, zone, database, false, false, true, on)).members
            .filter((row) => row.fight_id === fightId && row.user_id !== person.id);
    const ninaView = await readFightSnapshot(nina.id, zone, database, false, false, true, on);
    assert.equal(memberOf(ninaView, fightId, nina.id).value_state, "shown");
    for (const row of await othersSeenBy(nina)) {
        assert.deepEqual([row.value_state, row.current_value, row.rank, row.metric_checkpoints, row.last_synced_at],
            ["hidden", null, null, null, null], "an invited caller sees names, never numbers");
    }
    assert.equal(ninaView.fights.find((row) => row.id === fightId)?.metric?.garmin_data, false);

    assert.deepEqual(await setStravaSharing(sam.id, fightId, { share: false }, testers, database),
        { fight_id: fightId, score_state: "not_sharing" });
    const stopped = new Map((await members(fightId)).map((row) => [row.user_id, row]));
    assert.deepEqual([stopped.get(sam.id)?.current_value, stopped.get(sam.id)?.rank], [null, null]);
    assert.deepEqual([stopped.get(alex.id)?.rank, stopped.get(leo.id)?.rank], [2, 1]);
    const afterStop = await readFightSnapshot(alex.id, zone, database, false, false, true, on);
    assert.equal(memberOf(afterStop, fightId, sam.id).value_state, "not_sharing");
    const samView = await readFightSnapshot(sam.id, zone, database, false, false, true, on);
    assert.equal(memberOf(samView, fightId, sam.id).value_state, "not_sharing");
    assert.equal(memberOf(samView, fightId, leo.id).current_value, 122_400, "a member who stopped still sees the others");
    await assert.rejects(setStravaSharing(sam.id, fightId, { share: true }, testers, database), apiError("strava_consent_required"));
    await setStravaSharing(sam.id, fightId, { share: true, shareConsentVersion: 1 }, testers, database);
    assert.equal((await members(fightId)).find((row) => row.user_id === sam.id)?.score_state, "counting");
    assert.deepEqual(
        (await database`select action from private.strava_share_consents where fight_id = ${fightId} and user_id = ${sam.id}
            order by created_at`).map((row) => row.action),
        ["share", "stop", "share"],
    );

    await declineMembership(nina.id, fightId, database);
    assert.ok((await othersSeenBy(nina)).every((row) => row.value_state === "hidden" && row.current_value === null));
    await departFightMemberships(leo.id, fightId, leo.id, database);
    const left = (await members(fightId)).find((row) => row.user_id === leo.id);
    assert.deepEqual([left?.state, left?.current_value, left?.rank], ["withdrawn", null, null]);
    assert.ok((await othersSeenBy(leo)).every((row) => row.value_state === "hidden" && row.current_value === null),
        "someone who left sees names only");
    assert.equal(memberOf(await readFightSnapshot(alex.id, zone, database, false, false, true, on), fightId, leo.id)
        .value_state, "hidden");
});

test("a webhook delete interleaved with a rescore never brings the deleted ride back", async (t) => {
    const [alex, leo] = await people(t, 2);
    const testers = access([alex, leo]);
    const alexSource = await connect(alex);
    const now = Date.now();
    const { id: fightId } = await createFight(alex.id, stravaBody({
        startsAt: new Date(now - 2 * DAY).toISOString(), endsAt: new Date(now + 5 * DAY).toISOString(),
    }), database, testers);
    const kept = await activity(alex, alexSource, new Date(now - DAY), { distance: 30_000 });
    const deleted = await activity(alex, alexSource, new Date(now - DAY + 2 * HOUR), { distance: 50_000 });
    await scoreStravaFights({ fightId }, database, on);
    assert.equal((await members(fightId))[0].current_value, 80_000);

    let tick: Promise<unknown> | undefined;
    await database.begin(async (sql) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${`strava-score:${alex.id}`}, 0))`;
        await sql`
            update private.strava_activities set removed_at = now(), removed_reason = 'deleted_on_strava'
            where strava_activity_id = ${deleted} and source_id = ${alexSource}
        `;
        tick = scoreStravaFights({ userId: alex.id, startDate: null }, database, on);
        await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await tick;
    assert.equal((await members(fightId))[0].current_value, 30_000);
    assert.ok(kept > 0);
});

test("a Strava Fight waits a day for late uploads, sends no final-sync pushes, and keeps places after a removal", async (t) => {
    const [alex, leo] = await people(t, 2);
    const testers = access([alex, leo]);
    const sources = [await connect(alex), await connect(leo)];
    const { id: fightId } = await createFight(alex.id, stravaBody({
        startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: new Date(Date.now() + 6 * DAY).toISOString(),
        inviteHandles: [leo.handle],
    }), database, testers);
    await acceptFightParticipation(leo.id, fightId, undefined, "now", new Date(), undefined,
        database, undefined, { metrics: true, shareConsentVersion: 1 }, testers);
    // The week then ends an hour ago, as if the members joined on its first day.
    const endsAt = new Date(Date.now() - HOUR);
    await database`
        update public.fights set starts_at = ${new Date(endsAt.getTime() - 7 * DAY)}, ends_at = ${endsAt}
        where id = ${fightId}
    `;
    await activity(alex, sources[0], new Date(endsAt.getTime() - 3 * DAY), { distance: 20_000 });
    const best = await activity(leo, sources[1], new Date(endsAt.getTime() - 2 * DAY), { distance: 70_000 });
    await activity(leo, sources[1], new Date(endsAt.getTime() - DAY), { distance: 5_000 });
    await scoreStravaFights({ fightId }, database, on);

    const state = async () => (await database`select state::text from public.fights where id = ${fightId}`)[0].state;
    const early = await closeDueFightsForUser(alex.id, undefined, new Date(endsAt.getTime() + 2 * HOUR), database);
    assert.ok(!early.fightIds.includes(fightId), "the closer leaves a Strava Fight alone until its deadline");
    await recalculateFight(fightId, new Date(endsAt.getTime() + 23 * HOUR), database, on);
    assert.equal(await state(), "awaiting_final_sync", "every total is in, but a Strava Fight never finishes early");
    const intents = await database<{ kind: string }[]>`
        select kind from private.notification_intents where fight_id = ${fightId}
    `;
    assert.ok(intents.some((row) => row.kind === "fight_ended"));
    assert.ok(!intents.some((row) => row.kind === "final_sync"), "nobody is asked to send final steps");
    // What the closer runs once the deadline passes, with this test's sharing switch.
    await recalculateFight(fightId, new Date(endsAt.getTime() + DAY + 60_000), database, on);
    assert.equal(await state(), "final");
    const final = new Map((await members(fightId)).map((row) => [row.user_id, row]));
    assert.deepEqual([final.get(leo.id)?.final_value, final.get(leo.id)?.rank], [75_000, 1]);

    await database`
        update private.strava_activities set removed_at = now(), removed_reason = 'deleted_on_strava'
        where strava_activity_id = ${best} and source_id = ${sources[1]}
    `;
    await scoreStravaFights({ userId: leo.id, startDate: new Date(endsAt.getTime() - 2 * DAY) }, database, on);
    const removed = (await members(fightId)).find((row) => row.user_id === leo.id);
    assert.deepEqual(
        [removed?.score_state, removed?.final_value, removed?.current_value, removed?.rank],
        ["removed", null, null, 1],
        "the number leaves and the place stays",
    );
    const [record] = await database`
        select final_value, rank from private.fight_participation_records where fight_id = ${fightId} and user_id = ${leo.id}
    `;
    assert.deepEqual({ ...record }, { final_value: null, rank: 1 });
    const alexView = await readFightSnapshot(alex.id, zone, database, false, false, true, on);
    assert.equal(memberOf(alexView, fightId, leo.id).value_state, "removed");

    const facts = await database.begin((sql) => loadProfileFightFacts(sql, alex.id));
    assert.ok(!facts.some((fact) => fact.id === fightId), "profiles and rivalries never count a Strava Fight");
    const winners = (await readAdminDashboard("fights", 30, "staging", database)).charts
        .find((chart) => chart.id === "top_winners");
    assert.ok(winners, "the admin dashboard still reads its winners");
    assert.ok(!winners.series.some((line) => line.points.some((point) => point.x === `@${leo.handle}`)),
        "admin charts never rank a Strava winner");
});

test("after the end a ride made private then public counts again, and after the result only a counted ride leaving removes a number", async (t) => {
    const [alex, leo] = await people(t, 2);
    const testers = access([alex, leo]);
    const sources = [await connect(alex), await connect(leo)];
    const { id: fightId } = await createFight(alex.id, stravaBody({
        startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: new Date(Date.now() + 6 * DAY).toISOString(),
        inviteHandles: [leo.handle],
    }), database, testers);
    await acceptFightParticipation(leo.id, fightId, undefined, "now", new Date(), undefined,
        database, undefined, { metrics: true, shareConsentVersion: 1 }, testers);
    const endsAt = new Date(Date.now() - HOUR);
    await database`
        update public.fights set starts_at = ${new Date(endsAt.getTime() - 7 * DAY)}, ends_at = ${endsAt}
        where id = ${fightId}
    `;
    const thursday = new Date(endsAt.getTime() - 3 * DAY);
    await activity(alex, sources[0], thursday, { distance: 150_000 });
    await activity(leo, sources[1], thursday, { distance: 60_000 });
    await activity(leo, sources[1], new Date(thursday.getTime() + 1.5 * HOUR), { distance: 60_000 });
    const sunday = await activity(leo, sources[1], new Date(endsAt.getTime() - 2 * HOUR), { distance: 60_000 });
    const leoRow = async () => (await members(fightId)).find((row) => row.user_id === leo.id);
    const setSunday = (fields: { visibility?: string; removed?: boolean }) => database`
        update private.strava_activities
        set visibility = coalesce(${fields.visibility ?? null}, visibility),
            removed_at = case when ${fields.removed ?? false} then now() end,
            removed_reason = case when ${fields.removed ?? false} then 'deleted_on_strava' end
        where strava_activity_id = ${sunday} and source_id = ${sources[1]}
    `;

    await scoreStravaFights({ fightId }, database, on);
    assert.equal((await database`select state::text from public.fights where id = ${fightId}`)[0].state, "awaiting_final_sync");
    assert.equal((await leoRow())?.current_value, 180_000);
    await setSunday({ visibility: "only_me" });
    await scoreStravaFights({ fightId }, database, on);
    assert.equal((await leoRow())?.current_value, 120_000);
    await setSunday({ visibility: "everyone" });
    await scoreStravaFights({ fightId }, database, on);
    assert.equal((await leoRow())?.current_value, 180_000, "the earlier set of rides is the newest revision again");
    await recalculateFight(fightId, new Date(endsAt.getTime() + DAY + 60_000), database, on);
    assert.deepEqual([(await leoRow())?.final_value, (await leoRow())?.rank], [180_000, 1]);

    // A late upload that overlaps both Thursday rides keeps the number, although it now counts less.
    await activity(leo, sources[1], thursday, { distance: 70_000, elapsed: 3 * 3_600 });
    await scoreStravaFights({ userId: leo.id, startDate: null }, database, on);
    assert.deepEqual([(await leoRow())?.score_state, (await leoRow())?.final_value], ["counting", 180_000]);
    // A bigger late upload never hides a counted ride that was deleted.
    await activity(leo, sources[1], new Date(endsAt.getTime() - 5 * DAY), { distance: 200_000 });
    await setSunday({ removed: true });
    await scoreStravaFights({ userId: leo.id, startDate: null }, database, on);
    const removed = await leoRow();
    assert.deepEqual([removed?.score_state, removed?.final_value, removed?.rank], ["removed", null, 1]);
});

test("a disconnect stops counting in live Strava Fights only, and sharing off ranks nobody", async (t) => {
    const [alex, leo] = await people(t, 2);
    const testers = access([alex, leo]);
    const sources = [await connect(alex), await connect(leo)];
    const now = Date.now();
    const { id: fightId } = await createFight(alex.id, stravaBody({
        startsAt: new Date(now - 2 * DAY).toISOString(), endsAt: new Date(now + 5 * DAY).toISOString(),
        inviteHandles: [leo.handle],
    }), database, testers);
    await acceptFightParticipation(leo.id, fightId, undefined, "now", new Date(), undefined, database, undefined,
        { metrics: true, shareConsentVersion: 1 }, testers);
    await activity(alex, sources[0], new Date(now - DAY), { distance: 10_000 });
    await activity(leo, sources[1], new Date(now - DAY), { distance: 20_000, garmin: true });
    await scoreStravaFights({ fightId }, database, on);

    await recalculateFight(fightId, new Date(), database, off);
    assert.deepEqual((await members(fightId)).map((row) => row.rank), [null, null]);
    const hidden = await readFightSnapshot(alex.id, zone, database, false, false, true, off);
    const own = memberOf(hidden, fightId, alex.id);
    assert.deepEqual([own.value_state, own.current_value, own.rank], ["shown", 10_000, null]);
    assert.equal(memberOf(hidden, fightId, leo.id).value_state, "hidden");
    assert.equal(memberOf(hidden, fightId, leo.id).current_value, null);
    assert.equal(hidden.fights.find((row) => row.id === fightId)?.metric?.sharing, "own_only");
    assert.equal(hidden.fights.find((row) => row.id === fightId)?.metric?.garmin_data, false);
    await recalculateFight(fightId, new Date(), database, on);

    assert.deepEqual(await stravaMemberDisconnected(leo.id, database, on), { fightIds: [fightId] });
    assert.deepEqual(await stravaMemberDisconnected(leo.id, database, on), { fightIds: [fightId] }, "idempotent");
    const after = new Map((await members(fightId)).map((row) => [row.user_id, row]));
    assert.deepEqual(
        [after.get(leo.id)?.score_state, after.get(leo.id)?.current_value, after.get(leo.id)?.rank, after.get(leo.id)?.garmin_sourced],
        ["disconnected", null, null, false],
    );
    assert.equal(after.get(alex.id)?.rank, 1);
    await scoreStravaFights({ fightId }, database, on);
    assert.equal((await members(fightId)).find((row) => row.user_id === leo.id)?.current_value, null,
        "a disconnected member is not scored again");
    const view = await readFightSnapshot(alex.id, zone, database, false, false, true, on);
    assert.equal(memberOf(view, fightId, leo.id).value_state, "disconnected");

    // Leo connects Strava again: his last choice in this Fight was Share, so he counts again.
    assert.deepEqual(await stravaMemberReconnected(leo.id, database, on), { fightIds: [fightId] });
    const back = new Map((await members(fightId)).map((row) => [row.user_id, row]));
    assert.deepEqual(
        [back.get(leo.id)?.score_state, back.get(leo.id)?.current_value, back.get(leo.id)?.rank],
        ["counting", 20_000, 1],
    );
    assert.equal(back.get(alex.id)?.rank, 2);
    assert.deepEqual(await stravaMemberReconnected(leo.id, database, on), { fightIds: [] }, "idempotent");
});

test("Apple Health distance Fights score daily distance, and installed builds never see them", async (t) => {
    const [alex, leo] = await people(t, 2);
    const now = new Date();
    const today = civilDayStamp(now, zone);
    const yesterday = civilDayStamp(new Date(now.getTime() - DAY), zone);
    const startsAt = civilDayBounds(civilDayStamp(new Date(now.getTime() - 2 * DAY), zone), zone).startsAt;
    const collectedAt = new Date(now.getTime() - 1_000).toISOString();
    const ride = (day: string, value: number) => {
        const bounds = civilDayBounds(day, zone);
        return {
            metric: "cycling_distance", day, starts_at: bounds.startsAt.toISOString(),
            ends_at: new Date(Math.min(bounds.endsAt.getTime(), Date.parse(collectedAt))).toISOString(),
            value, unit: "m",
        };
    };
    await receiveHealthKitActivity(leo.id, healthKitActivityBatchSchema.parse({
        collected_at: collectedAt, time_zone: zone, totals: [ride(yesterday, 31_250.4)],
    }), database);

    const { id: fightId } = await createFight(alex.id, createFightSchema.parse({
        name: "Ride week", startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + 7 * DAY).toISOString(),
        timeZone: zone, outcomeRule: "highest_total", stakeKind: "action", visibility: "joinable", recurring: false,
        metric: "distance", source: "apple_health", sportGroup: "rides", inviteHandles: [leo.handle],
    }), database, access([]));
    const [fight] = await database`
        select metric, metric_source, sport_group, closes_after_grace from public.fights where id = ${fightId}
    `;
    assert.deepEqual({ ...fight }, { metric: "distance", metric_source: "apple_health", sport_group: "rides", closes_after_grace: true });

    await receiveHealthKitActivity(alex.id, healthKitActivityBatchSchema.parse({
        collected_at: collectedAt, time_zone: zone, totals: [ride(yesterday, 20_000), ride(today, 12_500.6)],
    }), database);
    assert.equal((await members(fightId)).find((row) => row.user_id === alex.id)?.current_value, 32_501);

    await assert.rejects(
        acceptFightParticipation(leo.id, fightId, undefined, "now", new Date(), undefined, database, undefined, { metrics: false }),
        (error: unknown) => error instanceof ApiError && error.message === STRAVA_FIGHT_MESSAGES.updateRequired,
    );
    await acceptFightParticipation(leo.id, fightId, undefined, "now", new Date(), undefined, database, undefined, { metrics: true });
    const scored = new Map((await members(fightId)).map((row) => [row.user_id, row]));
    assert.deepEqual([scored.get(leo.id)?.current_value, scored.get(leo.id)?.rank, scored.get(alex.id)?.rank], [31_250, 2, 1],
        "a new member scores the days their phone already sent");

    assert.ok(!(await readFightSnapshot(alex.id, zone, database)).fights.some((row) => row.id === fightId));
    const view = await readFightSnapshot(alex.id, zone, database, false, false, true, on);
    assert.deepEqual(view.fights.find((row) => row.id === fightId)?.metric, {
        key: "distance", source: "apple_health", aggregation: "total", unit: "meters", sport_group: "rides",
        sport_types: null, effort_distance: null, lower_wins: false, sharing: "on", garmin_data: false,
    });
    const alexRow = memberOf(view, fightId, alex.id);
    assert.equal(alexRow.step_checkpoints, null, "distance never reaches Steps decoders");
    assert.deepEqual(alexRow.metric_checkpoints?.map((point) => point.value), [20_000, 32_501]);
    assert.equal(memberOf(view, fightId, leo.id).value_state, "shown");

    const [{ join_code: code }] = await database<{ join_code: string }[]>`
        select series.join_code from public.fights as fight
        join public.fight_series as series on series.id = fight.series_id where fight.id = ${fightId}
    `;
    await assert.rejects(getJoinableFightByCode(leo.id, code), (error: unknown) =>
        error instanceof ApiError && error.status === 404 && error.message === STRAVA_FIGHT_MESSAGES.updateRequired);
    const preview = await getJoinableFightByCode(leo.id, code, undefined, undefined, true);
    assert.equal(preview.fightId, fightId);
    assert.deepEqual(preview.metric, view.fights.find((row) => row.id === fightId)?.metric,
        "the join preview names what the Fight counts");
    assert.ok(!(await listJoinableFights(leo.id)).some((row) => row.fightId === fightId));
    const listed = (await listJoinableFights(leo.id, undefined, undefined, false, true)).find((row) => row.fightId === fightId);
    assert.deepEqual(listed?.metric, preview.metric);
});

test("an Apple Health distance Fight covers whole days in its zone, so its first and last days count in full", async (t) => {
    const [alex] = await people(t, 1);
    const now = new Date();
    const requestedStart = new Date(now.getTime() - 2 * DAY);
    const requestedEnd = new Date(requestedStart.getTime() + 3 * DAY);
    const { id: fightId } = await createFight(alex.id, createFightSchema.parse({
        name: "Ride days", startsAt: requestedStart.toISOString(), endsAt: requestedEnd.toISOString(),
        timeZone: zone, outcomeRule: "highest_total", stakeKind: "action", visibility: "invite_only", recurring: false,
        metric: "distance", source: "apple_health", sportGroup: "rides",
    }), database, access([]));
    const firstDay = civilDayStamp(requestedStart, zone);
    const [fight] = await database<{ starts_at: Date; ends_at: Date }[]>`
        select starts_at, ends_at from public.fights where id = ${fightId}
    `;
    assert.equal(fight.starts_at.toISOString(), civilDayBounds(firstDay, zone).startsAt.toISOString(),
        "the first day starts at midnight");
    assert.equal(fight.ends_at.toISOString(), civilDayBounds(civilDayStamp(requestedEnd, zone), zone).startsAt.toISOString(),
        "the Fight ends at midnight, so its last day is a whole day");

    const collectedAt = new Date(now.getTime() - 1_000).toISOString();
    const ride = (day: string, value: number) => {
        const bounds = civilDayBounds(day, zone);
        return {
            metric: "cycling_distance", day, starts_at: bounds.startsAt.toISOString(),
            ends_at: new Date(Math.min(bounds.endsAt.getTime(), Date.parse(collectedAt))).toISOString(),
            value, unit: "m",
        };
    };
    await receiveHealthKitActivity(alex.id, healthKitActivityBatchSchema.parse({
        collected_at: collectedAt, time_zone: zone,
        totals: [ride(firstDay, 40_000), ride(civilDayStamp(now, zone), 30_000)],
    }), database);
    assert.equal((await members(fightId))[0].current_value, 70_000, "the first and the current day count whole");
});

test(
    "a new end for an Apple Health distance Fight also moves to midnight",
    { skip: env.SUPABASE_CLIENT_ACCESS_CLOSED && "service-role fight updates fail with direct access closed" },
    async (t) => {
        const [alex] = await people(t, 1);
        const now = new Date();
        const { id: fightId } = await createFight(alex.id, createFightSchema.parse({
            name: "Ride days", startsAt: now.toISOString(), endsAt: new Date(now.getTime() + 3 * DAY).toISOString(),
            timeZone: zone, outcomeRule: "highest_total", stakeKind: "action", visibility: "invite_only", recurring: false,
            metric: "distance", source: "apple_health", sportGroup: "rides",
        }), database, access([]));
        const later = new Date(now.getTime() + 5 * DAY);
        await updateFight(alex.id, fightId, updateFightRequestSchema.parse({ endsAt: later.toISOString() }));
        const [moved] = await database<{ ends_at: Date }[]>`select ends_at from public.fights where id = ${fightId}`;
        assert.equal(moved.ends_at.toISOString(), civilDayBounds(civilDayStamp(later, zone), zone).startsAt.toISOString());
    },
);

test("header-less responses stay byte-identical when Strava and distance Fights join the seed", async (t) => {
    const [alex, leo] = await people(t, 2);
    const now = new Date();
    const steps = await createFight(alex.id, createFightSchema.parse({
        name: "Office steps", startsAt: new Date(now.getTime() - DAY).toISOString(),
        endsAt: new Date(now.getTime() + 6 * DAY).toISOString(), timeZone: zone, outcomeRule: "highest_total",
        stakeKind: "action", actionText: "Cook dinner", visibility: "joinable", recurring: false,
        inviteHandles: [leo.handle],
    }), database, access([]));
    await acceptFightParticipation(leo.id, steps.id, undefined, "now", new Date(), undefined, database);
    for (const person of [alex, leo]) {
        await database`insert into public.step_days (user_id, day, steps) values (${person.id}, ${civilDayStamp(now, zone)}, 4321)`;
    }
    const [{ join_code: code }] = await database<{ join_code: string }[]>`
        select series.join_code from public.fights as fight
        join public.fight_series as series on series.id = fight.series_id where fight.id = ${steps.id}
    `;
    const contextAt = new Date(now.getTime() - 60_000);
    const capture = async () => JSON.stringify({
        snapshot: await readFightSnapshot(alex.id, zone, database),
        peer: await readFightSnapshot(leo.id, zone, database),
        joinable: (await listJoinableFights(leo.id)).filter((row) => row.fightId === steps.id),
        code: await getJoinableFightByCode(leo.id, code),
        context: await getProviderUploadContext(alex.id, database, contextAt),
    });
    const before = await capture();

    const testers = access([alex, leo]);
    const sources = [await connect(alex), await connect(leo)];
    const strava = await createFight(alex.id, stravaBody({
        startsAt: new Date(now.getTime() - DAY).toISOString(), endsAt: new Date(now.getTime() + 6 * DAY).toISOString(),
        inviteHandles: [leo.handle],
    }), database, testers);
    await acceptFightParticipation(leo.id, strava.id, undefined, "now", new Date(), undefined, database, undefined,
        { metrics: true, shareConsentVersion: 1 }, testers);
    await activity(alex, sources[0], new Date(now.getTime() - HOUR), { distance: 15_000 });
    await activity(leo, sources[1], new Date(now.getTime() - HOUR), { distance: 25_000 });
    await scoreStravaFights({ fightId: strava.id }, database, on);
    const distance = await createFight(alex.id, createFightSchema.parse({
        name: "Ride week", startsAt: new Date(now.getTime() - DAY).toISOString(),
        endsAt: new Date(now.getTime() + 6 * DAY).toISOString(), timeZone: zone, outcomeRule: "highest_total",
        stakeKind: "action", visibility: "joinable", recurring: false, metric: "distance", source: "apple_health",
        sportGroup: "rides", inviteHandles: [leo.handle],
    }), database, access([]));
    await acceptFightParticipation(leo.id, distance.id, undefined, "now", new Date(), undefined, database, undefined, { metrics: true });

    assert.equal(await capture(), before, "no installed build sees a byte of the new Fights");

    const [stepsWindow] = await database<{ starts_at: Date; ends_at: Date }[]>`
        select starts_at, ends_at from public.fights where id = ${steps.id}
    `;
    const aggregateFor = (fightId: string) => ({
        fight_id: fightId, starts_at: stepsWindow.starts_at.toISOString(), ends_at: stepsWindow.ends_at.toISOString(),
        cutoff_at: contextAt.toISOString(), steps: 1_000,
    });
    await syncHealthKitAggregates(alex.id, healthKitAggregateSyncSchema.parse({
        complete_through: contextAt.toISOString(), time_zone: zone, merged_days: [], fight_aggregates: [aggregateFor(steps.id)],
    }), database);
    assert.equal((await members(steps.id)).find((row) => row.user_id === alex.id)?.current_value, 1_000,
        "the upload set is the Steps Fights only, with a Strava Fight present");
    await assert.rejects(
        syncHealthKitAggregates(alex.id, healthKitAggregateSyncSchema.parse({
            complete_through: contextAt.toISOString(), time_zone: zone, merged_days: [],
            fight_aggregates: [aggregateFor(steps.id), { ...aggregateFor(strava.id) }],
        }), database),
        apiError("validation", 400),
        "a phone can never upload Steps into a Strava Fight",
    );

    await database`
        insert into private.notification_intents (idempotency_key, user_id, fight_id, kind, slot, not_before, expires_at,
            route, copy_key, alert_body, recap_body)
        values (${randomUUID()}, ${alex.id}, ${strava.id}, 'daily_status', 'daily', now(), now() + interval '1 hour',
            '/fights/' || ${strava.id}, 'daily_status', 'Keep going', 'Keep going')
    `;
    assert.equal(await readDailyStatusRecap(alex.id, strava.id, database), null, "no daily check-in reads a Strava Fight");
    const dashboard = await readAdminDashboard("metrics", 30, "staging", database);
    const card = dashboard.cards.find((row) => row.id === "strava_connections");
    assert.ok(card && card.value !== null && card.value >= 2, "the admin card counts connections that hold tokens");
});
