import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { GET as callback } from "@/app/api/strava/callback/route";
import {
    GET as webhookGet,
    POST as webhookPost,
} from "@/app/api/strava/webhook/[secret]/route";
import { classifyStravaFightActivities } from "@/lib/strava/strava-activities";
import {
    scrubStravaPayload,
    stravaActivityWrite,
    stravaBlockedUntil,
    stravaGrantedScopes,
    stravaRateLimits,
    stravaReadAllowed,
    stravaRecordPayload,
    stravaSecretMatches,
    stravaTimeZone,
    stravaTokenFault,
} from "@/lib/strava/strava";
import { stepStravaUsers } from "@/lib/strava/strava-sync";
import type { StravaScoreFightRow } from "@/lib/types/fights/strava-score";
import {
    stravaActivitySchema,
    type StravaActivityReadRow,
} from "@/lib/types/strava/strava";

const WEBHOOK_SECRET = "a".repeat(20) + "B_-".repeat(7) + "z".repeat(2);
process.env.STRAVA_CLIENT_SECRET = "test-client-secret";
process.env.STRAVA_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.STRAVA_WEBHOOK_SECRET = WEBHOOK_SECRET;

const params = (secret: string) => ({ params: Promise.resolve({ secret }) });

test("the webhook answers 404 on any other path, echoes the handshake, and refuses a wrong verify token", async () => {
    assert.equal(WEBHOOK_SECRET.length, 43);
    const challenge = (token: string) =>
        new Request(
            `https://staging.fitfight.app/api/strava/webhook/x?hub.mode=subscribe&hub.challenge=15f7d1a91c1f40f8a748fd134752feb3&hub.verify_token=${token}`,
        );

    assert.equal(
        (await webhookGet(challenge(WEBHOOK_SECRET), params("not-the-secret")))
            .status,
        404,
    );
    assert.equal(
        (
            await webhookGet(
                challenge(WEBHOOK_SECRET),
                params(`${WEBHOOK_SECRET}x`),
            )
        ).status,
        404,
    );
    assert.equal(
        (
            await webhookPost(
                new Request(
                    "https://staging.fitfight.app/api/strava/webhook/x",
                    { method: "POST", body: "{}" },
                ),
                params("not-the-secret"),
            )
        ).status,
        404,
    );

    const echoed = await webhookGet(
        challenge(WEBHOOK_SECRET),
        params(WEBHOOK_SECRET),
    );
    assert.equal(echoed.status, 200);
    assert.deepEqual(await echoed.json(), {
        "hub.challenge": "15f7d1a91c1f40f8a748fd134752feb3",
    });

    assert.equal(
        (await webhookGet(challenge("wrong"), params(WEBHOOK_SECRET))).status,
        403,
    );
    assert.equal(
        (
            await webhookGet(
                new Request(
                    "https://staging.fitfight.app/api/strava/webhook/x",
                ),
                params(WEBHOOK_SECRET),
            )
        ).status,
        403,
    );

    // The right path with a body that is not an event is refused before anything is stored.
    const malformed = await webhookPost(
        new Request("https://staging.fitfight.app/api/strava/webhook/x", {
            method: "POST",
            body: JSON.stringify({ object_type: "route", object_id: 1 }),
        }),
        params(WEBHOOK_SECRET),
    );
    assert.equal(malformed.status, 400);

    assert.equal(stravaSecretMatches(WEBHOOK_SECRET, WEBHOOK_SECRET), true);
    assert.equal(stravaSecretMatches("", WEBHOOK_SECRET), false);
});

test("a server without the Strava secrets answers 404 on every webhook path", async () => {
    const saved = process.env.STRAVA_CLIENT_SECRET;
    delete process.env.STRAVA_CLIENT_SECRET;
    try {
        const response = await webhookGet(
            new Request("https://staging.fitfight.app/api/strava/webhook/x"),
            params(WEBHOOK_SECRET),
        );
        assert.equal(response.status, 404);
    } finally {
        process.env.STRAVA_CLIENT_SECRET = saved;
    }
});

test("the callback forwards the code, state and scope to the app, and a refusal as denied", async () => {
    const forwarded = await callback(
        new Request(
            "https://staging.fitfight.app/api/strava/callback?state=s&code=c0de&scope=read,activity:read_all",
        ),
    );
    assert.equal(
        forwarded.headers.get("location"),
        "fitfight://strava?code=c0de&state=s&scope=read%2Cactivity%3Aread_all",
    );
    const denied = await callback(
        new Request(
            "https://staging.fitfight.app/api/strava/callback?state=s&error=access_denied",
        ),
    );
    assert.equal(
        denied.headers.get("location"),
        "fitfight://strava?status=denied",
    );
});

