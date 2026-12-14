import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import postgres from "postgres";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import {
    createFeedPostsRequestSchema,
    fightPostListResponseSchema,
} from "@/lib/types/feed/fight-post";
import { blockFeedbackAuthor } from "./feedback-supabase-query";
import { createFeedPosts, getFightPost, listFeedPeople, listFightPosts } from "./fight-posts-supabase-query";
import { createFightPostComment } from "./fight-post-engagement-supabase-query";
import { changeFriendship } from "./profile-friends-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_TEST_SERVICE_KEY;
const database = postgres(env.DATABASE_URL, { max: 1 });
after(() => database.end());

test("friends posts reach friends on Feed and stay out of fights and other people's Feeds", async (t) => {
    const users = Array.from({ length: 4 }, () => randomUUID());
    const [author, friend, opponent, stranger] = users;
    const fightId = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fightId}`;
        // Accepting a friend starts a friend round, whose fights and series hold both accounts.
        await database`delete from public.fights where friends and owner_id in ${database(users)}`;
        await database`delete from public.fight_series where friend_low is not null and owner_id in ${database(users)}`;
        await database`delete from auth.users where id in ${database(users)}`;
    });
    for (const user of users) await database`insert into auth.users (id) values (${user})`;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fightId}, ${author}, 'Office Showdown', 'live', now(), now() + interval '7 days', 'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state) values
            (${fightId}, ${author}, 'accepted'), (${fightId}, ${opponent}, 'accepted')
    `;
    await changeFriendship(friend, author, "request", database);
    await changeFriendship(author, friend, "accept", database);

    const friendsOnly = (await createFeedPosts(author, createFeedPostsRequestSchema.parse({
        body: "Friends only",
        destinations: [{ type: "friends" }],
    }), database)).posts[0];
    const everyone = (await createFeedPosts(author, createFeedPostsRequestSchema.parse({
        body: "Friends and the office",
        destinations: [{ type: "friends" }, { type: "fight", fight_id: fightId }],
    }), database)).posts[0];
    assert.ok(friendsOnly && everyone);
    assert.equal(friendsOnly.to_friends, true);
    assert.equal(friendsOnly.audience, "main");
    assert.equal(friendsOnly.fight_id, null);
    assert.equal(everyone.audience, "fight");
    assert.equal(everyone.channels[0]?.fight_id, fightId);

    const feedIds = async (viewer: string) =>
        fightPostListResponseSchema.parse(await listFightPosts(viewer, undefined, { limit: 30 }, database))
            .posts.map((post) => post.id);
    assert.deepEqual(await feedIds(author), [everyone.id, friendsOnly.id]);
    assert.deepEqual(await feedIds(friend), [everyone.id, friendsOnly.id]);
    assert.deepEqual(await feedIds(opponent), [everyone.id]);
    assert.deepEqual(await feedIds(stranger), []);
    // Old builds asked for scope=all; the old Main rule must not leak a friends-only post.
    assert.deepEqual(
        (await listFightPosts(opponent, undefined, { limit: 30, scope: "all" }, database)).posts.map((post) => post.id),
        [everyone.id],
    );
    assert.deepEqual(
        (await listFightPosts(opponent, fightId, { limit: 30 }, database)).posts.map((post) => post.id),
        [everyone.id],
        "A fight's own Feed shows only posts made for that fight",
    );

    const asFriend = (await getFightPost(friend, everyone.id, database)).post;
    const listedForFriend = (await listFightPosts(friend, undefined, { limit: 30 }, database)).posts
        .find((post) => post.id === everyone.id);
    for (const post of [asFriend, listedForFriend]) {
        assert.ok(post);
        assert.deepEqual(
            [post.audience, post.fight_id, post.fight_name, post.channels, post.to_friends],
            ["main", null, "", [], true],
            "A friend outside the fight sees a friends-only post and learns nothing about the fight",
        );
    }
    const asOpponent = (await getFightPost(opponent, everyone.id, database)).post;
    assert.deepEqual([asOpponent.audience, asOpponent.fight_id], ["fight", fightId]);
    await createFightPostComment(friend, friendsOnly.id, { body: "Nice walk" }, database);
    for (const viewer of [opponent, stranger]) {
        await assert.rejects(getFightPost(viewer, friendsOnly.id, database), { status: 403 });
    }

    await changeFriendship(author, friend, "remove", database);
    assert.deepEqual(await feedIds(friend), [], "Removing a friend hides their friends posts");
});

