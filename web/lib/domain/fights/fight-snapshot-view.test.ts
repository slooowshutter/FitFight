import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
    fightMetricSnapshotSchema,
    fightSnapshotRowSchema,
    type FightMetricSnapshot,
    type FightSnapshotRow,
} from "@/lib/types/fights/fight-snapshot";
import { fightSnapshotMetricView } from "./fight-snapshot-view";

const fixture = (name: string): FightMetricSnapshot =>
    fightMetricSnapshotSchema.parse(
        JSON.parse(readFileSync(new URL(`../../../../contracts/fixtures/${name}`, import.meta.url), "utf8")),
    );

const alex = "c0000000-0000-4000-8000-000000000001";
const leo = "c0000000-0000-4000-8000-000000000002";
const nina = "c0000000-0000-4000-8000-000000000003";

/** The database rows behind a fixture: what the snapshot query reads before the viewer rule. */
function rows(snapshot: FightMetricSnapshot, garmin: string[], joinCode: string): FightSnapshotRow {
    return fightSnapshotRowSchema.parse({
        ...snapshot,
        friends: snapshot.friends,
        profiles: snapshot.profiles.map((profile) => ({ ...profile, avatar_media_id: null })),
        fights: snapshot.fights.map(({ metric, ...fight }) => ({
            ...fight,
            friends: false,
            metric: metric?.key,
            metric_source: metric?.source,
            metric_aggregation: metric?.aggregation,
            sport_group: metric?.sport_group,
            sport_types: metric?.sport_types,
            effort_distance: metric?.effort_distance,
        })),
        members: snapshot.members.map(({ value_state, ...member }) => ({
            ...member,
            score_state: member.state === "accepted" ? (value_state === "shown" ? "counting" : value_state) : null,
            garmin_sourced: garmin.includes(member.user_id),
            metric_checkpoints: member.metric_checkpoints ?? null,
        })),
        series: snapshot.series.map((series) => ({ ...series, join_code: joinCode })),
    });
}

function view(row: FightSnapshotRow, viewerId: string, friendDisplay: boolean) {
    return fightMetricSnapshotSchema.parse({
        ...row,
        ...fightSnapshotMetricView(row, viewerId, friendDisplay),
        profiles: [],
    });
}

test("a joined member sees every sharing total and the Garmin line, and nobody gets a join code", () => {
    const expected = fixture("fight-snapshot-strava.json");
    const actual = view(rows(expected, [leo], "OCTRIDE"), alex, true);
    assert.deepEqual(actual.fights, expected.fights);
    assert.deepEqual(actual.members, expected.members);
    assert.deepEqual(actual.series, expected.series);
});

test("with sharing off the caller keeps their own total without a place, and everyone else is hidden", () => {
    const shared = fixture("fight-snapshot-strava.json");
    const expected = fixture("fight-snapshot-strava-hidden.json");
    const actual = view(rows(shared, [leo], "OCTRIDE"), alex, false);
    assert.deepEqual(actual.fights, expected.fights);
    assert.deepEqual(actual.members, expected.members);
});

test("an invitee sees names only, whatever the rows hold", () => {
    const shared = fixture("fight-snapshot-strava.json");
    const row = rows(shared, [leo], "OCTRIDE");
    row.members = row.members.map((member) =>
        member.user_id === nina
            ? { ...member, state: "invited", score_state: null, current_value: null, rank: null, last_synced_at: null, metric_checkpoints: null }
            : member,
    );
    const actual = view(row, nina, true);
    assert.deepEqual(
        actual.members.map((member) => [member.user_id === nina, member.value_state, member.current_value, member.rank]),
        [[false, "hidden", null, null], [false, "hidden", null, null], [true, "shown", null, null], [false, "hidden", null, null]],
    );
    assert.equal(actual.fights[0].metric?.garmin_data, false, "a Garmin total the caller cannot see adds no Garmin line");
});

test("a finished Fastest Fight ranks the lowest time first and keeps a member without a time unranked", () => {
    const expected = fixture("fight-snapshot-strava-fastest.json");
    const actual = view(rows(expected, [], "FAST5K"), alex, true);
    assert.deepEqual(actual.fights, expected.fights);
    assert.deepEqual(actual.members, expected.members);
});

test("a Steps Fight keeps its Steps checkpoints and gets the default metric", () => {
    const strava = fixture("fight-snapshot-strava.json");
    const row = rows(strava, [], "STEPS1");
    row.fights = row.fights.map((fight) => ({
        ...fight, metric: "steps", metric_source: "apple_health", sport_group: null, sport_types: null,
    }));
    row.members = row.members.map((member) => ({
        ...member, score_state: null, metric_checkpoints: null,
        step_checkpoints: [{ day: "2026-10-20", cutoff_at: "2026-10-20T22:00:00Z", steps: 8_000 }],
    }));
    const actual = view(row, nina, true);
    assert.deepEqual(actual.fights[0].metric, {
        key: "steps", source: "apple_health", aggregation: "total", unit: "steps", sport_group: null,
        sport_types: null, effort_distance: null, lower_wins: false, sharing: "on", garmin_data: false,
    });
    assert.ok(actual.members.every((member) => member.value_state === "shown" && member.step_checkpoints?.length === 1));
    assert.ok(actual.members.every((member) => member.metric_checkpoints === null));
    assert.equal(actual.series[0].join_code, "STEPS1");
});
