import {
    apiRoute,
    corsPreflight,
    json,
    readJson,
    requireUuid,
} from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { setStravaSharing } from "@/lib/supabase/queries/strava-fights-supabase-query";
import { stravaSharingRequestSchema } from "@/lib/types/strava/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = apiRoute<{ fightID: string }>(
    async (request, { params }) => {
        const { userId } = await verifyUser(request);
        const fightId = requireUuid(params.fightID, "fightID");
        const parsed = stravaSharingRequestSchema.safeParse(await readJson(request));
        if (!parsed.success) {
            throw parsed.error;
        }
        return json(await setStravaSharing(userId, fightId, parsed.data));
    },
);

export const OPTIONS = corsPreflight;
