import type { OutcomeRule } from "../types/database";

export type ScoreMemberInput = {
    userId: string;
    /** Null: no qualifying value, as in a Longest or Fastest Fight with no counted activity. */
    value: number | null;
    personalTarget: number | null;
};

export type ScoreMemberResult = {
    userId: string;
    currentValue: number | null;
    rank: number | null;
    outcomeMinor: number;
    hitGoal: boolean;
};

/** "lower": the lowest value wins, as in a Fastest Fight. */
export type ScoreDirection = "higher" | "lower";

export function fightPot(
    stakeMinor: number | null | undefined,
    acceptedCount: number,
): number {
    const stake = stakeMinor ?? 0;
    if (stake <= 0 || acceptedCount <= 0) {
        return 0;
    }
    return stake * acceptedCount;
}

/** 1 plus the number of strictly better values; null values never beat anyone. */
export function competitionRank(
    value: number,
    values: (number | null)[],
    direction: ScoreDirection = "higher",
): number {
    return (
        values.filter(
            (other) =>
                other !== null &&
                (direction === "lower" ? other < value : other > value),
        ).length + 1
    );
}

function splitEvenly(total: number, userIds: string[]): Map<string, number> {
    const out = new Map<string, number>();
    const ordered = [...userIds].sort((a, b) => a.localeCompare(b));
    if (ordered.length === 0 || total <= 0) {
        for (const id of ordered) {
            out.set(id, 0);
        }
        return out;
    }
    const base = Math.floor(total / ordered.length);
    const remainder = total % ordered.length;
    ordered.forEach((id, index) => {
        out.set(id, base + (index < remainder ? 1 : 0));
    });
    return out;
}

function allocateProportional(
    members: ScoreMemberInput[],
    pot: number,
): Map<string, number> {
    const out = new Map<string, number>();
    const total = members.reduce((sum, member) => sum + (member.value ?? 0), 0);
    if (pot <= 0 || total <= 0) {
        for (const member of members) {
            out.set(member.userId, 0);
        }
        return out;
    }

    const exact = members.map((member) => ({
        userId: member.userId,
        exact: ((member.value ?? 0) / total) * pot,
    }));
    const floors = exact.map((row) => ({
        userId: row.userId,
        amount: Math.floor(row.exact),
        frac: row.exact - Math.floor(row.exact),
    }));
    let remain = pot - floors.reduce((sum, row) => sum + row.amount, 0);
    const order = [...floors].sort((a, b) => {
        if (b.frac !== a.frac) {
            return b.frac - a.frac;
        }
        return a.userId.localeCompare(b.userId);
    });
    for (const row of order) {
        if (remain <= 0) {
            break;
        }
        row.amount += 1;
        remain -= 1;
    }
    for (const row of floors) {
        out.set(row.userId, row.amount);
    }
    return out;
}

function goalTarget(
    member: ScoreMemberInput,
    defaultGoalValue: number | null,
): number | null {
    if (
        member.personalTarget !== null &&
        Number.isFinite(member.personalTarget)
    ) {
        return member.personalTarget;
    }
    if (defaultGoalValue !== null && Number.isFinite(defaultGoalValue)) {
        return defaultGoalValue;
    }
    return null;
}

/**
 * Ranks and pot shares. A member with a null value ranks after everyone, with a null rank.
 * `highest_total` with direction "lower" is a Fastest Fight: the best value wins.
 */
export function scoreFight(input: {
    outcomeRule: OutcomeRule;
    stakeMinor: number | null;
    defaultGoalValue: number | null;
    members: ScoreMemberInput[];
    direction?: ScoreDirection;
}): ScoreMemberResult[] {
    const members = input.members;
    const direction = input.direction ?? "higher";
    const values = members.map((member) => member.value);
    const pot = fightPot(input.stakeMinor, members.length);
    const outcomes = new Map<string, number>();

    switch (input.outcomeRule) {
        case "highest_total": {
            const scored = values.filter((value) => value !== null);
            const top =
                direction === "lower"
                    ? scored.length > 0 ? Math.min(...scored) : null
                    : Math.max(0, ...scored);
            const winners = members
                .filter((member) => member.value !== null && member.value === top)
                .map((m) => m.userId);
            const split =
                top !== null && (direction === "lower" || top > 0)
                    ? splitEvenly(pot, winners)
                    : new Map<string, number>();
            for (const member of members) {
                outcomes.set(member.userId, split.get(member.userId) ?? 0);
            }
            break;
        }
        case "proportional": {
            const split = allocateProportional(members, pot);
            for (const member of members) {
                outcomes.set(member.userId, split.get(member.userId) ?? 0);
            }
            break;
        }
        case "hit_your_goal": {
            const hitters = members
                .filter((member) => {
                    const target = goalTarget(member, input.defaultGoalValue);
                    return target !== null && (member.value ?? 0) >= target;
                })
                .map((member) => member.userId);
            const split = splitEvenly(pot, hitters);
            for (const member of members) {
                outcomes.set(member.userId, split.get(member.userId) ?? 0);
            }
            break;
        }
        default: {
            const exhaustive: never = input.outcomeRule;
            throw new Error(`Unsupported outcome rule: ${String(exhaustive)}`);
        }
    }

    return members
        .map((member) => {
            const target = goalTarget(member, input.defaultGoalValue);
            return {
                userId: member.userId,
                currentValue: member.value,
                rank:
                    member.value === null
                        ? null
                        : competitionRank(member.value, values, direction),
                outcomeMinor: outcomes.get(member.userId) ?? 0,
                hitGoal: target !== null && (member.value ?? 0) >= target,
            };
        })
        .sort(
            (a, b) =>
                (a.rank ?? Number.MAX_SAFE_INTEGER) -
                    (b.rank ?? Number.MAX_SAFE_INTEGER) ||
                a.userId.localeCompare(b.userId),
        );
}
