import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, test, type TestContext } from "node:test";
import postgres from "postgres";
import { sealAes256Gcm } from "@/lib/crypto/aes-256-gcm";
import { ApiError, apiRoute, json } from "@/lib/http";
import { setServerErrorLogWriter } from "@/lib/observability/server-error-log";
import {
    endStravaConnection,
    finishStravaConnection,
    readStravaConnectionResponse,
    revokeStravaAccess,
    startStravaConnection,
    stravaAccessToken,
    stravaActivityWrite,
    stravaGet,
    stravaRecordPayload,
} from "@/lib/strava/strava";
import { readStravaActivities } from "@/lib/strava/strava-activities";
import { STRAVA_SCOPES } from "@/lib/strava/strava-settings";
import { processStravaEvent, stepStravaUser } from "@/lib/strava/strava-sync";
import { closeDatabaseClientForTests } from "@/lib/supabase/postgres";
import {
    stravaActivitySchema,
    stravaConnectionSchema,
} from "@/lib/types/strava/strava";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import {
    claimStravaState,
    countStravaConnections,
    insertStravaWebhookEvent,
    readStravaAppState,
    readStravaConnectionState,
    saveStravaActivities,
    saveStravaConnection,
    saveStravaRecords,
} from "./strava-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.STRAVA_CLIENT_SECRET = "integration-client-secret";
process.env.STRAVA_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.STRAVA_WEBHOOK_SECRET = randomBytes(32).toString("base64url");
const database = postgres(env.DATABASE_URL, { max: 5 });
const users: string[] = [];
const scopes = ["read", "read_all", "profile:read_all", "activity:read_all"];
// Strava's one app-wide row is shared: these tests set it, then put it back as they found it.
let savedAppState = "{}";

before(async () => {
    const [row] = await database<{ snapshot: string }[]>`
        select to_jsonb(state)::text as snapshot from private.strava_app_state as state where singleton
    `;
    savedAppState = row.snapshot;
    await database`
        update private.strava_app_state
        set blocked_until = null, observed_at = null, read_usage_15m = null, read_usage_day = null
        where singleton
    `;
});

after(async () => {
    try {
        await database`
            update private.strava_app_state as state
            set webhook_subscription_id = saved.webhook_subscription_id,
                webhook_callback_host = saved.webhook_callback_host, overall_limit_15m = saved.overall_limit_15m,
                overall_limit_day = saved.overall_limit_day, overall_usage_15m = saved.overall_usage_15m,
                overall_usage_day = saved.overall_usage_day, read_limit_15m = saved.read_limit_15m,
                read_limit_day = saved.read_limit_day, read_usage_15m = saved.read_usage_15m,
                read_usage_day = saved.read_usage_day, observed_at = saved.observed_at,
                blocked_until = saved.blocked_until
            from jsonb_populate_record(null::private.strava_app_state, ${savedAppState}::text::jsonb) as saved
            where state.singleton
        `;
    } finally {
        if (users.length > 0) {
            await database`delete from auth.users where id in ${database(users)}`;
        }
        await database.end();
        await closeDatabaseClientForTests();
    }
});

async function createUser() {
    const id = randomUUID();
    users.push(id);
    await database`insert into auth.users (id) values (${id})`;
    const [profile] = await database<
        { handle: string }[]
    >`select handle from public.profiles where user_id = ${id}`;
    return { id, handle: profile.handle };
}

const randomAthleteId = () =>
    1_000_000_000 + Math.floor(Math.random() * 1_000_000_000);

function testersGate(handle: string, capacity = 1_000_000) {
    return {
        settings: {
            connect: "testers" as const,
            friendDisplay: true,
            webhook: false,
            origin: "https://staging.fitfight.app",
        },
        testers: [handle],
        clientId: 4242,
        capacity,
    };
}

