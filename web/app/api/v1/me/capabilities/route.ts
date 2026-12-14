import { apiRoute, json, corsPreflight } from "@/lib/http";
import { readAdminViewer, verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { canAdministerFights } from "@/lib/admin/can-administer-fights";
import { isFitFightAdmin } from "@/lib/admin/is-fitfight-admin";
import type { CapabilitiesResponse } from "@/lib/types/admin/fitfight-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    return json({
        manage_fights: canAdministerFights(userId),
        admin: isFitFightAdmin(await readAdminViewer(userId)),
    } satisfies CapabilitiesResponse);
});
export const OPTIONS = corsPreflight;
