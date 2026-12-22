import CryptoKit
import Foundation
import HealthKit
import Network
import UIKit

@MainActor
enum HealthKitActivitySync {
    private static let network: NWPathMonitor = {
        let monitor = NWPathMonitor()
        monitor.start(queue: DispatchQueue(label: "FitFight.StepHistory"))
        return monitor
    }()

    private struct MetricProgress: Codable {
        var timeZoneIdentifier: String
        var through: Date?
        var pending: [DateInterval] = []
        var reviewBefore: Date?
        var fingerprints: [String: Data] = [:]

        // Add gaps left by missed opens before returning to the older import.
        mutating func recordRecent(from start: Date, through today: Date, earliest: Date) {
            let from = max(through ?? earliest, earliest)
            if from < start { pending.append(DateInterval(start: from, end: start)) }
            through = today
        }

        func nextWeek(calendar: Calendar, earliest: Date, recent: Date) -> DateInterval? {
            let limit = pending.last?.start ?? earliest
            let end = pending.last?.end ?? reviewBefore ?? recent
            guard limit < end, let start = calendar.date(byAdding: .day, value: -7, to: end) else { return nil }
            return DateInterval(start: max(calendar.startOfDay(for: start), limit), end: end)
        }

        mutating func acknowledge(_ week: DateInterval, earliest: Date) {
            if let range = pending.popLast() {
                if week.start > range.start {
                    pending.append(DateInterval(start: range.start, end: week.start))
                }
            } else {
                reviewBefore = week.start > earliest ? week.start : nil
            }
        }

        // Hash the stable wire representation. Never cache health readings in preferences.
        func changes<T: Encodable>(_ items: [T], key: (T) -> String) throws -> ([T], [String: Data]) {
            let encoder = JSONEncoder()
            encoder.outputFormatting = .sortedKeys
            var changed: [T] = []
            var revisions: [String: Data] = [:]
            for item in items {
                let id = key(item)
                let digest = Data(SHA256.hash(data: try encoder.encode(item)).prefix(16))
                if fingerprints[id] != digest {
                    changed.append(item)
                    revisions[id] = digest
                }
            }
            return (changed, revisions)
        }
    }

    private static var canImportHistory: Bool {
        let path = network.currentPath
        guard path.status == .satisfied, !path.isConstrained, !path.isExpensive,
              !ProcessInfo.processInfo.isLowPowerModeEnabled else { return false }
        let device = UIDevice.current
        let monitoring = device.isBatteryMonitoringEnabled
        if !monitoring { device.isBatteryMonitoringEnabled = true }
        defer { if !monitoring { device.isBatteryMonitoringEnabled = false } }
        return device.batteryState != .unplugged || device.batteryLevel < 0 || device.batteryLevel > 0.2
    }

    static func clear(userId: UUID) {
        let prefix = "ff.healthkit.activity.\(userId.uuidString.lowercased())."
        for key in UserDefaults.standard.dictionaryRepresentation().keys where key.hasPrefix(prefix) {
            UserDefaults.standard.removeObject(forKey: key)
        }
    }

