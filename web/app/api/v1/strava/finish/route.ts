import { after } from "next/server";
import { apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import {
    finishStravaConnection,
    readStravaConnectionResponse,
} from "@/lib/strava/strava";
import { stepStravaUser, stravaErrorCode } from "@/lib/strava/strava-sync";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { stravaFinishRequestSchema } from "@/lib/types/strava/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The first step lists the person's Strava history and recent detail after the response.
export const maxDuration = 300;

export const POST = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const input = stravaFinishRequestSchema.parse(
        await readJson(request, 4096),
    );
    await finishStravaConnection(userId, input);
    const deadline = Date.now() + 270_000;
    // NOTE: Next prints an error thrown in after() whole, Postgres detail included. Log a code only.
    after(() =>
        stepStravaUser(userId, deadline).catch((error: unknown) =>
            console.error("strava_sync_failed", stravaErrorCode(error)),
        ),
    );
    return json(await readStravaConnectionResponse(userId));
});

export const OPTIONS = corsPreflight;
