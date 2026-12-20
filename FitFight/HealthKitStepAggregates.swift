import Foundation
import HealthKit

enum HealthKitStepAggregates {
    enum ReadError: Error {
        case noAccessibleSteps
        case invalidStepCount
        case changedDuringRead
    }

    /// Same cap as `healthKitAggregateSyncSchema`. `Int(Double)` can wrap out-of-range values.
    static let maxCount = 2_147_483_647

    static func integerCount(from quantity: HKQuantity?) -> Int? {
        guard let quantity else { return nil }
        let steps = quantity.doubleValue(for: .count())
        guard steps.isFinite, steps >= 0, steps <= Double(maxCount) else { return nil }
        return Int(exactly: steps.rounded())
    }

    struct Span: Equatable {
        let start: Date
        let end: Date
        let steps: Int

        // Differences of the same cumulative count conserve every whole step at adjacent cutoffs.
        func through(_ date: Date) -> Int {
            if date <= start { return 0 }
            if date >= end { return steps }
            return Int((Double(steps) * date.timeIntervalSince(start) / end.timeIntervalSince(start)).rounded())
        }
    }

    struct SourcePlan: Equatable {
        let other: Set<HKSource>?
        let excess: [Span]
        let sawWhoopSteps: Bool

        init(
            other: Set<HKSource>?, entries: [Span],
            otherSteps: (Date, Date) async throws -> Int
        ) async rethrows {
            self.other = other
            sawWhoopSteps = !entries.isEmpty
            // Compare whole cycles, even across a round boundary. Keep the timing of
            // Apple's other steps and spread only the difference over the cycle.
            var extra: [Span] = []
            var coveredUntil = Date.distantPast
            for entry in entries.sorted(by: {
                if $0.start != $1.start { return $0.start < $1.start }
                if $0.steps != $1.steps { return $0.steps > $1.steps }
                return $0.end > $1.end
            }) {
                guard entry.start >= coveredUntil else { continue }
                let end = max(entry.end, entry.start.addingTimeInterval(0.001))
                coveredUntil = end
                let counted = try await otherSteps(entry.start, end)
                if entry.steps > counted {
                    extra.append(Span(start: entry.start, end: end, steps: entry.steps - counted))
                }
            }
            excess = extra
        }

        func whoopSteps(from start: Date, to end: Date) -> Int {
            excess.reduce(0) { $0 + $1.through(end) - $1.through(start) }
        }
    }

    static func predicate(start: Date, end: Date, sources: Set<HKSource>?) -> NSPredicate {
        let interval = HKQuery.predicateForSamples(withStart: start, end: end)
        guard let sources else { return interval }
        return NSCompoundPredicate(andPredicateWithSubpredicates: [
            interval, HKQuery.predicateForObjects(from: sources)
        ])
    }

    static func sourcePlan(
        store: HKHealthStore, type: HKQuantityType, start: Date, end: Date
    ) async throws -> SourcePlan {
        let query = HKSourceQueryDescriptor(predicate: .quantitySample(type: type))
        let all = Set(try await query.result(for: store))
        let whoop = all.filter { $0.bundleIdentifier.lowercased() == "com.whoop.iphone" }
        // Keep Apple's original cumulative query when WHOOP has never supplied Steps.
        if whoop.isEmpty { return await SourcePlan(other: nil, entries: []) { _, _ in 0 } }
        let other = all.subtracting(whoop)

        let filter = predicate(start: start, end: end, sources: whoop)
        let descriptor = HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: type, predicate: filter)],
            sortDescriptors: [SortDescriptor(\.startDate)]
        )
        let samples = try await descriptor.result(for: store)
        let entries: [Span] = try samples.compactMap { sample in
            guard let steps = integerCount(from: sample.quantity) else { throw ReadError.invalidStepCount }
            return steps > 0 ? Span(start: sample.startDate, end: sample.endDate, steps: steps) : nil
        }
        return try await SourcePlan(other: other, entries: entries) { from, to in
            try Task.checkCancellation()
            return try await total(store: store, type: type, start: from, end: to, sources: other) ?? 0
        }
    }

    static func read(
        store: HKHealthStore,
        type: HKQuantityType,
        context: FitFightHealthKitContext,
        trace: HealthKitSyncTrace,
        timeZone: TimeZone = .current,
        retryOnChange: Bool = true
    ) async throws -> FitFightHealthKitStepSync {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let mergedDays: [FitFightHealthKitStepSync.MergedDay] = []

        let groups = Dictionary(grouping: context.fightWindows) { window in
            context.sourceStepsFrom.map { window.startsAt >= $0 } == true
        }
        func currentPlan() async throws -> SourcePlan? {
            guard let windows = groups[true], let start = windows.map(\.startsAt).min(),
                  let end = windows.map(\.cutoffAt).max() else { return nil }
            return try await sourcePlan(store: store, type: type, start: start, end: end)
        }
        let plan = try await currentPlan()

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
                        sources: filtered ? plan?.other : nil
                    )
                }
            }
        }

        var fightAggregates: [FitFightHealthKitStepSync.FightAggregate] = []
        fightAggregates.reserveCapacity(context.fightWindows.count)
        // Other steps in the same cycle may all fall outside this window.
        var sawAccessibleSteps = plan?.sawWhoopSteps == true
        for window in context.fightWindows {
            try Task.checkCancellation()
            let sources = context.sourceStepsFrom.map { window.startsAt >= $0 } == true ? plan : nil
            let other = try await trace.measure(.healthKitFight) {
                try await total(
                    store: store,
                    type: type,
                    start: window.startsAt,
                    end: window.cutoffAt, sources: sources?.other
                )
            }
            let whoop = sources?.whoopSteps(from: window.startsAt, to: window.cutoffAt) ?? 0
            let counted = (other ?? 0) + whoop
            guard counted <= maxCount else { throw ReadError.invalidStepCount }
            if other != nil {
                sawAccessibleSteps = true
            }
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
                            try await total(store: store, type: type, start: window.startsAt, end: nextDay, sources: sources?.other)
                        } ?? 0)
                    } else {
                        steps += dailySteps[sources != nil]?[timeZone]?[dayStamp(day, calendar: calendar)] ?? 0
                    }
                    // Summed days can drift a few steps from Apple's window total; the server rejects a
                    // checkpoint above a later one, so none may pass the score.
                    checkpoints?.append(FightStepCheckpoint(
                        day: dayStamp(day, calendar: calendar), cutoffAt: iso8601(nextDay),
                        steps: min(Int(steps.rounded()) + (sources?.whoopSteps(from: window.startsAt, to: nextDay) ?? 0), counted)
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
                stepRule: sources == nil ? nil : "whoop_overlap_v1"
            ))
        }
        // HealthKit does not give separate queries a common snapshot.
        if try await currentPlan() != plan {
            guard retryOnChange else { throw ReadError.changedDuringRead }
            return try await read(
                store: store, type: type, context: context, trace: trace,
                timeZone: timeZone, retryOnChange: false
            )
        }
        if !context.fightWindows.isEmpty && !sawAccessibleSteps {
            throw ReadError.noAccessibleSteps
        }

        return FitFightHealthKitStepSync(
            completeThrough: iso8601(context.serverNow),
            timeZone: calendar.timeZone.identifier,
            mergedDays: mergedDays,
            fightAggregates: fightAggregates,
            stepRule: context.sourceStepsFrom == nil ? nil : "whoop_overlap_v1"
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
