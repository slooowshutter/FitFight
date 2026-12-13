import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { civilDayBounds, civilDayStamp } from "@/lib/scoring/civil-day";
import { closeDatabaseClientForTests } from "@/lib/supabase/postgres";
import { FRIEND_FIGHT_NAME, FRIEND_FIGHT_TIME_ZONE } from "@/lib/types/fights/friend-fight";
import { healthKitActivityBatchSchema } from "@/lib/types/healthkit/healthkit-activity-batch";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { receiveHealthKitActivity } from "./activity-pipeline-supabase-query";
import { createInvite } from "./create-invite-supabase-query";
import { deleteAccount } from "./delete-account-supabase-query";
import { blockFeedbackAuthor } from "./feedback-supabase-query";
import { blockFeedAuthor } from "./fight-posts-supabase-query";
import { calendarMonthWindow, ensureFriendFights } from "./friend-fights-supabase-query";
import { joinFight } from "./join-fight-supabase-query";
import { departFightMemberships } from "./membership-departure-supabase-query";
import { mintNextRecurringFight } from "./mint-recurring-fight-supabase-query";
import { cancelFight } from "./cancel-fight-supabase-query";
import { closeDueFightsForUser } from "./close-due-fights-supabase-query";
import { blockProfile, changeFriendship } from "./profile-friends-supabase-query";
import { getProviderUploadContext } from "./provider-uploads-supabase-query";
import { updateFight } from "./update-fight-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SECRET_KEY = env.SUPABASE_TEST_SERVICE_KEY;
const database = postgres(env.DATABASE_URL, { max: 5 });
const admin = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
});
after(async () => {
    await closeDatabaseClientForTests();
    await database.end();
});

type PairRound = {
    series_id: string;
    paused: boolean;
    owner_id: string;
    series_name: string;
    visibility: string;
    recurring: boolean;
    current_fight_id: string | null;
    closes_after_grace: boolean;
    id: string;
    state: string;
    starts_at: string;
    ends_at: string;
    time_zone: string;
    name: string;
    friends: boolean;
    host_id: string | null;
    accepted: number;
    sourced: number;
};

async function createUsers(count: number) {
    const users = Array.from({ length: count }, () => randomUUID());
    for (const id of users) await database`insert into auth.users (id) values (${id})`;
    return users;
}

async function removeUsers(users: string[]) {
    const ids = database.array(users);
    await database`
        delete from public.fights where owner_id = any(${ids}::uuid[]) or series_id in (
            select id from public.fight_series where friend_low = any(${ids}::uuid[]) or friend_high = any(${ids}::uuid[])
        )
    `;
    await database`delete from public.fight_series where owner_id = any(${ids}::uuid[])`;
    await database`delete from auth.users where id = any(${ids}::uuid[])`;
}

async function befriend(requester: string, recipient: string) {
    await changeFriendship(requester, recipient, "request", database);
    await changeFriendship(recipient, requester, "accept", database);
}

/** Every round of the pair's series, oldest first. */
async function pairRounds(userA: string, userB: string) {
    const [low, high] = [userA, userB].sort();
    return database<PairRound[]>`
        select series.id as series_id, series.paused_at is not null as paused, series.owner_id,
            series.name as series_name, series.visibility::text as visibility, series.recurring,
            series.current_fight_id, fight.id, fight.state::text as state,
            to_char(fight.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as starts_at,
            to_char(fight.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as ends_at,
            fight.time_zone, fight.name, fight.friends, fight.host_id, fight.closes_after_grace,
            (select count(*)::int from public.fight_members as member
                where member.fight_id = fight.id and member.state = 'accepted') as accepted,
            (select count(*)::int from public.fight_members as member
                where member.fight_id = fight.id and member.state = 'accepted'
                    and member.selected_source_id is not null) as sourced
        from public.fight_series as series
        join public.fights as fight on fight.series_id = series.id
        where series.friend_low = ${low} and series.friend_high = ${high}
        order by fight.starts_at
    `;
}

async function uploadSteps(userId: string, steps: Record<string, number>, phoneZone: string, collectedAt = new Date(Date.now() - 1_000)) {
    await receiveHealthKitActivity(userId, healthKitActivityBatchSchema.parse({
        collected_at: collectedAt.toISOString(),
        time_zone: phoneZone,
        totals: Object.entries(steps).map(([day, value]) => {
            const bounds = civilDayBounds(day, phoneZone);
            return {
                metric: "steps",
                day,
                starts_at: bounds.startsAt.toISOString(),
                ends_at: new Date(Math.min(bounds.endsAt.getTime(), collectedAt.getTime())).toISOString(),
                value,
                unit: "steps",
            };
        }),
    }), database);
}