/** A connected person with sealed tokens that FitFight can open, and a finished history listing. */
async function connectedUser(expiresInMs = 6 * 3_600_000) {
    const user = await createUser();
    const athleteId = randomAthleteId();
    const tokens = sealAes256Gcm(
        JSON.stringify({
            access_token: `access-${user.id}`,
            refresh_token: `refresh-${user.id}`,
        }),
        process.env.STRAVA_TOKEN_ENCRYPTION_KEY ?? "",
    );
    const { sourceId } = await saveStravaConnection(
        user.id,
        {
            athleteId,
            tokens,
            accessTokenExpiresAt: new Date(Date.now() + expiresInMs),
            scopes,
        },
        database,
    );
    await database`
        update private.strava_connections
        set history_page = null, history_listed_at = now(), profile_refreshed_at = now()
        where user_id = ${user.id}
    `;
    return { ...user, athleteId, sourceId };
}

/** A synthetic Strava activity, never a copy of a live one. */
function activityPayload(
    id: number,
    athleteId: number,
    fields: Record<string, unknown> = {},
) {
    return {
        id,
        resource_state: 2,
        athlete: { id: athleteId, resource_state: 1 },
        name: "Test ride",
        sport_type: "Ride",
        type: "Ride",
        start_date: new Date(Date.now() - 2 * 86_400_000)
            .toISOString()
            .replace(/\.\d{3}Z$/, "Z"),
        start_date_local: "2026-10-19T09:00:00Z",
        timezone: "(GMT+01:00) Europe/Paris",
        distance: 25_000.5,
        moving_time: 3600,
        elapsed_time: 3900,
        total_elevation_gain: 210,
        manual: false,
        flagged: false,
        private: false,
        visibility: "everyone",
        start_latlng: [48.1, 2.2],
        map: { id: `a${id}`, summary_polyline: "synthetic" },
        ...fields,
    };
}

async function storeActivities(
    user: { id: string; sourceId: string },
    payloads: ReturnType<typeof activityPayload>[],
) {
    await saveStravaActivities(
        user.id,
        user.sourceId,
        payloads.map((payload) =>
            stravaActivityWrite(
                stravaActivitySchema.parse(payload),
                stravaRecordPayload(payload),
                false,
            ),
        ),
        database,
    );
}

const respond = (
    body: unknown,
    status = 200,
    headers: Record<string, string> = {},
) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...headers },
    });

/** Every Strava call goes to `route`; anything it does not answer is Strava's 404. Never reaches strava.com. */
function mockStrava(
    context: TestContext,
    route: (url: URL, body: URLSearchParams | null) => Response | undefined,
) {
    const calls: string[] = [];
    context.mock.method(
        globalThis,
        "fetch",
        async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = new URL(
                input instanceof Request ? input.url : String(input),
            );
            assert.equal(
                url.hostname,
                "www.strava.com",
                "only Strava is called, and only through this mock",
            );
            const body =
                init?.body instanceof URLSearchParams ? init.body : null;
            calls.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
            return (
                route(url, body) ??
                respond({ message: "Record Not Found", errors: [] }, 404)
            );
        },
    );
    return calls;
}

const isApiError = (code: string) => (error: unknown) =>
    error instanceof ApiError && error.code === code;

