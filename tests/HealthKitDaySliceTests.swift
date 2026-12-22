import Foundation
import CryptoKit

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
    struct Span { let start: Date; let end: Date; let steps: Int }
    var whoop: [Span] = []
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
    static func predicate(start: Date, end: Date, sources: Set<HKSource>?) -> SamplePredicate {
        SamplePredicate(start: start, end: end, filtered: sources != nil)
    }
    static func appleSources(store: HKHealthStore, type: HKQuantityType) async throws -> Set<HKSource> { ["phone"] }
    // DATE_HELPERS
}
enum HealthKitActivityAggregates {
    static let totalKinds = [TotalKind(metric: "steps", unitName: "steps", type: HKQuantityType(), unit: .count())]
    static func stepHistory(
        store: HKHealthStore, type: HKQuantityType, sources: Set<HKSource>, start: Date, end: Date, calendar: Calendar
    ) async throws -> [FitFightHealthKitStepSync.StepHistoryDay] {
        let quarters = Dictionary(uniqueKeysWithValues: store.samples.filter { $0.0 >= start && $0.0 < end })
        return historyPages(start: start, end: end, calendar: calendar, quarters: quarters, imports: [:])
    }

    // PRODUCTION_METHODS

    private static func standHours(store: HKHealthStore, start: Date, end: Date, calendar: Calendar) async throws -> [String: Double] {
        [:]
    }
}

struct FitFightHealthKitContext {
    let serverNow: Date
    var appleStepHistory: Bool? = true
    var dailyStepsFrom: Date?
}
struct HealthKitSyncTrace {}
struct SessionStore {
    struct Member { let id: UUID }
    struct Session { let user: Member }
    let authSession: Session?
    func freshAccessToken() async throws -> String { "test" }
}
struct FitFightHealthKitActivityBatch {
    let collectedAt: String
    let timeZone: String
    let totals: [FitFightHealthKitStepSync.ActivityDay]
    let workouts: [String]
    let deletedWorkouts: [String]
    let stepHistory: [FitFightHealthKitStepSync.StepHistoryDay]?
}
final class FitFightAPI {
    let baseURL = URL(string: "https://example.test")
    var batches: [FitFightHealthKitActivityBatch] = []
    var shortReceipt = false
    func syncHealthKitActivity(_ batch: FitFightHealthKitActivityBatch, accessToken: String, trace: HealthKitSyncTrace)
        async throws -> (received: Int, processing: String) {
        batches.append(batch)
        return (shortReceipt ? 0 : batch.totals.count + (batch.stepHistory?.count ?? 0), "processed")
    }
}

