import { apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import { startStravaConnection } from "@/lib/strava/strava";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import {
    stravaConnectRequestSchema,
    type StravaConnectResponse,
} from "@/lib/types/strava/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    stravaConnectRequestSchema.parse(await readJson(request, 1024));
    const response: StravaConnectResponse = {
        url: await startStravaConnection(userId),
    };
    return json(response);
});

export const OPTIONS = corsPreflight;
