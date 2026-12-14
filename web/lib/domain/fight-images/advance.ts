import sharp from "sharp";
import { start as startWorkflow } from "workflow/api";
import { readAiWorkflowRun, startAiWorkflow } from "@/lib/ai/runner";
import { fightImageRunners, judgeFightImage, planFightImage } from "@/lib/domain/fight-images/plan";
import { renderReferenceSheet } from "@/lib/domain/fight-images/reference-sheet";
import { readCompanionLabel } from "@/lib/supabase/queries/custom-characters-supabase-query";
import {
    claimFightImage,
    claimFightImageRetry,
    enqueueChangedFightImages,
    finishFightImageAttempt,
    readBlendBlockedUntil,
    readFightImage,
    readOpenFightImageIds,
    readUnconvertedFightImages,
    recordFightImageRetry,
    recordFightImageWebpFailure,
    saveFightImageRun,
    saveFightImageWebp,
    uploadFightReferenceSheet,
} from "@/lib/supabase/queries/fight-images-supabase-query";
import type { CompanionLabelRow } from "@/lib/types/ai/custom-character";
import { aiImageUrlSchema } from "@/lib/types/ai/workflow";
import { blendOutputSchema } from "@/lib/types/blend/workflow";
import {
    fightImageConfiguration,
    fightImageOutputSchema,
    type FightImageJobRow,
    type FightImageScope,
} from "@/lib/types/fight-images/fight-image";
import { fightImageWorkflow } from "@/lib/workflows/fight-image";

const TRAIL_SCENE =
    "The runners jog together along the trail from left to right, relaxed and happy, some chatting, one or two pushing a little harder.";
const READ_INTERVAL_MS = fightImageConfiguration.readIntervalSeconds * 1000;
const SWEEP_STARTS_AT_ONCE = 20;

