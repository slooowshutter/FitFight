import assert from "node:assert/strict";
import { test } from "node:test";
import type { FightSnapshot } from "@/lib/types/fights/fight-snapshot";
import { postableWebFights, webFights, webPostDestinations } from "./web-fight-view";

const you = "00000000-0000-4000-8000-000000000001";
const rival = "00000000-0000-4000-8000-000000000002";
const invitee = "00000000-0000-4000-8000-000000000003";

function snapshot(
    state: FightSnapshot["fights"][number]["state"],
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
    } satisfies FightSnapshot;
}

test("a draft cannot post to a hidden round or an unchecked All fights", () => {
    const data = snapshot("live", "accepted");
    const a = data.fights[0].id;
    const b = "10000000-0000-4000-8000-000000000002";
    data.fights.push({ ...data.fights[0], id: b, ends_at: "2026-10-12T00:00:00Z" });
    data.members.push({ ...data.members[1], fight_id: b });
    const before = postableWebFights(data, you, new Date("2026-10-07"));
    const after = postableWebFights(data, you, new Date("2026-10-09"));
    const onlyB = { type: "fight", fight_id: b };
    assert.deepEqual(webPostDestinations(before, [b], true), [onlyB]);
    assert.deepEqual(webPostDestinations(after, [a], true), []);
    assert.deepEqual(webPostDestinations(after, [a, b], false), [onlyB]);
    assert.deepEqual(webPostDestinations(after, [a, b], true), [{ type: "main" }, onlyB]);
    assert.deepEqual(webPostDestinations([], [a, b], true), []);
});

test("webFights buckets like the app and ranks players before invitees", () => {
    const before = new Date("2026-10-05T00:00:00Z");
    const after = new Date("2026-10-08T12:00:00Z");

    const [live] = webFights(snapshot("live", "accepted"), you, before);
    assert.equal(live.status, "live");
    assert.deepEqual(
        live.standings.map((standing) => [
            standing.profile.handle,
            standing.steps,
            standing.you,
        ]),
        [
            ["rival", 9000, false],
            ["you", 4000, true],
            ["invitee", 0, false],
        ],
    );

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

test("New post offers live fights and recurring series between rounds, never ended rounds", () => {
    const before = new Date("2026-10-05T00:00:00Z");
    const after = new Date("2026-10-08T12:00:00Z");
    const offered = (fights: FightSnapshot, now: Date) =>
        postableWebFights(fights, you, now).map((fight) => fight.fight.id);
    const id = "10000000-0000-4000-8000-000000000001";

    assert.deepEqual(offered(snapshot("live", "accepted"), before), [id]);
    // Last week's Everybody round: the user got the invite and never joined it.
    assert.deepEqual(offered(snapshot("final", "invited"), before), []);
    assert.deepEqual(offered(snapshot("final", "accepted"), before), []);
    assert.deepEqual(offered(snapshot("live", "invited"), before), []);
    assert.deepEqual(offered(snapshot("live", "accepted"), after), []);

    const seriesId = "20000000-0000-4000-8000-000000000001";
    const between = snapshot("live", "accepted");
    const recurring = {
        ...between,
        fights: between.fights.map((fight) => ({
            ...fight,
            series_id: seriesId,
        })),
        series: [
            {
                id: seriesId,
                join_code: null,
                visibility: "invite_only" as const,
                recurring: true,
                suggested: false,
            },
        ],
    };
    assert.deepEqual(offered(recurring, after), [id]);
});
