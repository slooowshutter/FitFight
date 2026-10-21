import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
    type WebFightSnapshot,
    webFightSnapshotSchema,
} from "@/lib/types/fights/web-fight";
import { gapText, standingText, webFights } from "./web-fight-view";

const you = "00000000-0000-4000-8000-000000000001";
const rival = "00000000-0000-4000-8000-000000000002";
const invitee = "00000000-0000-4000-8000-000000000003";

function snapshot(
    state: WebFightSnapshot["fights"][number]["state"],
    yourState: "accepted" | "invited" | "declined",
) {
    const fight = {
        id: "10000000-0000-4000-8000-000000000001",
        owner_id: rival,
        name: "Office",
        state,
        starts_at: "2026-10-01T00:00:00Z",
        ends_at: "2026-10-08T00:00:00Z",
        grace_ends_at: "2026-10-09T00:00:00Z",
        action_text: null,
        series_id: null,
    };
    const member = (
        user_id: string,
        memberState: "accepted" | "invited" | "declined",
        steps: number | null,
    ) => ({
        fight_id: fight.id,
        user_id,
        state: memberState,
        current_value: steps,
        rank: null,
        final_value: null,
        last_synced_at: null,
        final_steps_complete: false,
    });
    const profile = (user_id: string, handle: string) => ({
        user_id,
        handle,
        display_name: handle,
        avatar: null,
        companion_id: null,
    });
    return {
        fights: [fight],
        members: [
            member(invitee, "invited", null),
            member(you, yourState, 4000),
            member(rival, "accepted", 9000),
        ],
        profiles: [
            profile(you, "you"),
            profile(rival, "rival"),
            profile(invitee, "invitee"),
        ],
        series: [],
        step_days: [],
        hosted: null,
    } satisfies WebFightSnapshot;
}

/** The synthetic contract fixtures, as the web app parses them. */
const fixture = (name: string) =>
    webFightSnapshotSchema.parse(
        JSON.parse(
            readFileSync(
                new URL(
                    `../../../../contracts/fixtures/${name}`,
                    import.meta.url,
                ),
                "utf8",
            ),
        ),
    );
const alex = "c0000000-0000-4000-8000-000000000001";
const nina = "c0000000-0000-4000-8000-000000000003";
const during = new Date("2026-10-23T12:00:00Z");

test("webFights buckets like the app and ranks players before invitees", () => {
    const before = new Date("2026-10-05T00:00:00Z");
    const after = new Date("2026-10-08T12:00:00Z");

    const [live] = webFights(snapshot("live", "accepted"), you, before);
    assert.equal(live.status, "live");
    assert.equal(live.metric.key, "steps", "a Fight without metric is Steps");
    assert.deepEqual(
        live.standings.map((standing) => [
            standing.profile.handle,
            standing.value,
            standing.place,
            standing.you,
        ]),
        [
            ["rival", 9000, 1, false],
            ["you", 4000, 2, true],
            ["invitee", 0, null, false],
        ],
    );
    assert.equal(standingText(live, live.standings[1], "en-US"), "4,000 steps");
    assert.equal(
        gapText(live, live.standings[1], "en-US"),
        "5,000 steps behind",
    );
    assert.equal(standingText(live, live.standings[2], "en-US"), "Invited");

    assert.equal(
        webFights(snapshot("live", "accepted"), you, after)[0].status,
        "pending",
    );
    assert.equal(
        webFights(snapshot("live", "invited"), you, before)[0].status,
        "invited",
    );
    assert.equal(
        webFights(snapshot("final", "invited"), you, before)[0].status,
        "finished",
    );
    assert.equal(
        webFights(snapshot("live", "declined"), you, before).length,
        0,
    );
    assert.equal(
        webFights(snapshot("draft", "accepted"), you, before).length,
        0,
    );
});

test("a Strava distance Fight shows units, places and Not sharing", () => {
    const [ride] = webFights(
        fixture("fight-snapshot-strava.json"),
        alex,
        during,
    );
    assert.equal(ride.status, "live");
    assert.equal(ride.label, "Ride distance");
    assert.equal(ride.metric.garmin_data, true);
    assert.deepEqual(
        ride.standings.map((standing) => [
            standing.profile.handle,
            standing.place,
            standingText(ride, standing, "fr-FR"),
            gapText(ride, standing, "en-US"),
        ]),
        [
            ["leo", 1, "212,4 km", null],
            ["alex", 2, "180,1 km", "20.1 mi behind"],
            ["nina", 3, "96,3 km", "72.1 mi behind"],
            ["sam", null, "Not sharing", null],
        ],
    );
});

test("with Strava sharing off, only the caller's own number shows and nobody has a place", () => {
    const [ride] = webFights(
        fixture("fight-snapshot-strava-hidden.json"),
        alex,
        during,
    );
    assert.equal(ride.metric.sharing, "own_only");
    assert.deepEqual(
        ride.standings.map((standing) => [
            standing.you,
            standing.place,
            standingText(ride, standing, "en-GB"),
        ]),
        [
            [true, null, "111.9 mi"],
            [false, null, "Hidden"],
            [false, null, "Hidden"],
            [false, null, "Hidden"],
        ],
    );
    assert.equal(gapText(ride, ride.standings[0], "en-GB"), null);
});

test("an invitee sees names only, and an unknown value state reads as hidden", () => {
    const [invite] = webFights(
        fixture("fight-snapshot-strava-invitee.json"),
        nina,
        during,
    );
    assert.equal(invite.status, "invited");
    assert.ok(invite.standings.every((standing) => standing.place === null));
    assert.deepEqual(
        invite.standings.map((standing) => standingText(invite, standing)),
        ["Hidden", "Hidden", "Hidden", "Invited"],
    );

    const later = fixture("fight-snapshot-strava.json");
    const parsed = webFightSnapshotSchema.parse({
        ...later,
        members: later.members.map((member) => ({
            ...member,
            value_state: "frozen",
        })),
    });
    assert.ok(
        parsed.members.every((member) => member.value_state === "hidden"),
    );
});

test("a finished Fastest 5k ranks the lowest time first and keeps places", () => {
    const [fastest] = webFights(
        fixture("fight-snapshot-strava-fastest.json"),
        alex,
        during,
    );
    assert.equal(fastest.status, "finished");
    assert.equal(fastest.label, "Fastest 5k");
    assert.deepEqual(
        fastest.standings.map((standing) => [
            standing.profile.handle,
            standing.place,
            standingText(fastest, standing, "en-US"),
            gapText(fastest, standing, "en-US"),
        ]),
        [
            ["leo", 1, "23:08", null],
            ["alex", 2, "24:59", "1:51 behind"],
            ["nina", null, "No result", null],
        ],
    );
});