test("connecting is closed without a Strava app, then open only to testers while there is room", async () => {
    const user = await createUser();
    // The committed client id is 0 and this database's host has no Strava settings.
    await assert.rejects(
        startStravaConnection(user.id),
        isApiError("strava_unavailable"),
    );
    const clientSecret = process.env.STRAVA_CLIENT_SECRET;
    delete process.env.STRAVA_CLIENT_SECRET;
    try {
        await assert.rejects(
            startStravaConnection(user.id),
            isApiError("strava_unavailable"),
            "a server without the Strava secrets is closed, not broken",
        );
    } finally {
        process.env.STRAVA_CLIENT_SECRET = clientSecret;
    }
    const closed = stravaConnectionSchema.parse(
        await readStravaConnectionResponse(user.id),
    );
    assert.equal(closed.available, false);
    assert.equal(closed.tester, false);
    assert.equal(closed.connected, false);

    const gate = testersGate(user.handle);
    await assert.rejects(
        startStravaConnection(user.id, { ...gate, testers: ["someone_else"] }),
        isApiError("strava_unavailable"),
    );
    await assert.rejects(
        startStravaConnection(user.id, {
            ...gate,
            settings: { ...gate.settings, connect: "off" },
        }),
        isApiError("strava_unavailable"),
    );
    await assert.rejects(
        startStravaConnection(user.id, { ...gate, clientId: 0 }),
        isApiError("strava_unavailable"),
    );
    const connected = await countStravaConnections(database);
    await assert.rejects(
        startStravaConnection(user.id, { ...gate, capacity: connected }),
        isApiError("strava_full"),
    );
    assert.equal(
        stravaConnectionSchema.parse(
            await readStravaConnectionResponse(user.id, {
                ...gate,
                capacity: connected,
            }),
        ).spots_full,
        true,
    );

    const url = new URL(await startStravaConnection(user.id, gate));
    assert.equal(
        `${url.origin}${url.pathname}`,
        "https://www.strava.com/oauth/mobile/authorize",
    );
    assert.equal(url.searchParams.get("client_id"), "4242");
    assert.equal(
        url.searchParams.get("redirect_uri"),
        "https://staging.fitfight.app/api/strava/callback",
    );
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("approval_prompt"), "auto");
    assert.equal(url.searchParams.get("scope"), STRAVA_SCOPES);
    const state = url.searchParams.get("state") ?? "";
    assert.equal(state.length, 43);

    const other = await createUser();
    assert.equal(
        await claimStravaState(other.id, state, database),
        false,
        "a sign-in only works for its account",
    );
    assert.equal(await claimStravaState(user.id, state, database), true);
    assert.equal(
        await claimStravaState(user.id, state, database),
        false,
        "a state works once",
    );
});

test("finishing connects one account; the same athlete on another account moves there and every row stays", async (context) => {
    const first = await createUser();
    const second = await createUser();
    const athleteId = randomAthleteId();
    const calls = mockStrava(context, (url, body) => {
        if (
            url.pathname === "/oauth/token" &&
            body?.get("grant_type") === "authorization_code"
        ) {
            return respond({
                token_type: "Bearer",
                expires_at: Math.floor(Date.now() / 1000) + 21_600,
                expires_in: 21_600,
                refresh_token: `refresh-${body.get("code")}`,
                access_token: `access-${body.get("code")}`,
                athlete: {
                    id: athleteId,
                    firstname: "Alex",
                    lastname: "Martin",
                    city: "Synthetic City",
                    state: "Synthetic State",
                    country: "Synthetic Country",
                },
            });
        }
        return undefined;
    });

    const start = async (user: { id: string; handle: string }) =>
        new URL(
            await startStravaConnection(user.id, testersGate(user.handle)),
        ).searchParams.get("state") ?? "";
    await assert.rejects(
        finishStravaConnection(first.id, {
            code: "c0de",
            state: "x".repeat(43),
        }),
        isApiError("conflict"),
        "an unknown state connects nothing",
    );
    await finishStravaConnection(first.id, {
        code: "first",
        state: await start(first),
        scope: "read,read_all,profile:read_all,activity:read_all",
    });
    const connection = stravaConnectionSchema.parse(
        await readStravaConnectionResponse(first.id, testersGate(first.handle)),
    );
    assert.equal(connection.connected, true);
    assert.equal(connection.tester, true);
    assert.equal(connection.activities_allowed, true);
    assert.deepEqual(connection.athlete, {
        id: athleteId,
        name: "Alex M.",
        profile_url: `https://www.strava.com/athletes/${athleteId}`,
    });
    assert.deepEqual(connection.scopes, scopes);
    assert.deepEqual(connection.history, { state: "importing", pages_read: 0 });

    const state = await readStravaConnectionState(first.id, database);
    assert.equal(state?.connected, true);
    assert.equal(state?.activity_scope, true);
    const [source] = await database<
        {
            id: string;
            status: string;
            capabilities: string[];
            consent_version: number;
        }[]
    >`
        select id, status::text, capabilities, consent_version from public.data_sources
        where user_id = ${first.id} and provider = 'strava' and connection_route = 'oauth'
    `;
    assert.deepEqual(
        { ...source },
        {
            id: state?.source_id,
            status: "healthy",
            capabilities: scopes,
            consent_version: 1,
        },
    );
    const [athlete] = await database<{ payload: Record<string, unknown> }[]>`
        select payload from private.strava_records where source_id = ${source.id} and record_type = 'athlete'
    `;
    assert.deepEqual(
        Object.keys(athlete.payload).sort(),
        ["firstname", "id", "lastname"],
        "home location is never stored",
    );

    const ride = activityPayload(randomAthleteId(), athleteId);
    await storeActivities({ id: first.id, sourceId: source.id }, [ride]);

    await finishStravaConnection(second.id, {
        code: "second",
        state: await start(second),
        scope: "read,activity:read",
    });
    const [moved] = await database<
        {
            strava_athlete_id: string | null;
            tokens_ciphertext: string | null;
            disconnect_reason: string | null;
            revoke_pending: boolean;
        }[]
    >`
        select strava_athlete_id, tokens_ciphertext, disconnect_reason, revoke_pending
        from private.strava_connections where user_id = ${first.id}
    `;
    assert.deepEqual(
        { ...moved },
        {
            strava_athlete_id: null,
            tokens_ciphertext: null,
            disconnect_reason: "moved_to_another_account",
            revoke_pending: false,
        },
    );
    assert.equal(
        (await readStravaConnectionState(first.id, database))?.connected,
        false,
    );
    assert.equal(
        (await readStravaConnectionState(second.id, database))?.connected,
        true,
    );
    const [kept] = await database<{ count: number }[]>`
        select count(*)::int as count from private.strava_activities where user_id = ${first.id}
    `;
    assert.equal(kept.count, 1, "the old account keeps what it copied");
    assert.equal(
        calls.some((call) => call.includes("/oauth/deauthorize")),
        false,
        "moving never revokes: it would cut the new login too",
    );
    assert.deepEqual(
        stravaConnectionSchema.parse(
            await readStravaConnectionResponse(
                second.id,
                testersGate(second.handle),
            ),
        ).scopes,
        ["read", "activity:read"],
    );
});