/** The days of `owner` that `viewer` reads straight from step_days with their own login. */
async function readableStepDays(viewer: string, owner: string) {
    return database.begin(async (sql) => {
        // With direct app access closed, the server reader keeps the same step-sharing rule.
        await sql`set local role ${sql(env.SUPABASE_CLIENT_ACCESS_CLOSED ? "fitfight_backend_reader" : "authenticated")}`;
        await sql`
            select set_config('request.jwt.claim.sub', ${viewer}, true),
                set_config('request.jwt.claims', ${JSON.stringify({ sub: viewer, role: "authenticated" })}, true)
        `;
        const rows = await sql<{ day: string }[]>`
            select day::text as day from public.step_days where user_id = ${owner} order by day
        `;
        return rows.map((row) => row.day);
    });
}

async function memberScore(fightId: string, userId: string) {
    const [member] = await database<{ value: number | null; complete: boolean }[]>`
        select current_value::float8 as value, final_steps_complete as complete from public.fight_members
        where fight_id = ${fightId} and user_id = ${userId}
    `;
    return member;
}

test("accepting a friend starts one round from the 1st, scored from Steps already stored", async (t) => {
    const users = await createUsers(2);
    const [requester, recipient] = users;
    t.after(() => removeUsers(users));
    const month = calendarMonthWindow(new Date(), FRIEND_FIGHT_TIME_ZONE);
    const today = civilDayStamp(new Date(), FRIEND_FIGHT_TIME_ZONE);
    const beforeMonth = civilDayStamp(new Date(Date.parse(month.startsAt) - 3_600_000), FRIEND_FIGHT_TIME_ZONE);
    await uploadSteps(requester, { [beforeMonth]: 9_999, [today]: 4_000 }, FRIEND_FIGHT_TIME_ZONE);

    await changeFriendship(requester, recipient, "request", database);
    assert.equal((await pairRounds(requester, recipient)).length, 0, "a pending request has no fight");
    await changeFriendship(recipient, requester, "accept", database);

    const rounds = await pairRounds(requester, recipient);
    assert.equal(rounds.length, 1);
    const [round] = rounds;
    assert.deepEqual(
        [round.starts_at, round.ends_at, round.time_zone, round.name, round.friends, round.host_id, round.state],
        [month.startsAt, month.endsAt, FRIEND_FIGHT_TIME_ZONE, FRIEND_FIGHT_NAME, true, null, "live"],
    );
    assert.deepEqual(
        [round.owner_id, round.series_name, round.visibility, round.recurring, round.paused, round.current_fight_id],
        [requester, FRIEND_FIGHT_NAME, "invite_only", true, false, round.id],
    );
    assert.deepEqual([round.accepted, round.sourced], [2, 1], "a friend who never synced joins without a source");
    assert.equal(round.closes_after_grace, false, "friend rounds wait for everyone's final Steps");
    const [made] = await database<{ sources: number }[]>`
        select count(*)::int as sources from public.data_sources where user_id = ${recipient}
    `;
    assert.equal(made.sources, 0, "no Apple Health connection is made up for them");
    const [seriesMembers] = await database<{ accepted: number }[]>`
        select count(*)::int as accepted from public.fight_series_members
        where series_id = ${round.series_id} and state = 'accepted'
    `;
    assert.equal(seriesMembers.accepted, 2);
    assert.equal((await memberScore(round.id, requester)).value, 4_000, "only dates inside the month count");
    await uploadSteps(recipient, { [today]: 2_500 }, FRIEND_FIGHT_TIME_ZONE);
    assert.equal((await memberScore(round.id, recipient)).value, 2_500, "their first day Steps attach their source");

    for (const user of users) {
        const context = await getProviderUploadContext(user, database);
        assert.ok(!context.fight_windows.some((window) => window.fight_id === round.id), "no window total is asked for");
    }
});

