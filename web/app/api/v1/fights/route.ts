import { StravaInviteeError } from "@/lib/domain/fights/strava-fight-access";
import { createFightSchema } from "@/lib/types/fights/create-fight";
import {
    ApiError,
    ERROR_CODES,
    apiRoute,
    corsPreflight,
    json,
    readJson,
} from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { createFight } from "@/lib/supabase/queries/create-fight-supabase-query";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { processNotificationOutboxAfterResponse } from "@/lib/notifications/process-notification-outbox-after-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = apiRoute(async (request) => {
    const { userId } = await verifyUser(request);
    const idempotencyKey =
        request.headers.get("idempotency-key") ??
        request.headers.get("Idempotency-Key");
    if (!idempotencyKey?.trim()) {
        throw new ApiError(
            400,
            ERROR_CODES.missing_idempotency_key,
            "Idempotency-Key is required",
        );
    }
    const body = createFightSchema.parse(await readJson(request));
    const sql = createDatabaseClient();
    let fight: Awaited<ReturnType<typeof createFight>>;
    try {
        fight = await createFight(userId, body, sql);
    } catch (error) {
        if (error instanceof StravaInviteeError) {
            return json({ error: error.message, code: error.code, handles: error.handles }, error.status);
        }
        throw error;
    }
    processNotificationOutboxAfterResponse();
    return json(fight, 201);
});

export const OPTIONS = corsPreflight;
