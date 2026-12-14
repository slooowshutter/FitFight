import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GET as store } from "@/app/api/v1/me/custom-characters/route";
import { POST as claim } from "@/app/api/v1/me/custom-characters/purchases/route";
import { POST as advance } from "@/app/api/v1/me/custom-characters/[purchaseID]/advance/route";
import { POST as choose } from "@/app/api/v1/me/custom-characters/[purchaseID]/choose/route";
import { POST as label } from "@/app/api/v1/me/custom-characters/[purchaseID]/label/route";
import { POST as suggestions } from "@/app/api/v1/me/custom-characters/[purchaseID]/suggestions/route";
import {
    customCharacterAdvanceRequestSchema,
    customCharacterChooseRequestSchema,
    customCharacterClaimRequestSchema,
    customCharacterFreeClaimRequestSchema,
    customCharacterLabelRequestSchema,
    customCharacterStoreSchema,
    customCharacterSuggestionsRequestSchema,
    companionLinesBatchSchema,
    type CompanionLinesStep,
} from "@/lib/types/ai/custom-character";
import { blendWorkflowConfiguration } from "@/lib/blend/workflows";
import { blendConfiguration, createAiRunRequestSchema, type AiRunResponse, type CreateAiRunRequest } from "@/lib/types/ai/workflow";
import { ApiError } from "@/lib/http";
import { advanceCharacter, advanceCompanionLines, advanceCompanionLinesBestEffort } from "./paid-character";

test("paid character routes require authentication and reject caller-owned purchase metadata", async () => {
    const purchaseID = "22222222-2222-4222-8222-222222222222";
    const responses = await Promise.all([
        store(new Request("https://fitfight.app/api/v1/me/custom-characters"), { params: Promise.resolve({}) }),
        claim(new Request("https://fitfight.app/api/v1/me/custom-characters/purchases", {
            method: "POST", body: JSON.stringify({ signed_transaction: "receipt" }),
        }), { params: Promise.resolve({}) }),
        advance(new Request(`https://fitfight.app/api/v1/me/custom-characters/${purchaseID}/advance`, {
            method: "POST", body: JSON.stringify({ description: "Fox" }),
        }), { params: Promise.resolve({ purchaseID }) }),
        choose(new Request(`https://fitfight.app/api/v1/me/custom-characters/${purchaseID}/choose`, {
            method: "POST", body: JSON.stringify({ candidate_id: purchaseID }),
        }), { params: Promise.resolve({ purchaseID }) }),
    ]);
    assert.ok(responses.every((response) => response.status === 401));
    assert.equal(customCharacterClaimRequestSchema.safeParse({
        signed_transaction: "receipt", account_id: purchaseID,
    }).success, false);
    assert.equal(customCharacterAdvanceRequestSchema.safeParse({
        description: "Fox", product_id: "another-product",
    }).success, false);
    // Older apps send these exact bodies; they must stay valid.
    assert.equal(customCharacterClaimRequestSchema.safeParse({ signed_transaction: "receipt" }).success, true);
    assert.equal(customCharacterAdvanceRequestSchema.safeParse({ description: "Fox" }).success, true);
    assert.equal(customCharacterAdvanceRequestSchema.safeParse({ retry: true }).success, true);
    assert.equal(customCharacterChooseRequestSchema.safeParse({ candidate_id: "not-a-uuid" }).success, false);
});

test("paid portrait and fitness starts require no operator credit price", () => {
    const previousApiKey = process.env.AI_WORKFLOWS_OPENROUTER_API_KEY;
    const previousPrice = blendConfiguration.workflows.fitness.creditPrice;
    try {
        process.env.AI_WORKFLOWS_OPENROUTER_API_KEY = "test-only-openrouter-key";
        blendConfiguration.workflows.fitness.creditPrice = undefined;
        assert.equal(blendWorkflowConfiguration("avatar", true).creditPrice, 0);
        assert.equal(blendWorkflowConfiguration("fitness", true).creditPrice, 0);
        assert.throws(() => blendWorkflowConfiguration("fitness"), { code: "ai_unavailable" });
    } finally {
        blendConfiguration.workflows.fitness.creditPrice = previousPrice;
        if (previousApiKey === undefined) delete process.env.AI_WORKFLOWS_OPENROUTER_API_KEY;
        else process.env.AI_WORKFLOWS_OPENROUTER_API_KEY = previousApiKey;
    }
});