    static func synchronize(
        store: HKHealthStore,
        api: FitFightAPI,
        session: SessionStore,
        userId: UUID,
        context: FitFightHealthKitContext,
        timeZone: TimeZone,
        trace: HealthKitSyncTrace,
        hasNewerSync: () -> Bool
    ) async throws -> Bool {
        guard let kind = HealthKitActivityAggregates.totalKinds.first(where: { $0.metric == "steps" }),
              let type = kind.type as? HKQuantityType else { return true }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let cutoff = context.serverNow
        let today = calendar.startOfDay(for: cutoff)
        guard let firstDay = calendar.date(byAdding: .day, value: -6, to: today) else { return true }
        let recentStart = calendar.startOfDay(for: firstDay)
        let key = stateKey(userId: userId, api: api)
        var progress = UserDefaults.standard.data(forKey: key)
            .flatMap { try? JSONDecoder().decode(MetricProgress.self, from: $0) }
            ?? MetricProgress(timeZoneIdentifier: timeZone.identifier)
        if progress.timeZoneIdentifier != timeZone.identifier {
            progress = MetricProgress(timeZoneIdentifier: timeZone.identifier)
        }
        let sources = context.appleStepHistory == true
            ? try await HealthKitStepAggregates.appleSources(store: store, type: type) : nil
        _ = network
        var processingComplete = true
        // Friend rounds use each member's calendar, which can start a date earlier across the date line.
        let activeStart = context.dailyStepsFrom.map { calendar.startOfDay(for: $0.addingTimeInterval(-86_400)) }
        let liveStart = min(activeStart ?? recentStart, recentStart)
        let recent = try await HealthKitActivityAggregates.mergedDays(
            store: store, kind: kind, start: liveStart, end: cutoff, calendar: calendar,
            zeroDays: [], appleSources: sources
        )
        let (current, revisions) = try progress.changes(recent) { $0.day }
        for offset in stride(from: 0, to: current.count, by: 1_000) {
            let processed = try await upload(
                totals: Array(current[offset..<min(offset + 1_000, current.count)]), history: [],
                cutoff: cutoff, timeZone: timeZone, api: api, session: session, trace: trace, userId: userId
            )
            processingComplete = processingComplete && processed
        }
        progress.fingerprints.merge(revisions) { _, latest in latest }
        try save(progress, key: key)

        // No cursor advance on a locked or unreadable store, or on expensive networks.
        guard let sources, !hasNewerSync(), canImportHistory,
              let first = try await earliestSample(store: store, type: type) else { return processingComplete }
        let earliest = calendar.startOfDay(for: first)
        let started = ContinuousClock.now
        // Live scores use the server cutoff. Archive closed quarters so repeated
        // wakes within one quarter do not resend the day's unchanged entries.
        let archiveCutoff = today.addingTimeInterval(floor(cutoff.timeIntervalSince(today) / 900) * 900)
        var window = DateInterval(start: recentStart, end: archiveCutoff)
        // The current week, then up to four older weeks. Recheck one older week
        // after catch-up so an older edit can be sent without replaying the full history.
        for index in 0...4 {
            try Task.checkCancellation()
            guard !hasNewerSync(), canImportHistory, started.duration(to: .now) < .seconds(12) else { break }
            let reviewing = index > 0 && progress.pending.isEmpty
            let history = try await HealthKitActivityAggregates.stepHistory(
                store: store, type: type, sources: sources, start: window.start, end: window.end, calendar: calendar
            )
            let (pages, changedHistory) = try progress.changes(history) { "\($0.day):\($0.part)" }
            var older: [FitFightHealthKitStepSync.ActivityDay] = []
            if window.start < liveStart {
                older = try await HealthKitActivityAggregates.mergedDays(
                    store: store, kind: kind, start: window.start, end: min(window.end, liveStart),
                    calendar: calendar, zeroDays: [], appleSources: sources
                )
            }
            let (days, changedDays) = try progress.changes(older) { $0.day }
            // Keep each request below the activity API's 1 MB limit, even with dense imports.
            var batches: [[FitFightHealthKitStepSync.StepHistoryDay]] = [[]]
            var entries = 0
            for page in pages {
                if entries + page.entries.count > 4096 || batches[batches.count - 1].count == 7 {
                    batches.append([])
                    entries = 0
                }
                batches[batches.count - 1].append(page)
                entries += page.entries.count
            }
            for (part, batch) in batches.enumerated() {
                guard !hasNewerSync(), canImportHistory, started.duration(to: .now) < .seconds(12) else {
                    return processingComplete
                }
                let processed = try await upload(
                    totals: part == 0 ? days : [], history: batch,
                    cutoff: archiveCutoff, timeZone: timeZone, api: api, session: session, trace: trace, userId: userId
                )
                processingComplete = processingComplete && processed
                if part == 0 { progress.fingerprints.merge(changedDays) { _, latest in latest } }
                for page in batch {
                    let id = "\(page.day):\(page.part)"
                    progress.fingerprints[id] = changedHistory[id]
                }
                if part + 1 < batches.count { try save(progress, key: key) }
            }
            if index == 0 {
                progress.recordRecent(from: recentStart, through: today, earliest: earliest)
            } else {
                progress.acknowledge(window, earliest: earliest)
            }
            try save(progress, key: key)
            if reviewing || (index > 0 && progress.pending.isEmpty) { break }
            guard let next = progress.nextWeek(calendar: calendar, earliest: earliest, recent: recentStart) else { break }
            window = next
        }
        return processingComplete
    }

    private static func upload(
        totals: [FitFightHealthKitStepSync.ActivityDay],
        history: [FitFightHealthKitStepSync.StepHistoryDay],
        cutoff: Date,
        timeZone: TimeZone,
        api: FitFightAPI,
        session: SessionStore,
        trace: HealthKitSyncTrace,
        userId: UUID
    ) async throws -> Bool {
        guard !totals.isEmpty || !history.isEmpty else { return true }
        try Task.checkCancellation()
        guard session.authSession?.user.id == userId else { throw CancellationError() }
        let token = try await session.freshAccessToken()
        guard session.authSession?.user.id == userId else { throw CancellationError() }
        let batch = FitFightHealthKitActivityBatch(
            collectedAt: HealthKitStepAggregates.iso8601(cutoff),
            timeZone: timeZone.identifier,
            totals: totals,
            workouts: [],
            deletedWorkouts: [],
            stepHistory: history.isEmpty ? nil : history
        )
        let result = try await api.syncHealthKitActivity(batch, accessToken: token, trace: trace)
        guard result.received == totals.count + history.count else { throw URLError(.badServerResponse) }
        return result.processing == "processed"
    }

    private static func earliestSample(store: HKHealthStore, type: HKSampleType) async throws -> Date? {
        try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(
                sampleType: type, predicate: nil, limit: 1,
                sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]
            ) { _, samples, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: samples?.first?.startDate) }
            }
            store.execute(query)
        }
    }

    private static func stateKey(userId: UUID, api: FitFightAPI) -> String {
        "ff.healthkit.activity.\(userId.uuidString.lowercased()).\(api.baseURL?.host ?? "unconfigured")"
    }

    private static func save(_ progress: MetricProgress, key: String) throws {
        // A cancelled import must not restore progress that was just cleared.
        try Task.checkCancellation()
        UserDefaults.standard.set(try JSONEncoder().encode(progress), forKey: key)
    }
}