test("refresh backfills friendships from before the feature, once, and fills a missing month", async (t) => {
    const users = await createUsers(3);
    const [first, second, third] = users;
    t.after(() => removeUsers(users));
    for (const other of [second, third]) {
        const [low, high] = [first, other].sort();
        await database`
            insert into private.profile_friendships (user_low, user_high, requester_id, state, accepted_at)
            values (${low}, ${high}, ${other}, 'accepted', now())
        `;
    }

    await ensureFriendFights(database, first);
    await ensureFriendFights(database, first);
    await ensureFriendFights(database, second);
    const rounds = [await pairRounds(first, second), await pairRounds(first, third)];
    assert.deepEqual(rounds.map((pair) => pair.length), [1, 1], "one round per friendship, however often refresh runs");
    assert.deepEqual(rounds.map((pair) => pair[0].owner_id), [second, third], "the requester owns the series");
    await database`
        update public.fights set starts_at = starts_at + interval '5 hours', ends_at = ends_at + interval '5 hours'
        where id = ${rounds[1][0].id}
    `;
    await ensureFriendFights(database, third);
    assert.equal((await pairRounds(first, third)).length, 1, "a live round in another zone is not doubled");

    const month = calendarMonthWindow(new Date(), FRIEND_FIGHT_TIME_ZONE);
    const lastMonth = calendarMonthWindow(new Date(Date.parse(month.startsAt) - 1), FRIEND_FIGHT_TIME_ZONE);
    await database`
        update public.fights set starts_at = ${lastMonth.startsAt}, ends_at = ${lastMonth.endsAt},
            state = 'awaiting_final_sync'
        where id = ${rounds[0][0].id}
    `;
    await ensureFriendFights(database, second);
    const filled = await pairRounds(first, second);
    assert.deepEqual(filled.map((round) => [round.starts_at, round.state]),
        [[lastMonth.startsAt, "awaiting_final_sync"], [month.startsAt, "live"]]);
    assert.equal(filled[1].current_fight_id, filled[1].id, "the new month becomes the current round");
    assert.deepEqual([filled[1].accepted, filled[1].sourced], [2, 0]);
});

test("removing a friend cancels the round and pauses the series; refriending resumes the same series", async (t) => {
    const users = await createUsers(2);
    const [first, second] = users;
    t.after(() => removeUsers(users));
    await befriend(first, second);
    const [created] = await pairRounds(first, second);
    const today = civilDayStamp(new Date(), FRIEND_FIGHT_TIME_ZONE);
    await uploadSteps(first, { [today]: 3_000 }, FRIEND_FIGHT_TIME_ZONE);
    assert.deepEqual(await readableStepDays(second, first), [today]);

    await changeFriendship(second, first, "remove", database);
    const [ended] = await pairRounds(first, second);
    assert.deepEqual([ended.id, ended.state, ended.paused], [created.id, "cancelled", true], "nothing is deleted");
    assert.deepEqual(await readableStepDays(second, first), [], "an unfriended friend reads no daily Steps");
    await ensureFriendFights(database, first);
    assert.equal((await pairRounds(first, second))[0].state, "cancelled", "refresh does not restart it");

    await befriend(second, first);
    const resumed = await pairRounds(first, second);
    assert.equal(resumed.length, 1);
    assert.deepEqual(
        [resumed[0].series_id, resumed[0].id, resumed[0].state, resumed[0].paused, resumed[0].accepted],
        [created.series_id, created.id, "live", false, 2],
    );
    assert.deepEqual(await readableStepDays(second, first), [today], "refriending shares them again");

    // An accept whose fight step failed: refresh resumes it, because they refriended after the pause.
    await changeFriendship(first, second, "remove", database);
    const [low, high] = [first, second].sort();
    await database`
        insert into private.profile_friendships (user_low, user_high, requester_id, state, accepted_at)
        values (${low}, ${high}, ${first}, 'accepted', now())
    `;
    await ensureFriendFights(database, second);
    const healed = await pairRounds(first, second);
    assert.deepEqual(healed.map((round) => [round.id, round.state, round.paused]), [[created.id, "live", false]]);
});

test("leaving a friend round pauses it for good, without a successor", async (t) => {
    const users = await createUsers(2);
    const [owner, friend] = users;
    t.after(() => removeUsers(users));
    await befriend(owner, friend);
    const [round] = await pairRounds(owner, friend);

    await departFightMemberships(owner, round.id, owner, database);
    await ensureFriendFights(database, owner);
    await ensureFriendFights(database, friend);
    const [left] = await pairRounds(owner, friend);
    assert.deepEqual([left.paused, left.state, left.accepted, left.owner_id], [true, "live", 1, owner]);

    const ended = await mintNextRecurringFight(round.id, new Date(Date.parse(round.ends_at) + 1_000), database);
    assert.equal(ended, null, "a paused friend series has no next month");
});

