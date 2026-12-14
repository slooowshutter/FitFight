import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";
import { databaseTestEnvironmentSchema } from "@/lib/types/testing/database";
import { verifyBackendReadiness } from "./production-readiness-supabase-query";

const env = databaseTestEnvironmentSchema.parse(process.env);
process.env.NEXT_PUBLIC_SUPABASE_URL = env.SUPABASE_TEST_URL;
process.env.SUPABASE_SECRET_KEY = env.SUPABASE_TEST_SERVICE_KEY;
const database = postgres(env.DATABASE_URL, { max: 2 });
after(() => database.end());

test("readiness reports the newest migration and fails while it is missing", async () => {
    const [{ newest }] = await database<{ newest: string }[]>`
        select max(version) as newest from supabase_migrations.schema_migrations
    `;
    assert.equal(await verifyBackendReadiness(database), newest);

    // The transaction rolls back, so the database keeps its migration record.
    await assert.rejects(
        database.begin(async (sql) => {
            await sql`
                delete from supabase_migrations.schema_migrations
                where version = ${newest}
            `;
            await verifyBackendReadiness(sql);
        }),
        /division by zero/,
    );
    const [{ restored }] = await database<{ restored: string }[]>`
        select max(version) as restored from supabase_migrations.schema_migrations
    `;
    assert.equal(restored, newest);
});
