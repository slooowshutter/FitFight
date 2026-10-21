import Foundation

/// A pick in New → What counts?. `allowed` mirrors the server's catalog in
/// web/lib/domain/fights/fight-metrics.ts, which checks every new Fight again.
struct FightMetricChoice: Hashable {
    var source: String
    var key: MetricKind
    var aggregation: String
    var sportGroup: String? = nil
    var effortDistance: String? = nil

    static let steps = FightMetricChoice(source: "apple_health", key: .steps, aggregation: "total")

    /// Rides, Runs, Walks and hikes, Swims and All sports show first; the rest sit under More sports.
    static let stravaGroups = ["rides", "runs", "walks_hikes", "swims", "all"]
    static let moreStravaGroups = ["ebike_rides", "water", "winter", "skating", "gym_other"]
    static let appleHealthGroups = ["rides", "runs_walks", "swims"]
    static let effortDistances = ["1k", "1mile", "5k", "10k", "half_marathon", "marathon"]

    var isSteps: Bool { key == .steps }
    var isStrava: Bool { source == "strava" }

    /// The metric a Fight made from this choice reports, so New and the Fight share one formatter.
    var metric: FightMetric {
        let unit = switch key {
        case .steps: "steps"
        case .distance, .elevationGain: "meters"
        case .movingTime, .bestEffort: "seconds"
        case .calories: "kilocalories"
        case .activityCount, .other: "count"
        }
        return FightMetric(
            key: key, source: source, aggregation: aggregation, unit: unit, sportGroup: sportGroup,
            effortDistance: effortDistance, lowerWins: aggregation == "fastest"
        )
    }

    /// Calories and fastest run also need the server's hidden-stats check (`hiddenStatMetrics`).
    func allowed(hiddenStatMetrics: Bool) -> Bool {
        if source == "apple_health" {
            return aggregation == "total" && effortDistance == nil
                && ((key == .steps && sportGroup == nil)
                    || (key == .distance && Self.appleHealthGroups.contains(sportGroup ?? "")))
        }
        guard source == "strava", let group = sportGroup,
              (Self.stravaGroups + Self.moreStravaGroups).contains(group) else { return false }
        if aggregation == "fastest" {
            return hiddenStatMetrics && key == .bestEffort && group == "runs" && effortDistance != nil
        }
        guard effortDistance == nil else { return false }
        switch key {
        case .distance: return ["total", "longest"].contains(aggregation) && group != "gym_other"
        case .movingTime: return ["total", "longest"].contains(aggregation)
        case .elevationGain: return aggregation == "total" && group != "swims"
        case .activityCount: return aggregation == "total"
        case .calories: return aggregation == "total" && hiddenStatMetrics
        case .steps, .bestEffort, .other: return false
        }
    }

