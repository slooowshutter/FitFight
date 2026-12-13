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
    /// Who is on the fight's group image and when the next one comes. Dates and ids stay Strings so a
    /// malformed value never fails the whole snapshot.
    struct GroupImage: Decodable {
        let drawnAt: String
        /// User ids drawn on the image.
        let runnerIds: [String]
        /// When the next image is due. nil when none is planned.
        let nextAt: String?
        /// A new image is being drawn now.
        let drawing: Bool

        enum CodingKeys: String, CodingKey {
            case drawnAt = "drawn_at"
            case runnerIds = "runner_ids"
            case nextAt = "next_at"
            case drawing
        }
    }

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
    /// nil when there is no group image and from servers before 20 Oct 2026.
    let groupImage: GroupImage?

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
        case groupImage = "group_image"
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