test("granted scopes merge the callback and token lists and drop anything that is not a scope", () => {
    assert.deepEqual(
        stravaGrantedScopes(
            "read,activity:read_all,profile:read_all",
            "read activity:read_all",
        ),
        ["read", "activity:read_all", "profile:read_all"],
    );
    assert.deepEqual(stravaGrantedScopes(undefined, undefined), []);
    assert.deepEqual(stravaGrantedScopes(" READ , <script> ,,read_all"), [
        "read",
        "read_all",
    ]);
});

test("a refused refresh is told apart from a configuration mistake and a full app", () => {
    const refusedRefresh = {
        message: "Bad Request",
        errors: [
            {
                resource: "RefreshToken",
                field: "refresh_token",
                code: "invalid",
            },
        ],
    };
    assert.equal(
        stravaTokenFault(400, refusedRefresh, "refresh_token"),
        "refused",
    );
    assert.equal(
        stravaTokenFault(400, refusedRefresh, "authorization_code"),
        null,
    );
    assert.equal(
        stravaTokenFault(
            400,
            {
                message: "Bad Request",
                errors: [
                    {
                        resource: "AuthorizationCode",
                        field: "code",
                        code: "invalid",
                    },
                ],
            },
            "authorization_code",
        ),
        "refused",
    );
    // A wrong client secret must throw, never sign everyone out.
    const badSecret = {
        message: "Bad Request",
        errors: [
            {
                resource: "Application",
                field: "client_secret",
                code: "invalid",
            },
        ],
    };
    assert.equal(stravaTokenFault(400, badSecret, "refresh_token"), null);
    assert.equal(stravaTokenFault(500, refusedRefresh, "refresh_token"), null);
    assert.equal(stravaTokenFault(400, "<html>", "refresh_token"), null);
    assert.equal(
        stravaTokenFault(
            403,
            { message: "Limit of connected athletes exceeded", errors: [] },
            "authorization_code",
        ),
        "full",
    );
});

test("time zones are read from Strava's GMT label and must be real", () => {
    assert.equal(
        stravaTimeZone("(GMT-08:00) America/Los_Angeles"),
        "America/Los_Angeles",
    );
    assert.equal(stravaTimeZone("(GMT+05:30) Asia/Kolkata"), "Asia/Kolkata");
    assert.equal(stravaTimeZone("Europe/Paris"), "Europe/Paris");
    assert.equal(stravaTimeZone("(GMT+01:00) Mars/Olympus_Mons"), null);
    assert.equal(stravaTimeZone(""), null);
    assert.equal(stravaTimeZone(null), null);
});