test("records keep one current row per key, supersede changes and revive an earlier version", async () => {
    const user = await connectedUser();
    const save = (payload: Record<string, number>) =>
        saveStravaRecords(
            user.id,
            user.sourceId,
            [
                {
                    record_type: "athlete_stats",
                    record_key: "stats",
                    strava_activity_id: null,
                    payload,
                },
            ],
            database,
        );
    const rows = async () =>
        (
            await database<
                { payload: Record<string, number>; current: boolean }[]
            >`
                select payload, superseded_at is null as current from private.strava_records
                where source_id = ${user.sourceId} and record_type = 'athlete_stats' order by created_at
            `
        ).map((row) => ({ ...row }));
    await save({ rides: 1 });
    await save({ rides: 1 });
    assert.deepEqual(await rows(), [{ payload: { rides: 1 }, current: true }]);
    await save({ rides: 2 });
    assert.deepEqual(await rows(), [
        { payload: { rides: 1 }, current: false },
        { payload: { rides: 2 }, current: true },
    ]);
    await save({ rides: 1 });
    assert.deepEqual(await rows(), [
        { payload: { rides: 1 }, current: true },
        { payload: { rides: 2 }, current: false },
    ]);
});

test("Strava refusing a refresh disconnects the person and keeps every row", async (context) => {
    const user = await connectedUser(60_000);
    await storeActivities(user, [
        activityPayload(randomAthleteId(), user.athleteId),
    ]);
    mockStrava(context, (url, body) =>
        url.pathname === "/oauth/token" &&
        body?.get("refresh_token") === `refresh-${user.id}`
            ? respond(
                  {
                      message: "Bad Request",
                      errors: [
                          {
                              resource: "RefreshToken",
                              field: "refresh_token",
                              code: "invalid",
                          },
                      ],
                  },
                  400,
              )
            : undefined,
    );
    assert.equal(await stravaAccessToken(user.id), null);
    const connection = stravaConnectionSchema.parse(
        await readStravaConnectionResponse(user.id),
    );
    assert.equal(connection.connected, false);
    assert.equal(connection.disconnect_reason, "refresh_refused");
    const [row] = await database<
        {
            tokens_ciphertext: string | null;
            status: string;
            activities: number;
        }[]
    >`
        select connection.tokens_ciphertext, source.status::text,
            (select count(*)::int from private.strava_activities where user_id = ${user.id}) as activities
        from private.strava_connections as connection
        join public.data_sources as source on source.id = connection.source_id
        where connection.user_id = ${user.id}
    `;
    assert.deepEqual(
        { ...row },
        { tokens_ciphertext: null, status: "disconnected", activities: 1 },
    );
});

