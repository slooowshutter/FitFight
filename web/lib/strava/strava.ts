import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { openAes256Gcm, sealAes256Gcm } from "@/lib/crypto/aes-256-gcm";
import { STRAVA_BEST_EFFORT_NAMES } from "@/lib/domain/fights/fight-metrics";
import { ApiError, ERROR_CODES } from "@/lib/http";
import {
    STRAVA_API,
    STRAVA_CLIENT_ID,
    STRAVA_HIDDEN_STAT_METRICS_ENABLED,
    STRAVA_MAX_CONNECTED,
    STRAVA_OAUTH,
    STRAVA_SCOPES,
    STRAVA_TESTER_HANDLES,
    stravaHandleMayConnect,
    stravaSettings,
} from "@/lib/strava/strava-settings";
import {
    stravaMemberDisconnected,
    stravaMemberReconnected,
} from "@/lib/supabase/queries/strava-fights-supabase-query";
import {
    blockStravaReads,
    claimStravaState,
    countStravaConnections,
    endStravaConnectionRows,
    readStravaAppState,
    readStravaConnection,
    readStravaConnectionState,
    saveStravaConnection,
    saveStravaRateLimits,
    saveStravaRecords,
    saveStravaState,
    saveStravaSyncOutcome,
    withLockedStravaConnection,
} from "@/lib/supabase/queries/strava-supabase-query";
import type { JsonValue } from "@/lib/types/activity/activity-pipeline";
import { fightEffortDistanceValues } from "@/lib/types/fights/fight-metric";
import {
    stravaAthleteSchema,
    stravaEnvironmentSchema,
    stravaFaultSchema,
    stravaRateLimitHeaderSchema,
    stravaTokenExchangeResponseSchema,
    stravaTokenRefreshResponseSchema,
    stravaTokensSchema,
    type StravaActivity,
    type StravaActivityWrite,
    type StravaAppState,
    type StravaConnection,
    type StravaDisconnectReason,
    type StravaEnvironment,
    type StravaFinishRequest,
    type StravaRecordPayload,
    type StravaTokenRefreshResponse,
} from "@/lib/types/strava/strava";

// ═══ SECRETS AND THE CONNECT GATE ═══

/** Strava's secrets, parsed once per call as whoopEnvironment() does. Null on a server without them. */
export function stravaEnvironmentIfSet(): StravaEnvironment | null {
    const parsed = stravaEnvironmentSchema.safeParse({
        clientSecret: process.env.STRAVA_CLIENT_SECRET,
        tokenEncryptionKey: process.env.STRAVA_TOKEN_ENCRYPTION_KEY,
        webhookSecret: process.env.STRAVA_WEBHOOK_SECRET,
    });
    return parsed.success ? parsed.data : null;
}

/** Strava's secrets. A server without them answers 500 config. */
export function stravaEnvironment(): StravaEnvironment {
    const environment = stravaEnvironmentIfSet();
    if (!environment) {
        throw new ApiError(
            500,
            ERROR_CODES.config,
            "Strava server credentials are missing",
        );
    }
    return environment;
}

/** Who may connect on this server now. Tests pass their own testers, client id and capacity. */
export function stravaGate() {
    return {
        settings: stravaSettings(),
        testers: STRAVA_TESTER_HANDLES,
        clientId: STRAVA_CLIENT_ID,
        capacity: STRAVA_MAX_CONNECTED,
    };
}

/** Constant-time comparison for the webhook path segment and Strava's verify_token. */
export function stravaSecretMatches(received: string, secret: string): boolean {
    return timingSafeEqual(
        createHash("sha256").update(received).digest(),
        createHash("sha256").update(secret).digest(),
    );
}

// ═══ PARSING STRAVA RESPONSES ═══

