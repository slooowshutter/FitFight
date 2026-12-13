import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import postgres from "postgres";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { appleCustomCharacterTransactionSchema, customCharacterProductId } from "@/lib/types/apple/custom-character-purchase";
import { readAiLibrary } from "./ai-library-supabase-query";
import { reserveAiRequest, finishAiRequestAttempt } from "./ai-requests-supabase-query";
import {
    readCustomCharacterStore,
    recordCustomCharacterTransaction,
    prepareCustomCharacterStage,
    dueCustomCharacterPurchases,
    chooseCustomCharacterPortrait,
    claimCustomCharacterPush,
    claimFreeCustomCharacter,
    giftFreeCharacters,
    dueCompanionLines,
    prepareCompanionLines,
    readCompanionLabel,
    readCustomCharacterOwner,
    saveCustomCharacterLabel,
} from "./custom-characters-supabase-query";
import { readSharedProfile, updateProfileSettings } from "./shared-profiles-supabase-query";
import { readSpecialStore } from "./specials-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.APPLE_IAP_ENVIRONMENT = "Sandbox";
const database = postgres(env.DATABASE_URL, { max: 5 });
after(() => database.end());
const version = { workflowId: "paid-character-test", versionId: "published-test" };
const limits = { globalDailyStarts: 100, globalDailyChecks: 100, globalConcurrentRuns: 10, providerRequestsPerMinute: 100 };

