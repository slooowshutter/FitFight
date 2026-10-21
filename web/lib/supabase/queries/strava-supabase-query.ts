import { createHash } from "node:crypto";
import type { Sql } from "postgres";
import { z } from "zod";
import type { sealAes256Gcm } from "@/lib/crypto/aes-256-gcm";
import { STRAVA_CONNECT_CONSENT_VERSION } from "@/lib/strava/strava-settings";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import {
    fightEffortDistanceSchema,
    fightManualActivitiesSchema,
    fightMetricAggregationSchema,
    fightMetricKeySchema,
} from "@/lib/types/fights/fight-metric";
import {
    stravaConnectionStateSchema,
    stravaDisconnectReasonSchema,
    stravaVisibilitySchema,
    type StravaActivityRemovedReason,
    type StravaConnectionState,
    type StravaDisconnectReason,
    type StravaRateLimit,
    type StravaRecordPayload,
    type StravaRecordType,
    type StravaVisibility,
    type StravaWebhookEvent,
} from "@/lib/types/strava/strava";

type SealedTokens = ReturnType<typeof sealAes256Gcm>;

// TODO: move these row schemas, their types and StravaActivityWrite to web/lib/types/strava/strava.ts,
// which another worker owned during the parallel Strava build.
const stravaConnectionRowSchema = z.object({
    user_id: z.string().uuid(),
    source_id: z.string().uuid().nullable(),
    strava_athlete_id: z.coerce.number().int().positive().nullable(),
    tokens_ciphertext: z.string().nullable(),
    tokens_iv: z.string().nullable(),
    tokens_tag: z.string().nullable(),
    access_token_expires_at: z.date().nullable(),
    granted_scopes: z.array(z.string()),
    connected_at: z.date().nullable(),
    history_page: z.number().int().positive().nullable(),
    history_listed_at: z.date().nullable(),
    profile_refreshed_at: z.date().nullable(),
    last_synced_at: z.date().nullable(),
    disconnected_at: z.date().nullable(),
    disconnect_reason: stravaDisconnectReasonSchema.nullable(),
    revoke_pending: z.boolean(),
    athlete_firstname: z.string().nullable(),
    athlete_lastname: z.string().nullable(),
});

const stravaAppStateSchema = z.object({
    webhook_subscription_id: z.coerce.number().int().positive().nullable(),
    webhook_callback_host: z.string().nullable(),
    read_limit_15m: z.number().int().nullable(),
    read_limit_day: z.number().int().nullable(),
    read_usage_15m: z.number().int().nullable(),
    read_usage_day: z.number().int().nullable(),
    observed_at: z.date().nullable(),
    blocked_until: z.date().nullable(),
});

const stravaWebhookEventRowSchema = z.object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    object_id: z.coerce.number().int().positive(),
    object_type: z.enum(["activity", "athlete"]),
    aspect_type: z.enum(["create", "update", "delete"]),
    updates: z.record(z.unknown()),
    processed_at: z.date().nullable(),
});

const stravaFightWindowRowSchema = z.object({
    fight_id: z.string().uuid(),
    user_id: z.string().uuid(),
    starts_at: z.date(),
    ends_at: z.date(),
});

const stravaActivityReadRowSchema = z.object({
    strava_activity_id: z.coerce.number().int().positive(),
    name: z.string().nullable(),
    sport_type: z.string(),
    start_date: z.date(),
    start_date_local: z.string(),
    distance_m: z.coerce.number(),
    moving_time_s: z.number().int(),
    elapsed_time_s: z.number().int(),
    elevation_gain_m: z.coerce.number(),
    calories: z.coerce.number().nullable(),
    hidden_stats: z.array(z.string()),
    best_efforts: z.record(z.number()),
    manual: z.boolean(),
    flagged: z.boolean(),
    visibility: stravaVisibilitySchema,
    device_name: z.string().nullable(),
    garmin: z.boolean(),
});

const stravaActivityFightRowSchema = z.object({
    metric: fightMetricKeySchema,
    metric_aggregation: fightMetricAggregationSchema,
    sport_types: z.array(z.string()).nullable(),
    effort_distance: fightEffortDistanceSchema.nullable(),
    manual_activities: fightManualActivitiesSchema,
    starts_at: z.date(),
    ends_at: z.date(),
});

export type StravaConnectionRow = z.infer<typeof stravaConnectionRowSchema>;
export type StravaAppState = z.infer<typeof stravaAppStateSchema>;
export type StravaWebhookEventRow = z.infer<typeof stravaWebhookEventRowSchema>;
export type StravaActivityReadRow = z.infer<typeof stravaActivityReadRowSchema>;
export type StravaActivityFightRow = z.infer<
    typeof stravaActivityFightRowSchema
