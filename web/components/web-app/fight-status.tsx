import { Badge } from "@/components/ui/badge";
import { gapText } from "@/lib/domain/fights/web-fight-view";
import type { WebFight } from "@/lib/types/fights/web-fight";

export function FightTimeText({ fight }: { fight: WebFight }) {
    const daysLeft = Math.ceil(
        (new Date(fight.fight.ends_at).getTime() - Date.now()) / 86_400_000,
    );
    const at = (iso: string) =>
        new Date(iso).toLocaleString(undefined, {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
        });
    const ends = at(fight.fight.ends_at);
    return fight.status === "finished"
        ? `${fight.fight.state === "cancelled" ? "Cancelled" : "Ended"} ${ends}`
        : fight.status === "pending"
          ? fight.metric.source === "strava"
              ? fight.fight.grace_ends_at
                  ? `Fight over. Late Strava uploads count until ${at(fight.fight.grace_ends_at)}`
                  : "Fight over. Waiting for late Strava uploads"
              : fight.metric.key === "steps"
                ? "Waiting for final steps"
                : "Waiting for final Apple Health data"
          : new Date(fight.fight.starts_at) > new Date()
            ? `Starts ${new Date(fight.fight.starts_at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short" })}`
            : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left · ends ${ends}`;
}

export function FightResultBadge({ fight }: { fight: WebFight }) {
    const you = fight.standings.find((standing) => standing.you);
    const leader = fight.standings[0];
    if (fight.status === "invited") {
        return <Badge variant="secondary">Invited</Badge>;
    }
    if (
        fight.fight.state === "cancelled" ||
        !you?.playing ||
        !leader ||
        leader.value === 0
    ) {
        return null;
    }
    // With Strava sharing off nobody has a place, so a Strava Fight that ended that way has no winner.
    if (fight.standings.every((standing) => standing.place === null)) {
        return fight.status === "finished" &&
            fight.metric.source === "strava" ? (
            <Badge variant="secondary">No winner</Badge>
        ) : null;
    }
    if (fight.status === "finished") {
        return you.place === 1 ? (
            <Badge>Won</Badge>
        ) : (
            <Badge variant="destructive">Lost</Badge>
        );
    }
    if (you.place === 1) {
        return <Badge>You lead</Badge>;
    }
    const gap = gapText(fight, you);
    return gap ? <Badge variant="destructive">{gap}</Badge> : null;
}
