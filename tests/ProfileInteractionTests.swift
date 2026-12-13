import Foundation

struct TestUser { let id: UUID }
struct TestSession { let user: TestUser }
enum TestFailure: Error { case offline }
enum SyncTrigger { case manual }
enum FFTab { case fights, you }
enum FightStatus { case live, invited, pending, finished }
struct Fight {
    let id: String
    let seriesId: String?
    var status: FightStatus
    let windowStart: Date
    var score: Int
    static func displayTitle(name: String, actionText: String?) -> String { name }
}

@MainActor final class SessionStore {
    var authSession: TestSession? = TestSession(user: TestUser(id: UUID()))
    func freshAccessToken() async throws -> String { "test-token" }
    func finishSuggestedOnboarding() {}
}

@MainActor final class HealthKitSyncTrace {
    init(trigger: SyncTrigger) {}
}

@MainActor final class HealthKitStepsStore {
    static let shared = HealthKitStepsStore()
    var pending: [CheckedContinuation<Void, Never>] = []
    var coalesced: [Bool] = []
    func syncToBackend(session: SessionStore, trigger: SyncTrigger, trace: HealthKitSyncTrace, coalesceInFlight: Bool) async {
        coalesced.append(coalesceInFlight)
        await withCheckedContinuation { pending.append($0) }
    }
    func completeAttempt(_ trace: HealthKitSyncTrace, session: SessionStore, userID: UUID?) {}
}

@MainActor struct FitFightAPI {
    static var joins: [CheckedContinuation<Void, Error>] = []
    static var offers: [FitFightJoinableFight] = []
    static var offerLoads = 0
    static var blocked: [UUID] = []
    static var blockFailure: Error?
    static var reported: [UUID] = []
    static var friendshipActions: [String] = []
    func joinFight(fightID: UUID, accessToken: String) async throws {
        try await withCheckedThrowingContinuation { Self.joins.append($0) }
    }
    func listSuggestedFights(accessToken: String) async throws -> [FitFightJoinableFight] {
        Self.offerLoads += 1
        return Self.offers
    }
    func blockProfile(userID: UUID, accessToken: String) async throws {
        if let failure = Self.blockFailure { throw failure }
        Self.blocked.append(userID)
    }
    func reportProfile(userID: UUID, reason: String, accessToken: String) async throws {
        Self.reported.append(userID)
    }
    func changeFriendship(userID: UUID, action: String, accessToken: String) async throws {
        Self.friendshipActions.append(action)
    }
}

@MainActor final class AppModel {
    var session: SessionStore?
    var fights: [Fight] = []
    var pendingJoinable: Fight?
    var hostedRounds: [Fight] = []
    var showingHosted = false
    var friendRounds: [Fight] = []
    var showingFriends = false
    var snapshotLoads = 0
    var refreshTriggers: [SyncTrigger] = []
    var discoveryInvalidations = 0
    func refreshFromServer() async { snapshotLoads += 1 }
    func refreshFromServer(session: SessionStore, trigger: SyncTrigger) async {
        snapshotLoads += 1
        refreshTriggers.append(trigger)
    }
    func invalidateFightDiscovery() { discoveryInvalidations += 1 }
    // TAB_STATE
    // APP_METHODS
}

@MainActor final class SuggestedOnboardingProbe {
    let session: SessionStore
    let model: AppModel
    var onFinished: (() -> Void)?
    var onJoined: ((UUID, String) -> Void)?
    var busy = false
    var fights: [FitFightJoinableFight] = []
    var loading = false
    var joining: UUID?
    var error: String?
    init(session: SessionStore, model: AppModel) {
        self.session = session
        self.model = model
    }
    func joinForTest(_ fight: FitFightJoinableFight) async { await join(fight) }
    func loadForTest() async { await load() }
    // ONBOARDING_METHODS
}

