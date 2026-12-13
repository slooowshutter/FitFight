import { after } from "next/server";
import { queueFightImages } from "@/lib/domain/fight-images/advance";
import { rewardReferrals } from "@/lib/domain/referrals/referral-rewards";
import { apiRoute, json, requireCronSecret } from "@/lib/http";
import { processActivity } from "@/lib/supabase/queries/activity-pipeline-supabase-query";
import { closeDueFights } from "@/lib/supabase/queries/close-due-fights-supabase-query";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request: Request) {
    requireCronSecret(request);
    // Resume received activity first, so a Fight closes with every reading that already arrived.
    const activity = await processActivity({ limit: 500, budgetMs: 20_000 });
    const result = await closeDueFights();
    if (result.minted.length > 0) after(() => queueFightImages({ fightIds: result.minted }));
    // Steps resolved here, or by an upload whose reward failed, still pay the referral.
    await rewardReferrals(null);
    return json({ ok: true, activity, ...result });
}

export const GET = apiRoute(handle);
export const POST = apiRoute(handle);
