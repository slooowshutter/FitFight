import { StravaInviteeError } from "@/lib/domain/fights/strava-fight-access";
import {
    apiRoute,
    corsPreflight,
    json,
    readJson,
    requireUuid,
} from "@/lib/http";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { processNotificationOutboxAfterResponse } from "@/lib/notifications/process-notification-outbox-after-response";
import { updateFight } from "@/lib/supabase/queries/update-fight-supabase-query";
import { updateFightRequestSchema } from "@/lib/types/fights/update-fight";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = apiRoute<{ fightID: string }>(
    async (request, { params }) => {
        const { userId } = await verifyUser(request);
        const fightId = requireUuid(params.fightID, "fightID");
        const input = updateFightRequestSchema.parse(await readJson(request));
        const sql = createDatabaseClient();
        let fight: Awaited<ReturnType<typeof updateFight>>;
        try {
            fight = await updateFight(
                userId,
                fightId,
                input,
                undefined,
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
        return json(fight);
    },
);

export const OPTIONS = corsPreflight;
