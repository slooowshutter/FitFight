import { z } from "zod";
import { jsonValueSchema } from "@/lib/types/activity/activity-pipeline";
import {
    fightMemberScoreStateSchema,
    fightMetricUnitSchema,
} from "@/lib/types/fights/fight-metric";

// ═══ SETTINGS AND SECRETS ═══

/** Who may connect Strava on a server: nobody, the tester handles, or everyone. */
export const stravaConnectValues = ["off", "testers", "everyone"] as const;
export const stravaConnectSchema = z.enum(stravaConnectValues);

/** One server's Strava switches, keyed by Supabase host in web/lib/strava/strava-settings.ts. */
export const stravaSettingsSchema = z.object({
    connect: stravaConnectSchema,
    /** Off: every member sees only their own Strava numbers, and no Strava Fight can start or be joined. */
    friendDisplay: z.boolean(),
    /** On for the one server that holds Strava's single push subscription. */
    webhook: z.boolean(),
    origin: z.string().url(),
});

export const stravaEnvironmentSchema = z.object({
    clientSecret: z.string().min(1),
    tokenEncryptionKey: z
        .string()
        .base64()
        .refine(
            (value) => Buffer.from(value, "base64").byteLength === 32,
            "must be a base64-encoded 32-byte key",
        ),
    /** The webhook path segment and Strava's verify_token: 43 URL-safe characters. */
    webhookSecret: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "must be 43 URL-safe characters"),
});

// ═══ STRAVA API PAYLOADS (parse boundaries) ═══

/** Strava's error body. Refused refreshes and capacity errors are classified by status and these keys. */
export const stravaFaultSchema = z.object({
    message: z.string(),
    errors: z
        .array(
            z.object({
                resource: z.string().optional(),
                field: z.string().optional(),
                code: z.string().optional(),
            }),
        )
        .default([]),
});

/** The fields FitFight reads from an athlete. The scrubbed payload is stored whole in private.strava_records. */
export const stravaAthleteSchema = z.object({
    id: z.number().int().positive(),
    username: z.string().nullish(),
    firstname: z.string().nullish(),
    lastname: z.string().nullish(),
    profile: z.string().nullish(),
    measurement_preference: z.string().nullish(),
});

/** POST /oauth/token with grant_type=refresh_token. */
export const stravaTokenRefreshResponseSchema = z.object({
    token_type: z.string().optional(),
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
    /** Unix seconds. */
    expires_at: z.number().int().positive(),
    expires_in: z.number().int().optional(),
});

/** POST /oauth/token with grant_type=authorization_code: the tokens plus the athlete who signed in. */
export const stravaTokenExchangeResponseSchema = stravaTokenRefreshResponseSchema.extend({
    athlete: stravaAthleteSchema,
    /** Comma-separated. Strava reports granted scopes on the callback; this is read when present. */
    scope: z.string().optional(),
});

/** The plaintext sealed into private.strava_connections.tokens_*. */
export const stravaTokensSchema = z.object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
});

export const stravaVisibilityValues = ["everyone", "followers_only", "only_me"] as const;
export const stravaVisibilitySchema = z.enum(stravaVisibilityValues);

/**
 * The fields FitFight reads from an activity summary or detail. `visibility` is missing from some
 * responses; derive it from `private` then (true means only_me). `calories`, `best_efforts` and
 * `device_name` come with the detail only.
 */
export const stravaActivitySchema = z.object({
    id: z.number().int().positive(),
    athlete: z.object({ id: z.number().int().positive() }),
    name: z.string().nullish(),
    sport_type: z.string().min(1),
    start_date: z.string().datetime({ offset: true }),
    /** Strava writes the local wall-clock time with a "Z" suffix; it is not UTC. */
    start_date_local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/),
    /** For example "(GMT-08:00) America/Los_Angeles". */
    timezone: z.string().nullish(),
    distance: z.number().finite().nonnegative().default(0),
    moving_time: z.number().int().nonnegative().default(0),
    elapsed_time: z.number().int().nonnegative().default(0),
    total_elevation_gain: z.number().finite().nonnegative().default(0),
    calories: z.number().finite().nonnegative().nullish(),
    kilojoules: z.number().finite().nonnegative().nullish(),
    manual: z.boolean(),
    flagged: z.boolean().default(false),
    trainer: z.boolean().nullish(),
    commute: z.boolean().nullish(),
    private: z.boolean().nullish(),
    visibility: stravaVisibilitySchema.nullish(),
    device_name: z.string().nullish(),
    best_efforts: z
        .array(
            z.object({
                /** "1k", "1 mile", "5k", "10k", "Half-Marathon", "Marathon" and others FitFight ignores. */
                name: z.string(),
                elapsed_time: z.number().int().nonnegative(),
                moving_time: z.number().int().nonnegative().optional(),
                distance: z.number().finite().nonnegative().optional(),
            }),
        )
        .nullish(),
});

