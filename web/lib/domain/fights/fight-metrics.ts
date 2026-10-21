import {
    appleHealthSportGroupSchema,
    stravaSportGroupSchema,
    type AppleHealthSportGroup,
    type FightEffortDistance,
    type FightMetric,
    type FightMetricChoice,
    type FightMetricKey,
    type FightMetricRow,
    type FightMetricUnit,
    type FightSportGroup,
    type StravaSportGroup,
} from "@/lib/types/fights/fight-metric";

/** Every Strava SportType in the API reference (developers.strava.com/docs/reference, read 21 Oct 2026). */
export const STRAVA_SPORT_TYPES = [
    "AlpineSki", "BackcountrySki", "Badminton", "Basketball", "Canoeing", "Cricket", "Crossfit", "Dance",
    "EBikeRide", "Elliptical", "EMountainBikeRide", "Golf", "GravelRide", "Handcycle",
    "HighIntensityIntervalTraining", "Hike", "IceSkate", "InlineSkate", "Kayaking", "Kitesurf",
    "MountainBikeRide", "NordicSki", "Padel", "PhysicalTherapy", "Pickleball", "Pilates", "Racquetball", "Ride",
    "RockClimbing", "RollerSki", "Rowing", "Run", "Sail", "Skateboard", "Snowboard", "Snowshoe", "Soccer",
    "Squash", "StairStepper", "StandUpPaddling", "Surfing", "Swim", "TableTennis", "Tennis", "TrailRun",
    "Velomobile", "VirtualRide", "VirtualRow", "VirtualRun", "Volleyball", "Walk", "WeightTraining",
    "Wheelchair", "Windsurf", "Workout", "Yoga",
] as const;

/** E-bike rides are their own sport: never in Rides and never in All sports. */
const STRAVA_EBIKE_TYPES = ["EBikeRide", "EMountainBikeRide"];

/** Strava sport groups with a fixed list. Gym and other is every remaining type; All sports keeps no list. */
const STRAVA_GROUP_TYPES: Record<Exclude<StravaSportGroup, "gym_other" | "all">, readonly string[]> = {
    rides: ["Ride", "GravelRide", "MountainBikeRide", "VirtualRide", "Velomobile", "Handcycle"],
    ebike_rides: STRAVA_EBIKE_TYPES,
    runs: ["Run", "TrailRun", "VirtualRun"],
    walks_hikes: ["Walk", "Hike"],
    swims: ["Swim"],
    water: [
        "Rowing", "VirtualRow", "Kayaking", "Canoeing", "StandUpPaddling", "Surfing", "Kitesurf", "Windsurf",
        "Sail",
    ],
    winter: ["AlpineSki", "BackcountrySki", "NordicSki", "Snowboard", "Snowshoe"],
    skating: ["IceSkate", "InlineSkate", "Skateboard", "RollerSki"],
};

/** Apple Health distance Fights count these daily HealthKit totals (healthkit-activity-batch metrics). */
export const APPLE_HEALTH_DISTANCE_METRICS: Record<AppleHealthSportGroup, string> = {
    rides: "cycling_distance",
    runs_walks: "walking_running_distance",
    swims: "swimming_distance",
};

/** Base unit of each metric. Values are stored, scored and sent in these units. */
export const FIGHT_METRIC_UNITS: Record<FightMetricKey, FightMetricUnit> = {
    steps: "steps",
    distance: "meters",
    moving_time: "seconds",
    elevation_gain: "meters",
    activity_count: "count",
    calories: "kilocalories",
    best_effort: "seconds",
};

/** Strava's best_efforts[].name for each effort distance FitFight scores; stored in best_efforts under the key. */
export const STRAVA_BEST_EFFORT_NAMES: Record<FightEffortDistance, string> = {
    "1k": "1k",
    "1mile": "1 mile",
    "5k": "5k",
    "10k": "10k",
    half_marathon: "Half-Marathon",
    marathon: "Marathon",
};

/** English labels, also the iOS string keys. The picker shows "What counts?" first, then the sport. */
export const FIGHT_SPORT_GROUP_LABELS: Record<FightSportGroup, string> = {
    rides: "Rides",
    ebike_rides: "E-bike rides",
    runs: "Runs",
    walks_hikes: "Walks and hikes",
    swims: "Swims",
    water: "Water sports",
    winter: "Winter sports",
    skating: "Skating",
    gym_other: "Gym and other",
    all: "All sports",
    runs_walks: "Runs and walks",
};

const SPORT_NOUNS: Record<Exclude<FightSportGroup, "all">, string> = {
    rides: "Ride",
    ebike_rides: "E-bike ride",
    runs: "Run",
    walks_hikes: "Walk and hike",
    swims: "Swim",
    water: "Water sports",
    winter: "Winter sports",
    skating: "Skating",
    gym_other: "Gym",
    runs_walks: "Run and walk",
};