test("each verified consumable funds exactly one recoverable portrait and five-image set", async (context) => {
    const owner = randomUUID();
    const other = randomUUID();
    await database`insert into auth.users (id) values (${owner}), (${other})`;
    await database`update private.ai_provider_budget set requests = 0, starts = 0, remaining = null,
        reset_at = null, blocked_until = null, window_started_at = clock_timestamp(),
        starts_day = (clock_timestamp() at time zone 'UTC')::date where provider = 'blend'`;
    const account = (await readSpecialStore(owner, database)).app_account_token;
    const otherAccount = (await readSpecialStore(other, database)).app_account_token;
    context.after(async () => {
        await database`delete from private.ai_library_images where user_id in (${owner}, ${other})`;
        await database`delete from private.ai_requests where user_id in (${owner}, ${other})`;
        await database`delete from private.custom_character_purchases where account_id in (${account}, ${otherAccount})`;
        await database`delete from private.special_accounts where id in (${account}, ${otherAccount})`;
        await database`delete from auth.users where id in (${owner}, ${other})`;
    });
    const transactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
    const receipt = appleCustomCharacterTransactionSchema.parse({
        transactionId,
        originalTransactionId: transactionId,
        bundleId: "com.fitfight.mvp",
        productId: customCharacterProductId,
        environment: "Sandbox",
        type: "Consumable",
        inAppOwnershipType: "PURCHASED",
        quantity: 1,
        appAccountToken: account,
        purchaseDate: Date.now(),
        signedDate: Date.now() + 1_000,
    });
    const first = await recordCustomCharacterTransaction(receipt, database);
    assert.equal(first.refunded, false);
    assert.equal((await recordCustomCharacterTransaction(receipt, database)).purchase_id, first.purchase_id);
    await assert.rejects(recordCustomCharacterTransaction({ ...receipt, appAccountToken: otherAccount }, database), {
        code: "character_account",
    });
    assert.equal((await readCustomCharacterStore(owner, database)).characters[0].status, "ready");
    assert.equal((await readCustomCharacterStore(other, database)).characters.length, 0);

    const start = await prepareCustomCharacterStage(owner, first.purchase_id, { description: "A fox with green glasses" }, database);
    assert.equal(start.kind, "avatar");
    if (start.kind !== "avatar") assert.fail("Expected portrait stage");
    assert.deepEqual(await prepareCustomCharacterStage(owner, first.purchase_id, {}, database), start);
    await assert.rejects(prepareCustomCharacterStage(other, first.purchase_id, {}, database), { status: 404 });
    await assert.rejects(prepareCustomCharacterStage(owner, first.purchase_id, { description: "Another fox" }, database), { status: 409 });
    const avatarInput = {
        workflow: "avatar" as const,
        resourceId: first.purchase_id,
        idempotencyKey: start.key,
        requestHash: "a".repeat(64),
        version,
        creditPrice: 0,
        sourceRequestIds: [],
        description: start.description,
    };
    await assert.rejects(reserveAiRequest(other, avatarInput, limits, database), { code: "character_purchase_required" });
    await assert.rejects(reserveAiRequest(owner, { ...avatarInput, idempotencyKey: randomUUID() }, limits, database), { code: "ai_request_conflict" });
    const admitted = await reserveAiRequest(owner, avatarInput, limits, database);
    assert.equal(admitted.shouldStart, true);
    const recovered = await reserveAiRequest(owner, avatarInput, limits, database);
    assert.equal(recovered.request.id, admitted.request.id);
    assert.equal((await database`select count(*)::int as count from private.ai_balance_events where request_id = ${admitted.request.id}`)[0].count, 0);
    assert.ok(admitted.request.lease_token);
    await finishAiRequestAttempt(owner, admitted.request.id, admitted.request.lease_token, {
        status: "completed",
        runHandle: { ...version, runId: randomUUID() },
        result: { image_url: "https://cdn.tryblend.ai/paid-portrait.png" },
        errorCode: null,
    }, {}, database);
    assert.equal((await readCustomCharacterStore(owner, database)).characters[0].stage, "fitness");
    assert.ok((await dueCustomCharacterPurchases(database)).some((item) => item.id === first.purchase_id));

    const fitness = await prepareCustomCharacterStage(owner, first.purchase_id, {}, database);
    assert.equal(fitness.kind, "fitness");
    if (fitness.kind !== "fitness") assert.fail("Expected fitness stage");
    assert.equal(fitness.avatarRequestId, admitted.request.id);
    const fitnessInput = {
        workflow: "fitness" as const,
        resourceId: first.purchase_id,
        idempotencyKey: fitness.key,
        requestHash: "b".repeat(64),
        version,
        creditPrice: 0,
        sourceRequestIds: [admitted.request.id],
        description: fitness.description,
    };
    const fitnessRun = await reserveAiRequest(owner, fitnessInput, limits, database);
    assert.equal(fitnessRun.shouldStart, true);
    if (!fitnessRun.shouldStart) assert.fail("Expected first fitness admission");
    assert.deepEqual(fitnessRun.portraits, ["https://cdn.tryblend.ai/paid-portrait.png"]);
    assert.ok(fitnessRun.request.lease_token);
    const stages = ["resting", "soft", "average", "fit", "strong"];
    const images = Object.fromEntries(stages.map((stage) => [stage, `https://cdn.tryblend.ai/paid-${stage}.png`]));
    await finishAiRequestAttempt(owner, fitnessRun.request.id, fitnessRun.request.lease_token, {
        status: "completed",
        runHandle: { ...version, runId: randomUUID() },
        result: images,
        errorCode: null,
    }, {}, database);
    assert.equal((await readCustomCharacterStore(owner, database)).characters[0].status, "complete");
    assert.equal((await readAiLibrary(owner, database)).find((item) => item.request_id === fitnessRun.request.id)?.images.length, 5);
    // A finished character stays due only until its ready push is claimed.
    assert.equal((await dueCustomCharacterPurchases(database)).some((item) => item.id === first.purchase_id), true);
    await database`update private.custom_character_purchases set poses_notified_at = now() where id = ${first.purchase_id}`;
    assert.equal((await dueCustomCharacterPurchases(database)).some((item) => item.id === first.purchase_id), false);
    assert.deepEqual(await prepareCustomCharacterStage(owner, first.purchase_id, {}, database), {
        kind: "existing", requestId: fitnessRun.request.id,
    });

    await database`update public.profiles set companion_id = 'custom', companion_prompt = ${start.description},
        companion_image_url = ${images.resting} where id = ${owner}`;
    const refunded = appleCustomCharacterTransactionSchema.parse({ ...receipt,
        signedDate: receipt.signedDate + 2_000, revocationDate: receipt.signedDate + 1_000,
    });
    assert.equal((await recordCustomCharacterTransaction(refunded, database)).refunded, true);
    assert.equal((await readAiLibrary(owner, database)).some((item) => item.request_id === fitnessRun.request.id), false);
    assert.equal((await database`select companion_image_url from public.profiles where id = ${owner}`)[0].companion_image_url, null);
    await recordCustomCharacterTransaction(receipt, database);
    assert.equal((await readCustomCharacterStore(owner, database)).characters[0].status, "refunded");
    await recordCustomCharacterTransaction(appleCustomCharacterTransactionSchema.parse({
        ...receipt, signedDate: refunded.signedDate + 1_000,
    }), database);
    assert.equal((await readCustomCharacterStore(owner, database)).characters[0].status, "complete");
    assert.equal((await readAiLibrary(owner, database)).find((item) => item.request_id === fitnessRun.request.id)?.images.length, 5);

    const secondTransactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
    const second = await recordCustomCharacterTransaction(appleCustomCharacterTransactionSchema.parse({
        ...receipt, transactionId: secondTransactionId, originalTransactionId: secondTransactionId,
    }), database);
    assert.notEqual(second.purchase_id, first.purchase_id);
    assert.equal((await readCustomCharacterStore(owner, database)).characters.length, 2);
    assert.equal((await readCustomCharacterStore(owner, database)).characters.find((item) => item.id === second.purchase_id)?.status, "ready");
    const secondStart = await prepareCustomCharacterStage(owner, second.purchase_id, { description: "A blue heron" }, database);
    assert.equal(secondStart.kind, "avatar");
    if (secondStart.kind !== "avatar") assert.fail("Expected a new portrait stage");
    const secondRun = await reserveAiRequest(owner, {
        ...avatarInput, resourceId: second.purchase_id, idempotencyKey: secondStart.key,
        description: secondStart.description, requestHash: "c".repeat(64),
    }, limits, database);
    assert.ok(secondRun.request.lease_token);
    await finishAiRequestAttempt(owner, secondRun.request.id, secondRun.request.lease_token, {
        status: "failed", runHandle: null, result: null, errorCode: "ai_failed",
    }, {}, database);
    assert.equal((await readCustomCharacterStore(owner, database)).characters.find((item) => item.id === second.purchase_id)?.status, "retryable");
    assert.equal((await dueCustomCharacterPurchases(database)).some((item) => item.id === second.purchase_id), false);
    const secondRetry = await prepareCustomCharacterStage(owner, second.purchase_id, { retry: true }, database);
    assert.equal(secondRetry.kind, "avatar");
    if (secondRetry.kind !== "avatar") assert.fail("Expected a portrait retry");
    assert.notEqual(secondRetry.key, secondStart.key);

    const otherTransactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
    const otherPurchase = await recordCustomCharacterTransaction(appleCustomCharacterTransactionSchema.parse({
        ...receipt, transactionId: otherTransactionId, originalTransactionId: otherTransactionId, appAccountToken: otherAccount,
    }), database);
    const otherStart = await prepareCustomCharacterStage(other, otherPurchase.purchase_id, { description: "A gray owl" }, database);
    if (otherStart.kind !== "avatar") assert.fail("Expected a portrait stage");
    assert.ok((await dueCustomCharacterPurchases(database)).some((item) => item.id === otherPurchase.purchase_id));
    const blocker = await reserveAiRequest(other, {
        ...avatarInput, resourceId: null, idempotencyKey: randomUUID(), requestHash: "d".repeat(64), description: "An unpaid owl",
    }, limits, database);
    assert.equal(blocker.shouldStart, true);
    const otherInput = {
        ...avatarInput, resourceId: otherPurchase.purchase_id, idempotencyKey: otherStart.key,
        requestHash: "e".repeat(64), description: otherStart.description,
    };
    await assert.rejects(reserveAiRequest(other, otherInput, limits, database), { code: "ai_in_progress" });
    assert.equal((await dueCustomCharacterPurchases(database)).some((item) => item.id === otherPurchase.purchase_id), false);
    assert.ok(blocker.request.lease_token);
    await finishAiRequestAttempt(other, blocker.request.id, blocker.request.lease_token, {
        status: "failed", runHandle: null, result: null, errorCode: "ai_failed",
    }, {}, database);
    assert.ok((await dueCustomCharacterPurchases(database)).some((item) => item.id === otherPurchase.purchase_id));

    const otherRun = await reserveAiRequest(other, otherInput, limits, database);
    assert.equal(otherRun.shouldStart, true);
    await assert.rejects(prepareCustomCharacterStage(other, otherPurchase.purchase_id, { description: "A white owl" }, database), {
        code: "ai_request_conflict",
    });
    assert.ok(otherRun.request.lease_token);
    await finishAiRequestAttempt(other, otherRun.request.id, otherRun.request.lease_token, {
        status: "failed", runHandle: null, result: null, errorCode: "ai_failed",
    }, {}, database);
    const renamed = await prepareCustomCharacterStage(other, otherPurchase.purchase_id, { description: "A white owl" }, database);
    if (renamed.kind !== "avatar") assert.fail("Expected a portrait for the new description");
    assert.equal(renamed.description, "A white owl");
    assert.notEqual(renamed.key, otherStart.key);
    assert.equal((await readCustomCharacterStore(other, database)).characters[0].description, "A white owl");
    await assert.rejects(reserveAiRequest(other, { ...otherInput, idempotencyKey: renamed.key }, limits, database), {
        code: "ai_request_conflict",
    });
    const renamedRun = await reserveAiRequest(other, {
        ...otherInput, idempotencyKey: renamed.key, requestHash: "f".repeat(64), description: renamed.description,
    }, limits, database);
    assert.equal(renamedRun.shouldStart, true);
    assert.equal(renamedRun.request.description, "A white owl");
});

