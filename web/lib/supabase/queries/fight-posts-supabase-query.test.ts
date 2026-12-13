import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as listFeed } from "@/app/api/v1/feed/route";
import { POST as blockAuthor } from "@/app/api/v1/feed/blocks/route";
import { GET as listPeople } from "@/app/api/v1/feed/people/route";
import { POST as createFeedPosts } from "@/app/api/v1/feed/posts/route";
import {
    GET as listPosts,
    POST as createPost,
} from "@/app/api/v1/fights/[fightID]/posts/route";
import { DELETE as deletePost } from "@/app/api/v1/fights/[fightID]/posts/[postID]/route";
import { POST as reportPost } from "@/app/api/v1/fights/[fightID]/posts/[postID]/report/route";
import {
    GET as listComments,
    POST as createComment,
} from "@/app/api/v1/posts/[postID]/comments/route";
import { PATCH as updatePost } from "@/app/api/v1/posts/[postID]/route";
import { POST as reactToPost } from "@/app/api/v1/posts/[postID]/reactions/route";
import {
    createFeedPostsRequestSchema,
    createFightPostCommentRequestSchema,
    createFightPostRequestSchema,
    fightPostAuthorSchema,
    listFightPostsQuerySchema,
    reportFightPostRequestSchema,
    setFightPostReactionRequestSchema,
    updateFightPostRequestSchema,
} from "@/lib/types/feed/fight-post";
import {
    createFeedPosts as writeFeedPosts,
    listFeedPeople,
    listFightPosts,
    loadVisiblePost,
} from "./fight-posts-supabase-query";
import type { Sql } from "postgres";

const userId = "11111111-1111-4111-8111-111111111111";
const fightId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const postId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

test("fight posts need a note or a photo and reject extra fields", () => {
    assert.deepEqual(
        createFightPostRequestSchema.parse({ body: "Made it up the hill." }),
        {
            body: "Made it up the hill.",
            media_ids: [],
        },
    );
    assert.equal(createFightPostRequestSchema.safeParse({}).success, false);
    assert.equal(
        createFightPostRequestSchema.safeParse({ body: "", media_ids: [] })
            .success,
        false,
    );
    assert.equal(
        createFightPostRequestSchema.safeParse({
            body: "x",
            media_ids: ["not-a-uuid"],
        }).success,
        false,
    );
    assert.equal(
        createFightPostRequestSchema.safeParse({
            body: "x",
            fight_id: fightId,
        }).success,
        false,
    );
    assert.equal(
        reportFightPostRequestSchema.safeParse({ reason: "nope" }).success,
        false,
    );
    assert.deepEqual(listFightPostsQuerySchema.parse({}), { limit: 30 });
    assert.deepEqual(listFightPostsQuerySchema.parse({ scope: "all" }), {
        limit: 30,
        scope: "all",
    });
    assert.deepEqual(
        createFeedPostsRequestSchema.parse({
            body: "Hill.",
            destinations: [
                { type: "main" },
                { type: "fight", fight_id: fightId },
            ],
        }),
        {
            body: "Hill.",
            media_ids: [],
            destinations: [
                { type: "main" },
                { type: "fight", fight_id: fightId },
            ],
            tagged_user_ids: [],
        },
    );
    assert.deepEqual(
        createFeedPostsRequestSchema.parse({
            body: "Hill.",
            destinations: [{ type: "fight", fight_id: fightId }],
        }),
        {
            body: "Hill.",
            media_ids: [],
            destinations: [{ type: "fight", fight_id: fightId }],
            tagged_user_ids: [],
        },
    );
    assert.equal(
        createFeedPostsRequestSchema.safeParse({
            body: "Hill.",
            destinations: Array.from({ length: 9 }, () => ({
                type: "fight" as const,
                fight_id: fightId,
            })),
        }).success,
        true,
    );
    assert.equal(
        createFeedPostsRequestSchema.safeParse({
            body: "Hill.",
            destinations: [],
        }).success,
        false,
    );
    assert.deepEqual(
        createFeedPostsRequestSchema.parse({
            body: "Hello everyone.",
            destinations: [{ type: "broadcast" }],
        }),
        {
            body: "Hello everyone.",
            media_ids: [],
            destinations: [{ type: "broadcast" }],
            tagged_user_ids: [],
        },
    );
    assert.equal(
        createFeedPostsRequestSchema.safeParse({
            body: "Hello everyone.",
            destinations: [{ type: "broadcast" }, { type: "main" }],
        }).success,
        false,
    );
    assert.equal(
        createFightPostCommentRequestSchema.safeParse({ body: "" }).success,
        false,
    );
    assert.equal(
        setFightPostReactionRequestSchema.safeParse({ emoji: "abc" }).success,
        false,
    );
    assert.equal(
        setFightPostReactionRequestSchema.safeParse({ emoji: "🔥" }).success,
        true,
    );
    assert.deepEqual(
        updateFightPostRequestSchema.parse({ body: "  edited  " }),
        { body: "edited" },
    );
    assert.equal(
        updateFightPostRequestSchema.safeParse({ body: "x".repeat(501) })
            .success,
        false,
    );
    assert.equal(
        updateFightPostRequestSchema.safeParse({ body: "", media_ids: [] })
            .success,
        false,
    );
});

