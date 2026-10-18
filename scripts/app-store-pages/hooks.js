// Sample data for the App Store captures only: an eight-person office fight.
globalThis.__AFTER_HOOK = (d, scenario) => {
    if (scenario === "empty" || scenario === "loading" || !location.search.includes("office=1")) return;
    Object.assign(d.people, {
        maya: { id: "maya", name: "Maya", handle: "@maya", initials: "MA", companion: "fox" },
        ivy: { id: "ivy", name: "Ivy", handle: "@ivy", initials: "IV", companion: "otter" },
        max: { id: "max", name: "Max", handle: "@max", initials: "MA", companion: "bear" },
    });
    const base = d.fights.find((f) => f.id === "weekend");
    if (!base) return;
    const cast = [["maya", 21480], ["alex", 19820], ["leo", 17240], ["nina", 16010], ["theo", 14300], ["sam", 12950], ["ivy", 9870], ["max", 8120]];
    const office = JSON.parse(JSON.stringify(base));
    Object.assign(office, { id: "office", name: "Office steps", joinCode: "W2N7", actionText: "Plans the next team walk", lengthDays: 7, recurring: true, seriesId: "series-office-cap" });
    const end = Date.now() + 54 * 3600e3;
    office.windowEnd = new Date(end).toISOString();
    office.windowStart = new Date(end - 7 * 86400e3).toISOString();
    office.standings = cast.map(([person, score], i) => ({ person, score, lastSyncedAt: new Date(Date.now() - (i + 1) * 300e3).toISOString(), rank: i + 1 }));
    const w = [0.8, 1.1, 1.3, 0.9, 1.0];
    const wt = w.reduce((a, b) => a + b, 0);
    office.days = w.map((_, day) => {
        const before = w.slice(0, day).reduce((a, b) => a + b, 0);
        return { label: `Day ${day + 1}`, day: new Date(Date.parse(office.windowStart) + day * 86400e3).toISOString().slice(0, 10),
            scores: cast.map(([person, total]) => ({ person, value: Math.round(total * (before + w[day]) / wt) - Math.round(total * before / wt) })) };
    });
    d.fights.unshift(office);
};