    /// "Ride distance", "Longest run", "Fastest 5k": the Fight's label and default title. The English
    /// words are the server's fightMetricLabel, so the app, the web and the mirror name a Fight alike.
    var label: String {
        let group = sportGroup ?? "all"
        switch (aggregation, key) {
        case (_, .steps):
            return String(appLocalized: "Steps")
        case ("fastest", _):
            switch effortDistance {
            case "1k": return String(appLocalized: "Fastest 1k")
            case "1mile": return String(appLocalized: "Fastest mile")
            case "5k": return String(appLocalized: "Fastest 5k")
            case "10k": return String(appLocalized: "Fastest 10k")
            case "half_marathon": return String(appLocalized: "Fastest half marathon")
            case "marathon": return String(appLocalized: "Fastest marathon")
            default: return String(appLocalized: "Fastest run")
            }
        case ("longest", .distance):
            switch group {
            case "rides": return String(appLocalized: "Longest ride")
            case "ebike_rides": return String(appLocalized: "Longest e-bike ride")
            case "runs": return String(appLocalized: "Longest run")
            case "walks_hikes": return String(appLocalized: "Longest walk and hike")
            case "swims": return String(appLocalized: "Longest swim")
            case "water": return String(appLocalized: "Longest water sports")
            case "winter": return String(appLocalized: "Longest winter sports")
            case "skating": return String(appLocalized: "Longest skating")
            default: return String(appLocalized: "Longest activity")
            }
        case ("longest", _):
            switch group {
            case "rides": return String(appLocalized: "Longest ride by time")
            case "ebike_rides": return String(appLocalized: "Longest e-bike ride by time")
            case "runs": return String(appLocalized: "Longest run by time")
            case "walks_hikes": return String(appLocalized: "Longest walk and hike by time")
            case "swims": return String(appLocalized: "Longest swim by time")
            case "water": return String(appLocalized: "Longest water sports by time")
            case "winter": return String(appLocalized: "Longest winter sports by time")
            case "skating": return String(appLocalized: "Longest skating by time")
            case "gym_other": return String(appLocalized: "Longest gym by time")
            default: return String(appLocalized: "Longest activity by time")
            }
        case (_, .distance):
            switch group {
            case "rides": return String(appLocalized: "Ride distance")
            case "ebike_rides": return String(appLocalized: "E-bike ride distance")
            case "runs": return String(appLocalized: "Run distance")
            case "walks_hikes": return String(appLocalized: "Walk and hike distance")
            case "swims": return String(appLocalized: "Swim distance")
            case "water": return String(appLocalized: "Water sports distance")
            case "winter": return String(appLocalized: "Winter sports distance")
            case "skating": return String(appLocalized: "Skating distance")
            case "runs_walks": return String(appLocalized: "Run and walk distance")
            default: return String(appLocalized: "Distance")
            }
        case (_, .movingTime):
            switch group {
            case "rides": return String(appLocalized: "Ride time")
            case "ebike_rides": return String(appLocalized: "E-bike ride time")
            case "runs": return String(appLocalized: "Run time")
            case "walks_hikes": return String(appLocalized: "Walk and hike time")
            case "swims": return String(appLocalized: "Swim time")
            case "water": return String(appLocalized: "Water sports time")
            case "winter": return String(appLocalized: "Winter sports time")
            case "skating": return String(appLocalized: "Skating time")
            case "gym_other": return String(appLocalized: "Gym time")
            default: return String(appLocalized: "Moving time")
            }
        case (_, .elevationGain):
            switch group {
            case "rides": return String(appLocalized: "Ride elevation")
            case "ebike_rides": return String(appLocalized: "E-bike ride elevation")
            case "runs": return String(appLocalized: "Run elevation")
            case "walks_hikes": return String(appLocalized: "Walk and hike elevation")
            case "water": return String(appLocalized: "Water sports elevation")
            case "winter": return String(appLocalized: "Winter sports elevation")
            case "skating": return String(appLocalized: "Skating elevation")
            case "gym_other": return String(appLocalized: "Gym elevation")
            default: return String(appLocalized: "Elevation")
            }
        case (_, .activityCount):
            switch group {
            case "rides": return String(appLocalized: "Ride count")
            case "ebike_rides": return String(appLocalized: "E-bike ride count")
            case "runs": return String(appLocalized: "Run count")
            case "walks_hikes": return String(appLocalized: "Walk and hike count")
            case "swims": return String(appLocalized: "Swim count")
            case "water": return String(appLocalized: "Water sports count")
            case "winter": return String(appLocalized: "Winter sports count")
            case "skating": return String(appLocalized: "Skating count")
            case "gym_other": return String(appLocalized: "Gym count")
            default: return String(appLocalized: "Activity count")
            }
        case (_, .calories):
            switch group {
            case "rides": return String(appLocalized: "Ride calories")
            case "ebike_rides": return String(appLocalized: "E-bike ride calories")
            case "runs": return String(appLocalized: "Run calories")
            case "walks_hikes": return String(appLocalized: "Walk and hike calories")
            case "swims": return String(appLocalized: "Swim calories")
            case "water": return String(appLocalized: "Water sports calories")
            case "winter": return String(appLocalized: "Winter sports calories")
            case "skating": return String(appLocalized: "Skating calories")
            case "gym_other": return String(appLocalized: "Gym calories")
            default: return String(appLocalized: "Calories")
            }
        default:
            return String(appLocalized: "Highest total")
        }
    }