test("feed authors keep decoding when companion_id is omitted and accept a stock animal", () => {
    assert.equal(
        fightPostAuthorSchema.parse({
            user_id: userId,
            handle: "marc",
            display_name: "Marc",
            avatar: null,
        }).companion_id,
        null,
    );
    assert.equal(
        fightPostAuthorSchema.parse({
            user_id: userId,
            handle: "marc",
            display_name: "Marc",
            avatar: null,
            companion_id: "fox",
        }).companion_id,
        "fox",
    );
    assert.equal(
        fightPostAuthorSchema.parse({
            user_id: userId,
            handle: "marc",
            display_name: "Marc",
            avatar: null,
            companion_id: "custom",
        }).companion_id,
        "custom",
    );
    assert.equal(
        fightPostAuthorSchema.safeParse({
            user_id: userId,
            handle: "marc",
            display_name: "Marc",
            avatar: null,
            companion_id: "dragon",
        }).success,
        false,
    );
});

test("listing fight posts requires roster membership before reading rows", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        if (
            sql.includes("from public.fight_members") &&
            !sql.includes("fight_posts")
        ) {
            return Promise.resolve([]);
        }
        return Promise.resolve([]);
    }) as unknown as Sql;
    await assert.rejects(
        listFightPosts(userId, fightId, { limit: 30 }, query),
        (error: unknown) =>
            error instanceof Error &&
            error.message === "Join this fight to see its posts",
    );
    assert.match(queries[0] ?? "", /from public.fight_members/);
});

test("main feed listing skips the fight roster gate", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        return Promise.resolve([]);
    }) as unknown as Sql;
    const result = await listFightPosts(
        userId,
        undefined,
        { limit: 30, scope: "main" },
        query,
    );
    assert.deepEqual(result, { posts: [], next_cursor: null });
    assert.equal(
        queries.some(
            (sql) =>
                sql.includes("from public.fight_members") &&
                !sql.includes("fight_posts"),
        ),
        false,
    );
    assert.match(queries[0] ?? "", /audience = 'main'/);
    assert.match(queries[0] ?? "", /companion_id/);
});

test("root and fight listings look up post channels", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        if (
            sql.includes("from public.fight_members") &&
            !sql.includes("fight_posts")
        ) {
            return Promise.resolve([{ state: "accepted" }]);
        }
        return Promise.resolve([]);
    }) as unknown as Sql;
    await listFightPosts(userId, undefined, { limit: 30, scope: "all" }, query);
    await listFightPosts(userId, fightId, { limit: 30 }, query);
    assert.ok(
        queries.some(
            (sql) =>
                sql.includes("fight_post_channels") &&
                sql.includes("audience = 'main'"),
        ),
    );
    assert.ok(
        queries.some(
            (sql) =>
                sql.includes("fight_post_channels") &&
                sql.includes("from public.fight_members"),
        ),
    );
});

test("default feed listing includes app-wide posts", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        return Promise.resolve([]);
    }) as unknown as Sql;
    const result = await listFightPosts(userId, undefined, { limit: 30 }, query);
    assert.deepEqual(result, { posts: [], next_cursor: null });
    assert.match(queries[0] ?? "", /post\.app_wide/);
});

