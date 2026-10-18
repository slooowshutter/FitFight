import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { ApiError } from "@/lib/http";
import { requireAiOperator } from "./operators";
import { settleAiRequest, sweepAiWork } from "./reconciliation";
import { aiRequestWorkflow, characterWorkflow } from "@/lib/workflows/ai";
import {
    aiAllowanceSchema,
    aiCreditAdjustmentSchema,
    aiRecoverySchema,
} from "@/lib/types/ai/credits";
import { aiRequestRecordSchema, type AiRequestRecord } from "@/lib/types/ai/request";
import { setAiHttpLogWriter } from "@/lib/observability/ai-request-log";
import { setServerErrorLogWriter } from "@/lib/observability/server-error-log";

const userId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const originalOperator = process.env.FITFIGHT_ADMIN_USER_ID;
after(() => {
    if (originalOperator === undefined)
        delete process.env.FITFIGHT_ADMIN_USER_ID;
    else process.env.FITFIGHT_ADMIN_USER_ID = originalOperator;
    setAiHttpLogWriter(null);
    setServerErrorLogWriter(null);
});

function pendingRequest(id = requestId) {
    return aiRequestRecordSchema.parse({
        id,
        user_id: userId,
        workflow: "avatar",
        description: "Fox",
        resource_id: null,
        idempotency_key: id,
        request_hash: "a".repeat(64),
        workflow_version: { workflowId: "avatar", versionId: "pinned" },
        run_handle: { workflowId: "avatar", versionId: "pinned", runId: id },
        status: "pending",
        result: null,
        error_code: null,
        source_request_ids: [],
        credit_price: 1,
        credit_state: "reserved",
        created_at: new Date(),
        updated_at: new Date(),
        next_poll_at: new Date(),
        lease_token: null,
        lease_expires_at: null,
        admitted_at: new Date(),
        submission_attempted_at: new Date(),
        acknowledged_at: new Date(),
        terminal_observed_at: null,
        provider_completed_at: null,
        settled_at: null,
        recovery_actor: null,
        recovery_operation_key: null,
        recovery_evidence: null,
    });
}

test("allowance fixture and operator boundaries do not permit client-selected prices or grants", () => {
    const raw: unknown = JSON.parse(
        readFileSync(
            new URL(
                "../../../../contracts/fixtures/ai-allowance.json",
                import.meta.url,
            ),
            "utf8",
        ),
    );
    assert.deepEqual(aiAllowanceSchema.parse(raw), {
        available: 2,
        reserved: 1,
        avatar_price: 1,
    });
    delete process.env.FITFIGHT_ADMIN_USER_ID;
    assert.throws(
        () => requireAiOperator(userId),
        (error: unknown) => error instanceof ApiError && error.status === 403,
    );
    process.env.FITFIGHT_ADMIN_USER_ID = userId;
    assert.doesNotThrow(() => requireAiOperator(userId));
    assert.throws(() => requireAiOperator(requestId));
    const grant = {
        kind: "grant",
        user_id: userId,
        operation_key: requestId,
        quantity: 1,
        reason: "explicit_grant",
    };
    assert.ok(aiCreditAdjustmentSchema.safeParse(grant).success);
    const mixedCaseKey = "ABCDEFAB-1234-4234-8234-ABCDEFABCDEF";
    assert.equal(
        aiCreditAdjustmentSchema.parse({
            ...grant,
            operation_key: mixedCaseKey,
        }).operation_key,
        mixedCaseKey.toLowerCase(),
    );
    for (const invalid of [
        { ...grant, quantity: -1 },
        { ...grant, actor: userId },
        { ...grant, price: 1 },
    ]) {
        assert.equal(
            aiCreditAdjustmentSchema.safeParse(invalid).success,
            false,
        );
    }
    assert.equal(
        aiRecoverySchema.safeParse({
            action: "confirm_not_accepted",
            operation_key: requestId,
        }).success,
        false,
    );
});

function seconds(wake: Date | null) {
    assert.ok(wake);
    return Math.round((wake.getTime() - Date.now()) / 1000);
}