test("a wrong client secret throws instead of signing the person out", async (context) => {
    const user = await connectedUser(60_000);
    mockStrava(context, (url) =>
        url.pathname === "/oauth/token"
            ? respond(
                  {
                      message: "Bad Request",
                      errors: [
                          {
                              resource: "Application",
                              field: "client_secret",
                              code: "invalid",
                          },
                      ],
                  },
                  400,
              )
            : undefined,
    );
    await assert.rejects(stravaAccessToken(user.id), isApiError("internal"));
    assert.equal(
        (await readStravaConnectionState(user.id, database))?.connected,
        true,
    );
});

test("webhook events: drops, the 10-minute dedupe, a forged delete, a real delete and another athlete's activity", async (context) => {
    const user = await connectedUser();
    const subscriptionId = randomAthleteId();
    await database`
        update private.strava_app_state
        set webhook_subscription_id = ${subscriptionId}, webhook_callback_host = 'integration.test'
        where singleton
    `;
    const kept = randomAthleteId();
    const deleted = randomAthleteId();
    const created = randomAthleteId();
    const foreign = randomAthleteId();
    await storeActivities(user, [
        activityPayload(kept, user.athleteId),
        activityPayload(deleted, user.athleteId),
    ]);
    const event = (
        objectId: number,
        aspect: "create" | "update" | "delete",
        fields: Record<string, number> = {},
    ) => ({
        object_type: "activity" as const,
        object_id: objectId,
        aspect_type: aspect,
        updates: {},
        owner_id: user.athleteId,
        subscription_id: subscriptionId,
        event_time: 1_792_000_000,
        ...fields,
    });

    assert.equal(
        await insertStravaWebhookEvent(
            event(kept, "delete", { subscription_id: subscriptionId + 1 }),
            database,
        ),
        null,
    );
    assert.equal(
        await insertStravaWebhookEvent(
            event(kept, "delete", { owner_id: user.athleteId + 1 }),
            database,
        ),
        null,
    );
    const forged = await insertStravaWebhookEvent(
        event(kept, "delete"),
        database,
    );
    assert.ok(forged);
    assert.equal(
        await insertStravaWebhookEvent(event(kept, "delete"), database),
        null,
        "Strava's retry is absorbed",
    );
    assert.equal(
        await insertStravaWebhookEvent(
            event(kept, "delete", { event_time: 1_792_000_060 }),
            database,
        ),
        null,
        "the same object and aspect within 10 minutes is dropped while the first one waits",
    );
    const real = await insertStravaWebhookEvent(
        event(deleted, "delete"),
        database,
    );
    const create = await insertStravaWebhookEvent(
        event(created, "create"),
        database,
    );
    const someoneElse = await insertStravaWebhookEvent(
        event(foreign, "create"),
        database,
    );
    const renamed = await insertStravaWebhookEvent(
        { ...event(created, "update"), updates: { title: "Morning ride" } },
        database,
    );
    assert.ok(real && create && someoneElse && renamed);

    mockStrava(context, (url) => {
        if (url.pathname === `/api/v3/activities/${kept}`) {
            return respond(
                activityPayload(kept, user.athleteId, {
                    calories: 640,
                    device_name: "Garmin Edge 1030",
                }),
            );
        }
        if (url.pathname === `/api/v3/activities/${created}`) {
            return respond(activityPayload(created, user.athleteId));
        }
        if (url.pathname === `/api/v3/activities/${foreign}`) {
            return respond(activityPayload(foreign, user.athleteId + 7));
        }
        return undefined;
    });
    for (const stored of [forged, real, create, someoneElse, renamed]) {
        await processStravaEvent(stored.id);
    }
    const madePrivate = await insertStravaWebhookEvent(
        { ...event(created, "update", { event_time: 1_792_000_180 }), updates: { private: "true" } },
        database,
    );
    assert.ok(madePrivate, "a new change after the earlier update was processed is kept");
    assert.equal(
        await insertStravaWebhookEvent(
            { ...event(created, "update", { event_time: 1_792_000_240 }), updates: { title: "Evening ride" } },
            database,
        ),
        null,
        "a change while that one waits is dropped: its re-read sees both",
    );

    const activities = await database<
        { id: string; removed_reason: string | null; garmin: boolean }[]
    >`
        select strava_activity_id::text as id, removed_reason, garmin from private.strava_activities
        where user_id = ${user.id} order by strava_activity_id
    `;
    assert.deepEqual(
        Object.fromEntries(
            activities.map((row) => [
                row.id,
                { removed: row.removed_reason, garmin: row.garmin },
            ]),
        ),
        {
            [kept]: { removed: null, garmin: true },
            [deleted]: { removed: "deleted_on_strava", garmin: false },
            [created]: { removed: null, garmin: false },
        },
        "a forged delete keeps the ride, a 404 marks it removed and keeps the row, and another athlete's activity is never stored",
    );
    const outcomes = await database<{ outcome: string; processed: boolean }[]>`
        select outcome, processed_at is not null as processed from private.strava_webhook_events
        where id in ${database([forged.id, real.id, create.id, someoneElse.id])}
        order by array_position(${database.array([forged.id, real.id, create.id, someoneElse.id])}::uuid[], id)
    `;
    assert.deepEqual(
        outcomes.map((row) => ({ ...row })),
        ["still_on_strava", "removed", "saved", "not_found"].map((outcome) => ({
            outcome,
            processed: true,
        })),
    );
});