    /// "Most km wins", "Longest one wins", "Fastest time wins".
    var winRule: String {
        switch (aggregation, key) {
        case (_, .steps): String(appLocalized: "Most steps wins")
        case ("fastest", _): String(appLocalized: "Fastest time wins")
        case ("longest", _): String(appLocalized: "Longest one wins")
        case (_, .distance): FightMetric.usesMiles ? String(appLocalized: "Most miles wins") : String(appLocalized: "Most km wins")
        case (_, .movingTime): String(appLocalized: "Most time wins")
        case (_, .elevationGain): String(appLocalized: "Most climbing wins")
        case (_, .activityCount): String(appLocalized: "Most activities wins")
        case (_, .calories): String(appLocalized: "Most calories wins")
        default: String(appLocalized: "Highest total wins")
        }
    }

    /// "Ride distance · most km wins · from Strava": the line New, the invite and Details show.
    var summary: String {
        let source = isStrava ? String(appLocalized: "from Strava") : String(appLocalized: "from Apple Health")
        return [label, winRule.lowercased(with: AppLocalization.locale), source].joined(separator: " · ")
    }

    /// What counts, in a sentence or two under the summary.
    var countingRules: [String] {
        guard isStrava else {
            return isSteps ? [] : [String(appLocalized: "Apple Health distance counts in whole days, from any watch or app that writes to Apple Health.")]
        }
        var rules: [String]
        switch sportGroup {
        case "rides": rules = [String(appLocalized: "Rides that start during the Fight count. Rides typed in by hand don’t.")]
        case "ebike_rides": rules = [String(appLocalized: "E-bike rides that start during the Fight count. E-bike rides typed in by hand don’t.")]
        case "runs": rules = [String(appLocalized: "Runs that start during the Fight count. Runs typed in by hand don’t.")]
        case "walks_hikes": rules = [String(appLocalized: "Walks and hikes that start during the Fight count. Those typed in by hand don’t.")]
        case "swims": rules = [String(appLocalized: "Swims that start during the Fight count. Swims typed in by hand don’t.")]
        default: rules = [String(appLocalized: "Activities that start during the Fight count. Activities typed in by hand don’t.")]
        }
        if key == .activityCount {
            rules.append(String(appLocalized: "Only activities of 10 minutes or more count."))
        }
        if sportGroup == "all" {
            rules.append(String(appLocalized: "E-bike rides count only in E-bike ride Fights."))
        }
        return rules
    }

    /// What joined members see, under a join preview.
    var joinNotice: String {
        isSteps
            ? String(appLocalized: "Participants see your identity, Fight Steps, standings, and posts you share in this Fight. Joining does not enable profile or daily-history sharing.")
            : String(appLocalized: "Participants see your identity, Fight distance, standings, and posts you share in this Fight. Joining does not enable profile or daily-history sharing.")
    }

    /// The consent words above Share and start and Share and join (`StravaConsent.version`).
    var consent: String {
        let measure = label.lowercased(with: AppLocalization.locale)
        let lead: String
        let things: String
        switch sportGroup {
        case "rides":
            lead = String(appLocalized: "strava.consent-lead.rides", defaultValue: "Rides")
            things = String(appLocalized: "strava.consent-noun.rides", defaultValue: "rides")
        case "ebike_rides":
            lead = String(appLocalized: "strava.consent-lead.ebike_rides", defaultValue: "E-bike rides")
            things = String(appLocalized: "strava.consent-noun.ebike_rides", defaultValue: "e-bike rides")
        case "runs":
            lead = String(appLocalized: "strava.consent-lead.runs", defaultValue: "Runs")
            things = String(appLocalized: "strava.consent-noun.runs", defaultValue: "runs")
        case "walks_hikes":
            lead = String(appLocalized: "strava.consent-lead.walks_hikes", defaultValue: "Walks and hikes")
            things = String(appLocalized: "strava.consent-noun.walks_hikes", defaultValue: "walks and hikes")
        case "swims":
            lead = String(appLocalized: "strava.consent-lead.swims", defaultValue: "Swims")
            things = String(appLocalized: "strava.consent-noun.swims", defaultValue: "swims")
        default:
            lead = String(appLocalized: "strava.consent-lead.activities", defaultValue: "Activities")
            things = String(appLocalized: "strava.consent-noun.activities", defaultValue: "activities")
        }
        return String(
            appLocalized: "strava.consent",
            defaultValue: "Your \(measure), daily progress and place in this Fight are shown to its members. \(lead) you share with Everyone or Followers count. Never your \(things) or maps."
        )
    }

