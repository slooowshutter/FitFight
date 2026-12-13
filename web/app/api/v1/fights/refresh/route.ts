import { after } from "next/server";
import { queueFightImages } from "@/lib/domain/fight-images/advance";
import {
    apiRoute,
    corsPreflight,
    json,
    readJson,
    measureRequestStage,
} from "@/lib/http";
import { ensureAppWideFightInvite } from "@/lib/supabase/queries/app-wide-fight-invite-supabase-query";
import { verifyUser } from "@/lib/supabase/queries/auth-supabase-query";
import {
    closeDueFightsForUser,
    processDueNotifications,
} from "@/lib/supabase/queries/close-due-fights-supabase-query";
import { readFightSnapshot } from "@/lib/supabase/queries/fight-snapshot-supabase-query";
import { ensureFriendFights } from "@/lib/supabase/queries/friend-fights-supabase-query";
import { createDatabaseClient } from "@/lib/supabase/postgres";
import { fightSnapshotRequestSchema } from "@/lib/types/fights/fight-snapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = apiRoute(async (request, { timing }) => {
    const { userId } = await measureRequestStage(timing, "auth", () =>
        verifyUser(request),
    );
    const {
        time_zone: timeZone,
        hosted,
        friends,
    } = fightSnapshotRequestSchema.parse(await readJson(request));
    const sql = createDatabaseClient();
    await measureRequestStage(timing, "app_wide_invite", () =>
        ensureAppWideFightInvite(userId, undefined, undefined, sql),
    );
    const { minted } = await measureRequestStage(timing, "maintenance", () =>
        closeDueFightsForUser(userId),
    );
    const friendRounds = await measureRequestStage(timing, "maintenance", () =>
        ensureFriendFights(sql, userId),
    );
    after(() => processDueNotifications(new Date(), sql));
    const newRounds = [...minted, ...friendRounds];
    if (newRounds.length > 0) after(() => queueFightImages({ fightIds: newRounds }));
    return json(
        await measureRequestStage(timing, "db", () =>
            readFightSnapshot(userId, timeZone, undefined, hosted, friends),
        ),
    );
}, "fights_refresh");

export const OPTIONS = corsPreflight;