test("a description saved at claim draws three portraits; the owner picks one and only it feeds the poses", async (context) => {
    const owner = randomUUID();
    await database`insert into auth.users (id) values (${owner})`;
    await database`update private.ai_provider_budget set requests = 0, starts = 0, remaining = null,
        reset_at = null, blocked_until = null, window_started_at = clock_timestamp(),
        starts_day = (clock_timestamp() at time zone 'UTC')::date where provider = 'blend'`;
    const account = (await readSpecialStore(owner, database)).app_account_token;
    context.after(async () => {
        await database`delete from private.ai_library_images where user_id = ${owner}`;
        await database`delete from private.ai_requests where user_id = ${owner}`;
        await database`delete from private.custom_character_portraits where purchase_id in (
            select id from private.custom_character_purchases where account_id = ${account})`;
        await database`delete from private.custom_character_purchases where account_id = ${account}`;
        await database`delete from private.special_accounts where id = ${account}`;
        await database`delete from auth.users where id = ${owner}`;
    });
    const transactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
    const receipt = appleCustomCharacterTransactionSchema.parse({
        transactionId,
        originalTransactionId: transactionId,
        bundleId: "com.fitfight.mvp",
        productId: customCharacterProductId,
        environment: "Sandbox",
        type: "Consumable",
        inAppOwnershipType: "PURCHASED",
        quantity: 1,
        appAccountToken: account,
        purchaseDate: Date.now(),
        signedDate: Date.now() + 1_000,
    });
    const claim = await recordCustomCharacterTransaction(receipt, database, "A red panda in a tracksuit");
    assert.equal((await recordCustomCharacterTransaction(receipt, database, "Another words")).purchase_id, claim.purchase_id);
    let character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.equal(character.description, "A red panda in a tracksuit");
    assert.equal(character.phase, "portraits");
    assert.equal(character.status, "generating");
    assert.equal(character.candidates.length, 3);
    assert.ok((await dueCustomCharacterPurchases(database)).some((item) => item.id === claim.purchase_id));

    const stage = await prepareCustomCharacterStage(owner, claim.purchase_id, {}, database);
    if (stage.kind !== "portraits") assert.fail("Expected three portraits");
    assert.equal(stage.starts.length, 3);
    const runs = [];
    for (const [index, key] of stage.starts.entries()) {
        const run = await reserveAiRequest(owner, {
            workflow: "avatar", resourceId: claim.purchase_id, idempotencyKey: key,
            requestHash: String(index).repeat(64), version, creditPrice: 0, sourceRequestIds: [], description: stage.description,
        }, limits, database);
        assert.equal(run.shouldStart, true);
        runs.push(run.request);
    }
    for (const [index, run] of runs.entries()) {
        assert.ok(run.lease_token);
        await finishAiRequestAttempt(owner, run.id, run.lease_token, index < 2
            ? { status: "completed", runHandle: { ...version, runId: randomUUID() },
                result: { image_url: `https://cdn.tryblend.ai/candidate-${index}.png` }, errorCode: null }
            : { status: "failed", runHandle: null, result: null, errorCode: "ai_failed" }, {}, database);
    }
    character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.equal(character.phase, "choosing");
    assert.equal(character.status, "generating");
    assert.deepEqual(character.candidates.map((item) => item.status), ["completed", "completed", "failed"]);
    assert.equal(character.portrait_url, null);
    assert.ok((await dueCustomCharacterPurchases(database)).some((item) => item.id === claim.purchase_id));
    assert.equal(await claimCustomCharacterPush(owner, claim.purchase_id, "portraits", database), true);
    assert.equal(await claimCustomCharacterPush(owner, claim.purchase_id, "portraits", database), false);

    const [first, second, failed] = character.candidates;
    await assert.rejects(chooseCustomCharacterPortrait(owner, claim.purchase_id, failed.id, database), {
        code: "character_portrait_not_ready",
    });
    await chooseCustomCharacterPortrait(owner, claim.purchase_id, second.id, database);
    await chooseCustomCharacterPortrait(owner, claim.purchase_id, second.id, database);
    await assert.rejects(chooseCustomCharacterPortrait(owner, claim.purchase_id, first.id, database), {
        code: "character_portrait_chosen",
    });
    character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.equal(character.phase, "poses");
    assert.equal(character.stage, "fitness");
    assert.equal(character.portrait_url, "https://cdn.tryblend.ai/candidate-1.png");
    assert.equal((await database`select count(*)::int as count from private.custom_character_portraits
        where purchase_id = ${claim.purchase_id} and selected_at is null`)[0].count, 2);

    const fitness = await prepareCustomCharacterStage(owner, claim.purchase_id, {}, database);
    if (fitness.kind !== "fitness") assert.fail("Expected the poses stage");
    assert.equal(fitness.avatarRequestId, runs[1].id);
    const fitnessInput = {
        workflow: "fitness" as const, resourceId: claim.purchase_id, idempotencyKey: fitness.key,
        requestHash: "f".repeat(64), version, creditPrice: 0, description: fitness.description,
    };
    await assert.rejects(reserveAiRequest(owner, { ...fitnessInput, sourceRequestIds: [runs[0].id] }, limits, database), {
        code: "not_found",
    });
    const poses = await reserveAiRequest(owner, { ...fitnessInput, sourceRequestIds: [runs[1].id] }, limits, database);
    if (!poses.shouldStart) assert.fail("Expected the poses to start");
    assert.deepEqual(poses.portraits, ["https://cdn.tryblend.ai/candidate-1.png"]);
});

