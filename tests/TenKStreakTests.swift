import Foundation

// SAVED_STEPS
struct TestUser { let id: UUID }
struct TestSession { let user: TestUser }
@MainActor final class SessionStore {
    var authSession: TestSession? = TestSession(user: TestUser(id: UUID()))
    func freshAccessToken() async throws -> String { "test-token" }
}
@MainActor final class AppModel {
    func waitForRefresh() async {}
}
@MainActor struct FitFightAPI {
    static var profiles: [CheckedContinuation<SharedProfile, Error>] = []
    func sharedProfile(userID: UUID, accessToken: String) async throws -> SharedProfile {
        try await withCheckedThrowingContinuation { Self.profiles.append($0) }
    }
}
enum YouView {
    // PROFILE_CACHE_PREFIX
}
enum TenKStreakDrawer {
    // STREAK_COUNT
}

/// The flame next to Fights, with its real `load` from FitFight/TenKStreak.swift.
@MainActor final class TenKStreakBadge {
    let model = AppModel()
    let session = SessionStore()
    let staticRender = false
    var streak: ProfileTenKStreak?
    func appear() async {
        // APPEAR
    }
    func returnToApp() async {
        // RETURN_TO_APP
    }
    // BADGE_LOAD
}

@main struct TenKStreakTests {
    @MainActor static func until(_ condition: () -> Bool) async {
        for _ in 0..<10_000 {
            if condition() { return }
            await Task.yield()
        }
        preconditionFailure("Timed out waiting for the profile request")
    }

