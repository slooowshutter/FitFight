import assert from "node:assert/strict";
import test from "node:test";
import { formatFightValue } from "@/lib/domain/fights/fight-value-format";

const total = (key: Parameters<typeof formatFightValue>[1]["key"]) => ({ key, aggregation: "total" as const });

test("distance shows kilometres, or miles in the United States and the United Kingdom", () => {
    assert.equal(formatFightValue(212_400, total("distance"), "en-US"), "132.0 mi");
    assert.equal(formatFightValue(212_400, total("distance"), "en-GB"), "132.0 mi");
    assert.equal(formatFightValue(212_400, total("distance"), "fr-FR"), "212,4\u202fkm");
    assert.equal(formatFightValue(0, total("distance"), "de-DE"), "0,0 km");
    assert.equal(formatFightValue(180_100, { key: "distance", aggregation: "longest" }, "en-AU"), "180.1 km");
});

test("elevation shows feet only where people use feet", () => {
    assert.equal(formatFightValue(1234, total("elevation_gain"), "en-US"), "4,049 ft");
    assert.equal(formatFightValue(1234, total("elevation_gain"), "en-GB"), "1,234 m");
    assert.equal(formatFightValue(1234.4, total("elevation_gain"), "fr-FR"), "1\u202f234\u202fm");
});

test("moving time reads in hours and minutes", () => {
    assert.equal(formatFightValue(45_000, total("moving_time"), "en-US"), "12h 30m");
    assert.equal(formatFightValue(2_700, total("moving_time"), "en-US"), "45m");
    assert.equal(formatFightValue(0, total("moving_time"), "en-US"), "0m");
    assert.equal(formatFightValue(3_660, total("moving_time"), "fr-FR"), "1h 1min");
});

test("a fastest effort reads as a race time", () => {
    const fastest = { key: "best_effort" as const, aggregation: "fastest" as const };
    assert.equal(formatFightValue(1_499, fastest, "en-US"), "24:59");
    assert.equal(formatFightValue(12_600, fastest, "fr-FR"), "3:30:00");
    assert.equal(formatFightValue(245.4, fastest, "en-US"), "4:05");
});

test("steps, activities and calories show whole numbers", () => {
    assert.equal(formatFightValue(64_210, total("steps"), "en-US"), "64,210 steps");
    assert.equal(formatFightValue(1, total("activity_count"), "en-US"), "1 activity");
    assert.equal(formatFightValue(12, total("activity_count"), "en-US"), "12 activities");
    assert.equal(formatFightValue(2_345.6, total("calories"), "en-US"), "2,346 kcal");
});
