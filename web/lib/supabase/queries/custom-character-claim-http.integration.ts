import "next/dist/server/node-environment-baseline";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { AppStoreServerAPIClient, SignedDataVerifier, type JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { createClient } from "@supabase/supabase-js";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import postgres from "postgres";
import { POST as claim } from "@/app/api/v1/me/custom-characters/purchases/route";
import { closeDatabaseClientForTests } from "@/lib/supabase/postgres";
import { customCharacterProductId } from "@/lib/types/apple/custom-character-purchase";
import { customCharacterClaimResultSchema } from "@/lib/types/ai/custom-character";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { readSpecialStore } from "./specials-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SECRET_KEY = env.SUPABASE_TEST_SERVICE_KEY;
process.env.APPLE_IAP_ENVIRONMENT = "Sandbox";
process.env.APPLE_IAP_KEY_ID = "ABCDEFGHIJ";
process.env.APPLE_IAP_ISSUER_ID = randomUUID();
process.env.APPLE_IAP_PRIVATE_KEY = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey
    .export({ type: "pkcs8", format: "pem" }).toString();
const database = postgres(env.DATABASE_URL, { max: 2 });
const admin = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
after(async () => { await closeDatabaseClientForTests(); await database.end(); });

test("Apple's charge is saved even when the app sent a description the server counts over 1000", async (context) => {
    const email = `custom-character-claim-${randomUUID()}@example.com`;
    const password = randomUUID();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null);
    assert.ok(created.data.user);
    const userId = created.data.user.id;
    const account = (await readSpecialStore(userId, database)).app_account_token;
    context.after(async () => {
        await database`delete from private.custom_character_portraits where purchase_id in (
            select id from private.custom_character_purchases where account_id = ${account})`;
        await database`delete from private.custom_character_purchases where account_id = ${account}`;
        await database`delete from private.special_accounts where id = ${account}`;
        await database`delete from auth.users where id = ${userId}`;
    });
    const client = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signedIn.error, null);
    assert.ok(signedIn.data.session);
    const headers = { authorization: `Bearer ${signedIn.data.session.access_token}`, "content-type": "application/json" };
    let receipt: JWSTransactionDecodedPayload = {};
    context.mock.method(SignedDataVerifier.prototype, "verifyAndDecodeTransaction", async () => receipt);
    context.mock.method(AppStoreServerAPIClient.prototype, "getTransactionInfo", async () => ({ signedTransactionInfo: "current" }));
    // The test calls the route directly. Record the after-response task without starting a paid drawing.
    const schedule = context.mock.fn();
    context.mock.method(workAsyncStorage, "getStore", () => ({ afterContext: { after: schedule } }));

    // One emoji in 1000 characters, and 1000 skin-tone families: 41 KB of text plus Apple's signed receipt.
    const family = "👨🏻‍👩🏻‍👧🏻‍👦🏻";
    for (const [sent, saved] of [[`${"a".repeat(999)}😀`, "a".repeat(999)], [family.repeat(1000), family.repeat(52)]]) {
        const transactionId = BigInt(`0x${randomUUID().replaceAll("-", "")}`).toString();
        receipt = {
            transactionId, originalTransactionId: transactionId, bundleId: "com.fitfight.mvp", productId: customCharacterProductId,
            environment: "Sandbox", type: "Consumable", inAppOwnershipType: "PURCHASED", quantity: 1,
            appAccountToken: account, purchaseDate: Date.now(), signedDate: Date.now(),
        };
        const response = await claim(new Request("https://staging.fitfight.app/api/v1/me/custom-characters/purchases", {
            method: "POST", headers, body: JSON.stringify({ signed_transaction: "x".repeat(5_000), description: sent }),
        }), { params: Promise.resolve({}) });
        assert.equal(response.status, 200, await response.clone().text());
        const purchaseId = customCharacterClaimResultSchema.parse(await response.json()).purchase_id;
        const [row] = await database`select description from private.custom_character_purchases where id = ${purchaseId}`;
        assert.equal(row.description, saved);
    }
    assert.equal(schedule.mock.callCount(), 2);
});
