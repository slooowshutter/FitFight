import type { Sql } from "postgres";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    stravaConnectionStateSchema,
    type StravaConnectionState,
} from "@/lib/types/strava/strava";

/**
 * What the Strava Fight guards need about one person: their username for the tester check, whether
 * their tokens are stored with an activity scope, and their Strava source. Null for an unknown or
 * deleted account. Reads no Strava data.
 */
export async function readStravaConnectionState(
    userId: string,
    database: Sql = createDatabaseClient(),
): Promise<StravaConnectionState | null> {
    const [row] = await database`
        select profile.user_id, profile.handle,
            connection.tokens_ciphertext is not null as connected,
            coalesce(connection.granted_scopes && array['activity:read', 'activity:read_all'], false)
                as activity_scope,
            connection.source_id
        from public.profiles as profile
        left join private.strava_connections as connection on connection.user_id = profile.user_id
        where profile.user_id = ${userId} and profile.deleted_at is null
    `;
    return row ? stravaConnectionStateSchema.parse(row) : null;
}
