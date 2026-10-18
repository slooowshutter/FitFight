import { createHook, sleep } from "workflow";
import { start } from "workflow/api";
import { advanceFightImage } from "@/lib/domain/fight-images/advance";

/**
 * Carries one fight group image from waiting to ready or failed, sleeping between looks. One run owns an image:
 * a second run for the same image exits at once. A follow-up image starts on the newest deployment.
 */
export async function fightImageWorkflow(imageId: string) {
    "use workflow";
    const hook = createHook({ token: `fight-image:${imageId}` });
    if (await hook.getConflict()) return;
    let step = await advanceFightImageStep(imageId);
    while ("wakeAt" in step) {
        await sleep(step.wakeAt);
        step = await advanceFightImageStep(imageId);
    }
    if (step.next) await start(fightImageWorkflow, [step.next], { deploymentId: "latest" });
}

async function advanceFightImageStep(imageId: string) {
    "use step";
    return advanceFightImage(imageId);
}
