import assert from "node:assert/strict";
import { test } from "node:test";
import { stravaSportTypesFor } from "@/lib/domain/fights/fight-metrics";
import type { StravaScoreActivityRow, StravaScoreFightRow } from "@/lib/types/fights/strava-score";
import { scoreStravaActivities } from "./strava-score";

// October Ride: Monday 20 Oct 00:00 to Monday 27 Oct 00:00, Paris time.
const ride: StravaScoreFightRow = {
    id: "f0000000-0000-4000-8000-0000000000a1",
    state: "live",
    starts_at: new Date("2026-10-19T22:00:00Z"),
    ends_at: new Date("2026-10-26T23:00:00Z"),
    time_zone: "Europe/Paris",
    metric: "distance",
    metric_aggregation: "total",
    sport_types: stravaSportTypesFor("rides"),
    effort_distance: null,
    manual_activities: "exclude",
};
const now = new Date("2026-10-23T09:12:00Z");

function activity(id: number, start: string, fields: Partial<StravaScoreActivityRow> = {}): StravaScoreActivityRow {
    return {
        strava_activity_id: id,
        sport_type: "Ride",
        start_date: new Date(start),
        distance_m: 40_000,
        moving_time_s: 5_400,
        elapsed_time_s: 6_000,
        elevation_gain_m: 300,
        calories: 900,
        hidden_stats: [],
        best_efforts: {},
        manual: false,
        flagged: false,
        visibility: "everyone",
        garmin: false,
        ...fields,
    };
}

test("a total adds the counted rides and says why each other activity does not count", () => {
    const score = scoreStravaActivities(
        ride,
        [
            activity(1, "2026-10-20T06:00:00Z", { distance_m: 42_000, garmin: true }),
            activity(2, "2026-10-21T06:00:00Z", { distance_m: 56_500, visibility: "followers_only" }),
            activity(3, "2026-10-21T16:00:00Z", { manual: true }),
            activity(4, "2026-10-22T06:00:00Z", { flagged: true }),
            activity(5, "2026-10-22T07:00:00Z", { visibility: "only_me" }),
            activity(6, "2026-10-22T09:00:00Z", { sport_type: "EBikeRide" }),
            activity(7, "2026-10-19T21:59:59Z"),
            activity(8, "2026-10-22T16:00:00Z", { distance_m: 41_700, sport_type: "GravelRide" }),
        ],
        now,
    );
    assert.equal(score.value, 140_200);
    assert.equal(score.garmin, true);
    assert.deepEqual(Object.fromEntries(score.reasons), {
        1: null,
        2: null,
        3: "manual",
        4: "flagged",
        5: "private",
        6: "sport",
        7: "outside_window",
        8: null,
    });
    assert.deepEqual(score.checkpoints, [
        { day: "2026-10-20", cutoff_at: "2026-10-20T22:00:00.000Z", value: 42_000 },
        { day: "2026-10-21", cutoff_at: "2026-10-21T22:00:00.000Z", value: 98_500 },
        { day: "2026-10-22", cutoff_at: "2026-10-22T22:00:00.000Z", value: 140_200 },
        { day: "2026-10-23", cutoff_at: "2026-10-23T09:12:00.000Z", value: 140_200 },
    ]);
});

test("the window includes its first instant and excludes its end", () => {
    const score = scoreStravaActivities(
        ride,
        [activity(1, "2026-10-19T22:00:00Z"), activity(2, "2026-10-26T23:00:00Z")],
        new Date("2026-10-28T00:00:00Z"),
    );
    assert.equal(score.reasons.get(1), null);
    assert.equal(score.reasons.get(2), "outside_window");
    assert.equal(score.value, 40_000);
    assert.equal(score.checkpoints.at(-1)?.cutoff_at, "2026-10-26T23:00:00.000Z");
});

test("a bike computer and Zwift recording the same ride count once, across sport types", () => {
    const score = scoreStravaActivities(
        ride,
        [
            activity(10, "2026-10-21T17:00:00Z", { sport_type: "VirtualRide", distance_m: 30_000 }),
            activity(11, "2026-10-21T17:02:00Z", { sport_type: "Ride", distance_m: 30_400 }),
            activity(12, "2026-10-21T19:00:00Z", { distance_m: 10_000 }),
        ],
        now,
    );
    assert.equal(score.reasons.get(11), null, "the longer recording stays");
    assert.equal(score.reasons.get(10), "duplicate");
    assert.equal(score.value, 40_400);
});

