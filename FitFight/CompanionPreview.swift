import Foundation
import SwiftUI

enum CompanionPreview {
    static let isEnabled: Bool = {
        #if DEBUG && targetEnvironment(simulator)
        ProcessInfo.processInfo.arguments.contains("--companion-preview")
            || ProcessInfo.processInfo.environment["FF_COMPANION_PREVIEW"] == "1"
        #else
        false
        #endif
    }()

    static var writeUnavailable: String {
        String(appLocalized: "Preview only. No fight, post, account or Health data is changed.")
    }

    /// Alex's fixture account, so You and profiles load sample data in the preview.
    static var youID: UUID? { isEnabled ? UUID(uuidString: "C0000000-0000-4000-8000-000000000001") : nil }

    struct WriteUnavailable: LocalizedError {
        var errorDescription: String? { CompanionPreview.writeUnavailable }
    }
}

#if DEBUG && targetEnvironment(simulator)
extension CompanionPreview {
    /// The same sample people and companions as the fitfight.app phone, so App Store screenshots match the website.
    static let people = [
        Person(id: "C0000000-0000-4000-8000-000000000001", name: "Alex", handle: "@alex", initials: "AL", isYou: true),
        Person(id: "C0000000-0000-4000-8000-000000000002", name: "Leo", handle: "@leo", initials: "LE"),
        Person(id: "C0000000-0000-4000-8000-000000000003", name: "Nina", handle: "@nina", initials: "NI"),
        Person(id: "C0000000-0000-4000-8000-000000000004", name: "Sam", handle: "@sam", initials: "SA"),
        Person(id: "C0000000-0000-4000-8000-000000000005", name: "Theo", handle: "@theo", initials: "TH"),
    ]
    static let animals: [String: StockCompanion] = Dictionary(uniqueKeysWithValues:
        zip(people, [StockCompanion.limitedTiger, .limitedSilverback, .limitedCapybara, .limitedHedgehog, .limitedPanda])
            .map { ($0.id.lowercased(), $1) }
    )
    static let groupID = "F0000000-0000-4000-8000-000000000001"
    static let duelID = "F0000000-0000-4000-8000-000000000002"
    static let invitationID = "F0000000-0000-4000-8000-000000000004"
    /// The Strava sample Fights, by the app mirror's ids.
    static let stravaIDs = [
        "ride": "F0000000-0000-4000-8000-0000000000A1",
        "fast5k": "F0000000-0000-4000-8000-0000000000A2",
        "minutes": "F0000000-0000-4000-8000-0000000000A3",
    ]

    enum DisplayState: String, CaseIterable, Identifiable {
        case populated, tied, solo, deferred, pending, finished, strava, empty, loading, offline
        var id: String { rawValue }
        var title: String {
            switch self {
            case .populated: String(appLocalized: "Populated")
            case .strava: "Strava"
            case .tied: String(appLocalized: "Tied")
            case .solo: String(appLocalized: "Solo")
            case .deferred: String(appLocalized: "Next round")
            case .pending: String(appLocalized: "Pending final sync")
            case .finished: String(appLocalized: "Finished")
            case .empty: String(appLocalized: "Empty")
            case .loading: String(appLocalized: "Loading")
            case .offline: String(appLocalized: "Cached / offline")
            }
        }
    }