test("every block ends the friend round and refresh keeps it ended", async (t) => {
    const users = await createUsers(6);
    t.after(() => removeUsers(users));
    const blocks = [
        () => blockProfile(users[0], users[1], database),
        () => blockFeedAuthor(users[2], users[3], database),
        () => blockFeedbackAuthor(users[5], users[4], database),
    ];
    const today = civilDayStamp(new Date(), FRIEND_FIGHT_TIME_ZONE);
    for (const [index, block] of blocks.entries()) {
        const [blocker, blocked] = [users[index * 2], users[index * 2 + 1]];
        await befriend(blocker, blocked);
        await uploadSteps(blocker, { [today]: 3_000 }, FRIEND_FIGHT_TIME_ZONE);
        assert.deepEqual(await readableStepDays(blocked, blocker), [today], `friends share daily Steps ${index}`);
        await block();
        await ensureFriendFights(database, blocker);
        await ensureFriendFights(database, blocked);
        const rounds = await pairRounds(blocker, blocked);
        assert.deepEqual(rounds.map((round) => [round.state, round.paused]), [["cancelled", true]], `block ${index}`);
        assert.deepEqual(await readableStepDays(blocked, blocker), [], `a block stops sharing daily Steps ${index}`);
    }
});

test("the next friend round runs to the end of the next calendar month", async (t) => {
    const users = await createUsers(2);
    const [first, second] = users;
    t.after(() => removeUsers(users));
    await befriend(first, second);
    const [round] = await pairRounds(first, second);

    const nextId = await mintNextRecurringFight(round.id, new Date(Date.parse(round.ends_at) + 1_000), database);
    assert.ok(nextId);
    const rounds = await pairRounds(first, second);
    const next = rounds.find((item) => item.id === nextId);
    assert.ok(next);
    const following = calendarMonthWindow(new Date(round.ends_at), FRIEND_FIGHT_TIME_ZONE);
    assert.deepEqual(
        [next.starts_at, next.ends_at, next.friends, next.name, next.accepted, next.sourced, next.current_fight_id],
        [round.ends_at, following.endsAt, true, FRIEND_FIGHT_NAME, 2, 0, nextId],
    );
    assert.equal(next.closes_after_grace, false, "the next month keeps the round's final-sync setting");
    const [made] = await database<{ sources: number }[]>`
        select count(*)::int as sources from public.data_sources where user_id = any(${database.array(users)}::uuid[])
    `;
    assert.equal(made.sources, 0, "minting makes up no Apple Health connection either");
});

test("a friend's own app open closes their ended round and starts the next month", async (t) => {
    const users = await createUsers(2);
    const [first, second] = users;
    t.after(() => removeUsers(users));
    await befriend(first, second);
    const [round] = await pairRounds(first, second);
    const endedAt = new Date(Date.now() - 60_000).toISOString();
    await database`update public.fights set ends_at = ${endedAt} where id = ${round.id}`;

    await closeDueFightsForUser(second, admin, new Date(), database);
    const rounds = await pairRounds(first, second);
    assert.deepEqual(rounds.map((item) => [item.id === round.id, item.state]),
        [[true, "awaiting_final_sync"], [false, "live"]]);
    assert.equal(rounds[1].starts_at, new Date(endedAt).toISOString());
});

test("a friend with no Steps on the last date completes once a later date is stored", async (t) => {
    const users = await createUsers(2);
    const [walker, resting] = users;
    t.after(() => removeUsers(users));
    await befriend(walker, resting);
    const [round] = await pairRounds(walker, resting);
    const day = (offset: number) => civilDayStamp(new Date(Date.now() - offset * 86_400_000), FRIEND_FIGHT_TIME_ZONE);
    await database`
        update public.fights set starts_at = ${civilDayBounds(day(3), FRIEND_FIGHT_TIME_ZONE).startsAt.toISOString()},
            ends_at = ${civilDayBounds(day(2), FRIEND_FIGHT_TIME_ZONE).endsAt.toISOString()}, state = 'awaiting_final_sync'
        where id = ${round.id}
    `;
    await uploadSteps(walker, { [day(3)]: 3_000 }, FRIEND_FIGHT_TIME_ZONE);
    assert.deepEqual(await memberScore(round.id, walker), { value: 3_000, complete: false }, "the last date may still come");
    await uploadSteps(resting, { [day(3)]: 4_000, [day(1)]: 500 }, FRIEND_FIGHT_TIME_ZONE);
    assert.deepEqual(await memberScore(round.id, resting), { value: 4_000, complete: true },
        "no Steps on the last date: the next stored date shows it ended");
});