test("request limits: headers, tier shares, window resets, and the next window after a 429", () => {
    const limits = stravaRateLimits(
        new Headers({
            "X-RateLimit-Limit": "200,2000",
            "X-RateLimit-Usage": "12,345",
            "X-ReadRateLimit-Limit": "100, 1000",
            "X-ReadRateLimit-Usage": "10,300",
        }),
    );
    assert.deepEqual(limits, {
        overall: {
            limit: { fifteenMinutes: 200, day: 2000 },
            usage: { fifteenMinutes: 12, day: 345 },
        },
        read: {
            limit: { fifteenMinutes: 100, day: 1000 },
            usage: { fifteenMinutes: 10, day: 300 },
        },
    });
    const overallOnly = stravaRateLimits(
        new Headers({
            "X-RateLimit-Limit": "200,2000",
            "X-RateLimit-Usage": "1,2",
        }),
    );
    assert.deepEqual(overallOnly.read, overallOnly.overall);
    assert.deepEqual(stravaRateLimits(new Headers()), {
        overall: null,
        read: null,
    });

    const now = new Date("2026-10-24T09:20:00Z");
    const state = {
        read_limit_15m: 100,
        read_limit_day: 1000,
        read_usage_15m: 70,
        read_usage_day: 300,
        observed_at: new Date("2026-10-24T09:16:00Z"),
        blocked_until: null,
    };
    // 70 of 100 in this quarter hour: tiers 1 to 3 run, tier 4 (60%) waits.
    assert.deepEqual(
        ([1, 2, 3, 4] as const).map((tier) =>
            stravaReadAllowed(tier, state, now),
        ),
        [true, true, true, false],
    );
    // 820 of 1,000 today: tier 3 stops at 85%, tier 2 at 95%.
    assert.deepEqual(
        ([1, 2, 3, 4] as const).map((tier) =>
            stravaReadAllowed(
                tier,
                { ...state, read_usage_15m: 0, read_usage_day: 900 },
                now,
            ),
        ),
        [true, true, false, false],
    );
    // Usage from the previous quarter hour, or from yesterday, no longer counts.
    assert.equal(
        stravaReadAllowed(
            4,
            { ...state, observed_at: new Date("2026-10-24T09:14:59Z") },
            now,
        ),
        true,
    );
    assert.equal(
        stravaReadAllowed(
            4,
            {
                ...state,
                read_usage_15m: 0,
                read_usage_day: 999,
                observed_at: new Date("2026-10-23T23:59:00Z"),
            },
            now,
        ),
        true,
    );
    // No headers yet: 100 per 15 minutes and 1,000 a day are assumed.
    assert.equal(
        stravaReadAllowed(
            4,
            {
                ...state,
                read_limit_15m: null,
                read_limit_day: null,
                read_usage_15m: 61,
            },
            now,
        ),
        false,
    );
    // A block stops every tier, deletions included.
    const blocked = {
        ...state,
        blocked_until: new Date("2026-10-24T09:30:00Z"),
    };
    assert.equal(stravaReadAllowed(1, blocked, now), false);
    assert.equal(
        stravaReadAllowed(1, blocked, new Date("2026-10-24T09:30:00Z")),
        true,
    );

    assert.equal(
        stravaBlockedUntil(now, limits).toISOString(),
        "2026-10-24T09:30:00.000Z",
    );
    assert.equal(
        stravaBlockedUntil(
            new Date("2026-10-24T09:45:00Z"),
            limits,
        ).toISOString(),
        "2026-10-24T10:00:00.000Z",
    );
    const spent = stravaRateLimits(
        new Headers({
            "X-ReadRateLimit-Limit": "100,1000",
            "X-ReadRateLimit-Usage": "100,1000",
        }),
    );
    assert.equal(
        stravaBlockedUntil(now, spent).toISOString(),
        "2026-10-25T00:00:00.000Z",
    );
});

test("the scrub removes GPS, home location and kudosers at any depth, and sorts keys", () => {
    const detail = {
        id: 9000000001,
        name: "Morning Ride",
        start_latlng: [48.85, 2.35],
        end_latlng: [48.86, 2.36],
        start_latitude: 48.85,
        start_longitude: 2.35,
        location_city: "Paris",
        location_state: "Ile-de-France",
        location_country: "France",
        map: { id: "a9000000001", polyline: "abc", summary_polyline: "def" },
        highlighted_kudosers: [
            {
                display_name: "Someone Else",
                avatar_url: "https://example.com/a.png",
            },
        ],
        kudos_count: 4,
        segment_efforts: [
            {
                id: 1,
                segment: {
                    id: 2,
                    name: "Climb",
                    start_latlng: [1, 2],
                    end_latlng: [3, 4],
                    city: "Paris",
                    state: "IDF",
                    country: "France",
                },
            },
        ],
        laps: [{ id: 3, distance: 1000 }],
        splits_metric: [{ split: 1, distance: 1000 }],
    };
    const scrubbed = scrubStravaPayload(detail);
    const text = JSON.stringify(scrubbed);
    for (const forbidden of [
        "latlng",
        "48.85",
        "Paris",
        "polyline",
        "Someone Else",
        "Ile-de-France",
        "IDF",
    ]) {
        assert.equal(
            text.includes(forbidden),
            false,
            `${forbidden} must not be stored`,
        );
    }
    assert.deepEqual(Object.keys(scrubbed as object), [
        "id",
        "kudos_count",
        "laps",
        "name",
        "segment_efforts",
        "splits_metric",
    ]);

    const starredSegments = [
        {
            id: 5,
            name: "Hill",
            start_latlng: [1, 2],
            end_latlng: [3, 4],
            city: "Lyon",
            state: "ARA",
            country: "France",
        },
    ];
    assert.deepEqual(scrubStravaPayload(starredSegments), [
        { id: 5, name: "Hill" },
    ]);

    const routes = [
        {
            id: 6,
            name: "Loop",
            map: { summary_polyline: "xyz" },
            segments: [{ id: 7, start_latlng: [1, 2] }],
            waypoints: [{ latlng: [1, 2], title: "Cafe" }],
        },
    ];
    assert.deepEqual(scrubStravaPayload(routes), [
        { id: 6, name: "Loop", segments: [{ id: 7 }] },
    ]);

    const clubs = [
        {
            id: 8,
            name: "Club",
            city: "Nantes",
            state: "PDL",
            country: "France",
            member_count: 30,
        },
    ];
    assert.deepEqual(scrubStravaPayload(clubs), [
        { id: 8, member_count: 30, name: "Club" },
    ]);

    // The same payload in another key order hashes the same.
    assert.equal(
        JSON.stringify(scrubStravaPayload({ b: 1, a: { d: 2, c: 3 } })),
        JSON.stringify(scrubStravaPayload({ a: { c: 3, d: 2 }, b: 1 })),
    );
    assert.throws(() => stravaRecordPayload("not an object"));
});