/** Any Strava object or list, scrubbed, as stored in private.strava_records.payload. */
export const stravaRecordPayloadSchema = z.union([z.record(jsonValueSchema), z.array(jsonValueSchema)]);

export const stravaRecordTypeValues = [
    "athlete",
    "athlete_stats",
    "athlete_zones",
    "athlete_clubs",
    "gear",
    "routes_list",
    "starred_segments_list",
    "activity_summary",
    "activity_detail",
    "activity_zones",
    "activity_streams",
] as const;
export const stravaRecordTypeSchema = z.enum(stravaRecordTypeValues);

/** Why private.strava_activities.removed_at is set. Both need a 404 from GET /activities/{id}. */
export const stravaActivityRemovedReasonValues = ["deleted_on_strava", "missing_from_list"] as const;
export const stravaActivityRemovedReasonSchema = z.enum(stravaActivityRemovedReasonValues);

export const stravaDisconnectReasonValues = [
    "user_disconnect",
    "strava_deauthorized",
    "refresh_refused",
    "moved_to_another_account",
] as const;
export const stravaDisconnectReasonSchema = z.enum(stravaDisconnectReasonValues);

/** POST /api/strava/webhook/[secret]. `updates` values are strings, for example { authorized: "false" }. */
export const stravaWebhookEventSchema = z.object({
    object_type: z.enum(["activity", "athlete"]),
    object_id: z.number().int().positive(),
    aspect_type: z.enum(["create", "update", "delete"]),
    updates: z.record(jsonValueSchema).default({}),
    owner_id: z.number().int().positive(),
    subscription_id: z.number().int().positive(),
    /** Unix seconds. */
    event_time: z.number().int().positive(),
});

/** GET /api/strava/webhook/[secret]: Strava's subscription handshake. Echo hub.challenge as JSON. */
export const stravaWebhookChallengeSchema = z.object({
    "hub.mode": z.literal("subscribe"),
    "hub.challenge": z.string().min(1).max(200),
    "hub.verify_token": z.string().min(1).max(200),
});

/** GET and POST /push_subscriptions. */
export const stravaPushSubscriptionSchema = z.object({
    id: z.number().int().positive(),
    callback_url: z.string().optional(),
});
export const stravaPushSubscriptionListSchema = z.array(stravaPushSubscriptionSchema);

/** X-RateLimit-* and X-ReadRateLimit-* headers: "15-minute,daily", for example "100,1000". */
export const stravaRateLimitHeaderSchema = z
    .string()
    .regex(/^\s*\d+\s*,\s*\d+\s*$/)
    .transform((value) => {
        const [fifteenMinutes, day] = value.split(",").map((part) => Number(part.trim()));
        return { fifteenMinutes, day };
    });

// ═══ FITFIGHT API: REQUESTS ═══

export const stravaConnectRequestSchema = z.object({}).strict();

/** What Strava's redirect handed the app, posted with the app's own sign-in so it binds to that account. */
export const stravaFinishRequestSchema = z
    .object({
        code: z.string().min(1).max(200),
        state: z.string().length(43),
        /** The callback's comma-separated granted scopes. */
        scope: z.string().max(300).optional(),
    })
    .strict();

export const stravaDisconnectRequestSchema = z.object({}).strict();

/** GET /api/v1/strava/activities query. Without fight_id: the caller's last 30 days. */
export const stravaActivitiesQuerySchema = z.object({
    fight_id: z.string().uuid().optional(),
});

/** POST /api/v1/fights/[fightID]/sharing. Strava Fights only. */
export const stravaSharingRequestSchema = z
    .object({
        share: z.boolean(),
        /** Required when share is true: must equal STRAVA_SHARE_CONSENT_VERSION. */
        shareConsentVersion: z.number().int().positive().optional(),
    })
    .strict();

// ═══ FITFIGHT API: RESPONSES ═══

/** POST /api/v1/strava/connect. */
export const stravaConnectResponseSchema = z.object({
    url: z.string().url(),
});

