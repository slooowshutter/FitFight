import SwiftUI

/// Your own Strava activities, never anyone else's: around one Fight with whether each counts and why
/// not, or the last 30 days. Members of a Fight see only your total.
struct StravaActivitiesView: View {
    let fight: Fight?

    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.ffStaticRender) private var staticRender
    @State private var loaded: FitFightStravaActivities?
    @State private var failure: String?

    init(fight: Fight?) {
        self.fight = fight
        _loaded = State(initialValue: CompanionPreview.isEnabled ? Self.preview : nil)
    }

    var body: some View {
        VStack(spacing: 0) {
            FFSheetHeader(title: title) { dismiss() }
                .padding(.horizontal, theme.space.screenPadding)
                .padding(.vertical, 12)

            StravaSheetScroll {
                VStack(alignment: .leading, spacing: theme.space.cardGap) {
                    Text(fight == nil
                         ? String(appLocalized: "The last 30 days. Only you see this list.")
                         : String(appLocalized: "Only you see this list. The Fight’s members see only your total."))
                        .ffType(.body)
                        .foregroundStyle(theme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    if let fight, let total = loaded?.total {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(fight.metric.format(total))
                                .font(.custom("Nunito-ExtraBold", size: 34, relativeTo: .largeTitle))
                                .monospacedDigit()
                                .foregroundStyle(theme.text)
                            Text(fight.metric.yourLabel)
                                .ffType(.caption)
                                .foregroundStyle(theme.textSecondary)
                        }
                    }
                    if let failure {
                        FFNotice(
                            text: failure, tone: .ember, systemImage: "exclamationmark.triangle",
                            actionTitle: String(appLocalized: "Retry"), action: { Task { await load() } }
                        )
                    } else if let loaded {
                        let counted = loaded.activities.filter { $0.counted != false }
                        let left = loaded.activities.filter { $0.counted == false }
                        if loaded.activities.isEmpty {
                            Text(fight == nil
                                 ? String(appLocalized: "No Strava activities in the last 30 days.")
                                 : String(appLocalized: "No Strava activities in this Fight yet."))
                                .ffType(.body)
                                .foregroundStyle(theme.textSecondary)
                                .frame(maxWidth: .infinity, minHeight: 80)
                        }
                        if !counted.isEmpty {
                            FFSection(title: fight == nil ? String(appLocalized: "Activities") : String(appLocalized: "Counted")) {
                                rows(counted)
                            }
                        }
                        if !left.isEmpty {
                            FFSection(title: String(appLocalized: "Not counted")) {
                                rows(left)
                            }
                        }
                    } else {
                        FFLoadingBlock()
                    }
                    StravaPoweredBy()
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)
                }
                .padding(.horizontal, theme.space.screenPadding)
                .padding(.bottom, 24)
            }
        }
        .background(theme.bg.ignoresSafeArea())
        .task { await load() }
        .pausesReplay()
    }

    private var title: String {
        guard let fight else { return String(appLocalized: "Your activities") }
        switch fight.metric.sportGroup {
        case "rides": return String(appLocalized: "Your counted rides")
        case "ebike_rides": return String(appLocalized: "Your counted e-bike rides")
        case "runs": return String(appLocalized: "Your counted runs")
        case "walks_hikes": return String(appLocalized: "Your counted walks and hikes")
        case "swims": return String(appLocalized: "Your counted swims")
        default: return String(appLocalized: "Your counted activities")
        }
    }

    private func rows(_ activities: [FitFightStravaActivities.Activity]) -> some View {
        FFGroupedRows {
            ForEach(Array(activities.enumerated()), id: \.element.id) { index, activity in
                if index > 0 { FFDivider() }
                row(activity)
            }
        }
    }

    private func row(_ activity: FitFightStravaActivities.Activity) -> some View {
        let details = [Self.when(activity.startDateLocal), Self.sport(activity.sportType), activity.deviceName]
            .compactMap { $0 }
            .joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(verbatim: activity.name ?? Self.sport(activity.sportType))
                    .ffType(.rowTitle)
                    .foregroundStyle(activity.counted == false ? theme.textSecondary : theme.text)
                    .lineLimit(2)
                Spacer(minLength: 8)
                Text(value(activity))
                    .font(.ff(17, 800))
                    .monospacedDigit()
                    .foregroundStyle(activity.counted == false ? theme.textSecondary : theme.text)
            }
            Text(verbatim: details)
                .ffType(.caption)
                .foregroundStyle(theme.textSecondary)
            if activity.counted == false {
                Text(Self.reason(activity.reason))
                    .ffType(.caption)
                    .foregroundStyle(theme.emberText)
            }
            Link(destination: activity.stravaURL) {
                StravaLinkLabel()
            }
            .buttonStyle(FFHapticPlainStyle())
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    /// What this activity adds in the Fight's measure; distance, or time without one, otherwise.
    private func value(_ activity: FitFightStravaActivities.Activity) -> String {
        let distance = FightMetric(key: .distance, source: "strava", aggregation: "total", unit: "meters")
        let time = FightMetric(key: .movingTime, source: "strava", aggregation: "total", unit: "seconds")
        switch fight?.metric.key {
        case .movingTime:
            return time.format(Double(activity.movingTimeS))
        case .elevationGain:
            return fight?.metric.format(activity.elevationGainM) ?? "-"
        case .calories:
            return activity.calories.flatMap { fight?.metric.format($0) } ?? "-"
        default:
            return activity.distanceM > 0 ? distance.format(activity.distanceM) : time.format(Double(activity.movingTimeS))
        }
    }

    private func load() async {
        failure = nil
        guard !CompanionPreview.isEnabled, !staticRender else { return }
        do {
            loaded = try await FitFightAPI().stravaActivities(
                fightID: fight.flatMap { UUID(uuidString: $0.id) }, accessToken: session.freshAccessToken()
            )
        } catch is CancellationError {
        } catch {
            failure = (error as? FitFightAPIError)?.errorDescription ?? String(appLocalized: "Couldn’t load your Strava activities.")
        }
    }

    /// "Tue 20 Oct, 7:30": Strava's local wall-clock time, shown as it was on the athlete's watch.
    private static func when(_ local: String) -> String? {
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(secondsFromGMT: 0)
        parser.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        guard let date = parser.date(from: String(local.prefix(19))) else { return nil }
        var style = Date.FormatStyle(date: .abbreviated, time: .shortened).locale(AppLocalization.locale)
        style.timeZone = TimeZone(secondsFromGMT: 0)!
        return date.formatted(style)
    }

    static func reason(_ reason: String?) -> String {
        switch reason {
        case "manual": String(appLocalized: "Not counted: typed in by hand")
        case "flagged": String(appLocalized: "Not counted: flagged on Strava")
        case "private": String(appLocalized: "Not counted: only you can see it on Strava")
        case "sport": String(appLocalized: "Not counted: another sport")
        case "outside_window": String(appLocalized: "Not counted: outside the Fight")
        case "duplicate": String(appLocalized: "Not counted: overlaps another activity")
        case "too_short": String(appLocalized: "Not counted: under 10 minutes")
        case "hidden_stat": String(appLocalized: "Not counted: you hid this number on Strava")
        default: String(appLocalized: "Not counted")
        }
    }

    /// Strava's sport type in words: "VirtualRide" reads "Virtual ride". Every type in the server's
    /// STRAVA_SPORT_TYPES has a translation.
    static func sport(_ type: String) -> String {
        switch type {
        case "Ride": return String(appLocalized: "Ride")
        case "VirtualRide": return String(appLocalized: "Virtual ride")
        case "GravelRide": return String(appLocalized: "Gravel ride")
        case "MountainBikeRide": return String(appLocalized: "Mountain bike ride")
        case "EBikeRide": return String(appLocalized: "E-bike ride")
        case "EMountainBikeRide": return String(appLocalized: "E-mountain bike ride")
        case "Run": return String(appLocalized: "Run")
        case "TrailRun": return String(appLocalized: "Trail run")
        case "VirtualRun": return String(appLocalized: "Virtual run")
        case "Walk": return String(appLocalized: "Walk")
        case "Hike": return String(appLocalized: "Hike")
        case "Swim": return String(appLocalized: "Swim")
        case "WeightTraining": return String(appLocalized: "Weight training")
        case "Workout": return String(appLocalized: "Workout")
        case "Yoga": return String(appLocalized: "Yoga")
        case "AlpineSki": return String(appLocalized: "Alpine ski")
        case "BackcountrySki": return String(appLocalized: "Backcountry ski")
        case "Badminton": return String(appLocalized: "Badminton")
        case "Basketball": return String(appLocalized: "Basketball")
        case "Canoeing": return String(appLocalized: "Canoeing")
        case "Cricket": return String(appLocalized: "Cricket")
        case "Crossfit": return String(appLocalized: "Crossfit")
        case "Dance": return String(appLocalized: "Dance")
        case "Elliptical": return String(appLocalized: "Elliptical")
        case "Golf": return String(appLocalized: "Golf")
        case "Handcycle": return String(appLocalized: "Handcycle")
        case "HighIntensityIntervalTraining": return String(appLocalized: "HIIT")
        case "IceSkate": return String(appLocalized: "Ice skate")
        case "InlineSkate": return String(appLocalized: "Inline skate")
        case "Kayaking": return String(appLocalized: "Kayaking")
        case "Kitesurf": return String(appLocalized: "Kitesurf")
        case "NordicSki": return String(appLocalized: "Nordic ski")
        case "Padel": return String(appLocalized: "Padel")
        case "PhysicalTherapy": return String(appLocalized: "Physical therapy")
        case "Pickleball": return String(appLocalized: "Pickleball")
        case "Pilates": return String(appLocalized: "Pilates")
        case "Racquetball": return String(appLocalized: "Racquetball")
        case "RockClimbing": return String(appLocalized: "Rock climbing")
        case "RollerSki": return String(appLocalized: "Roller ski")
        case "Rowing": return String(appLocalized: "Rowing")
        case "Sail": return String(appLocalized: "Sail")
        case "Skateboard": return String(appLocalized: "Skateboard")
        case "Snowboard": return String(appLocalized: "Snowboard")
        case "Snowshoe": return String(appLocalized: "Snowshoe")
        case "Soccer": return String(appLocalized: "Soccer")
        case "Squash": return String(appLocalized: "Squash")
        case "StairStepper": return String(appLocalized: "Stair stepper")
        case "StandUpPaddling": return String(appLocalized: "Stand-up paddling")
        case "Surfing": return String(appLocalized: "Surfing")
        case "TableTennis": return String(appLocalized: "Table tennis")
        case "Tennis": return String(appLocalized: "Tennis")
        case "Velomobile": return String(appLocalized: "Velomobile")
        case "VirtualRow": return String(appLocalized: "Virtual row")
        case "Volleyball": return String(appLocalized: "Volleyball")
        case "Wheelchair": return String(appLocalized: "Wheelchair")
        case "Windsurf": return String(appLocalized: "Windsurf")
        default:
            // A sport type Strava adds later reads in English words until the app names it.
            let words = type.reduce(into: "") { result, letter in
                if letter.isUppercase, !result.isEmpty { result += " " }
                result.append(letter)
            }
            return String(words.prefix(1)) + words.dropFirst().lowercased()
        }
    }

    /// The Simulator preview's rides: the same synthetic list as contracts/fixtures/strava-activities.json,
    /// newest first as the server sends them.
    private static var preview: FitFightStravaActivities? {
        func activity(_ id: Int, _ name: String, _ type: String, _ day: Int, _ meters: Int, _ seconds: Int,
                      _ device: String?, counted: Bool, reason: String?) -> String {
            """
            {"id": \(90_000_000_000 + id), "name": "\(name)", "sport_type": "\(type)", "start_date_local": "2026-10-\(day)T07:30:00",
             "distance_m": \(meters), "moving_time_s": \(seconds), "elevation_gain_m": 310, "calories": null,
             "counted": \(counted), "reason": \(reason.map { "\"\($0)\"" } ?? "null"),
             "device_name": \(device.map { "\"\($0)\"" } ?? "null"), "garmin": \(device?.hasPrefix("Garmin") == true),
             "strava_url": "https://www.strava.com/activities/\(90_000_000_000 + id)"}
            """
        }
        let json = """
        {"unit": "meters", "total": 180100, "activities": [
        \(activity(4, "Commute", "Ride", 23, 39_900, 5_100, "Strava App", counted: true, reason: nil)),
        \(activity(3, "Gravel loop", "GravelRide", 22, 41_700, 6_300, "Garmin Edge 1030", counted: true, reason: nil)),
        \(activity(6, "E-bike to work", "EBikeRide", 22, 12_300, 2_100, "Strava App", counted: false, reason: "sport")),
        \(activity(2, "Zwift: Watopia", "VirtualRide", 21, 56_500, 5_520, "Zwift", counted: true, reason: nil)),
        \(activity(5, "Saturday ride", "Ride", 21, 40_000, 5_400, nil, counted: false, reason: "manual")),
        \(activity(1, "Morning Ride", "Ride", 20, 42_000, 5_400, "Garmin Edge 1030", counted: true, reason: nil))
        ]}
        """
        return try? JSONDecoder().decode(FitFightStravaActivities.self, from: Data(json.utf8))
    }
}
