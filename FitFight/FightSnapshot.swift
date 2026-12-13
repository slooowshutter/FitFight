import Foundation

struct FightStepCheckpoint: Codable, Equatable {
    let day: String
    let cutoffAt: String
    let steps: Int

    enum CodingKeys: String, CodingKey {
        case day, steps
        case cutoffAt = "cutoff_at"
    }
}

/// `fights[].metric`, sent only to clients with the fight-metrics feature header. Every field is a
/// String, so a key, unit or state added later still decodes. AppModel maps it to `FightMetric`.
struct FightMetricRow: Decodable, Equatable {
    let key: String
    let source: String
    let aggregation: String
    /// steps, meters, seconds, count or kilocalories: the base unit of every value in this Fight.
    let unit: String
    let sportGroup: String?
    let sportTypes: [String]?
    let effortDistance: String?
    /// Fastest Fights: the lowest time wins.
    let lowerWins: Bool
    /// "on", or "own_only" while Strava sharing is off and every other member is hidden.
    let sharing: String
    /// A total this person sees includes Garmin data, so the Garmin line shows.
    let garminData: Bool

    enum CodingKeys: String, CodingKey {
        case key, source, aggregation, unit, sharing
        case sportGroup = "sport_group"
        case sportTypes = "sport_types"
        case effortDistance = "effort_distance"
        case lowerWins = "lower_wins"
        case garminData = "garmin_data"
    }
}

/// One point of `members[].metric_checkpoints`: the value from the Fight start through `cutoff_at`,
/// in the metric's base unit (running max for longest, running min for fastest).
struct FightMetricCheckpoint: Codable, Equatable {
    let day: String
    let cutoffAt: String
    let value: Double

    enum CodingKeys: String, CodingKey {
        case day, value
        case cutoffAt = "cutoff_at"
    }
}

struct FitFightSnapshot: Decodable {
    /// One card for everything the caller hosts, such as Fight Marc. nil for everyone who hosts
    /// nothing, and from servers before 14 Oct 2026.
    struct Hosted: Decodable {
        let name: String
        /// Current rounds whose challenger is still in.
        let rounds: Int
        /// Rounds the host is strictly ahead in.
        let leading: Int
    }

    /// The Friends card: one 1v1 per accepted friend, monthly unless the pair chose weekly. nil from servers before
    /// 15 Oct 2026, which hides the card.
    struct Friends: Decodable {
        /// Current friend rounds.
        let rounds: Int
        /// Rounds the caller is strictly ahead in.
        let leading: Int
        /// Incoming friend requests.
        let requests: Int
    }

    let fights: [FightRow]
    let members: [MemberRow]
    let profiles: [FitFightProfile]
    let series: [SeriesRow]
    let hosted: Hosted?
    let friends: Friends?
}

struct SeriesRow: Decodable {
    let id: UUID
    let joinCode: String?
    let visibility: String
    let recurring: Bool
    let suggested: Bool
    /// "month" or "week" for a friend pair, nil for other series and from servers before 17 Oct 2026.
    let friendRoundLength: String?

    enum CodingKeys: String, CodingKey {
        case id
        case joinCode = "join_code"
        case visibility
        case recurring
        case suggested
        case friendRoundLength = "friend_round_length"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        joinCode = try container.decodeIfPresent(String.self, forKey: .joinCode)
        visibility = try container.decode(String.self, forKey: .visibility)
        recurring = try container.decode(Bool.self, forKey: .recurring)
        suggested = try container.decodeIfPresent(Bool.self, forKey: .suggested) ?? false
        friendRoundLength = try container.decodeIfPresent(String.self, forKey: .friendRoundLength)
    }
}