@MainActor final class ProfileNavigationProbe {
    let model: AppModel
    let initialFight: Fight
    init(model: AppModel, fight: Fight) {
        self.model = model
        self.initialFight = fight
    }
    func dismiss() {}
    func tapHistory(fightID: UUID) {
        // HISTORY_TAP
    }
    func destination(id: String) -> Fight? {
        // DESTINATION_LOOKUP
    }
    var displayed: Fight { fight }
    // DETAIL_FIGHT
}

@MainActor final class ProfileStoreProbe {
    var loads = 0
    func clear() {}
    func load(userID: UUID, session: SessionStore) async { loads += 1 }
}

@MainActor final class ProfileActionProbe {
    let userID = UUID()
    let session: SessionStore
    let store = ProfileStoreProbe()
    var busy = false
    var actionError: String?
    var reportReason = "Spam"
    var dismissals = 0
    init(session: SessionStore) { self.session = session }
    func dismiss() { dismissals += 1 }
    func actForTest(_ action: String) async { await act(action) }
    // PROFILE_ACT
}

@main struct ProfileInteractionTests {
    @MainActor static func until(_ condition: () -> Bool) async {
        for _ in 0..<10_000 {
            if condition() { return }
            await Task.yield()
        }
        preconditionFailure("Timed out waiting for an interaction boundary")
    }