/** A 30-date round that ended `endedDaysAgo` days ago, from the pair's live round. */
async function endedMonthRound(first: string, second: string, endedDaysAgo: number) {
    await befriend(first, second);
    const [round] = await pairRounds(first, second);
    const day = (offset: number) => civilDayStamp(new Date(Date.now() - offset * 86_400_000), FRIEND_FIGHT_TIME_ZONE);
    const dates = Array.from({ length: 30 }, (_, index) => day(endedDaysAgo + 29 - index));
    await database`
        update public.fights set starts_at = ${civilDayBounds(dates[0], FRIEND_FIGHT_TIME_ZONE).startsAt.toISOString()},
            ends_at = ${civilDayBounds(dates[29], FRIEND_FIGHT_TIME_ZONE).endsAt.toISOString()}
        where id = ${round.id}
    `;
    // A first Apple Health import sends today and the 6 days before, then the history oldest first.
    const recent = Array.from({ length: 7 }, (_, index) => day(6 - index));
    const standings = async () => {
        const [fight] = await database<{ state: string }[]>`
            select state::text from public.fights where id = ${round.id}
        `;
        const members = await database<{ user_id: string; value: number; rank: number }[]>`
            select user_id, current_value::float8 as value, rank from public.fight_members
            where fight_id = ${round.id} order by rank
        `;
        return { state: fight.state, members: members.map((member) => [member.user_id, member.value, member.rank]) };
    };
    return { round, dates, recent, standings };
}

function everyDay(days: string[], value: number) {
    return Object.fromEntries(days.map((day) => [day, value]));
}

test("a friend's late first sync waits for their older days before the round closes", async (t) => {
    const users = await createUsers(2);
    const [sam, alex] = users;
    t.after(() => removeUsers(users));
    const { round, dates, recent, standings } = await endedMonthRound(sam, alex, 2);
    await uploadSteps(sam, everyDay([...new Set([...dates, ...recent])], 8_000), FRIEND_FIGHT_TIME_ZONE);

    await uploadSteps(alex, everyDay(recent, 10_000), FRIEND_FIGHT_TIME_ZONE);
    assert.deepEqual(await memberScore(round.id, alex), { value: 50_000, complete: true }, "5 of 30 dates so far");
    await closeDueFightsForUser(sam, admin, new Date(), database);
    assert.deepEqual(await standings(), {
        state: "awaiting_final_sync",
        members: [[sam, 240_000, 1], [alex, 50_000, 2]],
    }, "the rest of Alex's month is still on its way");
    const tick = await closeDueFightsForUser(alex, admin, new Date(), database);
    assert.ok(!tick.fightIds.includes(round.id), "a round held for missing dates is not recalculated every tick");

    await uploadSteps(alex, everyDay(dates.filter((day) => !recent.includes(day)), 10_000), FRIEND_FIGHT_TIME_ZONE);
    await closeDueFightsForUser(sam, admin, new Date(), database);
    assert.deepEqual(await standings(), {
        state: "final",
        members: [[alex, 300_000, 1], [sam, 240_000, 2]],
    }, "the whole month decides the winner");
});

test("a friend's date with no Steps holds the round for six hours, no longer", async (t) => {
    const users = await createUsers(2);
    const [sam, alex] = users;
    t.after(() => removeUsers(users));
    const { dates, recent, standings } = await endedMonthRound(sam, alex, 2);
    const synced = [...new Set([...dates, ...recent])];
    await uploadSteps(sam, everyDay(synced, 8_000), FRIEND_FIGHT_TIME_ZONE);
    // Alex left the phone at home one day: Apple Health has nothing to send for it.
    await uploadSteps(alex, everyDay(synced.filter((day) => day !== dates[10]), 7_000), FRIEND_FIGHT_TIME_ZONE);

    await closeDueFightsForUser(sam, admin, new Date(), database);
    assert.equal((await standings()).state, "awaiting_final_sync");
    await closeDueFightsForUser(sam, admin, new Date(Date.now() + 5 * 3_600_000), database);
    assert.equal((await standings()).state, "awaiting_final_sync");
    await closeDueFightsForUser(sam, admin, new Date(Date.now() + 7 * 3_600_000), database);
    assert.deepEqual(await standings(), {
        state: "final",
        members: [[sam, 240_000, 1], [alex, 203_000, 2]],
    });
});

