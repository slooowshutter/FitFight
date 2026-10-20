import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { z } from "zod";
import { fightMetricAllowed } from "@/lib/domain/fights/fight-metrics";
import { STRAVA_SHARE_CONSENT_VERSION } from "@/lib/strava/strava-settings";
import {
    createFightMetricFieldsSchema,
    fightSnapshotMetricFightFieldsSchema,
    fightSnapshotMetricMemberFieldsSchema,
} from "@/lib/types/fights/fight-metric";
import { fightSnapshotSchema } from "@/lib/types/fights/fight-snapshot";
import {
    stravaActivitiesResponseSchema,
    stravaConnectionSchema,
    stravaWebhookEventSchema,
} from "@/lib/types/strava/strava";

const fixture = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`../../../contracts/fixtures/${name}`, import.meta.url), "utf8"));

// The snapshot as clients that send the fight-metrics feature receive it.
const metricSnapshotSchema = fightSnapshotSchema.extend({
    fights: z.array(fightSnapshotSchema.shape.fights.element.merge(fightSnapshotMetricFightFieldsSchema).strict()),
    members: z.array(fightSnapshotSchema.shape.members.element.merge(fightSnapshotMetricMemberFieldsSchema).strict()),
});

test("the Strava snapshot fixtures match the fight-metrics snapshot contract", () => {
    for (const name of [
        "fight-snapshot-strava.json",
        "fight-snapshot-strava-hidden.json",
        "fight-snapshot-strava-invitee.json",
        "fight-snapshot-strava-fastest.json",
    ]) {
        const snapshot = metricSnapshotSchema.parse(fixture(name));
        for (const fight of snapshot.fights) {
            assert.ok(fight.metric, `${name} names the metric`);
            assert.equal(fight.metric.lower_wins, fight.metric.aggregation === "fastest");
        }
        for (const member of snapshot.members) {
            assert.equal(member.step_checkpoints, null, `${name}: Strava Fights never send step checkpoints`);
            if (member.value_state !== "shown") {
                assert.equal(member.current_value, null, `${name}: a ${member.value_state} member has no value`);
                assert.equal(member.rank, null);
                assert.equal(member.metric_checkpoints ?? null, null);
            }
        }
        assert.deepEqual(snapshot.step_days, [], `${name}: Strava Fights never share Apple Health days`);
        assert.ok(snapshot.series.every((series) => series.join_code === null && !series.recurring));
    }
});

test("an installed build's snapshot schema still reads the Strava fixtures, ignoring the new fields", () => {
    const legacy = fightSnapshotSchema.parse(fixture("fight-snapshot-strava.json"));
    assert.equal(legacy.fights.length, 1);
    assert.equal("metric" in legacy.fights[0], false);
});

test("the Strava connection, activities and create fixtures match their contracts", () => {
    const connection = stravaConnectionSchema.parse(fixture("strava-connection.json"));
    assert.equal(connection.activities_allowed, true);

    const activities = stravaActivitiesResponseSchema.parse(fixture("strava-activities.json"));
    const counted = activities.activities.filter((activity) => activity.counted);
    assert.equal(
        counted.reduce((sum, activity) => sum + activity.distance_m, 0),
        activities.total,
        "the counted rides add up to the total",
    );
    assert.ok(activities.activities.every((activity) => activity.counted === (activity.reason === null)));

    const create = createFightMetricFieldsSchema.parse(fixture("create-fight-strava-request.json"));
    assert.equal(create.shareConsentVersion, STRAVA_SHARE_CONSENT_VERSION);
    assert.equal(
        fightMetricAllowed(
            {
                source: create.source ?? "apple_health",
                metric: create.metric ?? "steps",
                aggregation: create.aggregation ?? "total",
                sportGroup: create.sportGroup ?? null,
                effortDistance: create.effortDistance ?? null,
            },
            false,
        ),
        true,
    );
});

test("Strava webhook events parse with string updates, and other objects are refused", () => {
    const event = stravaWebhookEventSchema.parse({
        aspect_type: "update",
        event_time: 1_792_000_000,
        object_id: 12345678,
        object_type: "athlete",
        owner_id: 12345678,
        subscription_id: 120475,
        updates: { authorized: "false" },
    });
    assert.equal(event.updates.authorized, "false");
    assert.equal(
        stravaWebhookEventSchema.safeParse({ ...event, object_type: "club" }).success,
        false,
    );
});
