import type { Sql } from "postgres";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { createDatabaseClient } from "@/lib/supabase/postgres";

/** Must equal the newest file in supabase/migrations, so /api/health stays unready until Supabase applies it. */
export const REQUIRED_MIGRATION = "20261217175400";

/** Returns the newest applied migration, which release jobs compare with their own checkout. */
export async function verifyBackendReadiness(
    database: Sql = createDatabaseClient(),
): Promise<string> {
    const [readiness] = await database<{ newest_migration: string }[]>`
        select 1 / migration.applied::integer as migration_ready,
            migration.newest as newest_migration,
            profile.id, profile.created_at, profile.updated_at,
            profile.deleted_at, profile.handle_set_at, profile.referral_code,
            fight.action_text, member.current_value,
            source.complete_through, day.calculation_version, snapshot.cutoff_at,
            apple_token.encrypted_refresh_token,
            fight.closes_after_grace, fight.friends, image.webp_url,
            step.code_version, slot.region
        from (
            select count(*) filter (where version = ${REQUIRED_MIGRATION}) as applied,
                max(version) as newest
            from supabase_migrations.schema_migrations
        ) as migration
        left join public.profiles as profile on false
        left join public.fights as fight on false
        left join public.fight_members as member on false
        left join public.data_sources as source on false
        left join public.metric_days as day on false
        left join private.fight_score_snapshots as snapshot on false
        left join private.apple_sign_in_tokens as apple_token on false
        left join private.fight_group_images as image on false
        left join private.ai_steps as step on false
        left join private.ai_image_slots as slot on false
    `;

    await database.begin("read only", async (sql) => {
        await sql`set local role fitfight_backend_reader`;
        await sql`select id from public.profiles limit 0`;
    });

    const { error } = await createAdminClient().auth.admin.listUsers({
        page: 1,
        perPage: 1,
    });
    if (error) {
        throw new ApiError(
            503,
            ERROR_CODES.config,
            "Supabase server key is not ready",
        );
    }
    return readiness.newest_migration;
}