export const stravaHistoryStateValues = ["pending", "importing", "done"] as const;
export const stravaHistoryStateSchema = z.enum(stravaHistoryStateValues);

/** GET /api/v1/strava/connection, and the response of POST /strava/finish and /strava/disconnect. */
export const stravaConnectionSchema = z.object({
    /** This server shows Strava: its connect switch is not "off", or the caller has a stored connection. */
    available: z.boolean(),
    /** The caller may start a connection now. False while STRAVA_CLIENT_ID is 0: the closed-test state. */
    tester: z.boolean(),
    /** The caller's tokens are stored and they did not disconnect. */
    connected: z.boolean(),
    athlete: z
        .object({
            id: z.number().int().positive(),
            /** First name and last initial, for example "Alex M.". */
            name: z.string(),
            profile_url: z.string().url(),
        })
        .nullable(),
    scopes: z.array(z.string()),
    /** activity:read or activity:read_all was granted. Without it no Strava Fight can count. */
    activities_allowed: z.boolean(),
    /** STRAVA_MAX_CONNECTED people hold tokens and the caller is not one of them. */
    spots_full: z.boolean(),
    last_synced_at: z.string().datetime({ offset: true }).nullable(),
    history: z.object({
        state: stravaHistoryStateSchema,
        pages_read: z.number().int().nonnegative(),
    }),
    /** "own_only" when this server's friendDisplay is off. */
    sharing: z.enum(["on", "own_only"]),
    /** Calories and fastest run can be picked (STRAVA_HIDDEN_STAT_METRICS_ENABLED). */
    hidden_stat_metrics: z.boolean(),
    disconnected_at: z.string().datetime({ offset: true }).nullable(),
    disconnect_reason: stravaDisconnectReasonSchema.nullable(),
});

export const stravaActivityReasonValues = [
    "manual",
    "flagged",
    "private",
    "sport",
    "outside_window",
    "duplicate",
    "too_short",
    "hidden_stat",
] as const;
export const stravaActivityReasonSchema = z.enum(stravaActivityReasonValues);

/** GET /api/v1/strava/activities. Owner only; never another member's activities. */
export const stravaActivitiesResponseSchema = z.object({
    /** The Fight's base unit with fight_id; null without. */
    unit: fightMetricUnitSchema.nullable(),
    /** The caller's Fight value in that unit; null without fight_id or with no qualifying activity. */
    total: z.number().finite().nonnegative().nullable(),
    activities: z.array(
        z.object({
            id: z.number().int().positive(),
            name: z.string().nullable(),
            sport_type: z.string(),
            /** Local wall-clock time without a zone, for example "2026-10-24T09:12:00". */
            start_date_local: z.string(),
            distance_m: z.number().finite().nonnegative(),
            moving_time_s: z.number().int().nonnegative(),
            elevation_gain_m: z.number().finite().nonnegative(),
            /** Null when Strava sent none or the athlete hid it. */
            calories: z.number().finite().nonnegative().nullable(),
            /** Null without fight_id. */
            counted: z.boolean().nullable(),
            /** Why a counted: false activity does not count; null when it counts or without fight_id. */
            reason: stravaActivityReasonSchema.nullable(),
            device_name: z.string().nullable(),
            garmin: z.boolean(),
            /** https://www.strava.com/activities/{id}, shown as "View on Strava". */
            strava_url: z.string().url(),
        }),
    ),
});

/** POST /api/v1/fights/[fightID]/sharing. */
export const stravaSharingResponseSchema = z.object({
    fight_id: z.string().uuid(),
    score_state: fightMemberScoreStateSchema,
});

// ═══ DATABASE ROWS ═══

/** What the Fight guards need about a person's Strava connection (readStravaConnectionState). */
export const stravaConnectionStateSchema = z.object({
    user_id: z.string().uuid(),
    /** The caller's FitFight username, for the STRAVA_TESTER_HANDLES check. */
    handle: z.string(),
    /** Sealed tokens are stored and the person is not disconnected. */
    connected: z.boolean(),
    /** activity:read or activity:read_all is among the granted scopes. */
    activity_scope: z.boolean(),
    /** The person's Strava public.data_sources row: fight_members.selected_source_id in a Strava Fight. */
    source_id: z.string().uuid().nullable(),
});

