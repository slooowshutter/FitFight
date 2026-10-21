import { apiRoute, clientFeatures, corsPreflight, json } from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { listJoinableFights } from "@/lib/supabase/queries/join-fight-supabase-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const fights = await listJoinableFights(
        userId,
        undefined,
        undefined,
        false,
        clientFeatures(request).has("fight-metrics"),
    );
    return json({ fights });
});

export const OPTIONS = corsPreflight;
