import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceFightImage, fightImageDependencies, queueFightImages, sweepFightImages } from "./advance";
import { fightImageRunners } from "./plan";
import {
    fightImageConfiguration,
    type FightImageCastRow,
    type FightImageJobRow,
    type FightImageScope,
} from "@/lib/types/fight-images/fight-image";

const jobId = "33333333-3333-4333-8333-333333333333";
const nextId = "55555555-5555-4555-8555-555555555555";
const fightId = "44444444-4444-4444-8444-444444444444";
const now = Date.UTC(2026, 9, 16, 12);
const readAgain = new Date(now + fightImageConfiguration.readIntervalSeconds * 1000);
const timeoutMs = fightImageConfiguration.runTimeoutMinutes * 60_000;
const image = "https://supabase.tryblend.ai/storage/v1/object/public/generated/a/group.png";
const cast: FightImageCastRow[] = ["badger", "fox"].map((companion, index) => ({
    user_id: `00000000-0000-4000-8000-00000000000${index}`,
    is_owner: index === 0,
    accepted_at: new Date(Date.UTC(2026, 9, 16, 9, index)),
    companion_id: companion,
    companion_image_url: null,
    companion_prompt: null,
}));
const passCheck = '{"total": 2, "counts": [{"name": "Badger", "count": 1}, {"name": "Fox", "count": 1}], "unknown": 0, "facing_left": 0}';
const leftCheck = '{"total": 2, "counts": [{"name": "Badger", "count": 1}, {"name": "Fox", "count": 1}], "unknown": 0, "facing_left": 1}';
const pending = { data: { id: "run", status: "running" as const, output: null }, rateLimit: {} };

function running(attempts: number, updatedAt = new Date(now)): FightImageJobRow {
    return {
        id: jobId,
        fight_id: fightId,
        status: "running",
        attempts,
        layout: "trail",
        workflow_id: fightImageConfiguration.trail.workflowId,
        run_id: `run-${attempts}`,
        inputs: { cast_roster: "Total characters: 2" },
        runners: fightImageRunners(cast, new Map()),
        due_at: new Date(now - 3_600_000),
        updated_at: updatedAt,
    };
}

function waiting(dueAt: number): FightImageJobRow {
    return { ...running(0), status: "waiting", layout: null, workflow_id: null, run_id: null, inputs: null, runners: null, due_at: new Date(dueAt) };
}

function completed(check: string) {
    return {
        data: {
            id: "run",
            status: "completed" as const,
            output: {
                group_photo: [{ id: "a", item_index: 0, status: "completed" as const, parts: [{ type: "image" as const, url: image }] }],
                count_check: [{ id: "b", item_index: 0, status: "completed" as const, parts: [{ type: "text" as const, text: check }] }],
            },
        },
        rateLimit: {},
    };
}

function harness(job: FightImageJobRow | null, overrides: Partial<typeof fightImageDependencies> = {}) {
    const finished: Parameters<typeof fightImageDependencies.finish>[1][] = [];
    const claims: Parameters<typeof fightImageDependencies.claimRetry>[1][] = [];
    const retries: string[] = [];
    const failedCopies: string[] = [];
    const saved: Parameters<typeof fightImageDependencies.save>[1][] = [];
    const starts: { workflowId: string; inputs: Record<string, unknown> }[] = [];
    const enqueued: FightImageScope[] = [];
    const scheduled: string[] = [];
    const calls: string[] = [];
    const deps: typeof fightImageDependencies = {
        ...fightImageDependencies,
        load: async () => job,
        claim: async () => {
            calls.push("claim");
            return null;
        },
        enqueue: async (scope) => {
            enqueued.push(scope);
            return [];
        },
        open: async () => [],
        blockedUntil: async () => null,
        save: async (_id, run) => void saved.push(run),
        finish: async (_id, attempt) => void finished.push(attempt),
        claimRetry: async (_id, attempt) => {
            claims.push(attempt);
            return true;
        },
        recordRetry: async (_id, runId) => void retries.push(runId),
        webpFailed: async (id) => void failedCopies.push(id),
        upload: async () => "https://example.supabase.co/storage/v1/object/sign/fight-group-references/sheet-1.png?token=t",
        render: async () => Buffer.from("png"),
        label: async () => ({}),
        unconverted: async () => [],
        saveWebp: async () => {},
        toWebp: async () => Buffer.from("webp"),
        start: async (workflowId, inputs) => {
            starts.push({ workflowId, inputs });
            return { data: { workflowId, runId: `run-new-${starts.length}` }, rateLimit: {} };
        },
        read: async () => {
            calls.push("read");
            return completed(passCheck);
        },
        schedule: async (id) => void scheduled.push(id),
        now: () => now,
        ...overrides,
    };
    return { deps, finished, claims, retries, failedCopies, saved, starts, enqueued, scheduled, calls };
}

