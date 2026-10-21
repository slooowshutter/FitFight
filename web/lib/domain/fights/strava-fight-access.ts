import { ApiError, ERROR_CODES } from "@/lib/http";
import {
    STRAVA_CLIENT_ID,
    STRAVA_TESTER_HANDLES,
    stravaHandleMayConnect,
    stravaSettings,
} from "@/lib/strava/strava-settings";
import type { StravaFightAccess } from "@/lib/types/fights/strava-score";

/** Error messages installed builds show verbatim. */
export const STRAVA_FIGHT_MESSAGES = {
    required: "This Fight counts Strava activities. Update FitFight and connect Strava in Settings to join.",
    unavailable: "Strava Fights are in a small test right now.",
    consent: "Agree to share your Strava total with this Fight's members first.",
    codeRefused: "This Fight counts Strava activities. Ask its creator to invite your username.",
    updateRequired: "Update FitFight to join this Fight.",
} as const;

/**
 * 409 strava_invitee_not_eligible. errorResponse sends only error and code, so routes that invite
 * catch this one and add `handles`, the usernames that cannot join a Strava Fight now.
 */
export class StravaInviteeError extends ApiError {
    readonly handles: string[];

    constructor(handles: string[]) {
        super(
            409,
            ERROR_CODES.strava_invitee_not_eligible,
            `These people are not in the Strava test yet: ${handles.map((handle) => `@${handle}`).join(", ")}.`,
        );
        this.handles = handles;
    }
}

/** This server's Strava switches, tester list and client id. */
export function stravaFightAccess(): StravaFightAccess {
    return { settings: stravaSettings(), testers: STRAVA_TESTER_HANDLES, clientId: STRAVA_CLIENT_ID };
}

/**
 * Whether this username may start, join or share a Strava Fight now: the switch shows totals to
 * members (friendDisplay), and the person may connect (a tester while connect is "testers").
 */
export function stravaMayJoinFights(handle: string, access: StravaFightAccess): boolean {
    return (
        access.settings.friendDisplay &&
        stravaHandleMayConnect(handle, access.settings, access.testers, access.clientId)
    );
}
