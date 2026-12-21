import Foundation

// API_MODELS
typealias HKSource = String
struct HKQuantityType {}
struct HKUnit { static func count() -> HKUnit { HKUnit() } }
final class HKHealthStore {
    var samples: [(Date, Int)] = []
    struct Span { let start: Date; let end: Date; let steps: Int }
    var whoop: [Span] = []
    var reads: [(Date, Date)] = []
    var dailyReads: [(Date, Date)] = []
}
enum HealthKitActivityAggregates {
    static func dailyTotals(
        store: HKHealthStore, type: HKQuantityType, unit: HKUnit, start: Date, end: Date, calendar: Calendar,
        sources: Set<HKSource>? = nil
    ) async throws -> [String: Double] {
        store.dailyReads.append((start, end))
        var totals: [String: Double] = [:]
        for (date, steps) in store.samples where date >= start && date < end {
            totals[HealthKitStepAggregates.dayStamp(date, calendar: calendar), default: 0] += Double(steps)
        }
        if sources == nil {
            for span in store.whoop where span.start >= start && span.start < end {
                totals[HealthKitStepAggregates.dayStamp(span.start, calendar: calendar), default: 0] += Double(span.steps)
            }
        }
        return totals
    }
}
struct HealthKitSyncTrace {
    enum Stage { case healthKitDaily, healthKitFight }
    func measure<T>(_ stage: Stage, work: () async throws -> T) async rethrows -> T { try await work() }
}

enum HealthKitStepAggregates {
    static let maxCount = 2_147_483_647
    enum ReadError: Error { case noAccessibleSteps, invalidStepCount, changedDuringRead }
    static func appleSources(store: HKHealthStore, type: HKQuantityType) async throws -> Set<HKSource> {
        store.samples.isEmpty ? [] : ["phone", "watch"]
    }
    // PRODUCTION_METHODS

    private static func total(store: HKHealthStore, type: HKQuantityType, start: Date, end: Date, sources: Set<HKSource>?) async throws -> Int? {
        store.reads.append((start, end))
        let imported = sources == nil ? store.whoop.filter { $0.start < end && $0.end > start }.reduce(0) { $0 + $1.steps } : 0
        let visible = store.samples.filter { $0.0 >= start && $0.0 < end }
        if visible.isEmpty && imported == 0 { return nil }
        return imported + visible.reduce(0) { $0 + $1.1 }
    }

}