async function withImagesDisabled(run: () => Promise<void>) {
    const configuration: { enabled: boolean } = fightImageConfiguration;
    configuration.enabled = false;
    try {
        await run();
    } finally {
        configuration.enabled = true;
    }
}

test("a waiting image sleeps until it is due, without claiming", async () => {
    const dueAt = now + 45 * 60_000;
    const { deps, calls } = harness(waiting(dueAt));
    assert.deepEqual(await advanceFightImage(jobId, deps), { wakeAt: new Date(dueAt) });
    assert.deepEqual(calls, []);
});

test("a due image is left alone while images are disabled", async () => {
    await withImagesDisabled(async () => {
        const { deps, calls, enqueued } = harness(waiting(now - 1));
        assert.deepEqual(await advanceFightImage(jobId, deps), { next: null });
        assert.deepEqual([calls, enqueued], [[], []]);
    });
});

test("a due image renders one sheet, starts the trail workflow with the roster, then reads every minute", async () => {
    const { deps, saved, starts } = harness(waiting(now - 1), {
        claim: async () => ({ status: "running", job: { ...waiting(now - 1), status: "running", attempts: 1 }, cast }),
    });
    assert.deepEqual(await advanceFightImage(jobId, deps), { wakeAt: readAgain });
    assert.equal(starts[0].workflowId, fightImageConfiguration.trail.workflowId);
    assert.match(String(starts[0].inputs.cast_roster), /^Total characters: 2\nBadger: /);
    assert.deepEqual(starts[0].inputs.portraits, ["https://example.supabase.co/storage/v1/object/sign/fight-group-references/sheet-1.png?token=t"]);
    assert.equal(saved[0].layout, "trail");
    assert.equal(saved[0].runId, "run-new-1");
});

test("a ceiling or the daily allowance holds an image until it frees, never less than one read", async () => {
    const frees = new Date(now + 6 * 3_600_000);
    const held = harness(waiting(now - 1), { claim: async () => ({ status: "waiting", wakeAt: frees }) });
    assert.deepEqual(await advanceFightImage(jobId, held.deps), { wakeAt: frees });

    const skewed = harness(waiting(now - 1), { claim: async () => ({ status: "waiting", wakeAt: new Date(now - 500) }) });
    assert.deepEqual(await advanceFightImage(jobId, skewed.deps), { wakeAt: readAgain }, "a past hold cannot spin");

    const raced = harness(waiting(now - 1));
    assert.deepEqual(await advanceFightImage(jobId, raced.deps), { wakeAt: readAgain }, "an image no longer waiting is read again");
});

test("a cancelled image is done and queues its fight again", async () => {
    const { deps, enqueued } = harness(waiting(now - 1), { claim: async () => ({ status: "cancelled" }) });
    assert.deepEqual(await advanceFightImage(jobId, deps), { next: null });
    assert.deepEqual(enqueued, [{ fightIds: [fightId] }]);
});

test("a start that throws fails the image, queues the fight again and hands the new image on", async () => {
    const { deps, finished, enqueued } = harness(waiting(now - 1), {
        claim: async () => ({ status: "running", job: { ...waiting(now - 1), status: "running", attempts: 1 }, cast }),
        claimRetry: async (_id, attempt) => {
            claims.push(attempt);
            return true;
        },
        recordRetry: async (_id, runId) => void retries.push(runId),
        webpFailed: async (id) => void failedCopies.push(id),
        upload: async () => {
            throw new Error("storage down");
        },
        enqueue: async () => [nextId],
    });
    assert.deepEqual(await advanceFightImage(jobId, deps), { next: nextId });
    assert.match(finished[0].problems[0], /storage down/);
    assert.equal(finished[0].requeue, true, "an infrastructure failure lets the fight queue again");
    assert.deepEqual(enqueued, []);
});

test("a passing check makes the image ready, serves it as WebP and checks its fight for a change made while it drew", async () => {
    const converted: string[] = [];
    const { deps, finished, enqueued } = harness(running(1), { saveWebp: async (id) => void converted.push(id) });
    assert.deepEqual(await advanceFightImage(jobId, deps), { next: null });
    assert.equal(finished[0].pass, true);
    assert.equal(finished[0].imageUrl, image);
    assert.deepEqual(converted, [jobId]);
    assert.deepEqual(enqueued, [{ fightIds: [fightId] }]);

    const unconvertible = harness(running(1), { toWebp: async () => Promise.reject(new Error("image 404")) });
    assert.deepEqual(await advanceFightImage(jobId, unconvertible.deps), { next: null }, "the PNG stays served");
    assert.equal(unconvertible.finished[0].pass, true);
    assert.deepEqual(unconvertible.failedCopies, [jobId]);
});

