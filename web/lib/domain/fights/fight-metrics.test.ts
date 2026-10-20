import assert from "node:assert/strict";
import test from "node:test";
import {
    STRAVA_SPORT_TYPES,
    fightMetricAllowed,
    fightMetricLabel,
    stravaSportCounts,
    stravaSportTypesFor,
} from "@/lib/domain/fights/fight-metrics";
import type { FightMetricChoice } from "@/lib/types/fights/fight-metric";

const strava = (choice: Partial<FightMetricChoice>): FightMetricChoice => ({
    source: "strava",
    metric: "distance",
    aggregation: "total",
    sportGroup: "rides",
    effortDistance: null,
    ...choice,
});

test("e-bike rides are their own sport, never Rides and never All sports", () => {
    const rides = stravaSportTypesFor("rides");
    assert.deepEqual(rides, ["Ride", "GravelRide", "MountainBikeRide", "VirtualRide", "Velomobile", "Handcycle"]);
    assert.equal(stravaSportCounts("EBikeRide", rides), false);
    assert.equal(stravaSportCounts("EMountainBikeRide", null), false);
    assert.equal(stravaSportCounts("EBikeRide", stravaSportTypesFor("ebike_rides")), true);
    assert.equal(stravaSportCounts("VirtualRide", rides), true);
});

test("All sports keeps no list, so a sport type Strava adds later counts on its own", () => {
    assert.equal(stravaSportTypesFor("all"), null);
    assert.equal(stravaSportCounts("Hyrox", null), true);
    assert.equal(stravaSportCounts("Hyrox", stravaSportTypesFor("gym_other")), false);
});

test("Gym and other is every known sport in no other group", () => {
    const gym = stravaSportTypesFor("gym_other") ?? [];
    assert.ok(gym.includes("WeightTraining"));
    assert.ok(gym.includes("Yoga"));
    assert.ok(!gym.includes("Ride"));
    assert.ok(!gym.includes("EBikeRide"));
    const grouped = (["rides", "ebike_rides", "runs", "walks_hikes", "swims", "water", "winter", "skating"] as const)
        .flatMap((group) => stravaSportTypesFor(group) ?? []);
    assert.equal(grouped.length + gym.length, STRAVA_SPORT_TYPES.length, "every known sport is in exactly one group");
});

test("the catalog allows the plan's combinations and refuses the rest", () => {
    assert.equal(fightMetricAllowed(strava({}), false), true);
    assert.equal(fightMetricAllowed(strava({ metric: "moving_time", sportGroup: "all" }), false), true);
    assert.equal(fightMetricAllowed(strava({ metric: "activity_count", sportGroup: "gym_other" }), false), true);
    assert.equal(fightMetricAllowed(strava({ aggregation: "longest", metric: "moving_time" }), false), true);
    assert.equal(fightMetricAllowed(strava({ aggregation: "longest" }), false), true);

    assert.equal(fightMetricAllowed(strava({ metric: "elevation_gain", sportGroup: "swims" }), false), false);
    assert.equal(fightMetricAllowed(strava({ sportGroup: "gym_other" }), false), false);
    assert.equal(fightMetricAllowed(strava({ aggregation: "longest", sportGroup: "gym_other" }), false), false);
    assert.equal(fightMetricAllowed(strava({ aggregation: "longest", metric: "activity_count" }), false), false);
    assert.equal(fightMetricAllowed(strava({ metric: "steps" }), false), false);
    assert.equal(fightMetricAllowed(strava({ sportGroup: "runs_walks" }), false), false);
    assert.equal(fightMetricAllowed(strava({ sportGroup: null }), false), false);
});

test("calories and fastest run wait for the hidden-stats check, and fastest is for runs only", () => {
    const calories = strava({ metric: "calories" });
    const fastest = strava({ metric: "best_effort", aggregation: "fastest", sportGroup: "runs", effortDistance: "5k" });
    assert.equal(fightMetricAllowed(calories, false), false);
    assert.equal(fightMetricAllowed(calories, true), true);
    assert.equal(fightMetricAllowed(fastest, false), false);
    assert.equal(fightMetricAllowed(fastest, true), true);
    assert.equal(fightMetricAllowed({ ...fastest, sportGroup: "rides" }, true), false);
    assert.equal(fightMetricAllowed({ ...fastest, effortDistance: null }, true), false);
    assert.equal(fightMetricAllowed({ ...calories, effortDistance: "5k" }, true), false);
});

test("Apple Health counts Steps, or distance for rides, runs and walks, or swims", () => {
    const health = (choice: Partial<FightMetricChoice>): FightMetricChoice => ({
        source: "apple_health",
        metric: "steps",
        aggregation: "total",
        sportGroup: null,
        effortDistance: null,
        ...choice,
    });
    assert.equal(fightMetricAllowed(health({}), false), true);
    assert.equal(fightMetricAllowed(health({ metric: "distance", sportGroup: "runs_walks" }), false), true);
    assert.equal(fightMetricAllowed(health({ metric: "distance", sportGroup: "swims" }), false), true);
    assert.equal(fightMetricAllowed(health({ metric: "distance", sportGroup: "runs" }), false), false);
    assert.equal(fightMetricAllowed(health({ metric: "distance" }), false), false);
    assert.equal(fightMetricAllowed(health({ sportGroup: "rides" }), false), false);
    assert.equal(fightMetricAllowed(health({ metric: "moving_time", sportGroup: "rides" }), false), false);
});

test("labels name the Fight the way New's review page does", () => {
    assert.equal(fightMetricLabel(strava({})), "Ride distance");
    assert.equal(fightMetricLabel(strava({ sportGroup: "all" })), "Distance");
    assert.equal(fightMetricLabel(strava({ metric: "moving_time", sportGroup: "runs" })), "Run time");
    assert.equal(fightMetricLabel(strava({ metric: "moving_time", sportGroup: "all" })), "Moving time");
    assert.equal(fightMetricLabel(strava({ metric: "elevation_gain" })), "Ride elevation");
    assert.equal(fightMetricLabel(strava({ metric: "activity_count", sportGroup: "all" })), "Activity count");
    assert.equal(fightMetricLabel(strava({ aggregation: "longest", sportGroup: "ebike_rides" })), "Longest e-bike ride");
    assert.equal(
        fightMetricLabel(strava({ aggregation: "longest", metric: "moving_time", sportGroup: "all" })),
        "Longest activity by time",
    );
    assert.equal(
        fightMetricLabel(strava({ metric: "best_effort", aggregation: "fastest", sportGroup: "runs", effortDistance: "half_marathon" })),
        "Fastest half marathon",
    );
    assert.equal(
        fightMetricLabel({ source: "apple_health", metric: "distance", aggregation: "total", sportGroup: "runs_walks", effortDistance: null }),
        "Run and walk distance",
    );
    assert.equal(
        fightMetricLabel({ source: "apple_health", metric: "steps", aggregation: "total", sportGroup: null, effortDistance: null }),
        "Steps",
    );
});
