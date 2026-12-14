import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { acceptFightParticipation } from "./accept-fight-participation-supabase-query";
import contract from "../../../../contracts/fixtures/legacy-build-113.json";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { legacyMembership113Schema } from "@/lib/types/testing/legacy-client";

const env = databaseTestEnvironmentSchema.parse(process.env);
const database = postgres(env.DATABASE_URL, { max: 1 });
const admin = createClient(
    env.SUPABASE_TEST_URL,
    env.SUPABASE_TEST_SERVICE_KEY,
    {
        auth: { persistSession: false, autoRefreshToken: false },
    },
);
after(() => database.end());

async function signInLegacyAccount(userIds: string[]) {
    const email = `legacy-${randomUUID()}@example.com`;
    const password = randomUUID();
    const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
    });
    assert.equal(created.error, null);
    assert.ok(created.data.user);
    const userId = created.data.user.id;
    userIds.push(userId);
    const client = createClient(
        env.SUPABASE_TEST_URL,
        env.SUPABASE_TEST_ANON_KEY,
        {
            auth: { persistSession: false, autoRefreshToken: false },
        },
    );
    assert.equal(
        (await client.auth.signInWithPassword({ email, password })).error,
        null,
    );
    const handle = `ci_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
    assert.equal(
        (
            await client
                .from("profiles")
                .update({
                    handle,
                    handle_set_at: new Date().toISOString(),
                    display_name: "Legacy Person",
                })
                .eq("user_id", userId)
        ).error,
        null,
    );
    return { client, userId, handle };
}

test("public build 113 can name its profile, create, invite, accept, decline, and read after migration", async (t) => {
    const accounts = [];
    const userIds: string[] = [];
    t.after(async () => {
        for (const userId of userIds) {
            await database`delete from public.fights where owner_id = ${userId}`;
            await database`delete from auth.users where id = ${userId}`;
        }
    });
    for (let index = 0; index < 3; index++) {
        accounts.push(await signInLegacyAccount(userIds));
    }
    const [owner, invitee, stranger] = accounts;
    const profiles = await owner.client
        .from("profiles")
        .select(contract.profile_select)
        .in("handle", [invitee.handle]);
    assert.equal(profiles.error, null);
    assert.deepEqual(profiles.data, [
        {
            user_id: invitee.userId,
            handle: invitee.handle,
            display_name: "Legacy Person",
        },
    ]);

    const now = new Date().toISOString();
    const created = await owner.client
        .from("fights")
        .insert({
            ...contract.fight_insert,
            owner_id: owner.userId,
            starts_at: now,
            ends_at: new Date(Date.now() + 3_600_000).toISOString(),
        })
        .select("id")
        .single();
    assert.equal(created.error, null);
    assert.ok(created.data);
    const fightId = created.data.id;
    assert.equal(typeof fightId, "string");
    assert.equal(
        (
            await owner.client.from("fight_members").insert([
                {
                    fight_id: fightId,
                    user_id: owner.userId,
                    state: "accepted",
                    accepted_at: now,
                },
                {
                    fight_id: fightId,
                    user_id: invitee.userId,
                    state: "invited",
                },
            ])
        ).error,
        null,
    );

    assert.equal(
        (
            await stranger.client.from("fight_members").insert({
                fight_id: fightId,
                user_id: stranger.userId,
                state: "accepted",
                accepted_at: now,
            })
        ).error?.code,
        "42501",
        "strangers cannot join a private fight",
    );
    assert.equal(
        (
            await owner.client.from("fight_members").insert({
                fight_id: fightId,
                user_id: stranger.userId,
                state: "accepted",
                accepted_at: now,
            })
        ).error?.code,
        "42501",
        "owners cannot accept for another person",
    );
    assert.equal(
        (
            await invitee.client
                .from("fight_members")
                .update({
                    ...contract.accept_update,
                    accepted_at: now,
                })
                .eq("fight_id", fightId)
                .eq("user_id", invitee.userId)
        ).error,
        null,
    );

    const members = await invitee.client
        .from("fight_members")
        .select(contract.member_select)
        .eq("fight_id", fightId);
    assert.equal(members.error, null);
    assert.ok(members.data);
    assert.equal(members.data.length, 2);
    for (const row of legacyMembership113Schema.array().parse(members.data)) {
        assert.deepEqual(
            Object.keys(row).sort(),
            contract.member_select.split(",").sort(),
        );
        assert.equal(row.state, "accepted");
        assert.equal(row.current_value, null);
        assert.equal(row.final_value, null);
        assert.equal(row.rank, null);
    }
    assert.equal(
        (
            await invitee.client
                .from("fight_members")
                .update({ current_value: 999999 })
                .eq("fight_id", fightId)
                .eq("user_id", invitee.userId)
        ).error?.code,
        "42501",
    );
    assert.equal(
        (
            await owner.client
                .from("fights")
                .update({ state: "final" })
                .eq("id", fightId)
        ).error?.code,
        "42501",
    );
    const fights = await invitee.client
        .from("fights")
        .select(contract.fight_select)
        .eq("id", fightId)
        .single();
    assert.equal(fights.error, null);
    assert.ok(fights.data);
    assert.deepEqual(
        Object.keys(fights.data).sort(),
        contract.fight_select.split(",").sort(),
    );
    const steps = await invitee.client
        .from("step_days")
        .select(contract.steps_select)
        .eq("user_id", owner.userId);
    assert.equal(steps.error, null);

    assert.equal(
        (
            await owner.client.from("fight_members").insert({
                fight_id: fightId,
                user_id: stranger.userId,
                state: "invited",
            })
        ).error,
        null,
    );
    assert.equal(
        (
            await stranger.client
                .from("fight_members")
                .update(contract.decline_update)
                .eq("fight_id", fightId)
                .eq("user_id", stranger.userId)
        ).error,
        null,
    );
    const declined = await stranger.client
        .from("fight_members")
        .select("state")
        .eq("fight_id", fightId)
        .eq("user_id", stranger.userId)
        .single();
    assert.equal(declined.error, null);
    assert.deepEqual(declined.data, { state: "declined" });
});

test("public build 113 cannot add anyone to friend, Fight Marc, or recurring rounds", async (t) => {
    const userIds: string[] = [];
    t.after(async () => {
        await database`delete from public.fights where owner_id = any(${userIds}::uuid[])`;
        await database`delete from public.fight_series where owner_id = any(${userIds}::uuid[])`;
        await database`delete from auth.users where id = any(${userIds}::uuid[])`;
    });
    const owner = await signInLegacyAccount(userIds);
    const friend = await signInLegacyAccount(userIds);
    const extra = await signInLegacyAccount(userIds);
    const [friendLow, friendHigh] = [owner.userId, friend.userId].sort();
    // Rounds the server makes: the owner and the friend are both accepted, as the API leaves them.
    const serverRound = async (round: {
        recurring: boolean;
        friends?: boolean;
        hostId?: string;
    }) => {
        const [series] = await database<{ id: string }[]>`
            insert into public.fight_series (
                owner_id, host_id, join_code, recurring, duration_seconds, name, time_zone,
                friend_low, friend_high
            )
            values (
                ${owner.userId}, ${round.hostId ?? null},
                ${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()},
                ${round.recurring}, 2592000, 'Server round', 'UTC',
                ${round.friends ? friendLow : null}, ${round.friends ? friendHigh : null}
            )
            returning id
        `;
        const [fight] = await database<{ id: string }[]>`
            insert into public.fights (
                owner_id, host_id, name, state, starts_at, ends_at, time_zone, metric,
                outcome_rule, goal_policy, stake_kind, series_id, friends
            )
            values (
                ${owner.userId}, ${round.hostId ?? null}, 'Server round', 'live',
                now() - interval '1 day', now() + interval '29 days', 'UTC', 'steps',
                'highest_total', 'shared', 'action', ${series.id}, ${round.friends ?? false}
            )
            returning id
        `;
        await database`
            insert into public.fight_members (fight_id, user_id, state, accepted_at)
            values
                (${fight.id}, ${owner.userId}, 'accepted', now()),
                (${fight.id}, ${friend.userId}, 'accepted', now())
        `;
        await database`update public.fight_series set current_fight_id = ${fight.id} where id = ${series.id}`;
        return fight.id;
    };
    const inviteExtra = (fightId: string) =>
        owner.client.from("fight_members").insert({
            fight_id: fightId,
            user_id: extra.userId,
            state: "invited",
        });
    const acceptAsExtra = (fightId: string) =>
        extra.client
            .from("fight_members")
            .update({ state: "accepted", accepted_at: new Date().toISOString() })
            .eq("fight_id", fightId)
            .eq("user_id", extra.userId)
            .select("state");

    const friendRound = await serverRound({ recurring: true, friends: true });
    const founderRound = await serverRound({ recurring: true, hostId: friend.userId });
    const recurringRound = await serverRound({ recurring: true });
    for (const [fightId, kind] of [
        [friendRound, "friend"],
        [founderRound, "Fight Marc"],
        [recurringRound, "recurring"],
    ]) {
        assert.equal(
            (await inviteExtra(fightId)).error?.code,
            "42501",
            `the owner cannot add another account to a ${kind} round`,
        );
    }

    // An invite planted before the rule changed cannot be accepted into a friend or Fight Marc round.
    for (const fightId of [friendRound, founderRound]) {
        await database`
            insert into public.fight_members (fight_id, user_id, state)
            values (${fightId}, ${extra.userId}, 'invited')
        `;
        const planted = await acceptAsExtra(fightId);
        assert.equal(planted.error, null);
        assert.deepEqual(planted.data, []);
        await assert.rejects(
            acceptFightParticipation(extra.userId, fightId, undefined, "now", new Date(), undefined, database, admin),
            { status: 403, code: "forbidden" },
        );
        const [stillInvited] = await database<{ state: string }[]>`
            select state::text as state from public.fight_members
            where fight_id = ${fightId} and user_id = ${extra.userId}
        `;
        assert.equal(stillInvited.state, "invited");
    }

    // The server invites people into ordinary repeating fights; build 113 still accepts those.
    await database`
        insert into public.fight_members (fight_id, user_id, state)
        values (${recurringRound}, ${extra.userId}, 'invited')
    `;
    const serverInvite = await acceptAsExtra(recurringRound);
    assert.equal(serverInvite.error, null);
    assert.deepEqual(serverInvite.data, [{ state: "accepted" }]);

    // A one-off fight the server made still takes build 113 invites.
    const oneOffRound = await serverRound({ recurring: false });
    assert.equal((await inviteExtra(oneOffRound)).error, null);
    const accepted = await acceptAsExtra(oneOffRound);
    assert.equal(accepted.error, null);
    assert.deepEqual(accepted.data, [{ state: "accepted" }]);
});