test("ties in an overlap keep the longer elapsed time, then the lower Strava id", () => {
    const score = scoreStravaActivities(
        ride,
        [
            activity(21, "2026-10-21T06:00:00Z", { elapsed_time_s: 6_000 }),
            activity(20, "2026-10-21T06:00:00Z", { elapsed_time_s: 6_000 }),
            activity(22, "2026-10-21T05:59:00Z", { elapsed_time_s: 7_000 }),
        ],
        now,
    );
    assert.equal(score.reasons.get(22), null);
    assert.equal(score.reasons.get(20), "duplicate");
    assert.equal(score.reasons.get(21), "duplicate");
    const even = scoreStravaActivities(
        ride,
        [activity(31, "2026-10-21T06:00:00Z"), activity(30, "2026-10-21T06:00:00Z")],
        now,
    );
    assert.equal(even.reasons.get(30), null);
    assert.equal(even.reasons.get(31), "duplicate");
});

test("most activities counts only activities of 10 minutes or more", () => {
    const score = scoreStravaActivities(
        { ...ride, metric: "activity_count", sport_types: null },
        [
            activity(1, "2026-10-20T06:00:00Z", { moving_time_s: 600, sport_type: "Run" }),
            activity(2, "2026-10-20T08:00:00Z", { moving_time_s: 599, sport_type: "Yoga" }),
            activity(3, "2026-10-20T10:00:00Z", { sport_type: "EMountainBikeRide" }),
        ],
        now,
    );
    assert.equal(score.value, 1);
    assert.equal(score.reasons.get(2), "too_short");
    assert.equal(score.reasons.get(3), "sport", "All sports never counts e-bikes");
});

test("longest keeps the best single activity and is null with none", () => {
    const longest = { ...ride, metric_aggregation: "longest" as const };
    const score = scoreStravaActivities(
        longest,
        [
            activity(1, "2026-10-21T06:00:00Z", { distance_m: 82_000 }),
            activity(2, "2026-10-22T06:00:00Z", { distance_m: 90_000 }),
        ],
        now,
    );
    assert.equal(score.value, 90_000);
    assert.deepEqual(
        score.checkpoints.map((point) => [point.day, point.value]),
        [
            ["2026-10-21", 82_000],
            ["2026-10-22", 90_000],
            ["2026-10-23", 90_000],
        ],
        "days before the first counted ride have no point",
    );
    const empty = scoreStravaActivities(longest, [activity(3, "2026-10-21T06:00:00Z", { manual: true })], now);
    assert.equal(empty.value, null);
    assert.deepEqual(empty.checkpoints, []);
});

test("fastest keeps the lowest time, skips runs without the distance and hidden pace, and is null with none", () => {
    const fastest: StravaScoreFightRow = {
        ...ride,
        metric: "best_effort",
        metric_aggregation: "fastest",
        sport_types: stravaSportTypesFor("runs"),
        effort_distance: "5k",
    };
    const run = (id: number, start: string, fields: Partial<StravaScoreActivityRow>) =>
        activity(id, start, { sport_type: "Run", ...fields });
    const score = scoreStravaActivities(
        fastest,
        [
            run(1, "2026-10-20T06:00:00Z", { best_efforts: { "1k": 260, "5k": 1499 } }),
            run(2, "2026-10-21T06:00:00Z", { best_efforts: { "5k": 1388 }, hidden_stats: ["pace"] }),
            run(3, "2026-10-22T06:00:00Z", { best_efforts: { "1k": 250 } }),
            run(4, "2026-10-22T18:00:00Z", { best_efforts: { "5k": 1450 } }),
        ],
        now,
    );
    assert.equal(score.value, 1450);
    assert.equal(score.reasons.get(2), "hidden_stat");
    assert.equal(score.reasons.get(3), "too_short");
    assert.deepEqual(
        score.checkpoints.map((point) => point.value),
        [1499, 1499, 1450, 1450],
    );
    assert.equal(scoreStravaActivities(fastest, [], now).value, null);
});

test("calories skip activities that hide them", () => {
    const score = scoreStravaActivities(
        { ...ride, metric: "calories", sport_types: null },
        [
            activity(1, "2026-10-20T06:00:00Z", { calories: 900 }),
            activity(2, "2026-10-21T06:00:00Z", { calories: 700, hidden_stats: ["calories"] }),
        ],
        now,
    );
    assert.equal(score.value, 900);
    assert.equal(score.reasons.get(2), "hidden_stat");
});

test("the input hash ignores activity order and changes when a counted ride leaves", () => {
    const first = activity(1, "2026-10-20T06:00:00Z");
    const second = activity(2, "2026-10-21T06:00:00Z");
    const a = scoreStravaActivities(ride, [first, second], now);
    const b = scoreStravaActivities(ride, [second, first], now);
    const c = scoreStravaActivities(ride, [first], now);
    assert.equal(a.inputHash, b.inputHash);
    assert.notEqual(a.inputHash, c.inputHash);
    assert.match(a.inputHash, /^[0-9a-f]{64}$/);
    const nextDay = scoreStravaActivities(ride, [first, second], new Date("2026-10-24T09:00:00Z"));
    assert.notEqual(a.inputHash, nextDay.inputHash, "a new day adds a chart point");
});
