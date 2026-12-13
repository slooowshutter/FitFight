import { createHook, sleep } from "workflow";
import { getRun } from "workflow/api";
import { advanceCharacter } from "@/lib/domain/ai/paid-character";
import { settleAiRequest } from "@/lib/domain/ai/reconciliation";

/** Follows one AI request until it settles. A second run for the same request exits at once. */
export async function aiRequestWorkflow(requestId: string) {
    "use workflow";
    const hook = createHook({ token: `ai-request:${requestId}` });
    if (await hook.getConflict()) return;
    for (;;) {
        const wake = await settleAiRequestStep(requestId);
        if (wake === null) return;
        await sleep(wake);
    }
}

/**
 * Retries a character's background work until it is done. A second run for the same character wakes the first, which
 * may be sleeping through a backoff, and exits.
 */
export async function characterWorkflow(purchaseId: string) {
    "use workflow";
    const hook = createHook({ token: `character:${purchaseId}` });
    const owner = await hook.getConflict();
    if (owner) return await wakeRunStep(owner.runId);
    for (let attempt = 0; ; attempt++) {
        const wake = await advanceCharacterStep(purchaseId, attempt);
        if (wake === null) return;
        await sleep(wake);
    }
}

async function settleAiRequestStep(requestId: string) {
    "use step";
    return settleAiRequest(requestId);
}

async function advanceCharacterStep(purchaseId: string, attempt: number) {
    "use step";
    return advanceCharacter(purchaseId, attempt);
}

async function wakeRunStep(runId: string) {
    "use step";
    await getRun(runId).wakeUp();
}