test("deauthorization on Strava disconnects only when Strava also refuses a refresh, and keeps the rows", async (context) => {
    const forged = await connectedUser();
    const revoked = await connectedUser();
    const subscriptionId = randomAthleteId();
    await database`
        update private.strava_app_state
        set webhook_subscription_id = ${subscriptionId}, webhook_callback_host = 'integration.test'
        where singleton
    `;
    await storeActivities(revoked, [
        activityPayload(randomAthleteId(), revoked.athleteId),
    ]);
    mockStrava(context, (url, body) => {
        if (url.pathname !== "/oauth/token") {
            return undefined;
        }
        return body?.get("refresh_token") === `refresh-${forged.id}`
            ? respond({
                  token_type: "Bearer",
                  access_token: "fresh-access",
                  refresh_token: "fresh-refresh",
                  expires_at: Math.floor(Date.now() / 1000) + 21_600,
              })
            : respond(
                  {
                      message: "Bad Request",
                      errors: [
                          {
                              resource: "RefreshToken",
                              field: "refresh_token",
                              code: "invalid",
                          },
                      ],
                  },
                  400,
              );
    });
    for (const user of [forged, revoked]) {
        const stored = await insertStravaWebhookEvent(
            {
                object_type: "athlete",
                object_id: user.athleteId,
                aspect_type: "update",
                updates: { authorized: "false" },
                owner_id: user.athleteId,
                subscription_id: subscriptionId,
                event_time: 1_792_000_000,
            },
            database,
        );
        assert.ok(stored);
        await processStravaEvent(stored.id);
    }
    assert.equal(
        (await readStravaConnectionState(forged.id, database))?.connected,
        true,
    );
    const ended = stravaConnectionSchema.parse(
        await readStravaConnectionResponse(revoked.id),
    );
    assert.equal(ended.connected, false);
    assert.equal(ended.disconnect_reason, "strava_deauthorized");
    const [count] = await database<{ activities: number }[]>`
        select count(*)::int as activities from private.strava_activities where user_id = ${revoked.id}
    `;
    assert.equal(count.activities, 1);
});