/** The scopes the athlete granted: the callback's list plus the token response's, deduplicated. */
export function stravaGrantedScopes(
    ...lists: (string | undefined)[]
): string[] {
    const scopes = lists.flatMap((list) =>
        (list ?? "").split(/[\s,]+/).map((scope) => scope.trim().toLowerCase()),
    );
    return [
        ...new Set(
            scopes.filter((scope) => /^[a-z_]+(?::[a-z_]+)?$/.test(scope)),
        ),
    ];
}

/**
 * Classifies a failed POST /oauth/token. "refused": Strava no longer accepts this refresh token or code
 * (the athlete removed FitFight, or the code expired). "full": the app's athlete capacity is used up.
 * Null for anything else, such as a wrong client secret, so the caller throws and a configuration
 * mistake never signs everyone out.
 */
export function stravaTokenFault(
    status: number,
    body: unknown,
    grantType: "authorization_code" | "refresh_token",
): "refused" | "full" | null {
    const fault = stravaFaultSchema.safeParse(body);
    if (!fault.success) {
        return null;
    }
    const words = [
        fault.data.message,
        ...fault.data.errors.flatMap((error) => [error.resource, error.code]),
    ];
    if (
        grantType === "authorization_code" &&
        words.some((word) => word && /limit of connected athletes/i.test(word))
    ) {
        return "full";
    }
    if (status !== 400 && status !== 401) {
        return null;
    }
    const [field, resource] =
        grantType === "refresh_token"
            ? ["refresh_token", "RefreshToken"]
            : ["code", "AuthorizationCode"];
    return fault.data.errors.some(
        (error) => error.field === field || error.resource === resource,
    )
        ? "refused"
        : null;
}

/** The IANA name in Strava's "(GMT-08:00) America/Los_Angeles", or null when it is not a known zone. */
export function stravaTimeZone(
    value: string | null | undefined,
): string | null {
    const name = value?.replace(/^\s*\(GMT[^)]*\)\s*/, "").trim();
    if (!name) {
        return null;
    }
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: name });
        return name;
    } catch {
        return null;
    }
}

/** Never stored, at any depth: maps and GPS, home location, and other athletes who gave kudos. */
const STRAVA_SCRUBBED_KEYS = new Set([
    "map",
    "polyline",
    "summary_polyline",
    "waypoints",
    "start_latitude",
    "start_longitude",
    "city",
    "state",
    "country",
    "location_city",
    "location_state",
    "location_country",
    "highlighted_kudosers",
]);

/**
 * Removes GPS, home location and other athletes from a Strava payload at any depth, before hashing and
 * before storing. Keys come out sorted, so one payload always hashes the same.
 */
export function scrubStravaPayload(value: unknown): JsonValue {
    if (Array.isArray(value)) {
        return value.map(scrubStravaPayload);
    }
    if (value !== null && typeof value === "object") {
        return Object.fromEntries(
            Object.entries(value)
                .filter(
                    ([key]) =>
                        !STRAVA_SCRUBBED_KEYS.has(key) &&
                        !key.toLowerCase().endsWith("latlng"),
                )
                .sort(([left], [right]) =>
                    left < right ? -1 : left > right ? 1 : 0,
                )
                .map(([key, item]) => [key, scrubStravaPayload(item)]),
        );
    }
    if (
        typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "boolean"
    ) {
        return value;
    }
    return null;
}

/** A scrubbed Strava object or list, ready for private.strava_records. */
export function stravaRecordPayload(value: unknown): StravaRecordPayload {
    const payload = scrubStravaPayload(value);
    if (payload === null || typeof payload !== "object") {
        throw new ApiError(
            502,
            ERROR_CODES.internal,
            "Strava sent an unexpected record",
        );
    }
    return payload;
}

/**
 * The normalized row for one activity. `payload` is the scrubbed payload, read for the stats the
 * athlete hid; `detail` is true for GET /activities/{id}, which alone carries calories, best efforts
 * and the device.
 */