@main struct HealthKitDaySliceTests {
    static var canImportHistory = false
    static let network = true
    private static func earliestSample(store: HKHealthStore, type: HKSampleType) async throws -> Date? {
        store.samples.first?.0
    }
    // HISTORY_SYNC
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
            appleSources: ["phone", "watch"]
        )
        precondition(days.allSatisfy { $0.appleSteps == nil })
        precondition(protectedDays.map(\.value) == days.map(\.value))
        precondition(protectedDays[0].appleSteps == 1000 && protectedDays[6].appleSteps == 7000)
        NSTimeZone.default = gmt.timeZone
        let external = HKHealthStore()
        external.samples = [(profileStart, 500)]
        external.whoop = [.init(start: profileStart, end: profileStart.addingTimeInterval(48 * 3600), steps: 15000)]
        let split = try await HealthKitActivityAggregates.mergedDays(
            store: external, kind: kind, start: profileStart, end: profileStart.addingTimeInterval(48 * 3600),
            calendar: gmt, zeroDays: [], appleSources: ["phone"]
        )
        precondition(split.map(\.value) == [15500, 15000])
        precondition(split.compactMap(\.appleSteps) == [500, 0])

        let fall = paris.date(from: DateComponents(year: 2026, month: 10, day: 25))!
        let spring = paris.date(from: DateComponents(year: 2027, month: 3, day: 28))!
        let entry = FitFightHealthKitStepSync.StepHistoryDay.Entry(
            source: "whoop", start: Int64(fall.timeIntervalSince1970) * 1000,
            end: Int64(fall.timeIntervalSince1970 + 26 * 3600) * 1000, steps: 15000
        )
        let pages = HealthKitActivityAggregates.historyPages(
            start: fall, end: fall.addingTimeInterval(25 * 3600 + 901), calendar: paris,
            quarters: [fall: 500, fall.addingTimeInterval(25 * 3600 + 900): 2],
            imports: [fall: [entry]]
        )
        precondition(pages.count == 2 && pages[0].apple.count == 100 && pages[1].apple.count == 2)
        precondition(pages[0].apple[0] == 500 && pages[0].apple[1] == nil && pages[1].apple[1] == 2)
        precondition(pages.flatMap(\.entries) == [entry], "Keep the original span once across midnight")
        let short = HealthKitActivityAggregates.historyPages(
            start: spring, end: spring.addingTimeInterval(23 * 3600), calendar: paris,
            quarters: [spring: 1], imports: [:]
        )
        precondition(short.count == 1 && short[0].apple.count == 92)
        let dense = HealthKitActivityAggregates.historyPages(
            start: fall, end: fall.addingTimeInterval(25 * 3600), calendar: paris, quarters: [:],
            imports: [fall: Array(repeating: entry, count: 4097)]
        )
        precondition(dense.map(\.part) == [0, 1] && dense.map { $0.entries.count } == [4096, 1])
        let seconds = 86_400.0
        let now = profileStart.addingTimeInterval(100 * seconds)
        let weekStart = now.addingTimeInterval(-6 * seconds)
        var progress = MetricProgress(timeZoneIdentifier: "GMT")
        progress.recordRecent(from: weekStart, through: now, earliest: profileStart)
        let initial = progress.nextWeek(calendar: gmt, earliest: profileStart, recent: weekStart)!
        precondition(initial.end == weekStart && initial.duration == 7 * seconds)
        let saved = try JSONEncoder().encode(progress)
        progress = try JSONDecoder().decode(MetricProgress.self, from: saved)
        precondition(progress.nextWeek(calendar: gmt, earliest: profileStart, recent: weekStart) == initial)
        progress.acknowledge(initial, earliest: profileStart)
        let next = progress.nextWeek(calendar: gmt, earliest: profileStart, recent: weekStart)!
        precondition(next.end == initial.start)
        progress.recordRecent(from: now.addingTimeInterval(5 * seconds), through: now.addingTimeInterval(11 * seconds), earliest: profileStart)
        let gap = progress.nextWeek(calendar: gmt, earliest: profileStart, recent: weekStart)!
        precondition(gap.start == now && gap.duration == 5 * seconds)
        progress.acknowledge(gap, earliest: profileStart)
        precondition(progress.nextWeek(calendar: gmt, earliest: profileStart, recent: weekStart) == next)
        let (firstUpload, fingerprints) = try progress.changes(pages) { $0.day }
        precondition(firstUpload == pages && progress.fingerprints.isEmpty)
        progress.fingerprints = fingerprints
        var correction = pages
        correction[0].apple[0] = 499
        let (changed, _) = try progress.changes(correction) { $0.day }
        precondition(changed == [correction[0]])
        // Run the production upload loop with 70 days of readings and an interrupted first archive.
        let archive = HKHealthStore()
        archive.samples = (0..<70).map { (profileStart.addingTimeInterval(Double($0) * seconds), 500.0) }
        let api = FitFightAPI()
        let id = UUID()
        defer { clear(userId: id) }
        let session = SessionStore(authSession: .init(user: .init(id: id)))
        let context = FitFightHealthKitContext(serverNow: archive.samples.last!.0.addingTimeInterval(1000))
        func run() async throws {
            _ = try await synchronize(store: archive, api: api, session: session, userId: id, context: context,
                timeZone: gmt.timeZone, trace: HealthKitSyncTrace(), hasNewerSync: { false })
        }
        try await run()
        precondition(api.batches.count == 1 && api.batches[0].totals.count == 7 && api.batches[0].stepHistory == nil)
        canImportHistory = true
        api.shortReceipt = true
        do {
            try await run()
            preconditionFailure("An incomplete receipt must not advance the archive")
        } catch let error as URLError { precondition(error.code == .badServerResponse) }
        let interrupted = api.batches.last!.stepHistory!
        api.shortReceipt = false
        api.batches = []
        try await run()
        precondition(api.batches.count == 5 && api.batches[0].stepHistory == interrupted)
        precondition(interrupted.count == 7 && interrupted.last!.apple.count == 1, "Only closed quarters enter history")
        precondition(api.batches[0].totals.isEmpty && api.batches[1].totals.count == 7)
        try await run()
        precondition(api.batches.count == 9, "Resume four earlier weeks without repeating the current week")
        try await run()
        let allDays = api.batches.flatMap { $0.stepHistory ?? [] }.map(\.day)
        precondition(allDays.count == 70 && Set(allDays).count == 70)
        api.batches = []
        try await run()
        precondition(api.batches.isEmpty, "A complete, unchanged history sends nothing")
        archive.samples[68].1 = 600
        try await run()
        precondition(api.batches.count == 2 && api.batches[0].totals.map(\.appleSteps) == [600])
        precondition(api.batches[1].stepHistory?.count == 1, "Only one corrected day is resent")
        print("Step sync: 70 days, constrained network, incomplete receipt, resume, deduplication and correction passed")
        print("HealthKit day slices: fight and profile days on a phone in another zone across clock changes passed")
    }
}