test("a FitFight run returns its picture and count check, judged like a Blend run's", async () => {
    const own = "https://zstzbfocunthczzubggz.supabase.co/storage/v1/object/public/ai-images/run/step.png";
    const output = (check: string, imageUrl = own) => ({
        data: { id: "run", status: "completed" as const, output: { image_url: imageUrl, check } },
        rateLimit: {},
    });
    const ready = harness(running(1), { read: async () => output(passCheck) });
    assert.deepEqual(await advanceFightImage(jobId, ready.deps), { next: null });
    assert.equal(ready.finished[0].imageUrl, own);
    assert.equal(ready.finished[0].check, passCheck);

    const left = harness(running(1), { read: async () => output(leftCheck) });
    assert.deepEqual(await advanceFightImage(jobId, left.deps), { wakeAt: readAgain });
    assert.equal(left.retries[0], "run-new-1");

    const elsewhere = harness(running(1), { read: async () => output(passCheck, "https://example.com/a.png") });
    await advanceFightImage(jobId, elsewhere.deps);
    assert.deepEqual(elsewhere.claims[0].problems, ["no image in the result"]);
});

test("a runner facing left retries with the same inputs until the third attempt fails", async () => {
    const retry = harness(running(1), { read: async () => completed(leftCheck) });
    assert.deepEqual(await advanceFightImage(jobId, retry.deps), { wakeAt: readAgain });
    assert.deepEqual(retry.starts[0].inputs, { cast_roster: "Total characters: 2" });
    assert.equal(retry.retries[0], "run-new-1");
    assert.deepEqual(retry.enqueued, []);

    const last = harness(running(fightImageConfiguration.maxAttempts), { read: async () => completed(leftCheck) });
    assert.deepEqual(await advanceFightImage(jobId, last.deps), { next: null });
    assert.equal(last.starts.length, 0);
    assert.deepEqual(last.finished[0].problems, ["facing left: 1"]);
});

test("an unfinished run is read every minute, then counts as a failed attempt after the timeout", async () => {
    const fresh = harness(running(1), { read: async () => pending });
    assert.deepEqual(await advanceFightImage(jobId, fresh.deps), { wakeAt: readAgain });
    assert.equal(fresh.finished.length, 0);

    const stale = harness(running(1, new Date(now - timeoutMs - 1)), { read: async () => pending });
    assert.deepEqual(await advanceFightImage(jobId, stale.deps), { wakeAt: readAgain });
    assert.deepEqual(stale.claims[0].problems, ["run timed out"]);
    assert.equal(stale.retries[0], "run-new-1");
});

test("an unreadable run waits like an unfinished one", async () => {
    const fresh = harness(running(1), { read: () => Promise.reject(new Error("Blend 502")) });
    assert.deepEqual(await advanceFightImage(jobId, fresh.deps), { wakeAt: readAgain });
    assert.equal(fresh.finished.length, 0);

    const stale = harness(running(1, new Date(now - timeoutMs - 1)), { read: () => Promise.reject(new Error("Blend 502")) });
    await advanceFightImage(jobId, stale.deps);
    assert.deepEqual(stale.claims[0].problems, ["run unreadable"]);
});

test("Blend is not read while it blocks every caller", async () => {
    const blocked = new Date(now + 90_000);
    const { deps, calls } = harness(running(1), { blockedUntil: async () => blocked });
    assert.deepEqual(await advanceFightImage(jobId, deps), { wakeAt: blocked });
    assert.deepEqual(calls, []);

    const lifted = harness(running(1), { blockedUntil: async () => new Date(now - 1) });
    assert.deepEqual(await advanceFightImage(jobId, lifted.deps), { next: null });
    assert.deepEqual(lifted.calls, ["read"]);
});

test("a start that never recorded a run waits out the timeout, then fails and queues again", async () => {
    const unrecorded = { ...running(1), run_id: null, workflow_id: null, inputs: null, layout: null, runners: null };
    const fresh = harness({ ...unrecorded, updated_at: new Date(now - 60_000) });
    assert.deepEqual(await advanceFightImage(jobId, fresh.deps), { wakeAt: new Date(now - 60_000 + timeoutMs) });
    assert.equal(fresh.finished.length, 0);

    const stale = harness({ ...unrecorded, updated_at: new Date(now - timeoutMs - 1) }, { enqueue: async () => [nextId] });
    assert.deepEqual(await advanceFightImage(jobId, stale.deps), { next: nextId });
    assert.deepEqual(stale.finished[0].problems, ["start interrupted"]);
    assert.equal(stale.finished[0].requeue, true);
});