    /// Uses the existing native fixture shape, with consistent UUIDs and exact windows.
    @MainActor
    static func model(state: DisplayState = .populated) -> AppModel {
        let model = AppModel(preview: ())
        let template = model.fights[0]
        let now = Date()
        let french = Bundle.main.preferredLocalizations.first?.hasPrefix("fr") == true
        model.you = people[0]
        let dayKey = DateFormatter()
        dayKey.dateFormat = "yyyy-MM-dd"

        func fight(_ index: Int, name: String, code: String, totals: [Double], cast: [Person], length: Int, hoursLeft: Int) -> Fight {
            var fight = template
            fight.id = "F0000000-0000-4000-8000-\(String(format: "%012d", index))"
            fight.name = name
            fight.joinCode = code
            fight.lengthDays = length
            fight.windowEnd = now.addingTimeInterval(Double(hoursLeft) * 3_600)
            fight.windowStart = fight.windowEnd.addingTimeInterval(-Double(length) * 86_400)
            fight.daysLeft = max(0, hoursLeft / 24)
            fight.of = cast.count
            fight.standings = zip(cast, totals).enumerated().map { index, entry in
                Standing(person: entry.0, score: entry.1,
                         lastSyncedAt: now.addingTimeInterval(-Double(index + 1) * 300),
                         rank: 1 + totals.filter { $0 > entry.1 }.count)
            }.sorted { $0.score > $1.score }
            fight.rank = fight.standings.first { $0.person.isYou }?.rank ?? 0
            let gap = (totals.first ?? 0) - (totals.dropFirst().max() ?? 0)
            fight.kickerEmphasis = "\(gap >= 0 ? "+" : "−")\(abs(gap).formatted(.number.precision(.fractionLength(0))))"
            fight.listSubtitle = fight.timeLeftLabel
            fight.actionText = french ? "Acheter les croissants" : "Buy the croissants"
            let dayCount = min(length, max(1, length - hoursLeft / 24))
            let weights = (0..<dayCount).map { [0.8, 1.1, 1.3, 0.9][$0 % 4] }
            let weightTotal = weights.reduce(0, +)
            fight.days = (0..<dayCount).map { day in
                let previousWeight = weights.prefix(day).reduce(0, +)
                return FightDay(label: String(appLocalized: "companion.day", defaultValue: "Day \(day + 1)"),
                         scores: zip(cast, totals).map { person, total in
                    DayScore(person: person, value:
                        (total * (previousWeight + weights[day]) / weightTotal).rounded()
                        - (total * previousWeight / weightTotal).rounded())
                }, day: dayKey.string(from: fight.windowStart.addingTimeInterval(Double(day) * 86_400)))
            }
            return fight
        }

        var group = fight(1, name: french ? "Accélère le pas" : "Step it Up", code: "K7M2",
                          totals: [28_430, 25_590, 22_340, 20_840], cast: Array(people.prefix(4)), length: 7, hoursLeft: 54)
        group.recurring = true
        group.seriesId = "A0000000-0000-4000-8000-000000000001"
        group.inviter = people[0]
        var duel = fight(2, name: french ? "Duel de colocs" : "Roommate Rumble", code: "H8P4",
                         totals: [18_420, 19_680], cast: [people[0], people[4]], length: 7, hoursLeft: 124)
        duel.actionText = french ? "Prend les escaliers toute la semaine" : "Takes the stairs all next week"
        var weekend = fight(3, name: french ? "La guerre des pas" : "Walk Wars", code: "R3V6",
                            totals: [12_680, 11_820, 11_240, 10_740], cast: [people[0], people[2], people[1], people[3]], length: 3, hoursLeft: 32)
        weekend.actionText = french ? "Organise la prochaine balade du dimanche" : "Plans our next Sunday walk"
        var showdown = fight(11, name: french ? "Le match du bureau" : "Office Showdown", code: "D6N3",
                           totals: [84_960, 85_390, 79_120], cast: [people[0], people[3], people[4]], length: 14, hoursLeft: 100)
        showdown.actionText = french ? "Apporte les donuts vendredi" : "Brings donuts on Friday"
        var invite = fight(4, name: french ? "Le club du petit-déjeuner" : "The breakfast club", code: "B4K9",
                           totals: [0, 0], cast: [people[0], people[3]], length: 3, hoursLeft: 60)
        invite.status = .invited
        invite.inviter = people[3]
        invite.invitePitch = String(appLocalized: "companion.invitation", defaultValue: "\(people[3].name) invited you")
        invite.standings[0].invited = true
        invite.recurring = true
        invite.offersJoinNext = true
        invite.listSubtitle = String(appLocalized: "3-day Steps fight")
        var finished = fight(5, name: french ? "Le café est pour toi" : "Coffee is on you", code: "C9F2",
                             totals: [24_100, 21_900], cast: [people[0], people[4]], length: 3, hoursLeft: -96)
        finished.status = .finished
        finished.serverState = "final"
        finished.standings = finished.standings.map { var row = $0; row.finalStepsComplete = true; return row }
        // Five finished rounds won by Alex, so the live round shows a trophy ×5.
        let history = (1...5).map { round in
            var history = group
            history.id = "F0000000-0000-4000-8000-\(String(format: "%012d", 5 + round))"
            history.windowEnd = group.windowStart.addingTimeInterval(-Double(round - 1) * 7 * 86_400)
            history.windowStart = history.windowEnd.addingTimeInterval(-7 * 86_400)
            history.status = .finished
            history.serverState = "final"
            history.days = history.days.enumerated().map { index, day in
                var day = day
                day.day = dayKey.string(from: history.windowStart.addingTimeInterval(Double(index) * 86_400))
                return day
            }
            history.standings = history.standings.map { var row = $0; row.finalStepsComplete = true; return row }
            return history
        }

        switch state {
        case .populated, .offline:
            model.fights = [group, duel, weekend, showdown, invite, finished] + history
        case .empty, .loading:
            model.fights = []
        case .tied:
            duel.standings = duel.standings.map { var row = $0; row.score = 18_420; row.rank = 1; return row }
            duel.rank = 1
            duel.kickerEmphasis = String(appLocalized: "Tied")
            model.fights = [duel]
        case .solo:
            duel.standings = duel.standings.filter { $0.person.isYou }
            duel.rank = 1
            duel.of = 1
            model.fights = [duel]
        case .deferred:
            group.standings = group.standings.map { var row = $0; row.deferred = row.person.isYou; return row }
            model.fights = [group] + history
        case .pending:
            duel.status = .pending
            duel.serverState = "awaiting_final_sync"
            duel.windowEnd = now.addingTimeInterval(-3_600)
            duel.windowStart = duel.windowEnd.addingTimeInterval(-7 * 86_400)
            duel.graceEndsAt = now.addingTimeInterval(23 * 3_600)
            duel.kickerEmphasis = String(appLocalized: "Pending final sync")
            duel.listSubtitle = String(appLocalized: "Pending final sync")
            duel.standings = duel.standings.map { var row = $0; row.finalStepsComplete = !row.person.isYou; return row }
            model.fights = [duel]
        case .finished:
            model.fights = [finished]
        case .strava:
            model.fights = stravaFights() + [group]
        }
        return model
    }