test("broadcast posts are admin-only and skip fight copies", async () => {
    const queries: string[] = [];
    const query = Object.assign(
        (first: TemplateStringsArray) => {
            const sql = first.join("?").replace(/\s+/g, " ").trim();
            queries.push(sql);
            // Signed in with Apple under an email that is not on the admin list.
            if (sql.includes("auth.identities")) {
                return Promise.resolve([{ email: "marc.lookalike@gmail.com" }]);
            }
            return Promise.resolve([]);
        },
        {
            begin: async () => {
                throw new Error("broadcast must not write for other people");
            },
        },
    ) as unknown as Sql;
    await assert.rejects(
        writeFeedPosts(
            userId,
            createFeedPostsRequestSchema.parse({
                body: "Hello everyone.",
                destinations: [{ type: "broadcast" }],
            }),
            query,
        ),
        (error: unknown) =>
            error instanceof Error && error.message === "Only a FitFight admin can broadcast",
    );
    assert.ok(queries.some((sql) => sql.includes("auth.identities")));
});

test("Marc broadcast checks the daily post limit before writing", async () => {
    const queries: string[] = [];
    const query = Object.assign(
        (first: TemplateStringsArray) => {
            const sql = first.join("?").replace(/\s+/g, " ").trim();
            queries.push(sql);
            if (sql.includes("auth.identities")) {
                return Promise.resolve([{ email: "marc@marclamy.com" }]);
            }
            if (sql.includes("interval '24 hours'")) {
                return Promise.resolve([{ n: 20 }]);
            }
            return Promise.resolve([]);
        },
        {
            begin: async () => {
                throw new Error("rate-limited broadcast must not write");
            },
        },
    ) as unknown as Sql;
    await assert.rejects(
        writeFeedPosts(
            userId,
            createFeedPostsRequestSchema.parse({
                body: "Hello everyone.",
                destinations: [{ type: "broadcast" }],
            }),
            query,
        ),
        (error: unknown) =>
            error instanceof Error &&
            error.message ===
                "You’ve posted a few times recently. Try again later.",
    );
    assert.ok(queries.some((sql) => sql.includes("auth.identities")));
    assert.ok(queries.some((sql) => sql.includes("interval '24 hours'")));
});

test("app-wide posts are visible without a shared fight", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        if (sql.includes("from public.fight_posts")) {
            return Promise.resolve([
                {
                    id: postId,
                    audience: "main",
                    fight_id: null,
                    author_id: "99999999-9999-4999-8999-999999999999",
                    app_wide: true,
                },
            ]);
        }
        return Promise.resolve([]);
    }) as unknown as Sql;
    const post = await loadVisiblePost(userId, postId, query);
    assert.equal(post.app_wide, true);
    assert.equal(
        queries.some((sql) => sql.includes("from public.fight_members")),
        false,
    );
});

test("one feed listing includes main and fight posts", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        return Promise.resolve([]);
    }) as unknown as Sql;
    const result = await listFightPosts(
        userId,
        undefined,
        { limit: 30, scope: "all" },
        query,
    );
    assert.deepEqual(result, { posts: [], next_cursor: null });
    assert.equal(
        queries.some(
            (sql) =>
                sql.includes("from public.fight_members") &&
                !sql.includes("fight_posts"),
        ),
        false,
    );
    assert.match(queries[0] ?? "", /audience = 'main'/);
    assert.match(queries[0] ?? "", /audience = 'fight'/);
});

test("fight post listing keeps posts from other windows in the same series", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        if (
            sql.includes("from public.fight_members") &&
            !sql.includes("fight_posts")
        ) {
            return Promise.resolve([{ state: "accepted" }]);
        }
        return Promise.resolve([]);
    }) as unknown as Sql;
    const result = await listFightPosts(userId, fightId, { limit: 30 }, query);
    assert.deepEqual(result, { posts: [], next_cursor: null });
    assert.match(queries[1] ?? "", /series_id/);
    assert.match(queries[1] ?? "", /sibling/);
});

test("feed people listing only includes opponents from finished fights", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        return Promise.resolve([]);
    }) as unknown as Sql;
    const result = await listFeedPeople(userId, { main: "true" }, query);
    assert.deepEqual(result, { people: [] });
    assert.ok(queries.some((sql) => /done_fight.state = 'final'/.test(sql)));
    assert.ok(queries.some((sql) => /profile.companion_id/.test(sql)));
});