/** One private.strava_connections row, with the athlete's name from the current athlete record. */
export const stravaConnectionRowSchema = z.object({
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

/** The single private.strava_app_state row. */
export const stravaAppStateSchema = z.object({
    webhook_subscription_id: z.coerce.number().int().positive().nullable(),
    webhook_callback_host: z.string().nullable(),
    read_limit_15m: z.number().int().nullable(),
    read_limit_day: z.number().int().nullable(),
    read_usage_15m: z.number().int().nullable(),
    read_usage_day: z.number().int().nullable(),
    observed_at: z.date().nullable(),
    blocked_until: z.date().nullable(),
});

/** One stored private.strava_webhook_events row. */
export const stravaWebhookEventRowSchema = z.object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    object_id: z.coerce.number().int().positive(),
    object_type: z.enum(["activity", "athlete"]),
    aspect_type: z.enum(["create", "update", "delete"]),
    updates: z.record(z.unknown()),
    processed_at: z.date().nullable(),
});

/** One accepted connected member of a Strava Fight the tick relists. */
export const stravaFightWindowRowSchema = z.object({
    fight_id: z.string().uuid(),
    user_id: z.string().uuid(),
    starts_at: z.date(),
    ends_at: z.date(),
});

/** One private.strava_activities row as GET /api/v1/strava/activities reads it. */
export const stravaActivityReadRowSchema = z.object({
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
 * Which Strava Fights scoreStravaFights rescores: one Fight, or each live and awaiting Strava Fight of a
 * user whose window contains startDate (every one of them when startDate is null, for example after a relist).
 */
export type StravaScoreScope =
    | { fightId: string }
    | { userId: string; startDate: Date | null };

export type StravaConnect = z.infer<typeof stravaConnectSchema>;
export type StravaSettings = z.infer<typeof stravaSettingsSchema>;
export type StravaEnvironment = z.infer<typeof stravaEnvironmentSchema>;
export type StravaFault = z.infer<typeof stravaFaultSchema>;
export type StravaAthlete = z.infer<typeof stravaAthleteSchema>;
export type StravaTokenRefreshResponse = z.infer<typeof stravaTokenRefreshResponseSchema>;
export type StravaTokenExchangeResponse = z.infer<typeof stravaTokenExchangeResponseSchema>;
export type StravaTokens = z.infer<typeof stravaTokensSchema>;
export type StravaVisibility = z.infer<typeof stravaVisibilitySchema>;
export type StravaActivity = z.infer<typeof stravaActivitySchema>;
export type StravaRecordPayload = z.infer<typeof stravaRecordPayloadSchema>;
export type StravaRecordType = z.infer<typeof stravaRecordTypeSchema>;
export type StravaActivityRemovedReason = z.infer<typeof stravaActivityRemovedReasonSchema>;
export type StravaDisconnectReason = z.infer<typeof stravaDisconnectReasonSchema>;
export type StravaWebhookEvent = z.infer<typeof stravaWebhookEventSchema>;
export type StravaWebhookChallenge = z.infer<typeof stravaWebhookChallengeSchema>;
export type StravaPushSubscription = z.infer<typeof stravaPushSubscriptionSchema>;
export type StravaRateLimit = z.output<typeof stravaRateLimitHeaderSchema>;
export type StravaFinishRequest = z.infer<typeof stravaFinishRequestSchema>;
export type StravaActivitiesQuery = z.infer<typeof stravaActivitiesQuerySchema>;
export type StravaSharingRequest = z.infer<typeof stravaSharingRequestSchema>;
export type StravaConnectResponse = z.infer<typeof stravaConnectResponseSchema>;
export type StravaHistoryState = z.infer<typeof stravaHistoryStateSchema>;
export type StravaConnection = z.infer<typeof stravaConnectionSchema>;
export type StravaActivityReason = z.infer<typeof stravaActivityReasonSchema>;
export type StravaActivitiesResponse = z.infer<typeof stravaActivitiesResponseSchema>;
export type StravaSharingResponse = z.infer<typeof stravaSharingResponseSchema>;
export type StravaConnectionState = z.infer<typeof stravaConnectionStateSchema>;
export type StravaConnectionRow = z.infer<typeof stravaConnectionRowSchema>;
export type StravaAppState = z.infer<typeof stravaAppStateSchema>;
export type StravaWebhookEventRow = z.infer<typeof stravaWebhookEventRowSchema>;
export type StravaActivityReadRow = z.infer<typeof stravaActivityReadRowSchema>;
export type StravaFightWindowRow = z.infer<typeof stravaFightWindowRowSchema>;
