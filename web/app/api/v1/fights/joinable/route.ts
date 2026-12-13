import { after } from "next/server";
import { queueFightImages } from "@/lib/domain/fight-images/advance";
import { apiRoute, corsPreflight, json } from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { listJoinableFights } from "@/lib/supabase/queries/join-fight-supabase-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const minted: string[] = [];
    const fights = await listJoinableFights(userId, undefined, undefined, false, minted);
    if (minted.length > 0) after(() => queueFightImages({ fightIds: minted }));
    return json({ fights });
});

export const OPTIONS = corsPreflight;