test("founder fights share no Main posts, host Feed posts or tag candidates", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        if (sql.startsWith("select id, audience::text")) {
            return Promise.resolve([
                {
                    id: postId,
                    audience: "main",
                    fight_id: null,
                    author_id: "99999999-9999-4999-8999-999999999999",
                    app_wide: false,
                },
            ]);
        }
        return Promise.resolve(sql.includes("as ok") ? [{ ok: true }] : []);
    }) as unknown as Sql;
    await loadVisiblePost(userId, postId, query);
    const visibility = queries.at(-1) ?? "";
    await listFightPosts(userId, undefined, { limit: 30, scope: "all" }, query);
    const listing = queries.at(-1) ?? "";
    await listFeedPeople(userId, { main: "true" }, query);
    const people = queries.at(-1) ?? "";
    assert.match(visibility, /shared\.host_id is null/);
    assert.match(listing, /shared\.host_id is null/);
    assert.match(listing, /joined\.host_id is distinct from \?::uuid/);
    assert.match(people, /done_fight\.host_id is null/);
});

test("a founder fight alone does not open Main posting", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        return Promise.resolve([{ n: 0 }]);
    }) as unknown as Sql;
    await assert.rejects(
        writeFeedPosts(
            userId,
            createFeedPostsRequestSchema.parse({
                body: "Hello.",
                destinations: [{ type: "main" }],
            }),
            query,
        ),
        (error: unknown) =>
            error instanceof Error &&
            error.message === "Join a fight before posting to Main",
    );
    assert.match(queries[0] ?? "", /fight\.host_id is null/);
});

test("a post to friends only is stored without a fight and skips the Main check", async () => {
    const queries: { sql: string; values: unknown[] }[] = [];
    const query = Object.assign(
        (first: TemplateStringsArray, ...values: unknown[]) => {
            const sql = first.join("?").replace(/\s+/g, " ").trim();
            queries.push({ sql, values });
            if (sql.startsWith("insert into public.fight_posts")) {
                return Promise.resolve([{ id: postId }]);
            }
            return Promise.resolve([]);
        },
        {
            begin: async (_mode: string, run: (sql: Sql) => Promise<unknown>) =>
                run(query),
        },
    ) as unknown as Sql;
    assert.equal(
        createFeedPostsRequestSchema.safeParse({
            body: "Lunch walk done.",
            destinations: [{ type: "friends" }, { type: "broadcast" }],
        }).success,
        false,
    );
    await writeFeedPosts(
        userId,
        createFeedPostsRequestSchema.parse({
            body: "Lunch walk done.",
            destinations: [{ type: "friends" }],
        }),
        query,
    );
    const insert = queries.find(({ sql }) =>
        sql.startsWith("insert into public.fight_posts"),
    );
    assert.ok(insert);
    assert.match(insert.sql, /to_friends/);
    assert.deepEqual(insert.values, [
        null,
        userId,
        "Lunch walk done.",
        "main",
        false,
        false,
        true,
    ]);
    assert.equal(
        queries.some(({ sql }) => sql.includes("fight.host_id is null")),
        false,
    );
});

test("a post to friends and a fight keeps its fight and goes to friends too", async () => {
    const inserts: unknown[][] = [];
    const query = Object.assign(
        (first: TemplateStringsArray, ...values: unknown[]) => {
            const sql = first.join("?").replace(/\s+/g, " ").trim();
            if (sql.startsWith("insert into public.fight_posts")) {
                inserts.push(values);
                return Promise.resolve([{ id: postId }]);
            }
            if (
                sql.includes("from public.fight_members") &&
                !sql.includes("fight_posts")
            ) {
                return Promise.resolve([
                    { state: "accepted", fight_id: fightId },
                ]);
            }
            return Promise.resolve([]);
        },
        {
            begin: async (_mode: string, run: (sql: Sql) => Promise<unknown>) =>
                run(query),
        },
    ) as unknown as Sql;
    await writeFeedPosts(
        userId,
        createFeedPostsRequestSchema.parse({
            body: "Lunch walk done.",
            destinations: [
                { type: "friends" },
                { type: "fight", fight_id: fightId },
            ],
        }),
        query,
    );
    assert.deepEqual(inserts, [
        [fightId, userId, "Lunch walk done.", "fight", false, false, true],
    ]);
});

