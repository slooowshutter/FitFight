import { z } from "zod";

/**
 * Sent by builds that render every Fight metric (iOS, and the same-origin web app). A client sending
 * `fight-metrics` promises to render the units in `fightMetricUnitValues` and to tolerate unknown
 * `value_state` strings. Builds without it receive Steps Fights only, byte-identical to before.
 */
export const CLIENT_FEATURES_HEADER = "X-FitFight-Client-Features";
export const clientFeatureValues = ["fight-metrics"] as const;
export const clientFeatureSchema = z.enum(clientFeatureValues);

export const fightMetricSourceValues = ["apple_health", "strava"] as const;
export const fightMetricKeyValues = [
    "steps",
    "distance",
    "moving_time",
    "elevation_gain",
    "activity_count",
    "calories",
    "best_effort",
] as const;
/** `fastest` ranks the lowest time first; the others rank the highest value first. */
export const fightMetricAggregationValues = ["total", "longest", "fastest"] as const;
export const stravaSportGroupValues = [
    "rides",
    "ebike_rides",
    "runs",
    "walks_hikes",
    "swims",
    "water",
    "winter",
    "skating",
    "gym_other",
    "all",
] as const;
/** Apple Health distance Fights: cycling, walking and running, and swimming distance. */
export const appleHealthSportGroupValues = ["rides", "runs_walks", "swims"] as const;
export const fightSportGroupValues = [
    ...stravaSportGroupValues,
    "runs_walks",
] as const;
export const fightEffortDistanceValues = [
    "1k",
    "1mile",
    "5k",
    "10k",
    "half_marathon",
    "marathon",
] as const;
/** Base units. Values are stored and sent in these units; clients convert for display. */
export const fightMetricUnitValues = [
    "steps",
    "meters",
    "seconds",
    "count",
    "kilocalories",
] as const;
export const fightManualActivitiesValues = ["exclude", "include"] as const;
/** `own_only`: the switch is off, so each member sees only their own Strava numbers. */
export const fightMetricSharingValues = ["on", "own_only"] as const;
/** public.fight_members.score_state. Null for Steps and Apple Health distance Fights. */
export const fightMemberScoreStateValues = [
    "counting",
    "not_sharing",
    "disconnected",
    "removed",
] as const;
/** What the caller may see of a member's value. Clients must tolerate unknown future strings. */
export const fightMemberValueStateValues = [
    "shown",
    "hidden",
    "not_sharing",
    "disconnected",
    "removed",
] as const;

export const fightMetricSourceSchema = z.enum(fightMetricSourceValues);
export const fightMetricKeySchema = z.enum(fightMetricKeyValues);
export const fightMetricAggregationSchema = z.enum(fightMetricAggregationValues);
export const stravaSportGroupSchema = z.enum(stravaSportGroupValues);
export const appleHealthSportGroupSchema = z.enum(appleHealthSportGroupValues);
export const fightSportGroupSchema = z.enum(fightSportGroupValues);
export const fightEffortDistanceSchema = z.enum(fightEffortDistanceValues);
export const fightMetricUnitSchema = z.enum(fightMetricUnitValues);
export const fightManualActivitiesSchema = z.enum(fightManualActivitiesValues);
export const fightMetricSharingSchema = z.enum(fightMetricSharingValues);
export const fightMemberScoreStateSchema = z.enum(fightMemberScoreStateValues);
export const fightMemberValueStateSchema = z.enum(fightMemberValueStateValues);

/** The metric columns of public.fights, as stored. */
export const fightMetricRowSchema = z.object({
    metric: fightMetricKeySchema,
    metric_source: fightMetricSourceSchema,
    metric_aggregation: fightMetricAggregationSchema,
    sport_group: fightSportGroupSchema.nullable(),
    sport_types: z.array(z.string().min(1)).nullable(),
    effort_distance: fightEffortDistanceSchema.nullable(),
    manual_activities: fightManualActivitiesSchema,
});

/** `fights[].metric` in the snapshot, sent only with the fight-metrics client feature. */
export const fightMetricSchema = z.object({
    key: fightMetricKeySchema,
    source: fightMetricSourceSchema,
    aggregation: fightMetricAggregationSchema,
    unit: fightMetricUnitSchema,
    sport_group: fightSportGroupSchema.nullable(),
    sport_types: z.array(z.string().min(1)).nullable(),
    effort_distance: fightEffortDistanceSchema.nullable(),
    lower_wins: z.boolean(),
    sharing: fightMetricSharingSchema,
    /** True when a total this caller can see includes Garmin data: show "Includes data from Garmin devices". */
    garmin_data: z.boolean(),
});

