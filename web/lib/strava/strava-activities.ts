import { FIGHT_METRIC_UNITS } from "@/lib/domain/fights/fight-metrics";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { scoreStravaActivities } from "@/lib/scoring/strava-score";
import {
    listStravaActivities,
    readStravaActivitiesFight,
} from "@/lib/supabase/queries/strava-supabase-query";
import type { StravaScoreFightRow } from "@/lib/types/fights/strava-score";
import type {
    StravaActivitiesQuery,
    StravaActivitiesResponse,
    StravaActivityReadRow,
    StravaActivityReason,
} from "@/lib/types/strava/strava";

const DAY_MS = 86_400_000;

/**
 * Whether each activity counts in a Strava Fight, and the caller's Fight value, with the standings'
 * own scorer, so this list and the standings always agree. The total is null when nothing counts.
 * Values are in the Fight's base unit.
 */
export function classifyStravaFightActivities(
    fight: StravaScoreFightRow,
    activities: StravaActivityReadRow[],
    now: Date,
): { total: number | null; reasons: (StravaActivityReason | null)[] } {
    const score = scoreStravaActivities(fight, activities, now);
    const reasons = activities.map(
        (activity) => score.reasons.get(activity.strava_activity_id) ?? null,
    );
    return { total: reasons.includes(null) ? score.value : null, reasons };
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
        ? classifyStravaFightActivities(fight, rows, now)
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
