import Foundation

struct TestUser { let id: UUID }
struct TestSession { let user: TestUser }
@MainActor final class SessionStore {
    var authSession: TestSession? = TestSession(user: TestUser(id: UUID()))
    func freshAccessToken() async throws -> String { "test-token" }
}
@MainActor struct FitFightAPI {
    static var profiles: [CheckedContinuation<SharedProfile, Error>] = []
    static var histories: [CheckedContinuation<ProfileHistoryPage, Error>] = []
    static var sharedHistoryRequests: [Bool] = []
    static var cursors: [UUID?] = []
    func sharedProfile(userID: UUID, preview: String?, accessToken: String) async throws -> SharedProfile {
        try await withCheckedThrowingContinuation { Self.profiles.append($0) }
    }
    func profileHistory(userID: UUID, shared: Bool, cursor: UUID? = nil, accessToken: String) async throws -> ProfileHistoryPage {
        Self.sharedHistoryRequests.append(shared)
        Self.cursors.append(cursor)
        return try await withCheckedThrowingContinuation { Self.histories.append($0) }
    }
}

@main struct ProfileScreenStoreTests {
    @MainActor static func until(_ condition: () -> Bool) async {
        for _ in 0..<10_000 {
            if condition() { return }
            await Task.yield()
        }
        preconditionFailure("Timed out waiting for suspended request")
    }

