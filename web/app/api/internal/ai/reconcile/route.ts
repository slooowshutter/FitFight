import { timingSafeEqual } from "node:crypto";
import { ApiError, apiRoute, json } from "@/lib/http";
import { sweepAiWork } from "@/lib/domain/ai/reconciliation";
import { sweepFightImages } from "@/lib/domain/fight-images/advance";
import { observeAiHttp } from "@/lib/observability/ai-request-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = observeAiHttp(
    apiRoute(async (request) => {
        const secret =
            process.env.CRON_SECRET ?? process.env.FITFIGHT_CRON_SECRET;
        if (!secret)
            throw new ApiError(503, "config", "Cron secret is not set");
        const expected = Buffer.from(`Bearer ${secret}`);
        const received = Buffer.from(
            request.headers.get("authorization") ?? "",
        );
        if (
            expected.length !== received.length ||
            !timingSafeEqual(expected, received)
        ) {
            throw new ApiError(401, "unauthorized", "Unauthorized");
        }
        // Hourly safety net: each row's own workflow does the work; this only starts one for rows left without one.
        const runs = await sweepAiWork();
        const fightImages = await sweepFightImages();
        return json({ ...runs, fight_images: fightImages });
    }),
    "reconcile",
    "reconciler",
);