>;

/** One normalized activity, as private.strava_activities stores it. `detail` is null for a list summary. */
export type StravaActivityWrite = {
    strava_activity_id: number;
    name: string | null;
    sport_type: string;
    start_date: string;
    start_date_local: string;
    time_zone: string | null;
    distance_m: number;
    moving_time_s: number;
    elapsed_time_s: number;
    elevation_gain_m: number;
    kilojoules: number | null;
    manual: boolean;
    flagged: boolean;
    trainer: boolean | null;
    commute: boolean | null;
    visibility: StravaVisibility;
    detail: {
        calories: number | null;
        hidden_stats: string[];
        best_efforts: Record<string, number>;
        device_name: string | null;
        garmin: boolean;
    } | null;
};

/**
 * What the Strava Fight guards need about one person: their username for the tester check, whether
 * their tokens are stored with an activity scope, and their Strava source. Null for an unknown or
 * deleted account. Reads no Strava data. A disconnected person still waiting for Strava to confirm
 * the revoke is not connected.
 */
export async function readStravaConnectionState(
    userId: string,
    database: Sql = createDatabaseClient(),
): Promise<StravaConnectionState | null> {
    const [row] = await database`
        select profile.user_id, profile.handle,
            coalesce(connection.tokens_ciphertext is not null and connection.disconnected_at is null, false)
                as connected,
            coalesce(connection.granted_scopes && array['activity:read', 'activity:read_all'], false)
                as activity_scope,
            connection.source_id
        from public.profiles as profile
        left join private.strava_connections as connection on connection.user_id = profile.user_id
        where profile.user_id = ${userId} and profile.deleted_at is null
    `;
    return row ? stravaConnectionStateSchema.parse(row) : null;
}

/**
 * Connections holding tokens, which is what Strava's athlete capacity counts. This is the admin card's
 * "Strava connections N of 10". It reads only access_token_expires_at, the one column besides the
 * timestamps that the production analytics user may select.
 */
export async function countStravaConnections(
    database: Sql = createDatabaseClient(),
): Promise<number> {
    const [row] = await database<{ connected: number }[]>`
        select count(*)::int as connected from private.strava_connections
        where access_token_expires_at is not null
    `;
    return row.connected;
}

export async function readStravaConnection(
    userId: string,
    database: Sql = createDatabaseClient(),
): Promise<StravaConnectionRow | null> {
    const [row] = await database`
        select connection.user_id, connection.source_id, connection.strava_athlete_id,
            connection.tokens_ciphertext, connection.tokens_iv, connection.tokens_tag,
            connection.access_token_expires_at, connection.granted_scopes, connection.connected_at,
            connection.history_page, connection.history_listed_at, connection.profile_refreshed_at,
            connection.last_synced_at, connection.disconnected_at, connection.disconnect_reason,
            connection.revoke_pending, athlete.payload ->> 'firstname' as athlete_firstname,
            athlete.payload ->> 'lastname' as athlete_lastname
        from private.strava_connections as connection
        left join private.strava_records as athlete on athlete.source_id = connection.source_id
            and athlete.record_type = 'athlete' and athlete.record_key = connection.strava_athlete_id::text
            and athlete.superseded_at is null
        where connection.user_id = ${userId}
    `;
    return row ? stravaConnectionRowSchema.parse(row) : null;
}