test("an activity detail becomes one row: local time, zone, best efforts, hidden stats and the Garmin flag", () => {
    const raw = {
        id: 9000000002,
        athlete: { id: 12345678 },
        name: "Tempo",
        sport_type: "Run",
        start_date: "2026-10-24T16:12:00Z",
        start_date_local: "2026-10-24T09:12:00Z",
        timezone: "(GMT-08:00) America/Los_Angeles",
        distance: 10234.5,
        moving_time: 2700,
        elapsed_time: 2820,
        total_elevation_gain: 55.2,
        calories: 712.4,
        manual: false,
        flagged: false,
        private: false,
        visibility: "followers_only",
        device_name: "Garmin Forerunner 965",
        stats_visibility: [
            { type: "calories", visibility: "only_me" },
            { type: "pace", visibility: "everyone" },
        ],
        best_efforts: [
            { name: "400m", elapsed_time: 80 },
            { name: "1k", elapsed_time: 235 },
            { name: "1 mile", elapsed_time: 381 },
            { name: "5k", elapsed_time: 1290 },
            { name: "5k", elapsed_time: 1288 },
            { name: "10k", elapsed_time: 2650 },
        ],
    };
    const activity = stravaActivitySchema.parse(raw);
    const row = stravaActivityWrite(activity, stravaRecordPayload(raw), true);
    assert.equal(row.start_date_local, "2026-10-24T09:12:00");
    assert.equal(row.time_zone, "America/Los_Angeles");
    assert.equal(row.visibility, "followers_only");
    assert.deepEqual(row.detail, {
        calories: 712.4,
        hidden_stats: ["calories"],
        best_efforts: { "1k": 235, "1mile": 381, "5k": 1288, "10k": 2650 },
        device_name: "Garmin Forerunner 965",
        garmin: true,
    });

    // A summary carries no detail, and a missing visibility comes from `private`.
    const { visibility: _visibility, ...summaryRaw } = {
        ...raw,
        private: true,
        device_name: undefined,
    };
    void _visibility;
    const summary = stravaActivityWrite(
        stravaActivitySchema.parse(summaryRaw),
        stravaRecordPayload(summaryRaw),
        false,
    );
    assert.equal(summary.visibility, "only_me");
    assert.equal(summary.detail, null);
});

