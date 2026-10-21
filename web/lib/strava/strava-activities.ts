import {
    FIGHT_METRIC_UNITS,
    stravaSportCounts,
} from "@/lib/domain/fights/fight-metrics";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { STRAVA_MIN_COUNTED_MOVING_SECONDS } from "@/lib/strava/strava-settings";
import {
    listStravaActivities,
    readStravaActivitiesFight,
    type StravaActivityFightRow,
    type StravaActivityReadRow,
} from "@/lib/supabase/queries/strava-supabase-query";
import type {
    StravaActivitiesQuery,
    StravaActivitiesResponse,
    StravaActivityReason,
} from "@/lib/types/strava/strava";

const DAY_MS = 86_400_000;

/**
 * Whether each activity counts in a Strava Fight, and the caller's Fight value. An activity counts when
 * it starts inside the Fight, is of one of its sports, is shared with Everyone or Followers, is not
 * typed in by hand (unless the Fight includes those), is not flagged, lasts 10 minutes or more in a
 * Most activities Fight, and does not hide the measured stat. Overlapping activities count once, across
 * sports: the one with the better Fight value stays (ties: longer elapsed time, then lower id). The
 * total is null when nothing counts. Values are in the Fight's base unit.
 */
export function classifyStravaFightActivities(
    fight: StravaActivityFightRow,
    activities: StravaActivityReadRow[],
): { total: number | null; reasons: (StravaActivityReason | null)[] } {
    const value = (activity: StravaActivityReadRow): number | null => {
        switch (fight.metric) {
            case "distance":
                return activity.distance_m;
            case "moving_time":
                return activity.moving_time_s;
            case "elevation_gain":
                return activity.elevation_gain_m;
            case "activity_count":
                return 1;
            case "calories":
                return activity.calories ?? 0;
            case "best_effort":
                return fight.effort_distance
                    ? (activity.best_efforts[fight.effort_distance] ?? null)
                    : null;
            case "steps":
                return null;
        }
    };
    // NOTE: the stat names come from Strava's stats_visibility; the first live connection confirms them (plan P.5).
    const hiddenStat =
        fight.metric === "calories"
            ? "calories"
            : fight.metric === "best_effort"
              ? "pace"
              : null;
    const reasons = activities.map((activity): StravaActivityReason | null => {
        if (
            activity.start_date < fight.starts_at ||
            activity.start_date >= fight.ends_at
        )
            return "outside_window";
        if (!stravaSportCounts(activity.sport_type, fight.sport_types))
            return "sport";
        if (activity.visibility === "only_me") return "private";
        if (activity.manual && fight.manual_activities === "exclude")
            return "manual";
        if (activity.flagged) return "flagged";
        if (
            fight.metric === "activity_count" &&
            activity.moving_time_s < STRAVA_MIN_COUNTED_MOVING_SECONDS
        ) {
            return "too_short";
        }
        if (hiddenStat && activity.hidden_stats.includes(hiddenStat))
            return "hidden_stat";
        return null;
    });

    const lowerWins = fight.metric_aggregation === "fastest";
    const candidates = activities
        .map((activity, index) => ({ activity, index, value: value(activity) }))
        .filter((candidate) => reasons[candidate.index] === null)
        .sort((left, right) => {
            if (left.value !== right.value) {
                if (left.value === null) return 1;
                if (right.value === null) return -1;
                return lowerWins
                    ? left.value - right.value
                    : right.value - left.value;
            }
            return (
                right.activity.elapsed_time_s - left.activity.elapsed_time_s ||
                left.activity.strava_activity_id -
                    right.activity.strava_activity_id
            );
        });
    const kept: { start: number; end: number }[] = [];
    for (const candidate of candidates) {
        const start = candidate.activity.start_date.getTime();
        const end = start + candidate.activity.elapsed_time_s * 1000;
        if (kept.some((other) => start < other.end && other.start < end)) {
            reasons[candidate.index] = "duplicate";
        } else {
            kept.push({ start, end });
        }
    }

    // Summed in list order, so the counted activities a client adds up give exactly this total.
    let total: number | null = null;
    for (const [index, activity] of activities.entries()) {
        const counted = reasons[index] === null ? value(activity) : null;
        if (counted === null) {
            continue;
        }
        total =
            total === null
                ? counted
                : fight.metric_aggregation === "total"
                  ? total + counted
                  : fight.metric_aggregation === "longest"
                    ? Math.max(total, counted)
                    : Math.min(total, counted);
    }
    return { total, reasons };
}

/**
 * GET /api/v1/strava/activities: the caller's own activities, never anyone else's. With a Fight, those
 * from a day before it starts to a day after it ends, each with whether it counts and why not.
 * Without one, the last 30 days.
 */
export async function readStravaActivities(
    userId: string,
    query: StravaActivitiesQuery,
    now: Date = new Date(),
): Promise<StravaActivitiesResponse> {
    const fight = query.fight_id
        ? await readStravaActivitiesFight(query.fight_id, userId)
        : null;
    if (query.fight_id && !fight) {
        throw new ApiError(404, ERROR_CODES.not_found, "Fight not found");
    }
    const rows = fight
        ? await listStravaActivities(
              userId,
              new Date(fight.starts_at.getTime() - DAY_MS),
              new Date(fight.ends_at.getTime() + DAY_MS),
          )
        : await listStravaActivities(
              userId,
              new Date(now.getTime() - 30 * DAY_MS),
              new Date(now.getTime() + DAY_MS),
          );
    const classified = fight
        ? classifyStravaFightActivities(fight, rows)
        : null;
    return {
        unit: fight ? FIGHT_METRIC_UNITS[fight.metric] : null,
        total: classified?.total ?? null,
        activities: rows.map((row, index) => ({
            id: row.strava_activity_id,
            name: row.name,
            sport_type: row.sport_type,
            start_date_local: row.start_date_local,
            distance_m: row.distance_m,
            moving_time_s: row.moving_time_s,
            elevation_gain_m: row.elevation_gain_m,
            calories: row.hidden_stats.includes("calories")
                ? null
                : row.calories,
            counted: classified ? classified.reasons[index] === null : null,
            reason: classified?.reasons[index] ?? null,
            device_name: row.device_name,
            garmin: row.garmin,
            strava_url: `https://www.strava.com/activities/${row.strava_activity_id}`,
        })),
    };
}
