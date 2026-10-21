import { z } from "zod";
import type { webFights } from "@/lib/domain/fights/web-fight-view";
import {
    fightMemberValueStateSchema,
    fightMetricCheckpointSchema,
    fightMetricSchema,
} from "@/lib/types/fights/fight-metric";
import { fightSnapshotSchema } from "@/lib/types/fights/fight-snapshot";

/**
 * The Fights snapshot as the web app reads it. The web app sends the fight-metrics client feature, so each Fight
 * may carry `metric` and each member `value_state` and `metric_checkpoints`.
 */
export const webFightSnapshotSchema = fightSnapshotSchema.extend({
    fights: z.array(
        fightSnapshotSchema.shape.fights.element.extend({
            metric: fightMetricSchema.optional(),
        }),
    ),
    members: z.array(
        fightSnapshotSchema.shape.members.element.extend({
            // NOTE: the fight-metrics feature promises to tolerate value states added later; they show no number.
            value_state: fightMemberValueStateSchema.optional().catch("hidden"),
            metric_checkpoints: z
                .array(fightMetricCheckpointSchema)
                .nullable()
                .optional(),
        }),
    ),
});

export type WebFightSnapshot = z.infer<typeof webFightSnapshotSchema>;

/** One Fight as the web app shows it: snapshot rows joined, bucketed and ranked. */
export type WebFight = ReturnType<typeof webFights>[number];
