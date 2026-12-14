import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sql } from "postgres";
import { fightImageRunnerSchema } from "@/lib/types/fight-images/fight-image";
import { deleteAccount } from "./delete-account-supabase-query";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "test-secret-key";

function createDatabaseStub(options: {
    profileExists: boolean;
    mediaPaths?: string[];
    pictures?: Record<string, unknown>[];
    steps?: Record<string, unknown>[];
}) {
    const queries: string[] = [];
    const calls: { sql: string; values: unknown[] }[] = [];
    const query = ((first: TemplateStringsArray, ...values: unknown[]) => {
        const sql = first.join("?").replace(/\s+/g, " ").trim();
        queries.push(sql);
        calls.push({ sql, values });
        if (sql.includes("select id as user_id from public.profiles")) {
            return Promise.resolve(
                options.profileExists ? [{ user_id: "user-id" }] : [],
            );
        }
        if (sql.includes("select object_path from public.media_objects")) {
            return Promise.resolve(
                (options.mediaPaths ?? []).map((object_path) => ({
                    object_path,
                })),
            );
        }
        if (
            sql.startsWith(
                "select id, runners, inputs, attempt_log, error from private.fight_group_images",
            )
        ) {
            return Promise.resolve(options.pictures ?? []);
        }
        if (
            sql.startsWith(
                "select step.id, step.input, step.output, step.error, runs.owned from private.ai_steps",
            )
        ) {
            return Promise.resolve(options.steps ?? []);
        }
        return Promise.resolve([]);
    }) as unknown as Sql;
    Object.assign(query, {
        array: (values: readonly unknown[]) => values,
        json: (value: unknown) => value,
    });
    const database = Object.assign(query, {
        begin: async (
            _options: string,
            callback: (sql: Sql) => Promise<unknown>,
        ) => callback(query),
    });
    return { database, queries, calls };
}

test("account deletion removes owned Fights and every user-owned row before the auth user", async () => {
    const { database, queries } = createDatabaseStub({ profileExists: true });

    const appleAuthorizationRevoked = await deleteAccount("user-id", database);

    assert.equal(appleAuthorizationRevoked, false);
    for (const table of [
        "public.feedback_votes",
        "public.feedback_comments",
        "public.feedback_posts",
        "private.feedback_post_reports",
        "private.feedback_blocks",
        "private.fight_post_reports",
        "private.fight_post_comment_reports",
        "private.feed_blocks",
        "public.fight_post_comments",
        "public.fight_post_reactions",
        "public.fight_post_tags",
        "public.fight_posts",
        "public.media_objects",
        "public.fights",
        "public.fight_series",
        "public.fight_series_members",
        "private.fight_score_snapshots",
        "private.activity_metrics",
        "private.activity_raw",
        "private.metric_observations",
        "private.provider_events",
        "private.provider_uploads",
        "private.healthkit_step_source_days",
        "private.healthkit_step_sample_deletions",
        "private.healthkit_step_samples",
        "private.healthkit_step_syncs",
        "private.healthkit_activity_days",
        "private.healthkit_workouts",
        "public.metric_days",
        "public.step_days",
        "public.fight_members",
        "public.fight_invites",
        "public.friendships",
        "public.data_sources",
        "private.fight_join_attempts",
        "auth.sessions",
        "auth.refresh_tokens",
        "auth.identities",
        "auth.users",
    ]) {
        assert.ok(
            queries.some((query) => query.includes(`delete from ${table}`)),
            table,
        );
    }
    assert.ok(
        queries.some((query) => query.includes("update public.fight_series")),
    );
    assert.ok(
        queries.some(
            (query) =>
                query.startsWith("update private.custom_character_purchases") &&
                query.includes("name = null") &&
                query.includes("line = null"),
        ),
        "the custom character's name and line go with its description",
    );
    assert.ok(
        queries.some((query) =>
            query.includes("public.fights where owner_id = ?"),
        ),
    );
    assert.ok(
        queries.some((query) =>
            query.includes("public.fight_members where user_id = ?"),
        ),
    );
    assert.equal(
        queries.some((query) => query.includes("update public.profiles")),
        false,
    );
    assert.equal(
        queries.some((query) => query.includes("update auth.users")),
        false,
    );
    assert.equal(queries.at(-1), "delete from auth.users where id = ?");
});

