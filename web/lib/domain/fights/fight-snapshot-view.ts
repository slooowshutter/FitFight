import { FIGHT_METRIC_UNITS } from "@/lib/domain/fights/fight-metrics";
import type { FightMetricSnapshot, FightSnapshotRow } from "@/lib/types/fights/fight-snapshot";

/**
 * The fight-metrics view of the snapshot rows (plan C.3). Every Fight names its metric. In a Strava
 * Fight another member's value, place and chart show only when the caller joined, sharing is on and
 * that member shares; otherwise the row says why (`hidden`, `not_sharing`, `disconnected`, `removed`).
 * The caller always gets their own value, without a place while sharing is off. Strava Fights offer
 * no join code, and only Steps Fights carry Steps checkpoints.
 */
export function fightSnapshotMetricView(
    row: Pick<FightSnapshotRow, "fights" | "members" | "series">,
    viewerId: string,
    friendDisplay: boolean,
): Pick<FightMetricSnapshot, "fights" | "members" | "series"> {
    const strava = new Set(
        row.fights.filter((fight) => fight.metric_source === "strava").map((fight) => fight.id),
    );
    const steps = new Set(row.fights.filter((fight) => fight.metric === "steps").map((fight) => fight.id));
    const joined = new Set(
        row.members
            .filter((member) => member.user_id === viewerId && member.state === "accepted")
            .map((member) => member.fight_id),
    );
    const members = row.members.map((member): FightMetricSnapshot["members"][number] & { garmin_sourced: boolean } => {
        const shown = {
            ...member,
            value_state: "shown" as const,
            step_checkpoints: steps.has(member.fight_id) ? member.step_checkpoints : null,
            metric_checkpoints: steps.has(member.fight_id) ? null : member.metric_checkpoints,
        };
        if (!strava.has(member.fight_id)) {
            return shown;
        }
        const notCounting =
            member.state === "accepted" && member.score_state !== null && member.score_state !== "counting"
                ? member.score_state
                : null;
        if (member.user_id === viewerId) {
            return { ...shown, value_state: notCounting ?? "shown", rank: friendDisplay ? member.rank : null };
        }
        const canSee = friendDisplay && joined.has(member.fight_id);
        if (canSee && member.state === "accepted" && member.score_state === "counting") {
            return shown;
        }
        return {
            ...shown,
            value_state: canSee && notCounting !== null ? notCounting : "hidden",
            current_value: null,
            final_value: null,
            rank: null,
            last_synced_at: null,
            final_steps_complete: false,
            metric_checkpoints: null,
            garmin_sourced: false,
        };
    });
    const stravaSeries = new Set(
        row.fights.flatMap((fight) => (strava.has(fight.id) && fight.series_id ? [fight.series_id] : [])),
    );
    return {
        fights: row.fights.map((fight) => ({
            ...fight,
            metric: {
                key: fight.metric,
                source: fight.metric_source,
                aggregation: fight.metric_aggregation,
                unit: FIGHT_METRIC_UNITS[fight.metric],
                sport_group: fight.sport_group,
                sport_types: fight.sport_types,
                effort_distance: fight.effort_distance,
                lower_wins: fight.metric_aggregation === "fastest",
                sharing: strava.has(fight.id) && !friendDisplay ? "own_only" : "on",
                garmin_data: members.some(
                    (member) =>
                        member.fight_id === fight.id && member.value_state === "shown" && member.garmin_sourced,
                ),
            },
        })),
        members,
        series: row.series.map((series) =>
            stravaSeries.has(series.id) ? { ...series, join_code: null } : series,
        ),
    };
}