test("a history page that splits a round ended over a week ago still counts the rest of the round", async (t) => {
    const users = await createUsers(2);
    const [sam, alex] = users;
    t.after(() => removeUsers(users));
    const { dates, recent, standings } = await endedMonthRound(sam, alex, 10);
    await uploadSteps(sam, everyDay([...dates, ...recent], 8_000), FRIEND_FIGHT_TIME_ZONE);
    await closeDueFightsForUser(sam, admin, new Date(), database);
    assert.equal((await standings()).state, "awaiting_final_sync", "the round has waited for Alex since it ended");

    // Alex's first import: the recent page, then two history pages that meet inside the round.
    await uploadSteps(alex, everyDay(recent, 10_000), FRIEND_FIGHT_TIME_ZONE);
    await uploadSteps(alex, everyDay(dates.slice(0, 15), 10_000), FRIEND_FIGHT_TIME_ZONE);
    await uploadSteps(alex, everyDay([...dates.slice(15), ...recent], 10_000), FRIEND_FIGHT_TIME_ZONE);
    await closeDueFightsForUser(sam, admin, new Date(), database);
    assert.deepEqual(await standings(), {
        state: "final",
        members: [[alex, 300_000, 1], [sam, 240_000, 2]],
    });
});

test("each friend is scored by their own local days and completes once their last day is", async (t) => {
    const users = await createUsers(2);
    const [east, west] = users;
    t.after(() => removeUsers(users));
    await befriend(east, west);
    const [round] = await pairRounds(east, west);
    const day = civilDayStamp(new Date(Date.now() - 2 * 86_400_000), FRIEND_FIGHT_TIME_ZONE);
    const dayBefore = civilDayStamp(new Date(Date.now() - 3 * 86_400_000), FRIEND_FIGHT_TIME_ZONE);
    const bounds = civilDayBounds(day, FRIEND_FIGHT_TIME_ZONE);
    await database`
        update public.fights set starts_at = ${bounds.startsAt.toISOString()}, ends_at = ${bounds.endsAt.toISOString()},
            state = 'awaiting_final_sync'
        where id = ${round.id}
    `;

    await uploadSteps(east, { [dayBefore]: 1_000, [day]: 6_000 }, "Pacific/Kiritimati");
    // Synced after the round's UTC end but before her own midnight: her last day is still running.
    await uploadSteps(west, { [day]: 2_000 }, "America/Los_Angeles", new Date(bounds.endsAt.getTime() + 3 * 3_600_000));
    assert.deepEqual(await memberScore(round.id, east), { value: 6_000, complete: true },
        "his local date counts, though most of it was the day before in UTC");
    assert.deepEqual(await memberScore(round.id, west), { value: 2_000, complete: false },
        "her local day is not over yet");

    await uploadSteps(west, { [day]: 7_500 }, "America/Los_Angeles");
    assert.deepEqual(await memberScore(round.id, west), { value: 7_500, complete: true });
    const [ranks] = await database<{ east: number; west: number }[]>`
        select max(rank) filter (where user_id = ${east}) as east, max(rank) filter (where user_id = ${west}) as west
        from public.fight_members where fight_id = ${round.id}
    `;
    assert.deepEqual(ranks, { east: 2, west: 1 });
});

test(
    "either friend may change the action, and nothing else; nobody joins or is invited",
    // NOTE: once direct access closes, every service-role fight update fails on allow_score_correction.
    { skip: env.SUPABASE_CLIENT_ACCESS_CLOSED && "service-role fight updates fail with direct access closed" },
    async (t) => {
        const users = await createUsers(3);
        const [owner, friend, stranger] = users;
        t.after(() => removeUsers(users));
        await befriend(owner, friend);
        const [round] = await pairRounds(owner, friend);

        await updateFight(friend, round.id, {
            name: "Renamed",
            actionText: "Buy the coffee",
            visibility: "joinable",
            recurring: false,
            endsAt: new Date(Date.now() + 86_400_000).toISOString(),
            inviteHandles: ["anyone"],
            removeUserIds: [owner],
        }, admin, new Date(), database);
        const [edited] = await database<{ name: string; action_text: string; ends_at: string; visibility: string; recurring: boolean }[]>`
            select fight.name, fight.action_text,
                to_char(fight.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as ends_at,
                series.visibility::text as visibility, series.recurring
            from public.fights as fight join public.fight_series as series on series.id = fight.series_id
            where fight.id = ${round.id}
        `;
        assert.deepEqual(edited, {
            name: FRIEND_FIGHT_NAME, action_text: "Buy the coffee", ends_at: round.ends_at,
            visibility: "invite_only", recurring: true,
        });
        assert.equal((await pairRounds(owner, friend))[0].accepted, 2, "the pair stays together");
        await assert.rejects(updateFight(stranger, round.id, { actionText: "Nope" }, admin, new Date(), database),
            /Only the two friends/);

        const [{ join_code: joinCode }] = await database<{ join_code: string }[]>`
            select join_code from public.fight_series where id = ${round.series_id}
        `;
        await assert.rejects(createInvite(owner, round.id, "anyone", admin, database), /one on one/);
        await assert.rejects(cancelFight(owner, round.id, admin), /leave it or remove the friend/);
        await assert.rejects(joinFight(stranger, { code: joinCode, start: "now" }, null, admin, new Date(), database),
            /cannot be joined/);
    },
);

