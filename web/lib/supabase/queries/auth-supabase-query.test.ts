import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sql } from "postgres";
import { isFitFightAdmin } from "@/lib/admin/is-fitfight-admin";
import { ApiError } from "@/lib/http";
import { readAdminViewer, verifyDashboardAdmin } from "./auth-supabase-query";

const userId = "11111111-1111-4111-8111-111111111111";

/** Answers the admin query with `rows`, as Postgres would for this account. */
function database(rows: { email: string | null }[]) {
    const queries: string[] = [];
    const sql = ((first: TemplateStringsArray) => {
        queries.push(first.join("?").replace(/\s+/g, " ").trim());
        return Promise.resolve(rows);
    }) as unknown as Sql;
    return { sql, queries };
}

// These stubs answer for Postgres. fitfight-admin.integration.ts proves the same rules against a real Supabase: typed
// emails, passwords, usernames and unverified Google emails never count.
test("the admin check reads only the Apple and Google identities of a live profile", async () => {
    const { sql, queries } = database([{ email: "marc@marclamy.com" }]);
    assert.equal(isFitFightAdmin(await readAdminViewer(userId, sql)), true);
    assert.equal(queries.length, 1);
    assert.match(queries[0], /from public\.profiles as profile/);
    assert.match(queries[0], /join auth\.users as account on account\.id = profile\.id/);
    assert.match(queries[0], /left join auth\.identities as identity/);
    assert.match(queries[0], /identity\.provider in \('apple', 'google'\)/);
    assert.match(queries[0], /identity\.provider = 'apple' or identity\.identity_data->>'email_verified' = 'true'/);
    assert.match(queries[0], /coalesce\(account\.encrypted_password, ''\) = ''/);
    assert.match(queries[0], /other\.provider not in \('apple', 'google'\)/);
    assert.match(queries[0], /profile\.deleted_at is null/);
    assert.doesNotMatch(queries[0], /handle|metadata|account\.email|email_confirmed_at/);
});

test("an account with no counted Apple or Google email is not admin", async () => {
    // No identity counts (none, a password, an email sign-in, an unverified Google email): one row without an email.
    const { sql } = database([{ email: null }]);
    const viewer = await readAdminViewer(userId, sql);
    assert.deepEqual(viewer, { emails: [] });
    assert.equal(isFitFightAdmin(viewer), false);
});

test("sign-in emails that are not on the list are not admin", async () => {
    for (const email of ["marc.lookalike@gmail.com", "rad@example.com"]) {
        const { sql } = database([{ email }]);
        assert.equal(isFitFightAdmin(await readAdminViewer(userId, sql)), false);
    }
});

test("Rad's Apple email is admin next to another Apple or Google identity on the same account", async () => {
    const { sql } = database([{ email: "rad@example.com" }, { email: "radhika.kanaskar@gmail.com" }]);
    assert.equal(isFitFightAdmin(await readAdminViewer(userId, sql)), true);
});

test("a deleted profile is never admin, even with Marc's Apple email", async () => {
    // A deleted profile matches no row, whatever identities the account still has.
    const { sql } = database([]);
    await assert.rejects(
        readAdminViewer(userId, sql),
        (error: unknown) => error instanceof ApiError && error.status === 401,
    );
});

test("a dashboard login from the other project is admin only through its Apple or Google email", async (t) => {
    const previousURL = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalFetch = globalThis.fetch;
    t.after(() => {
        globalThis.fetch = originalFetch;
        if (previousURL === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        else process.env.NEXT_PUBLIC_SUPABASE_URL = previousURL;
    });
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://zstzbfocunthczzubggz.supabase.co";
    let user: Record<string, unknown> = {};
    globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        assert.equal(request.url, "https://pvqntpteehdvhqyctwum.supabase.co/auth/v1/user");
        assert.equal(request.headers.get("authorization"), "Bearer production-token");
        return Response.json(user);
    };
    const login = (project: string) =>
        verifyDashboardAdmin(
            new Request("https://fitfight.app/api/v1/admin/dashboard", {
                headers: { authorization: "Bearer production-token", "x-fitfight-auth-project": project },
            }),
        );
    const account = (email: string, identities: { provider: string; email?: string; verified?: boolean | string }[]) => ({
        id: "22222222-2222-4222-8222-222222222222",
        aud: "authenticated",
        email,
        email_confirmed_at: "2026-10-18T00:00:00Z",
        user_metadata: { email: "marc@marclamy.com" },
        app_metadata: {},
        created_at: "2026-10-18T00:00:00Z",
        identities: identities.map((identity) => ({
            id: identity.provider,
            user_id: "22222222-2222-4222-8222-222222222222",
            provider: identity.provider,
            identity_data: identity.email
                ? { email: identity.email, email_verified: identity.verified ?? true, sub: "subject" }
                : { sub: "subject" },
        })),
    });
    const forbidden = (error: unknown) => error instanceof ApiError && error.status === 403;

    user = account("radhika.kanaskar@gmail.com", [{ provider: "apple", email: "radhika.kanaskar@gmail.com" }]);
    await login("pvqntpteehdvhqyctwum");
    user = account("someone@example.com", [{ provider: "google", email: "Marc@MarcLamy.com" }]);
    await login("pvqntpteehdvhqyctwum");
    user = account("someone@example.com", [{ provider: "google", email: "marc@marclamy.com", verified: "true" }]);
    await login("pvqntpteehdvhqyctwum");

    user = account("marc@marclamy.com", [{ provider: "email", email: "marc@marclamy.com" }]);
    await assert.rejects(login("pvqntpteehdvhqyctwum"), forbidden);
    // A typed email sign-up that Supabase later joined to Rad's Apple sign-in because the emails match.
    user = account("radhika.kanaskar@gmail.com", [
        { provider: "email", email: "radhika.kanaskar@gmail.com" },
        { provider: "apple", email: "radhika.kanaskar@gmail.com" },
    ]);
    await assert.rejects(login("pvqntpteehdvhqyctwum"), forbidden);
    user = account("someone@example.com", [{ provider: "google", email: "marc@marclamy.com", verified: false }]);
    await assert.rejects(login("pvqntpteehdvhqyctwum"), forbidden);
    user = account("marc@marclamy.com", [{ provider: "apple", email: "relay@privaterelay.appleid.com" }]);
    await assert.rejects(login("pvqntpteehdvhqyctwum"), forbidden);
    user = account("marc@marclamy.com", [{ provider: "apple" }]);
    await assert.rejects(login("pvqntpteehdvhqyctwum"), forbidden);
    await assert.rejects(
        login("unknownproject"),
        (error: unknown) => error instanceof ApiError && error.status === 401,
    );

    // The production server never takes a staging login, even one carrying Rad's Apple email.
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://pvqntpteehdvhqyctwum.supabase.co";
    user = account("radhika.kanaskar@gmail.com", [{ provider: "apple", email: "radhika.kanaskar@gmail.com" }]);
    await assert.rejects(
        login("zstzbfocunthczzubggz"),
        (error: unknown) => error instanceof ApiError && error.status === 401,
    );
});