@main struct HealthKitStepCheckpointTests {
    static func main() async throws {
        let parser = ISO8601DateFormatter()
        let store = HKHealthStore()
        store.samples = [
            (parser.date(from: "2026-03-28T08:00:00Z")!, 8000),
            (parser.date(from: "2026-03-28T15:00:00Z")!, 4000),
            (parser.date(from: "2026-03-29T09:00:00Z")!, 3000),
            (parser.date(from: "2026-03-30T09:00:00Z")!, 2000),
            (parser.date(from: "2026-03-30T13:00:00Z")!, 9000)
        ]
        let start = parser.date(from: "2026-03-28T12:00:00Z")!
        let cutoff = parser.date(from: "2026-03-30T12:00:00Z")!
        var context = FitFightHealthKitContext(serverNow: cutoff, fightWindows: [
            .init(fightId: UUID(), state: "live", startsAt: start, endsAt: cutoff, cutoffAt: cutoff, timeZone: "Europe/Paris")
        ])
        let result = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: context, trace: HealthKitSyncTrace())
        let fight = result.fightAggregates[0]
        precondition(fight.steps == 9000, "Only the Fight-window query determines the score")
        precondition(fight.stepCheckpoints?.map(\.steps) == [4000, 7000, 9000])
        precondition(fight.stepCheckpoints?.map(\.day) == ["2026-03-28", "2026-03-29", "2026-03-30"])
        precondition(fight.stepCheckpoints?.map(\.cutoffAt) == ["2026-03-28T23:00:00.000Z", "2026-03-29T22:00:00.000Z", "2026-03-30T12:00:00.000Z"])
        precondition(store.reads.allSatisfy { $0.0 == start && $0.1 <= cutoff }, "All cumulative points use the identical Fight start")
        precondition(store.reads.filter { $0.1 == cutoff }.count == 1, "The total must reuse the final checkpoint query")
        precondition(store.reads.count == 2 && store.dailyReads.count == 1, "One window read, one first-day read, one daily read")
        store.reads = []
        store.dailyReads = []
        let overlapping = FitFightHealthKitContext(serverNow: cutoff, fightWindows: context.fightWindows + [
            .init(fightId: UUID(), state: "live", startsAt: start.addingTimeInterval(3600), endsAt: cutoff, cutoffAt: cutoff, timeZone: "Europe/Paris")
        ])
        let both = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: overlapping, trace: HealthKitSyncTrace())
        precondition(store.dailyReads.count == 1, "Overlapping Fights share one daily read")
        precondition(store.reads.count == 4, "Each Fight reads only its window and its first day")
        precondition(both.fightAggregates.map { $0.stepCheckpoints?.map(\.steps) } == [[4000, 7000, 9000], [4000, 7000, 9000]])
        let encoded = try JSONSerialization.jsonObject(with: JSONEncoder().encode(result)) as! [String: Any]
        let aggregates = encoded["fight_aggregates"] as! [[String: Any]]
        precondition((aggregates[0]["step_checkpoints"] as? [[String: Any]])?.count == 3)

        let savedZone = TimeZone(identifier: "America/New_York")!
        NSTimeZone.default = TimeZone(identifier: "Asia/Tokyo")!
        let atHome = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: context, trace: HealthKitSyncTrace(), timeZone: savedZone)
        precondition(atHome.timeZone == "America/New_York")
        precondition(atHome.mergedDays.isEmpty, "Daily Steps use the separate activity batch")
        NSTimeZone.default = TimeZone(identifier: "Pacific/Kiritimati")!
        let traveling = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: context, trace: HealthKitSyncTrace(), timeZone: savedZone)
        precondition(traveling.fightAggregates[0].steps == fight.steps)
        precondition(traveling.fightAggregates[0].stepCheckpoints == fight.stepCheckpoints, "Fight days keep their separate time zone")

        context.fightWindows[0].cutoffAt = parser.date(from: "2026-03-29T22:00:00Z")!
        context.serverNow = context.fightWindows[0].cutoffAt
        let midnight = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: context, trace: HealthKitSyncTrace())
        precondition(midnight.fightAggregates[0].stepCheckpoints?.map(\.day) == ["2026-03-28", "2026-03-29"], "Midnight has no extra zero day")
        context.fightWindows[0].cutoffAt = parser.date(from: "2026-03-29T22:00:00Z")!.addingTimeInterval(0.001)
        context.serverNow = context.fightWindows[0].cutoffAt
        let afterMidnight = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: context, trace: HealthKitSyncTrace())
        precondition(afterMidnight.fightAggregates[0].stepCheckpoints?.map(\.day) == ["2026-03-28", "2026-03-29", "2026-03-30"], "A cutoff just after midnight keeps increasing Fight days")
        context.fightWindows[0].timeZone = nil
        let legacy = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: context, trace: HealthKitSyncTrace())
        precondition(legacy.fightAggregates[0].stepCheckpoints == nil, "An older backend receives its original upload contract")
        precondition(aggregates[0]["step_rule"] == nil)
        var mixed = overlapping
        let activation = mixed.fightWindows[1].startsAt
        mixed.sourceStepsFrom = activation
        store.whoop = [.init(start: start, end: cutoff, steps: 12000)]
        let scores = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: mixed, trace: HealthKitSyncTrace())
        precondition(scores.fightAggregates.map(\.steps) == [21000, 9000])
        precondition(scores.fightAggregates[0].stepRule == nil)
        precondition(scores.fightAggregates[1].stepRule == "apple_device_v1")
        precondition(scores.fightAggregates[1].stepCheckpoints?.map(\.steps) == [4000, 7000, 9000])
        let payload = try JSONSerialization.jsonObject(with: JSONEncoder().encode(scores)) as! [String: Any]
        let windows = payload["fight_aggregates"] as! [[String: Any]]
        precondition(payload["step_rule"] as? String == "apple_device_v1")
        precondition(windows[0]["step_rule"] == nil)
        precondition(windows[1]["step_rule"] as? String == "apple_device_v1")

        let id = "96cf2d53-466a-494a-98f9-f871ccf5094c"
        precondition(HealthKitStepAggregates.deviceSource("com.apple.health." + id))
        for bundle in ["com.apple.Health", "com.apple.health", "com.apple.health.fake", "com.whoop.iphone",
                       "com.garmin.connect", "net.other.com.apple.health." + id] {
            precondition(!HealthKitStepAggregates.deviceSource(bundle))
        }
        mixed.fightWindows.removeFirst()
        store.whoop = [.init(start: activation, end: cutoff, steps: 15000)]
        store.samples = [(activation, 500)]
        let filtered = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: mixed, trace: HealthKitSyncTrace())
        precondition(filtered.fightAggregates[0].steps == 500, "Only the Apple device steps count")
        precondition(filtered.fightAggregates[0].stepCheckpoints?.last?.steps == 500)
        store.samples = []
        let imported = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: mixed, trace: HealthKitSyncTrace())
        precondition(imported.fightAggregates[0].steps == 0, "A readable store with only imported steps earns zero")
        store.whoop = []
        let friends = FitFightHealthKitContext(serverNow: cutoff, fightWindows: [], sourceStepsFrom: activation)
        let empty = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: friends, trace: HealthKitSyncTrace())
        precondition(empty.stepRule == "apple_device_v1" && empty.fightAggregates.isEmpty)
        do {
            _ = try await HealthKitStepAggregates.read(store: store, type: HKQuantityType(), context: mixed, trace: HealthKitSyncTrace())
            preconditionFailure("An unreadable store must not overwrite a score with zero")
        } catch HealthKitStepAggregates.ReadError.noAccessibleSteps {}
        print("HealthKit checkpoints: noon start, cutoff, DST, midnight, encoding, and older backend passed")
    }
}