test("a finished or missing image needs nothing more", async () => {
    for (const status of ["ready", "failed", "cancelled"] as const) {
        const { deps, calls, enqueued } = harness({ ...running(1), status }, { enqueue: async (scope) => (enqueued.push(scope), [nextId]) });
        assert.deepEqual(await advanceFightImage(jobId, deps), { next: nextId }, status);
        assert.deepEqual([calls, enqueued], [[], [{ fightIds: [fightId] }]]);
    }
    const missing = harness(null);
    assert.deepEqual(await advanceFightImage(jobId, missing.deps), { next: null });
});

test("queueing opens images in scope and starts one workflow per new image", async () => {
    const { deps, enqueued, scheduled } = harness(null, {
        enqueue: async (scope) => (enqueued.push(scope), [jobId, nextId]),
    });
    assert.deepEqual(await queueFightImages({ userId: cast[0].user_id }, deps), { queued: 2 });
    assert.deepEqual(enqueued, [{ userId: cast[0].user_id }]);
    assert.deepEqual(scheduled, [jobId, nextId]);

    await withImagesDisabled(async () => {
        const disabled = harness(null);
        assert.deepEqual(await queueFightImages({ fightIds: [fightId] }, disabled.deps), { queued: 0 });
        assert.deepEqual(disabled.enqueued, []);
    });
});

test("the sweep queues every fight and starts a workflow for every open image, even when one start fails", async () => {
    const open = Array.from({ length: 45 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`);
    const { deps, enqueued, scheduled } = harness(null, {
        enqueue: async (scope) => (enqueued.push(scope), [open[0]]),
        open: async () => open,
        schedule: async (id) => {
            if (id === open[30]) throw new Error("queue unavailable");
            scheduled.push(id);
        },
    });
    assert.deepEqual(await sweepFightImages(deps), { queued: 1, started: 44, failed: 1, converted: 0 });
    assert.deepEqual(enqueued, ["all"]);
    assert.equal(scheduled.length, 44);
    assert.equal(new Set(scheduled).size, 44, "each open image is started once");
});

test("the sweep gives older ready images a WebP copy, and one that cannot convert does not stop the others", async () => {
    const broken = { id: "66666666-6666-4666-8666-666666666666", image_url: "https://supabase.tryblend.ai/gone.png" };
    const claims: Parameters<typeof fightImageDependencies.claimRetry>[1][] = [];
    const retries: string[] = [];
    const failedCopies: string[] = [];
    const saved: string[] = [];
    const { deps, failedCopies } = harness(null, {
        unconverted: async () => [broken, { id: jobId, image_url: image }],
        toWebp: async (url) => {
            if (url === broken.image_url) throw new Error("image 404");
            return Buffer.from("webp");
        },
        saveWebp: async (id) => void saved.push(id),
    });
    const summary = await sweepFightImages(deps);
    assert.equal(summary.converted, 1);
    assert.deepEqual(saved, [jobId]);
    assert.deepEqual(failedCopies, [broken.id]);
});

test("two steps retrying the same rejected picture start one paid redraw", async () => {
    let claimed = false;
    const { deps, starts, retries } = harness(running(1), {
        read: async () => completed(leftCheck),
        claimRetry: async () => {
            if (claimed) return false;
            claimed = true;
            return true;
        },
    });
    await Promise.all([advanceFightImage(jobId, deps), advanceFightImage(jobId, deps)]);
    assert.equal(starts.length, 1);
    assert.deepEqual(retries, ["run-new-1"]);
});

test("a failed retry start queues a fresh image only when the previous run never answered", async () => {
    const start = async () => { throw new Error("service unavailable"); };
    const stale = running(1, new Date(now - timeoutMs - 1));
    for (const read of [async () => pending, async () => Promise.reject(new Error("offline"))]) {
        const { deps, finished } = harness(stale, { read, start, enqueue: async () => [nextId] });
        assert.deepEqual(await advanceFightImage(jobId, deps), { next: nextId });
        assert.equal(finished[0].runId, null);
        assert.equal(finished[0].requeue, true);
    }
    const judged = harness(stale, { read: async () => completed(leftCheck), start });
    await advanceFightImage(jobId, judged.deps);
    assert.equal(judged.finished[0].requeue, false);

    const last = harness({ ...stale, attempts: fightImageConfiguration.maxAttempts }, { read: async () => pending });
    await advanceFightImage(jobId, last.deps);
    assert.equal(last.claims.length, 0);
    assert.equal(last.finished[0].requeue, undefined);
});