export function stravaActivityWrite(
    activity: StravaActivity,
    payload: StravaRecordPayload,
    detail: boolean,
): StravaActivityWrite {
    const stats = Array.isArray(payload) ? null : payload.stats_visibility;
    const bestEfforts: Record<string, number> = {};
    for (const distance of fightEffortDistanceValues) {
        const times = (activity.best_efforts ?? [])
            .filter(
                (effort) => effort.name === STRAVA_BEST_EFFORT_NAMES[distance],
            )
            .map((effort) => effort.elapsed_time);
        if (times.length > 0) {
            bestEfforts[distance] = Math.min(...times);
        }
    }
    return {
        strava_activity_id: activity.id,
        name: activity.name ?? null,
        sport_type: activity.sport_type,
        start_date: activity.start_date,
        // Strava writes the local wall-clock time with a "Z" it does not mean.
        start_date_local: activity.start_date_local.replace(/Z$/, ""),
        time_zone: stravaTimeZone(activity.timezone),
        distance_m: activity.distance,
        moving_time_s: activity.moving_time,
        elapsed_time_s: activity.elapsed_time,
        elevation_gain_m: activity.total_elevation_gain,
        kilojoules: activity.kilojoules ?? null,
        manual: activity.manual,
        flagged: activity.flagged,
        trainer: activity.trainer ?? null,
        commute: activity.commute ?? null,
        visibility:
            activity.visibility ?? (activity.private ? "only_me" : "everyone"),
        detail: detail
            ? {
                  calories: activity.calories ?? null,
                  // NOTE: which keys mark a hidden stat is checked with the first live connection (plan P.5).
                  hidden_stats: Array.isArray(stats)
                      ? stats.flatMap((stat) =>
                            stat !== null &&
                            typeof stat === "object" &&
                            !Array.isArray(stat) &&
                            stat.visibility === "only_me" &&
                            typeof stat.type === "string"
                                ? [stat.type]
                                : [],
                        )
                      : [],
                  best_efforts: bestEfforts,
                  device_name: activity.device_name ?? null,
                  garmin: /^garmin/i.test(activity.device_name ?? ""),
              }
            : null,
    };
}

// ═══ REQUEST LIMITS ═══

/** Limit and usage pairs from one response. Read limits fall back to the overall ones. */
export function stravaRateLimits(headers: Headers) {
    const pair = (prefix: string) => {
        const limit = stravaRateLimitHeaderSchema.safeParse(
            headers.get(`${prefix}-Limit`),
        );
        const usage = stravaRateLimitHeaderSchema.safeParse(
            headers.get(`${prefix}-Usage`),
        );
        return limit.success && usage.success
            ? { limit: limit.data, usage: usage.data }
            : null;
    };
    const overall = pair("X-RateLimit");
    return { overall, read: pair("X-ReadRateLimit") ?? overall };
}

/**
 * Share of the read limits (15 minutes, day) each tier may use. Tier 1 (deletions and deauthorizations)
 * runs until a 429 blocks reads; tier 2 is live Fights and webhook detail; tier 3 the daily relist and
 * new-activity detail; tier 4 the profile set, zones, streams and first history.
 */
const STRAVA_TIER_SHARES = {
    1: null,
    2: [0.95, 0.95],
    3: [0.8, 0.85],
    4: [0.6, 0.7],
} as const;

/**
 * Whether a read of this tier may run now. Strava resets the 15-minute window on the quarter hour and
 * the daily one at 00:00 UTC, so usage observed in an earlier window counts as zero. Until Strava has
 * sent limits, it assumes 100 reads per 15 minutes and 1,000 a day.
 */
