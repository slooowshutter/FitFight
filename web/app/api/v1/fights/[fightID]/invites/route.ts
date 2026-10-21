import { z } from "zod";
import { StravaInviteeError } from "@/lib/domain/fights/strava-fight-access";
import {
    apiRoute,
    corsPreflight,
    json,
    readJson,
    requireUuid,
} from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { createInvite } from "@/lib/supabase/queries/create-invite-supabase-query";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { processNotificationOutboxAfterResponse } from "@/lib/notifications/process-notification-outbox-after-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
    handle: z.string().min(1),
});

export const POST = apiRoute<{ fightID: string }>(
    async (request, { params }) => {
        const { userId } = await verifyUser(request);
        const fightId = requireUuid(params.fightID, "fightID");
        const { handle } = bodySchema.parse(await readJson(request));
        const sql = createDatabaseClient();
        let invite: Awaited<ReturnType<typeof createInvite>>;
        try {
            invite = await createInvite(
                userId,
                fightId,
                handle,
                undefined,
                sql,
            );
        } catch (error) {
            if (error instanceof StravaInviteeError) {
                return json({ error: error.message, code: error.code, handles: error.handles }, error.status);
            }
            throw error;
        }
        processNotificationOutboxAfterResponse();
        return json(invite);
    },
);

export const OPTIONS = corsPreflight;
