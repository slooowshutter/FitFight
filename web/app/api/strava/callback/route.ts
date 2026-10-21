import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Strava sends the browser here after sign-in. The app's sign-in sheet closes on the fitfight://
 * redirect and posts the code with its own sign-in to /api/v1/strava/finish, so a link opened by
 * anyone else connects nothing. A refusal (error=access_denied) forwards status=denied.
 */
export async function GET(request: Request) {
    const params = new URL(request.url).searchParams;
    const code = params.get("code");
    const state = params.get("state");
    const scope = params.get("scope");
    const target = new URL("fitfight://strava");
    if (code && state && !params.get("error")) {
        target.search = new URLSearchParams({
            code,
            state,
            ...(scope ? { scope } : {}),
        }).toString();
    } else {
        target.searchParams.set("status", "denied");
    }
    return NextResponse.redirect(target.toString());
}