export function stravaReadAllowed(
    tier: 1 | 2 | 3 | 4,
    state: Pick<
        StravaAppState,
        | "read_limit_15m"
        | "read_limit_day"
        | "read_usage_15m"
        | "read_usage_day"
        | "observed_at"
        | "blocked_until"
    >,
    now: Date,
): boolean {
    if (state.blocked_until && state.blocked_until > now) {
        return false;
    }
    const shares = STRAVA_TIER_SHARES[tier];
    if (!shares) {
        return true;
    }
    const observed = state.observed_at;
    const quarter = (date: Date) => Math.floor(date.getTime() / 900_000);
    const usage15m =
        observed && quarter(observed) === quarter(now)
            ? (state.read_usage_15m ?? 0)
            : 0;
    const usageDay =
        observed &&
        observed.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)
            ? (state.read_usage_day ?? 0)
            : 0;
    return (
        usage15m < shares[0] * (state.read_limit_15m ?? 100) &&
        usageDay < shares[1] * (state.read_limit_day ?? 1000)
    );
}

/** After a 429: the next quarter hour, or 00:00 UTC when a daily limit is spent. */
export function stravaBlockedUntil(
    now: Date,
    limits: ReturnType<typeof stravaRateLimits>,
): Date {
    if (
        [limits.overall, limits.read].some(
            (pair) => pair !== null && pair.usage.day >= pair.limit.day,
        )
    ) {
        const midnight = new Date(now);
        midnight.setUTCHours(24, 0, 0, 0);
        return midnight;
    }
    return new Date((Math.floor(now.getTime() / 900_000) + 1) * 900_000);
}

// ═══ OAUTH AND TOKENS ═══

function sealStravaTokens(tokens: StravaTokenRefreshResponse) {
    return sealAes256Gcm(
        JSON.stringify({
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
        }),
        stravaEnvironment().tokenEncryptionKey,
    );
}

function openStravaTokens(sealed: {
    ciphertext: string;
    iv: string;
    tag: string;
}) {
    return stravaTokensSchema.parse(
        JSON.parse(
            openAes256Gcm(sealed, stravaEnvironment().tokenEncryptionKey),
        ),
    );
}

/** POST /oauth/token. A refusal or a full app comes back as a fault; anything else unexpected throws. */
async function postStravaToken(
    grant:
        | { grant_type: "authorization_code"; code: string }
        | { grant_type: "refresh_token"; refresh_token: string },
): Promise<
    { ok: true; body: unknown } | { ok: false; fault: "refused" | "full" }
> {
    const response = await fetch(`${STRAVA_OAUTH}/token`, {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: String(STRAVA_CLIENT_ID),
            client_secret: stravaEnvironment().clientSecret,
            ...grant,
        }),
    });
    // An error body that is not JSON is classified like any other unknown failure below.
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) {
        return { ok: true, body };
    }
    const fault = stravaTokenFault(response.status, body, grant.grant_type);
    if (!fault) {
        throw new ApiError(
            502,
            ERROR_CODES.internal,
            `Strava token request returned ${response.status}`,
            {
                upstream: { status: response.status },
            },
        );
    }
    return { ok: false, fault };
}

/** Starts a Strava sign-in for a tester while the app has room. Returns Strava's authorize URL. */
export async function startStravaConnection(
    userId: string,
    gate = stravaGate(),
): Promise<string> {
    const [state, connection, connected] = await Promise.all([
        readStravaConnectionState(userId),
        readStravaConnection(userId),
        countStravaConnections(),
    ]);
    if (
        !state ||
        !stravaHandleMayConnect(
            state.handle,
            gate.settings,
            gate.testers,
            gate.clientId,
        )
    ) {
        throw new ApiError(
            403,
            ERROR_CODES.strava_unavailable,
            "Strava is in a small test right now.",
        );
    }
    // Fails before the person leaves for Strava when this server lacks the secrets /strava/finish needs.
    stravaEnvironment();
    if (!connection?.tokens_ciphertext && connected >= gate.capacity) {
        throw new ApiError(
            409,
            ERROR_CODES.strava_full,
            "The Strava test is full right now. Try again later.",
        );
    }
    // 32 random bytes make the 43 URL-safe characters /strava/finish expects back.
    const oauthState = randomBytes(32).toString("base64url");
    await saveStravaState(userId, oauthState);
    const url = new URL(`${STRAVA_OAUTH}/mobile/authorize`);
    url.search = new URLSearchParams({
        client_id: String(gate.clientId),
        redirect_uri: `${gate.settings.origin}/api/strava/callback`,
        response_type: "code",
        approval_prompt: "auto",
        scope: STRAVA_SCOPES,
        state: oauthState,
    }).toString();
    return url.toString();
}

