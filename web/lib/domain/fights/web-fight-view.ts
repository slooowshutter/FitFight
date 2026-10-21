import { fightMetricLabel } from "@/lib/domain/fights/fight-metrics";
import { formatFightValue } from "@/lib/domain/fights/fight-value-format";
import type { FightMetric } from "@/lib/types/fights/fight-metric";
import type { WebFight, WebFightSnapshot } from "@/lib/types/fights/web-fight";

/** A Fight without `metric` counts Steps, as every Fight did before other metrics. */
const STEPS_METRIC: FightMetric = {
    key: "steps",
    source: "apple_health",
    aggregation: "total",
    unit: "steps",
    sport_group: null,
    sport_types: null,
    effort_distance: null,
    lower_wins: false,
    sharing: "on",
    garmin_data: false,
};

/**
 * The web app's view of a Fights snapshot, bucketed the way the iPhone app's AppModel does: invited, live, pending
 * (ended, waiting for final data) and finished. Standings put real players first, by place in a finished Fight and
 * by value otherwise (lowest first when lower wins), then players whose value the caller cannot see, then invitees.
 * `place` is null whenever the caller may not compare: values hidden, Strava sharing off, or not playing.
 */
export function webFights(
    snapshot: WebFightSnapshot,
    userId: string,
    now = new Date(),
) {
    return snapshot.fights.flatMap((fight) => {
        const metric = fight.metric ?? STEPS_METRIC;
        const members = snapshot.members.filter(
            (member) => member.fight_id === fight.id,
        );
        const mine = members.find((member) => member.user_id === userId);
        if (
            fight.state === "draft" ||
            mine?.state === "declined" ||
            mine?.state === "withdrawn"
        )
            return [];

        const ended = fight.state === "final" || fight.state === "cancelled";
        const status =
            mine?.state === "invited" && !ended
                ? "invited"
                : ended
                  ? "finished"
                  : fight.state === "awaiting_final_sync" ||
                      (fight.state === "live" && new Date(fight.ends_at) < now)
                    ? "pending"
                    : "live";

        const standings = members
            .filter(
                (member) =>
                    member.state === "accepted" ||
                    member.state === "invited" ||
                    member.state === "deferred",
            )
            .flatMap((member) => {
                const profile = snapshot.profiles.find(
                    (candidate) => candidate.user_id === member.user_id,
                );
                const valueState = member.value_state ?? "shown";
                return profile
                    ? [
                          {
                              member,
                              profile,
                              you: member.user_id === userId,
                              playing: member.state === "accepted",
                              valueState,
                              // A total starts at 0; a longest or fastest Fight has no value until an activity qualifies.
                              value:
                                  valueState === "shown"
                                      ? (member.final_value ??
                                        member.current_value ??
                                        (metric.aggregation === "total"
                                            ? 0
                                            : null))
                                      : null,
                          },
                      ]
                    : [];
            })
            .sort(
                (left, right) =>
                    Number(right.playing) - Number(left.playing) ||
                    (fight.state === "final"
                        ? (left.member.rank ?? Number.MAX_SAFE_INTEGER) -
                          (right.member.rank ?? Number.MAX_SAFE_INTEGER)
                        : 0) ||
                    Number(right.value !== null) -
                        Number(left.value !== null) ||
                    (metric.lower_wins
                        ? (left.value ?? 0) - (right.value ?? 0)
                        : (right.value ?? 0) - (left.value ?? 0)),
            );

        return [
            {
                fight,
                metric,
                label: fightMetricLabel({
                    source: metric.source,
                    metric: metric.key,
                    aggregation: metric.aggregation,
                    sportGroup: metric.sport_group,
                    effortDistance: metric.effort_distance,
                }),
                status,
                standings: standings.map((standing, index) => ({
                    ...standing,
                    place:
                        metric.sharing === "own_only" || !standing.playing
                            ? null
                            : fight.state === "final" &&
                                standing.member.rank !== null
                              ? standing.member.rank
                              : standing.value === null
                                ? null
                                : index + 1,
                })),
                series:
                    snapshot.series.find(
                        (series) => series.id === fight.series_id,
                    ) ?? null,
            },
        ];
    });
}

/** A standing's number in the Fight's unit, or why there is none: "212.4 km", "Invited", "Not sharing". */
export function standingText(
    fight: WebFight,
    standing: WebFight["standings"][number],
    locale = Intl.NumberFormat().resolvedOptions().locale,
) {
    if (!standing.playing)
        return standing.member.state === "deferred" ? "Next round" : "Invited";
    if (standing.value !== null)
        return formatFightValue(standing.value, fight.metric, locale);
    return {
        // A longest or fastest Fight with no qualifying activity.
        shown: fight.status === "finished" ? "No result" : "None yet",
        hidden: "Hidden",
        not_sharing: "Not sharing",
        disconnected: "Disconnected",
        removed: "Number removed",
    }[standing.valueState];
}

/** How far a ranked standing trails the leader, in the Fight's unit: "12.3 km behind", "0:42 behind". */
export function gapText(
    fight: WebFight,
    standing: WebFight["standings"][number],
    locale = Intl.NumberFormat().resolvedOptions().locale,
) {
    const leader = fight.standings[0];
    if (standing.place === null || standing.value === null || !leader?.value)
        return null;
    const gap = fight.metric.lower_wins
        ? standing.value - leader.value
        : leader.value - standing.value;
    return gap > 0
        ? `${formatFightValue(gap, fight.metric, locale)} behind`
        : null;
}
