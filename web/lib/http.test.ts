import assert from "node:assert/strict";
import test from "node:test";
import { clientFeatures, corsHeaders } from "@/lib/http";

test("clientFeatures reads known names from X-FitFight-Client-Features and ignores the rest", () => {
    const request = (value?: string) =>
        new Request("https://fitfight.app/api/v1/fights/snapshot", {
            headers: value === undefined ? {} : { "X-FitFight-Client-Features": value },
        });
    assert.deepEqual([...clientFeatures(request())], []);
    assert.deepEqual([...clientFeatures(request("fight-metrics"))], ["fight-metrics"]);
    assert.deepEqual([...clientFeatures(request(" Fight-Metrics , teleport,"))], ["fight-metrics"]);
    assert.deepEqual([...clientFeatures(request("teleport"))], []);
});

test("browsers may send the client features header", () => {
    const allowed = corsHeaders(new Request("https://fitfight.app/api/v1/fights/snapshot"))
        .get("Access-Control-Allow-Headers")
        ?.split(",")
        .map((name) => name.trim());
    assert.ok(allowed?.includes("X-FitFight-Client-Features"));
    assert.ok(allowed?.includes("X-FitFight-Build"));
});