struct FightRow: Decodable {
    let id: UUID
    let ownerId: UUID
    let name: String
    let state: String
    let startsAt: String
    let endsAt: String
    let graceEndsAt: String?
    let actionText: String?
    let seriesId: UUID?
    let timeZone: String?
    /// A monthly friend round. nil from servers before 15 Oct 2026.
    let friends: Bool?
    /// The fight's newest group image. A String so a malformed link never fails the whole snapshot;
    /// nil until one is ready and from servers before 16 Oct 2026.
    let groupImageUrl: String?
    /// What the Fight counts. nil from servers before 21 Oct 2026 and without the feature header: Steps.
    let metric: FightMetricRow?

    enum CodingKeys: String, CodingKey {
        case id
        case ownerId = "owner_id"
        case name
        case state
        case startsAt = "starts_at"
        case endsAt = "ends_at"
        case graceEndsAt = "grace_ends_at"
        case actionText = "action_text"
        case seriesId = "series_id"
        case timeZone = "time_zone"
        case friends
        case groupImageUrl = "group_image_url"
        case metric
    }

    var startsAtDate: Date { parseServerDate(startsAt) ?? Date() }
    var endsAtDate: Date { parseServerDate(endsAt) ?? Date().addingTimeInterval(86400) }
    var graceEndsAtDate: Date? { graceEndsAt.flatMap(parseServerDate) }
}

struct MemberRow: Decodable {
    let fightId: UUID
    let userId: UUID
    let state: String
    let currentValue: Double?
    let rank: Int?
    let finalValue: Double?
    let lastSyncedAt: Date?
    let finalStepsComplete: Bool?
    let stepCheckpoints: [FightStepCheckpoint]?
    /// shown, hidden, not_sharing, disconnected or removed. A String so a later state decodes; nil means shown.
    let valueState: String?
    /// Chart history for Fights other than Steps, in the metric's base unit.
    let metricCheckpoints: [FightMetricCheckpoint]?

    enum CodingKeys: String, CodingKey {
        case fightId = "fight_id"
        case userId = "user_id"
        case state
        case currentValue = "current_value"
        case rank
        case finalValue = "final_value"
        case lastSyncedAt = "last_synced_at"
        case finalStepsComplete = "final_steps_complete"
        case stepCheckpoints = "step_checkpoints"
        case valueState = "value_state"
        case metricCheckpoints = "metric_checkpoints"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        fightId = try container.decode(UUID.self, forKey: .fightId)
        userId = try container.decode(UUID.self, forKey: .userId)
        state = try container.decode(String.self, forKey: .state)
        rank = try container.decodeIfPresent(Int.self, forKey: .rank)
        currentValue = Self.number(container, .currentValue)
        finalValue = Self.number(container, .finalValue)
        finalStepsComplete = try container.decodeIfPresent(Bool.self, forKey: .finalStepsComplete)
        stepCheckpoints = try container.decodeIfPresent([FightStepCheckpoint].self, forKey: .stepCheckpoints)
        valueState = try container.decodeIfPresent(String.self, forKey: .valueState)
        metricCheckpoints = try container.decodeIfPresent([FightMetricCheckpoint].self, forKey: .metricCheckpoints)
        if let date = try? container.decode(Date.self, forKey: .lastSyncedAt) {
            lastSyncedAt = date
        } else if let raw = try container.decodeIfPresent(String.self, forKey: .lastSyncedAt) {
            lastSyncedAt = parseServerDate(raw)
        } else {
            lastSyncedAt = nil
        }
    }

    private static func number(_ container: KeyedDecodingContainer<CodingKeys>, _ key: CodingKeys) -> Double? {
        if let value = try? container.decode(Double.self, forKey: key) { return value }
        if let value = try? container.decode(Int.self, forKey: key) { return Double(value) }
        if let value = try? container.decode(String.self, forKey: key) { return Double(value) }
        return nil
    }
}