test("the daily relist marks an activity missing from the list as removed, after Strava's 404, and keeps it", async (context) => {
    const user = await connectedUser();
    const listed = randomAthleteId();
    const missing = randomAthleteId();
    const old = new Date(Date.now() - 20 * 86_400_000)
        .toISOString()
        .replace(/\.\d{3}Z$/, "Z");
    await storeActivities(user, [
        activityPayload(listed, user.athleteId, { start_date: old }),
        activityPayload(missing, user.athleteId, { start_date: old }),
    ]);
    await database`
        update private.strava_activities set last_seen_in_list_at = now() - interval '2 days'
        where user_id = ${user.id}
    `;
    await database`
        update private.strava_connections set history_listed_at = now() - interval '2 days'
        where user_id = ${user.id}
    `;
    const calls = mockStrava(context, (url) => {
        if (url.pathname === "/api/v3/athlete/activities") {
            return respond(
                url.searchParams.get("page") === "1"
                    ? [
                          activityPayload(listed, user.athleteId, {
                              start_date: old,
                          }),
                      ]
                    : [],
            );
        }
        return undefined;
    });
    await stepStravaUser(user.id, Date.now() + 60_000);
    assert.deepEqual(calls, [
        "GET /api/v3/athlete/activities?per_page=200&page=1",
        "GET /api/v3/athlete/activities?per_page=200&page=2",
        `GET /api/v3/activities/${missing}`,
    ]);
    const rows = await database<
        { id: string; removed_reason: string | null }[]
    >`
        select strava_activity_id::text as id, removed_reason from private.strava_activities
        where user_id = ${user.id}
    `;
    assert.deepEqual(
        Object.fromEntries(rows.map((row) => [row.id, row.removed_reason])),
        { [listed]: null, [missing]: "missing_from_list" },
    );
    const [connection] = await database<
        { relisted: boolean; last_error: string | null }[]
    >`
        select history_listed_at > now() - interval '1 minute' as relisted, last_error
        from private.strava_connections where user_id = ${user.id}
    `;
    assert.deepEqual({ ...connection }, { relisted: true, last_error: null });

    const own = await readStravaActivities(user.id, {});
    assert.deepEqual(
        own.activities.map((activity) => [
            activity.id,
            activity.counted,
            activity.strava_url,
        ]),
        [[listed, null, `https://www.strava.com/activities/${listed}`]],
        "the owner's last 30 days leave out removed activities",
    );
    await assert.rejects(
        readStravaActivities(user.id, { fight_id: randomUUID() }),
        isApiError("not_found"),
    );
});