/** Starts a Strava sign-in. The state is single-use and expires after ten minutes. */
export async function saveStravaState(
    userId: string,
    state: string,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        insert into private.strava_connections (user_id, oauth_state, oauth_state_expires_at)
        values (${userId}, ${state}, now() + interval '10 minutes')
        on conflict (user_id) do update
        set oauth_state = excluded.oauth_state,
            oauth_state_expires_at = excluded.oauth_state_expires_at
    `;
}

/** True when this account started this sign-in less than ten minutes ago. Each state works once. */
export async function claimStravaState(
    userId: string,
    state: string,
    database: Sql = createDatabaseClient(),
): Promise<boolean> {
    const rows = await database`
        update private.strava_connections
        set oauth_state = null, oauth_state_expires_at = null
        where user_id = ${userId} and oauth_state = ${state} and oauth_state_expires_at > now()
        returning id
    `;
    return rows.length === 1;
}

/**
 * Saves a new Strava login and its data source. One Strava athlete belongs to one FitFight account at a
 * time, so an athlete connected elsewhere moves here: the other account is disconnected without a
 * revoke (a revoke would cut this new login too) and keeps every Strava row it already has. Returns
 * this account's source and the accounts that were newly disconnected.
 */
export async function saveStravaConnection(
    userId: string,
    input: {
        athleteId: number;
        tokens: SealedTokens;
        accessTokenExpiresAt: Date;
        scopes: string[];
    },
    database: Sql = createDatabaseClient(),
): Promise<{ sourceId: string; movedFrom: string[] }> {
    return database.begin("read write", async (sql) => {
        const moved = await sql<
            { user_id: string; source_id: string | null; newly: boolean }[]
        >`
            with previous as (
                select id, disconnected_at from private.strava_connections
                where strava_athlete_id = ${input.athleteId} and user_id <> ${userId}
                for update
            )
            update private.strava_connections as connection
            set strava_athlete_id = null, tokens_ciphertext = null, tokens_iv = null, tokens_tag = null,
                access_token_expires_at = null, revoke_pending = false, history_page = null,
                disconnected_at = coalesce(connection.disconnected_at, now()),
                disconnect_reason = coalesce(connection.disconnect_reason, 'moved_to_another_account')
            from previous
            where connection.id = previous.id
            returning connection.user_id, connection.source_id, previous.disconnected_at is null as newly
        `;
        const movedSources = moved.flatMap((row) =>
            row.source_id ? [row.source_id] : [],
        );
        if (movedSources.length > 0) {
            await sql`
                update public.data_sources set status = 'disconnected', revoked_at = coalesce(revoked_at, now())
                where id in ${sql(movedSources)}
            `;
        }
        const [source] = await sql<{ id: string }[]>`
            insert into public.data_sources (
                user_id, provider, source_label, connection_route, capabilities, status, consent_version,
                connected_at
            ) values (
                ${userId}, 'strava', 'Strava', 'oauth', ${sql.array(input.scopes)}::text[], 'healthy',
                ${STRAVA_CONNECT_CONSENT_VERSION}, now()
            )
            on conflict (user_id, provider, connection_route) do update
            set status = 'healthy', revoked_at = null, connected_at = now(), last_error_code = null,
                capabilities = excluded.capabilities, consent_version = excluded.consent_version
            returning id
        `;
        // The same athlete reconnecting keeps a finished history; a new athlete lists from page 1.
        await sql`
            insert into private.strava_connections (
                user_id, source_id, strava_athlete_id, tokens_ciphertext, tokens_iv, tokens_tag,
                access_token_expires_at, granted_scopes, connected_at, history_page
            ) values (
                ${userId}, ${source.id}, ${input.athleteId}, ${input.tokens.ciphertext}, ${input.tokens.iv},
                ${input.tokens.tag}, ${input.accessTokenExpiresAt}, ${sql.array(input.scopes)}::text[], now(), 1
            )
            on conflict (user_id) do update
            set history_page = case
                    when private.strava_connections.strava_athlete_id = excluded.strava_athlete_id
                        and private.strava_connections.history_listed_at is not null then null
                    else 1 end,
                history_listed_at = case
                    when private.strava_connections.strava_athlete_id = excluded.strava_athlete_id
                        then private.strava_connections.history_listed_at end,
                source_id = excluded.source_id, strava_athlete_id = excluded.strava_athlete_id,
                tokens_ciphertext = excluded.tokens_ciphertext, tokens_iv = excluded.tokens_iv,
                tokens_tag = excluded.tokens_tag, access_token_expires_at = excluded.access_token_expires_at,
                granted_scopes = excluded.granted_scopes, connected_at = now(), disconnected_at = null,
                disconnect_reason = null, revoke_pending = false, last_error = null, profile_refreshed_at = null,
                oauth_state = null, oauth_state_expires_at = null
        `;
        return {
            sourceId: source.id,
            movedFrom: moved
                .filter((row) => row.newly)
                .map((row) => row.user_id),
        };
    });
}

/**
 * Runs `use` while holding the connection's row lock, so two syncs never refresh at once and the
 * second reuses the first one's new tokens. `save(null)` forgets the tokens and any pending revoke.
 */
export async function withLockedStravaConnection<T>(
    userId: string,
    use: (
        row: StravaConnectionRow | null,
        save: (
            tokens: SealedTokens | null,
            accessTokenExpiresAt: Date | null,
        ) => Promise<void>,
    ) => Promise<T>,
    database: Sql = createDatabaseClient(),
): Promise<T> {
    // Wrapped, because begin() maps an array result through its own conditional type.
    const { value } = await database.begin("read write", async (sql) => {
        const [row] = await sql`
            select user_id, source_id, strava_athlete_id, tokens_ciphertext, tokens_iv, tokens_tag,
                access_token_expires_at, granted_scopes, connected_at, history_page, history_listed_at,
                profile_refreshed_at, last_synced_at, disconnected_at, disconnect_reason, revoke_pending,
                null::text as athlete_firstname, null::text as athlete_lastname
            from private.strava_connections
            where user_id = ${userId}
            for update
        `;
        return {
            value: await use(
                row ? stravaConnectionRowSchema.parse(row) : null,
                async (tokens, accessTokenExpiresAt) => {
                    await sql`
                    update private.strava_connections
                    set tokens_ciphertext = ${tokens?.ciphertext ?? null}, tokens_iv = ${tokens?.iv ?? null},
                        tokens_tag = ${tokens?.tag ?? null}, access_token_expires_at = ${accessTokenExpiresAt},
                        revoke_pending = revoke_pending and ${tokens !== null}
                    where user_id = ${userId}
                `;
                },
            ),
        };
    });
    return value;
}

/**
 * The database half of a disconnect. Keeps every Strava row. Tokens stay sealed only for a user
 * disconnect, until Strava confirms the revoke. False when the person was not connected.
 */
export async function endStravaConnectionRows(
    userId: string,
    reason: StravaDisconnectReason,
    database: Sql = createDatabaseClient(),
): Promise<boolean> {
    const revoke = reason === "user_disconnect";
    return database.begin("read write", async (sql) => {
        const [row] = await sql<{ source_id: string | null }[]>`
            update private.strava_connections
            set disconnected_at = now(), disconnect_reason = ${reason}, revoke_pending = ${revoke},
                tokens_ciphertext = case when ${revoke} then tokens_ciphertext end,
                tokens_iv = case when ${revoke} then tokens_iv end,
                tokens_tag = case when ${revoke} then tokens_tag end,
                access_token_expires_at = case when ${revoke} then access_token_expires_at end,
                history_page = null, oauth_state = null, oauth_state_expires_at = null, last_error = null
            where user_id = ${userId} and disconnected_at is null and tokens_ciphertext is not null
            returning source_id
        `;
        if (!row) {
            return false;
        }
        if (row.source_id) {
            await sql`
                update public.data_sources set status = 'disconnected', revoked_at = now()
                where id = ${row.source_id}
            `;
        }
        return true;
    });
}

/** People to step this hour, longest-waiting first. Includes disconnects whose revoke is still owed. */
export async function listStravaUsersToStep(
    database: Sql = createDatabaseClient(),
): Promise<string[]> {
    const rows = await database<{ user_id: string }[]>`
        select user_id from private.strava_connections
        where tokens_ciphertext is not null
        order by last_synced_at nulls first
    `;
    return rows.map((row) => row.user_id);
}

/** Records how a step went, on the connection and its data source. The error is a code, never a body. */
export async function saveStravaSyncOutcome(
    userId: string,
    error: string | null,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database.begin("read write", async (sql) => {
        const [row] = await sql<{ source_id: string | null }[]>`
            update private.strava_connections
            set last_synced_at = case when ${error}::text is null then now() else last_synced_at end,
                last_error = ${error}
            where user_id = ${userId}
            returning source_id
        `;
        if (row?.source_id) {
            await sql`
                update public.data_sources
                set last_success_at = case when ${error}::text is null then now() else last_success_at end,
                    last_error_code = ${error}
                where id = ${row.source_id}
            `;
        }
    });
}

/** The next history page to list, or null once an empty page ended the listing. */
export async function saveStravaListing(
    userId: string,
    nextPage: number | null,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        update private.strava_connections
        set history_page = ${nextPage},
            history_listed_at = case when ${nextPage}::int is null then now() else history_listed_at end
        where user_id = ${userId}
    `;
}