test("account deletion blanks its character in every fight picture record and model log, before its own fights go", async () => {
    const sam = "5a1d3c6e-1111-4aaa-8bbb-000000000001";
    const art =
        "https://supabase.tryblend.ai/storage/v1/object/public/generated/sam/fit.png";
    const roster =
        "Total characters: 2\nCaptain \"Sam\": A tall otter in a red cape\nFox: A small orange fox";
    const runners = [
        {
            userId: sam,
            isOwner: false,
            acceptedAt: "2026-12-01T10:00:00.000Z",
            kind: "custom",
            companionKey: `custom:${art}`,
            rosterName: 'Captain "Sam"',
            description: "A tall otter in a red cape",
            artUrl: art,
        },
        {
            userId: "5a1d3c6e-1111-4aaa-8bbb-000000000002",
            isOwner: true,
            acceptedAt: "2026-12-01T09:00:00.000Z",
            kind: "stock",
            companionKey: "fox",
            rosterName: "Fox",
            description: "A small orange fox",
            artUrl: "https://supabase.tryblend.ai/storage/v1/object/public/generated/fox.png",
        },
    ];
    const { database, calls } = createDatabaseStub({
        profileExists: true,
        pictures: [
            {
                id: "ready",
                status: "ready",
                runners,
                inputs: { cast_roster: roster },
                attempt_log: [
                    {
                        run_id: "run-1",
                        check: JSON.stringify({ counts: [{ name: runners[0].rosterName, count: 1 }, { name: "Fox", count: 1 }] }),
                        problems: [],
                    },
                ],
                error: null,
            },
            {
                id: "failed",
                status: "failed",
                runners,
                inputs: { cast_roster: roster },
                attempt_log: [
                    {
                        run_id: "run-0",
                        check: "{}",
                        problems: ['captain "sam": expected 1, saw 0'],
                    },
                ],
                error: 'captain "sam": expected 1, saw 0',
            },
            {
                id: "claimed",
                status: "running",
                runners: null,
                inputs: null,
                attempt_log: [],
                error: null,
            },
        ],
        steps: [
            {
                id: "step",
                owned: false,
                input: { prompt: `Draw these runners.\n${roster}`, images: [] },
                output: JSON.stringify({ counts: [{ name: runners[0].rosterName.toUpperCase(), count: 1 }] }),
                error: null,
            },
        ],
    });

    await deleteAccount(sam, database);

    const position = (fragment: string) =>
        calls.findIndex((call) => call.sql.includes(fragment));
    const lock = position("pg_advisory_xact_lock(hashtext('fitfight:fight-images'))");
    assert.ok(lock >= 0 && lock < position("from private.fight_group_images"));
    assert.ok(
        position("from private.fight_group_images") <
            position("delete from public.fights where owner_id"),
        "its own fights take their pictures with them, so the pictures are read first",
    );
    const written = calls.filter(
        (call) =>
            call.sql.startsWith("update private.fight_group_images") ||
            call.sql.startsWith("update private.ai_steps"),
    );
    assert.equal(written.length, 4, "three pictures and one model log");
    const ready = written.find((call) => call.values.at(-1) === "ready");
    assert.deepEqual(
        fightImageRunnerSchema.array().parse(ready?.values[1]),
        [runners[1]],
        "the remaining roster still decodes after the account leaves",
    );
    const step = written.find((call) => call.values.at(-1) === "step");
    const countCheck = JSON.parse(String(step?.values[1]));
    assert.equal(JSON.parse(countCheck).counts[0].name, "");
    const text = JSON.stringify(
        written.map((call) => call.values),
    ).toLowerCase();
    for (const detail of [
        "captain",
        "a tall otter in a red cape",
        art,
        sam,
    ]) {
        assert.equal(text.includes(detail.toLowerCase()), false, detail);
    }
    assert.ok(
        text.includes("fox: a small orange fox"),
        "the other runners keep their details",
    );
});

test("account deletion stops before destructive SQL when the profile is missing", async () => {
    const { database, queries } = createDatabaseStub({ profileExists: false });

    await assert.rejects(
        deleteAccount("user-id", database),
        /Account not found/,
    );

    assert.equal(
        queries.some((query) => query.startsWith("delete from public.fights")),
        false,
    );
    assert.equal(
        queries.some((query) => query.startsWith("delete from auth.users")),
        false,
    );
});

test("account deletion preserves the account and media references when Storage removal fails", async (t) => {
    const { database, queries } = createDatabaseStub({
        profileExists: true,
        mediaPaths: ["user-id/profile/avatar"],
    });
    const removal = t.mock.method(
        globalThis,
        "fetch",
        async () =>
            new Response(
                JSON.stringify({
                    message: "Storage unavailable",
                    statusCode: "503",
                }),
                {
                    status: 503,
                    headers: { "Content-Type": "application/json" },
                },
            ),
    );

    await assert.rejects(
        deleteAccount("user-id", database),
        /Could not remove uploaded photos/,
    );

    assert.equal(removal.mock.callCount(), 1);
    assert.equal(
        queries.some((query) => query.startsWith("delete from")),
        false,
    );
});

test("account deletion removes stored media before deleting its references and authentication", async (t) => {
    const { database, queries } = createDatabaseStub({
        profileExists: true,
        mediaPaths: ["user-id/profile/avatar", "user-id/fight_post/photo"],
    });
    let deletedRowsBeforeStorage = true;
    let removalBody = "";
    const removal = t.mock.method(
        globalThis,
        "fetch",
        async (...[, request]: Parameters<typeof fetch>) => {
            deletedRowsBeforeStorage = queries.some((query) =>
                query.startsWith("delete from"),
            );
            removalBody = String(request?.body);
            return new Response("[]", {
                status: 200,
                headers: { "Content-Type": "application/json" },
            });
        },
    );

    assert.equal(await deleteAccount("user-id", database), false);

    assert.equal(removal.mock.callCount(), 1);
    assert.equal(deletedRowsBeforeStorage, false);
    assert.deepEqual(JSON.parse(removalBody), {
        prefixes: ["user-id/profile/avatar", "user-id/fight_post/photo"],
    });
    assert.equal(queries.at(-1), "delete from auth.users where id = ?");
});
