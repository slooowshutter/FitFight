import { z } from "zod";
import { fightStateValues } from "./membership-decision";
import {
    fightMemberScoreStateSchema,
    fightMetricRowSchema,
    type FightMetricCheckpoint,
} from "./fight-metric";
import {
    stravaVisibilitySchema,
    type StravaActivityReason,
    type StravaSettings,
} from "@/lib/types/strava/strava";

/** The private.strava_activities columns the scorer reads, numeric columns cast to float8 in SQL. */
export const stravaScoreActivityRowSchema = z.object({
    strava_activity_id: z.coerce.number().int().positive(),
    sport_type: z.string(),
    start_date: z.coerce.date(),
    distance_m: z.number().finite().nonnegative(),
    moving_time_s: z.number().int().nonnegative(),
    elapsed_time_s: z.number().int().nonnegative(),
    elevation_gain_m: z.number().finite().nonnegative(),
    calories: z.number().finite().nonnegative().nullable(),
    hidden_stats: z.array(z.string()),
    /** Seconds per effort distance key, for example {"5k": 1388}. */
    best_efforts: z.record(z.number().finite().nonnegative()),
    manual: z.boolean(),
    flagged: z.boolean(),
    visibility: stravaVisibilitySchema,
    garmin: z.boolean(),
});

/** A Strava Fight's rules as the scorer reads them from public.fights. */
export const stravaScoreFightRowSchema = fightMetricRowSchema
    .pick({
        metric: true,
        metric_aggregation: true,
        sport_types: true,
        effort_distance: true,
        manual_activities: true,
    })
    .extend({
        id: z.string().uuid(),
        state: z.enum(fightStateValues),
        starts_at: z.coerce.date(),
        ends_at: z.coerce.date(),
        time_zone: z.string(),
    });

/** One member of a Strava Fight, locked by the scorer, the sharing switch or a disconnect. */
export const stravaScoreMemberRowSchema = z.object({
    state: z.string(),
    score_state: fightMemberScoreStateSchema.nullable(),
    selected_source_id: z.string().uuid().nullable(),
    finalized_at: z.coerce.date().nullable(),
    final_value: z.coerce.number().finite().nullable(),
});

/** The newest score snapshot of one member: its hash decides whether a rescore inserts a new one. */
export const stravaLatestSnapshotRowSchema = z.object({
    id: z.string().uuid(),
    input_hash: z.string(),
});

/** The Strava activities a member's final snapshot counted. Null on snapshots that are not Strava's. */
export const stravaFinalSnapshotRowSchema = z.object({
    counted_activity_ids: z.array(z.coerce.number().int().positive()).nullable(),
});

/** One (Fight, member) pair to rescore. */
export const stravaScoreTargetRowSchema = z.object({
    fight_id: z.string().uuid(),
    user_id: z.string().uuid(),
});

export type StravaScoreActivityRow = z.infer<typeof stravaScoreActivityRowSchema>;
export type StravaScoreFightRow = z.infer<typeof stravaScoreFightRowSchema>;
export type StravaScoreMemberRow = z.infer<typeof stravaScoreMemberRowSchema>;
export type StravaLatestSnapshotRow = z.infer<typeof stravaLatestSnapshotRowSchema>;
export type StravaFinalSnapshotRow = z.infer<typeof stravaFinalSnapshotRowSchema>;
export type StravaScoreTargetRow = z.infer<typeof stravaScoreTargetRowSchema>;

/** One member's Strava Fight score, computed from their activities. Never leaves the server as is. */
export type StravaScore = {
    /** Base unit. Null in a Longest or Fastest Fight with no counted activity. */
    value: number | null;
    /** Cumulative (total), running max (longest) or running min (fastest) per civil day of the Fight. */
    checkpoints: FightMetricCheckpoint[];
    /** Every activity read, by Strava id: null when it counts, else why it does not. */
    reasons: Map<number, StravaActivityReason | null>;
    /** A counted activity came from a Garmin device. */
    garmin: boolean;
    /** sha256 of the counted activity values and the day scored through. */
    inputHash: string;
};

/** Who may create, join and share Strava Fights on this server. Tests pass their own. */
export type StravaFightAccess = {
    settings: StravaSettings;
    testers: readonly string[];
    clientId: number;
};
