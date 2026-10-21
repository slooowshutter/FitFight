import { createHash } from "node:crypto";
import { stravaSportCounts } from "@/lib/domain/fights/fight-metrics";
import { STRAVA_MIN_COUNTED_MOVING_SECONDS } from "@/lib/strava/strava-settings";
import type { FightMetricCheckpoint } from "@/lib/types/fights/fight-metric";
import type {
    StravaScore,
    StravaScoreActivityRow,
    StravaScoreFightRow,
} from "@/lib/types/fights/strava-score";
import type { StravaActivityReason } from "@/lib/types/strava/strava";
import { civilDayBounds, civilDayStamp } from "./civil-day";

// NOTE: these hidden_stats names follow what the connection stores from Strava's activity detail. Until
// the hidden-stats check, Calories and Fastest Fights stay closed (STRAVA_HIDDEN_STAT_METRICS_ENABLED).
const HIDDEN_STATS: Partial<Record<StravaScoreFightRow["metric"], readonly string[]>> = {
    calories: ["calories"],
    best_effort: ["pace", "speed"],
};

/**
 * One member's value in a Strava Fight (plan E). An activity counts when it starts inside the Fight,
 * is shared with Everyone or Followers, is not flagged, is not typed in by hand (unless the Fight
 * includes those), is one of the Fight's sports and does not hide the measured stat. Most activities
 * also needs 10 minutes of moving time. Overlapping activities, across every sport, count once: the
 * better measure stays (ties: longer elapsed time, then the lower Strava id).
 */
export function scoreStravaActivities(
    fight: StravaScoreFightRow,
    activities: StravaScoreActivityRow[],
    now: Date,
): StravaScore {
    const lower = fight.metric_aggregation === "fastest";
    const hidden = HIDDEN_STATS[fight.metric] ?? [];
    const reasons = new Map<number, StravaActivityReason | null>();
    const candidates: { activity: StravaScoreActivityRow; value: number; start: number; end: number }[] = [];
    for (const activity of activities) {
        const value =
            fight.metric === "distance" ? activity.distance_m
            : fight.metric === "moving_time" ? activity.moving_time_s
            : fight.metric === "elevation_gain" ? activity.elevation_gain_m
            : fight.metric === "activity_count" ? 1
            : fight.metric === "calories" ? (activity.calories ?? 0)
            : fight.effort_distance === null ? undefined
            : activity.best_efforts[fight.effort_distance];
        const start = activity.start_date.getTime();
        const reason: StravaActivityReason | null =
            activity.visibility === "only_me" ? "private"
            : activity.flagged ? "flagged"
            : activity.manual && fight.manual_activities === "exclude" ? "manual"
            : !stravaSportCounts(activity.sport_type, fight.sport_types) ? "sport"
            : start < fight.starts_at.getTime() || start >= fight.ends_at.getTime() ? "outside_window"
            : activity.hidden_stats.some((stat) => hidden.includes(stat)) ? "hidden_stat"
            : value === undefined ||
                (fight.metric === "activity_count" && activity.moving_time_s < STRAVA_MIN_COUNTED_MOVING_SECONDS)
              ? "too_short"
            : null;
        reasons.set(activity.strava_activity_id, reason);
        if (reason === null && value !== undefined) {
            candidates.push({ activity, value, start, end: start + activity.elapsed_time_s * 1000 });
        }
    }

    candidates.sort(
        (a, b) =>
            (lower ? a.value - b.value : b.value - a.value) ||
            b.activity.elapsed_time_s - a.activity.elapsed_time_s ||
            a.activity.strava_activity_id - b.activity.strava_activity_id,
    );
    const kept: typeof candidates = [];
    for (const candidate of candidates) {
        if (kept.some((other) => candidate.start < other.end && other.start < candidate.end)) {
            reasons.set(candidate.activity.strava_activity_id, "duplicate");
        } else {
            kept.push(candidate);
        }
    }

    const through = (cutoff: number): number | null => {
        const values = kept.filter((item) => item.start < cutoff).map((item) => item.value);
        if (fight.metric_aggregation === "total") {
            return Math.round(values.reduce((sum, value) => sum + value, 0) * 1000) / 1000;
        }
        if (values.length === 0) {
            return null;
        }
        return lower ? Math.min(...values) : Math.max(...values);
    };
    const cutoff = Math.min(now.getTime(), fight.ends_at.getTime());
    const checkpoints: FightMetricCheckpoint[] = [];
    for (let cursor = fight.starts_at.getTime(); cursor < cutoff; ) {
        const day = civilDayStamp(new Date(cursor), fight.time_zone);
        const dayEnd = Math.min(civilDayBounds(day, fight.time_zone).endsAt.getTime(), cutoff);
        const value = through(dayEnd);
        if (value !== null) {
            checkpoints.push({ day, cutoff_at: new Date(dayEnd).toISOString(), value });
        }
        cursor = dayEnd;
    }

    const pairs = kept
        .map((item) => `${item.activity.strava_activity_id}:${item.value}`)
        .sort();
    // The day scored through is part of the hash, so the chart gains a point each day a rescore runs,
    // and the first rescore after the end stores the complete total.
    const scoredThrough =
        cutoff >= fight.ends_at.getTime() ? "complete"
        : cutoff > fight.starts_at.getTime() ? civilDayStamp(new Date(cutoff - 1), fight.time_zone)
        : "";
    return {
        value: through(cutoff),
        checkpoints,
        reasons,
        garmin: kept.some((item) => item.activity.garmin),
        inputHash: createHash("sha256")
            .update(`strava-score:v1|${pairs.join(",")}|${scoredThrough}`)
            .digest("hex"),
    };
}