/** One point of a non-Steps chart: the value from the Fight start through cutoff_at, in the metric's base unit. */
export const fightMetricCheckpointSchema = z
    .object({
        day: z.string().date(),
        cutoff_at: z.string().datetime({ offset: true }),
        value: z.number().finite().nonnegative(),
    })
    .strict();

/** Optional fields added to each `fights[]` row of the snapshot, only for the fight-metrics client feature. */
export const fightSnapshotMetricFightFieldsSchema = z.object({
    metric: fightMetricSchema.optional(),
});

/** Optional fields added to each `members[]` row of the snapshot, only for the fight-metrics client feature. */
export const fightSnapshotMetricMemberFieldsSchema = z.object({
    value_state: fightMemberValueStateSchema.optional(),
    metric_checkpoints: z.array(fightMetricCheckpointSchema).nullable().optional(),
});

/**
 * Fields POST /api/v1/fights accepts in addition to today's body. Every field is optional, so a body
 * without them still creates a Steps Fight. `metric` replaces today's `z.literal("steps").optional()`.
 */
export const createFightMetricFieldsSchema = z.object({
    metric: fightMetricKeySchema.optional(),
    source: fightMetricSourceSchema.optional(),
    aggregation: fightMetricAggregationSchema.optional(),
    sportGroup: fightSportGroupSchema.optional(),
    effortDistance: fightEffortDistanceSchema.optional(),
    /** Must equal STRAVA_SHARE_CONSENT_VERSION for a Strava Fight: the creator tapped Share and start. */
    shareConsentVersion: z.number().int().positive().optional(),
});

/** Added to the accept, join and invite-accept bodies: the member tapped Share and join under these words. */
export const shareConsentFieldsSchema = z.object({
    shareConsentVersion: z.number().int().positive().optional(),
});

/**
 * Added to each `people[]` row of GET /api/v1/profiles/search, the username check New uses, only for
 * the fight-metrics client feature.
 */
export const handleLookupStravaFieldsSchema = z.object({
    /** False when this person cannot join a Strava Fight now, for example not in the Strava test. */
    strava_can_join: z.boolean().optional(),
});

export type ClientFeature = z.infer<typeof clientFeatureSchema>;
export type FightMetricSource = z.infer<typeof fightMetricSourceSchema>;
export type FightMetricKey = z.infer<typeof fightMetricKeySchema>;
export type FightMetricAggregation = z.infer<typeof fightMetricAggregationSchema>;
export type StravaSportGroup = z.infer<typeof stravaSportGroupSchema>;
export type AppleHealthSportGroup = z.infer<typeof appleHealthSportGroupSchema>;
export type FightSportGroup = z.infer<typeof fightSportGroupSchema>;
export type FightEffortDistance = z.infer<typeof fightEffortDistanceSchema>;
export type FightMetricUnit = z.infer<typeof fightMetricUnitSchema>;
export type FightManualActivities = z.infer<typeof fightManualActivitiesSchema>;
export type FightMetricSharing = z.infer<typeof fightMetricSharingSchema>;
export type FightMemberScoreState = z.infer<typeof fightMemberScoreStateSchema>;
export type FightMemberValueState = z.infer<typeof fightMemberValueStateSchema>;
export type FightMetricRow = z.infer<typeof fightMetricRowSchema>;
export type FightMetric = z.infer<typeof fightMetricSchema>;
export type FightMetricCheckpoint = z.infer<typeof fightMetricCheckpointSchema>;
export type FightSnapshotMetricFightFields = z.infer<typeof fightSnapshotMetricFightFieldsSchema>;
export type FightSnapshotMetricMemberFields = z.infer<typeof fightSnapshotMetricMemberFieldsSchema>;
export type CreateFightMetricFields = z.infer<typeof createFightMetricFieldsSchema>;
export type ShareConsentFields = z.infer<typeof shareConsentFieldsSchema>;
export type HandleLookupStravaFields = z.infer<typeof handleLookupStravaFieldsSchema>;

/**
 * One choice from the catalog in web/lib/domain/fights/fight-metrics.ts: what a Fight measures, from
 * which source, for which sports. Compile-time only; requests are parsed with the schemas above first.
 */
export type FightMetricChoice = {
    source: FightMetricSource;
    metric: FightMetricKey;
    aggregation: FightMetricAggregation;
    sportGroup: FightSportGroup | null;
    effortDistance: FightEffortDistance | null;
};
