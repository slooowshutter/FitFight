import { after } from "next/server";
import { activateStepScoring } from "@/lib/supabase/queries/provider-uploads-supabase-query";
import { apiRoute, corsPreflight, json } from "@/lib/http";
import { appReleasePolicy } from "@/lib/releases/app-release";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let scoringActivated = false;

export const OPTIONS = corsPreflight;
export const GET = apiRoute(async () => {
    const policy = await appReleasePolicy();
    const latest = policy.latest;
    if (latest?.source_steps && !scoringActivated) {
        after(async () => {
            await activateStepScoring(latest.build);
            scoringActivated = true;
        });
    }
    return json(policy);
});
