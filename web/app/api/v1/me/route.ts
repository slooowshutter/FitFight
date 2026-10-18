import { after } from "next/server";
import { queueFightImages } from "@/lib/domain/fight-images/advance";
import { apiRoute, corsPreflight, json, readJson } from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { deleteAccount } from "@/lib/supabase/queries/delete-account-supabase-query";
import {
    readProfile,
    updateProfile,
} from "@/lib/supabase/queries/profiles-supabase-query";
import { updateProfileRequestSchema } from "@/lib/types/profiles/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    return json(await readProfile(userId));
});

export const PATCH = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const input = updateProfileRequestSchema.parse(await readJson(request));
    const profile = await updateProfile(userId, input);
    if (input.companion_id !== undefined || input.companion_image !== undefined) {
        after(() => queueFightImages({ userId }));
    }
    return json(profile);
});

export const DELETE = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const appleAuthorizationRevoked = await deleteAccount(userId);
    return json({
        apple_authorization_revoked: appleAuthorizationRevoked,
        deleted: true,
    });
});

export const OPTIONS = corsPreflight;