test("a user disconnect keeps every row and the tokens until Strava confirms the revoke", async (context) => {
    const user = await connectedUser();
    const failing = await connectedUser();
    await storeActivities(user, [
        activityPayload(randomAthleteId(), user.athleteId),
    ]);
    const deauthorized: string[] = [];
    mockStrava(context, (url, body) => {
        if (url.pathname !== "/oauth/deauthorize") {
            return undefined;
        }
        deauthorized.push(body?.get("access_token") ?? "");
        return body?.get("access_token") === `access-${user.id}`
            ? respond({ access_token: body.get("access_token") })
            : respond({ message: "Error", errors: [] }, 500);
    });

    await endStravaConnection(user.id, "user_disconnect");
    await endStravaConnection(user.id, "user_disconnect");
    const pending = await database<
        {
            revoke_pending: boolean;
            holds: boolean;
            reason: string | null;
            status: string;
        }[]
    >`
        select connection.revoke_pending, connection.tokens_ciphertext is not null as holds,
            connection.disconnect_reason as reason, source.status::text
        from private.strava_connections as connection
        join public.data_sources as source on source.id = connection.source_id
        where connection.user_id = ${user.id}
    `;
    assert.deepEqual(
        { ...pending[0] },
        {
            revoke_pending: true,
            holds: true,
            reason: "user_disconnect",
            status: "disconnected",
        },
    );
    assert.equal(
        (await readStravaConnectionState(user.id, database))?.connected,
        false,
    );
    assert.equal(
        stravaConnectionSchema.parse(
            await readStravaConnectionResponse(user.id),
        ).connected,
        false,
    );

    assert.equal(await revokeStravaAccess(user.id), true);
    assert.deepEqual(deauthorized, [`access-${user.id}`]);
    const [done] = await database<
        { revoke_pending: boolean; holds: boolean; activities: number }[]
    >`
        select revoke_pending, tokens_ciphertext is not null as holds,
            (select count(*)::int from private.strava_activities where user_id = ${user.id}) as activities
        from private.strava_connections where user_id = ${user.id}
    `;
    assert.deepEqual(
        { ...done },
        { revoke_pending: false, holds: false, activities: 1 },
    );

    await endStravaConnection(failing.id, "user_disconnect");
    assert.equal(await revokeStravaAccess(failing.id), false);
    const [owed] = await database<
        { revoke_pending: boolean; last_error: string | null }[]
    >`
        select revoke_pending, last_error from private.strava_connections where user_id = ${failing.id}
    `;
    assert.deepEqual(
        { ...owed },
        { revoke_pending: true, last_error: "revoke_failed" },
    );
});

test("a 429 blocks every Strava read until the next window, deletions included", async (context) => {
    const user = await connectedUser();
    const calls = mockStrava(context, () =>
        respond({ message: "Rate Limit Exceeded", errors: [] }, 429, {
            "X-RateLimit-Limit": "200,2000",
            "X-RateLimit-Usage": "150,2000",
            "X-ReadRateLimit-Limit": "100,1000",
            "X-ReadRateLimit-Usage": "100,1000",
        }),
    );
    context.after(async () => {
        await database`
            update private.strava_app_state
            set blocked_until = null, observed_at = null, read_usage_15m = null, read_usage_day = null
            where singleton
        `;
    });
    const session = { userId: user.id, accessToken: `access-${user.id}` };
    await assert.rejects(
        stravaGet(session, "/athlete/activities?per_page=200&page=1", 3),
        isApiError("rate_limited"),
    );
    const state = await readStravaAppState(database);
    const midnight = new Date();
    midnight.setUTCHours(24, 0, 0, 0);
    assert.equal(
        state.blocked_until?.toISOString(),
        midnight.toISOString(),
        "a spent day waits for 00:00 UTC",
    );
    assert.equal(state.read_usage_day, 1000);
    await assert.rejects(
        stravaGet(session, "/activities/1", 1),
        isApiError("rate_limited"),
    );
    assert.equal(calls.length, 1, "nothing is called while blocked");
});

test("a database error on a Strava path logs no Strava data", async (context) => {
    const user = await connectedUser();
    const logged: unknown[] = [];
    setServerErrorLogWriter(async (row) => {
        logged.push(row);
    });
    context.after(() => setServerErrorLogWriter(null));
    const handler = apiRoute(async () => {
        await saveStravaRecords(
            user.id,
            user.sourceId,
            [
                {
                    record_type: "athlete_stats",
                    record_key: "k".repeat(201),
                    strava_activity_id: null,
                    payload: { note: "SYNTHETIC-RIDE-TO-THE-BAKERY" },
                },
            ],
            database,
        );
        return json({ ok: true });
    });
    const response = await handler(
        new Request("https://staging.fitfight.app/api/internal/whoop/sync"),
        {
            params: Promise.resolve({}),
        },
    );
    assert.equal(response.status, 500);
    assert.equal(logged.length, 1);
    const text = JSON.stringify(logged[0]);
    assert.equal(
        text.includes("SYNTHETIC-RIDE-TO-THE-BAKERY"),
        false,
        "no payload reaches the log",
    );
    assert.equal(
        text.includes("kkkkkkkkkk"),
        false,
        "no row value reaches the log",
    );
    assert.match(text, /strava_records_key/);
});
