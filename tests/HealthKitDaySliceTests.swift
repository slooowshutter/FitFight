import Foundation

// Stand-ins for the HealthKit types the daily reads use. Like Apple's HKStatisticsCollection, the store
// cuts each day slice from the anchor on the phone's clock (Calendar.current), not the calendar the app
// passes in. Each statistic keeps its whole slice as startDate...endDate, as Apple's does.
struct HKUnit { static func count() -> HKUnit { HKUnit() } }
struct HKQuantity {
    let value: Double
    func `is`(compatibleWith unit: HKUnit) -> Bool { true }
    func doubleValue(for unit: HKUnit) -> Double { value }
}
class HKSampleType {}
final class HKQuantityType: HKSampleType {}
struct HKStatistics {
    let startDate: Date
    let endDate: Date
    let sum: Double?
    func sumQuantity() -> HKQuantity? { sum.map(HKQuantity.init) }
}
struct HKStatisticsOptions: OptionSet {
    let rawValue: Int
    static let cumulativeSum = HKStatisticsOptions(rawValue: 1)
}
struct SamplePredicate { let start: Date; let end: Date }
enum HKQuery {
    static func predicateForSamples(withStart start: Date, end: Date) -> SamplePredicate {
        SamplePredicate(start: start, end: end)
    }
}
final class HKStatisticsCollection {
    let slices: [HKStatistics]
    init(_ slices: [HKStatistics]) { self.slices = slices }
    func enumerateStatistics(from start: Date, to end: Date, with block: (HKStatistics, UnsafeMutablePointer<ObjCBool>) -> Void) {
        var stop: ObjCBool = false
        for slice in slices where slice.endDate > start && slice.startDate < end { block(slice, &stop) }
    }
}
final class HKStatisticsCollectionQuery {
    let predicate: SamplePredicate
    let anchor: Date
    let interval: DateComponents
    var initialResultsHandler: ((HKStatisticsCollectionQuery, HKStatisticsCollection?, Error?) -> Void)?
    init(
        quantityType: HKQuantityType, quantitySamplePredicate: SamplePredicate, options: HKStatisticsOptions,
        anchorDate: Date, intervalComponents: DateComponents
    ) {
        predicate = quantitySamplePredicate
        anchor = anchorDate
        interval = intervalComponents
    }
}
final class HKHealthStore {
    var samples: [(Date, Double)] = []
    var intervals: [DateComponents] = []
    func execute(_ query: HKStatisticsCollectionQuery) {
        intervals.append(query.interval)
        let phone = Calendar.current
        var slices: [HKStatistics] = []
        var index = 0
        while let start = phone.date(byAdding: .day, value: index * query.interval.day!, to: query.anchor),
              let end = phone.date(byAdding: .day, value: (index + 1) * query.interval.day!, to: query.anchor),
              start < query.predicate.end {
            let inside = samples.filter { $0.0 >= max(start, query.predicate.start) && $0.0 < min(end, query.predicate.end) }
            slices.append(HKStatistics(startDate: start, endDate: end, sum: inside.isEmpty ? nil : inside.reduce(0) { $0 + $1.1 }))
            index += 1
        }
        query.initialResultsHandler?(query, HKStatisticsCollection(slices), nil)
    }
}
enum FitFightHealthKitStepSync {
// API_MODELS
}
enum HealthKitStepAggregates {
    static let maxCount = 2_147_483_647
    // DATE_HELPERS
}
enum HealthKitActivityAggregates {
    // PRODUCTION_METHODS

    private static func standHours(store: HKHealthStore, start: Date, end: Date, calendar: Calendar) async throws -> [String: Double] {
        [:]
    }
}

@main struct HealthKitDaySliceTests {
    /// Day N of the run gets N thousand Steps, walked at 08:00, 12:00 and 20:00 on the given calendar.
    static func walk(_ store: HKHealthStore, from start: Date, days: Int, calendar: Calendar) -> (end: Date, steps: [String: Double]) {
        var steps: [String: Double] = [:]
        var day = start
        for number in 1...days {
            for hour in [8, 12, 20] {
                store.samples.append((calendar.date(byAdding: .hour, value: hour, to: day)!, Double(number * 1000) / 3))
            }
            steps[HealthKitStepAggregates.dayStamp(day, calendar: calendar)] = Double(number * 1000)
            day = calendar.date(byAdding: .day, value: 1, to: day)!
        }
        return (day, steps)
    }

    static func main() async throws {
        // Sam's fight runs on Paris days and Alex's phone is on New York time. Europe turns its clocks
        // back on 25 Oct 2026 and the US on 1 Nov, so the phone's day slices drift off Paris midnight.
        NSTimeZone.default = TimeZone(identifier: "America/New_York")!
        var paris = Calendar(identifier: .gregorian)
        paris.timeZone = TimeZone(identifier: "Europe/Paris")!
        let fight = HKHealthStore()
        let fightStart = paris.date(from: DateComponents(year: 2026, month: 10, day: 20))!
        let fightWalk = walk(fight, from: fightStart, days: 14, calendar: paris)
        let chart = try await HealthKitActivityAggregates.dailyTotals(
            store: fight, type: HKQuantityType(), unit: .count(), start: fightStart, end: fightWalk.end, calendar: paris
        )
        precondition(chart.mapValues { $0.rounded() } == fightWalk.steps, "Each Paris fight day keeps its own Steps on a New York phone: \(chart.sorted { $0.key < $1.key })")

        // A phone on the fight's own clock reads the same days.
        NSTimeZone.default = paris.timeZone
        let home = try await HealthKitActivityAggregates.dailyTotals(
            store: fight, type: HKQuantityType(), unit: .count(), start: fightStart, end: fightWalk.end, calendar: paris
        )
        precondition(home.mapValues { $0.rounded() } == fightWalk.steps, "A phone in the fight's zone reads every day")
        precondition(fight.intervals.allSatisfy { $0 == DateComponents(day: 1) }, "Each read stays one query of day slices")

        // Daily Steps upload: the profile says GMT and the phone is on Paris time. Europe turns its clocks
        // forward on 28 Mar 2027, so before the fix 28 Mar stored 29 Mar's Steps.
        var gmt = Calendar(identifier: .gregorian)
        gmt.timeZone = TimeZone(identifier: "GMT")!
        let profile = HKHealthStore()
        let profileStart = gmt.date(from: DateComponents(year: 2027, month: 3, day: 25))!
        let profileWalk = walk(profile, from: profileStart, days: 7, calendar: gmt)
        let kind = HealthKitActivityAggregates.TotalKind(metric: "steps", unitName: "steps", type: HKQuantityType(), unit: .count())
        let days = try await HealthKitActivityAggregates.mergedDays(
            store: profile, kind: kind, start: profileStart, end: profileWalk.end, calendar: gmt, zeroDays: []
        )
        precondition(days.map(\.day) == profileWalk.steps.keys.sorted(), "Every GMT day is uploaded once: \(days.map(\.day))")
        precondition(
            days.allSatisfy { $0.value == profileWalk.steps[$0.day] },
            "Each GMT day keeps its own Steps on a Paris phone: \(days.map { "\($0.day)=\($0.value)" })"
        )
        precondition(days.first { $0.day == "2027-03-28" }?.endsAt == "2027-03-29T00:00:00.000Z")
        print("HealthKit day slices: fight and profile days on a phone in another zone across clock changes passed")
    }
}