test("hiding a friend in Bugs & requests hides friends posts both ways", async (t) => {
    const users = Array.from({ length: 2 }, () => randomUUID());
    const [author, friend] = users;
    const fightId = randomUUID();
    t.after(async () => {
        await database`delete from public.fights where id = ${fightId}`;
        await database`delete from public.fights where friends and owner_id in ${database(users)}`;
        await database`delete from public.fight_series where friend_low is not null and owner_id in ${database(users)}`;
        await database`delete from auth.users where id in ${database(users)}`;
    });
    for (const user of users) await database`insert into auth.users (id) values (${user})`;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy)
        values (${fightId}, ${author}, 'Office Showdown', 'live', now(), now() + interval '7 days', 'UTC', 'highest_total', 'shared')
    `;
    await database`
        insert into public.fight_members (fight_id, user_id, state) values
            (${fightId}, ${author}, 'accepted'), (${fightId}, ${friend}, 'accepted')
    `;
    await changeFriendship(friend, author, "request", database);
    await changeFriendship(author, friend, "accept", database);
    const post = async (user: string, fight: string | null) =>
        (await createFeedPosts(user, createFeedPostsRequestSchema.parse({
            body: "Lunch walk",
            destinations: [{ type: "friends" }, ...(fight ? [{ type: "fight", fight_id: fight }] : [])],
        }), database)).posts[0];
    const friendsOnly = await post(author, null);
    const everyone = await post(author, fightId);
    const friendsPost = await post(friend, null);
    assert.ok(friendsOnly && everyone && friendsPost);

    // Jo taps "Hide this person" on Alex in Bugs & requests. The friendship stays.
    await blockFeedbackAuthor(author, friend, database);
    const feedIds = async (viewer: string) =>
        (await listFightPosts(viewer, undefined, { limit: 30 }, database)).posts.map((item) => item.id);
    assert.deepEqual(await feedIds(friend), [friendsPost.id, everyone.id], "The friend keeps their own post and the shared fight post");
    await assert.rejects(getFightPost(friend, friendsOnly.id, database), { status: 403 });
    await assert.rejects(createFightPostComment(friend, friendsOnly.id, { body: "Nice walk" }, database), { status: 403 });
    assert.equal((await getFightPost(friend, everyone.id, database)).post.fight_id, fightId);
    assert.deepEqual(await feedIds(author), [everyone.id, friendsOnly.id], "The hider stops seeing the friend's friends posts");
    await assert.rejects(getFightPost(author, friendsPost.id, database), { status: 403 });
});

test("a post skips fights the author never joined instead of failing", async (t) => {
    const users = Array.from({ length: 3 }, () => randomUUID());
    const [author, rival, skipper] = users;
    const [liveId, endedId, doneId] = [randomUUID(), randomUUID(), randomUUID()];
    t.after(async () => {
        await database`delete from public.fights where id in ${database([liveId, endedId, doneId])}`;
        await database`delete from auth.users where id in ${database(users)}`;
    });
    for (const user of users) await database`insert into auth.users (id) values (${user})`;
    await database`
        insert into private.notification_preferences (user_id, feed_post)
        values (${rival}, true), (${skipper}, true)
    `;
    await database`
        insert into public.fights (id, owner_id, name, state, starts_at, ends_at, time_zone, outcome_rule, goal_policy) values
            (${liveId}, ${rival}, 'Office', 'live', now(), now() + interval '7 days', 'UTC', 'highest_total', 'shared'),
            (${endedId}, ${rival}, 'Everybody', 'final', now() - interval '14 days', now() - interval '7 days', 'UTC', 'highest_total', 'shared'),
            (${doneId}, ${rival}, 'Last month', 'final', now() - interval '40 days', now() - interval '33 days', 'UTC', 'highest_total', 'shared')
    `;
    // The author got the usual invite to last week's round and never joined it.
    await database`
        insert into public.fight_members (fight_id, user_id, state) values
            (${liveId}, ${author}, 'accepted'), (${liveId}, ${rival}, 'accepted'),
            (${endedId}, ${author}, 'invited'), (${endedId}, ${rival}, 'accepted'), (${endedId}, ${skipper}, 'accepted'),
            (${doneId}, ${author}, 'accepted'), (${doneId}, ${rival}, 'accepted'), (${doneId}, ${skipper}, 'accepted')
    `;

    const created = (await createFeedPosts(author, createFeedPostsRequestSchema.parse({
        body: "Finally hit 10K today!",
        destinations: [
            { type: "friends" },
            { type: "fight", fight_id: liveId },
            { type: "fight", fight_id: endedId },
        ],
    }), database)).posts[0];
    assert.ok(created);
    assert.deepEqual(created.channels.map((channel) => channel.fight_id), [liveId]);
    assert.equal(created.to_friends, true);
    assert.deepEqual(
        (await database<{ user_id: string }[]>`
            select user_id from private.notification_intents where post_id = ${created.id}
        `).map((row) => row.user_id),
        [rival],
        "Only people in the joined fight hear about the post",
    );
    await assert.rejects(
        createFeedPosts(author, createFeedPostsRequestSchema.parse({
            body: "Only the old round",
            destinations: [{ type: "fight", fight_id: endedId }],
        }), database),
        { status: 403, message: "Join this fight to see its posts" },
    );
    assert.deepEqual(
        (await listFeedPeople(author, { fight_ids: `${liveId},${endedId}` }, database)).people.map((person) => person.user_id),
        [rival],
        "@ suggestions come from the joined fight only",
    );
    assert.deepEqual(await listFeedPeople(author, { fight_ids: endedId }, database), { people: [] });
});
