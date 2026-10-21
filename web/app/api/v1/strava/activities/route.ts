import { apiRoute, corsPreflight, json } from "@/lib/http";
import { readStravaActivities } from "@/lib/strava/strava-activities";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { stravaActivitiesQuerySchema } from "@/lib/types/strava/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const fightId = new URL(request.url).searchParams.get("fight_id");
    const query = stravaActivitiesQuerySchema.parse(
        fightId ? { fight_id: fightId } : {},
    );
    return json(await readStravaActivities(userId, query));
});

export const OPTIONS = corsPreflight;
