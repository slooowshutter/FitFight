import { after } from "next/server";
import { ApiError, apiRoute, ERROR_CODES, json, readJson } from "@/lib/http";
import { stravaEnvironmentIfSet, stravaSecretMatches } from "@/lib/strava/strava";
import { processStravaEvent, stravaErrorCode } from "@/lib/strava/strava-sync";
import { insertStravaWebhookEvent } from "@/lib/supabase/queries/strava-supabase-query";
import {
    stravaWebhookChallengeSchema,
    stravaWebhookEventSchema,
} from "@/lib/types/strava/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Strava signs nothing, so the address carries STRAVA_WEBHOOK_SECRET and every other path answers 404,
 * as does every path on a server without the Strava secrets. Returns the secret, which is also Strava's
 * verify_token.
 */
function requireSecret(secret: string): string {
    const environment = stravaEnvironmentIfSet();
    if (!environment || !stravaSecretMatches(secret, environment.webhookSecret)) {
        throw new ApiError(404, ERROR_CODES.not_found, "Not found");
    }
    return environment.webhookSecret;
}

/** Strava's subscription handshake: echo hub.challenge when hub.verify_token is ours. */
export const GET = apiRoute<{ secret: string }>(async (request, { params }) => {
    const webhookSecret = requireSecret(params.secret);
    const challenge = stravaWebhookChallengeSchema.safeParse(
        Object.fromEntries(new URL(request.url).searchParams),
    );
    if (
        !challenge.success ||
        !stravaSecretMatches(challenge.data["hub.verify_token"], webhookSecret)
    ) {
        throw new ApiError(403, ERROR_CODES.forbidden, "Forbidden");
    }
    return json({ "hub.challenge": challenge.data["hub.challenge"] });
});

/**
 * One push event. It is stored only for the stored subscription and a connected athlete, once per object
 * and aspect in 10 minutes; anything else gets 200 with nothing stored. Strava needs the answer within
 * 2 seconds, so the work runs after it.
 */
export const POST = apiRoute<{ secret: string }>(
    async (request, { params }) => {
        requireSecret(params.secret);
        const event = stravaWebhookEventSchema.parse(
            await readJson(request, 16_384),
        );
        const stored = await insertStravaWebhookEvent(event);
        if (stored) {
            // NOTE: Next prints an error thrown in after() whole, Postgres detail included. Log a code only.
            after(() =>
                processStravaEvent(stored.id).catch((error: unknown) =>
                    console.error("strava_sync_failed", stravaErrorCode(error)),
                ),
            );
        }
        return json({ ok: true });
    },
);
