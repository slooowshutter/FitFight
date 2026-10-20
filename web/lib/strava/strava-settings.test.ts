import assert from "node:assert/strict";
import test from "node:test";
import {
    STRAVA_CLIENT_ID,
    stravaHandleMayConnect,
    stravaSettings,
} from "@/lib/strava/strava-settings";

test("each Supabase host has its own Strava switches, and an unknown host shares nothing", () => {
    assert.deepEqual(stravaSettings("https://zstzbfocunthczzubggz.supabase.co"), {
        connect: "testers",
        friendDisplay: true,
        webhook: true,
        origin: "https://staging.fitfight.app",
    });
    assert.deepEqual(stravaSettings("https://pvqntpteehdvhqyctwum.supabase.co"), {
        connect: "off",
        friendDisplay: false,
        webhook: false,
        origin: "https://fitfight.app",
    });
    const local = stravaSettings("http://127.0.0.1:54321");
    assert.equal(local.connect, "off");
    assert.equal(local.friendDisplay, false);
    assert.equal(local.webhook, false);
});

test("only testers connect while connect is testers, and nobody before the Strava app exists", () => {
    const staging = stravaSettings("https://zstzbfocunthczzubggz.supabase.co");
    const production = stravaSettings("https://pvqntpteehdvhqyctwum.supabase.co");
    const testers = ["marc", "leo"];

    assert.equal(STRAVA_CLIENT_ID, 0);
    assert.equal(stravaHandleMayConnect("marc", staging), false, "client id 0 is the closed test");

    assert.equal(stravaHandleMayConnect("marc", staging, testers, 123), true);
    assert.equal(stravaHandleMayConnect("Leo", staging, testers, 123), true);
    assert.equal(stravaHandleMayConnect("theo", staging, testers, 123), false);
    assert.equal(stravaHandleMayConnect("marc", production, testers, 123), false);
    assert.equal(
        stravaHandleMayConnect("theo", { ...staging, connect: "everyone" }, testers, 123),
        true,
    );
});