    /// October Ride, October Minutes and Fastest 5k for the same sample people, as the app mirror
    /// shows them: Leo rides with a Garmin, Sam stopped sharing, and Theo is not in the Strava test.
    @MainActor
    static func stravaFights(now: Date = Date()) -> [Fight] {
        let french = Bundle.main.preferredLocalizations.first?.hasPrefix("fr") == true
        let (alex, leo, nina, sam) = (people[0], people[1], people[2], people[3])
        let dayKey = DateFormatter()
        dayKey.dateFormat = "yyyy-MM-dd"

        /// `values` are each person's checkpoints, cumulative or best so far; nil means no value.
        func strava(_ shot: String, name: String, metric choice: FightMetricChoice, length: Int, hoursLeft: Int,
                    rows: [(person: Person, values: [Double]?, state: String)], garmin: Bool) -> Fight {
            var metric = choice.metric
            metric.sportTypes = choice.sportGroup == "rides"
                ? ["Ride", "GravelRide", "MountainBikeRide", "VirtualRide", "Velomobile", "Handcycle"] : nil
            metric.garminData = garmin
            let end = now.addingTimeInterval(Double(hoursLeft) * 3_600)
            let start = end.addingTimeInterval(-Double(length) * 86_400)
            let shown = rows.filter { $0.state == "shown" && $0.values?.last != nil }
            let final = hoursLeft < 0
            let standings = rows.map { row -> Standing in
                let value = row.values?.last
                let better = shown.filter { other in
                    guard let theirs = other.values?.last, let value else { return false }
                    return metric.lowerWins ? theirs < value : theirs > value
                }
                return Standing(
                    person: row.person, score: value ?? 0,
                    lastSyncedAt: row.state == "shown" ? now.addingTimeInterval(-600) : nil,
                    rank: row.state == "shown" && value != nil ? better.count + 1 : nil,
                    valueState: row.state, noValue: value == nil ? true : nil
                )
            }.sorted { lhs, rhs in
                if lhs.showsValue != rhs.showsValue { return lhs.showsValue }
                return metric.lowerWins ? lhs.score < rhs.score : lhs.score > rhs.score
            }
            let dayCount = shown.map { $0.values?.count ?? 0 }.max() ?? 0
            var fight = Fight(
                id: stravaIDs[shot] ?? shot, name: name, metric: metric, lengthDays: length,
                daysLeft: final ? nil : max(1, hoursLeft / 24),
                actionText: french ? "Acheter les croissants" : "Buy the croissants",
                status: final ? .finished : .live,
                rank: standings.first { $0.person.isYou }?.rank ?? 0, of: rows.count,
                kickerEmphasis: "", listSubtitle: "", inviter: alex, standings: standings,
                windowStart: start, windowEnd: end, graceEndsAt: end.addingTimeInterval(86_400),
                serverState: final ? "final" : "live", seriesId: nil, recurring: false, visibility: "invite_only",
                timeZone: "Europe/Paris"
            )
            fight.days = (0..<dayCount).map { day in
                FightDay(
                    label: String(appLocalized: "companion.day", defaultValue: "Day \(day + 1)"),
                    scores: shown.map { row in
                        let values = row.values ?? []
                        let value = values[min(day, values.count - 1)]
                        let previous = day > 0 ? values[min(day - 1, values.count - 1)] : 0
                        return DayScore(person: row.person, value: metric.isBestSoFar ? value : value - previous)
                    },
                    day: dayKey.string(from: start.addingTimeInterval(Double(day) * 86_400))
                )
            }
            let you = standings.first { $0.person.isYou }
            let rival = standings.first { !$0.person.isYou && $0.showsValue }
            if final {
                fight.endedLabel = String(appLocalized: "fight.ended-on", defaultValue: "Ended \(Fight.deadlineStamp(end))")
                fight.kickerEmphasis = AppModel.ordinal(fight.rank)
                fight.listSubtitle = fight.endedLabel ?? ""
            } else if let you, let rival {
                fight.kickerEmphasis = metric.format(abs(you.score - rival.score))
                fight.listSubtitle = fight.timeLeftLabel
            }
            return fight
        }

        let ride = strava(
            "ride", name: french ? "Sortie d’octobre" : "October Ride",
            metric: FightMetricChoice(source: "strava", key: .distance, aggregation: "total", sportGroup: "rides"),
            length: 7, hoursLeft: 82,
            rows: [
                (alex, [42_000, 98_500, 140_200, 180_100], "shown"),
                (leo, [61_000, 61_000, 122_400, 212_400], "shown"),
                (nina, [0, 35_100, 35_100, 96_300], "shown"),
                (sam, nil, "not_sharing"),
            ],
            garmin: true
        )
        let minutes = strava(
            "minutes", name: french ? "Minutes d’octobre" : "October Minutes",
            metric: FightMetricChoice(source: "strava", key: .movingTime, aggregation: "total", sportGroup: "all"),
            length: 14, hoursLeft: 200,
            rows: [
                (alex, [3_600, 9_000, 15_300, 24_000], "shown"),
                (leo, [5_400, 12_600, 19_800, 28_500], "shown"),
                (nina, [2_700, 6_300, 11_700, 18_600], "shown"),
                (sam, [1_800, 5_400, 9_000, 12_000], "shown"),
            ],
            garmin: true
        )
        let fast5k = strava(
            "fast5k", name: french ? "5 km le plus rapide" : "Fastest 5k",
            metric: FightMetricChoice(source: "strava", key: .bestEffort, aggregation: "fastest", sportGroup: "runs", effortDistance: "5k"),
            length: 7, hoursLeft: -48,
            rows: [
                (alex, [1_560, 1_560, 1_499], "shown"),
                (leo, [1_388, 1_388, 1_388], "shown"),
                (nina, nil, "shown"),
            ],
            garmin: false
        )
        return [ride, minutes, fast5k]
    }