/// `GET /api/v1/admin/dashboard`. Declared here rather than in FitFightAPI.swift because
/// tests/APIContractTests.swift compiles this file (see .github/workflows/ios-build.yml).
/// Cards and charts are server-defined: `kind`, `unit` and `x_kind` stay strings so new
/// values never fail decoding.
struct FitFightAdminDashboard: Decodable {
    struct Card: Decodable, Identifiable {
        let id: String
        let title: String
        let value: Double?
        let previous: Double?
        /// count, steps, percent (0-100), days, hours, minutes, seconds or usd (dollars, from 20 Oct 2026).
        let unit: String
        /// nil when neither direction is good or bad.
        let higherIsBetter: Bool?
        let note: String?
        /// What the card measures, for its detail page. nil from servers before 11 Oct 2026.
        let definition: String?
        /// A sentence that reads the card's number, when there is one.
        let example: String?

        enum CodingKeys: String, CodingKey {
            case id
            case title
            case value
            case previous
            case unit
            case higherIsBetter = "higher_is_better"
            case note
            case definition
            case example
        }
    }

    struct Chart: Decodable, Identifiable {
        let id: String
        let title: String
        /// line, bar or heatmap.
        let kind: String
        let unit: String
        /// date (x is YYYY-MM-DD) or label.
        let xKind: String
        let note: String?
        /// What the chart measures, for its detail page. nil from servers before 10 Oct 2026.
        let definition: String?
        /// A sentence that reads one current number off the chart, when there is one.
        let example: String?
        /// Line and bar charts. Empty for a heatmap.
        let series: [Series]
        /// Heatmaps only, row-major. Empty otherwise.
        let cells: [Cell]

        enum CodingKeys: String, CodingKey {
            case id
            case title
            case kind
            case unit
            case xKind = "x_kind"
            case note
            case definition
            case example
            case series
            case cells
        }
    }

    struct Series: Decodable {
        let name: String
        /// The previous period, already shifted onto the current dates by the server.
        let previous: Bool
        let points: [Point]
    }

    struct Point: Decodable {
        let x: String
        let y: Double
    }

    struct Cell: Decodable {
        let x: String
        let y: String
        let value: Double
    }

    /// A server-defined table, drawn after the charts. The app draws any table, so
    /// a new table or column needs no app update.
    struct Table: Decodable, Identifiable {
        struct Column: Decodable {
            let title: String
            let definition: String?
        }

        let id: String
        let title: String
        let description: String?
        let columns: [Column]
        /// Rows in the whole table. `rows` is the first page.
        let total: Int
        let rows: [TableRow]
        let note: String?
        /// Rows each "Show more" adds, read with `GET /api/v1/admin/table`.
        let pageSize: Int

        enum CodingKeys: String, CodingKey {
            case id
            case title
            case description
            case columns
            case total
            case rows
            case note
            case pageSize = "page_size"
        }
    }

    /// One cell per column, already written for display. Muted reads secondary.
    struct TableRow: Decodable, Identifiable {
        struct Cell: Decodable {
            let text: String
            let muted: Bool
            let bold: Bool
        }

        let id: String
        let cells: [Cell]
    }

    /// `GET /api/v1/admin/table`: the next rows of one table.
    struct TablePage: Decodable {
        let total: Int
        let rows: [TableRow]
        let note: String?
    }

    /// One chip. The server lists every section, so a new one needs no app update.
    struct Section: Decodable {
        let id: String
        let title: String
    }

    let section: String
    let days: Int
    /// production or staging.
    let environment: String
    /// day, week or month: the bucket of the charts over time. nil from servers before 10 Oct 2026.
    let bucket: String?
    let generatedAt: Date
    /// nil from servers older than 30 Sep 2026.
    let sections: [Section]?
    let cards: [Card]
    let charts: [Chart]
    /// nil from servers before 19 Oct 2026.
    let tables: [Table]?

    enum CodingKeys: String, CodingKey {
        case section
        case days
        case environment
        case bucket
        case generatedAt = "generated_at"
        case sections
        case cards
        case charts
        case tables
    }
}

