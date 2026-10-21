import assert from "node:assert/strict";
import { test } from "node:test";
import {
    competitionRank,
    fightPot,
    scoreFight,
} from "./score-fight";

test("fight pot is stake times accepted count", () => {
    assert.equal(fightPot(1000, 3), 3000);
    assert.equal(fightPot(null, 3), 0);
    assert.equal(fightPot(500, 0), 0);
});

test("highest total ranks members and splits ties deterministically", () => {
    const winner = scoreFight({
        outcomeRule: "highest_total",
        stakeMinor: 1000,
        defaultGoalValue: null,
        members: [
            { userId: "b", value: 8000, personalTarget: null },
            { userId: "a", value: 12000, personalTarget: null },
            { userId: "c", value: 8000, personalTarget: null },
        ],
    });
    assert.deepEqual(
        winner.map(({ userId, rank, outcomeMinor }) => ({
            userId,
            rank,
            outcomeMinor,
        })),
        [
            { userId: "a", rank: 1, outcomeMinor: 3000 },
            { userId: "b", rank: 2, outcomeMinor: 0 },
            { userId: "c", rank: 2, outcomeMinor: 0 },
        ],
    );

    const tie = scoreFight({
        outcomeRule: "highest_total",
        stakeMinor: 333,
        defaultGoalValue: null,
        members: [
            { userId: "c", value: 10, personalTarget: null },
            { userId: "a", value: 10, personalTarget: null },
            { userId: "b", value: 10, personalTarget: null },
        ],
    });
    assert.equal(
        tie.reduce((sum, row) => sum + row.outcomeMinor, 0),
        999,
    );
    assert.equal(competitionRank(10, [10, 10, 10]), 1);
});

test("proportional and goal scoring allocate the complete pot", () => {
    const proportional = scoreFight({
        outcomeRule: "proportional",
        stakeMinor: 100,
        defaultGoalValue: null,
        members: [
            { userId: "a", value: 2, personalTarget: null },
            { userId: "b", value: 1, personalTarget: null },
        ],
    });
    assert.equal(
        proportional.find((row) => row.userId === "a")?.outcomeMinor,
        133,
    );
    assert.equal(
        proportional.find((row) => row.userId === "b")?.outcomeMinor,
        67,
    );

    const goals = scoreFight({
        outcomeRule: "hit_your_goal",
        stakeMinor: 1000,
        defaultGoalValue: 8000,
        members: [
            { userId: "a", value: 9000, personalTarget: 8000 },
            { userId: "b", value: 5000, personalTarget: null },
        ],
    });
    assert.equal(goals.find((row) => row.userId === "a")?.outcomeMinor, 2000);
    assert.equal(goals.find((row) => row.userId === "a")?.hitGoal, true);
    assert.equal(goals.find((row) => row.userId === "b")?.outcomeMinor, 0);
});

test("a Fastest Fight ranks the lowest time first and a member without a time last, unranked", () => {
    const fastest = scoreFight({
        outcomeRule: "highest_total",
        stakeMinor: null,
        defaultGoalValue: null,
        direction: "lower",
        members: [
            { userId: "alex", value: 1499, personalTarget: null },
            { userId: "nina", value: null, personalTarget: null },
            { userId: "leo", value: 1388, personalTarget: null },
            { userId: "sam", value: 1499, personalTarget: null },
        ],
    });
    assert.deepEqual(
        fastest.map(({ userId, rank, currentValue }) => ({ userId, rank, currentValue })),
        [
            { userId: "leo", rank: 1, currentValue: 1388 },
            { userId: "alex", rank: 2, currentValue: 1499 },
            { userId: "sam", rank: 2, currentValue: 1499 },
            { userId: "nina", rank: null, currentValue: null },
        ],
    );
    assert.equal(competitionRank(1499, [1388, null, 1499], "lower"), 2);
    assert.equal(competitionRank(1388, [1388, null, 1499], "lower"), 1);
});

test("a null value never beats anyone in a higher-wins Fight", () => {
    const longest = scoreFight({
        outcomeRule: "highest_total",
        stakeMinor: null,
        defaultGoalValue: null,
        members: [
            { userId: "a", value: null, personalTarget: null },
            { userId: "b", value: 0, personalTarget: null },
        ],
    });
    assert.deepEqual(
        longest.map(({ userId, rank }) => ({ userId, rank })),
        [
            { userId: "b", rank: 1 },
            { userId: "a", rank: null },
        ],
    );
    const nobody = scoreFight({
        outcomeRule: "highest_total",
        stakeMinor: null,
        defaultGoalValue: null,
        direction: "lower",
        members: [{ userId: "a", value: null, personalTarget: null }],
    });
    assert.deepEqual(nobody.map((row) => row.rank), [null]);
});