function settleDeps(request: AiRequestRecord | null, overrides: Partial<Parameters<typeof settleAiRequest>[1]> = {}) {
    return {
        load: async () => request,
        read: async () => assert.fail("Nothing is due"),
        advance: async () => assert.fail("Nothing settled"),
        startCharacter: async () => assert.fail("Nothing to retry"),
        ...overrides,
    };
}

test("a background check reads only once the app's own poll is due, at most every 20 s, 15 s for suggestions", async () => {
    const soon = new Date(Date.now() + 5_000);
    const later = new Date(Date.now() + 60_000);
    assert.equal(seconds(await settleAiRequest(requestId, settleDeps({ ...pendingRequest(), next_poll_at: soon }))), 20);
    assert.equal(seconds(await settleAiRequest(requestId, settleDeps({
        ...pendingRequest(), workflow: "companion_lines", next_poll_at: soon,
    }))), 15);
    assert.equal(seconds(await settleAiRequest(requestId, settleDeps({ ...pendingRequest(), next_poll_at: later }))), 60);
    assert.equal(seconds(await settleAiRequest(requestId, settleDeps({ ...pendingRequest(), lease_expires_at: later }))), 60);
    // A start still in flight is checked when its lease ends; the load then marks an abandoned one start_unconfirmed.
    const starting = { ...pendingRequest(), status: "starting" as const, run_handle: null };
    assert.equal(seconds(await settleAiRequest(requestId, settleDeps({
        ...starting, lease_expires_at: new Date(Date.now() + 25_000),
    }))), 25);
    assert.equal(seconds(await settleAiRequest(requestId, settleDeps({ ...starting, lease_expires_at: new Date() }))), 20);
    const reads: unknown[][] = [];
    const wake = await settleAiRequest(requestId, settleDeps({ ...pendingRequest(), status: "running" }, {
        read: async (...args) => {
            reads.push(args);
            return { request_id: requestId, workflow: "avatar", status: "running", poll_after_seconds: 3 };
        },
    }));
    assert.deepEqual(reads, [[userId, requestId, undefined, "reconciler"]]);
    assert.equal(seconds(wake), 20);
    assert.equal(await settleAiRequest(requestId, settleDeps(null)), null);
});

test("a busy or unreachable Blend is checked again later; other rejections end the workflow", async () => {
    for (const [error, expected] of [
        [new ApiError(503, "ai_busy", "Busy", undefined, { retry_after_seconds: 45 }), 45],
        [new ApiError(503, "ai_busy", "Busy"), 30],
        [new ApiError(503, "ai_unavailable", "Unavailable"), 30],
        [new ApiError(503, "ai_status_unavailable", "Uncertain", undefined, { retry_after_seconds: 5 }), 20],
        [new ApiError(404, "not_found", "Gone"), null],
        [new ApiError(502, "ai_invalid_result", "Invalid"), null],
    ] as const) {
        const wake = await settleAiRequest(requestId, settleDeps(pendingRequest(), {
            read: async () => {
                throw error;
            },
        }));
        assert.equal(wake === null ? null : seconds(wake), expected, error.code);
    }
    await assert.rejects(settleAiRequest(requestId, settleDeps(pendingRequest(), {
        read: async () => {
            throw new TypeError("Unexpected");
        },
    })), TypeError);
});

