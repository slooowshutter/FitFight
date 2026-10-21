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
export type MembershipAcceptRequest = z.infer<
    typeof membershipAcceptRequestSchema
>;