/** `refreshed` false marks the profile set stale, so the next step fetches it. */
export async function saveStravaProfileRefreshed(
    userId: string,
    refreshed: boolean,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        update private.strava_connections
        set profile_refreshed_at = case when ${refreshed} then now() end
        where user_id = ${userId}
    `;
}

export async function readStravaAppState(
    database: Sql = createDatabaseClient(),
): Promise<StravaAppState> {
    const [row] = await database`
        select webhook_subscription_id, webhook_callback_host, read_limit_15m, read_limit_day,
            read_usage_15m, read_usage_day, observed_at, blocked_until
        from private.strava_app_state where singleton
    `;
    return stravaAppStateSchema.parse(row);
}

/** Stores the limits and usage from one Strava response's X-RateLimit and X-ReadRateLimit headers. */
export async function saveStravaRateLimits(
    limits: {
        overall: { limit: StravaRateLimit; usage: StravaRateLimit } | null;
        read: { limit: StravaRateLimit; usage: StravaRateLimit } | null;
    },
    database: Sql = createDatabaseClient(),
): Promise<void> {
    const { overall, read } = limits;
    await database`
        update private.strava_app_state
        set overall_limit_15m = coalesce(${overall?.limit.fifteenMinutes ?? null}::int, overall_limit_15m),
            overall_limit_day = coalesce(${overall?.limit.day ?? null}::int, overall_limit_day),
            overall_usage_15m = coalesce(${overall?.usage.fifteenMinutes ?? null}::int, overall_usage_15m),
            overall_usage_day = coalesce(${overall?.usage.day ?? null}::int, overall_usage_day),
            read_limit_15m = coalesce(${read?.limit.fifteenMinutes ?? null}::int, read_limit_15m),
            read_limit_day = coalesce(${read?.limit.day ?? null}::int, read_limit_day),
            read_usage_15m = coalesce(${read?.usage.fifteenMinutes ?? null}::int, read_usage_15m),
            read_usage_day = coalesce(${read?.usage.day ?? null}::int, read_usage_day),
            observed_at = now()
        where singleton
    `;
}

/** After a 429: no Strava read runs before `until`. */
export async function blockStravaReads(
    until: Date,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        update private.strava_app_state
        set blocked_until = greatest(coalesce(blocked_until, ${until}), ${until})
        where singleton
    `;
}

