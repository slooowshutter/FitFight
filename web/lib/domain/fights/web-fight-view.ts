import type { FeedDestination } from "@/lib/types/feed/fight-post";
import type { FightSnapshot } from "@/lib/types/fights/fight-snapshot";

/**
 * The web app's view of a Fights snapshot, bucketed the way the iPhone app's AppModel does: invited, live, pending
 * (ended, waiting for final steps) and finished. Standings put real players first by score, invitees last.
 */
export function webFights(
    snapshot: FightSnapshot,
    userId: string,
    now = new Date(),
) {
    return snapshot.fights.flatMap((fight) => {
        const members = snapshot.members.filter(
            (member) => member.fight_id === fight.id,
        );
        const mine = members.find((member) => member.user_id === userId);
        if (
            fight.state === "draft" ||
            mine?.state === "declined" ||
            mine?.state === "withdrawn"
        )
            return [];

        const ended = fight.state === "final" || fight.state === "cancelled";
        const status =
            mine?.state === "invited" && !ended
                ? "invited"
                : ended
                  ? "finished"
                  : fight.state === "awaiting_final_sync" ||
                      (fight.state === "live" && new Date(fight.ends_at) < now)
                    ? "pending"
                    : "live";

        const standings = members
            .filter(
                (member) =>
                    member.state === "accepted" ||
                    member.state === "invited" ||
                    member.state === "deferred",
            )
            .flatMap((member) => {
                const profile = snapshot.profiles.find(
                    (candidate) => candidate.user_id === member.user_id,
                );
                return profile
                    ? [
                          {
                              member,
                              profile,
                              you: member.user_id === userId,
                              playing: member.state === "accepted",
                              steps:
                                  member.final_value ??
                                  member.current_value ??
                                  0,
                          },
                      ]
                    : [];
            })
            .sort(
                (left, right) =>
                    Number(right.playing) - Number(left.playing) ||
                    right.steps - left.steps,
            );

        return [
            {
                fight,
                status,
                standings,
                series:
                    snapshot.series.find(
                        (series) => series.id === fight.series_id,
                    ) ?? null,
            },
        ];
    });
}

/**
 * The fights New post offers, like the iPhone app's postableFights: live fights and recurring series between rounds,
 * one per series, live first. Ended rounds stay out, so last week's round you were only invited to is never sent.
 */
export function postableWebFights(
    snapshot: FightSnapshot,
    userId: string,
    now = new Date(),
) {
    return webFights(snapshot, userId, now)
        .filter(
            (fight) =>
                fight.status === "live" ||
                (fight.status === "pending" &&
                    fight.series?.recurring === true),
        )
        .sort(
            (left, right) =>
                Number(right.status === "live") -
                    Number(left.status === "live") ||
                left.fight.name.localeCompare(right.fight.name),
        )
        .filter(
            (fight, index, all) =>
                all.findIndex(
                    (other) =>
                        (other.fight.series_id ?? other.fight.id) ===
                        (fight.fight.series_id ?? fight.fight.id),
                ) === index,
        );
}

export function webPostDestinations(
    fights: ReturnType<typeof postableWebFights>,
    selectedIds: string[],
    all: boolean,
): FeedDestination[] {
    const destinations: FeedDestination[] = fights
        .filter(({ fight }) => selectedIds.includes(fight.id))
        .map(({ fight }) => ({ type: "fight", fight_id: fight.id }));
    if (all && destinations.length > 0 && destinations.length === fights.length) {
        destinations.unshift({ type: "main" });
    }
    return destinations;
}