    /// The Apple Health distance Fight that replaces this Strava Fight while Strava sharing is off.
    /// Nil for sports Apple Health doesn't measure as one distance.
    var appleHealthRestart: FightMetricChoice? {
        let group: String? = switch sportGroup {
        case "rides", "ebike_rides": "rides"
        case "runs", "walks_hikes": "runs_walks"
        case "swims": "swims"
        default: nil
        }
        return group.map { FightMetricChoice(source: "apple_health", key: .distance, aggregation: "total", sportGroup: $0) }
    }
}

/// The first question in What counts?: what everyone measures. The sport comes second.
struct FightMeasure: Hashable, Identifiable {
    let source: String
    let key: MetricKind
    let aggregation: String

    var id: String { "\(source).\(key.rawValue).\(aggregation)" }

    static let steps = FightMeasure(source: "apple_health", key: .steps, aggregation: "total")
    static let appleHealthDistance = FightMeasure(source: "apple_health", key: .distance, aggregation: "total")

    /// Most calories and fastest run show only after the server's hidden-stats check.
    static func strava(hiddenStatMetrics: Bool) -> [FightMeasure] {
        var measures = [
            FightMeasure(source: "strava", key: .distance, aggregation: "total"),
            FightMeasure(source: "strava", key: .movingTime, aggregation: "total"),
            FightMeasure(source: "strava", key: .elevationGain, aggregation: "total"),
            FightMeasure(source: "strava", key: .activityCount, aggregation: "total"),
            FightMeasure(source: "strava", key: .distance, aggregation: "longest"),
            FightMeasure(source: "strava", key: .movingTime, aggregation: "longest"),
        ]
        if hiddenStatMetrics {
            measures.append(FightMeasure(source: "strava", key: .calories, aggregation: "total"))
            measures.append(FightMeasure(source: "strava", key: .bestEffort, aggregation: "fastest"))
        }
        return measures
    }

    init(source: String, key: MetricKind, aggregation: String) {
        self.source = source
        self.key = key
        self.aggregation = aggregation
    }

    init(_ choice: FightMetricChoice) {
        self.init(source: choice.source, key: choice.key, aggregation: choice.aggregation)
    }

    var title: String {
        switch (source, key, aggregation) {
        case (_, .steps, _): String(appLocalized: "Steps")
        case ("apple_health", .distance, _): String(appLocalized: "Distance")
        case (_, .distance, "longest"): String(appLocalized: "Longest activity")
        case (_, .movingTime, "longest"): String(appLocalized: "Longest by time")
        case (_, .distance, _): String(appLocalized: "Most distance")
        case (_, .movingTime, _): String(appLocalized: "Most moving time")
        case (_, .elevationGain, _): String(appLocalized: "Most elevation")
        case (_, .activityCount, _): String(appLocalized: "Most activities")
        case (_, .calories, _): String(appLocalized: "Most calories")
        default: String(appLocalized: "Fastest run")
        }
    }

    var subtitle: String {
        switch (source, key, aggregation) {
        case (_, .steps, _): String(appLocalized: "Highest total wins · Apple Health")
        case ("apple_health", .distance, _): String(appLocalized: "Rides, runs and walks, or swims · Apple Health")
        case (_, .distance, "longest"): String(appLocalized: "One activity, by distance")
        case (_, .movingTime, "longest"): String(appLocalized: "One activity, by moving time")
        case (_, .distance, _): String(appLocalized: "Total distance in the Fight")
        case (_, .movingTime, _): String(appLocalized: "Total time moving, pauses left out")
        case (_, .elevationGain, _): String(appLocalized: "Total climbing")
        case (_, .activityCount, _): String(appLocalized: "Activities of 10 minutes or more")
        case (_, .calories, _): String(appLocalized: "Total calories Strava counts")
        default: String(appLocalized: "Best time over a distance. The lowest wins.")
        }
    }

    var systemImage: String {
        switch (key, aggregation) {
        case (.steps, _): "figure.walk"
        case (_, "longest"): "arrow.up.right"
        case (.distance, _): "point.topleft.down.to.point.bottomright.curvepath"
        case (.movingTime, _): "stopwatch"
        case (.elevationGain, _): "mountain.2"
        case (.activityCount, _): "number"
        case (.calories, _): "flame"
        default: "hare"
        }
    }