/** The app's one Strava push subscription, or null after deleting it. */
export async function saveStravaSubscription(
    subscription: { id: number; host: string } | null,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        update private.strava_app_state
        set webhook_subscription_id = ${subscription?.id ?? null},
            webhook_callback_host = ${subscription?.host ?? null}
        where singleton
    `;
}

/**
 * Stores scrubbed Strava records, one current row per (type, key). An identical payload only updates
 * fetched_at. A changed payload supersedes the current row, then inserts; a payload that returns to an
 * earlier version clears that row's superseded_at instead. Nothing is ever deleted.
 */
export async function saveStravaRecords(
    userId: string,
    sourceId: string,
    records: {
        record_type: StravaRecordType;
        record_key: string;
        strava_activity_id: number | null;
        payload: StravaRecordPayload;
    }[],
    database: Sql = createDatabaseClient(),
): Promise<void> {
    // One row per key: the last fetch of a key in this batch wins.
    const rows = [
        ...new Map(
            records.map((record) => [
                `${record.record_type}:${record.record_key}`,
                {
                    ...record,
                    payload_hash: createHash("sha256")
                        .update(JSON.stringify(record.payload))
                        .digest("hex"),
                },
            ]),
        ).values(),
    ];
    if (rows.length === 0) {
        return;
    }
    const keys = rows.map(({ record_type, record_key, payload_hash }) => ({
        record_type,
        record_key,
        payload_hash,
    }));
    await database.begin("read write", async (sql) => {
        await sql`select pg_advisory_xact_lock(hashtextextended(${`strava-records:${sourceId}`}, 0))`;
        const unchanged = await sql<
            { record_type: string; record_key: string }[]
        >`
            update private.strava_records as record
            set fetched_at = now()
            from jsonb_to_recordset(${sql.json(keys)}::jsonb) as incoming (
                record_type text, record_key text, payload_hash text
            )
            where record.source_id = ${sourceId} and record.superseded_at is null
                and record.record_type = incoming.record_type and record.record_key = incoming.record_key
                and record.payload_hash = incoming.payload_hash
            returning record.record_type, record.record_key
        `;
        const kept = new Set(
            unchanged.map((row) => `${row.record_type}:${row.record_key}`),
        );
        const changed = rows.filter(
            (row) => !kept.has(`${row.record_type}:${row.record_key}`),
        );
        if (changed.length === 0) {
            return;
        }
        await sql`
            update private.strava_records as record
            set superseded_at = now()
            from jsonb_to_recordset(${sql.json(keys.filter((key) => !kept.has(`${key.record_type}:${key.record_key}`)))}::jsonb)
                as incoming (record_type text, record_key text)
            where record.source_id = ${sourceId} and record.superseded_at is null
                and record.record_type = incoming.record_type and record.record_key = incoming.record_key
        `;
        await sql`
            insert into private.strava_records (
                user_id, source_id, record_type, record_key, strava_activity_id, payload, payload_hash,
                fetched_at
            )
            select ${userId}, ${sourceId}, incoming.record_type, incoming.record_key,
                incoming.strava_activity_id, incoming.payload, incoming.payload_hash, now()
            from jsonb_to_recordset(${sql.json(changed)}::jsonb) as incoming (
                record_type text, record_key text, strava_activity_id bigint, payload jsonb, payload_hash text
            )
            on conflict (source_id, record_type, record_key, payload_hash) do update
            set superseded_at = null, fetched_at = excluded.fetched_at
        `;
    });
}

/**
 * Upserts normalized activities. A list summary leaves the detail-only columns (calories, hidden stats,
 * best efforts, device) as the last detail set them. Any successful fetch proves the activity exists,
 * so it also marks it seen and clears an earlier removal.
 */
export async function saveStravaActivities(
    userId: string,
    sourceId: string,
    activities: StravaActivityWrite[],
    database: Sql = createDatabaseClient(),
): Promise<void> {
    if (activities.length === 0) {
        return;
    }
    const rows = activities.map(({ detail, ...activity }) => ({
        ...activity,
        has_detail: detail !== null,
        calories: detail?.calories ?? null,
        hidden_stats: detail?.hidden_stats ?? [],
        best_efforts: detail?.best_efforts ?? {},
        device_name: detail?.device_name ?? null,
        garmin: detail?.garmin ?? false,
    }));
    await database`
        insert into private.strava_activities (
            user_id, source_id, strava_activity_id, name, sport_type, start_date, start_date_local, time_zone,
            distance_m, moving_time_s, elapsed_time_s, elevation_gain_m, kilojoules, manual, flagged, trainer,
            commute, visibility, calories, hidden_stats, best_efforts, device_name, garmin, summary_fetched_at,
            detail_fetched_at, last_seen_in_list_at
        )
        select ${userId}, ${sourceId}, incoming.strava_activity_id, incoming.name, incoming.sport_type,
            incoming.start_date, incoming.start_date_local, incoming.time_zone, incoming.distance_m,
            incoming.moving_time_s, incoming.elapsed_time_s, incoming.elevation_gain_m, incoming.kilojoules,
            incoming.manual, incoming.flagged, incoming.trainer, incoming.commute, incoming.visibility,
            incoming.calories, coalesce(incoming.hidden_stats, '{}'), incoming.best_efforts,
            incoming.device_name, incoming.garmin, now(), case when incoming.has_detail then now() end, now()
        from jsonb_to_recordset(${database.json(rows)}::jsonb) as incoming (
            strava_activity_id bigint, name text, sport_type text, start_date timestamptz,
            start_date_local timestamp, time_zone text, distance_m numeric, moving_time_s integer,
            elapsed_time_s integer, elevation_gain_m numeric, kilojoules numeric, manual boolean,
            flagged boolean, trainer boolean, commute boolean, visibility text, has_detail boolean,
            calories numeric, hidden_stats text[], best_efforts jsonb, device_name text, garmin boolean
        )
        on conflict (source_id, strava_activity_id) do update
        set name = excluded.name, sport_type = excluded.sport_type, start_date = excluded.start_date,
            start_date_local = excluded.start_date_local, time_zone = excluded.time_zone,
            distance_m = excluded.distance_m, moving_time_s = excluded.moving_time_s,
            elapsed_time_s = excluded.elapsed_time_s, elevation_gain_m = excluded.elevation_gain_m,
            kilojoules = excluded.kilojoules, manual = excluded.manual, flagged = excluded.flagged,
            trainer = excluded.trainer, commute = excluded.commute, visibility = excluded.visibility,
            calories = case when excluded.detail_fetched_at is not null
                then excluded.calories else private.strava_activities.calories end,
            hidden_stats = case when excluded.detail_fetched_at is not null
                then excluded.hidden_stats else private.strava_activities.hidden_stats end,
            best_efforts = case when excluded.detail_fetched_at is not null
                then excluded.best_efforts else private.strava_activities.best_efforts end,
            device_name = case when excluded.detail_fetched_at is not null
                then excluded.device_name else private.strava_activities.device_name end,
            garmin = case when excluded.detail_fetched_at is not null
                then excluded.garmin else private.strava_activities.garmin end,
            summary_fetched_at = now(),
            detail_fetched_at = coalesce(excluded.detail_fetched_at, private.strava_activities.detail_fetched_at),
            last_seen_in_list_at = now(), removed_at = null, removed_reason = null
    `;
}

/** Marks an activity Strava answered 404 for. The row stays. Returns its start, or null if none changed. */
export async function markStravaActivityRemoved(
    userId: string,
    stravaActivityId: number,
    reason: StravaActivityRemovedReason,
    database: Sql = createDatabaseClient(),
): Promise<Date | null> {
    const [row] = await database<{ start_date: Date }[]>`
        update private.strava_activities
        set removed_at = now(), removed_reason = ${reason}
        where user_id = ${userId} and strava_activity_id = ${stravaActivityId} and removed_at is null
        returning start_date
    `;
    return row?.start_date ?? null;
}

/** Stored activities a listing did not return since `since`: the sweep re-fetches each one. */
export async function listStravaActivitiesNotSeenSince(
    userId: string,
    since: Date,
    window: { after: Date; before: Date } | null,
    database: Sql = createDatabaseClient(),
): Promise<number[]> {
    const rows = await database<{ strava_activity_id: string }[]>`
        select strava_activity_id from private.strava_activities
        where user_id = ${userId} and removed_at is null and last_seen_in_list_at < ${since}
            and (${window?.after ?? null}::timestamptz is null or start_date >= ${window?.after ?? null})
            and (${window?.before ?? null}::timestamptz is null or start_date < ${window?.before ?? null})
        order by start_date desc
    `;
    return rows.map((row) => Number(row.strava_activity_id));
}

/**
 * Activities whose detail is missing or old: those inside the person's live and awaiting Strava Fights
 * (refreshed every 6 days), then those from the last `recentDays` days without any detail.
 */
export async function listStravaDetailCandidates(
    userId: string,
    recentDays: number,
    database: Sql = createDatabaseClient(),
): Promise<{ strava_activity_id: number; in_fight: boolean }[]> {
    const rows = await database<
        { strava_activity_id: string; in_fight: boolean }[]
    >`
        with marked as (
            select activity.strava_activity_id, activity.start_date, activity.detail_fetched_at, exists (
                select 1 from public.fight_members as member
                join public.fights as fight on fight.id = member.fight_id
                where member.user_id = activity.user_id and member.state = 'accepted'
                    and fight.metric_source = 'strava' and fight.state in ('live', 'awaiting_final_sync')
                    and activity.start_date >= fight.starts_at and activity.start_date < fight.ends_at
            ) as in_fight
            from private.strava_activities as activity
            where activity.user_id = ${userId} and activity.removed_at is null
        )
        select strava_activity_id, in_fight from marked
        where (in_fight and (detail_fetched_at is null or detail_fetched_at < now() - interval '6 days'))
            or (detail_fetched_at is null and start_date >= now() - ${recentDays} * interval '1 day')
        order by in_fight desc, start_date desc
        limit 100
    `;
    return rows.map((row) => ({
        strava_activity_id: Number(row.strava_activity_id),
        in_fight: row.in_fight,
    }));
}

/**
 * Detailed, non-manual activities from the last `recentDays` days or inside a live or awaiting Strava
 * Fight that still miss their zones or streams.
 */
export async function listStravaStreamCandidates(
    userId: string,
    recentDays: number,
    database: Sql = createDatabaseClient(),
): Promise<{ strava_activity_id: number; zones: boolean; streams: boolean }[]> {
    const rows = await database<
        { strava_activity_id: string; zones: boolean; streams: boolean }[]
    >`
        select activity.strava_activity_id,
            activity.zones_fetched_at is null and not activity.zones_unavailable as zones,
            activity.streams_fetched_at is null as streams
        from private.strava_activities as activity
        where activity.user_id = ${userId} and activity.removed_at is null and not activity.manual
            and activity.detail_fetched_at is not null
            and ((activity.zones_fetched_at is null and not activity.zones_unavailable)
                or activity.streams_fetched_at is null)
            and (activity.start_date >= now() - ${recentDays} * interval '1 day' or exists (
                select 1 from public.fight_members as member
                join public.fights as fight on fight.id = member.fight_id
                where member.user_id = activity.user_id and member.state = 'accepted'
                    and fight.metric_source = 'strava' and fight.state in ('live', 'awaiting_final_sync')
                    and activity.start_date >= fight.starts_at and activity.start_date < fight.ends_at
            ))
        order by activity.start_date desc
        limit 50
    `;
    return rows.map((row) => ({
        ...row,
        strava_activity_id: Number(row.strava_activity_id),
    }));
}

/** Records that an activity's zones (or their absence, for example without a Strava subscription) and streams were read. */
export async function saveStravaActivityExtras(
    userId: string,
    stravaActivityId: number,
    extras: { zones: "fetched" | "unavailable" | null; streams: boolean },
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        update private.strava_activities
        set zones_fetched_at = case when ${extras.zones}::text is not null then now() else zones_fetched_at end,
            zones_unavailable = zones_unavailable or ${extras.zones === "unavailable"},
            streams_fetched_at = case when ${extras.streams} then now() else streams_fetched_at end
        where user_id = ${userId} and strava_activity_id = ${stravaActivityId}
    `;
}