    @MainActor
    static func posts(fightID: UUID? = nil) -> [FitFightFightPost] {
        let french = Bundle.main.preferredLocalizations.first?.hasPrefix("fr") == true
        let preview = model()
        // The website's sample posts: Leo on the group fight, Nina on the weekend fight, Sam to everyone.
        let authors = [people[1], people[2], people[3]]
        let postFightIDs: [UUID?] = [fightID ?? UUID(uuidString: groupID)!, fightID ?? UUID(uuidString: "F0000000-0000-4000-8000-000000000003")!, fightID]
        let bodies = french
            ? ["Neuf étages d’escaliers à midi. Profitez de votre avance tant qu’elle dure.", "Boucle du dimanche bouclée. 14 210 pas et zéro regret.", "Marché jusqu’à la boulangerie. Marché au retour. Mangé les preuves."]
            : ["Nine floors of stairs at lunch. Enjoy the lead while it lasts.", "Sunday loop done. 14,210 steps and zero regrets.", "Walked to the bakery. Walked back. Ate the evidence."]
        let reactions: [[FitFightFightPost.Reaction]] = [
            [.init(emoji: "🔥", count: 4, mine: true), .init(emoji: "😂", count: 2, mine: false)],
            [.init(emoji: "👏", count: 5, mine: false)],
            [.init(emoji: "😂", count: 6, mine: false), .init(emoji: "🥐", count: 3, mine: false)],
        ]
        let minutesAgo = [12, 60, 180]
        return authors.enumerated().map { index, person in
            let postFightID = postFightIDs[index]
            let fightName = postFightID.flatMap { preview.fight(id: $0.uuidString)?.listTitle } ?? ""
            return FitFightFightPost(
                id: UUID(uuidString: "D0000000-0000-4000-8000-\(String(format: "%012d", index + 1))")!,
                audience: postFightID == nil ? "main" : "fight", fightId: postFightID,
                fightName: fightName,
                body: bodies[index], createdAt: Date().addingTimeInterval(-Double(minutesAgo[index]) * 60).ISO8601Format(),
                author: .init(userId: UUID(uuidString: person.id)!, handle: String(person.handle.dropFirst()), displayName: person.name, avatar: nil),
                media: [], tags: [], reactions: reactions[index],
                commentCount: index == 0 ? 2 : 0, mine: person.isYou,
                broadcast: postFightID == nil, channels: postFightID.map { [FitFightFightPost.Channel(fightId: $0, name: fightName)] } ?? []
            )
        }
    }

