import type { Sql } from "postgres";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { createDatabaseClient, createProductionAnalyticsClient } from "@/lib/supabase/postgres";
import type { AdminDashboardEnvironment } from "@/lib/types/admin/admin-dashboard";

/**
 * The database an admin read uses: this server's own by default. A staging server also reads production, through its
 * read-only analytics connection. The caller already passed `verifyDashboardAdmin`, and both projects use the same
 * Apple and Google email list, so that check also covers production data.
 */
export function openAdminDatabase(
    requested: AdminDashboardEnvironment | undefined,
): { environment: AdminDashboardEnvironment; database: Sql } {
    const own = process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("pvqntpteehdvhqyctwum") ? "production" : "staging";
    const environment = requested ?? own;
    if (environment === own) return { environment, database: createDatabaseClient() };
    if (environment !== "production") {
        throw new ApiError(400, ERROR_CODES.validation, "This server only adds production data");
    }
    return { environment, database: createProductionAnalyticsClient() };
}
