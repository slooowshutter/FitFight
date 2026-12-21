import Combine
import Foundation
import HealthKit
import OSLog
import UIKit

@MainActor
final class HealthKitStepsStore: ObservableObject {
    enum Status: Equatable { case idle, reading, steps(count: Int), empty }
    enum SyncTrigger: String, Codable { case observer, foreground, manual }
    enum BackgroundRefreshStatus: String, Codable { case available, denied, restricted }
    enum DeliveryRegistrationStatus: String, Codable { case enabled, unavailable }
    enum SyncErrorCode: String, Codable {
        case authenticationUnavailable = "authentication_unavailable"
        case networkUnavailable = "network_unavailable"
        case protectedDataUnavailable = "protected_data_unavailable"
        case attemptExpired = "attempt_expired"
        case healthKitUnavailable = "healthkit_unavailable"
        case backgroundDeliveryUnavailable = "background_delivery_unavailable"
        case syncFailed = "sync_failed"
    }

    struct Diagnostics: Codable, Equatable {
        var backgroundRefreshStatus: BackgroundRefreshStatus
        var deliveryRegistrationStatus: DeliveryRegistrationStatus
        var lastObserverWake: Date?
        var lastSyncAttempt: Date?
        var lastAutomaticSync: Date?
        var lastManualSync: Date?
        var lastTrigger: SyncTrigger?
        var errorCode: SyncErrorCode?
        var failureReference: String?
        var failureDetail: String?
        var activitySyncFailed: Bool?
        var activityProcessingPending: Bool?
        var deliveryRegistrationFailures: [String]?

        @MainActor static var current: Diagnostics {
            Diagnostics(
                backgroundRefreshStatus: HealthKitStepsStore.backgroundRefreshStatus,
                deliveryRegistrationStatus: .unavailable,
                lastObserverWake: nil,
                lastSyncAttempt: nil,
                lastAutomaticSync: nil,
                lastManualSync: nil,
                lastTrigger: nil,
                errorCode: nil,
                failureReference: nil,
                failureDetail: nil,
                activitySyncFailed: false,
                activityProcessingPending: false,
                deliveryRegistrationFailures: nil
            )
        }
    }

    /// Today's count from the last read, so a relaunch shows it before HealthKit answers again.
    private struct SavedSteps: Codable {
        let count: Int
        let readAt: Date
        let timeZone: TimeZone

        // A cached total from an older app may include imported steps.
        private enum CodingKeys: String, CodingKey {
            case count = "appleCount"
            case readAt, timeZone
        }

        func countToday(in zone: TimeZone, now: Date = .now) -> Int? {
            guard timeZone == zone else { return nil }
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = zone
            return calendar.isDate(readAt, inSameDayAs: now) ? count : nil
        }
    }

    static let shared = HealthKitStepsStore()

    @Published private(set) var status: Status = .idle
    @Published private(set) var connection = HealthKitConnectionState.notConnected
    @Published private(set) var diagnostics = Diagnostics.current

    private let store = HKHealthStore()
    private let api = FitFightAPI()
    private let uploader = HealthKitTUSUploader()
    private var inFlightSync: Task<Bool, Never>?
    private var activitySync: Task<Void, Never>?
    private var pendingActivity: (
        session: SessionStore, userId: UUID, context: FitFightHealthKitContext, timeZone: TimeZone, trigger: SyncTrigger
    )?
    private var rerunRequested = false
    private var observerQueries: [HKObserverQuery] = []
    private var deliveryRegistrationResults: [String: Bool] = [:]
    private weak var session: SessionStore?
    var onBackendSync: (@MainActor () async -> Void)?
    private var activeUserId: UUID?
    private static let pendingLocalDeletionKey = "ff.healthkit.pendingLocalDeletion"
    private static let pendingSyncKey = "ff.healthkit.pendingSync"
    private static let diagnosticsPrefix = "ff.healthkit.diagnostics."
    private static let logger = Logger(subsystem: "com.fitfight.mvp", category: "HealthKitDiagnostics")

    var hasAsked: Bool {
        guard let activeUserId else { return false }
        return UserDefaults.standard.bool(forKey: Self.askedKey(userId: activeUserId))
    }

    var savedTodaySteps: Int? {
        guard let activeUserId,
              let data = UserDefaults.standard.data(forKey: Self.todayStepsKey(userId: activeUserId)),
              let saved = try? JSONDecoder().decode(SavedSteps.self, from: data) else { return nil }
        return saved.countToday(in: session?.profile?.calendarTimeZone ?? .current)
    }

