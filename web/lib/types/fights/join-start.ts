import { z } from "zod";
import { shareConsentFieldsSchema } from "./fight-metric";

export const fightJoinStartValues = ["now", "next"] as const;
export const fightJoinStartSchema = z.enum(fightJoinStartValues);

export const membershipAcceptRequestSchema = z
    .object({
        personalTarget: z.number().optional(),
        start: fightJoinStartSchema.default("now"),
    })
    .merge(shareConsentFieldsSchema);

export type FightJoinStart = z.infer<typeof fightJoinStartSchema>;
/**
 * What the accepting client declared: `metrics`, the fight-metrics feature (it can show a Fight that
 * does not count Steps), and the consent words it showed above Share and join.
 */
export type FightJoinClient = { metrics: boolean; shareConsentVersion?: number };
export type MembershipAcceptRequest = z.infer<
    typeof membershipAcceptRequestSchema
>;
