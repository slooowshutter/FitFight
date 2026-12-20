import Foundation

class HKSampleType {}
final class HKObserverQuery {
    let updateHandler: (HKObserverQuery, @escaping () -> Void, Error?) -> Void
    init(sampleType: HKSampleType, predicate: NSPredicate?, updateHandler: @escaping (HKObserverQuery, @escaping () -> Void, Error?) -> Void) {
        self.updateHandler = updateHandler
    }
}
@MainActor final class UIApplication {
    static let shared = UIApplication()
    var isProtectedDataAvailable = true
}
struct AuthUser {}
struct AuthClient { var currentUser: AuthUser? }
struct SupabaseClient { var auth = AuthClient() }
@MainActor final class SessionStore {
    var authSession: AuthUser? = AuthUser()
    let client = SupabaseClient()
}
final class HealthKitSyncTrace {
    init(trigger: HealthKitStepsStore.SyncTrigger) {}
    func fail(_ code: HealthKitStepsStore.SyncErrorCode) {}
    func finish() -> Bool { true }
}

@MainActor final class HealthKitStepsStore {
    enum SyncTrigger { case observer, foreground, manual }
    enum SyncErrorCode { case protectedDataUnavailable, authenticationUnavailable, attemptExpired }
    struct Diagnostics {
        var lastObserverWake: Date?
        var lastAutomaticSync: Date?
        var lastManualSync: Date?
        var lastTrigger: SyncTrigger?
        var errorCode: SyncErrorCode?
    }

    // STORE_CONSTANTS
    let defaults = UserDefaults(suiteName: "fitfight-observer-wake-tests")!
    var diagnostics = Diagnostics()
    var inFlightSync: Task<Bool, Never>?
    var rerunRequested = false
    var activitySync: Task<Void, Never>?
    var activeUserId: UUID? = UUID()
    var hasAsked = true
    var session: SessionStore? = SessionStore()
    var uploads: [SyncTrigger] = []

    func updateDiagnostics(_ update: (inout Diagnostics) -> Void) { update(&diagnostics) }

    func syncToBackend(session: SessionStore, trigger: SyncTrigger, trace: HealthKitSyncTrace) async -> Bool {
        uploads.append(trigger)
        return true
    }

    func completeAttempt(_ trace: HealthKitSyncTrace, session: SessionStore, userID: UUID?, cancelled: Bool = false) {}

    /// Delivers one Apple Health wake to the production observer handler and waits until it tells iOS it is done.
    func wake() async {
        let sampleType = HKSampleType()
        // OBSERVER_QUERY
        await withCheckedContinuation { continuation in
            query.updateHandler(query, { continuation.resume() }, nil)
        }
    }
}

// OBSERVER_COMPLETION

@main struct HealthKitObserverWakeTests {
    @MainActor static func main() async {
        defer { UserDefaults().removePersistentDomain(forName: "fitfight-observer-wake-tests") }

        // Sam opens FitFight at 23:55 to check the score. At 00:05 Apple Health wakes the app with the
        // last Steps of the fight. Nothing is uploading, so the wake must upload them.
        let store = HealthKitStepsStore()
        store.diagnostics.lastManualSync = Date().addingTimeInterval(-10 * 60)
        await store.wake()
        precondition(store.uploads == [.observer], "A wake soon after the app was opened still uploads")

        // The next wake comes a few minutes after that background upload.
        store.diagnostics.lastAutomaticSync = Date().addingTimeInterval(-60)
        await store.wake()
        precondition(store.uploads == [.observer, .observer], "A wake soon after a background upload still uploads")

        // A wake while an upload runs is answered at once and starts no second upload.
        let running = Task<Bool, Never> { true }
        store.inFlightSync = running
        await store.wake()
        precondition(store.uploads == [.observer, .observer], "A wake during a running upload starts no second upload")
        precondition(store.rerunRequested, "An observer change during an upload schedules a fresh read")
        print("HealthKit observer wakes: upload after an app open, after a background upload, and coalesce while uploading passed")
    }
}