const purchaseID = "22222222-2222-4222-8222-222222222222";
const ownerID = "11111111-1111-4111-8111-111111111111";

test("label and suggestion routes require authentication before reading the body", async () => {
    const responses = await Promise.all([
        label(new Request(`https://fitfight.app/api/v1/me/custom-characters/${purchaseID}/label`, {
            method: "POST", body: JSON.stringify({ name: "Max", line: "Walks like rent is due." }),
        }), { params: Promise.resolve({ purchaseID }) }),
        suggestions(new Request(`https://fitfight.app/api/v1/me/custom-characters/${purchaseID}/suggestions`, {
            method: "POST", body: JSON.stringify({ attempt_id: purchaseID }),
        }), { params: Promise.resolve({ purchaseID }) }),
    ]);
    assert.ok(responses.every((response) => response.status === 401));
});

test("a saved name and line are trimmed single lines within 24 and 60 characters", () => {
    assert.deepEqual(customCharacterLabelRequestSchema.parse({ name: "  Max ", line: " Walks like rent is due. " }), {
        name: "Max", line: "Walks like rent is due.",
    });
    assert.ok(customCharacterLabelRequestSchema.safeParse({ name: "n".repeat(24), line: "l".repeat(60) }).success);
    for (const invalid of [
        { name: "n".repeat(25), line: "Fine" },
        { name: "Max", line: "l".repeat(61) },
        { name: " ", line: "Fine" },
        { name: "Max", line: "" },
        { name: "Max" },
        { name: "Max\nPower", line: "Fine" },
        { name: "Max", line: "One\rTwo" },
        { name: "Max", line: "Fine", purchase_id: purchaseID },
        { name: 4, line: "Fine" },
    ])
        assert.equal(customCharacterLabelRequestSchema.safeParse(invalid).success, false, JSON.stringify(invalid));
    assert.ok(customCharacterSuggestionsRequestSchema.safeParse({ attempt_id: purchaseID }).success);
    for (const invalid of [{}, { attempt_id: "again" }, { attempt_id: purchaseID, avoid: [] }])
        assert.equal(customCharacterSuggestionsRequestSchema.safeParse(invalid).success, false);
});

test("a description the server counts over 1000 is cut at a whole character, so a paid claim is always saved", () => {
    // The app counted what people see, so 1000 characters with emoji, flags or accents arrive over 1000 UTF-16 units.
    const family = "👨🏻‍👩🏻‍👧🏻‍👦🏻";
    const accent = "e\u0301";
    for (const [sent, saved] of [
        ["a".repeat(1000), "a".repeat(1000)],
        [`  ${"a".repeat(999)}😀`, "a".repeat(999)],
        ["a".repeat(990) + "😀".repeat(10), "a".repeat(990) + "😀".repeat(5)],
        [`${"a".repeat(999)}🇫🇷`, "a".repeat(999)],
        [`${"a".repeat(998)}\r\nb`, "a".repeat(998)],
        [accent.repeat(1000), accent.repeat(500)],
        [family.repeat(1000), family.repeat(52)],
        [`a${"\u0301".repeat(1500)}`, `a${"\u0301".repeat(999)}`],
    ]) {
        assert.deepEqual([
            customCharacterClaimRequestSchema.parse({ signed_transaction: "receipt", description: sent }).description,
            customCharacterFreeClaimRequestSchema.parse({ description: sent }).description,
            customCharacterAdvanceRequestSchema.parse({ description: sent }).description,
        ], [saved, saved, saved]);
        assert.ok(createAiRunRequestSchema.safeParse({ workflow: "avatar", parameters: { description: saved } }).success);
    }
});