/// `GET /api/v1/admin/founder-fights`: everyone fighting the founder, newest first. Here for
/// tests/APIContractTests.swift, like the dashboard.
struct FitFightFounderFights: Decodable {
    struct Challenger: Decodable, Identifiable {
        let userId: UUID
        let handle: String
        let displayName: String
        let fightId: UUID
        /// The current round's day, from 1, of `days`.
        let day: Int
        let days: Int
        /// The challenger's Steps this round.
        let steps: Double
        let founderSteps: Double
        let state: String
        /// The founder's results against this challenger over finished rounds.
        let wins: Int
        let losses: Int
        let draws: Int

        var id: UUID { userId }

        enum CodingKeys: String, CodingKey {
            case userId = "user_id"
            case handle
            case displayName = "display_name"
            case fightId = "fight_id"
            case day
            case days
            case steps
            case founderSteps = "founder_steps"
            case state
            case wins
            case losses
            case draws
        }
    }

    let challengers: [Challenger]
}

/// `GET /api/v1/strava/connection`, also returned by finish and disconnect. Declared here, like the
/// admin dashboard, because tests/APIContractTests.swift compiles this file.
struct FitFightStravaConnection: Decodable, Equatable {
    struct Athlete: Decodable, Equatable {
        let id: Int64
        /// First name and last initial.
        let name: String
        let profileURL: URL?

        enum CodingKeys: String, CodingKey {
            case id, name
            case profileURL = "profile_url"
        }
    }

    struct History: Decodable, Equatable {
        /// pending, importing or done.
        let state: String
        let pagesRead: Int

        enum CodingKeys: String, CodingKey {
            case state
            case pagesRead = "pages_read"
        }
    }

    /// This server shows Strava. False hides the Strava row.
    let available: Bool
    /// The caller may connect now. False with `available` is the closed test.
    let tester: Bool
    let connected: Bool
    let athlete: Athlete?
    let scopes: [String]
    let activitiesAllowed: Bool
    let spotsFull: Bool
    let lastSyncedAt: Date?
    let history: History
    /// "on", or "own_only" while sharing is off.
    let sharing: String
    /// Most calories and fastest run can be picked.
    let hiddenStatMetrics: Bool
    let disconnectedAt: Date?
    /// user_disconnect, strava_deauthorized, refresh_refused or moved_to_another_account.
    let disconnectReason: String?

    enum CodingKeys: String, CodingKey {
        case available, tester, connected, athlete, scopes, history, sharing
        case activitiesAllowed = "activities_allowed"
        case spotsFull = "spots_full"
        case lastSyncedAt = "last_synced_at"
        case hiddenStatMetrics = "hidden_stat_metrics"
        case disconnectedAt = "disconnected_at"
        case disconnectReason = "disconnect_reason"
    }
}

/// `GET /api/v1/strava/activities`: the caller's own activities only, never anyone else's.
struct FitFightStravaActivities: Decodable {
    struct Activity: Decodable, Identifiable {
        let id: Int64
        let name: String?
        let sportType: String
        /// Local wall-clock time without a zone, such as 2026-10-20T07:30:00.
        let startDateLocal: String
        let distanceM: Double
        let movingTimeS: Int
        let elevationGainM: Double
        let calories: Double?
        /// Nil without a Fight.
        let counted: Bool?
        /// Why it does not count: manual, flagged, private, sport, outside_window, duplicate, too_short or hidden_stat.
        let reason: String?
        let deviceName: String?
        let garmin: Bool
        let stravaURL: URL

        enum CodingKeys: String, CodingKey {
            case id, name, calories, counted, reason, garmin
            case sportType = "sport_type"
            case startDateLocal = "start_date_local"
            case distanceM = "distance_m"
            case movingTimeS = "moving_time_s"
            case elevationGainM = "elevation_gain_m"
            case deviceName = "device_name"
            case stravaURL = "strava_url"
        }
    }

    /// The Fight's unit, nil without a Fight.
    let unit: String?
    /// The caller's Fight value, nil without a Fight or before a qualifying activity.
    let total: Double?
    let activities: [Activity]
}
