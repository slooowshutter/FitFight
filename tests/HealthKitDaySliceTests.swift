import Foundation

// Stand-ins for the HealthKit types the daily reads use. Like Apple's HKStatisticsCollection, the store
// cuts each day slice from the anchor on the phone's clock (Calendar.current), not the calendar the app
// passes in. Each statistic keeps its whole slice as startDate...endDate, as Apple's does.
typealias HKSource = String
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
struct SamplePredicate { let start: Date; let end: Date; var filtered = false }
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
    var whoop: [HealthKitStepAggregates.Span] = []
    var intervals: [DateComponents] = []
    var arriving: [(Date, Double)] = []
    func execute(_ query: HKStatisticsCollectionQuery) {
        intervals.append(query.interval)
        if query.predicate.filtered && !arriving.isEmpty { samples.append(arriving.removeFirst()) }
        let phone = Calendar.current
        var slices: [HKStatistics] = []
        var index = 0
        while let start = phone.date(byAdding: .day, value: index * query.interval.day!, to: query.anchor),
              let end = phone.date(byAdding: .day, value: (index + 1) * query.interval.day!, to: query.anchor),
              start < query.predicate.end {
            let inside = samples.filter { $0.0 >= max(start, query.predicate.start) && $0.0 < min(end, query.predicate.end) }
            let imports = query.predicate.filtered ? [] : whoop.filter { $0.start < end && $0.end > start }
            let sum = inside.reduce(0) { $0 + $1.1 } + imports.reduce(0) { $0 + Double($1.steps) }
            slices.append(HKStatistics(startDate: start, endDate: end, sum: inside.isEmpty && imports.isEmpty ? nil : sum))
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
    enum ReadError: Error { case changedDuringRead }
    static func predicate(start: Date, end: Date, sources: Set<HKSource>?) -> SamplePredicate {
        SamplePredicate(start: start, end: end, filtered: sources != nil)
    }
    static func sourcePlan(store: HKHealthStore, type: HKQuantityType, start: Date, end: Date) async throws -> SourcePlan {
        await SourcePlan(other: store.whoop.isEmpty ? nil : ["phone"], entries: store.whoop) { from, to in
            Int(store.samples.filter { $0.0 >= from && $0.0 < to }.reduce(0.0) { $0 + $1.1 }.rounded())
        }
    }
    // DATE_HELPERS
}
enum HealthKitActivityAggregates {
    // PRODUCTION_METHODS

    private static func standHours(store: HKHealthStore, start: Date, end: Date, calendar: Calendar) async throws -> [String: Double] {
        [:]
    }
}

@main struct HealthKitDaySliceTests {
    // METRIC_PROGRESS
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
        let protectedDays = try await HealthKitActivityAggregates.mergedDays(
            store: profile, kind: kind, start: profileStart, end: profileWalk.end, calendar: gmt, zeroDays: [],
            sourceStepsFrom: profileStart.addingTimeInterval(4 * 86400)
        )
        precondition(days.allSatisfy { $0.fightSteps == nil })
        precondition(protectedDays.map(\.value) == days.map(\.value))
        precondition(protectedDays[0].fightSteps == nil && protectedDays[6].fightSteps == 7000)
        let now = profileStart.addingTimeInterval(30 * 86_400)
        var progress = MetricProgress(historyComplete: true, acknowledgedThrough: now)
        progress.acknowledge([], through: now, scoringFrom: profileStart)
        progress.acknowledge(days, through: now, scoringFrom: profileStart)
        precondition(progress.recentStart(cutoff: now, calendar: gmt, scoringFrom: profileStart)
            == profileStart.addingTimeInterval(-86_400), "An empty or old-format read keeps the first import pending")
        progress.acknowledge(protectedDays, through: now, scoringFrom: profileStart)
        precondition(progress.recentStart(cutoff: now, calendar: gmt, scoringFrom: profileStart)
            == now.addingTimeInterval(-7 * 86_400), "An accepted scoring day restores the recent window")
        NSTimeZone.default = gmt.timeZone
        let cycles = HKHealthStore()
        cycles.whoop = [.init(start: profileStart.addingTimeInterval(12 * 3600),
                              end: profileStart.addingTimeInterval(36 * 3600), steps: 10001)]
        for overlap in [false, true] {
            if overlap { cycles.arriving = [(profileStart.addingTimeInterval(13 * 3600), 300)] }
            let split = try await HealthKitActivityAggregates.mergedDays(
                store: cycles, kind: kind, start: profileStart, end: profileStart.addingTimeInterval(48 * 3600),
                calendar: gmt, zeroDays: [], sourceStepsFrom: profileStart
            )
            precondition(split.map(\.value) == (overlap ? [10301, 10001] : [10001, 10001]))
            precondition(split.compactMap(\.fightSteps) == (overlap ? [5151, 4850] : [5001, 5000]))
        }
        cycles.arriving = [(profileStart.addingTimeInterval(14 * 3600), 200), (profileStart.addingTimeInterval(15 * 3600), 400)]
        do {
            _ = try await HealthKitActivityAggregates.mergedDays(
                store: cycles, kind: kind, start: profileStart, end: profileStart.addingTimeInterval(48 * 3600),
                calendar: gmt, zeroDays: [], sourceStepsFrom: profileStart
            )
            preconditionFailure("An unstable second read must not publish")
        } catch HealthKitStepAggregates.ReadError.changedDuringRead {}
        print("HealthKit day slices: fight and profile days on a phone in another zone across clock changes passed")
    }
}