test("a settled portrait or pose run advances its character at once, and a deferred one gets the character's workflow", async () => {
    const purchaseId = "33333333-3333-4333-8333-333333333333";
    const calls: string[] = [];
    const completed = {
        request_id: requestId,
        workflow: "avatar" as const,
        status: "completed" as const,
        data: { image_url: "https://cdn.tryblend.ai/avatar.png" },
    };
    for (const retry of [null, new Date(Date.now() + 60_000)]) {
        const wake = await settleAiRequest(requestId, settleDeps({ ...pendingRequest(), resource_id: purchaseId }, {
            read: async () => completed,
            advance: async (id, attempt) => {
                calls.push(`advance:${id}:${attempt}`);
                return retry;
            },
            startCharacter: async (id) => {
                calls.push(`start:${id}`);
            },
        }));
        assert.equal(wake, null);
    }
    assert.deepEqual(calls, [`advance:${purchaseId}:0`, `advance:${purchaseId}:0`, `start:${purchaseId}`]);
    // A run the app already settled advances the same way, without another read.
    calls.length = 0;
    await settleAiRequest(requestId, settleDeps({ ...pendingRequest(), status: "failed", resource_id: purchaseId }, {
        advance: async (id) => {
            calls.push(`advance:${id}`);
            return null;
        },
    }));
    assert.deepEqual(calls, [`advance:${purchaseId}`]);
    // Suggestion batches, unconfirmed starts and requests outside a purchase have no character to advance.
    for (const request of [
        { ...pendingRequest(), status: "completed" as const, workflow: "companion_lines" as const, resource_id: purchaseId },
        { ...pendingRequest(), status: "start_unconfirmed" as const, resource_id: purchaseId },
        { ...pendingRequest(), status: "completed" as const },
    ])
        assert.equal(await settleAiRequest(requestId, settleDeps(request)), null);
});

test("the sweep starts one workflow per open request and due character, twenty at a time, counts a failed start, then the backfill", async () => {
    const purchaseId = "33333333-3333-4333-8333-333333333333";
    const requests = Array.from({ length: 45 }, (_, index) => `request-${index}`);
    const started: [unknown, string][] = [];
    let running = 0;
    let most = 0;
    const lines: unknown[][] = [];
    const result = await sweepAiWork({
        requests: async () => requests,
        characters: async () => [{ id: purchaseId, userId }],
        lines: async () => [{ id: purchaseId, userId }, { id: requestId, userId }],
        start: async (workflow, id) => {
            most = Math.max(most, ++running);
            await new Promise((resolve) => setImmediate(resolve));
            running--;
            if (id === "request-7") throw new Error("Queue unavailable");
            started.push([workflow, id]);
        },
        advanceLines: async (...args) => {
            lines.push(args);
            if (args[1] === requestId) throw new ApiError(503, "ai_busy", "Busy");
            return true;
        },
    });
    assert.equal(most, 20);
    assert.deepEqual(started, [
        ...requests.filter((id) => id !== "request-7").map((id) => [aiRequestWorkflow, id]),
        [characterWorkflow, purchaseId],
    ]);
    assert.deepEqual(lines, [[userId, purchaseId, null], [userId, requestId, null]]);
    assert.deepEqual(result, { ai_requests: 45, characters: 1, failed: 1, suggestion_batches: 1 });
});

test("allowance and operator routes require authentication; cron cannot be called with a user token", async () => {
    setAiHttpLogWriter(async () => {});
    setServerErrorLogWriter(async () => {});
    const allowance = await import("@/app/api/v1/ai/allowance/route");
    const credits = await import("@/app/api/internal/ai/credits/route");
    const recovery = await import(
        "@/app/api/internal/ai/requests/[requestID]/recover/route"
    );
    const cron = await import("@/app/api/internal/ai/reconcile/route");
    const responses = [
        await allowance.GET(
            new Request("https://fitfight.app/api/v1/ai/allowance"),
            { params: Promise.resolve({}) },
        ),
        await credits.POST(
            new Request("https://fitfight.app/api/internal/ai/credits", {
                method: "POST",
                body: "not-json",
            }),
            { params: Promise.resolve({}) },
        ),
        await recovery.POST(
            new Request(
                "https://fitfight.app/api/internal/ai/requests/id/recover",
                { method: "POST", body: "not-json" },
            ),
            { params: Promise.resolve({ requestID: "invalid" }) },
        ),
    ];
    assert.ok(responses.every((response) => response.status === 401));
    const original = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-only-cron-secret";
    try {
        const response = await cron.GET(
            new Request("https://fitfight.app/api/internal/ai/reconcile", {
                headers: { Authorization: "Bearer a-user-token" },
            }),
            { params: Promise.resolve({}) },
        );
        assert.equal(response.status, 401);
    } finally {
        if (original === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = original;
    }
});