// Builds before 1.3.0 keep last week's Everybody round under "Everyone" even when the author only got the invite.
const endedRoundId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
function joinedOnlyFakeSql(written: { sql: string; values: unknown[] }[]) {
    const query = Object.assign(
        (first: TemplateStringsArray | string[], ...values: unknown[]) => {
            // sql(list) builds an "in (...)" list; hand the ids back so the fake can read them.
            if (!("raw" in first)) return first;
            const sql = first.join("?").replace(/\s+/g, " ").trim();
            written.push({ sql, values });
            if (/^select \w+ from public\.fight_members where/.test(sql)) {
                const asked = values.flat();
                return Promise.resolve(
                    asked.some(
                        (value) => String(value).toLowerCase() === fightId,
                    )
                        ? [{ state: "accepted", fight_id: fightId }]
                        : [],
                );
            }
            if (sql.startsWith("insert into public.fight_posts")) {
                return Promise.resolve([{ id: postId }]);
            }
            return Promise.resolve([]);
        },
        {
            begin: async (_mode: string, run: (sql: Sql) => Promise<unknown>) =>
                run(query),
        },
    ) as unknown as Sql;
    return query;
}

test("an Everyone post skips rounds the author never joined", async () => {
    const written: { sql: string; values: unknown[] }[] = [];
    await writeFeedPosts(
        userId,
        createFeedPostsRequestSchema.parse({
            body: "Finally hit 10K today!",
            destinations: [
                { type: "friends" },
                { type: "fight", fight_id: endedRoundId },
                { type: "fight", fight_id: fightId.toUpperCase() },
            ],
        }),
        joinedOnlyFakeSql(written),
    );
    const post = written.find(({ sql }) =>
        sql.startsWith("insert into public.fight_posts"),
    );
    assert.deepEqual(post?.values, [
        fightId.toUpperCase(),
        userId,
        "Finally hit 10K today!",
        "fight",
        false,
        false,
        true,
    ]);
    assert.deepEqual(
        written
            .filter(({ sql }) =>
                sql.startsWith("insert into public.fight_post_channels"),
            )
            .map(({ values }) => values[1]),
        [fightId.toUpperCase()],
    );
});

test("a post only to a round the author never joined is still refused", async () => {
    const written: { sql: string; values: unknown[] }[] = [];
    await assert.rejects(
        writeFeedPosts(
            userId,
            createFeedPostsRequestSchema.parse({
                body: "Hello.",
                destinations: [{ type: "fight", fight_id: endedRoundId }],
            }),
            joinedOnlyFakeSql(written),
        ),
        (error: unknown) =>
            error instanceof Error &&
            error.message === "Join this fight to see its posts",
    );
    assert.equal(
        written.some(({ sql }) => sql.startsWith("insert into")),
        false,
    );
});

test("@ suggestions skip rounds the author never joined", async () => {
    const written: { sql: string; values: unknown[] }[] = [];
    const query = joinedOnlyFakeSql(written);
    assert.deepEqual(
        await listFeedPeople(
            userId,
            { fight_ids: `${endedRoundId},${fightId}` },
            query,
        ),
        { people: [] },
    );
    const people = written.find(({ sql }) => sql.startsWith("select distinct"));
    assert.ok(people);
    assert.ok(
        people.values.some(
            (value) => Array.isArray(value) && value.join() === fightId,
        ),
    );
    written.length = 0;
    assert.deepEqual(
        await listFeedPeople(userId, { fight_ids: endedRoundId }, query),
        { people: [] },
    );
    assert.equal(
        written.some(({ sql }) => sql.startsWith("select distinct")),
        false,
    );
});