test("a character past the retry limit asks for support instead of Try again", async (context) => {
    const owner = randomUUID();
    await database`insert into auth.users (id) values (${owner})`;
    await database`update private.ai_provider_budget set requests = 0, starts = 0, remaining = null,
        reset_at = null, blocked_until = null, window_started_at = clock_timestamp(),
        starts_day = (clock_timestamp() at time zone 'UTC')::date where provider = 'blend'`;
    const account = (await readSpecialStore(owner, database)).app_account_token;
    context.after(async () => {
        await database`delete from private.ai_library_images where user_id = ${owner}`;
        await database`delete from private.ai_requests where user_id = ${owner}`;
        await database`delete from private.custom_character_portraits where purchase_id in (
            select id from private.custom_character_purchases where account_id = ${account})`;
        await database`delete from private.custom_character_purchases where account_id = ${account}`;
        await database`delete from private.special_accounts where id = ${account}`;
        await database`delete from auth.users where id = ${owner}`;
    });
    const claim = async (description: string) => {
        const transactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
        return (await recordCustomCharacterTransaction(appleCustomCharacterTransactionSchema.parse({
            transactionId, originalTransactionId: transactionId, bundleId: "com.fitfight.mvp",
            productId: customCharacterProductId, environment: "Sandbox", type: "Consumable",
            inAppOwnershipType: "PURCHASED", quantity: 1, appAccountToken: account,
            purchaseDate: Date.now(), signedDate: Date.now() + 1_000,
        }), database, description)).purchase_id;
    };
    // Starts every key, then finishes the slots listed in `completed` and fails the others.
    const draw = async (purchaseId: string, workflow: "avatar" | "fitness", keys: string[], description: string,
        sourceRequestIds: string[] = [], completed: number[] = []) => {
        const ids: string[] = [];
        for (const [index, key] of keys.entries()) {
            const run = await reserveAiRequest(owner, {
                workflow, resourceId: purchaseId, idempotencyKey: key, requestHash: randomUUID().replaceAll("-", "").repeat(2),
                version, creditPrice: 0, sourceRequestIds, description,
            }, limits, database);
            assert.ok(run.request.lease_token);
            await finishAiRequestAttempt(owner, run.request.id, run.request.lease_token, completed.includes(index)
                ? { status: "completed", runHandle: { ...version, runId: randomUUID() },
                    result: { image_url: `https://cdn.tryblend.ai/limit-${index}.png` }, errorCode: null }
                : { status: "failed", runHandle: null, result: null, errorCode: "ai_failed" }, {}, database);
            ids.push(run.request.id);
        }
        return ids;
    };
    const character = async (purchaseId: string) =>
        (await readCustomCharacterStore(owner, database)).characters.find((item) => item.id === purchaseId);

    // Three refused portraits, Try again, and three more refused: the sixth failure is the limit.
    const refused = await claim("A raccoon the drawing model refuses");
    const first = await prepareCustomCharacterStage(owner, refused, {}, database);
    if (first.kind !== "portraits") assert.fail("Expected three portraits");
    await draw(refused, "avatar", first.starts, first.description);
    let entry = await character(refused);
    assert.equal(entry?.status, "retryable");
    assert.equal(entry?.phase, "retryable");
    const retry = await prepareCustomCharacterStage(owner, refused, { retry: true }, database);
    if (retry.kind !== "portraits") assert.fail("Expected three new portraits");
    assert.equal(retry.starts.length, 3);
    await draw(refused, "avatar", retry.starts, retry.description);
    entry = await character(refused);
    assert.equal(entry?.status, "needs_support");
    assert.equal(entry?.phase, "needs_support");
    assert.deepEqual(entry?.candidates.map((item) => item.status), ["needs_support", "needs_support", "needs_support"]);
    for (const input of [{ retry: true }, { description: "A friendlier raccoon" }])
        await assert.rejects(prepareCustomCharacterStage(owner, refused, input, database), { code: "character_retry_limit" });

    // Two failed portraits and four failed pose runs reach the same limit on the poses step.
    const posed = await claim("A heron in running shoes");
    const portraits = await prepareCustomCharacterStage(owner, posed, {}, database);
    if (portraits.kind !== "portraits") assert.fail("Expected three portraits");
    const [portrait] = await draw(posed, "avatar", portraits.starts, portraits.description, [], [0]);
    entry = await character(posed);
    assert.ok(entry);
    assert.equal(entry.phase, "choosing");
    assert.deepEqual(entry.candidates.map((item) => item.status), ["completed", "failed", "failed"]);
    await chooseCustomCharacterPortrait(owner, posed, entry.candidates[0].id, database);
    for (let index = 0; index < 4; index++) {
        assert.equal((await character(posed))?.phase, index === 0 ? "poses" : "retryable");
        const poses = await prepareCustomCharacterStage(owner, posed, index === 0 ? {} : { retry: true }, database);
        if (poses.kind !== "fitness") assert.fail("Expected the poses stage");
        await draw(posed, "fitness", [poses.key], poses.description, [portrait]);
    }
    entry = await character(posed);
    assert.equal(entry?.status, "needs_support");
    assert.equal(entry?.phase, "needs_support");
    await assert.rejects(prepareCustomCharacterStage(owner, posed, { retry: true }, database), { code: "character_retry_limit" });
});