    #if DEBUG && targetEnvironment(simulator)
    func setCompanionPreviewStatus(_ value: Status) {
        guard CompanionPreview.isEnabled else { return }
        status = value
    }
    #endif

    var detailText: String {
        switch connection {
        case .notConnected: return String(appLocalized: "Not connected")
        case .syncing: return String(appLocalized: "Syncing Steps…")
        case .upToDate:
            if diagnostics.activitySyncFailed == true {
                return String(appLocalized: "Steps up to date · Other activity didn't sync. Tap to retry.")
            }
            if diagnostics.activityProcessingPending == true {
                return String(appLocalized: "Steps up to date · Other activity is processing.")
            }
            return diagnostics.deliveryRegistrationStatus == .unavailable
                ? String(appLocalized: "Up to date · Background sync unavailable")
                : String(appLocalized: "Up to date")
        case .noAccessibleSteps: return String(appLocalized: "No accessible Steps")
        case .syncFailed:
            return diagnostics.failureDetail ?? String(appLocalized: "Sync failed. Tap to retry.")
        }
    }

    var backgroundRefreshText: String {
        switch diagnostics.backgroundRefreshStatus {
        case .available: return String(appLocalized: "Available")
        case .denied: return String(appLocalized: "Denied")
        case .restricted: return String(appLocalized: "Restricted by this device")
        }
    }

    var backgroundDeliveryText: String {
        if let failures = diagnostics.deliveryRegistrationFailures, !failures.isEmpty {
            return "\(String(appLocalized: "Unavailable")): \(failures.joined(separator: ", "))"
        }
        return diagnostics.deliveryRegistrationStatus == .enabled
            ? String(appLocalized: "Enabled")
            : String(appLocalized: "Unavailable")
    }

    var currentFailureText: String? {
        if let detail = diagnostics.failureDetail, !detail.isEmpty {
            return detail
        }
        return diagnostics.errorCode.map(Self.fallbackMessage)
    }