test("Fight activities: what counts, why not, overlaps across sports, and the total", () => {
    const fight: StravaScoreFightRow = {
        id: "f0000000-0000-4000-8000-0000000000a1",
        state: "live",
        time_zone: "Europe/Paris",
        metric: "distance",
        metric_aggregation: "total",
        sport_types: [
            "Ride",
            "GravelRide",
            "MountainBikeRide",
            "VirtualRide",
            "Velomobile",
            "Handcycle",
        ],
        effort_distance: null,
        manual_activities: "exclude",
        starts_at: new Date("2026-10-19T07:00:00Z"),
        ends_at: new Date("2026-10-26T07:00:00Z"),
    };
    const now = fight.ends_at;
    let nextId = 100;
    const activity = (
        fields: Partial<StravaActivityReadRow>,
    ): StravaActivityReadRow => ({
        strava_activity_id: (nextId += 1),
        name: null,
        sport_type: "Ride",
        start_date: new Date("2026-10-20T08:00:00Z"),
        start_date_local: "2026-10-20T10:00:00",
        distance_m: 10_000,
        moving_time_s: 1800,
        elapsed_time_s: 2000,
        elevation_gain_m: 100,
        calories: 400,
        hidden_stats: [],
        best_efforts: {},
        manual: false,
        flagged: false,
        visibility: "everyone",
        device_name: null,
        garmin: false,
        ...fields,
    });
    const rows = [
        activity({ distance_m: 40_100.5 }),
        // Zwift on the trainer while the bike computer also records: the longer one counts once.
        activity({
            sport_type: "VirtualRide",
            start_date: new Date("2026-10-21T18:00:00Z"),
            distance_m: 30_000,
        }),
        activity({
            start_date: new Date("2026-10-21T18:10:00Z"),
            distance_m: 29_000,
        }),
        activity({ sport_type: "EBikeRide" }),
        activity({ sport_type: "Run" }),
        activity({
            manual: true,
            start_date: new Date("2026-10-23T08:00:00Z"),
        }),
        activity({ flagged: true }),
        activity({ visibility: "only_me" }),
        activity({
            visibility: "followers_only",
            start_date: new Date("2026-10-22T08:00:00Z"),
            distance_m: 20_000.25,
        }),
        activity({ start_date: new Date("2026-10-26T07:00:00Z") }),
        activity({ start_date: new Date("2026-10-19T06:59:59Z") }),
    ];
    const ride = classifyStravaFightActivities(fight, rows, now);
    assert.deepEqual(ride.reasons, [
        null,
        null,
        "duplicate",
        "sport",
        "sport",
        "manual",
        "flagged",
        "private",
        null,
        "outside_window",
        "outside_window",
    ]);
    assert.equal(ride.total, 40_100.5 + 30_000 + 20_000.25);

    // Typed-in rides count only when the Fight includes them.
    assert.equal(
        classifyStravaFightActivities(
            { ...fight, manual_activities: "include" },
            rows,
            now,
        ).reasons[5],
        null,
    );

    // All sports leaves out only e-bikes.
    const all = classifyStravaFightActivities(
        { ...fight, sport_types: null },
        rows,
        now,
    );
    assert.equal(all.reasons[3], "sport");
    assert.equal(all.reasons[4], "duplicate");

    // Most activities counts only 10 minutes or more.
    const count = classifyStravaFightActivities(
        { ...fight, metric: "activity_count" },
        [
            activity({
                moving_time_s: 600,
                start_date: new Date("2026-10-20T08:00:00Z"),
            }),
            activity({
                moving_time_s: 599,
                start_date: new Date("2026-10-20T12:00:00Z"),
            }),
        ],
        now,
    );
    assert.deepEqual(count.reasons, [null, "too_short"]);
    assert.equal(count.total, 1);

    // Longest keeps the maximum; nothing counted means no value.
    assert.equal(
        classifyStravaFightActivities(
            { ...fight, metric_aggregation: "longest" },
            rows,
            now,
        ).total,
        40_100.5,
    );
    assert.equal(
        classifyStravaFightActivities(
            fight,
            [activity({ manual: true })],
            now,
        ).total,
        null,
    );

    // Fastest: the lowest time wins, a hidden pace never counts, and no effort at that distance means null.
    const fastest = {
        ...fight,
        metric: "best_effort" as const,
        metric_aggregation: "fastest" as const,
        effort_distance: "5k" as const,
        sport_types: ["Run", "TrailRun", "VirtualRun"],
    };
    const runs = [
        activity({
            sport_type: "Run",
            best_efforts: { "5k": 1499 },
            start_date: new Date("2026-10-20T08:00:00Z"),
        }),
        activity({
            sport_type: "Run",
            best_efforts: { "5k": 1388 },
            start_date: new Date("2026-10-21T08:00:00Z"),
        }),
        activity({
            sport_type: "Run",
            best_efforts: { "5k": 1200 },
            hidden_stats: ["pace"],
            start_date: new Date("2026-10-22T08:00:00Z"),
        }),
    ];
    const fastestResult = classifyStravaFightActivities(fastest, runs, now);
    assert.deepEqual(fastestResult.reasons, [null, null, "hidden_stat"]);
    assert.equal(fastestResult.total, 1388);
    assert.equal(
        classifyStravaFightActivities(
            fastest,
            [activity({ sport_type: "Run" })],
            now,
        ).total,
        null,
    );

    // Calories hidden by the athlete never count.
    const calories = classifyStravaFightActivities(
        { ...fight, metric: "calories" },
        [activity({ hidden_stats: ["calories"] })],
        now,
    );
    assert.deepEqual(calories.reasons, ["hidden_stat"]);
});

test("the hourly tick does no Strava work while the Strava app does not exist", async () => {
    assert.deepEqual(await stepStravaUsers(Date.now() + 1000), {
        webhook: "off",
        events: 0,
        fights: 0,
        users: 0,
        stepped: 0,
        failed: 0,
        paused: false,
    });
});
