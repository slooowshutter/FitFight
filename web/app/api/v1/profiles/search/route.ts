import { apiRoute, clientFeatures, json, corsPreflight } from "@/lib/http";
import { stravaFightAccess, stravaMayJoinFights } from "@/lib/domain/fights/strava-fight-access";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { searchProfiles } from "@/lib/supabase/queries/profile-search-supabase-query";
import { profileSearchRequestSchema } from "@/lib/types/profiles/profile-search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const query = profileSearchRequestSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const found = await searchProfiles(userId, query.q);
    if (!clientFeatures(request).has("fight-metrics")) {
        return json(found);
    }
    // New marks people who cannot join a Strava Fight now, before anyone sends an invite.
    const access = stravaFightAccess();
    return json({
        people: found.people.map((person) => ({
            ...person,
            strava_can_join: stravaMayJoinFights(person.handle, access),
        })),
    });
});

export const OPTIONS = corsPreflight;