    /// Steps needs nothing more and fastest run picks a distance; every other measure picks a sport.
    var needsSport: Bool { key != .steps && aggregation != "fastest" }

    /// This measure with a sport or an effort distance. A sport this measure can't use moves to the
    /// first one it can.
    func choice(sportGroup: String?, effortDistance: String?) -> FightMetricChoice {
        if key == .steps { return .steps }
        if aggregation == "fastest" {
            return FightMetricChoice(source: source, key: key, aggregation: aggregation, sportGroup: "runs",
                                     effortDistance: effortDistance ?? "5k")
        }
        let groups = source == "apple_health" ? FightMetricChoice.appleHealthGroups
            : FightMetricChoice.stravaGroups + FightMetricChoice.moreStravaGroups
        let usable = groups.filter {
            FightMetricChoice(source: source, key: key, aggregation: aggregation, sportGroup: $0).allowed(hiddenStatMetrics: true)
        }
        let group = sportGroup.flatMap { usable.contains($0) ? $0 : nil } ?? usable.first
        return FightMetricChoice(source: source, key: key, aggregation: aggregation, sportGroup: group)
    }
}

enum FightSport {
    static func label(_ group: String) -> String {
        switch group {
        case "rides": String(appLocalized: "Rides")
        case "ebike_rides": String(appLocalized: "E-bike rides")
        case "runs": String(appLocalized: "Runs")
        case "walks_hikes": String(appLocalized: "Walks and hikes")
        case "swims": String(appLocalized: "Swims")
        case "water": String(appLocalized: "Water sports")
        case "winter": String(appLocalized: "Winter sports")
        case "skating": String(appLocalized: "Skating")
        case "gym_other": String(appLocalized: "Gym and other")
        case "runs_walks": String(appLocalized: "Runs and walks")
        default: String(appLocalized: "All sports")
        }
    }

    static func detail(_ group: String) -> String {
        switch group {
        case "rides": String(appLocalized: "Road, mountain, gravel and indoor. E-bikes are their own sport.")
        case "ebike_rides": String(appLocalized: "E-bike and e-mountain bike rides.")
        case "runs": String(appLocalized: "Road, trail and treadmill runs.")
        case "walks_hikes": String(appLocalized: "Walks and hikes.")
        case "swims": String(appLocalized: "Pool and open water.")
        case "water": String(appLocalized: "Rowing, kayak, canoe, paddleboard, surf, kitesurf, windsurf and sailing.")
        case "winter": String(appLocalized: "Ski, snowboard and snowshoe.")
        case "skating": String(appLocalized: "Ice skating, inline, skateboard and roller ski.")
        case "gym_other": String(appLocalized: "Workouts, weights, yoga, climbing, racket sports and everything else.")
        case "runs_walks": String(appLocalized: "Walking and running distance.")
        default: String(appLocalized: "Every activity except e-bike rides.")
        }
    }

    static func effortLabel(_ effort: String) -> String {
        switch effort {
        case "1k": String(appLocalized: "1 km")
        case "1mile": String(appLocalized: "1 mile")
        case "10k": String(appLocalized: "10 km")
        case "half_marathon": String(appLocalized: "Half marathon")
        case "marathon": String(appLocalized: "Marathon")
        default: String(appLocalized: "5 km")
        }
    }
}

extension FightMetric {
    /// The server's `metric` object, from the snapshot or a join preview. It lives here, not in
    /// AppModel.swift, because the Swift test scripts compile those models without the API types.
    init(_ wire: FightMetricRow) {
        self.init(
            key: MetricKind(rawValue: wire.key) ?? .other, source: wire.source, aggregation: wire.aggregation,
            unit: wire.unit, sportGroup: wire.sportGroup, sportTypes: wire.sportTypes,
            effortDistance: wire.effortDistance, lowerWins: wire.lowerWins, sharing: wire.sharing,
            garminData: wire.garminData
        )
    }
}

extension FightMetric {
    var choice: FightMetricChoice {
        FightMetricChoice(source: source, key: key, aggregation: aggregation, sportGroup: sportGroup, effortDistance: effortDistance)
    }

    /// The word under a big number: "Your ride distance", "Your fastest 5k".
    var yourLabel: String {
        String(appLocalized: "metric.your", defaultValue: "Your \(choice.label.lowercased(with: AppLocalization.locale))")
    }
}
