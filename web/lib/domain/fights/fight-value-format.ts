import { FIGHT_METRIC_UNITS } from "@/lib/domain/fights/fight-metrics";
import type { FightMetricAggregation, FightMetricKey } from "@/lib/types/fights/fight-metric";

/**
 * A Fight value, stored in its metric's base unit, written for a reader in `locale`. Distance shows
 * miles in the United States, Liberia, Myanmar and the United Kingdom, else kilometres; elevation shows
 * feet in the first three, else metres. Durations read "12h 5m"; a fastest effort reads as a race time,
 * "24:59" or "3:30:00".
 */
export function formatFightValue(
    value: number,
    metric: { key: FightMetricKey; aggregation: FightMetricAggregation },
    locale: string,
): string {
    const region = new Intl.Locale(locale).maximize().region;
    const imperial = region === "US" || region === "LR" || region === "MM";
    const number = (digits: number) =>
        new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const unit = (name: string, digits: number, display: "short" | "narrow" = "short") =>
        new Intl.NumberFormat(locale, {
            style: "unit",
            unit: name,
            unitDisplay: display,
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
        });

    if (metric.aggregation === "fastest") {
        const seconds = Math.round(value);
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const rest = String(seconds % 60).padStart(2, "0");
        return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
    }
    switch (FIGHT_METRIC_UNITS[metric.key]) {
        case "steps":
            return `${number(0).format(Math.round(value))} steps`;
        case "count": {
            const count = Math.round(value);
            return `${number(0).format(count)} ${count === 1 ? "activity" : "activities"}`;
        }
        case "kilocalories":
            return `${number(0).format(Math.round(value))} kcal`;
        case "seconds": {
            const minutesTotal = Math.round(value / 60);
            const hours = Math.floor(minutesTotal / 60);
            const minutes = unit("minute", 0, "narrow").format(minutesTotal % 60);
            return hours > 0 ? `${unit("hour", 0, "narrow").format(hours)} ${minutes}` : minutes;
        }
        case "meters":
            if (metric.key === "elevation_gain") {
                return imperial ? unit("foot", 0).format(value / 0.3048) : unit("meter", 0).format(value);
            }
            return imperial || region === "GB"
                ? unit("mile", 1).format(value / 1609.344)
                : unit("kilometer", 1).format(value / 1000);
    }
}