    static func comments(postID: UUID) -> [FitFightFightPostComment] {
        let firstID = UUID(uuidString: "E0000000-0000-4000-8000-000000000001")!
        let bodies = Bundle.main.preferredLocalizations.first?.hasPrefix("fr") == true
            ? ["Profitez-en. Ce soir, je rentre par le chemin le plus long.", "L’ascenseur ne compte pas."]
            : ["Enjoy it. I’m taking the long way home tonight.", "The elevator doesn’t count."]
        return [people[0], people[1]].enumerated().map { index, person in
            FitFightFightPostComment(
                id: index == 0 ? firstID : UUID(uuidString: "E0000000-0000-4000-8000-000000000002")!,
                postId: postID, parentId: index == 0 ? nil : firstID,
                body: bodies[index],
                createdAt: Date().addingTimeInterval(-600).ISO8601Format(),
                author: .init(userId: UUID(uuidString: person.id)!, handle: String(person.handle.dropFirst()), displayName: person.name, avatar: nil),
                mine: person.isYou, likeCount: index == 0 ? 2 : 1, likedByMe: index == 1
            )
        }
    }
}

struct CompanionPreviewControls: View {
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var feed: FeedStore
    @EnvironmentObject private var steps: HealthKitStepsStore
    @EnvironmentObject private var themeStore: ThemeStore
    @Environment(\.ffTheme) private var theme
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        FFScreen(clearance: false) {
            FFScreenTitle(title: String(appLocalized: "Companion preview"), subtitle: CompanionPreview.writeUnavailable)
            FFSection(title: String(appLocalized: "Display state")) {
                ForEach(CompanionPreview.DisplayState.allCases) { state in
                    FFButton(title: state.title, kind: .secondary, fullWidth: true) {
                        model.showCompanionPreviewState(state)
                        feed.posts = state == .empty || state == .loading ? [] : CompanionPreview.posts()
                        feed.isLoading = state == .loading
                        steps.setCompanionPreviewStatus(state == .empty ? .empty : state == .loading ? .reading : .steps(count: 8_432))
                        dismiss()
                    }
                }
            }
            FFSection(title: String(appLocalized: "Look")) {
                ForEach(Mode.allCases) { mode in
                    FFButton(title: mode.label, kind: .secondary, fullWidth: true) { themeStore.mode = mode }
                }
            }
            FFButton(title: String(appLocalized: "Close"), kind: .ghost, fullWidth: true) { dismiss() }
        }
    }
}
#endif