test("new accounts get no free character, gifts add some, and a free claim draws three portraits", async (context) => {
    const owner = randomUUID();
    const admin = randomUUID();
    const handle = `free_${randomUUID().slice(0, 8)}`;
    const firstGiftKey = randomUUID();
    const giftKey = randomUUID();
    const everyoneKey = randomUUID();
    await database`insert into auth.users (id) values (${owner}), (${admin})`;
    await database`update public.profiles set handle = ${handle} where id = ${owner}`;
    await database`update private.ai_provider_budget set requests = 0, starts = 0, remaining = null,
        reset_at = null, blocked_until = null, window_started_at = clock_timestamp(),
        starts_day = (clock_timestamp() at time zone 'UTC')::date where provider = 'blend'`;
    const account = (await readSpecialStore(owner, database)).app_account_token;
    context.after(async () => {
        await database`delete from private.free_character_grants
            where user_id in (${owner}, ${admin}) or operation_key in (${firstGiftKey}, ${giftKey}, ${everyoneKey})`;
        await database`delete from private.ai_requests where user_id = ${owner}`;
        await database`delete from private.custom_character_portraits where purchase_id in (
            select id from private.custom_character_purchases where account_id = ${account})`;
        await database`delete from private.custom_character_purchases where account_id = ${account}`;
        await database`delete from private.special_accounts where id = ${account}`;
        await database`delete from auth.users where id in (${owner}, ${admin})`;
    });

    assert.equal((await readCustomCharacterStore(owner, database)).free_characters, 0);
    assert.equal((await readCustomCharacterStore(owner, database)).free_characters, 0);
    assert.equal((await database`select 1 from private.free_character_grants where user_id = ${owner}`).length, 0);
    await assert.rejects(claimFreeCustomCharacter(owner, randomUUID(), "A plump grey city pigeon", database), {
        code: "no_free_characters",
    });
    await giftFreeCharacters(admin, firstGiftKey, { username: handle, quantity: 1 }, database);
    assert.equal((await readCustomCharacterStore(owner, database)).free_characters, 1);

    const key = randomUUID();
    const claim = await claimFreeCustomCharacter(owner, key, "A plump grey city pigeon", database);
    assert.equal((await claimFreeCustomCharacter(owner, key, "A plump grey city pigeon", database)).purchase_id, claim.purchase_id);
    await assert.rejects(claimFreeCustomCharacter(admin, key, "A stolen pigeon", database), { code: "ai_request_conflict" });
    await assert.rejects(claimFreeCustomCharacter(owner, randomUUID(), "A second pigeon", database), {
        code: "no_free_characters",
    });
    const store = await readCustomCharacterStore(owner, database);
    assert.equal(store.free_characters, 0);
    assert.equal(store.characters.length, 1);
    assert.equal(store.characters[0].phase, "portraits");
    assert.equal(store.characters[0].candidates.length, 3);
    assert.ok((await dueCustomCharacterPurchases(database)).some((item) => item.id === claim.purchase_id));

    const stage = await prepareCustomCharacterStage(owner, claim.purchase_id, {}, database);
    if (stage.kind !== "portraits") assert.fail("Expected three portraits");
    assert.equal(stage.starts.length, 3);
    const run = await reserveAiRequest(owner, {
        workflow: "avatar", resourceId: claim.purchase_id, idempotencyKey: stage.starts[0],
        requestHash: "a".repeat(64), version, creditPrice: 0, sourceRequestIds: [], description: stage.description,
    }, limits, database);
    assert.equal(run.shouldStart, true);

    assert.deepEqual(await giftFreeCharacters(admin, giftKey, { username: handle.toUpperCase(), quantity: 2 }, database), {
        people: 1, quantity: 2,
    });
    assert.deepEqual(await giftFreeCharacters(admin, giftKey, { username: handle, quantity: 2 }, database), {
        people: 1, quantity: 2,
    });
    assert.equal((await readCustomCharacterStore(owner, database)).free_characters, 2);
    await assert.rejects(giftFreeCharacters(admin, randomUUID(), { username: "nobody_has_this_name", quantity: 1 }, database), {
        code: "not_found",
    });
    const everyone = await giftFreeCharacters(admin, everyoneKey, { everyone: true, quantity: 1 }, database);
    assert.ok(everyone.people >= 2);
    assert.equal((await readCustomCharacterStore(owner, database)).free_characters, 3);
    const [gift] = await database`select reason, granted_by from private.free_character_grants where operation_key = ${giftKey}`;
    assert.deepEqual({ ...gift }, { reason: "gift", granted_by: admin });

    await assert.rejects(database`insert into private.custom_character_purchases (account_id, environment)
        values (${account}, 'Sandbox')`, { code: "23514" });
});

