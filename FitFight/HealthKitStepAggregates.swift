import Foundation
import HealthKit

enum HealthKitStepAggregates {
    enum ReadError: Error {
        case noAccessibleSteps
        case invalidStepCount
    }

    /// Same cap as `healthKitAggregateSyncSchema`. `Int(Double)` can wrap out-of-range values.
    static let maxCount = 2_147_483_647

    static func integerCount(from quantity: HKQuantity?) -> Int? {
        guard let quantity else { return nil }
        let steps = quantity.doubleValue(for: .count())
        guard steps.isFinite, steps >= 0, steps <= Double(maxCount) else { return nil }
        return Int(exactly: steps.rounded())
    }

    static func deviceSource(_ bundle: String) -> Bool {
        let prefix = "com.apple.health."
        return bundle.lowercased().hasPrefix(prefix) && UUID(uuidString: String(bundle.dropFirst(prefix.count))) != nil
    }

    static func appleSources(store: HKHealthStore, type: HKQuantityType) async throws -> Set<HKSource> {
        let query = HKSourceQueryDescriptor(predicate: .quantitySample(type: type))
        return Set(try await query.result(for: store).filter { deviceSource($0.bundleIdentifier) })
    }

    // Only the system writer can qualify. An app running on an iPhone can also
    // attach an Apple device, so the model alone cannot identify recorded steps.
    static func recordedSteps(_ sources: Set<HKSource>) -> NSPredicate {
        NSCompoundPredicate(andPredicateWithSubpredicates: [
            HKQuery.predicateForObjects(from: sources),
            HKQuery.predicateForObjects(withDeviceProperty: HKDevicePropertyKeyModel, allowedValues: ["iPhone", "Watch", "Apple Watch"]),
            NSCompoundPredicate(notPredicateWithSubpredicate:
                HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeyWasUserEntered, allowedValues: [true]))
        ])
    }

    static func predicate(start: Date, end: Date, sources: Set<HKSource>?) -> NSPredicate {
        let interval = HKQuery.predicateForSamples(withStart: start, end: end)
        guard let sources else { return interval }
        return NSCompoundPredicate(andPredicateWithSubpredicates: [interval, recordedSteps(sources)])
    }

    static func read(
        store: HKHealthStore,
        type: HKQuantityType,
        context: FitFightHealthKitContext,
        trace: HealthKitSyncTrace,
        timeZone: TimeZone = .current
    ) async throws -> FitFightHealthKitStepSync {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let mergedDays: [FitFightHealthKitStepSync.MergedDay] = []

        let groups = Dictionary(grouping: context.fightWindows) { window in
            context.sourceStepsFrom.map { window.startsAt >= $0 } == true
        }
        let apple = groups[true] == nil ? nil : try await appleSources(store: store, type: type)

        // Share whole-day reads only between rounds with the same rule and time zone.
        var dailySteps: [Bool: [String: [String: Double]]] = [:]
        for (filtered, group) in groups {
            for timeZone in Set(group.compactMap(\.timeZone)) {
                guard let zone = TimeZone(identifier: timeZone) else { continue }
                var calendar = Calendar(identifier: .gregorian)
                calendar.timeZone = zone
                let windows = group.filter { $0.timeZone == timeZone }
                guard let start = windows.compactMap({
                          calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: $0.startsAt))
                      }).min(),
                      let end = windows.map(\.cutoffAt).max(),
                      start < end else { continue }
                try Task.checkCancellation()
                dailySteps[filtered, default: [:]][timeZone] = try await trace.measure(.healthKitDaily) {
                    try await HealthKitActivityAggregates.dailyTotals(
                        store: store, type: type, unit: .count(), start: start, end: end, calendar: calendar,
                        sources: filtered ? apple : nil
                    )
                }
            }
        }

        var fightAggregates: [FitFightHealthKitStepSync.FightAggregate] = []
        fightAggregates.reserveCapacity(context.fightWindows.count)
        var sawAccessibleSteps = false
        for window in context.fightWindows {
            try Task.checkCancellation()
            let sources = context.sourceStepsFrom.map { window.startsAt >= $0 } == true ? apple : nil
            let reading = try await trace.measure(.healthKitFight) {
                try await total(
                    store: store,
                    type: type,
                    start: window.startsAt,
                    end: window.cutoffAt, sources: sources
                )
            }
            let counted = reading ?? 0
            if reading != nil { sawAccessibleSteps = true }
            var checkpoints: [FightStepCheckpoint]? = nil
            if let timeZone = window.timeZone, let zone = TimeZone(identifier: timeZone) {
                var calendar = Calendar(identifier: .gregorian)
                calendar.timeZone = zone
                checkpoints = []
                var day = calendar.startOfDay(for: window.startsAt)
                var steps = 0.0
                while let nextDay = calendar.date(byAdding: .day, value: 1, to: day),
                      nextDay < window.cutoffAt {
                    try Task.checkCancellation()
                    if checkpoints?.isEmpty == true {
                        // The first day starts at the Fight's start time, so it gets its own read.
                        steps = Double(try await trace.measure(.healthKitFight) {
                            try await total(store: store, type: type, start: window.startsAt, end: nextDay, sources: sources)
                        } ?? 0)
                    } else {
                        steps += dailySteps[sources != nil]?[timeZone]?[dayStamp(day, calendar: calendar)] ?? 0
                    }
                    // Summed days can drift a few steps from Apple's window total; the server rejects a
                    // checkpoint above a later one, so none may pass the score.
                    checkpoints?.append(FightStepCheckpoint(
                        day: dayStamp(day, calendar: calendar), cutoffAt: iso8601(nextDay),
                        steps: min(Int(steps.rounded()), counted)
                    ))
                    day = nextDay
                }
                // The score reuses the window query; separately rounded daily totals cannot define it.
                checkpoints?.append(FightStepCheckpoint(
                    day: dayStamp(day, calendar: calendar),
                    cutoffAt: iso8601(window.cutoffAt), steps: counted
                ))
            }
            fightAggregates.append(FitFightHealthKitStepSync.FightAggregate(
                fightId: window.fightId.uuidString.lowercased(),
                startsAt: iso8601(window.startsAt),
                endsAt: iso8601(window.endsAt),
                cutoffAt: iso8601(window.cutoffAt),
                steps: counted,
                stepCheckpoints: checkpoints,
                stepRule: sources == nil ? nil : "apple_device_v1"
            ))
        }
        if !context.fightWindows.isEmpty && !sawAccessibleSteps {
            // An external-only window earns zero. An unreadable store must not erase a score.
            for window in groups[true] ?? [] {
                if try await total(store: store, type: type, start: window.startsAt, end: window.cutoffAt, sources: nil) != nil {
                    sawAccessibleSteps = true
                    break
                }
            }
            guard sawAccessibleSteps else { throw ReadError.noAccessibleSteps }
        }

        return FitFightHealthKitStepSync(
            completeThrough: iso8601(context.serverNow),
            timeZone: calendar.timeZone.identifier,
            mergedDays: mergedDays,
            fightAggregates: fightAggregates,
            stepRule: context.sourceStepsFrom == nil ? nil : "apple_device_v1"
        )
    }

    private static func total(
        store: HKHealthStore,
        type: HKQuantityType,
        start: Date,
        end: Date,
        sources: Set<HKSource>?
    ) async throws -> Int? {
        if sources?.isEmpty == true { return nil }
        // NOTE: Do not use strictStartDate/strictEndDate. Apple stores Steps in samples
        // that often begin before the fight or are still open past "now". Strict options
        // drop those samples, a brand-new or late-join window can look empty, and that
        // used to abort every fight in the same upload. Overlapping samples let HealthKit
        // count the portion inside starts_at...cutoff_at.
        let predicate = Self.predicate(start: start, end: end, sources: sources)
        let descriptor = HKStatisticsQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: predicate),
            options: [.cumulativeSum]
        )
        guard let quantity = try await descriptor.result(for: store)?.sumQuantity() else {
            return nil
        }
        guard let count = integerCount(from: quantity) else {
            throw ReadError.invalidStepCount
        }
        return count
    }

    /// Gregorian day key in the calendar's zone. A sync stamps hundreds of days and
    /// samples, so no formatter is built per call.
    static func dayStamp(_ date: Date, calendar: Calendar) -> String {
        let day = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
    }

    private static let isoFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    static func iso8601(_ date: Date) -> String {
        isoFormatter.string(from: date)
    }
}
