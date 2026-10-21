import { after } from "next/server";
import { apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import {
    endStravaConnection,
    readStravaConnectionResponse,
    revokeStravaAccess,
} from "@/lib/strava/strava";
import { stravaErrorCode } from "@/lib/strava/strava-sync";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { stravaDisconnectRequestSchema } from "@/lib/types/strava/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stops FitFight reading Strava and keeps everything already copied. Strava is told to remove FitFight
 * after the response; if that fails, the hourly tick asks again.
 */
export const POST = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    stravaDisconnectRequestSchema.parse(await readJson(request, 1024));
    await endStravaConnection(userId, "user_disconnect");
    // NOTE: Next prints an error thrown in after() whole, Postgres detail included. Log a code only.
    after(() =>
        revokeStravaAccess(userId).catch((error: unknown) =>
            console.error("strava_revoke_failed", stravaErrorCode(error)),
        ),
    );
    return json(await readStravaConnectionResponse(userId));
});

export const OPTIONS = corsPreflight;