    @MainActor static func main() async throws {
        let fixtures = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let decoder = JSONDecoder()
        let shared = try decoder.decode(SharedProfile.self, from: Data(contentsOf: fixtures.appendingPathComponent("shared-profile.json")))
        let privateProfile = try decoder.decode(SharedProfile.self, from: Data(contentsOf: fixtures.appendingPathComponent("shared-profile-private.json")))
        let history = try decoder.decode(ProfileHistoryPage.self, from: Data(contentsOf: fixtures.appendingPathComponent("profile-history.json")))
        let withStatistics = try decoder.decode(SharedProfile.self, from: Data(contentsOf: fixtures.appendingPathComponent("shared-profile-statistics.json")))
        precondition(shared.stepStatistics == nil && privateProfile.stepStatistics == nil, "Older responses remain decodable")
        precondition(withStatistics.stepStatistics?.bestDay?.steps == 9_000)
        precondition(withStatistics.stepStatistics?.week.averageSteps == 8_500)
        precondition(withStatistics.stepStatistics?.levels.last?.currentStreak == 2)
        precondition(shared.record?.played == 10 && shared.record?.winRate == 0.3)
        precondition(shared.record?.draws == 1 && shared.record?.losses == 6)
        var older = try JSONSerialization.jsonObject(with: Data(contentsOf: fixtures.appendingPathComponent("shared-profile.json"))) as! [String: Any]
        var olderRecord = older["record"] as! [String: Any]
        olderRecord["draws"] = nil
        olderRecord["losses"] = nil
        older["record"] = olderRecord
        let olderRecordProfile = try decoder.decode(SharedProfile.self, from: JSONSerialization.data(withJSONObject: older))
        precondition(olderRecordProfile.record?.wins == 3 && olderRecordProfile.record?.draws == nil && olderRecordProfile.record?.losses == nil,
                     "Backends deployed before draws and losses remain decodable")
        let cached = try decoder.decode(SharedProfile.self, from: JSONEncoder().encode(withStatistics))
        precondition(cached == withStatistics, "The cached own Profile reads back unchanged")
        precondition(shared.companionName == nil && shared.companionLine == nil, "Profiles without companion names remain decodable")
        older["companion_name"] = "Sir Waddles"
        older["companion_line"] = "Slow start. Strong finish."
        let named = try decoder.decode(SharedProfile.self, from: JSONSerialization.data(withJSONObject: older))
        precondition(named.companionName == "Sir Waddles" && named.companionLine == "Slow start. Strong finish.")
        let cachedNamed = try decoder.decode(SharedProfile.self, from: JSONEncoder().encode(named))
        precondition(cachedNamed == named, "The cached own Profile keeps the companion name and line")
        precondition(privateProfile.record == nil && privateProfile.activity == nil)
        precondition(history.results[0].fightId == nil && history.results[0].name == nil)
        let suggestions = try decoder.decode(FriendSuggestionList.self, from: Data(contentsOf: fixtures.appendingPathComponent("friend-suggestions.json")))
        precondition(suggestions.people.map(\.handle) == ["maya", "leo"] && suggestions.people[1].avatarUrl == nil)
        let session = SessionStore()
        let store = ProfileScreenStore()

        let first = Task { await store.load(userID: shared.identity.userId, session: session, preview: "friend") }
        await until { FitFightAPI.profiles.count == 1 }
        let second = Task { await store.load(userID: privateProfile.identity.userId, session: session, preview: "stranger") }
        await until { FitFightAPI.profiles.count == 2 }
        FitFightAPI.profiles.removeLast().resume(returning: privateProfile)
        await second.value
        FitFightAPI.profiles.removeFirst().resume(returning: withStatistics)
        await first.value
        precondition(store.profile == privateProfile, "Late private data cannot replace a newer response")

        let load = Task { await store.load(userID: shared.identity.userId, session: session) }
        await until { FitFightAPI.profiles.count == 1 }
        precondition(store.profile == nil && store.history.isEmpty)
        FitFightAPI.profiles.removeFirst().resume(returning: withStatistics)
        await until { FitFightAPI.histories.count == 1 }
        precondition(FitFightAPI.sharedHistoryRequests.last == true, "Another person's Profile shows Fights together even when their full record is public")
        FitFightAPI.histories.removeFirst().resume(returning: history)
        await load.value
        precondition(store.history.count == 1 && store.nextCursor != nil)
        let more = Task { await store.loadMore(userID: shared.identity.userId, session: session) }
        await until { FitFightAPI.histories.count == 1 }
        precondition(FitFightAPI.sharedHistoryRequests.last == true, "Pagination keeps the shared Fight filter")
        FitFightAPI.histories.removeFirst().resume(throwing: URLError(.userAuthenticationRequired))
        await more.value
        precondition(store.profile == withStatistics && store.history.count == 1 && store.nextCursor != nil && store.error != nil,
                     "A failed page keeps the loaded Profile and cursor so Load more can retry")
        let retry = Task { await store.loadMore(userID: shared.identity.userId, session: session) }
        await until { FitFightAPI.histories.count == 1 }
        FitFightAPI.histories.removeFirst().resume(returning: history)
        await retry.value
        precondition(store.history.count == 2 && store.error == nil, "Retrying Load more appends the page and clears the error")
        struct Refused: Error {}
        let refused = Task { await store.loadMore(userID: shared.identity.userId, session: session) }
        await until { FitFightAPI.histories.count == 1 }
        FitFightAPI.histories.removeFirst().resume(throwing: Refused())
        await refused.value
        precondition(store.profile == nil && store.history.isEmpty && store.error != nil,
                     "A refused page (blocked, deleted, invalid cursor) hides the Profile")

        let own = Task { await store.load(userID: session.authSession!.user.id, session: session) }
        await until { FitFightAPI.profiles.count == 1 }
        FitFightAPI.profiles.removeFirst().resume(returning: shared)
        await until { FitFightAPI.histories.count == 1 }
        precondition(FitFightAPI.sharedHistoryRequests.last == false, "Your own Profile keeps your full result history")
        FitFightAPI.histories.removeFirst().resume(returning: history)
        await own.value

        let accountID = session.authSession!.user.id
        let silver = ProfileHistoryRow(
            id: UUID(), fightId: UUID(), name: "Group", startsAt: "2026-09-01T00:00:00Z", endsAt: "2026-09-08T00:00:00Z",
            category: "private", result: "loss", placement: 2, fieldSize: 4, counted: true, complete: true,
            viewerPlacement: nil, headToHead: nil
        )
        let cancelled = ProfileHistoryRow(
            id: UUID(), fightId: nil, name: nil, startsAt: silver.startsAt, endsAt: silver.endsAt,
            category: "private", result: "cancelled", placement: 1, fieldSize: 4, counted: false, complete: nil,
            viewerPlacement: nil, headToHead: nil
        )
        let wall = Task { try await ProfileScreenStore.medalHistory(userID: accountID, session: session) }
        await until { FitFightAPI.histories.count == 1 }
        precondition(FitFightAPI.cursors.last! == nil)
        FitFightAPI.histories.removeFirst().resume(returning: history)
        await until { FitFightAPI.histories.count == 1 }
        precondition(FitFightAPI.cursors.last! == history.nextCursor, "Continue after a page with no medals")
        precondition(FitFightAPI.sharedHistoryRequests.suffix(2).allSatisfy { !$0 })
        FitFightAPI.histories.removeFirst().resume(returning: ProfileHistoryPage(results: [silver, cancelled], nextCursor: nil))
        let all = try await wall.value
        precondition(all.played == 2 && all.podiums == [silver], "Every counted result contributes to played")

        let interrupted = Task { try await ProfileScreenStore.medalHistory(userID: accountID, session: session) }
        await until { FitFightAPI.histories.count == 1 }
        FitFightAPI.histories.removeFirst().resume(returning: history)
        await until { FitFightAPI.histories.count == 1 }
        FitFightAPI.histories.removeFirst().resume(throwing: URLError(.notConnectedToInternet))
        do {
            _ = try await interrupted.value
            preconditionFailure("An interrupted page must not publish incomplete totals")
        } catch let error as URLError { precondition(error.code == .notConnectedToInternet) }

        let oldWall = Task { try await ProfileScreenStore.medalHistory(userID: accountID, session: session) }
        await until { FitFightAPI.histories.count == 1 }
        let accountSwitch = Task { await store.load(userID: shared.identity.userId, session: session, preview: "friend") }
        await until { FitFightAPI.profiles.count == 1 }
        session.authSession = TestSession(user: TestUser(id: UUID()))
        store.clear()
        FitFightAPI.histories.removeFirst().resume(returning: ProfileHistoryPage(results: [silver], nextCursor: nil))
        do {
            _ = try await oldWall.value
            preconditionFailure("Do not show medals from a previous account")
        } catch is CancellationError {}
        FitFightAPI.profiles.removeFirst().resume(returning: shared)
        await accountSwitch.value
        precondition(store.profile == nil && !store.loading)
        print("Profile state, redaction, response order, medal pagination, retries and account isolation passed")
    }
}
