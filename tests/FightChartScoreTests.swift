import Foundation

struct Person: Codable, Hashable { var id: String; var name: String; var isYou = false }
struct Standing {
    var person: Person; var score: Double
    var invited = false; var deferred = false
    var finalStepsComplete: Bool? = nil; var rank: Int? = nil
    var valueState: String? = nil; var noValue: Bool? = nil
    var showsValue: Bool { (valueState ?? "shown") == "shown" && noValue != true }
}
// DAY_SCORE
struct FightDay { var label: String; var scores: [DayScore]; var day: String? = nil }
struct MemberRow {
    var userId: UUID; var stepCheckpoints: [FightStepCheckpoint]?
    var metricCheckpoints: [FightMetricCheckpoint]? = nil
}
struct FightMetric {
    var isSteps = true; var isBestSoFar = false
    static let steps = FightMetric()
}
enum FightStatus { case live, pending, finished }
enum Color { case unused }
struct Theme {
    var mossFill = Color.unused; var gold = Color.unused
    var emberFill = Color.unused; var mossEdge = Color.unused
    var emberText = Color.unused; var textSecondary = Color.unused
}
// CHECKPOINT_TYPE
// CHART_MODEL

enum AppModel {
    // PRODUCTION_METHODS

    static func run() {
        let a = Person(id: UUID().uuidString, name: "A")
        let b = Person(id: UUID().uuidString, name: "B")
        let encodedDay = try! JSONEncoder().encode(DayScore(person: a, value: 12000))
        var oldCacheDay = try! JSONSerialization.jsonObject(with: encodedDay) as! [String: Any]
        oldCacheDay.removeValue(forKey: "hasData")
        let oldCacheData = try! JSONSerialization.data(withJSONObject: oldCacheDay)
        precondition((try? JSONDecoder().decode(DayScore.self, from: oldCacheData)) == nil,
                     "Legacy chart caches must not decode as confirmed history")
        let standings = orderedStandings([Standing(person: a, score: 4000), Standing(person: b, score: 6000)], status: .live)
        var members = [
            MemberRow(userId: UUID(uuidString: a.id)!, stepCheckpoints: [
                FightStepCheckpoint(day: "2026-09-15", cutoffAt: "2026-09-15T18:00:00Z", steps: 4000)
            ]),
            MemberRow(userId: UUID(uuidString: b.id)!, stepCheckpoints: [
                FightStepCheckpoint(day: "2026-09-15", cutoffAt: "2026-09-15T18:00:00Z", steps: 6000)
            ])
        ]
        var model = FightDayChartModel(days: dayCards(from: members, standings: standings), standings: standings, theme: Theme())
        precondition(model.dayCount == 1)
        precondition(model.series.first?.person.id == b.id)
        precondition(model.series.map(\.total) == [6000, 4000])
        precondition(model.series.map { $0.cumulative.last! } == [6000, 4000])

        // Reproduce the old noon-start chart, including steps before the Fight.
        let unrelatedDays = [FightDay(label: "Sep 15", scores: [DayScore(person: a, value: 12000), DayScore(person: b, value: 7000)])]
        model = FightDayChartModel(days: unrelatedDays, standings: standings, theme: Theme())
        precondition(model.dayCount == 1, "Rejected calendar leftovers still plot the confirmed totals")
        precondition(model.series.map(\.daily) == [[6000], [4000]], "Unrelated calendar totals must never appear as Fight history")
        precondition(model.series.map(\.total) == [6000, 4000], "Oval always uses the ranked scores")

        members[0].stepCheckpoints = nil
        var mixed = FightDayChartModel(days: dayCards(from: members, standings: standings), standings: standings, theme: Theme())
        precondition(mixed.dayCount == 1, "A confirmed history still charts when a peer has none")
        precondition(mixed.series[0].daily == [6000])
        precondition(mixed.series[1].daily == [nil], "Legacy uploads cannot invent a daily curve")
        precondition(mixed.values(mixed.series[1], cumulative: true) == [nil], "Pace must not draw missing history as zero")
        precondition(mixed.series[1].cumulative[0] == nil, "The Pace inspector must show a gap for missing history")
        members[0].stepCheckpoints = [FightStepCheckpoint(day: "2026-09-15", cutoffAt: "2026-09-15T18:00:00Z", steps: 9000)]
        mixed = FightDayChartModel(days: dayCards(from: members, standings: standings), standings: standings, theme: Theme())
        precondition(mixed.dayCount == 1, "A stale history must not accompany a newer total")
        precondition(mixed.series[0].daily == [6000])
        precondition(mixed.series[1].daily == [nil])
        precondition(mixed.values(mixed.series[1], cumulative: true) == [nil], "Stale history must also stay missing in Pace")
        var none = members
        none[0].stepCheckpoints = nil
        none[1].stepCheckpoints = nil
        precondition(dayCards(from: none, standings: standings).isEmpty, "No confirmed history stays empty")
        let totals = FightDayChartModel(days: [], standings: standings, theme: Theme())
        precondition(totals.dayCount == 1, "Bars and pace still plot the same confirmed totals as the oval")
        precondition(totals.series.map(\.daily) == [[6000], [4000]])
        precondition(totals.series.map { $0.cumulative.last! } == [6000, 4000])

        members[0].stepCheckpoints = [FightStepCheckpoint(day: "2026-09-15", cutoffAt: "2026-09-15T18:00:00Z", steps: 4000)]
        members[1].stepCheckpoints = [
            FightStepCheckpoint(day: "2026-09-15", cutoffAt: "2026-09-15T22:00:00Z", steps: 5000),
            FightStepCheckpoint(day: "2026-09-16", cutoffAt: "2026-09-16T12:00:00Z", steps: 6000)
        ]
        model = FightDayChartModel(days: dayCards(from: members, standings: standings), standings: standings, theme: Theme())
        precondition(model.dayCount == 2, "The graph ends at the latest saved day, without future zeros")
        precondition(model.series[1].daily[1] == nil, "A participant who has not synced has missing data, not zero steps")
        precondition(model.series[1].cumulative == [4000, 4000], "The cumulative curve keeps the last confirmed total")
        precondition(model.series[0].daily == [5000, 1000])

        let correctedStandings = orderedStandings([Standing(person: a, score: 4000), Standing(person: b, score: 3000)], status: .live)
        members[1].stepCheckpoints = [
            FightStepCheckpoint(day: "2026-09-15", cutoffAt: "2026-09-15T22:00:00Z", steps: 2000),
            FightStepCheckpoint(day: "2026-09-16", cutoffAt: "2026-09-16T12:00:00Z", steps: 3000)
        ]
        model = FightDayChartModel(days: dayCards(from: members, standings: correctedStandings), standings: correctedStandings, theme: Theme())
        precondition(model.series.first?.person.id == a.id, "A late correction changes the graph and standings together")
        precondition(model.series[1].daily == [2000, 1000])

        let final = orderedStandings([
            Standing(person: a, score: 4000, rank: 2), Standing(person: b, score: 3000, rank: 1)
        ], status: .finished)
        model = FightDayChartModel(days: dayCards(from: members, standings: final), standings: final, theme: Theme())
        precondition(model.series.first?.person.id == b.id, "Final forfeits keep the official ranking")

        // A Strava ride Fight: totals in metres from metric checkpoints, and a member who hides theirs.
        let c = Person(id: UUID().uuidString, name: "C")
        let ride = FightMetric(isSteps: false, isBestSoFar: false)
        let rideStandings = orderedStandings([
            Standing(person: a, score: 180_100), Standing(person: b, score: 212_400),
            Standing(person: c, score: 0, valueState: "not_sharing", noValue: true),
        ], status: .live)
        precondition(rideStandings.map(\.person.id) == [b.id, a.id, c.id], "Hidden numbers rank after every shown one")
        let rideMembers = [
            MemberRow(userId: UUID(uuidString: a.id)!, stepCheckpoints: nil, metricCheckpoints: [
                FightMetricCheckpoint(day: "2026-10-20", cutoffAt: "2026-10-20T22:00:00Z", value: 42_000),
                FightMetricCheckpoint(day: "2026-10-21", cutoffAt: "2026-10-21T22:00:00Z", value: 180_100),
            ]),
            MemberRow(userId: UUID(uuidString: b.id)!, stepCheckpoints: nil, metricCheckpoints: [
                FightMetricCheckpoint(day: "2026-10-20", cutoffAt: "2026-10-20T22:00:00Z", value: 61_000),
                FightMetricCheckpoint(day: "2026-10-21", cutoffAt: "2026-10-21T22:00:00Z", value: 212_400),
            ]),
        ]
        let rideDays = dayCards(from: rideMembers, standings: rideStandings, metric: ride)
        precondition(rideDays.first?.scores.count == 2, "A member who doesn't share has no curve")
        model = FightDayChartModel(days: rideDays, standings: rideStandings.filter(\.showsValue), theme: Theme())
        precondition(model.series.map(\.daily) == [[61_000, 151_400], [42_000, 138_100]], "Ride days plot what each day added")
        precondition(model.series.map { $0.cumulative.last! } == [212_400, 180_100])

        // A fastest 5k: the lowest time ranks first and every point is the best so far, never a sum.
        let fastest = FightMetric(isSteps: false, isBestSoFar: true)
        let raceStandings = orderedStandings([
            Standing(person: a, score: 1_499), Standing(person: b, score: 1_388),
            Standing(person: c, score: 0, noValue: true),
        ], status: .live, lowerWins: true)
        precondition(raceStandings.map(\.person.id) == [b.id, a.id, c.id], "The lowest time leads and no run goes last")
        let raceMembers = [
            MemberRow(userId: UUID(uuidString: a.id)!, stepCheckpoints: nil, metricCheckpoints: [
                FightMetricCheckpoint(day: "2026-10-13", cutoffAt: "2026-10-13T22:00:00Z", value: 1_560),
                FightMetricCheckpoint(day: "2026-10-15", cutoffAt: "2026-10-15T22:00:00Z", value: 1_499),
            ]),
            MemberRow(userId: UUID(uuidString: b.id)!, stepCheckpoints: nil, metricCheckpoints: [
                FightMetricCheckpoint(day: "2026-10-13", cutoffAt: "2026-10-13T22:00:00Z", value: 1_388),
            ]),
        ]
        let raceDays = dayCards(from: raceMembers, standings: raceStandings, metric: fastest)
        model = FightDayChartModel(
            days: raceDays, standings: raceStandings.filter(\.showsValue), theme: Theme(), bestSoFar: true, lowerWins: true
        )
        precondition(model.series.map(\.daily) == [[1_388, 1_388], [1_560, 1_499]], "A best so far holds on days without a better run")
        precondition(model.series.map(\.cumulative) == model.series.map(\.daily), "Best so far is never summed")
        print("Fight charts: matching totals, noon-start regression, legacy data, stale data, late sync, corrections, final ranks, Strava totals, hidden members and fastest runs passed")
    }
}

@main struct FightChartScoreTests { static func main() { AppModel.run() } }
