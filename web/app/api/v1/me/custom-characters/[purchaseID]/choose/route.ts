import { after } from "next/server";
import { start } from "workflow/api";
import { choosePaidCharacterPortrait } from "@/lib/domain/ai/paid-character";
import { apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { customCharacterChooseRequestSchema, customCharacterPurchaseIdSchema } from "@/lib/types/ai/custom-character";
import { characterWorkflow } from "@/lib/workflows/ai";

export const runtime = "nodejs";
export const POST = apiRoute<{ purchaseID: string }>(async (request, { params }) => {
    const { userId } = await verifyUser(request);
    const purchaseId = customCharacterPurchaseIdSchema.parse(params.purchaseID);
    const input = customCharacterChooseRequestSchema.parse(await readJson(request));
    const result = await choosePaidCharacterPortrait(userId, purchaseId, input.candidate_id);
    // The poses may have waited for room on Blend; the workflow starts them then.
    after(() => start(characterWorkflow, [purchaseId]));
    return json(result, result.status === "generating" ? 202 : 200);
});

export function OPTIONS(request: Request) {
    return corsPreflight(request);
}
