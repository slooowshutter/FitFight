import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { GET as readCapabilities } from "@/app/api/v1/me/capabilities/route";
import { isFitFightAdmin } from "@/lib/admin/is-fitfight-admin";
import { ApiError } from "@/lib/http";
import { closeDatabaseClientForTests } from "@/lib/supabase/postgres";
import { capabilitiesResponseSchema } from "@/lib/types/admin/fitfight-admin";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { readAdminViewer } from "./auth-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SECRET_KEY = env.SUPABASE_TEST_SERVICE_KEY;
const database = postgres(env.DATABASE_URL, { max: 2 });
after(async () => {
    await closeDatabaseClientForTests();
    await database.end();
});

test("admin follows only the Apple and Google sign-in emails of live profiles", async (t) => {
    const auth = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const users: string[] = [];
    t.after(async () => {
        if (users.length) await database`delete from auth.users where id in ${database(users)}`;
    });
    // Every account starts as an email and password sign-up, confirmed at once like staging does, to get a token. With
    // a sign-in it then becomes an Apple or Google account like a real one (no password, no email identity), unless
    // `joined` keeps both, as when Supabase joins a later Apple sign-in to a typed sign-up with the same email.
    const account = async (
        email: string,
        handle: string,
        signIn?: { provider: "apple" | "google"; email: string; verified?: boolean; joined?: boolean },
    ) => {
        const password = randomUUID();
        const created = await auth.auth.admin.createUser({ email, password, email_confirm: true });
        assert.equal(created.error, null);
        assert.ok(created.data.user);
        const userId = created.data.user.id;
        users.push(userId);
        const client = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_ANON_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
        const login = await client.auth.signInWithPassword({ email, password });
        assert.equal(login.error, null);
        assert.ok(login.data.session);
        await database`update public.profiles set handle = ${handle} where user_id = ${userId}`;
        if (signIn) {
            if (!signIn.joined) {
                await database`update auth.users set encrypted_password = '' where id = ${userId}`;
                await database`delete from auth.identities where user_id = ${userId}`;
            }
            await database`
                insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
                values (${randomUUID()}, ${userId}, ${database.json({ sub: userId, email: signIn.email, email_verified: signIn.verified ?? true })}, ${signIn.provider}, ${`${signIn.provider}-${userId}`}, now(), now(), now())
            `;
        }
        return { userId, token: login.data.session.access_token };
    };
    const capabilities = async (token: string) => {
        const response = await readCapabilities(
            new Request("http://localhost/api/v1/me/capabilities", { headers: { Authorization: `Bearer ${token}` } }),
            { params: Promise.resolve({}) },
        );
        assert.equal(response.status, 200);
        return capabilitiesResponseSchema.parse(await response.json());
    };

    const other = () => `admin-${randomUUID()}@example.com`;
    const handle = () => `ad_${randomUUID().slice(0, 8)}`;
    const plainEmail = await account("marc@marclamy.com", "rad");
    const joined = await account("radhika.kanaskar@gmail.com", handle(), {
        provider: "apple",
        email: "radhika.kanaskar@gmail.com",
        joined: true,
    });
    const namedMarc = await account(other(), "marc", { provider: "apple", email: "marc.lookalike@gmail.com" });
    const unverified = await account(other(), handle(), { provider: "google", email: "marc@marclamy.com", verified: false });
    const rad = await account(other(), handle(), { provider: "apple", email: "radhika.kanaskar@gmail.com" });
    const marc = await account(other(), handle(), { provider: "apple", email: "Marc@MarcLamy.com" });
    const googleMarc = await account(other(), handle(), { provider: "google", email: "marc@marclamy.com" });
    const deleted = await account(other(), handle(), { provider: "apple", email: "marc@marclamy.com" });

    assert.deepEqual(await readAdminViewer(plainEmail.userId), { emails: [] }, "a plain confirmed email never counts");
    assert.deepEqual(await capabilities(plainEmail.token), { manage_fights: false, admin: false });
    assert.deepEqual(await readAdminViewer(joined.userId), { emails: [] }, "a typed sign-up joined to Rad's Apple sign-in");
    assert.deepEqual(await capabilities(joined.token), { manage_fights: false, admin: false });
    assert.equal(isFitFightAdmin(await readAdminViewer(namedMarc.userId)), false, "usernames never count");
    assert.deepEqual(await capabilities(namedMarc.token), { manage_fights: false, admin: false });
    assert.deepEqual(await readAdminViewer(unverified.userId), { emails: [] }, "an unverified Google email never counts");
    assert.deepEqual(await capabilities(unverified.token), { manage_fights: false, admin: false });
    assert.equal(isFitFightAdmin(await readAdminViewer(rad.userId)), true);
    assert.deepEqual(await capabilities(rad.token), { manage_fights: false, admin: true });
    assert.equal(isFitFightAdmin(await readAdminViewer(marc.userId)), true);
    assert.deepEqual(await capabilities(marc.token), { manage_fights: false, admin: true });
    assert.deepEqual(await capabilities(googleMarc.token), { manage_fights: false, admin: true });

    await database`update public.profiles set deleted_at = now() where user_id = ${deleted.userId}`;
    await assert.rejects(
        readAdminViewer(deleted.userId),
        (error: unknown) => error instanceof ApiError && error.status === 401,
    );
    const refused = await readCapabilities(
        new Request("http://localhost/api/v1/me/capabilities", { headers: { Authorization: `Bearer ${deleted.token}` } }),
        { params: Promise.resolve({}) },
    );
    assert.equal(refused.status, 401);
});
