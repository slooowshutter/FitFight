import { apiRoute, corsPreflight, json } from "@/lib/http";
import { readStravaConnectionResponse } from "@/lib/strava/strava";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    return json(await readStravaConnectionResponse(userId));
});

export const OPTIONS = corsPreflight;