#if DEBUG && targetEnvironment(simulator)
extension CompanionPreview {
    /// 31 days of sample Steps and workout minutes, oldest first.
    static let sampleSteps: [Double] = [6_210, 9_480, 4_120, 8_760, 12_300, 7_050, 5_430, 10_900, 8_120, 3_980, 7_760, 11_450, 9_020, 6_640, 18_420, 8_310, 5_870, 9_940, 7_220, 13_150, 6_980, 8_450, 10_260, 4_760, 9_310, 12_880, 8_050, 7_430, 11_020, 9_870, 8_432]
    static let sampleWorkouts: [(String, String, [Double])] = [
        (String(appLocalized: "Run"), "figure.run", (0..<31).map { [3, 10, 17, 24, 29].contains($0) ? 32 + Double($0 % 4) * 6 : 0 }),
        (String(appLocalized: "Bike"), "bicycle", (0..<31).map { [5, 12, 19, 26].contains($0) ? 55 + Double($0 % 3) * 10 : 0 }),
        (String(appLocalized: "Swim"), "figure.pool.swim", (0..<31).map { [8, 22].contains($0) ? 30 : 0 }),
    ]

    /// Everyone but you, as friends.
    static let friendIdentities: [SharedProfileIdentity] = people.dropFirst().compactMap { person in
        let json = #"{"user_id": "\#(person.id)", "handle": "\#(person.handle.dropFirst())", "display_name": "\#(person.name)", "companion_id": "\#(animals[person.id.lowercased()]?.rawValue ?? "goat")", "avatar_url": null}"#
        return try? JSONDecoder().decode(SharedProfileIdentity.self, from: Data(json.utf8))
    }

    /// 18 finished fights, newest first: 12 won, 5 lost (one a group 2nd place) and 1 draw.
    static let sampleHistory: [ProfileHistoryRow] = {
        let names = ["Coffee run", "Weekend walkers", "Lunch laps", "No lift, no mercy", "The long way home", "The croissant run", "Park loops", "August challenge", "Sunrise club", "Heatwave", "Stair wars", "Bakery dash", "Commute clash", "Office stairs", "Beach week", "Rooftop run", "Hill repeats", "First blood"]
        let results = ["win", "loss", "draw", "loss", "win", "win", "win", "win", "loss", "win", "win", "win", "loss", "win", "loss", "win", "win", "win"]
        let rows = names.indices.map { i in
            """
            {"id": "\(UUID().uuidString)", "fight_id": null, "name": "\(names[i])", "starts_at": "2026-09-\(String(format: "%02d", max(1, 18 - i)))T00:00:00Z",
             "ends_at": "2026-09-\(String(format: "%02d", max(1, 18 - i)))T00:00:00Z", "category": "private", "result": "\(results[i])",
             "placement": \(results[i] == "win" ? "1" : results[i] == "draw" ? "1" : "2"), "field_size": 2, "counted": true, "complete": true}
            """
        }
        return (try? JSONDecoder().decode([ProfileHistoryRow].self, from: Data("[\(rows.joined(separator: ","))]".utf8))) ?? []
    }()

    /// A shared profile for any fixture person: statistics for everyone, a one-on-one record for friends.
    static func profile(userID: UUID) -> SharedProfile? {
        guard let index = people.firstIndex(where: { $0.id.lowercased() == userID.uuidString.lowercased() }) else { return nil }
        let person = people[index]
        let isYou = index == 0
        let records = [(5, 1, 1), (2, 3, 0), (1, 0, 0), (3, 2, 1)]
        let (wins, losses, draws) = records[(index + 3) % records.count]
        let steps = isYou ? sampleSteps : sampleSteps.map { $0 * (0.8 + Double(index) * 0.07) }
        let average = steps.reduce(0, +) / Double(steps.count)
        let json = """
        {
            "identity": {"user_id": "\(userID.uuidString)", "handle": "\(person.handle.dropFirst())", "display_name": "\(person.name)", "companion_id": "\(animals[person.id.lowercased()]?.rawValue ?? "goat")", "avatar_url": null},
            "access": "\(isYou ? "owner" : "friend")", "competitive": true, "friendship": "\(isYou ? "self" : "friends")",
            "record": {"played": 18, "wins": 12, "draws": 1, "losses": 5, "win_rate": 0.67, "categories": {}, "excluded": 0},
            "rivalry": \(isYou ? "null" : "{\"wins\": \(wins), \"losses\": \(losses), \"draws\": \(draws), \"rematch\": null}"),
            "activity": null,
            "step_statistics": {"scope_days": null, "from": null, "through": "2026-09-24", "time_zone": "Europe/Paris", "recorded_days": 31, "unknown_days": 0,
                "total_steps": \(steps.reduce(0, +)), "average_steps": \(average), "best_day": {"day": "2026-09-08", "steps": \(steps.max() ?? 0)},
                "week": {"starts_on": "2026-09-21", "elapsed_days": 4, "recorded_days": 4, "total_steps": \(steps.suffix(4).reduce(0, +)), "average_steps": \(steps.suffix(4).reduce(0, +) / 4)},
                "levels": []},
            "view_measurement_enabled": false
        }
        """
        return try? JSONDecoder().decode(SharedProfile.self, from: Data(json.utf8))
    }
}
#endif