/**
 * Stores a push event for a connected athlete under the app's subscription, unless the same object and
 * aspect arrived in the last 10 minutes or this exact event was stored. Null when dropped: nothing is
 * stored for an unknown subscription, an unknown or disconnected owner, or a repeat.
 */
export async function insertStravaWebhookEvent(
    event: StravaWebhookEvent,
    database: Sql = createDatabaseClient(),
): Promise<{ id: string; user_id: string } | null> {
    const payloadHash = createHash("sha256")
        .update(JSON.stringify(event))
        .digest("hex");
    const [row] = await database<{ id: string; user_id: string }[]>`
        insert into private.strava_webhook_events (
            user_id, subscription_id, owner_id, object_id, object_type, aspect_type, updates, event_time,
            payload_hash
        )
        select connection.user_id, ${event.subscription_id}, ${event.owner_id}, ${event.object_id},
            ${event.object_type}, ${event.aspect_type}, ${database.json(event.updates)}::jsonb,
            to_timestamp(${event.event_time}), ${payloadHash}
        from private.strava_connections as connection
        join private.strava_app_state as app on app.singleton
            and app.webhook_subscription_id = ${event.subscription_id}
        where connection.strava_athlete_id = ${event.owner_id}
            and connection.tokens_ciphertext is not null and connection.disconnected_at is null
            and not exists (
                select 1 from private.strava_webhook_events as recent
                where recent.object_id = ${event.object_id} and recent.aspect_type = ${event.aspect_type}
                    and recent.created_at > now() - interval '10 minutes'
            )
        on conflict (payload_hash) do nothing
        returning id, user_id
    `;
    return row ?? null;
}

