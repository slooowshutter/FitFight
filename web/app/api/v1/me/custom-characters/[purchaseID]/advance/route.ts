import { after } from "next/server";
import { start } from "workflow/api";
import { advancePaidCharacter, deferredCharacterStartCodes } from "@/lib/domain/ai/paid-character";
import { ApiError, apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { customCharacterAdvanceRequestSchema, customCharacterPurchaseIdSchema } from "@/lib/types/ai/custom-character";
import { characterWorkflow } from "@/lib/workflows/ai";

export const runtime = "nodejs";
export const POST = apiRoute<{ purchaseID: string }>(async (request, { params }) => {
    const { userId } = await verifyUser(request);
    const purchaseId = customCharacterPurchaseIdSchema.parse(params.purchaseID);
    const input = customCharacterAdvanceRequestSchema.parse(await readJson(request));
    try {
        const result = await advancePaidCharacter(userId, purchaseId, input);
        return json(result, result.status === "generating" ? 202 : 200);
    } catch (error) {
        // The app still sees the rejection; the workflow makes the start once Blend has room, even if the app closes.
        if (error instanceof ApiError && deferredCharacterStartCodes.includes(error.code))
            after(() => start(characterWorkflow, [purchaseId]));
        throw error;
    }
});

export function OPTIONS(request: Request) {
    return corsPreflight(request);
}
