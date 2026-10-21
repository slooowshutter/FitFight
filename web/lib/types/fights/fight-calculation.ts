import { z } from "zod";
import { membershipDecisionRowSchema } from "./membership-decision";
import { fightMemberScoreStateSchema, fightMetricRowSchema } from "./fight-metric";

const timestampSchema = z
    .string()
    .refine((value) => Number.isFinite(Date.parse(value)));
export const outcomeRuleValues = [
    "highest_total",
    "proportional",
    "hit_your_goal",
] as const;

export const fightCalculationRowSchema = z.object({
    state: membershipDecisionRowSchema.shape.state,
    starts_at: timestampSchema,
    ends_at: timestampSchema,
    grace_ends_at: timestampSchema.nullable(),
    outcome_rule: z.enum(outcomeRuleValues),
    stake_minor: z.number().int().nullable(),
    default_goal_value: z.coerce.number().finite().nullable(),
    host_id: z.string().uuid().nullable(),
    friends: z.boolean(),
    metric: fightMetricRowSchema.shape.metric,
    metric_source: fightMetricRowSchema.shape.metric_source,
    metric_aggregation: fightMetricRowSchema.shape.metric_aggregation,
});

export const fightCalculationMemberSchema = z.object({
    user_id: z.string().uuid(),
    personal_target: z.coerce.number().finite().nullable(),
    input_revision: z.number().int().nullable(),
    /** Null outside Strava Fights. Only 'counting' members are ranked in a Strava Fight. */
    score_state: fightMemberScoreStateSchema.nullable(),
});

export const fightCalculationSnapshotSchema = z.object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    value: z.coerce.number().finite().nonnegative(),
    cutoff_at: timestampSchema,
    /** A Longest or Fastest snapshot without checkpoints: every counted activity left. */
    no_value: z.boolean(),
});

export type FightCalculationRow = z.infer<typeof fightCalculationRowSchema>;
export type FightCalculationMember = z.infer<
    typeof fightCalculationMemberSchema
>;
export type FightCalculationSnapshot = z.infer<
    typeof fightCalculationSnapshotSchema
>;