test("a chosen portrait gets one free suggestion batch, three more at most, and a saved name and line", async (context) => {
    const owner = randomUUID();
    const other = randomUUID();
    await database`insert into auth.users (id) values (${owner}), (${other})`;
    await database`update private.ai_provider_budget set requests = 0, starts = 0, remaining = null,
        reset_at = null, blocked_until = null, window_started_at = clock_timestamp(),
        starts_day = (clock_timestamp() at time zone 'UTC')::date where provider = 'blend'`;
    const account = (await readSpecialStore(owner, database)).app_account_token;
    context.after(async () => {
        await database`delete from private.ai_library_images where user_id = ${owner}`;
        await database`delete from private.ai_requests where user_id = ${owner}`;
        await database`delete from private.custom_character_purchases where account_id = ${account}`;
        await database`delete from private.special_accounts where id = ${account}`;
        await database`delete from auth.users where id in (${owner}, ${other})`;
    });
    const transactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
    const claim = await recordCustomCharacterTransaction(appleCustomCharacterTransactionSchema.parse({
        transactionId,
        originalTransactionId: transactionId,
        bundleId: "com.fitfight.mvp",
        productId: customCharacterProductId,
        environment: "Sandbox",
        type: "Consumable",
        inAppOwnershipType: "PURCHASED",
        quantity: 1,
        appAccountToken: account,
        purchaseDate: Date.now(),
        signedDate: Date.now() + 1_000,
    }), database);
    const purchaseId = claim.purchase_id;
    assert.equal(await readCustomCharacterOwner(purchaseId, database), owner);
    assert.equal(await readCustomCharacterOwner(randomUUID(), database), null);
    const portraitStage = await prepareCustomCharacterStage(owner, purchaseId, { description: "A grumpy pigeon" }, database);
    if (portraitStage.kind !== "avatar") assert.fail("Expected the portrait stage");
    // No portrait yet: nothing to start, and "Four more" has nothing to describe.
    assert.deepEqual(await prepareCompanionLines(owner, purchaseId, null, database), { kind: "none" });
    await assert.rejects(prepareCompanionLines(owner, purchaseId, randomUUID(), database), { code: "not_found" });
    assert.equal((await dueCompanionLines(database)).some((item) => item.id === purchaseId), false);
    const portrait = await reserveAiRequest(owner, {
        workflow: "avatar", resourceId: purchaseId, idempotencyKey: portraitStage.key, requestHash: "a".repeat(64),
        version, creditPrice: 0, sourceRequestIds: [], description: portraitStage.description,
    }, limits, database);
    assert.ok(portrait.request.lease_token);
    await finishAiRequestAttempt(owner, portrait.request.id, portrait.request.lease_token, {
        status: "completed", runHandle: { ...version, runId: randomUUID() },
        result: { image_url: "https://cdn.tryblend.ai/pigeon.png" }, errorCode: null,
    }, {}, database);
    // The backfill takes the oldest characters first, so make this one older than any other test's.
    await database`update private.custom_character_purchases set created_at = '2000-01-01' where id = ${purchaseId}`;
    assert.deepEqual((await dueCompanionLines(database))[0], { id: purchaseId, userId: owner });

    // The app and the reconciler prepare the same first batch.
    const first = await prepareCompanionLines(owner, purchaseId, null, database);
    if (first.kind !== "start") assert.fail("Expected the first batch");
    assert.deepEqual(await prepareCompanionLines(owner, purchaseId, null, database), first);
    assert.equal(first.avatarRequestId, portrait.request.id);
    assert.equal(first.description, "A grumpy pigeon");
    assert.equal(first.locale, null);
    assert.deepEqual(first.avoid, []);
    const batchInput = (key: string, hash: string) => ({
        workflow: "companion_lines" as const, resourceId: purchaseId, idempotencyKey: key, requestHash: hash.repeat(64),
        version, creditPrice: 0, sourceRequestIds: [portrait.request.id], description: "A grumpy pigeon",
    });
    await assert.rejects(reserveAiRequest(owner, { ...batchInput(first.key, "b"), creditPrice: 1 }, limits, database), {
        code: "character_purchase_required",
    });
    await assert.rejects(reserveAiRequest(owner, { ...batchInput(first.key, "b"), sourceRequestIds: [] }, limits, database), {
        code: "not_found",
    });
    const firstRun = await reserveAiRequest(owner, batchInput(first.key, "b"), limits, database);
    if (!firstRun.shouldStart) assert.fail("Expected the first batch to start");
    assert.deepEqual(firstRun.portraits, ["https://cdn.tryblend.ai/pigeon.png"]);
    assert.equal((await reserveAiRequest(owner, batchInput(first.key, "b"), limits, database)).request.id, firstRun.request.id);
    assert.deepEqual(await prepareCompanionLines(owner, purchaseId, null, database), { kind: "pending", requestId: firstRun.request.id });
    assert.equal((await dueCompanionLines(database)).some((item) => item.id === purchaseId), false);
    await assert.rejects(reserveAiRequest(owner, batchInput(randomUUID(), "c"), limits, database), { code: "ai_in_progress" });
    // A running batch holds up neither the owner's other work nor the reconciler's pass over characters.
    const unrelated = await reserveAiRequest(owner, {
        workflow: "avatar", resourceId: null, idempotencyKey: randomUUID(), requestHash: "d".repeat(64),
        version, creditPrice: 0, sourceRequestIds: [], description: "An unpaid pigeon",
    }, limits, database);
    assert.equal(unrelated.shouldStart, true);
    assert.ok(unrelated.request.lease_token);
    await finishAiRequestAttempt(owner, unrelated.request.id, unrelated.request.lease_token, {
        status: "failed", runHandle: null, result: null, errorCode: "ai_failed",
    }, {}, database);
    let character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.equal(character.suggestions_pending, true);
    assert.equal(character.more_suggestions_left, 3);

    const batch = (label: string) => ({
        options: [1, 2, 3, 4].map((index) => ({ name: `${label} ${index}`, line: `${label} walks ${index} blocks.` })),
    });
    const finish = async (run: typeof firstRun.request, status: "completed" | "failed", label: string) => {
        assert.ok(run.lease_token);
        await finishAiRequestAttempt(owner, run.id, run.lease_token, status === "completed"
            ? { status, runHandle: { ...version, runId: randomUUID() }, result: batch(label), errorCode: null }
            : { status, runHandle: { ...version, runId: randomUUID() }, result: null, errorCode: "ai_invalid_result",
                providerResponse: { id: "blend-run", status: "completed", output: { options: [] }, note: label } }, {}, database);
    };
    await finish(firstRun.request, "completed", "First");
    assert.equal((await database`select count(*)::int as count from private.ai_library_images
        where request_id = ${firstRun.request.id}`)[0].count, 0);
    assert.deepEqual(await prepareCompanionLines(owner, purchaseId, null, database), { kind: "none" });
    character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.deepEqual(character.suggestions, batch("First").options);
    assert.equal(character.suggestions_pending, false);
    assert.equal(character.more_suggestions_left, 3);
    assert.equal(character.name, null);

    // "Four more": a failed batch keeps its raw provider response and uses none of the three.
    const attempts = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    for (const [index, attempt] of attempts.entries()) {
        const extra = await prepareCompanionLines(owner, purchaseId, attempt, database);
        if (extra.kind !== "start") assert.fail("Expected another batch");
        assert.equal(extra.key, attempt);
        assert.equal(extra.avoid.length, index === 0 ? 4 : index === 1 ? 4 : index === 2 ? 8 : 12);
        const run = await reserveAiRequest(owner, batchInput(attempt, String(index + 1)), limits, database);
        if (!run.shouldStart) assert.fail("Expected the batch to start");
        assert.deepEqual(await prepareCompanionLines(owner, purchaseId, attempt, database), { kind: "none" });
        await finish(run.request, index === 0 ? "failed" : "completed", `Extra${index}`);
    }
    const [failed] = await database`select provider_response from private.ai_requests
        where user_id = ${owner} and idempotency_key = ${attempts[0]}`;
    assert.deepEqual(failed.provider_response, { id: "blend-run", status: "completed", output: { options: [] }, note: "Extra0" });
    character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.equal(character.suggestions.length, 16);
    assert.equal(character.more_suggestions_left, 0);
    await assert.rejects(reserveAiRequest(owner, batchInput(randomUUID(), "9"), limits, database), { code: "suggestions_limit" });

    // The profile shows the first suggestion until the owner saves a pair; nobody else can save one.
    await database`update public.profiles set companion_id = 'custom', companion_prompt = 'A grumpy pigeon',
        companion_image_url = 'https://cdn.tryblend.ai/pigeon.png' where id = ${owner}`;
    assert.deepEqual(await readCompanionLabel(owner, "https://cdn.tryblend.ai/pigeon.png", database), {
        companion_name: "First 1", companion_line: "First walks 1 blocks.",
    });
    assert.deepEqual(await readCompanionLabel(other, "https://cdn.tryblend.ai/pigeon.png", database), {});
    await assert.rejects(saveCustomCharacterLabel(other, purchaseId, { name: "Thief", line: "Not mine." }, database), {
        code: "not_found",
    });
    await saveCustomCharacterLabel(owner, purchaseId, { name: "Sir Waddles", line: "Slow start. Strong finish." }, database);
    character = (await readCustomCharacterStore(owner, database)).characters[0];
    assert.equal(character.name, "Sir Waddles");
    assert.equal(character.line, "Slow start. Strong finish.");
    assert.deepEqual(await readCompanionLabel(owner, "https://cdn.tryblend.ai/pigeon.png", database), {
        companion_name: "Sir Waddles", companion_line: "Slow start. Strong finish.",
    });
    // Another viewer sees the pair only once the profile is shared with them.
    assert.equal("companion_name" in await readSharedProfile(other, owner, undefined, database), false);
    await updateProfileSettings(owner, { audience: "public" }, database);
    const shared = await readSharedProfile(other, owner, undefined, database);
    assert.equal(shared.companion_name, "Sir Waddles");
    assert.equal(shared.companion_line, "Slow start. Strong finish.");
    await database`update public.profiles set companion_id = 'fox', companion_prompt = null, companion_image_url = null
        where id = ${owner}`;
    assert.equal("companion_name" in await readSharedProfile(other, owner, undefined, database), false);
    await assert.rejects(database`update private.custom_character_purchases set name = ${"n".repeat(25)} where id = ${purchaseId}`, {
        code: "23514",
    });
    await assert.rejects(database`update private.custom_character_purchases set line = null where id = ${purchaseId}`, {
        code: "23514",
    });
});
