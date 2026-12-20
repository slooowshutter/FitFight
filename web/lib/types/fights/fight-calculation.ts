import { z } from "zod";
import { membershipDecisionRowSchema } from "./membership-decision";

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
    source_steps_required: z.boolean(),
    outcome_rule: z.enum(outcomeRuleValues),
    stake_minor: z.number().int().nullable(),
    default_goal_value: z.coerce.number().finite().nullable(),
    host_id: z.string().uuid().nullable(),
    friends: z.boolean(),
    /** Dates a member scored from daily Steps can store for the round. */
    round_days: z.number().int().nonnegative(),
});

export const fightCalculationMemberSchema = z.object({
    user_id: z.string().uuid(),
    personal_target: z.coerce.number().finite().nullable(),
    input_revision: z.number().int().nullable(),
});

export const fightCalculationSnapshotSchema = z.object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    value: z.coerce.number().finite().nonnegative(),
    cutoff_at: timestampSchema,
    created_at: timestampSchema,
    /** Round dates with stored daily Steps, null without checkpoints; read only for members scored from them. */
    stored_days: z.number().int().nonnegative().nullable(),
});

export type FightCalculationRow = z.infer<typeof fightCalculationRowSchema>;
export type FightCalculationMember = z.infer<
    typeof fightCalculationMemberSchema
>;
export type FightCalculationSnapshot = z.infer<
    typeof fightCalculationSnapshotSchema
>;