/**
 * Finishes the sign-in Strava redirected back with: exchanges the code and saves the login on the
 * account that started it. A Strava athlete connected on another account moves here. Running Fights
 * that a disconnect stopped count this person again.
 */
export async function finishStravaConnection(
    userId: string,
    input: StravaFinishRequest,
): Promise<void> {
    // NOTE: the state must belong to the signed-in caller. Otherwise someone could send their own
    // sign-in link to a friend and receive the friend's Strava data on their account.
    if (!(await claimStravaState(userId, input.state))) {
        throw new ApiError(
            409,
            ERROR_CODES.conflict,
            "This Strava sign-in expired. Try again.",
        );
    }
    const exchanged = await postStravaToken({
        grant_type: "authorization_code",
        code: input.code,
    });
    if (!exchanged.ok) {
        throw exchanged.fault === "full"
            ? new ApiError(
                  409,
                  ERROR_CODES.strava_full,
                  "The Strava test is full right now. Try again later.",
              )
            : new ApiError(
                  409,
                  ERROR_CODES.conflict,
                  "Strava refused the sign-in. Try again.",
              );
    }
    const tokens = stravaTokenExchangeResponseSchema
        .extend({ athlete: stravaAthleteSchema.passthrough() })
        .parse(exchanged.body);
    const { sourceId, movedFrom } = await saveStravaConnection(userId, {
        athleteId: tokens.athlete.id,
        tokens: sealStravaTokens(tokens),
        accessTokenExpiresAt: new Date(tokens.expires_at * 1000),
        scopes: stravaGrantedScopes(input.scope, tokens.scope),
    });
    await saveStravaRecords(userId, sourceId, [
        {
            record_type: "athlete",
            record_key: String(tokens.athlete.id),
            strava_activity_id: null,
            payload: stravaRecordPayload(tokens.athlete),
        },
    ]);
    for (const movedUserId of movedFrom) {
        await stravaMemberDisconnected(movedUserId);
    }
    await stravaMemberReconnected(userId);
}

/**
 * The person's access token, refreshed under the row lock when under 15 minutes remain (or always with
 * `force`, after a 401). Strava refusing the refresh token ends the connection with `refusedReason`
 * and returns null; any other failure throws.
 */
export async function stravaAccessToken(
    userId: string,
    force = false,
    refusedReason: StravaDisconnectReason = "refresh_refused",
): Promise<string | null> {
    const accessToken = await withLockedStravaConnection(
        userId,
        async (row, save) => {
            if (
                !row?.tokens_ciphertext ||
                !row.tokens_iv ||
                !row.tokens_tag ||
                !row.access_token_expires_at ||
                row.disconnected_at
            ) {
                throw new ApiError(
                    409,
                    ERROR_CODES.conflict,
                    "Strava is not connected",
                );
            }
            const stored = openStravaTokens({
                ciphertext: row.tokens_ciphertext,
                iv: row.tokens_iv,
                tag: row.tokens_tag,
            });
            if (
                !force &&
                row.access_token_expires_at.getTime() > Date.now() + 15 * 60_000
            ) {
                return stored.access_token;
            }
            const refreshed = await postStravaToken({
                grant_type: "refresh_token",
                refresh_token: stored.refresh_token,
            });
            if (!refreshed.ok) {
                return null;
            }
            const tokens = stravaTokenRefreshResponseSchema.parse(
                refreshed.body,
            );
            // Saved inside the lock before use: Strava may stop honoring the old refresh token.
            await save(
                sealStravaTokens(tokens),
                new Date(tokens.expires_at * 1000),
            );
            return tokens.access_token;
        },
    );
    if (accessToken === null) {
        await endStravaConnection(userId, refusedReason);
    }
    return accessToken;
}

