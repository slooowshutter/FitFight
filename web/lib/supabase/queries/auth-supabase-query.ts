import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Sql } from "postgres";
import { z } from "zod";
import { isFitFightAdmin } from "@/lib/admin/is-fitfight-admin";
import { ApiError, ERROR_CODES } from "@/lib/http";
import { createAdminClient } from "@/lib/supabase/admin";
import { authProjects } from "@/lib/supabase/auth-projects";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { adminDashboardIdentitySchema } from "@/lib/types/admin/admin-dashboard";
import {
    fitFightAdminIdentityRowSchema,
    type FitFightAdminViewer,
} from "@/lib/types/admin/fitfight-admin";

export type AuthedUser = {
    userId: string;
};

function bearerToken(request: Request): string {
    const header =
        request.headers.get("authorization") ??
        request.headers.get("Authorization");
    if (!header) {
        throw new ApiError(
            401,
            ERROR_CODES.unauthorized,
            "Missing bearer token",
        );
    }
    const match = /^Bearer\s+(\S+)/i.exec(header.trim());
    if (!match?.[1]) {
        throw new ApiError(
            401,
            ERROR_CODES.unauthorized,
            "Missing bearer token",
        );
    }
    return match[1];
}

function claimSub(claims: unknown): string | null {
    if (!claims || typeof claims !== "object") {
        return null;
    }
    const sub = (claims as { sub?: unknown }).sub;
    return typeof sub === "string" && sub.length > 0 ? sub : null;
}

async function requireActiveProfile(
    admin: SupabaseClient,
    userId: string,
): Promise<void> {
    const { data, error } = await admin
        .from("profiles")
        .select("id")
        .eq("id", userId)
        .is("deleted_at", null)
        .maybeSingle();
    if (error) {
        throw new ApiError(
            500,
            ERROR_CODES.db_error,
            "Could not verify account",
        );
    }
    if (!data) {
        throw new ApiError(
            401,
            ERROR_CODES.profile_missing,
            "Invalid or deleted account",
        );
    }
}

export async function verifyUser(request: Request): Promise<AuthedUser> {
    const jwt = bearerToken(request);
    const admin = createAdminClient();

    const claimsResult = await admin.auth.getClaims(jwt);
    const fromClaims = claimSub(claimsResult.data?.claims);
    if (fromClaims) {
        await requireActiveProfile(admin, fromClaims);
        return { userId: fromClaims };
    }

    const userResult = await admin.auth.getUser(jwt);
    const userId = userResult.data.user?.id;
    if (userId) {
        await requireActiveProfile(admin, userId);
        return { userId };
    }

    throw new ApiError(
        401,
        ERROR_CODES.unauthorized,
        "Invalid or expired token",
    );
}

/**
 * A live profile's Apple and Google sign-in emails, the only emails that can make someone the FitFight admin. The
 * account's own email field never counts. They count only on an account with no password and no other kind of
 * sign-in: staging confirms typed email sign-ups at once, and Supabase then joins a later Apple or Google sign-in with
 * the same email to that account. A Google email counts only when Google verified it; Supabase records every Apple
 * email as verified, so that flag says nothing for Apple. A deleted or missing profile is refused.
 */
export async function readAdminViewer(
    userId: string,
    database: Sql = createDatabaseClient(),
): Promise<FitFightAdminViewer> {
    const rows = await database`
        select identity.identity_data->>'email' as email
        from public.profiles as profile
        join auth.users as account on account.id = profile.id
        left join auth.identities as identity
            on identity.user_id = profile.id
            and identity.provider in ('apple', 'google')
            and (identity.provider = 'apple' or identity.identity_data->>'email_verified' = 'true')
            and coalesce(account.encrypted_password, '') = ''
            and not exists (
                select 1 from auth.identities as other
                where other.user_id = profile.id and other.provider not in ('apple', 'google')
            )
        where profile.id = ${userId} and profile.deleted_at is null
    `;
    if (rows.length === 0) {
        throw new ApiError(
            401,
            ERROR_CODES.profile_missing,
            "Invalid or deleted account",
        );
    }
    return {
        emails: rows.flatMap((row) => fitFightAdminIdentityRowSchema.parse(row).email ?? []),
    };
}

/**
 * The dashboard reads aggregates only. A login from the other FitFight project (an App Store build signs in to
 * production) is accepted when its own Apple or Google sign-in carries an admin email, under the same rules as
 * `readAdminViewer`, so Marc never signs in twice; deleting an account removes its login, so a deleted account never
 * gets here. That project's Auth API does not show a password, but a typed email sign-up always has an email identity,
 * so every identity must be Apple or Google. The same email list decides admin in both projects, which makes this
 * check the proof for production data read from the other project too.
 */
export async function verifyDashboardAdmin(request: Request): Promise<void> {
    const project = request.headers.get("x-fitfight-auth-project");
    const own = new URL(z.string().url().parse(process.env.NEXT_PUBLIC_SUPABASE_URL)).hostname.split(".")[0];
    if (!project || project === own) {
        const { userId } = await verifyUser(request);
        if (isFitFightAdmin(await readAdminViewer(userId))) return;
    } else {
        // Only a production login crosses over. Staging confirms typed email sign-ups at once, so a staging account
        // with an admin's Apple email may also hold a stranger's password; production confirms every email.
        const other = project === "pvqntpteehdvhqyctwum" ? authProjects[project] : undefined;
        if (!other) {
            throw new ApiError(401, ERROR_CODES.unauthorized, "Unknown sign-in project");
        }
        const { data, error } = await createClient(other.url, other.publishableKey, {
            auth: { persistSession: false, autoRefreshToken: false },
        }).auth.getUser(bearerToken(request));
        if (error || !data.user) {
            throw new ApiError(401, ERROR_CODES.unauthorized, "Invalid or expired token");
        }
        const identities = data.user.identities ?? [];
        const emails: string[] = [];
        if (identities.every((identity) => identity.provider === "apple" || identity.provider === "google")) {
            for (const identity of identities) {
                const { provider, identity_data } = adminDashboardIdentitySchema.parse(identity);
                if (identity_data.email && (provider === "apple" || identity_data.email_verified)) {
                    emails.push(identity_data.email);
                }
            }
        }
        if (isFitFightAdmin({ emails })) return;
    }
    throw new ApiError(403, ERROR_CODES.forbidden, "Only the FitFight admin can open the dashboard");
}