test(
    "switching to weekly ends the live round at its next 7-day mark and makes the next rounds 7 days; back to monthly runs to the end of the month the round started in",
    { skip: env.SUPABASE_CLIENT_ACCESS_CLOSED && "service-role fight updates fail with direct access closed" },
    async (t) => {
        const users = await createUsers(2);
        const [owner, friend] = users;
        t.after(() => removeUsers(users));
        await befriend(owner, friend);
        const [round] = await pairRounds(owner, friend);
        const week = 7 * 86_400_000;
        const seriesSeconds = async () => (await database<{ duration_seconds: number }[]>`
            select duration_seconds from public.fight_series where id = ${round.series_id}
        `)[0].duration_seconds;

        // Day 11 of this month's round: it now ends at the end of its second week.
        const now = new Date(Date.parse(round.starts_at) + 10 * 86_400_000 + 3_600_000);
        await updateFight(friend, round.id, { friendRoundLength: "week" }, admin, now, database);
        const [weekly] = await pairRounds(owner, friend);
        assert.deepEqual([weekly.starts_at, weekly.ends_at],
            [round.starts_at, new Date(Date.parse(round.starts_at) + 2 * week).toISOString()]);
        assert.equal(await seriesSeconds(), 7 * 86_400);

        await updateFight(owner, round.id, { friendRoundLength: "week", actionText: "Buy the coffee" }, admin, now, database);
        assert.equal((await pairRounds(owner, friend))[0].ends_at, weekly.ends_at, "choosing the same length moves nothing");

        const nextId = await mintNextRecurringFight(round.id, new Date(Date.parse(weekly.ends_at) + 1_000), database);
        const next = (await pairRounds(owner, friend)).find((item) => item.id === nextId);
        assert.ok(next);
        assert.deepEqual([next.starts_at, Date.parse(next.ends_at) - Date.parse(next.starts_at)], [weekly.ends_at, week]);

        const later = new Date(Date.parse(next.starts_at) + 3_600_000);
        await updateFight(owner, next.id, { friendRoundLength: "month" }, admin, later, database);
        const back = (await pairRounds(owner, friend)).find((item) => item.id === nextId);
        assert.equal(back?.ends_at, round.ends_at, "the end of the month the round started in");
        assert.notEqual(await seriesSeconds(), 7 * 86_400, "the series is monthly again");

        const lastDay = new Date(Date.parse(round.ends_at) - 3_600_000);
        await updateFight(owner, next.id, { friendRoundLength: "week" }, admin, lastDay, database);
        assert.equal((await pairRounds(owner, friend)).find((item) => item.id === nextId)?.ends_at, round.ends_at,
            "on the last day the round keeps its end");
        assert.equal(await seriesSeconds(), 7 * 86_400, "and the next rounds are weekly anyway");

        const afterEnd = new Date(Date.parse(round.ends_at) + 60_000);
        await assert.rejects(updateFight(owner, next.id, { friendRoundLength: "month" }, admin, afterEnd, database),
            /This round has ended/);
    },
);

test(
    "back to monthly after a weekly round crossed into a new month keeps its end, and the next round fills that month",
    { skip: env.SUPABASE_CLIENT_ACCESS_CLOSED && "service-role fight updates fail with direct access closed" },
    async (t) => {
        const users = await createUsers(2);
        const [owner, friend] = users;
        t.after(() => removeUsers(users));
        await befriend(owner, friend);
        const [round] = await pairRounds(owner, friend);
        // The pair races weekly, and this round runs 28 Sep to 5 Oct.
        await database`update public.fight_series set duration_seconds = ${7 * 86_400} where id = ${round.series_id}`;
        await database`
            update public.fights set starts_at = '2026-09-28T00:00:00Z', ends_at = '2026-10-05T00:00:00Z'
            where id = ${round.id}
        `;

        await updateFight(friend, round.id, { friendRoundLength: "month" }, admin, new Date("2026-10-02T10:00:00Z"), database);
        const [kept] = await pairRounds(owner, friend);
        assert.equal(kept.ends_at, "2026-10-05T00:00:00.000Z",
            "the September round keeps its 5 October end, so September's results don't wait for 1 November");
        const [series] = await database<{ duration_seconds: number }[]>`
            select duration_seconds from public.fight_series where id = ${round.series_id}
        `;
        assert.notEqual(series.duration_seconds, 7 * 86_400, "the series is monthly again");

        const nextId = await mintNextRecurringFight(round.id, new Date("2026-10-05T00:00:01Z"), database);
        const next = (await pairRounds(owner, friend)).find((item) => item.id === nextId);
        assert.deepEqual([next?.starts_at, next?.ends_at], ["2026-10-05T00:00:00.000Z", "2026-11-01T00:00:00.000Z"],
            "the next round runs to the end of October");
    },
);

