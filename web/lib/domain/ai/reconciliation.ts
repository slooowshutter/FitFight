import { start } from "workflow/api";
import { ApiError } from "@/lib/http";
import { readAiRun } from "@/lib/domain/ai/workflow-requests";
import { openAiRequestIds, readAiRequest } from "@/lib/supabase/queries/ai-requests-supabase-query";
import {
    dueCompanionLines,
    dueCustomCharacterPurchases,
} from "@/lib/supabase/queries/custom-characters-supabase-query";
import {
    advanceCharacter,
    advanceCompanionLines,
    advanceCompanionLinesBestEffort,
} from "@/lib/domain/ai/paid-character";
import { correlateAiRequest } from "@/lib/observability/ai-request-log";
import { aiRequestWorkflow, characterWorkflow } from "@/lib/workflows/ai";

/**
 * One background check of one AI request. Returns when to check again, or null once nothing is left to do.
 * Checks are at least 20 s apart (15 s for suggestion batches) and a run is read only when its own poll is due, so
 * an app that is still polling keeps the run to itself. Unknown starts are never resubmitted or timed out into
 * refunds. A settled portrait or pose run advances its character at once, so its push is not left to a sweep.
 */
export async function settleAiRequest(
    requestId: string,
    deps = {
        load: readAiRequest,
        read: readAiRun,
        advance: advanceCharacter,
        startCharacter: (purchaseId: string): Promise<unknown> =>
            start(characterWorkflow, [purchaseId], { deploymentId: "latest" }),
    },
): Promise<Date | null> {
    const request = await deps.load(requestId);
    if (request === null) return null;
    const spacing = request.workflow === "companion_lines" ? 15_000 : 20_000;
    const floor = Date.now() + spacing;
    if (request.status === "starting")
        return new Date(Math.max(request.lease_expires_at?.getTime() ?? 0, floor));
    let status = request.status;
    if (status === "pending" || status === "running") {
        const due = Math.max(request.next_poll_at.getTime(), request.lease_expires_at?.getTime() ?? 0);
        // NOTE: due times come from the database clock; a second of slack keeps a small skew from adding a floor.
        if (due > Date.now() + 1_000) return new Date(Math.max(due, floor));
        try {
            status = (await deps.read(request.user_id, request.id, undefined, "reconciler")).status;
        } catch (error) {
            if (!(error instanceof ApiError)) throw error;
            // Anything but a busy or unreachable Blend is final here; the hourly sweep adopts a row left open.
            if (!["ai_busy", "ai_unavailable", "ai_status_unavailable"].includes(error.code)) return null;
            return new Date(Math.max(Date.now() + (error.clientContext.retry_after_seconds ?? 30) * 1000, floor));
        }
        if (status === "pending" || status === "running") return new Date(Date.now() + spacing);
    }
    if (status === "start_unconfirmed" || request.resource_id === null || request.workflow === "companion_lines")
        return null;
    if (await deps.advance(request.resource_id, 0)) await deps.startCharacter(request.resource_id);
    return null;
}

/**
 * The hourly safety net: starts a workflow for every open AI request and every character with work left. Each exits
 * at once when another run already owns its row. Then starts up to ten first suggestion batches for older characters.
 */
export async function sweepAiWork(
    deps = {
        requests: openAiRequestIds,
        characters: dueCustomCharacterPurchases,
        lines: dueCompanionLines,
        start: (workflow: (id: string) => Promise<void>, id: string): Promise<unknown> => start(workflow, [id]),
        advanceLines: advanceCompanionLines,
    },
) {
    const requests = await deps.requests();
    const characters = await deps.characters();
    const runs = [
        ...requests.map((id) => [aiRequestWorkflow, id] as const),
        ...characters.map((purchase) => [characterWorkflow, purchase.id] as const),
    ];
    let failed = 0;
    for (let index = 0; index < runs.length; index += 20) {
        const results = await Promise.allSettled(runs.slice(index, index + 20).map(([workflow, id]) => deps.start(workflow, id)));
        for (const result of results) {
            if (result.status === "fulfilled") continue;
            failed++;
            console.error("fitfight_ai_sweep_start_failed", result.reason);
        }
    }
    const started = await Promise.all((await deps.lines()).map((purchase) =>
        advanceCompanionLinesBestEffort(purchase.userId, purchase.id, deps.advanceLines)));
    // The backfill's starts named their own requests on this sweep's log line.
    correlateAiRequest({
        user_id: null,
        request_id: null,
        workflow_id: null,
        version_id: null,
        run_id: null,
    });
    return {
        ai_requests: requests.length,
        characters: characters.length,
        failed,
        suggestion_batches: started.filter(Boolean).length,
    };
}