    @MainActor static func main() async {
        var failures = 0
        func check(_ success: Bool, _ message: String) {
            print("\(success ? "PASS" : "FAIL"): \(message)")
            if !success { failures += 1 }
        }
        let session = SessionStore()
        let model = AppModel()
        model.session = session
        let view = SuggestedOnboardingProbe(session: session, model: model)
        let offer = FitFightJoinableFight(
            fightId: UUID(), seriesId: UUID(), name: "Suggested", joinCode: "K7M2", ownerHandle: "walker",
            startsAt: "2026-09-18T00:00:00Z", endsAt: "2026-09-25T00:00:00Z",
            memberCount: 2, recurring: true, alreadyMember: false
        )
        FitFightAPI.offers = [offer]
        let steps = HealthKitStepsStore.shared
        var joinedID: UUID?
        view.onJoined = { id, _ in joinedID = id }
        var completed = false
        let join = Task { await view.joinForTest(offer); completed = true }
        await until { FitFightAPI.joins.count == 1 }
        check(joinedID == nil && view.busy, "Reminders wait for confirmed membership and navigation stays busy")
        check(steps.pending.isEmpty, "Steps are not synced before membership is accepted")
        await view.joinForTest(offer)
        check(FitFightAPI.joins.count == 1, "Repeated Join taps do not submit another membership")
        FitFightAPI.joins.removeFirst().resume()
        await until { completed || !steps.pending.isEmpty }
        check(!completed && FitFightAPI.offerLoads == 0, "Onboarding waits for the new Fight's Steps before showing Joined")
        check(steps.coalesced == [false], "The new Fight gets its own sync instead of reusing an earlier window set")
        if !steps.pending.isEmpty { steps.pending.removeFirst().resume() }
        await join.value
        check(model.snapshotLoads == 1 && model.discoveryInvalidations == 1 && FitFightAPI.offerLoads == 1,
              "A successful onboarding join syncs, refreshes standings, and reloads offers")
        check(model.refreshTriggers == [.manual], "The refresh after a join is not reported as an app open")
        check(view.joining == nil && view.error == nil, "Join settles after the refresh")
        check(joinedID == offer.fightId && !view.busy, "Only a confirmed and synced join advances to reminders")
        joinedID = nil

        let snapshotsBeforeFailure = model.snapshotLoads
        let failed = Task { await view.joinForTest(offer) }
        await until { FitFightAPI.joins.count == 1 }
        FitFightAPI.joins.removeFirst().resume(throwing: TestFailure.offline)
        await failed.value
        check(steps.pending.isEmpty && model.snapshotLoads == snapshotsBeforeFailure && view.error != nil, "A rejected join reports the error without syncing")
        check(joinedID == nil, "A rejected join cannot trigger a celebration")

        let previousAccount = Task { await view.joinForTest(offer) }
        await until { FitFightAPI.joins.count == 1 }
        let loads = FitFightAPI.offerLoads
        session.authSession = TestSession(user: TestUser(id: UUID()))
        FitFightAPI.joins.removeFirst().resume()
        await previousAccount.value
        check(FitFightAPI.offerLoads == loads && steps.pending.isEmpty, "An old account's join response cannot start a new account's sync")

        let switchingDuringSync = Task { await view.joinForTest(offer) }
        await until { FitFightAPI.joins.count == 1 }
        FitFightAPI.joins.removeFirst().resume()
        await until { !steps.pending.isEmpty }
        session.authSession = TestSession(user: TestUser(id: UUID()))
        steps.pending.removeFirst().resume()
        await switchingDuringSync.value
        check(FitFightAPI.offerLoads == loads, "An account change during Steps sync cannot reload the previous onboarding screen")
        check(joinedID == nil, "A previous account cannot advance the new account's onboarding")
        var skipped = false
        view.onFinished = { skipped = true }
        FitFightAPI.offers = []
        await view.loadForTest()
        check(!skipped && view.fights.isEmpty, "An empty offer list stays on the choice screen and never bypasses reminders")

        let series = UUID().uuidString
        let pastID = UUID()
        let previous = Fight(id: pastID.uuidString, seriesId: series, status: .finished, windowStart: .distantPast, score: 51000)
        let current = Fight(id: UUID().uuidString, seriesId: series, status: .live, windowStart: Date(), score: 1000)
        for status in [FightStatus.finished, .pending] {
            var selected = previous
            selected.status = status
            model.fights = [selected, current]
            model.tab = .you
            model.openFightID = nil
            let profile = ProfileNavigationProbe(model: model, fight: selected)
            profile.tapHistory(fightID: pastID)
            await until { model.openFightID != nil }
            let destination = profile.destination(id: model.openFightID!)!
            let detail = ProfileNavigationProbe(model: model, fight: destination)
            check(model.tab == .fights && detail.displayed.id == selected.id && detail.displayed.score == selected.score,
                  "A Profile history tap opens the selected \(status) round and its own score")
            if status == .pending {
                model.fights[0].score = 52000
                model.fights[0].status = .finished
                check(detail.displayed.id == selected.id && detail.displayed.score == 52000 && detail.displayed.status == .finished,
                      "Final sync updates the selected pending round without switching to the current round")
            } else {
                model.fights[1].score = 2000
                check(detail.displayed.id == selected.id && detail.displayed.score == selected.score,
                      "Live updates leave the selected finished round's result unchanged")
            }
            model.openFightID = nil
            model.openFight(id: selected.id)
            await until { model.openFightID != nil }
            check(model.openFightID == current.id, "Feed links still resolve to the current round")
        }

        let card = ProfileActionProbe(session: session)
        FitFightAPI.blockFailure = TestFailure.offline
        await card.actForTest("block")
        check(FitFightAPI.blocked.isEmpty && card.dismissals == 0 && card.actionError != nil && !card.busy,
              "A failed block keeps the Player card open and shows the error")
        FitFightAPI.blockFailure = nil
        await card.actForTest("block")
        check(FitFightAPI.blocked == [card.userID] && FitFightAPI.friendshipActions.isEmpty,
              "Block on a Player card blocks that person through the block route, not a friendship change")
        check(card.dismissals == 1 && card.actionError == nil && !card.busy, "A confirmed block closes the Player card")
        let reportedCard = ProfileActionProbe(session: session)
        await reportedCard.actForTest("report")
        check(FitFightAPI.reported == [reportedCard.userID] && reportedCard.dismissals == 0 && reportedCard.store.loads == 1,
              "Report profile still reports and reloads the card without closing it")
        if failures > 0 { exit(1) }
        print("Profile interactions: onboarding sync, duplicate taps, failure, account switch, exact round navigation, and Player card block passed")
    }
}
