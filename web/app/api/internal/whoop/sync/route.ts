import { apiRoute, json, requireCronSecret } from "@/lib/http";
import { stepStravaUsers } from "@/lib/strava/strava-sync";
import { listWhoopUsersToSync } from "@/lib/supabase/queries/whoop-supabase-query";
import { syncWhoopUser } from "@/lib/whoop/whoop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Hourly provider sync. WHOOP first, for up to 170 s: it catches what webhooks miss, since WHOOP sends
 * none for cycles (strain, steps) or body measurements and gives up on a webhook after five tries.
 * Then Strava until 240 s: its push subscription, unfinished events, Fight relists and each person.
 * The body holds counts only, because the staging job prints it in a public log.
 */
async function handle(request: Request) {
    requireCronSecret(request);
    const startedAt = Date.now();
    const userIds = await listWhoopUsersToSync();
    let synced = 0;
    let failed = 0;
    // ponytail: one person at a time, about 5 WHOOP requests each. Past ~100 people, the app-wide
    // 10,000 requests a day runs out first; then sync cycles hourly and the rest less often.
    for (const userId of userIds) {
        if (Date.now() - startedAt > 170_000) {
            break;
        }
        try {
            await syncWhoopUser(userId);
            synced += 1;
        } catch {
            // syncWhoopUser saved the error on the connection; one person's failure skips only them.
            failed += 1;
        }
    }
    const strava = await stepStravaUsers(startedAt + 240_000);
    return json({ ok: true, users: userIds.length, synced, failed, strava });
}

export const GET = apiRoute(handle);
export const POST = apiRoute(handle);