test("the Feed lists friends posts for friends, never inside a fight", async () => {
    const queries: string[] = [];
    const query = ((first: TemplateStringsArray) => {
        queries.push(first.join("?").replace(/\s+/g, " ").trim());
        return Promise.resolve([]);
    }) as unknown as Sql;
    await listFightPosts(userId, undefined, { limit: 30 }, query);
    const listing = queries[0] ?? "";
    assert.match(
        listing,
        /\? ?::uuid is null and post\.to_friends and \( post\.author_id = \? or \( exists \( select 1 from private\.profile_friendships/,
    );
    assert.match(listing, /friendship\.state = 'accepted'/);
    // A Feed hide, a Bugs & requests hide or a block, by either person, stops friends posts.
    const friendsBranch = listing.slice(
        listing.lastIndexOf("post.to_friends and ("),
    );
    for (const table of ["feed_blocks", "feedback_blocks", "profile_blocks"]) {
        assert.match(friendsBranch, new RegExp(`private\\.${table}`));
    }
    assert.match(
        friendsBranch,
        /blocked\.blocker_id = post\.author_id and blocked\.blocked_id = \?\) or \(blocked\.blocker_id = \? and blocked\.blocked_id = post\.author_id/,
    );
    assert.match(listing, /post\.audience = 'main' and not post\.to_friends/);
});

test("a friends-only post opens for friends and nobody else", async () => {
    const author = "99999999-9999-4999-8999-999999999999";
    for (const friend of [true, false]) {
        const queries: string[] = [];
        const query = ((first: TemplateStringsArray) => {
            const sql = first.join("?").replace(/\s+/g, " ").trim();
            queries.push(sql);
            if (sql.startsWith("select id, audience::text")) {
                return Promise.resolve([
                    {
                        id: postId,
                        audience: "main",
                        fight_id: null,
                        author_id: author,
                        app_wide: false,
                        to_friends: true,
                    },
                ]);
            }
            return Promise.resolve([{ ok: friend }]);
        }) as unknown as Sql;
        if (friend) {
            const post = await loadVisiblePost(userId, postId, query);
            assert.equal(post.to_friends, true);
        } else {
            await assert.rejects(
                loadVisiblePost(userId, postId, query),
                (error: unknown) =>
                    error instanceof Error &&
                    error.message === "You cannot see that post",
            );
        }
        assert.match(queries[1] ?? "", /private\.profile_friendships/);
        assert.match(queries[1] ?? "", /private\.feedback_blocks/);
        assert.match(queries[1] ?? "", /private\.profile_blocks/);
        assert.equal(queries.length, 2);
    }
});

test("feed and fight post routes authenticate before reading or writing", async () => {
    const context = {
        params: Promise.resolve({ fightID: fightId, postID: postId }),
    };
    const feed = await listFeed(
        new Request("https://staging.fitfight.app/api/v1/feed"),
        {
            params: Promise.resolve({}),
        },
    );
    const posts = await listPosts(
        new Request(
            `https://staging.fitfight.app/api/v1/fights/${fightId}/posts`,
        ),
        context,
    );
    const created = await createPost(
        new Request(
            `https://staging.fitfight.app/api/v1/fights/${fightId}/posts`,
            {
                method: "POST",
            },
        ),
        context,
    );
    const removed = await deletePost(
        new Request(
            `https://staging.fitfight.app/api/v1/fights/${fightId}/posts/${postId}`,
            {
                method: "DELETE",
            },
        ),
        context,
    );
    const reported = await reportPost(
        new Request(
            `https://staging.fitfight.app/api/v1/fights/${fightId}/posts/${postId}/report`,
            {
                method: "POST",
            },
        ),
        context,
    );
    const blocked = await blockAuthor(
        new Request("https://staging.fitfight.app/api/v1/feed/blocks", {
            method: "POST",
        }),
        { params: Promise.resolve({}) },
    );
    const composed = await createFeedPosts(
        new Request("https://staging.fitfight.app/api/v1/feed/posts", {
            method: "POST",
        }),
        { params: Promise.resolve({}) },
    );
    const people = await listPeople(
        new Request("https://staging.fitfight.app/api/v1/feed/people"),
        {
            params: Promise.resolve({}),
        },
    );
    const updated = await updatePost(
        new Request(`https://staging.fitfight.app/api/v1/posts/${postId}`, {
            method: "PATCH",
        }),
        { params: Promise.resolve({ postID: postId }) },
    );
    const comments = await listComments(
        new Request(
            `https://staging.fitfight.app/api/v1/posts/${postId}/comments`,
        ),
        {
            params: Promise.resolve({ postID: postId }),
        },
    );
    const commented = await createComment(
        new Request(
            `https://staging.fitfight.app/api/v1/posts/${postId}/comments`,
            {
                method: "POST",
            },
        ),
        { params: Promise.resolve({ postID: postId }) },
    );
    const reacted = await reactToPost(
        new Request(
            `https://staging.fitfight.app/api/v1/posts/${postId}/reactions`,
            {
                method: "POST",
            },
        ),
        { params: Promise.resolve({ postID: postId }) },
    );
    for (const response of [
        feed,
        posts,
        created,
        removed,
        reported,
        blocked,
        composed,
        people,
        updated,
        comments,
        commented,
        reacted,
    ]) {
        assert.equal(response.status, 401);
    }
});