export const fightImageDependencies = {
    load: readFightImage,
    claim: claimFightImage,
    enqueue: enqueueChangedFightImages,
    open: readOpenFightImageIds,
    blockedUntil: readBlendBlockedUntil,
    save: saveFightImageRun,
    finish: finishFightImageAttempt,
    claimRetry: claimFightImageRetry,
    recordRetry: recordFightImageRetry,
    upload: uploadFightReferenceSheet,
    render: renderReferenceSheet,
    label: readCompanionLabel,
    unconverted: readUnconvertedFightImages,
    saveWebp: saveFightImageWebp,
    webpFailed: recordFightImageWebpFailure,
    toWebp: async (pngUrl: string) => {
        const response = await fetch(pngUrl, { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`image ${response.status}`);
        // 1200 px fills a phone at 3x; quality 90 looks the same as the PNG at about a ninth of the size.
        return sharp(Buffer.from(await response.arrayBuffer())).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
    },
    start: (workflowId: string, inputs: Record<string, unknown>) => startAiWorkflow({ workflowId }, inputs),
    read: (workflowId: string, runId: string) => readAiWorkflowRun({ workflowId, runId }),
    schedule: async (imageId: string): Promise<void> => {
        await startWorkflow(fightImageWorkflow, [imageId]);
    },
    now: () => Date.now(),
};

/**
 * One step of an image's workflow: returns when to look again, or that the image needs nothing more. A finished
 * image queues its fight again (a change made while it drew, or a start that never began) and returns
 * that new waiting image for a workflow of its own. A start that throws fails the image and keeps its previous one.
 */
export async function advanceFightImage(
    imageId: string,
    deps = fightImageDependencies,
): Promise<{ wakeAt: Date } | { next: string | null }> {
    const now = deps.now();
    const readAgain = new Date(now + READ_INTERVAL_MS);
    const job = await deps.load(imageId);
    if (!job) return { next: null };
    if (job.status === "waiting") {
        if (job.due_at.getTime() > now) return { wakeAt: job.due_at };
        if (!fightImageConfiguration.enabled) return { next: null };
        const claim = await deps.claim(imageId);
        if (!claim) return { wakeAt: readAgain };
        // NOTE: a hold comes from the database clock; waiting at least one read keeps a clock skew from spinning.
        if (claim.status === "waiting") return { wakeAt: new Date(Math.max(claim.wakeAt.getTime(), readAgain.getTime())) };
        if (claim.status === "running") {
            try {
                const names = new Map<string, string>();
                for (const row of claim.cast) {
                    if (row.companion_id !== "custom" || !row.companion_image_url) continue;
                    const label: Partial<CompanionLabelRow> = await deps.label(row.user_id, row.companion_image_url);
                    if (label.companion_name) names.set(row.user_id, label.companion_name);
                }
                const runners = fightImageRunners(claim.cast, names);
                const plan = planFightImage(runners);
                const sheetUrl = await deps.upload(imageId, 0, await deps.render(plan.sheet));
                const workflowId =
                    plan.layout === "trail"
                        ? fightImageConfiguration.trail.workflowId
                        : fightImageConfiguration.raceStart.workflowId;
                const inputs =
                    plan.layout === "trail"
                        ? { portraits: [sheetUrl], cast_roster: plan.roster, scene: TRAIL_SCENE }
                        : {
                              portraits: [sheetUrl],
                              cast_roster: plan.roster,
                              crowd_size: String(plan.crowdSize),
                              crowd_companions: plan.crowdCompanions,
                          };
                const started = await deps.start(workflowId, inputs);
                await deps.save(imageId, { layout: plan.layout, runners, workflowId, inputs, runId: started.data.runId });
                return { wakeAt: readAgain };
            } catch (error) {
                await deps.finish(imageId, {
                    runId: null,
                    imageUrl: null,
                    check: null,
                    problems: [`start failed: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500)],
                    pass: false,
                    requeue: true,
                });
            }
        }
    } else if (job.status === "running") {
        const wakeAt = await settleRun(job, now, deps);
        if (wakeAt) return { wakeAt };
    }
    const [next = null] = fightImageConfiguration.enabled ? await deps.enqueue({ fightIds: [job.fight_id] }) : [];
    return { next };
}

/** Opens images for changed fights in scope and starts one workflow for each. Runs after the change commits. */
export async function queueFightImages(scope: FightImageScope, deps = fightImageDependencies) {
    if (!fightImageConfiguration.enabled) return { queued: 0 };
    const ids = await deps.enqueue(scope);
    await Promise.all(ids.map((id) => deps.schedule(id)));
    return { queued: ids.length };
}

/**
 * The hourly safety net: queues every changed fight, then starts a workflow for every waiting or running image.
 * A workflow that finds another already owning its image exits at once, so starting one twice is harmless.
 */
export async function sweepFightImages(deps = fightImageDependencies) {
    const queued = fightImageConfiguration.enabled ? (await deps.enqueue("all")).length : 0;
    const open = await deps.open();
    let failed = 0;
    for (let index = 0; index < open.length; index += SWEEP_STARTS_AT_ONCE) {
        const results = await Promise.allSettled(open.slice(index, index + SWEEP_STARTS_AT_ONCE).map((id) => deps.schedule(id)));
        for (const result of results) {
            if (result.status === "fulfilled") continue;
            failed++;
            console.error("fitfight_fight_image_sweep_start_failed", result.reason);
        }
    }
    let converted = 0;
    for (const source of await deps.unconverted()) {
        if (await convertImage(source.id, source.image_url, deps)) converted++;
    }
    return { queued, started: open.length - failed, failed, converted };
}

async function convertImage(id: string, url: string, deps: typeof fightImageDependencies) {
    try {
        await deps.saveWebp(id, await deps.toWebp(url));
        return true;
    } catch (error) {
        // Keep serving the PNG. The sweep skips images after three failed copies.
        console.error("fight image webp failed", id, error);
        await deps.webpFailed(id, error instanceof Error ? error.message : String(error))
            .catch((recordError) => console.error("fight image webp failure not recorded", id, recordError));
        return false;
    }
}

/**
 * Reads a running image's run and closes its attempt once finished, checking every runner is drawn and
 * faces right and retrying up to three times. Returns when to look again, or null once the image is ready or failed.
 */
async function settleRun(job: FightImageJobRow, now: number, deps: typeof fightImageDependencies): Promise<Date | null> {
    const timeoutAt = job.updated_at.getTime() + fightImageConfiguration.runTimeoutMinutes * 60_000;
    if (!job.run_id || !job.workflow_id || !job.inputs || !job.layout || !job.runners) {
        // The start was interrupted before a run was confirmed; give it the timeout to finish recording.
        if (now < timeoutAt) return new Date(timeoutAt);
        await deps.finish(job.id, {
            runId: null,
            imageUrl: null,
            check: null,
            problems: ["start interrupted"],
            pass: false,
            requeue: true,
        });
        return null;
    }
    const blockedUntil = await deps.blockedUntil();
    if (blockedUntil && blockedUntil.getTime() > now) return blockedUntil;
    // An unreadable run (provider down, bad output) waits like an unfinished one.
    const run = await deps.read(job.workflow_id, job.run_id).then(
        (result) => result.data,
        () => null,
    );
    let imageUrl: string | null = null;
    let check: string | null = null;
    let problems: string[];
    if (!run || run.status === "pending" || run.status === "running") {
        if (now <= timeoutAt) return new Date(now + READ_INTERVAL_MS);
        problems = [run ? "run timed out" : "run unreadable"];
    } else if (run.status !== "completed") {
        problems = [`run ${run.status}`];
    } else {
        // A FitFight workflow returns { image_url, check }; a Blend run, started before 20 Oct 2026, labelled items.
        const own = fightImageOutputSchema.safeParse(run.output);
        const blend = blendOutputSchema.safeParse(run.output);
        const image = blend.success ? blend.data.group_photo?.[0]?.parts.find((part) => part.type === "image") : undefined;
        const text = blend.success ? blend.data.count_check?.[0]?.parts.find((part) => part.type === "text") : undefined;
        const url = own.success ? own.data.image_url : image && "url" in image ? image.url : null;
        imageUrl = url !== null && aiImageUrlSchema.safeParse(url).success ? url : null;
        check = own.success ? own.data.check : text && "text" in text ? text.text : null;
        const expected = planFightImage(job.runners).expected;
        problems = imageUrl ? judgeFightImage(job.layout, expected, check ?? "").problems : ["no image in the result"];
    }
    const pass = problems.length === 0;
    if (pass || job.attempts >= fightImageConfiguration.maxAttempts) {
        await deps.finish(job.id, { runId: job.run_id, imageUrl, check, problems, pass });
        if (pass && imageUrl) await convertImage(job.id, imageUrl, deps);
        return null;
    }
    // NOTE: overlapping steps read the same run; only the one that claims the attempt pays for the retry.
    if (!(await deps.claimRetry(job.id, { runId: job.run_id, imageUrl, check, problems }))) return null;
    let nextRunId: string;
    try {
        nextRunId = (await deps.start(job.workflow_id, job.inputs)).data.runId;
    } catch (error) {
        // Without a confirmed new run the image fails. If the AI service also never answered the last run, the fight
        // queues again; a run it judged or failed waits for the next change of runners.
        const answered = run !== null && run.status !== "pending" && run.status !== "running";
        await deps.finish(job.id, {
            runId: null,
            imageUrl: null,
            check: null,
            problems: [`retry start failed: ${error instanceof Error ? error.message : String(error)}`.slice(0, 500)],
            pass: false,
            requeue: !answered,
        });
        return null;
    }
    await deps.recordRetry(job.id, nextRunId);
    return new Date(now + READ_INTERVAL_MS);
}