/** A connected person's sync context, or null when not connected (or Strava just refused the refresh). */
export async function stravaSession(userId: string) {
    const connection = await readStravaConnection(userId);
    if (
        !connection?.tokens_ciphertext ||
        connection.disconnected_at ||
        !connection.source_id ||
        !connection.strava_athlete_id
    ) {
        return null;
    }
    const accessToken = await stravaAccessToken(userId);
    if (!accessToken) {
        return null;
    }
    return {
        userId,
        sourceId: connection.source_id,
        athleteId: connection.strava_athlete_id,
        accessToken,
        activitiesAllowed: connection.granted_scopes.some(
            (scope) =>
                scope === "activity:read" || scope === "activity:read_all",
        ),
        profileReadAll: connection.granted_scopes.includes("profile:read_all"),
        connection,
    };
}

/**
 * GET from Strava's API within the tier's share of the read limits. Stores the limit headers after
 * every call. A 429 blocks reads until the next window and throws `rate_limited`, with no sleep. A 401
 * refreshes the token once and retries. Statuses in `missing` (404 by default) return null.
 */
export async function stravaGet(
    session: { userId: string; accessToken: string },
    path: string,
    tier: 1 | 2 | 3 | 4,
    missing: readonly number[] = [404],
): Promise<unknown> {
    if (!stravaReadAllowed(tier, await readStravaAppState(), new Date())) {
        throw new ApiError(
            429,
            ERROR_CODES.rate_limited,
            "Strava reads are paused for now",
        );
    }
    for (let attempt = 1; ; attempt += 1) {
        const response = await fetch(`${STRAVA_API}${path}`, {
            signal: AbortSignal.timeout(30_000),
            headers: { Authorization: `Bearer ${session.accessToken}` },
        });
        const limits = stravaRateLimits(response.headers);
        if (limits.overall || limits.read) {
            await saveStravaRateLimits(limits);
        }
        if (response.status === 429) {
            await blockStravaReads(stravaBlockedUntil(new Date(), limits));
            throw new ApiError(
                429,
                ERROR_CODES.rate_limited,
                "Strava reads are paused for now",
                {
                    upstream: { status: 429 },
                },
            );
        }
        if (response.status === 401 && attempt === 1) {
            const accessToken = await stravaAccessToken(session.userId, true);
            if (!accessToken) {
                throw new ApiError(
                    409,
                    ERROR_CODES.conflict,
                    "Strava access was revoked",
                );
            }
            session.accessToken = accessToken;
            continue;
        }
        if (missing.includes(response.status)) {
            return null;
        }
        if (!response.ok) {
            throw new ApiError(
                502,
                ERROR_CODES.internal,
                `Strava returned ${response.status}`,
                {
                    upstream: { status: response.status },
                },
            );
        }
        return response.json();
    }
}

// ═══ DISCONNECT ═══

/**
 * Ends a connection (in app, deauthorized on Strava, refused refresh, or moved to another account).
 * Keeps every Strava row; the person's live and awaiting Strava Fights show them disconnected. After a
 * user disconnect the tokens stay sealed until revokeStravaAccess succeeds.
 */
export async function endStravaConnection(
    userId: string,
    reason: StravaDisconnectReason,
): Promise<void> {
    if (await endStravaConnectionRows(userId, reason)) {
        await stravaMemberDisconnected(userId);
    }
}

/**
 * Tells Strava to remove FitFight from the athlete's apps after a user disconnect, then forgets the
 * tokens. False when Strava did not confirm; the hourly tick tries again.
 */