test("suggestions use the owner's newest installation language: French only when it is French", async () => {
    for (const [locale, language] of [["fr", "fr"], ["en", "en"], [null, "en"], ["de", "en"]] as const) {
        const started: CreateAiRunRequest[] = [];
        const changed = await advanceCompanionLines(ownerID, purchaseID, null, {
            prepare: async (): Promise<CompanionLinesStep> => ({
                kind: "start",
                key: "44444444-4444-4444-8444-444444444444",
                description: "A pigeon in a hoodie",
                avatarRequestId: "55555555-5555-4555-8555-555555555555",
                locale,
                avoid: [{ name: "Max", line: "Walks like rent is due." }],
            }),
            start: async (owner, input, key, _deps, resource) => {
                assert.equal(owner, ownerID);
                assert.equal(key, "44444444-4444-4444-8444-444444444444");
                assert.equal(resource, purchaseID);
                started.push(input);
                return { request_id: key, workflow: "companion_lines", status: "pending", poll_after_seconds: 3 };
            },
            read: async () => assert.fail("A start step reads nothing"),
        });
        assert.deepEqual(started, [{
            workflow: "companion_lines",
            parameters: {
                avatar_request_id: "55555555-5555-4555-8555-555555555555",
                description: "A pigeon in a hoodie",
                language,
                avoid: [{ name: "Max", line: "Walks like rent is due." }],
            },
        }]);
        assert.equal(changed, true);
    }
});

test("a running batch is read on every advance and a finished one starts nothing", async () => {
    const read: string[] = [];
    const deps = (step: CompanionLinesStep, settled = false) => ({
        prepare: async () => step,
        start: async () => assert.fail("Nothing to start"),
        read: async (_owner: string, requestId: string): Promise<AiRunResponse> => {
            read.push(requestId);
            return settled
                ? { request_id: requestId, workflow: "companion_lines", status: "failed", code: "ai_failed", error: "Failed" }
                : { request_id: requestId, workflow: "companion_lines", status: "running", poll_after_seconds: 10 };
        },
    });
    // Only a settled batch changes the character, so advance reads the store again only then.
    assert.equal(await advanceCompanionLines(ownerID, purchaseID, null, deps({ kind: "pending", requestId: purchaseID })), false);
    assert.equal(await advanceCompanionLines(ownerID, purchaseID, null, deps({ kind: "pending", requestId: purchaseID }, true)), true);
    assert.equal(await advanceCompanionLines(ownerID, purchaseID, null, deps({ kind: "none" })), false);
    assert.deepEqual(read, [purchaseID, purchaseID]);
});

test("the background suggestion step never breaks poses: rejections are kept quiet or logged without text", async (t) => {
    const errors = t.mock.method(console, "error", () => {});
    assert.equal(await advanceCompanionLinesBestEffort(ownerID, purchaseID, async () => true), true);
    for (const code of ["ai_busy", "ai_unavailable", "ai_rate_limited", "ai_daily_limit", "ai_in_progress"] as const)
        assert.equal(await advanceCompanionLinesBestEffort(ownerID, purchaseID, async () => {
            throw new ApiError(503, code, "Deferred");
        }), false);
    assert.equal(errors.mock.callCount(), 0);
    assert.equal(await advanceCompanionLinesBestEffort(ownerID, purchaseID, async () => {
        throw new ApiError(502, "ai_status_unavailable", "Walks like rent is due.");
    }), false);
    assert.deepEqual(errors.mock.calls.map((call) => call.arguments), [[
        "fitfight_companion_lines_failed",
        JSON.stringify({ error_code: "ai_status_unavailable", purchase_id: purchaseID }),
    ]]);
    await assert.rejects(advanceCompanionLinesBestEffort(ownerID, purchaseID, async () => {
        throw new TypeError("Unexpected");
    }), TypeError);
});

test("a background character pass is done once its starts, push and first suggestions went through", async () => {
    const calls: unknown[][] = [];
    const deps = {
        owner: async (id: string) => {
            calls.push(["owner", id]);
            return ownerID;
        },
        advance: async (...args: unknown[]) => calls.push(["advance", ...args]),
        lines: async (...args: unknown[]) => {
            calls.push(["lines", ...args]);
            return true;
        },
        defer: async () => assert.fail("Nothing failed"),
    };
    assert.equal(await advanceCharacter(purchaseID, 0, deps), null);
    assert.deepEqual(calls, [["owner", purchaseID], ["advance", ownerID, purchaseID], ["lines", ownerID, purchaseID, null]]);
    // A purchase whose Apple account has no user yet has nobody to draw for.
    assert.equal(await advanceCharacter(purchaseID, 0, { ...deps, owner: async () => null }), null);
    assert.equal(calls.length, 3);
});