test(
    "a weekly pair that becomes friends again stays on its 7-day grid",
    { skip: env.SUPABASE_CLIENT_ACCESS_CLOSED && "service-role fight updates fail with direct access closed" },
    async (t) => {
        const users = await createUsers(2);
        const [owner, friend] = users;
        t.after(() => removeUsers(users));
        await befriend(owner, friend);
        const [round] = await pairRounds(owner, friend);
        await updateFight(owner, round.id, { friendRoundLength: "week" }, admin, new Date(), database);
        const [weekly] = await pairRounds(owner, friend);

        await changeFriendship(owner, friend, "remove", database);
        await befriend(friend, owner);
        const rounds = await pairRounds(owner, friend);
        const live = rounds.filter((item) => item.state === "live");
        assert.equal(live.length, 1);
        assert.deepEqual(
            [Date.parse(live[0].ends_at) - Date.parse(live[0].starts_at), live[0].ends_at],
            [7 * 86_400_000, weekly.ends_at],
            "the week holding now on the old grid, not a calendar month over earlier weeks",
        );
        assert.ok(Date.parse(live[0].starts_at) <= Date.now() && Date.now() < Date.parse(live[0].ends_at));
    },
);

test("deleting an account cancels each friend round and keeps the series the friend owns", async (t) => {
    const users = await createUsers(3);
    const [leaving, staying, invited] = users;
    t.after(() => removeUsers(users));
    await befriend(staying, leaving);
    await befriend(leaving, invited);
    const [round] = await pairRounds(staying, leaving);
    const [owned] = await pairRounds(leaving, invited);

    await deleteAccount(leaving, database);
    const [kept] = await database<{
        state: string; series_id: string; paused: boolean; pair: boolean; members: string[]; series_members: string[];
    }[]>`
        select fight.state::text as state, fight.series_id, series.paused_at is not null as paused,
            series.friend_low is not null as pair,
            array(select user_id::text from public.fight_members where fight_id = fight.id) as members,
            array(select user_id::text from public.fight_series_members where series_id = series.id and state = 'accepted')
                as series_members
        from public.fights as fight join public.fight_series as series on series.id = fight.series_id
        where fight.id = ${round.id}
    `;
    assert.deepEqual(kept, {
        state: "cancelled", series_id: round.series_id, paused: true, pair: false,
        members: [staying], series_members: [staying],
    });
    const [gone] = await database<{ series: number; fights: number }[]>`
        select (select count(*)::int from public.fight_series where id = ${owned.series_id}) as series,
            (select count(*)::int from public.fights where id = ${owned.id}) as fights
    `;
    assert.deepEqual(gone, { series: 0, fights: 0 }, "what the account owned goes with it, as before");
});

test("reconnecting restores the partial month after a week crossed a month boundary", async (t) => {
    const users = await createUsers(2);
    const [owner, friend] = users;
    t.after(() => removeUsers(users));
    await befriend(owner, friend);
    const [week] = await pairRounds(owner, friend);
    const month = calendarMonthWindow(new Date(), FRIEND_FIGHT_TIME_ZONE);
    const boundary = new Date(Math.min(Date.now() - 1, Date.parse(month.startsAt) + 4 * 86_400_000));
    await database`
        update public.fights set state = 'awaiting_final_sync',
            starts_at = ${boundary}::timestamptz - interval '7 days', ends_at = ${boundary} where id = ${week.id}
    `;
    const partial = await mintNextRecurringFight(week.id, new Date(), database);
    await changeFriendship(owner, friend, "remove", database);
    await befriend(friend, owner);
    assert.deepEqual((await pairRounds(owner, friend)).map((row) => [row.id, row.state, row.ends_at]), [
        [week.id, "awaiting_final_sync", boundary.toISOString()],
        [partial, "live", month.endsAt],
    ]);
});