#if DEBUG && targetEnvironment(simulator)
/// The character creation screen in one state, from `FF_CHARACTER`: describe, checking, review, portraits, choosing, poses or done.
extension CompanionPreview {
    static var characterState: String? { isEnabled ? ProcessInfo.processInfo.environment["FF_CHARACTER"] : nil }

    static let characterPromptCheck = CharacterPromptCheck(
        note: "What colour is the hat? A colour or two makes the portraits closer to what you imagine.",
        variations: [
            "A cowboy pig with a chunky tan hat, a shiny silver sheriff star on a red vest and a confident grin.",
            "A cowboy pig with a wide black hat, a blue bandana and a lasso over one shoulder, looking determined.",
            "A tiny cowboy pig in huge boots and a sand-coloured hat, with a gold sheriff star and rosy cheeks.",
        ]
    )

    static func characterSnapshot(_ state: String) -> CustomCharacterStoreSnapshot? {
        // The public repo's sample portrait, so the Simulator loads a real image.
        let pig = "\"https://raw.githubusercontent.com/slooowshutter/FitFight/develop/FitFight/Assets.xcassets/CharacterIdea-pig.imageset/image.png\""
        func candidate(_ slot: Int, _ status: String) -> String {
            #"{"id":"44444444-4444-4444-8444-44444444444\#(slot)","slot":\#(slot),"status":"\#(status)","image_url":\#(status == "completed" ? pig : "null"),"selected":false}"#
        }
        let suggestions = #"[{"name":"Sheriff Snout","line":"Rounds up steps before breakfast."},{"name":"Hambone","line":"Slow draw. Fast feet."},{"name":"Dusty","line":"Leaves a dust cloud on every walk."},{"name":"Boots","line":"Born to walk the frontier."}]"#
        let character: String? = switch state {
        case "portraits":
            #"{"phase":"portraits","status":"generating","stage":"portrait","portrait_url":null,"candidates":[\#(candidate(1, "completed")),\#(candidate(2, "pending")),\#(candidate(3, "pending"))],"suggestions":[]}"#
        case "choosing":
            #"{"phase":"choosing","status":"generating","stage":"portrait","portrait_url":null,"candidates":[\#(candidate(1, "completed")),\#(candidate(2, "completed")),\#(candidate(3, "completed"))],"suggestions":[]}"#
        case "poses":
            #"{"phase":"poses","status":"generating","stage":"fitness","portrait_url":\#(pig),"candidates":[\#(candidate(1, "completed"))],"suggestions":\#(suggestions),"more_suggestions_left":2}"#
        case "done":
            #"{"phase":"complete","status":"complete","stage":"fitness","portrait_url":\#(pig),"candidates":[\#(candidate(1, "completed"))],"suggestions":\#(suggestions),"more_suggestions_left":2}"#
        default: nil
        }
        let characters = character.map {
            "[" + $0.replacingOccurrences(of: "{\"phase\"", with: #"{"id":"22222222-2222-4222-8222-222222222222","description":"A cowboy pig with a big hat and a sheriff star.","request_id":"33333333-3333-4333-8333-333333333333","poll_after_seconds":3,"phase""#) + "]"
        } ?? "[]"
        let json = #"{"app_account_token":"11111111-1111-4111-8111-111111111111","environment":"Sandbox","purchases_enabled":true,"product_id":"com.fitfight.mvp.custom_character","free_characters":0,"characters":\#(characters)}"#
        return try? JSONDecoder().decode(CustomCharacterStoreSnapshot.self, from: Data(json.utf8))
    }
}
#endif