const EFFORT_LABELS: Record<FightEffortDistance, string> = {
    "1k": "1k",
    "1mile": "mile",
    "5k": "5k",
    "10k": "10k",
    half_marathon: "half marathon",
    marathon: "marathon",
};

/**
 * The Strava sport_type values a new Fight freezes into fights.sport_types: null for All sports, so
 * new Strava types join on their own; Gym and other is every known type in no other group.
 */
export function stravaSportTypesFor(group: StravaSportGroup): string[] | null {
    if (group === "all") {
        return null;
    }
    if (group === "gym_other") {
        const grouped = new Set(Object.values(STRAVA_GROUP_TYPES).flat());
        return STRAVA_SPORT_TYPES.filter((type) => !grouped.has(type));
    }
    return [...STRAVA_GROUP_TYPES[group]];
}

/** Whether an activity's sport counts in a Fight with these frozen sport_types (null: All sports). */
export function stravaSportCounts(sportType: string, sportTypes: readonly string[] | null): boolean {
    return sportTypes === null ? !STRAVA_EBIKE_TYPES.includes(sportType) : sportTypes.includes(sportType);
}

/**
 * The catalog: which combinations a Fight may measure. Mirrors the fights_metric_known constraint, plus
 * the product rules it does not encode: no elevation for Swims, no distance for Gym and other, fastest
 * for Runs only, and calories and fastest only after the hidden-stats check.
 */
export function fightMetricAllowed(choice: FightMetricChoice, hiddenStatMetrics: boolean): boolean {
    const { metric, aggregation, sportGroup, effortDistance } = choice;
    if (choice.source === "apple_health") {
        return (
            aggregation === "total" &&
            effortDistance === null &&
            ((metric === "steps" && sportGroup === null) ||
                (metric === "distance" && appleHealthSportGroupSchema.safeParse(sportGroup).success))
        );
    }
    const group = stravaSportGroupSchema.safeParse(sportGroup);
    if (!group.success) {
        return false;
    }
    if (aggregation === "fastest") {
        return hiddenStatMetrics && metric === "best_effort" && group.data === "runs" && effortDistance !== null;
    }
    if (effortDistance !== null) {
        return false;
    }
    switch (metric) {
        case "distance":
            return group.data !== "gym_other";
        case "moving_time":
            return true;
        case "elevation_gain":
        case "activity_count":
            return aggregation === "total" && (metric !== "elevation_gain" || group.data !== "swims");
        case "calories":
            return aggregation === "total" && hiddenStatMetrics;
        default:
            return false;
    }
}

/**
 * A Fight's metric as the API names it, from its fights columns. The snapshot sets `sharing` and
 * `garmin_data` from what the caller may see; a join preview shows no values, so it sends "on" and false.
 */
export function fightMetricFields(
    fight: Omit<FightMetricRow, "manual_activities">,
): Omit<FightMetric, "sharing" | "garmin_data"> {
    return {
        key: fight.metric,
        source: fight.metric_source,
        aggregation: fight.metric_aggregation,
        unit: FIGHT_METRIC_UNITS[fight.metric],
        sport_group: fight.sport_group,
        sport_types: fight.sport_types,
        effort_distance: fight.effort_distance,
        lower_wins: fight.metric_aggregation === "fastest",
    };
}

/** The English Fight label, also the default Fight name: "Ride distance", "Longest run", "Fastest 5k". */
export function fightMetricLabel(choice: FightMetricChoice): string {
    const { metric, aggregation, sportGroup, effortDistance } = choice;
    if (metric === "steps") {
        return "Steps";
    }
    if (aggregation === "fastest") {
        return effortDistance === null ? "Fastest run" : `Fastest ${EFFORT_LABELS[effortDistance]}`;
    }
    const noun = sportGroup === null || sportGroup === "all" ? null : SPORT_NOUNS[sportGroup];
    if (aggregation === "longest") {
        const subject = noun === null ? "activity" : noun.toLowerCase();
        return metric === "moving_time" ? `Longest ${subject} by time` : `Longest ${subject}`;
    }
    const measure = {
        distance: "distance",
        moving_time: "time",
        elevation_gain: "elevation",
        activity_count: "count",
        calories: "calories",
        best_effort: "time",
    }[metric];
    if (noun === null) {
        return metric === "moving_time"
            ? "Moving time"
            : metric === "activity_count"
              ? "Activity count"
              : measure.charAt(0).toUpperCase() + measure.slice(1);
    }
    return `${noun} ${measure}`;
}
