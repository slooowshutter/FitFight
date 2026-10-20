import type { StravaSettings } from "@/lib/types/strava/strava";

/**
 * Public: it is in every sign-in URL. Set from strava.com/settings/api once Marc creates the Strava app.
 * While it is 0 nobody can connect: /strava/connect answers 403 strava_unavailable and the app shows the
 * closed-test state.
 */
export const STRAVA_CLIENT_ID = 0;
// NOTE: Strava moves the API to an api-v3 host from Jan 2027; its two notices spell it differently. Recheck in Dec 2026.
export const STRAVA_API = "https://www.strava.com/api/v3";
export const STRAVA_OAUTH = "https://www.strava.com/oauth";
export const STRAVA_SCOPES = "read,read_all,profile:read_all,activity:read_all";
export const STRAVA_CONNECT_CONSENT_VERSION = 1;
/** The words above Share and start / Share and join. A new wording needs a new version. */
export const STRAVA_SHARE_CONSENT_VERSION = 1;
/** Strava's athlete capacity during the test. Connections holding tokens count. */
export const STRAVA_MAX_CONNECTED = 10;
/** Most activities counts only activities of 10 minutes or more. */
export const STRAVA_MIN_COUNTED_MOVING_SECONDS = 600;
/** A Strava Fight's result is final 24 hours after it ends, so late uploads count. */
export const STRAVA_FINAL_GRACE_SECONDS = 86_400;
/** Detail, zones and streams are fetched for this many recent days at connect. */
export const STRAVA_CACHE_DAYS = 7;

/** One commit changes these when Strava or Marc answers: docs/backend.md#strava. Keyed like WHOOP_REDIRECT_URIS. */
export const STRAVA_SETTINGS: Record<string, StravaSettings> = {
    "zstzbfocunthczzubggz.supabase.co": {
        connect: "testers",
        friendDisplay: true,
        // The Strava app's one push subscription lives here during the test.
        webhook: true,
        origin: "https://staging.fitfight.app",
    },
    "pvqntpteehdvhqyctwum.supabase.co": {
        connect: "off",
        friendDisplay: false,
        webhook: false,
        origin: "https://fitfight.app",
    },
};

/** FitFight usernames allowed to connect while connect is "testers". STRAVA_MAX_CONNECTED caps live connections. */
export const STRAVA_TESTER_HANDLES: readonly string[] = ["marc"];

/** Calories and fastest run are offered only after the hidden-stats check shows the API reports hidden stats. */
export const STRAVA_HIDDEN_STAT_METRICS_ENABLED = false;

/** This server's switches. An unknown host, such as a local or CI database, means connect off and no sharing. */
export function stravaSettings(
    supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost",
): StravaSettings {
    return (
        STRAVA_SETTINGS[new URL(supabaseUrl).hostname] ?? {
            connect: "off",
            friendDisplay: false,
            webhook: false,
            origin: "http://127.0.0.1:3000",
        }
    );
}

/** Whether this FitFight username may connect Strava, or create and join Strava Fights, on this server now. */
export function stravaHandleMayConnect(
    handle: string,
    settings: StravaSettings,
    testers: readonly string[] = STRAVA_TESTER_HANDLES,
    clientId: number = STRAVA_CLIENT_ID,
): boolean {
    if (clientId === 0) {
        return false;
    }
    return (
        settings.connect === "everyone" ||
        (settings.connect === "testers" && testers.includes(handle.toLowerCase()))
    );
}