    @MainActor static func main() async throws {
        let fixture = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: Any]
        let paris = TimeZone(identifier: "Europe/Paris")!
        func calendar(_ zone: TimeZone) -> Calendar {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = zone
            return calendar
        }
        func at(_ day: String, _ hour: Int, _ minute: Int = 0, in zone: TimeZone = paris) -> Date {
            let parts = day.split(separator: "-").map { Int($0)! }
            return calendar(zone).date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: hour, minute: minute))!
        }
        func day(_ date: Date, plus offset: Int = 0, in zone: TimeZone = paris) -> String {
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withFullDate]
            formatter.timeZone = zone
            return formatter.string(from: calendar(zone).date(byAdding: .day, value: offset, to: date)!)
        }
        /// Your own profile as the server sent it on the day after `through`, with that day's steps so far.
        func profile(through: String, current: Int, todayCounted: Bool, todaySteps: Double,
                     zone: String = "Europe/Paris", statistics: Bool = true) throws -> SharedProfile {
            let today = day(at(through, 12), plus: 1)
            var json = fixture
            json["access"] = "owner"
            json["friendship"] = "self"
            var stats = json["step_statistics"] as! [String: Any]
            stats["through"] = through
            stats["time_zone"] = zone
            json["step_statistics"] = statistics ? stats : NSNull()
            json["activity"] = ["metric": "steps", "days": 30, "values": [
                ["day": through, "steps": 12_000, "time_zone": zone, "updated_at": "\(today)T06:00:00.000Z", "finalized": true],
                ["day": today, "steps": todaySteps, "time_zone": zone, "updated_at": "\(today)T18:00:00.000Z", "finalized": false],
            ]]
            json["ten_k_streak"] = [
                "goal": 10_000, "current": current, "today_counted": todayCounted,
                "best": ["days": 9, "from": "2026-01-02", "through": "2026-01-10"],
                "recent": (1...13).reversed().map { ["day": day(at(today, 12), plus: -$0), "steps": 12_000] },
            ]
            return try JSONDecoder().decode(SharedProfile.self, from: JSONSerialization.data(withJSONObject: json))
        }

        // Alex reached 10K on 16 Oct and opened Profile that evening: "5 days, today counted".
        let reached = try profile(through: "2026-10-15", current: 5, todayCounted: true, todaySteps: 10_800)
        let nextEvening = at("2026-10-17", 18)
        let carried = reached.savedTenKStreak(now: nextEvening)
        precondition(carried?.current == 5 && carried?.todayCounted == false && carried?.best == reached.tenKStreak?.best,
                     "A copy saved yesterday after reaching 10K carries the run into today, with today still open")
        precondition(carried.map { TenKStreakDrawer.current($0, today: 11_000) } == 6,
                     "Reaching 10K today shows 6 at once, the same as the server")
        precondition(carried.map { TenKStreakDrawer.current($0, today: 800) } == 5,
                     "Not at 10K yet today keeps yesterday's run of 5")
        precondition(carried?.recent?.count == 13 && carried?.recent?.first?.day == "2026-10-04"
                     && carried?.recent?.last == ProfileStreakDay(day: "2026-10-16", steps: 10_800),
                     "The two-week strip moves on one day and ends with yesterday's steps")

        precondition(reached.savedTenKStreak(now: at("2026-10-16", 23, 30)) == reached.tenKStreak,
                     "A copy saved earlier today is used as saved")
        precondition(reached.savedTenKStreak(now: at("2026-10-17", 0, 30))?.todayCounted == false,
                     "Half past midnight in Paris (still 16 Oct in UTC) is already the next day")
        precondition(reached.savedTenKStreak(now: at("2026-10-18", 9)) == nil,
                     "A copy from two days ago may hide a missed day, so the flame waits for the server")

        let notYet = try profile(through: "2026-10-15", current: 4, todayCounted: false, todaySteps: 2_000)
        precondition(notYet.savedTenKStreak(now: at("2026-10-16", 21)) == notYet.tenKStreak,
                     "Saved today before reaching 10K: as saved")
        precondition(notYet.savedTenKStreak(now: nextEvening) == nil,
                     "Saved yesterday before reaching 10K: yesterday's end is unknown, so the flame waits for the server")

        let autumn = try profile(through: "2026-10-24", current: 3, todayCounted: true, todaySteps: 10_100)
        precondition(autumn.savedTenKStreak(now: at("2026-10-25", 23, 30)) == autumn.tenKStreak,
                     "The 25-hour day when Paris clocks go back stays one day")
        precondition(autumn.savedTenKStreak(now: at("2026-10-26", 0, 15))?.todayCounted == false,
                     "The day after the clocks go back is the next day")
        let spring = try profile(through: "2026-03-28", current: 3, todayCounted: true, todaySteps: 10_100)
        precondition(spring.savedTenKStreak(now: at("2026-03-29", 23, 30)) == spring.tenKStreak,
                     "The 23-hour day when Paris clocks go forward stays one day")
        precondition(spring.savedTenKStreak(now: at("2026-03-30", 0, 15))?.todayCounted == false,
                     "The day after the clocks go forward is the next day")

        let losAngeles = TimeZone(identifier: "America/Los_Angeles")!
        let west = try profile(through: "2026-10-15", current: 2, todayCounted: true, todaySteps: 10_500, zone: "America/Los_Angeles")
        precondition(west.savedTenKStreak(now: at("2026-10-16", 22, in: losAngeles)) == west.tenKStreak,
                     "Days follow the profile's time zone: 22:00 in Los Angeles is still 16 Oct there, though 17 Oct in UTC")
        let unknownZone = try profile(through: "2026-10-15", current: 5, todayCounted: true, todaySteps: 10_800, zone: "Mars/Olympus")
        precondition(unknownZone.savedTenKStreak(now: at("2026-10-16", 12)) == nil, "An unknown time zone waits for the server")
        let undated = try profile(through: "2026-10-15", current: 5, todayCounted: true, todaySteps: 10_800, statistics: false)
        precondition(undated.savedTenKStreak(now: at("2026-10-16", 12)) == nil, "A copy without its day waits for the server")

        // The real badge, at the real time: the copy saved yesterday shows at once, then the fresh streak replaces it and is saved.
        let badge = TenKStreakBadge()
        let userID = badge.session.authSession!.user.id
        let key = YouView.profileCachePrefix + userID.uuidString
        defer { UserDefaults.standard.removeObject(forKey: key) }
        let now = Date.now
        UserDefaults.standard.set(try JSONEncoder().encode(try profile(through: day(now, plus: -2), current: 5, todayCounted: true, todaySteps: 10_800)),
                                  forKey: key)
        let opening = Task { await badge.appear() }
        await until { FitFightAPI.profiles.count == 1 }
        let previous = SavedSteps(count: 10_800, readAt: at("2026-10-31", 23, 59), timeZone: paris)
        let midnight = at("2026-11-01", 0)
        precondition(previous.countToday(in: paris, now: midnight) == nil)
        precondition(previous.countToday(in: paris, now: previous.readAt) == 10_800)
        precondition(previous.countToday(in: TimeZone(identifier: "Asia/Tokyo")!, now: previous.readAt) == nil)
        precondition(badge.streak.map { TenKStreakDrawer.current($0, today: previous.countToday(in: paris, now: midnight)) } == 5)
        precondition(badge.streak.map { TenKStreakDrawer.current($0, today: 11_000) } == 6,
                     "At launch the flame shows yesterday's saved run plus today's 10K: 6, not 5")
        let fresh = try profile(through: day(now, plus: -1), current: 6, todayCounted: true, todaySteps: 11_000)
        FitFightAPI.profiles.removeFirst().resume(returning: fresh)
        await opening.value
        precondition(badge.streak == fresh.tenKStreak, "The fresh streak replaces the saved one")
        let saved = UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(SharedProfile.self, from: $0) }
        precondition(saved == fresh, "The flame saves the fresh profile, so the next launch starts from today's copy")

        let returning = Task { await badge.returnToApp() }
        await until { FitFightAPI.profiles.count == 1 }
        precondition(badge.streak == fresh.tenKStreak, "Coming back the same day keeps showing today's streak while it reloads")
        FitFightAPI.profiles.removeFirst().resume(throwing: URLError(.notConnectedToInternet))
        await returning.value
        precondition(badge.streak == fresh.tenKStreak, "Offline, the flame keeps today's streak")

        // The app stayed in memory since a day long gone, holding that day's streak and saved copy.
        let old = try profile(through: day(now, plus: -4), current: 5, todayCounted: true, todaySteps: 10_800)
        UserDefaults.standard.set(try JSONEncoder().encode(old), forKey: key)
        badge.streak = old.tenKStreak
        let back = Task { await badge.returnToApp() }
        await until { FitFightAPI.profiles.count == 1 }
        precondition(badge.streak == nil, "Back days later, the flame drops the streak it kept rather than show a broken one")
        FitFightAPI.profiles.removeFirst().resume(throwing: URLError(.notConnectedToInternet))
        await back.value
        precondition(badge.streak == nil, "Offline with an old copy, the flame stays hidden")
        let launch = Task { await badge.appear() }
        await until { FitFightAPI.profiles.count == 1 }
        precondition(badge.streak == nil, "Opening the app with a copy from days ago shows no flame until the server answers")
        FitFightAPI.profiles.removeFirst().resume(throwing: URLError(.notConnectedToInternet))
        await launch.value

        print("10K streak flame: saved copies carry into today only when valid, stale ones wait, fresh ones are saved")
    }
}