export async function revokeStravaAccess(userId: string): Promise<boolean> {
    const revoked = await withLockedStravaConnection(
        userId,
        async (row, save) => {
            if (
                !row?.revoke_pending ||
                !row.tokens_ciphertext ||
                !row.tokens_iv ||
                !row.tokens_tag ||
                !row.access_token_expires_at
            ) {
                return true;
            }
            const stored = openStravaTokens({
                ciphertext: row.tokens_ciphertext,
                iv: row.tokens_iv,
                tag: row.tokens_tag,
            });
            let accessToken = stored.access_token;
            if (row.access_token_expires_at.getTime() <= Date.now() + 60_000) {
                const refreshed = await postStravaToken({
                    grant_type: "refresh_token",
                    refresh_token: stored.refresh_token,
                });
                if (!refreshed.ok) {
                    // Strava already refuses this login, so FitFight is no longer authorized.
                    await save(null, null);
                    return true;
                }
                const tokens = stravaTokenRefreshResponseSchema.parse(
                    refreshed.body,
                );
                await save(
                    sealStravaTokens(tokens),
                    new Date(tokens.expires_at * 1000),
                );
                accessToken = tokens.access_token;
            }
            const response = await fetch(`${STRAVA_OAUTH}/deauthorize`, {
                method: "POST",
                signal: AbortSignal.timeout(30_000),
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                body: new URLSearchParams({ access_token: accessToken }),
            });
            // A 401 means the token no longer works: Strava already removed FitFight.
            if (!response.ok && response.status !== 401) {
                return false;
            }
            await save(null, null);
            return true;
        },
    );
    if (!revoked) {
        await saveStravaSyncOutcome(userId, "revoke_failed");
    }
    return revoked;
}

// ═══ THE CONNECTION RESPONSE ═══

/** GET /api/v1/strava/connection, and the body of /strava/finish and /strava/disconnect. */
export async function readStravaConnectionResponse(
    userId: string,
    gate = stravaGate(),
): Promise<StravaConnection> {
    const [state, connection, connected] = await Promise.all([
        readStravaConnectionState(userId),
        readStravaConnection(userId),
        countStravaConnections(),
    ]);
    if (!state) {
        throw new ApiError(
            401,
            ERROR_CODES.profile_missing,
            "Invalid or deleted account",
        );
    }
    const holdsTokens = Boolean(connection?.tokens_ciphertext);
    const live = holdsTokens && !connection?.disconnected_at;
    const scopes = live ? (connection?.granted_scopes ?? []) : [];
    const athleteId = connection?.strava_athlete_id ?? null;
    const first = connection?.athlete_firstname?.trim();
    const lastInitial = Array.from(
        connection?.athlete_lastname?.trim() ?? "",
    )[0];
    return {
        available: gate.settings.connect !== "off" || athleteId !== null,
        tester: stravaHandleMayConnect(
            state.handle,
            gate.settings,
            gate.testers,
            gate.clientId,
        ),
        connected: live,
        athlete:
            athleteId === null
                ? null
                : {
                      id: athleteId,
                      name: first
                          ? lastInitial
                              ? `${first} ${lastInitial}.`
                              : first
                          : "Strava athlete",
                      profile_url: `https://www.strava.com/athletes/${athleteId}`,
                  },
        scopes,
        activities_allowed: scopes.some(
            (scope) =>
                scope === "activity:read" || scope === "activity:read_all",
        ),
        spots_full: !holdsTokens && connected >= gate.capacity,
        last_synced_at: connection?.last_synced_at?.toISOString() ?? null,
        history: {
            state: connection?.history_page
                ? "importing"
                : connection?.history_listed_at
                  ? "done"
                  : "pending",
            pages_read: connection?.history_page
                ? connection.history_page - 1
                : 0,
        },
        sharing: gate.settings.friendDisplay ? "on" : "own_only",
        hidden_stat_metrics: STRAVA_HIDDEN_STAT_METRICS_ENABLED,
        disconnected_at: connection?.disconnected_at?.toISOString() ?? null,
        disconnect_reason: connection?.disconnect_reason ?? null,
    };
}
