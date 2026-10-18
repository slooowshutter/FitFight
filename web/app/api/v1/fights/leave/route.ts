import { after } from "next/server";
import { queueFightImages } from "@/lib/domain/fight-images/advance";
import { apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { leaveFight } from "@/lib/supabase/queries/leave-fight-supabase-query";
import { leaveFightRequestSchema } from "@/lib/types/fights/joinable-fight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const parsed = leaveFightRequestSchema.safeParse(await readJson(request));
    if (!parsed.success) {
        throw parsed.error;
    }
    const { fight, changed } = await leaveFight(userId, parsed.data.fightId, parsed.data.newOwnerId);
    if (changed.length > 0) after(() => queueFightImages({ fightIds: changed }));
    return json(fight);
});

export const OPTIONS = corsPreflight;