export async function readStravaWebhookEvent(
    eventId: string,
    database: Sql = createDatabaseClient(),
): Promise<StravaWebhookEventRow | null> {
    const [row] = await database`
        select id, user_id, object_id, object_type, aspect_type, updates, processed_at
        from private.strava_webhook_events where id = ${eventId}
    `;
    return row ? stravaWebhookEventRowSchema.parse(row) : null;
}

export async function finishStravaWebhookEvent(
    eventId: string,
    outcome: string,
    database: Sql = createDatabaseClient(),
): Promise<void> {
    await database`
        update private.strava_webhook_events set processed_at = now(), outcome = ${outcome}
        where id = ${eventId}
    `;
}

/** Events the webhook stored but did not finish, oldest first, once their own run had time to end. */
export async function listPendingStravaWebhookEvents(
    database: Sql = createDatabaseClient(),
): Promise<string[]> {
    const rows = await database<{ id: string }[]>`
        select id from private.strava_webhook_events
        where processed_at is null and created_at < now() - interval '5 minutes'
        order by created_at
        limit 200
    `;
    return rows.map((row) => row.id);
}

/**
 * Accepted members of awaiting Strava Fights, and of live ones when `includeLive`, who are connected:
 * the per-Fight relist lists each one's activities over the Fight window.
 */