    func installObserverAtLaunch() {
        guard !CompanionPreview.isEnabled else { return }
        guard HKHealthStore.isHealthDataAvailable() else {
            updateDiagnostics { $0.errorCode = .healthKitUnavailable }
            return
        }
        // Only Steps are uploaded, so only Steps may wake the app. Older builds also registered other types.
        let sampleTypes: [HKSampleType] = HKQuantityType.quantityType(forIdentifier: .stepCount).map { [$0] } ?? []
        for sampleType in HealthKitActivityAggregates.readTypes.compactMap({ $0 as? HKSampleType })
            where !sampleTypes.contains(sampleType) {
            store.disableBackgroundDelivery(for: sampleType) { _, _ in }
        }
        if observerQueries.isEmpty {
            for sampleType in sampleTypes {
                let query = HKObserverQuery(sampleType: sampleType, predicate: nil) { [weak self] _, completion, _ in
                    let gate = ObserverCompletion(completion)
                    Task { @MainActor [weak self] in
                        guard let self else { gate.finish(); return }
                        let trace = HealthKitSyncTrace(trigger: .observer)
                        UserDefaults.standard.set(true, forKey: Self.pendingSyncKey)
                        self.updateDiagnostics {
                            $0.lastObserverWake = Date()
                            $0.lastTrigger = .observer
                        }
                        guard UIApplication.shared.isProtectedDataAvailable else {
                            self.updateDiagnostics { $0.errorCode = .protectedDataUnavailable }
                            trace.fail(.protectedDataUnavailable)
                            _ = trace.finish()
                            gate.finish()
                            return
                        }
                        guard self.hasAsked else { _ = trace.finish(); gate.finish(); return }
                        guard let session = self.session,
                              session.authSession != nil || session.client.auth.currentUser != nil else {
                            self.updateDiagnostics { $0.errorCode = .authenticationUnavailable }
                            trace.fail(.authenticationUnavailable)
                            _ = trace.finish()
                            gate.finish()
                            return
                        }
                        // A change can arrive after the last read. Finish this wake immediately
                        // and let the existing upload loop read the latest steps once more.
                        if self.inFlightSync != nil {
                            self.rerunRequested = true
                            gate.finish()
                            return
                        }
                        let userID = self.activeUserId
                        let operation = Task { @MainActor in
                            _ = await self.syncToBackend(session: session, trigger: .observer, trace: trace)
                            // Keep the background wake open for the activity upload too; the watchdog still caps it.
                            await self.activitySync?.value
                            self.completeAttempt(trace, session: session, userID: userID)
                            gate.finish()
                        }
                        Task { @MainActor in
                            do { try await Task.sleep(for: .seconds(25)) } catch { return }
                            guard !gate.isFinished else { return }
                            operation.cancel()
                            self.inFlightSync?.cancel()
                            if self.activeUserId == userID {
                                UserDefaults.standard.set(true, forKey: Self.pendingSyncKey)
                                self.updateDiagnostics { $0.errorCode = .attemptExpired }
                            }
                            self.completeAttempt(trace, session: session, userID: userID, cancelled: true)
                            gate.finish()
                        }
                    }
                }
                observerQueries.append(query)
                store.execute(query)
            }
        }
        deliveryRegistrationResults.removeAll()
        for sampleType in sampleTypes {
            let identifier = sampleType.identifier
            store.enableBackgroundDelivery(for: sampleType, frequency: .hourly) { [weak self] success, _ in
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    self.deliveryRegistrationResults[identifier] = success
                    let failures = self.deliveryRegistrationResults
                        .filter { !$0.value }.map { $0.key }.sorted()
                    self.updateDiagnostics {
                        $0.deliveryRegistrationStatus = self.deliveryRegistrationResults.count == sampleTypes.count
                            && failures.isEmpty ? .enabled : .unavailable
                        $0.deliveryRegistrationFailures = failures
                        if failures.isEmpty, $0.errorCode == .backgroundDeliveryUnavailable {
                            $0.errorCode = nil
                        } else if !failures.isEmpty {
                            $0.errorCode = .backgroundDeliveryUnavailable
                        }
                    }
                }
            }
        }
    }

    func configure(session: SessionStore) {
        guard !CompanionPreview.isEnabled else { return }
        self.session = session
        if let userId = session.authSession?.user.id ?? session.client.auth.currentUser?.id {
            activate(userId: userId)
        }
        if let rawUserId = UserDefaults.standard.string(forKey: Self.pendingLocalDeletionKey),
           let userId = UUID(uuidString: rawUserId) {
            Task { _ = await deleteLocalData(userId: userId) }
        }
    }

    func activate(userId: UUID?) {
        guard !CompanionPreview.isEnabled else { return }
        guard activeUserId != userId else { refreshBackgroundStatus(); return }
        cancelActivitySync()
        activeUserId = userId
        status = savedTodaySteps.map { .steps(count: $0) } ?? .idle
        connection = .notConnected
        if let userId,
           let data = UserDefaults.standard.data(forKey: Self.diagnosticsKey(userId: userId)),
           let saved = try? JSONDecoder().decode(Diagnostics.self, from: data) {
            diagnostics = saved
            refreshBackgroundStatus()
        } else {
            diagnostics = .current
        }
    }

    func deleteLocalData(userId: UUID) async -> Bool {
        UserDefaults.standard.set(userId.uuidString, forKey: Self.pendingLocalDeletionKey)
        if activeUserId == userId || activeUserId == nil { cancelActivitySync() }
        await uploader.discardLegacy(userId: userId)
        do { try HealthKitUploadState.discardLegacy(userId: userId) } catch { return false }
        HealthKitActivitySync.clear(userId: userId)
        UserDefaults.standard.removeObject(forKey: Self.askedKey(userId: userId))
        UserDefaults.standard.removeObject(forKey: Self.todayStepsKey(userId: userId))
        UserDefaults.standard.removeObject(forKey: Self.diagnosticsKey(userId: userId))
        UserDefaults.standard.removeObject(forKey: Self.pendingSyncKey)
        UserDefaults.standard.removeObject(forKey: Self.pendingLocalDeletionKey)
        let cleanupActiveUserId = activeUserId
        if cleanupActiveUserId == userId || cleanupActiveUserId == nil {
            for query in observerQueries {
                store.stop(query)
            }
            observerQueries.removeAll()
            for sampleType in HealthKitActivityAggregates.readTypes.compactMap({ $0 as? HKSampleType }) {
                await withCheckedContinuation { continuation in
                    store.disableBackgroundDelivery(for: sampleType) { _, _ in continuation.resume() }
                }
            }
            guard activeUserId == cleanupActiveUserId else { installObserverAtLaunch(); return true }
            status = .idle
            connection = .notConnected
            diagnostics = .current
        }
        return true
    }

    func refresh(requestAccess: Bool, trace: HealthKitSyncTrace) async {
        let userID = activeUserId
        refreshBackgroundStatus()
        guard HKHealthStore.isHealthDataAvailable(),
              let stepsType = HKQuantityType.quantityType(forIdentifier: .stepCount)
        else {
            updateDiagnostics { $0.errorCode = .healthKitUnavailable }
            trace.fail(.healthKitUnavailable)
            if requestAccess || hasAsked { status = .empty }
            return
        }
        // HealthKit refuses reads of types the app never asked for, such as types added after someone
        // connected Apple Health. iOS shows the sheet for those new types only.
        var askForNewTypes = false
        if !requestAccess, hasAsked, UIApplication.shared.applicationState == .active {
            let requestStatus = try? await store.statusForAuthorizationRequest(
                toShare: [],
                read: HealthKitActivityAggregates.readTypes
            )
            askForNewTypes = requestStatus == .shouldRequest
        }
        if requestAccess || askForNewTypes {
            do {
                try await trace.measure(.authorization) {
                    try await store.requestAuthorization(
                        toShare: [],
                        read: HealthKitActivityAggregates.readTypes
                    )
                }
                if let userID {
                    // A running import would write its old progress back over the reset.
                    if activeUserId == userID { cancelActivitySync() }
                    HealthKitActivitySync.clear(userId: userID)
                }
            } catch {
                trace.fail(Self.errorCode(for: error))
                if activeUserId == userID { status = .empty }
            }
            guard activeUserId == userID else { trace.fail(.attemptExpired); return }
            if let activeUserId {
                UserDefaults.standard.set(true, forKey: Self.askedKey(userId: activeUserId))
            }
            installObserverAtLaunch()
        }
        guard requestAccess || hasAsked else { return }
        // A count already on screen stays there while HealthKit is read again.
        if status == .idle || status == .empty { status = .reading }
        do {
            try Task.checkCancellation()
            let timeZone = session?.profile?.calendarTimeZone ?? .current
            // Stamped before the read, so a read across midnight never saves yesterday's count as today's.
            let readAt = Date()
            let count = try await trace.measure(.todayTotal) {
                try await Self.todayTotal(store: store, type: stepsType, timeZone: timeZone)
            }
            try Task.checkCancellation()
            guard activeUserId == userID else { trace.fail(.attemptExpired); return }
            if let count {
                status = .steps(count: count)
                if let userID, let data = try? JSONEncoder().encode(SavedSteps(count: count, readAt: readAt, timeZone: timeZone)) {
                    UserDefaults.standard.set(data, forKey: Self.todayStepsKey(userId: userID))
                }
            } else {
                status = .empty
                if let userID { UserDefaults.standard.removeObject(forKey: Self.todayStepsKey(userId: userID)) }
            }
        } catch {
            trace.fail(Self.errorCode(for: error))
            if activeUserId == userID { status = savedTodaySteps.map { .steps(count: $0) } ?? .empty }
        }
    }

    @discardableResult
    func syncToBackend(
        session: SessionStore,
        trigger: SyncTrigger,
        trace: HealthKitSyncTrace,
        coalesceInFlight: Bool = true
    ) async -> Bool {
        guard !CompanionPreview.isEnabled else { return false }
        if let inFlightSync {
            if coalesceInFlight {
                rerunRequested = true
                // A caller that gives up, such as a refresh past its time limit, stops the shared sync.
                return await withTaskCancellationHandler {
                    await inFlightSync.value
                } onCancel: {
                    inFlightSync.cancel()
                }
            }
            _ = await inFlightSync.value
        }
        let work = Task { @MainActor in
            var synced = false
            repeat {
                self.rerunRequested = false
                synced = await self.performSyncToBackend(session: session, trigger: trigger, trace: trace)
            } while self.rerunRequested && !Task.isCancelled
            return synced
        }
        inFlightSync = work
        let synced = await withTaskCancellationHandler {
            await work.value
        } onCancel: {
            work.cancel()
        }
        // Two uncoalesced callers can each start a sync; only the latest may clear the slot.
        if inFlightSync == work { inFlightSync = nil }
        return synced
    }

    private func performSyncToBackend(
        session: SessionStore,
        trigger: SyncTrigger,
        trace: HealthKitSyncTrace
    ) async -> Bool {
        guard hasAsked, api.isConfigured else {
            if trigger == .observer { updateDiagnostics { $0.errorCode = .authenticationUnavailable } }
            return false
        }
        guard UIApplication.shared.isProtectedDataAvailable else {
            updateDiagnostics { $0.errorCode = .protectedDataUnavailable }
            trace.fail(.protectedDataUnavailable)
            return false
        }
        guard HKHealthStore.isHealthDataAvailable(),
              let stepsType = HKQuantityType.quantityType(forIdentifier: .stepCount),
              let userId = session.authSession?.user.id ?? session.client.auth.currentUser?.id
        else {
            updateDiagnostics { $0.errorCode = .healthKitUnavailable }
            trace.fail(.healthKitUnavailable)
            return false
        }

        connection = .syncing
        updateDiagnostics { $0.lastSyncAttempt = Date(); $0.lastTrigger = trigger }
        do {
            try await trace.measure(.localState) {
                await uploader.discardLegacy(userId: userId)
                try HealthKitUploadState.discardLegacy(userId: userId)
            }
            try Task.checkCancellation()
            let contextToken = try await trace.measure(.session) { try await session.freshAccessToken() }
            guard activeUserId == userId, session.authSession?.user.id == userId else { throw CancellationError() }
            let context = try await api.healthKitUploadContext(accessToken: contextToken, trace: trace)
            let timeZone = session.profile?.calendarTimeZone ?? .current
            let sync: FitFightHealthKitStepSync
            do {
                sync = try await HealthKitStepAggregates.read(
                    store: store, type: stepsType, context: context, trace: trace, timeZone: timeZone
                )
            } catch HealthKitStepAggregates.ReadError.noAccessibleSteps {
                // A just-started Fight can have no readings even when previous days are available.
                guard !Task.isCancelled, activeUserId == userId else { throw CancellationError() }
                startActivitySync(session: session, userId: userId, context: context, timeZone: timeZone, trigger: trigger)
                throw HealthKitStepAggregates.ReadError.noAccessibleSteps
            }
            let syncToken = try await trace.measure(.session) { try await session.freshAccessToken() }
            guard activeUserId == userId, session.authSession?.user.id == userId else { throw CancellationError() }
            _ = try await api.syncHealthKitSteps(sync, accessToken: syncToken, trace: trace)
            try Task.checkCancellation()
            guard activeUserId == userId else { throw CancellationError() }
            connection = .upToDate
            updateDiagnostics {
                if trigger == .observer { $0.lastAutomaticSync = Date() }
                else { $0.lastManualSync = Date() }
                $0.errorCode = nil
                $0.failureReference = nil
                $0.failureDetail = nil
            }
            startActivitySync(session: session, userId: userId, context: context, timeZone: timeZone, trigger: trigger)
            if trigger == .observer {
                await onBackendSync?()
            }
            return true
        } catch {
            let code = Self.errorCode(for: error)
            let detail = Self.failureDetail(for: error)
            trace.fail(code)
            guard activeUserId == userId else { return false }
            if case HealthKitStepAggregates.ReadError.noAccessibleSteps = error {
                connection = .noAccessibleSteps
            } else {
                connection = .syncFailed
            }
            UserDefaults.standard.set(true, forKey: Self.pendingSyncKey)
            updateDiagnostics {
                $0.errorCode = code
                $0.failureDetail = detail
            }
            Self.logger.error("healthkit_sync_failed code=\(code.rawValue, privacy: .public) detail=\(detail, privacy: .public)")
            return false
        }
    }

    /// Daily totals and history run separately so exact Fight scores never wait for them.
    private func startActivitySync(
        session: SessionStore,
        userId: UUID,
        context: FitFightHealthKitContext,
        timeZone: TimeZone,
        trigger: SyncTrigger
    ) {
        // The newest request wins, so the recent totals are re-read after a long import.
        pendingActivity = (session, userId, context, timeZone, trigger)
        guard activitySync == nil else { return }
        activitySync = Task { @MainActor in
            // A cancelled import was already detached; it must not clear a newer one.
            defer { if !Task.isCancelled { self.activitySync = nil } }
            while let next = self.pendingActivity, !Task.isCancelled {
                self.pendingActivity = nil
                let trace = HealthKitSyncTrace(trigger: next.trigger)
                var failure: Error?
                var processingPending = false
                do {
                    let processed = try await trace.measure(.healthKitActivity) {
                        try await HealthKitActivitySync.synchronize(
                            store: self.store, api: self.api, session: next.session, userId: next.userId,
                            context: next.context, timeZone: next.timeZone, trace: trace,
                            hasNewerSync: { self.pendingActivity != nil }
                        )
                    }
                    processingPending = !processed
                } catch {
                    failure = error
                    trace.fail(Self.errorCode(for: error))
                    let reference = HealthKitSyncTrace.Failure(error).reference
                    Self.logger.error("healthkit_activity_sync_failed reference=\(reference, privacy: .public)")
                }
                guard activeUserId == next.userId, !Task.isCancelled else { continue }
                if failure == nil && !processingPending && connection != .noAccessibleSteps && connection != .syncFailed {
                    UserDefaults.standard.removeObject(forKey: Self.pendingSyncKey)
                } else {
                    UserDefaults.standard.set(true, forKey: Self.pendingSyncKey)
                }
                updateDiagnostics {
                    $0.activitySyncFailed = failure != nil
                    $0.activityProcessingPending = processingPending
                    // A newer Steps failure owns the error fields.
                    guard connection != .syncFailed, connection != .noAccessibleSteps else { return }
                    $0.errorCode = failure.map { Self.errorCode(for: $0) }
                    $0.failureReference = failure.map { HealthKitSyncTrace.Failure($0).reference }
                    $0.failureDetail = failure == nil
                        ? nil : String(appLocalized: "Steps up to date · Other activity didn't sync. Tap to retry.")
                }
                completeAttempt(trace, session: next.session, userID: next.userId)
            }
        }
    }

    private func cancelActivitySync() {
        activitySync?.cancel()
        activitySync = nil
        pendingActivity = nil
    }

    private func refreshBackgroundStatus() {
        updateDiagnostics { $0.backgroundRefreshStatus = Self.backgroundRefreshStatus }
    }

    private func updateDiagnostics(_ update: (inout Diagnostics) -> Void) {
        var next = diagnostics
        update(&next)
        diagnostics = next
        guard let activeUserId, let data = try? JSONEncoder().encode(next) else { return }
        UserDefaults.standard.set(data, forKey: Self.diagnosticsKey(userId: activeUserId))
    }

    func completeAttempt(
        _ trace: HealthKitSyncTrace,
        session: SessionStore,
        userID: UUID?,
        cancelled: Bool = false
    ) {
        guard let attempt = trace.finish(cancelled: cancelled || Task.isCancelled), let userID,
              activeUserId == userID, session.authSession?.user.id == userID else { return }
        if attempt.outcome != .succeeded {
            let stage = attempt.stages.last(where: { $0.outcome != .succeeded })
            let reference = [
                String(attempt.attemptId.uuidString.prefix(8)).lowercased(),
                stage?.stage.rawValue,
                stage?.error?.reference ?? attempt.errorCode?.rawValue,
            ].compactMap { $0 }.joined(separator: " · ")
            updateDiagnostics {
                $0.errorCode = attempt.errorCode ?? .syncFailed
                $0.failureReference = reference
                if $0.failureDetail == nil || $0.failureDetail?.isEmpty == true {
                    $0.failureDetail = Self.fallbackMessage(for: attempt.errorCode ?? .syncFailed)
                }
            }
        }
        let snapshot = FitFightHealthKitDiagnosticSnapshot(diagnostics, attempts: [attempt])
        Task { await reportDiagnostics(snapshot, session: session, userID: userID) }
    }

    private func reportDiagnostics(
        _ snapshot: FitFightHealthKitDiagnosticSnapshot,
        session: SessionStore,
        userID: UUID
    ) async {
        guard api.isConfigured, activeUserId == userID, session.authSession?.user.id == userID else { return }
        do {
            let token = try await session.freshAccessToken()
            guard activeUserId == userID, session.authSession?.user.id == userID else { return }
            _ = try await api.saveHealthKitDiagnostics(snapshot, accessToken: token)
        } catch {
            let failure = HealthKitSyncTrace.Failure(error)
            let reference = snapshot.attempts.first?.attemptId.uuidString.lowercased() ?? "snapshot"
            Self.logger.error("diagnostics_delivery_failed trace_id=\(reference, privacy: .public) error=\(failure.reference, privacy: .public)")
        }
    }

    private static var backgroundRefreshStatus: BackgroundRefreshStatus {
        switch UIApplication.shared.backgroundRefreshStatus {
        case .available: return .available
        case .denied: return .denied
        case .restricted: return .restricted
        @unknown default: return .restricted
        }
    }

    static func fallbackMessage(for code: SyncErrorCode) -> String {
        switch code {
        case .authenticationUnavailable: return String(appLocalized: "Sign in, then open FitFight to sync.")
        case .networkUnavailable: return String(appLocalized: "Connect to the internet, then open FitFight.")
        case .protectedDataUnavailable: return String(appLocalized: "Unlock your iPhone, then open FitFight.")
        case .attemptExpired: return String(appLocalized: "Open FitFight to finish syncing.")
        case .healthKitUnavailable: return String(appLocalized: "Apple Health isn’t available on this device.")
        case .backgroundDeliveryUnavailable: return String(appLocalized: "Open FitFight to sync your Steps.")
        case .syncFailed: return String(appLocalized: "Sync failed. Tap to retry.")
        }
    }

    static func errorCode(for error: Error) -> SyncErrorCode {
        if error is CancellationError { return .attemptExpired }
        if let healthKitError = error as? HKError, healthKitError.code == .errorDatabaseInaccessible {
            return .protectedDataUnavailable
        }
        if let urlError = error as? URLError,
           [.notConnectedToInternet, .networkConnectionLost, .cannotConnectToHost,
            .cannotFindHost, .timedOut].contains(urlError.code) { return .networkUnavailable }
        if case FitFightAPIError.http(let status, _, _) = error, status == 401 {
            return .authenticationUnavailable
        }
        return .syncFailed
    }

    private static func failureDetail(for error: Error) -> String {
        if case HealthKitStepAggregates.ReadError.noAccessibleSteps = error {
            return String(appLocalized: "No accessible Steps")
        }
        let retry = String(appLocalized: "Tap to retry")
        if case FitFightAPIError.http(let status, _, _) = error, status >= 500 {
            let saved = String(
                appLocalized: "health.sync-server-failed",
                defaultValue: "FitFight's server could not save your Steps (error \(status))."
            )
            return "\(saved) \(retry)"
        }
        if let api = error as? FitFightAPIError, let description = api.errorDescription, !description.isEmpty {
            var text = description.trimmingCharacters(in: .whitespaces)
            if let last = text.last, !".!?".contains(last) {
                text += "."
            }
            return "\(text) \(retry)"
        }
        if let urlError = error as? URLError {
            switch urlError.code {
            case .notConnectedToInternet, .networkConnectionLost:
                return String(appLocalized: "No internet connection. Tap to retry.")
            case .timedOut:
                return String(appLocalized: "The server took too long. Tap to retry.")
            default:
                break
            }
        }
        return String(appLocalized: "Sync failed. Tap to retry.")
    }

    private static func todayTotal(store: HKHealthStore, type: HKQuantityType, timeZone: TimeZone) async throws -> Int? {
        let now = Date()
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let sources = try await HealthKitStepAggregates.appleSources(store: store, type: type)
        guard !sources.isEmpty else { return nil }
        let predicate = HealthKitStepAggregates.predicate(start: calendar.startOfDay(for: now), end: now, sources: sources)
        let descriptor = HKStatisticsQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: predicate), options: [.cumulativeSum]
        )
        guard let statistics = try await descriptor.result(for: store) else { return nil }
        guard let count = HealthKitStepAggregates.integerCount(from: statistics.sumQuantity()),
              count > 0 else { return nil }
        return count
    }

    private static func askedKey(userId: UUID) -> String {
        "ff.healthkit.stepsAsked.\(userId.uuidString.lowercased())"
    }

    private static func todayStepsKey(userId: UUID) -> String {
        "ff.healthkit.todaySteps.\(userId.uuidString.lowercased())"
    }

    private static func diagnosticsKey(userId: UUID) -> String {
        diagnosticsPrefix + userId.uuidString.lowercased()
    }
}

private final class ObserverCompletion: @unchecked Sendable {
    private let lock = NSLock()
    private var completed = false
    private let completion: () -> Void

    init(_ completion: @escaping () -> Void) { self.completion = completion }

    var isFinished: Bool {
        lock.lock()
        defer { lock.unlock() }
        return completed
    }

    func finish() {
        lock.lock()
        guard !completed else { lock.unlock(); return }
        completed = true
        lock.unlock()
        completion()
    }
}