test("a character that only its owner or support can unblock is deferred; anything else is retried with backoff", async () => {
    for (const code of ["not_found", "character_refunded", "profile_missing", "validation", "character_retry_limit",
        "ai_request_conflict"] as const) {
        const deferred: string[] = [];
        assert.equal(await advanceCharacter(purchaseID, 3, {
            owner: async () => ownerID,
            advance: async () => {
                throw new ApiError(409, code, "Final");
            },
            lines: async () => assert.fail("The character failed first"),
            defer: async (id) => {
                deferred.push(id);
            },
        }), null);
        assert.deepEqual(deferred, [purchaseID], code);
    }
    const retry = (error: Error, attempt: number, failLines = false) => advanceCharacter(purchaseID, attempt, {
        owner: async () => ownerID,
        advance: async () => {
            if (!failLines) throw error;
        },
        lines: async () => {
            throw error;
        },
        defer: async () => assert.fail("A retryable failure is not deferred"),
    });
    const minutes = (wake: Date | null) => {
        assert.ok(wake);
        return Math.round((wake.getTime() - Date.now()) / 60_000);
    };
    assert.equal(minutes(await retry(new ApiError(503, "ai_busy", "Busy", undefined, { retry_after_seconds: 180 }), 5)), 3);
    for (const [attempt, expected] of [[0, 1], [1, 2], [2, 4], [5, 32], [6, 60], [20, 60]] as const)
        assert.equal(minutes(await retry(new ApiError(409, "ai_in_progress", "Busy"), attempt)), expected);
    for (const code of ["ai_status_unavailable", "ai_start_unconfirmed", "ai_unavailable"] as const)
        assert.equal(minutes(await retry(new ApiError(503, code, "Retry"), 0)), 1, code);
    // A first suggestion batch that could not start is retried too, unlike in the best-effort step.
    assert.equal(minutes(await retry(new ApiError(503, "ai_busy", "Busy"), 1, true)), 2);
    await assert.rejects(retry(new TypeError("Unexpected"), 0), TypeError);
});

test("stored suggestions are read as saved, even past today's limits", () => {
    const stored = { name: "n".repeat(30), line: "Two\nlines and ".repeat(6) };
    const batch = {
        id: purchaseID,
        resource_id: purchaseID,
        idempotency_key: ownerID,
        status: "completed",
        result: { options: [stored] },
    };
    assert.deepEqual(companionLinesBatchSchema.parse(batch).result?.options, [stored]);
    assert.equal(customCharacterLabelRequestSchema.safeParse(stored).success, false);
});

test("suggestion batches are free for a character and closed to credit starts", () => {
    const previousApiKey = process.env.AI_WORKFLOWS_OPENROUTER_API_KEY;
    try {
        process.env.AI_WORKFLOWS_OPENROUTER_API_KEY = "test-only-openrouter-key";
        assert.equal(blendWorkflowConfiguration("companion_lines", true).creditPrice, 0);
        assert.throws(() => blendWorkflowConfiguration("companion_lines"), { code: "ai_unavailable" });
    } finally {
        if (previousApiKey === undefined) delete process.env.AI_WORKFLOWS_OPENROUTER_API_KEY;
        else process.env.AI_WORKFLOWS_OPENROUTER_API_KEY = previousApiKey;
    }
    assert.equal(blendConfiguration.workflows.companion_lines.creditPrice, undefined);
});

test("the store fixture with suggestions matches the server contract", () => {
    const fixture: unknown = JSON.parse(readFileSync(
        new URL("../../../../contracts/fixtures/custom-character-store.json", import.meta.url), "utf8",
    ));
    assert.deepEqual(customCharacterStoreSchema.parse(fixture), fixture);
});