export async function listStravaFightRelists(
    includeLive: boolean,
    database: Sql = createDatabaseClient(),
): Promise<z.infer<typeof stravaFightWindowRowSchema>[]> {
    const rows = await database`
        select fight.id as fight_id, member.user_id, fight.starts_at, fight.ends_at
        from public.fights as fight
        join public.fight_members as member on member.fight_id = fight.id and member.state = 'accepted'
        join private.strava_connections as connection on connection.user_id = member.user_id
            and connection.tokens_ciphertext is not null and connection.disconnected_at is null
        where fight.metric_source = 'strava'
            and (fight.state = 'awaiting_final_sync' or (${includeLive} and fight.state = 'live'))
        order by fight.state desc, fight.ends_at, fight.id
    `;
    return stravaFightWindowRowSchema.array().parse(rows);
}

/** A Strava Fight's metric and window, when the caller is one of its members (any state). */
export async function readStravaActivitiesFight(
    fightId: string,
    userId: string,
    database: Sql = createDatabaseClient(),
): Promise<StravaActivityFightRow | null> {
    const [row] = await database`
        select fight.metric, fight.metric_aggregation, fight.sport_types, fight.effort_distance,
            fight.manual_activities, fight.starts_at, fight.ends_at
        from public.fights as fight
        join public.fight_members as member on member.fight_id = fight.id and member.user_id = ${userId}
        where fight.id = ${fightId} and fight.metric_source = 'strava'
    `;
    return row ? stravaActivityFightRowSchema.parse(row) : null;
}

/** The owner's own stored activities that start in [from, to), newest first. Removed ones are left out. */
export async function listStravaActivities(
    userId: string,
    from: Date,
    to: Date,
    database: Sql = createDatabaseClient(),
): Promise<StravaActivityReadRow[]> {
    const rows = await database`
        select strava_activity_id, name, sport_type, start_date,
            to_char(start_date_local, 'YYYY-MM-DD"T"HH24:MI:SS') as start_date_local, distance_m,
            moving_time_s, elapsed_time_s, elevation_gain_m, calories, hidden_stats, best_efforts, manual,
            flagged, visibility, device_name, garmin
        from private.strava_activities
        where user_id = ${userId} and removed_at is null and start_date >= ${from} and start_date < ${to}
        order by start_date desc, strava_activity_id desc
        limit 500
    `;
    return stravaActivityReadRowSchema.array().parse(rows);
}
