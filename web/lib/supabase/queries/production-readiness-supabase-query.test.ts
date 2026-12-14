import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { REQUIRED_MIGRATION } from "./production-readiness-supabase-query";

test("the readiness check requires the newest migration in supabase/migrations", () => {
    const newest = readdirSync(
        new URL("../../../../supabase/migrations", import.meta.url),
    )
        .map((name) => name.slice(0, 14))
        .sort()
        .at(-1);
    assert.equal(
        REQUIRED_MIGRATION,
        newest,
        "Set REQUIRED_MIGRATION to the newest migration, so /api/health fails until Supabase applies it",
    );
});
