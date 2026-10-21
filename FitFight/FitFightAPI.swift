import Foundation
import PostHog

enum FitFightAPIError: LocalizedError {
    case notConfigured
    case http(status: Int, code: String?, message: String?)
    case decoding(Error)

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return String(appLocalized: "FitFight API is not configured. Set FFAPIBaseURL.")
        case .http(let status, let code, let message):
            switch code {
            case "release_unavailable":
                return String(appLocalized: "Couldn’t check for updates")
            case "join_code_taken":
                return String(appLocalized: "That code is taken. Try another.")
            case "handle_not_found":
                return String(appLocalized: "That username does not have a FitFight account yet.")
            case "companion_taken":
                return String(appLocalized: "That special was just claimed. Choose another companion.")
            case "special_purchase_required":
                return String(appLocalized: "Purchase this Special before using it.")
            case "special_limit":
                return String(appLocalized: "You already own a Special or have a purchase in progress.")
            case "special_unavailable":
                return String(appLocalized: "Special purchases are not available yet.")
            case "special_account":
                return String(appLocalized: "This purchase belongs to another FitFight account. Sign in to that account or contact support.")
            case "no_free_characters":
                return String(appLocalized: "You have no free characters left.")
            case "suggestions_limit":
                return String(appLocalized: "No more ideas for this companion.")
            case "label_validation":
                return String(appLocalized: "Check the name and line, then try again.")
            case "already_member":
                return String(appLocalized: "That person is already in this fight.")
            case "fight_not_joinable":
                return String(appLocalized: "This fight cannot be joined.")
            case "fight_full":
                return String(appLocalized: "This fight is full.")
            case "join_rate_limited":
                return String(appLocalized: "Too many join attempts. Try again later.")
            case "unauthorized":
                return String(appLocalized: "Your session expired. Sign in again.")
            case "forbidden":
                return message ?? String(appLocalized: "This is only available to the FitFight admin.")
            case "config":
                return message ?? String(appLocalized: "Cursor isn’t configured yet.")
            case "fight_not_startable", "fight_not_cancellable", "conflict":
                return String(appLocalized: "This fight changed. Refresh and try again.")
            case "validation":
                return message ?? String(appLocalized: "Check the title and details, then try again.")
            case "rate_limited":
                return message ?? String(appLocalized: "You’ve posted a few times recently. Try again later.")
            case "not_found":
                return message ?? String(appLocalized: "That isn’t available anymore.")
            case "strava_required":
                return String(appLocalized: "This Fight counts Strava activities. Connect Strava to join it.")
            case "strava_consent_required":
                return String(appLocalized: "Read what this Fight shows its members, then tap Share again.")
            case "strava_unavailable":
                return String(appLocalized: "Strava Fights aren’t open to your account right now. Strava is in a small test.")
            case "strava_full":
                return String(appLocalized: "Every spot in the Strava test is taken. Try again in a few days.")
            case "strava_invitee_not_eligible":
                return message ?? String(appLocalized: "Some people you added aren’t in the Strava test yet. Remove them to start.")
            default:
                return message ?? String(
                    appLocalized: "api.request-failed",
                    defaultValue: "Request failed (\(status))."
                )
            }
        case .decoding:
            return String(appLocalized: "Couldn’t read the server response.")
        }
    }
}

struct FitFightHealthKitContext: Decodable, Equatable {
    struct FightWindow: Decodable, Equatable {
        var fightId: UUID
        var state: String
        var startsAt: Date
        var endsAt: Date
        var cutoffAt: Date
        var timeZone: String? = nil

        enum CodingKeys: String, CodingKey {
            case fightId = "fight_id"
            case state
            case startsAt = "starts_at"
            case endsAt = "ends_at"
            case cutoffAt = "cutoff_at"
            case timeZone = "time_zone"
        }
    }

    var serverNow: Date
    var fightWindows: [FightWindow]

    enum CodingKeys: String, CodingKey {
        case serverNow = "server_now"
        case fightWindows = "fight_windows"
    }
}

struct FitFightHealthKitStepSync: Encodable, Equatable {
    struct MergedDay: Encodable, Equatable {
        var day: String
        var startsAt: String
        var endsAt: String
        var steps: Int

        enum CodingKeys: String, CodingKey {
            case day
            case startsAt = "starts_at"
            case endsAt = "ends_at"
            case steps
        }
    }

    struct FightAggregate: Encodable, Equatable {
        var fightId: String
        var startsAt: String
        var endsAt: String
        var cutoffAt: String
        var steps: Int
        var stepCheckpoints: [FightStepCheckpoint]? = nil

        enum CodingKeys: String, CodingKey {
            case fightId = "fight_id"
            case startsAt = "starts_at"
            case endsAt = "ends_at"
            case cutoffAt = "cutoff_at"
            case steps
            case stepCheckpoints = "step_checkpoints"
        }
    }

    struct ActivityDay: Encodable, Equatable {
        var day: String
        var startsAt: String
        var endsAt: String
        var metric: String
        var value: Double
        var unit: String

        enum CodingKeys: String, CodingKey {
            case day
            case startsAt = "starts_at"
            case endsAt = "ends_at"
            case metric
            case value
            case unit
        }
    }

    struct Workout: Encodable, Equatable {
        var healthkitUuid: String
        var startedAt: String
        var endedAt: String
        var activityType: String
        var durationSeconds: Double
        var activeMinutes: Double?
        var distanceM: Double?
        var energyKcal: Double?
        var effort: Double?

        enum CodingKeys: String, CodingKey {
            case healthkitUuid = "healthkit_uuid"
            case startedAt = "started_at"
            case endedAt = "ended_at"
            case activityType = "activity_type"
            case durationSeconds = "duration_seconds"
            case activeMinutes = "active_minutes"
            case distanceM = "distance_m"
            case energyKcal = "energy_kcal"
            case effort
        }
    }

    var completeThrough: String
    var timeZone: String
    var mergedDays: [MergedDay]
    var fightAggregates: [FightAggregate]
    var activityDays: [ActivityDay]? = nil
    var workouts: [Workout]? = nil

    enum CodingKeys: String, CodingKey {
        case completeThrough = "complete_through"
        case timeZone = "time_zone"
        case mergedDays = "merged_days"
        case fightAggregates = "fight_aggregates"
        case activityDays = "activity_days"
        case workouts
    }
}

struct FitFightHealthKitStepSyncResult: Decodable, Equatable {
    var completeThrough: Date
    var syncedDays: Int
    var syncedFights: Int

    enum CodingKeys: String, CodingKey {
        case completeThrough = "complete_through"
        case syncedDays = "synced_days"
        case syncedFights = "synced_fights"
    }
}

struct FitFightHealthKitActivityBatch: Encodable {
    var collectedAt: String
    var timeZone: String
    var totals: [FitFightHealthKitStepSync.ActivityDay]
    var workouts: [FitFightHealthKitStepSync.Workout]
    var deletedWorkouts: [String]

    enum CodingKeys: String, CodingKey {
        case collectedAt = "collected_at"
        case timeZone = "time_zone"
        case totals, workouts
        case deletedWorkouts = "deleted_workouts"
    }
}

struct FitFightHealthKitActivityResult: Decodable {
    var received: Int
    var processing: String
}

struct FitFightHealthKitDiagnosticSnapshot: Encodable {
    var backgroundRefreshStatus: String
    var deliveryRegistrationStatus: String
    var lastObserverWake: Date?
    var lastSyncAttempt: Date?
    var lastAutomaticSync: Date?
    var lastManualSync: Date?
    var lastTriggerContext: String?
    var errorCode: String?
    var appVersion: String
    var appBuild: String
    var attempts: [HealthKitSyncTrace.Attempt]

    init(_ diagnostics: HealthKitStepsStore.Diagnostics, attempts: [HealthKitSyncTrace.Attempt]) {
        backgroundRefreshStatus = diagnostics.backgroundRefreshStatus.rawValue
        deliveryRegistrationStatus = diagnostics.deliveryRegistrationStatus.rawValue
        lastObserverWake = diagnostics.lastObserverWake
        lastSyncAttempt = diagnostics.lastSyncAttempt
        lastAutomaticSync = diagnostics.lastAutomaticSync
        lastManualSync = diagnostics.lastManualSync
        lastTriggerContext = diagnostics.lastTrigger?.rawValue
        errorCode = diagnostics.errorCode?.rawValue
        appVersion = AppVersion.marketing
        appBuild = AppVersion.build
        self.attempts = attempts
    }

    enum CodingKeys: String, CodingKey {
        case backgroundRefreshStatus = "background_refresh_status"
        case deliveryRegistrationStatus = "delivery_registration_status"
        case lastObserverWake = "last_observer_wake"
        case lastSyncAttempt = "last_sync_attempt"
        case lastAutomaticSync = "last_automatic_sync"
        case lastManualSync = "last_manual_sync"
        case lastTriggerContext = "last_trigger_context"
        case errorCode = "error_code"
        case appVersion = "app_version"
        case appBuild = "app_build"
        case attempts
    }
}

struct FitFightHealthKitDiagnosticSnapshotResult: Decodable {
    var updatedAt: Date

    enum CodingKeys: String, CodingKey {
        case updatedAt = "updated_at"
    }
}

struct FitFightCreateFight: Encodable, Equatable {
    var name: String
    var startsAt: Date
    var endsAt: Date
    var timeZone: String
    var outcomeRule: String
    var goalPolicy: String?
    var defaultGoalValue: Double?
    var stakeKind: String
    var stakeMinor: Int?
    var currency: String?
    var actionText: String?
    var inviteHandles: [String]?
    var start: String?
    var visibility: String?
    var recurring: Bool?
    /// Left out for Steps, so the request stays what servers before 21 Oct 2026 accept.
    var metric: String? = nil
    var source: String? = nil
    var aggregation: String? = nil
    var sportGroup: String? = nil
    var effortDistance: String? = nil
    /// Strava Fights only: the creator slid Share and start under these consent words.
    var shareConsentVersion: Int? = nil
}

struct FitFightUpdateFight: Encodable, Equatable {
    var name: String?
    var actionText: String?
    var visibility: String?
    var recurring: Bool?
    var startsAt: Date?
    var endsAt: Date?
    var timeZone: String? = nil
    var joinCode: String? = nil
    var inviteHandles: [String]?
    var removeUserIds: [UUID]?
    /// On: the fight closes 24 hours after the end with last synced totals. Off: it waits for everyone.
    var closesAfterGrace: Bool? = nil
    /// Friend rounds only: "month" or "week", starting with the live round.
    var friendRoundLength: String? = nil
}

struct FitFightJoinableFight: Decodable, Equatable, Identifiable {
    var fightId: UUID
    var seriesId: UUID
    var name: String
    var joinCode: String
    var ownerHandle: String
    var actionText: String?
    var startsAt: String
    var endsAt: String
    var memberCount: Int
    var recurring: Bool
    var alreadyMember: Bool
    var canJoinNext: Bool?
    var membershipState: String?
    /// What the Fight counts. Sent with the fight-metrics feature; nil means Steps.
    var metric: FightMetricRow? = nil

    var id: UUID { fightId }
    var hasJoined: Bool { membershipState == "accepted" || membershipState == "deferred" }
}

private struct FitFightJoinableList: Decodable {
    var fights: [FitFightJoinableFight]
}

struct FitFightSuggested: Decodable {
    var suggested: Bool
}

private struct FitFightSuggestBody: Encodable {
    var suggested: Bool
}

struct FitFightSummary: Codable, Equatable {
    var id: UUID
    var state: String
}

struct FitFightAccountDeletion: Decodable, Equatable {
    var appleAuthorizationRevoked: Bool
    var deleted: Bool

    enum CodingKeys: String, CodingKey {
        case appleAuthorizationRevoked = "apple_authorization_revoked"
        case deleted
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        appleAuthorizationRevoked = try container.decodeIfPresent(
            Bool.self,
            forKey: .appleAuthorizationRevoked
        ) ?? false
        deleted = try container.decode(Bool.self, forKey: .deleted)
    }
}

struct FitFightFeedbackPost: Codable, Identifiable, Equatable, Hashable {
    var id: UUID
    var kind: String
    var title: String
    var body: String
    var voteCount: Int
    var commentCount: Int
    var voted: Bool
    var authorId: UUID
    var authorHandle: String
    var mine: Bool
    var createdAt: Date
    var metadata: FitFightFeedbackMetadata
    var media: [FitFightMedia]
    var archived: Bool
    var archiveReason: String?

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case title
        case body
        case voteCount = "vote_count"
        case commentCount = "comment_count"
        case voted
        case authorId = "author_id"
        case authorHandle = "author_handle"
        case mine
        case createdAt = "created_at"
        case metadata
        case media
        case archived
        case archiveReason = "archive_reason"
    }

    init(
        id: UUID,
        kind: String,
        title: String,
        body: String,
        voteCount: Int,
        commentCount: Int,
        voted: Bool,
        authorId: UUID,
        authorHandle: String,
        mine: Bool,
        createdAt: Date,
        metadata: FitFightFeedbackMetadata = FitFightFeedbackMetadata(),
        media: [FitFightMedia] = [],
        archived: Bool = false,
        archiveReason: String? = nil
    ) {
        self.id = id
        self.kind = kind
        self.title = title
        self.body = body
        self.voteCount = voteCount
        self.commentCount = commentCount
        self.voted = voted
        self.authorId = authorId
        self.authorHandle = authorHandle
        self.mine = mine
        self.createdAt = createdAt
        self.metadata = metadata
        self.media = media
        self.archived = archived
        self.archiveReason = archiveReason
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        kind = try container.decode(String.self, forKey: .kind)
        title = try container.decode(String.self, forKey: .title)
        body = try container.decode(String.self, forKey: .body)
        voteCount = try container.decode(Int.self, forKey: .voteCount)
        commentCount = try container.decode(Int.self, forKey: .commentCount)
        voted = try container.decode(Bool.self, forKey: .voted)
        authorId = try container.decode(UUID.self, forKey: .authorId)
        authorHandle = try container.decode(String.self, forKey: .authorHandle)
        mine = try container.decode(Bool.self, forKey: .mine)
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        metadata = try container.decodeIfPresent(FitFightFeedbackMetadata.self, forKey: .metadata)
            ?? FitFightFeedbackMetadata()
        media = try container.decodeIfPresent([FitFightMedia].self, forKey: .media) ?? []
        archived = try container.decodeIfPresent(Bool.self, forKey: .archived) ?? false
        archiveReason = try container.decodeIfPresent(String.self, forKey: .archiveReason)
    }
}

struct FitFightFeedbackComment: Codable, Identifiable, Equatable, Hashable {
    var id: UUID
    var body: String
    var authorId: UUID?
    var authorHandle: String
    var createdAt: Date
    var metadata: FitFightFeedbackMetadata

    enum CodingKeys: String, CodingKey {
        case id
        case body
        case authorId = "author_id"
        case authorHandle = "author_handle"
        case createdAt = "created_at"
        case metadata
    }

    init(
        id: UUID,
        body: String,
        authorHandle: String,
        createdAt: Date,
        metadata: FitFightFeedbackMetadata = FitFightFeedbackMetadata(),
        authorId: UUID? = nil
    ) {
        self.id = id
        self.body = body
        self.authorId = authorId
        self.authorHandle = authorHandle
        self.createdAt = createdAt
        self.metadata = metadata
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        body = try container.decode(String.self, forKey: .body)
        authorId = try container.decodeIfPresent(UUID.self, forKey: .authorId)
        authorHandle = try container.decode(String.self, forKey: .authorHandle)
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        metadata = try container.decodeIfPresent(FitFightFeedbackMetadata.self, forKey: .metadata)
            ?? FitFightFeedbackMetadata()
    }
}

struct FitFightFeedbackList: Decodable, Equatable {
    var posts: [FitFightFeedbackPost]
    var canArchive: Bool

    enum CodingKeys: String, CodingKey {
        case posts
        case canArchive = "can_archive"
    }

    init(posts: [FitFightFeedbackPost], canArchive: Bool = false) {
        self.posts = posts
        self.canArchive = canArchive
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        posts = try container.decode([FitFightFeedbackPost].self, forKey: .posts)
        canArchive = try container.decodeIfPresent(Bool.self, forKey: .canArchive) ?? false
    }
}

struct FitFightFeedbackDetail: Decodable, Equatable {
    var post: FitFightFeedbackPost
    var comments: [FitFightFeedbackComment]
    var canLaunchFix: Bool
    var canDelete: Bool
    var canArchive = false

    enum CodingKeys: String, CodingKey {
        case post
        case comments
        case canLaunchFix = "can_launch_fix"
        case canDelete = "can_delete"
        case canArchive = "can_archive"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        post = try container.decode(FitFightFeedbackPost.self, forKey: .post)
        comments = try container.decode([FitFightFeedbackComment].self, forKey: .comments)
        canLaunchFix = try container.decodeIfPresent(Bool.self, forKey: .canLaunchFix) ?? false
        canDelete = try container.decodeIfPresent(Bool.self, forKey: .canDelete) ?? false
        canArchive = try container.decodeIfPresent(Bool.self, forKey: .canArchive) ?? false
    }
}

struct FitFightFeedbackArchive: Decodable, Equatable {
    var archived: Bool
    var archiveReason: String?

    enum CodingKeys: String, CodingKey {
        case archived
        case archiveReason = "archive_reason"
    }
}

struct FitFightFeedbackFixAgent: Decodable, Equatable {
    var agentId: String
    var agentURL: URL

    enum CodingKeys: String, CodingKey {
        case agentId = "agent_id"
        case agentURL = "agent_url"
    }
}

struct FitFightFeedbackPostResponse: Decodable, Equatable {
    var post: FitFightFeedbackPost
}

struct FitFightFeedbackCommentResponse: Decodable, Equatable {
    var comment: FitFightFeedbackComment
}

struct FitFightFeedbackVote: Decodable, Equatable {
    var voted: Bool
    var voteCount: Int

    enum CodingKeys: String, CodingKey {
        case voted
        case voteCount = "vote_count"
    }
}

struct FitFightCreateFeedback: Encodable, Equatable {
    var kind: String
    var title: String
    var body: String
    var mediaIds: [UUID] = []
    var metadata: FitFightFeedbackMetadata

    enum CodingKeys: String, CodingKey {
        case kind, title, body, metadata
        case mediaIds = "media_ids"
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(kind, forKey: .kind)
        try container.encode(title, forKey: .title)
        try container.encode(body, forKey: .body)
        try container.encode(metadata, forKey: .metadata)
        if !mediaIds.isEmpty {
            try container.encode(mediaIds, forKey: .mediaIds)
        }
    }
}

struct FitFightReferralLink: Encodable {
    let code: UUID
}

struct FitFightReferralClaim: Decodable {
    let recorded: Bool
}

struct FitFightWhoopConnection: Decodable, Equatable {
    let connected: Bool
    let lastSyncedAt: Date?

    enum CodingKeys: String, CodingKey {
        case connected
        case lastSyncedAt = "last_synced_at"
    }
}

struct FitFightDailyStatusRecap: Decodable {
    let recap: String
    let sentAt: Date

    enum CodingKeys: String, CodingKey {
        case recap
        case sentAt = "sent_at"
    }
}

struct FitFightAPI {
    var baseURL: URL?

    var isConfigured: Bool { baseURL != nil }

    init(baseURL: URL? = FitFightAPI.resolvedBaseURL) {
        self.baseURL = baseURL
    }

    static var resolvedBaseURL: URL? {
        if let url = APIConfig.baseURL { return url }
        let raw = ProcessInfo.processInfo.environment["FFAPIBaseURL"]?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !raw.isEmpty { return URL(string: raw) }
        #if DEBUG
        return URL(string: "https://staging.fitfight.app")
        #else
        return nil
        #endif
    }

    func claimReferral(code: UUID, accessToken: String) async throws -> FitFightReferralClaim {
        try await post(
            path: "referrals",
            accessToken: accessToken,
            body: FitFightReferralLink(code: code)
        )
    }

    func healthKitUploadContext(
        accessToken: String,
        trace: HealthKitSyncTrace
    ) async throws -> FitFightHealthKitContext {
        try await get(
            path: "provider-uploads/context?provider=apple_health&metric=steps",
            accessToken: accessToken,
            trace: trace,
            traceStage: .context
        )
    }

    func syncHealthKitSteps(
        _ sync: FitFightHealthKitStepSync,
        accessToken: String,
        trace: HealthKitSyncTrace
    ) async throws -> FitFightHealthKitStepSyncResult {
        let body = try Self.encoder.encode(sync)
        trace.recordUpload(fights: sync.fightAggregates.count, days: sync.mergedDays.count, bytes: body.count)
        return try await request(
            path: "healthkit/steps",
            method: "POST",
            accessToken: accessToken,
            body: body,
            trace: trace,
            traceStage: .upload
        )
    }

    func syncHealthKitActivity(
        _ batch: FitFightHealthKitActivityBatch,
        accessToken: String,
        trace: HealthKitSyncTrace
    ) async throws -> FitFightHealthKitActivityResult {
        try await request(
            path: "healthkit/activity",
            method: "POST",
            accessToken: accessToken,
            body: Self.encoder.encode(batch),
            trace: trace,
            traceStage: .activityUpload
        )
    }

    func saveHealthKitDiagnostics(
        _ diagnostics: FitFightHealthKitDiagnosticSnapshot,
        accessToken: String
    ) async throws -> FitFightHealthKitDiagnosticSnapshotResult {
        try await post(
            path: "healthkit/diagnostics",
            accessToken: accessToken,
            body: diagnostics
        )
    }

    /// `hosted` returns only the caller's current hosted rounds, and `friends` only their current
    /// friend rounds, instead of their own Fights.
    func fightsSnapshot(
        accessToken: String, trace: HealthKitSyncTrace?, performMaintenance: Bool = true, hosted: Bool = false,
        friends: Bool = false
    ) async throws -> FitFightSnapshot {
        try await request(
            path: performMaintenance ? "fights/refresh" : "fights/snapshot",
            method: "POST",
            accessToken: accessToken,
            body: Self.encoder.encode(
                FightSnapshotRequest(
                    timeZone: Calendar.current.timeZone.identifier, hosted: hosted ? true : nil, friends: friends ? true : nil
                )
            ),
            trace: trace,
            traceStage: .fightsRefresh
        )
    }

    func dailyStatusRecap(fightID: UUID, accessToken: String) async throws -> FitFightDailyStatusRecap {
        try await get(
            path: "fights/\(fightID.uuidString.lowercased())/daily-status",
            accessToken: accessToken
        )
    }

    func reconcileGoogleIdentity(
        idToken: String,
        accessToken: String,
        nonce: String
    ) async throws {
        let _: DiscardBody = try await post(
            path: "auth/google",
            accessToken: "",
            body: GoogleIdentityBody(
                idToken: idToken,
                accessToken: accessToken,
                nonce: nonce
            )
        )
    }

    /// Reuse this key for the same user action. Poll the returned request instead of starting again.
    func startAvatarGeneration(
        description: String,
        idempotencyKey: UUID,
        accessToken: String
    ) async throws -> FitFightAIRequest {
        let response: FitFightAIRequest = try await post(
            path: "ai/runs",
            accessToken: accessToken,
            body: FitFightAvatarRequest(parameters: .init(description: description)),
            idempotencyKey: idempotencyKey.uuidString.lowercased(),
            expected: [200, 202]
        )
        if let failure = response.failure { throw failure }
        return response
    }

    func startFitnessGeneration(
        avatarRequestID: UUID,
        identityDetails: String,
        idempotencyKey: UUID,
        accessToken: String
    ) async throws -> FitFightAIRequest {
        let response: FitFightAIRequest = try await post(
            path: "ai/runs",
            accessToken: accessToken,
            body: FitFightFitnessRequest(parameters: .init(avatarRequestID: avatarRequestID, identityDetails: identityDetails)),
            idempotencyKey: idempotencyKey.uuidString.lowercased(),
            expected: [200, 202]
        )
        if let failure = response.failure { throw failure }
        return response
    }

    func startGroupPhotoGeneration(
        characters: [FitFightAICharacter],
        scene: String,
        idempotencyKey: UUID,
        accessToken: String
    ) async throws -> FitFightAIRequest {
        let response: FitFightAIRequest = try await post(
            path: "ai/runs",
            accessToken: accessToken,
            body: FitFightGroupPhotoRequest(parameters: .init(characters: characters, scene: scene)),
            idempotencyKey: idempotencyKey.uuidString.lowercased(),
            expected: [200, 202]
        )
        if let failure = response.failure { throw failure }
        return response
    }

    func aiAllowance(accessToken: String) async throws -> FitFightAIAllowance {
        try await get(path: "ai/allowance", accessToken: accessToken, expected: [200])
    }

    func aiLibrary(accessToken: String) async throws -> [FitFightAILibraryEntry] {
        try await get(path: "ai/library", accessToken: accessToken, expected: [200])
    }

    func aiRequest(requestID: UUID, accessToken: String) async throws -> FitFightAIRequest {
        let response: FitFightAIRequest = try await get(
            path: "ai/runs/\(requestID.uuidString.lowercased())",
            accessToken: accessToken,
            expected: [200]
        )
        if let failure = response.failure { throw failure }
        return response
    }

    func storeAppleAuthorizationCode(
        _ authorizationCode: String,
        accessToken: String
    ) async throws {
        let _: DiscardBody = try await post(
            path: "auth/apple",
            accessToken: accessToken,
            body: AppleAuthorizationBody(authorizationCode: authorizationCode)
        )
    }

    func sharedProfile(userID: UUID, preview: String? = nil, accessToken: String) async throws -> SharedProfile {
        let suffix = preview.map { "?preview=\($0)" } ?? ""
        return try await get(path: "profiles/\(userID.uuidString.lowercased())\(suffix)", accessToken: accessToken)
    }

    func ownRivalries(accessToken: String) async throws -> [ProfileRivalrySummary] {
        try await get(path: "me/rivalries", accessToken: accessToken)
    }

    func profileSettings(accessToken: String) async throws -> SharedProfileSettings {
        try await get(path: "me/profile-settings", accessToken: accessToken)
    }

    func updateProfileSettings(_ settings: SharedProfileSettings, accessToken: String) async throws -> SharedProfileSettings {
        try await request(
            path: "me/profile-settings", method: "PATCH", accessToken: accessToken,
            body: Self.encoder.encode(ProfileSettingsUpdate(settings: settings))
        )
    }

    func profileHistory(userID: UUID, shared: Bool, cursor: UUID? = nil, accessToken: String) async throws -> ProfileHistoryPage {
        let suffix = cursor.map { "&cursor=\($0.uuidString.lowercased())" } ?? ""
        return try await get(path: "profiles/\(userID.uuidString.lowercased())/history?shared=\(shared)\(suffix)", accessToken: accessToken)
    }

    func profileFriends(kind: String, cursor: UUID? = nil, accessToken: String) async throws -> ProfileFriendsPage {
        let suffix = cursor.map { "&cursor=\($0.uuidString.lowercased())" } ?? ""
        return try await get(path: "friends?kind=\(kind)\(suffix)", accessToken: accessToken)
    }

    /// People who shared a fight with you and are not friends or requested yet, at most 10.
    func friendSuggestions(accessToken: String) async throws -> FriendSuggestionList {
        try await get(path: "friends/suggestions", accessToken: accessToken)
    }

    /// Up to 8 people whose username starts with `query`, exact match first.
    func searchProfiles(query: String, accessToken: String) async throws -> ProfileSearchList {
        var items = URLComponents()
        items.queryItems = [URLQueryItem(name: "q", value: query)]
        return try await get(path: "profiles/search?\(items.percentEncodedQuery ?? "")", accessToken: accessToken)
    }

    func lookupProfile(handle: String, accessToken: String) async throws -> SharedProfileIdentity {
        var query = URLComponents()
        query.queryItems = [URLQueryItem(name: "handle", value: handle)]
        return try await get(path: "profiles/lookup?\(query.percentEncodedQuery ?? "")", accessToken: accessToken)
    }

    func changeFriendship(userID: UUID, action: String, accessToken: String) async throws -> ProfileFriendshipResponse {
        let path = "friends/\(userID.uuidString.lowercased())"
        if action == "remove" {
            return try await delete(path: path, accessToken: accessToken)
        }
        if action == "request" {
            return try await post(path: path + "/request", accessToken: accessToken, body: EmptyJSON())
        }
        return try await post(path: path + "/respond", accessToken: accessToken, body: ["action": action])
    }

    func blockProfile(userID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await post(path: "profiles/\(userID.uuidString.lowercased())/block", accessToken: accessToken, body: EmptyJSON())
    }

    func reportProfile(userID: UUID, reason: String, accessToken: String) async throws {
        let _: DiscardBody = try await post(path: "profiles/\(userID.uuidString.lowercased())/report", accessToken: accessToken, body: ["reason": reason])
    }

    func recordProfileView(userID: UUID, eventID: UUID, source: String, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "profiles/\(userID.uuidString.lowercased())/views", accessToken: accessToken,
            body: ["event_id": eventID.uuidString.lowercased(), "source": source]
        )
    }

    func profile(accessToken: String) async throws -> FitFightProfile {
        try await get(path: "me", accessToken: accessToken)
    }

    func companionPrompts(accessToken: String) async throws -> [String] {
        try await get(path: "me/companions", accessToken: accessToken)
    }

    func specials(accessToken: String) async throws -> SpecialStoreSnapshot {
        try await get(path: "me/specials", accessToken: accessToken, expected: [200])
    }

    func claimSpecialPurchase(companionId: String, signedTransaction: String, accessToken: String) async throws -> SpecialClaimResult {
        try await post(path: "me/specials/purchases", accessToken: accessToken,
            body: ["companion_id": companionId, "signed_transaction": signedTransaction], expected: [200])
    }

    /// Unlocks a Special with one free character instead of a charge.
    func claimFreeSpecial(companionId: String, idempotencyKey: UUID, accessToken: String) async throws -> SpecialClaimResult {
        try await post(path: "me/specials/free", accessToken: accessToken, body: ["companion_id": companionId],
                       idempotencyKey: idempotencyKey.uuidString.lowercased())
    }

    func claimSpecial(companionId: String, signedTransaction: String, accessToken: String) async throws -> SpecialClaimResult {
        try await post(path: "me/specials/transactions", accessToken: accessToken,
            body: ["companion_id": companionId, "signed_transaction": signedTransaction], expected: [200])
    }

    func customCharacters(accessToken: String) async throws -> CustomCharacterStoreSnapshot {
        try await get(path: "me/custom-characters", accessToken: accessToken, expected: [200])
    }

    func claimCustomCharacter(signedTransaction: String, description: String?, accessToken: String) async throws -> CustomCharacterClaim {
        var body = ["signed_transaction": signedTransaction]
        body["description"] = description
        return try await post(path: "me/custom-characters/purchases", accessToken: accessToken, body: body, expected: [200])
    }

    func claimFreeCustomCharacter(description: String, idempotencyKey: UUID, accessToken: String) async throws -> CustomCharacterClaim {
        try await post(path: "me/custom-characters/free", accessToken: accessToken, body: ["description": description],
                       idempotencyKey: idempotencyKey.uuidString.lowercased())
    }

    func snakeRecord(accessToken: String) async throws -> SnakeRecord {
        try await get(path: "snake/scores", accessToken: accessToken, expected: [200])
    }

    /// Keeps a finished Snake game and returns the record, this game included.
    func recordSnakeScore(_ score: Int, milliseconds: Int, accessToken: String) async throws -> SnakeRecord {
        try await post(path: "snake/scores", accessToken: accessToken, body: ["score": score, "duration_ms": milliseconds])
    }

    /// Starts the Blend review of a description before it is bought. `language` is `en` or `fr`.
    func startPromptCheck(description: String, language: String, idempotencyKey: UUID, accessToken: String) async throws -> CharacterPromptCheckRun {
        try await post(path: "ai/runs", accessToken: accessToken,
                       body: PromptCheckRequest(parameters: .init(description: description, language: language)),
                       idempotencyKey: idempotencyKey.uuidString.lowercased(), expected: [200, 202])
    }

    func promptCheck(requestID: UUID, accessToken: String) async throws -> CharacterPromptCheckRun {
        try await get(path: "ai/runs/\(requestID.uuidString.lowercased())", accessToken: accessToken, expected: [200])
    }

    private struct PromptCheckRequest: Encodable {
        struct Parameters: Encodable {
            let description: String
            let language: String
        }
        let workflow = "prompt_check"
        let parameters: Parameters
    }

    func advanceCustomCharacter(id: UUID, description: String?, retry: Bool, accessToken: String) async throws -> CustomCharacterProgress {
        try await post(path: "me/custom-characters/\(id.uuidString.lowercased())/advance", accessToken: accessToken,
                       body: CustomCharacterAdvanceBody(description: description, retry: retry ? true : nil,
                                                        choosePortrait: description == nil ? nil : true),
                       expected: [200, 202])
    }

    func chooseCustomCharacterPortrait(id: UUID, candidateID: UUID, accessToken: String) async throws -> CustomCharacterProgress {
        try await post(path: "me/custom-characters/\(id.uuidString.lowercased())/choose", accessToken: accessToken,
                       body: ["candidate_id": candidateID.uuidString.lowercased()], expected: [200, 202])
    }

    func labelCustomCharacter(id: UUID, name: String, line: String, accessToken: String) async throws -> CustomCharacterProgress {
        do {
            return try await post(path: "me/custom-characters/\(id.uuidString.lowercased())/label", accessToken: accessToken,
                                  body: ["name": name, "line": line], expected: [200])
        } catch FitFightAPIError.http(let status, "validation", _) {
            // The server's validation text is English and technical; the shared "validation" fallback talks about titles.
            throw FitFightAPIError.http(status: status, code: "label_validation", message: nil)
        }
    }

    func suggestCustomCharacterLabels(id: UUID, attemptID: UUID, accessToken: String) async throws -> CustomCharacterProgress {
        try await post(path: "me/custom-characters/\(id.uuidString.lowercased())/suggestions", accessToken: accessToken,
                       body: ["attempt_id": attemptID.uuidString.lowercased()], expected: [200, 202])
    }

    func updateProfile(
        handle: String? = nil,
        displayName: String? = nil,
        avatarMediaId: UUID? = nil,
        companionId: String? = nil,
        companionPrompt: String? = nil,
        companionImage: FitFightAICompanionSelection? = nil,
        timeZone: String? = nil,
        accessToken: String
    ) async throws -> FitFightProfile {
        try await request(
            path: "me",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(ProfileUpdate(
                handle: handle,
                displayName: displayName,
                avatarMediaId: avatarMediaId,
                companionId: companionId,
                companionPrompt: companionPrompt,
                companionImage: companionImage,
                timeZone: timeZone
            ))
        )
    }

    func createMediaUpload(
        purpose: String,
        kind: String = "photo",
        filename: String,
        contentType: String,
        byteSize: Int,
        width: Int,
        height: Int,
        durationMs: Int? = nil,
        sha256: String,
        accessToken: String
    ) async throws -> FitFightMediaUpload {
        try await post(
            path: "media",
            accessToken: accessToken,
            body: MediaUploadBody(
                purpose: purpose,
                kind: kind,
                originalFilename: filename,
                contentType: contentType,
                byteSize: byteSize,
                width: width,
                height: height,
                durationMs: durationMs,
                sha256: sha256
            ),
            expected: [201]
        )
    }

    func commitMedia(id: UUID, accessToken: String) async throws -> FitFightMediaResponse {
        try await post(
            path: "media/\(id.uuidString.lowercased())/commit",
            accessToken: accessToken,
            body: EmptyJSON()
        )
    }

    func feed(scope: String? = nil, cursor: String?, accessToken: String) async throws -> FitFightFightPostList {
        var parts: [String] = ["limit=10"]
        if let scope, let encoded = scope.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            parts.append("scope=\(encoded)")
        }
        if let cursor, let encoded = cursor.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            parts.append("cursor=\(encoded)")
        }
        let path = "feed?\(parts.joined(separator: "&"))"
        return try await get(path: path, accessToken: accessToken, expected: [200])
    }

    func feedActivity(cursor: String?, accessToken: String) async throws -> FeedActivityList {
        var path = "feed/activity"
        if let cursor, let encoded = cursor.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            path += "?cursor=\(encoded)"
        }
        return try await get(path: path, accessToken: accessToken)
    }

    func feedPeople(
        main: Bool,
        fightIDs: [UUID],
        accessToken: String
    ) async throws -> [FitFightFightPost.Author] {
        var parts: [String] = []
        if main {
            parts.append("main=true")
        }
        if !fightIDs.isEmpty {
            let ids = fightIDs.map { $0.uuidString.lowercased() }.joined(separator: ",")
            parts.append("fight_ids=\(ids)")
        }
        let path = parts.isEmpty ? "feed/people" : "feed/people?\(parts.joined(separator: "&"))"
        let response: FitFightFeedPeopleResponse = try await get(
            path: path,
            accessToken: accessToken
        )
        return response.people
    }

    func createFeedPosts(
        body: String,
        mediaIDs: [UUID],
        destinations: [FeedPostDestination],
        taggedUserIDs: [UUID],
        accessToken: String
    ) async throws -> FitFightFightPostBatch {
        try await post(
            path: "feed/posts",
            accessToken: accessToken,
            body: FeedPostsBody(
                body: body,
                mediaIds: mediaIDs,
                destinations: destinations,
                taggedUserIds: taggedUserIDs
            ),
            expected: [201]
        )
    }


    func fightPost(postID: UUID, accessToken: String) async throws -> FitFightFightPostResponse {
        try await get(path: "posts/\(postID.uuidString.lowercased())", accessToken: accessToken)
    }

    func fightPostComments(
        postID: UUID,
        cursor: String?,
        accessToken: String,
        sort: FightPostCommentSort = .comments
    ) async throws -> FitFightFightPostCommentList {
        var parts = ["sort=\(sort.rawValue)"]
        if let cursor, let encoded = cursor.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            parts.append("cursor=\(encoded)")
        }
        return try await get(
            path: "posts/\(postID.uuidString.lowercased())/comments?\(parts.joined(separator: "&"))",
            accessToken: accessToken
        )
    }

    func createFightPostComment(
        postID: UUID,
        body: String,
        parentID: UUID?,
        accessToken: String
    ) async throws -> FitFightFightPostCommentResponse {
        try await post(
            path: "posts/\(postID.uuidString.lowercased())/comments",
            accessToken: accessToken,
            body: FightPostCommentBody(body: body, parentId: parentID),
            expected: [201]
        )
    }

    func deleteFightPostComment(postID: UUID, commentID: UUID, accessToken: String) async throws -> FitFightFightPostCommentDeletion {
        try await delete(
            path: "posts/\(postID.uuidString.lowercased())/comments/\(commentID.uuidString.lowercased())",
            accessToken: accessToken
        )
    }

    func setFightPostCommentLike(postID: UUID, commentID: UUID, liked: Bool, accessToken: String) async throws -> FitFightFightPostCommentLike {
        try await request(
            path: "posts/\(postID.uuidString.lowercased())/comments/\(commentID.uuidString.lowercased())/like",
            method: "PUT",
            accessToken: accessToken,
            body: Self.encoder.encode(FightPostCommentLikeBody(liked: liked)),
            idempotencyKey: nil,
            expected: [200]
        )
    }

    func reportFightPostComment(postID: UUID, commentID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "posts/\(postID.uuidString.lowercased())/comments/\(commentID.uuidString.lowercased())/report",
            accessToken: accessToken,
            body: FightPostReportBody(reason: "other")
        )
    }

    func fightPostReactionPeople(postID: UUID, cursor: String?, accessToken: String) async throws -> FitFightFightPostReactionPeople {
        var path = "posts/\(postID.uuidString.lowercased())/reactions"
        if let cursor, let encoded = cursor.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            path += "?cursor=\(encoded)"
        }
        return try await get(path: path, accessToken: accessToken)
    }

    func reactToFightPost(postID: UUID, emoji: String, accessToken: String) async throws -> FitFightFightPostReactionList {
        try await post(
            path: "posts/\(postID.uuidString.lowercased())/reactions",
            accessToken: accessToken,
            body: FightPostReactionBody(emoji: emoji)
        )
    }

    func fightPosts(fightID: UUID, cursor: String?, accessToken: String) async throws -> FitFightFightPostList {
        var path = "fights/\(fightID.uuidString.lowercased())/posts?limit=10"
        if let cursor, let encoded = cursor.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
            path += "&cursor=\(encoded)"
        }
        return try await get(path: path, accessToken: accessToken, expected: [200])
    }

    func deleteFightPost(postID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await delete(
            path: "posts/\(postID.uuidString.lowercased())",
            accessToken: accessToken
        )
    }

    func updateFightPost(postID: UUID, body: String, accessToken: String) async throws -> FitFightFightPostResponse {
        try await request(
            path: "posts/\(postID.uuidString.lowercased())",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(FightPostUpdateBody(body: body))
        )
    }

    func reportFightPost(postID: UUID, reason: String, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "posts/\(postID.uuidString.lowercased())/report",
            accessToken: accessToken,
            body: FightPostReportBody(reason: reason)
        )
    }

    func blockFeedAuthor(userID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "feed/blocks",
            accessToken: accessToken,
            body: FeedBlockBody(userId: userID)
        )
    }

    func deleteAccount(accessToken: String) async throws -> FitFightAccountDeletion {
        try await delete(
            path: "me",
            accessToken: accessToken
        )
    }

    func notificationDeliveryStatus() async throws -> FitFightNotificationDeliveryStatus {
        try await get(path: "notifications/status", accessToken: "")
    }

    func notificationPreferences(accessToken: String) async throws -> FitFightNotificationPreferences {
        try await get(path: "notifications/preferences", accessToken: accessToken)
    }

    func accountPreferences(accessToken: String) async throws -> AccountPreferences {
        try await get(path: "me/preferences", accessToken: accessToken)
    }

    func inAppAlerts(accessToken: String) async throws -> [InAppAlert] {
        let list: InAppAlertList = try await get(
            path: "alerts?language=\(AppLocalization.languageCode)",
            accessToken: accessToken
        )
        return list.alerts
    }

    /// `response` is `shown`, `tapped` (with the button's action), or `dismissed`.
    func answerInAppAlert(id: String, response: String, action: String? = nil, accessToken: String) async throws {
        var body = ["response": response]
        body["action"] = action
        let _: DiscardBody = try await post(path: "alerts/\(id)/responses", accessToken: accessToken, body: body)
    }

    func updateAccountPreferences(
        _ preferences: AccountPreferencesUpdate,
        accessToken: String
    ) async throws -> AccountPreferences {
        try await request(
            path: "me/preferences",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(preferences)
        )
    }

    func updateNotificationPreferences(
        _ prefs: FitFightNotificationPreferencesUpdate,
        accessToken: String
    ) async throws -> FitFightNotificationPreferences {
        try await request(
            path: "notifications/preferences",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(prefs)
        )
    }

    func registerDeviceInstallation(
        token: String,
        apnsEnvironment: String,
        locale: String,
        permissionStatus: String,
        accessToken: String
    ) async throws {
        let _: DiscardBody = try await post(
            path: "device-installations",
            accessToken: accessToken,
            body: FitFightDeviceInstallationBody(
                token: token,
                apnsEnvironment: apnsEnvironment,
                locale: locale,
                permissionStatus: permissionStatus
            )
        )
    }

    func revokeDeviceInstallation(token: String, accessToken: String) async throws {
        let _: DiscardBody = try await request(
            path: "device-installations",
            method: "DELETE",
            accessToken: accessToken,
            body: Self.encoder.encode(["token": token])
        )
    }

    func createFight(
        _ payload: FitFightCreateFight,
        accessToken: String,
        idempotencyKey: String
    ) async throws -> FitFightSummary {
        let fight: FitFightSummary = try await post(
            path: "fights",
            accessToken: accessToken,
            body: payload,
            idempotencyKey: idempotencyKey,
            expected: [200, 201]
        )
        PostHogSDK.shared.capture("fight_created")
        return fight
    }

    func updateFight(
        fightID: UUID,
        payload: FitFightUpdateFight,
        accessToken: String
    ) async throws -> FitFightSummary {
        try await request(
            path: "fights/\(fightID.uuidString.lowercased())",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(payload)
        )
    }

    func listJoinableFights(accessToken: String) async throws -> [FitFightJoinableFight] {
        let list: FitFightJoinableList = try await get(
            path: "fights/joinable",
            accessToken: accessToken
        )
        return list.fights
    }

    func fightAdministrationCapabilities(accessToken: String) async throws -> FightAdministrationCapabilities {
        try await get(path: "me/capabilities", accessToken: accessToken)
    }

    func environment() async throws -> FitFightEnvironment {
        try await get(path: "environment", accessToken: "")
    }

    func administerFight(fightID: UUID, input: AdministerFightRequest, accessToken: String) async throws -> FitFightSummary {
        try await request(path: "fights/\(fightID.uuidString.lowercased())/admin", method: "PATCH", accessToken: accessToken,
                          body: Self.encoder.encode(input))
    }

    /// `environment` is the database to read, `production` or `staging`. `bucket` (day, week or
    /// month) sets the charts over time; nil lets the server pick by period. `authProject` is the
    /// Supabase project ref of this app's own sign-in, so a login from either project works
    /// without a second sign-in.
    func adminDashboard(
        section: String,
        days: Int,
        bucket: String?,
        environment: String,
        authProject: String,
        accessToken: String
    ) async throws -> FitFightAdminDashboard {
        try await get(
            path: "admin/dashboard?section=\(section)&days=\(days)&environment=\(environment)"
                + (bucket.map { "&bucket=\($0)" } ?? ""),
            accessToken: accessToken,
            headers: ["X-FitFight-Auth-Project": authProject]
        )
    }

    /// Admin only. The next rows of a dashboard table, for its "Show more".
    func adminTable(
        id: String,
        environment: String,
        limit: Int,
        offset: Int,
        authProject: String,
        accessToken: String
    ) async throws -> FitFightAdminDashboard.TablePage {
        try await get(
            path: "admin/table?id=\(id)&environment=\(environment)&limit=\(limit)&offset=\(offset)",
            accessToken: accessToken,
            headers: ["X-FitFight-Auth-Project": authProject]
        )
    }

    func founderFights(accessToken: String) async throws -> FitFightFounderFights {
        try await get(path: "admin/founder-fights", accessToken: accessToken)
    }

    /// Admin only. The newest referral characters.
    func freeCharacterReferrals(accessToken: String) async throws -> FitFightFreeCharacterReferrals {
        try await get(path: "admin/free-characters", accessToken: accessToken)
    }

    /// Admin only. A nil username gives to every current account.
    func giftFreeCharacters(username: String?, quantity: Int, idempotencyKey: UUID, accessToken: String) async throws -> FitFightFreeCharacterGift {
        try await post(path: "admin/free-characters", accessToken: accessToken,
                       body: FitFightFreeCharacterGiftBody(quantity: quantity, username: username, everyone: username == nil ? true : nil),
                       idempotencyKey: idempotencyKey.uuidString.lowercased())
    }

    func listSuggestedFights(accessToken: String) async throws -> [FitFightJoinableFight] {
        let list: FitFightJoinableList = try await get(
            path: "fights/suggested",
            accessToken: accessToken
        )
        return list.fights
    }

    func setFightSuggested(
        fightID: UUID,
        suggested: Bool,
        accessToken: String
    ) async throws -> FitFightSuggested {
        try await request(
            path: "fights/\(fightID.uuidString.lowercased())/suggested",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(FitFightSuggestBody(suggested: suggested))
        )
    }

    func joinableFight(code: String, accessToken: String) async throws -> FitFightJoinableFight {
        try await get(
            path: "fights/joinable/\(code)",
            accessToken: accessToken
        )
    }

    func joinFight(
        code: String? = nil,
        fightID: UUID? = nil,
        accessToken: String,
        start: String = "now",
        shareConsentVersion: Int? = nil
    ) async throws -> FitFightSummary {
        let fight: FitFightSummary = try await post(
            path: "fights/join",
            accessToken: accessToken,
            body: JoinFightBody(code: code, fightId: fightID, start: start, shareConsentVersion: shareConsentVersion)
        )
        PostHogSDK.shared.capture("fight_joined")
        return fight
    }

    /// Starts the caller's repeating 30-day fight against the founder, or returns the one they have.
    func joinFounderFight(accessToken: String) async throws -> FitFightSummary {
        try await post(path: "founder-fight", accessToken: accessToken, body: EmptyJSON())
    }

    func leaveFight(fightID: UUID, newOwnerID: UUID? = nil, accessToken: String) async throws -> FitFightSummary {
        try await post(
            path: "fights/leave",
            accessToken: accessToken,
            body: LeaveFightBody(fightId: fightID, newOwnerId: newOwnerID)
        )
    }

    func acceptFight(
        fightID: UUID,
        accessToken: String,
        personalTarget: Double? = nil,
        start: String = "now",
        shareConsentVersion: Int? = nil
    ) async throws -> FitFightSummary {
        let fight: FitFightSummary = try await post(
            path: "fights/\(fightID.uuidString.lowercased())/accept",
            accessToken: accessToken,
            body: AcceptBody(personalTarget: personalTarget, start: start, shareConsentVersion: shareConsentVersion)
        )
        PostHogSDK.shared.capture("fight_accepted")
        return fight
    }

    func declineFight(fightID: UUID, accessToken: String) async throws -> FitFightSummary {
        try await post(
            path: "fights/\(fightID.uuidString.lowercased())/decline",
            accessToken: accessToken,
            body: EmptyJSON()
        )
    }

    func cancel(fightID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "fights/\(fightID.uuidString.lowercased())/cancel",
            accessToken: accessToken,
            body: EmptyJSON()
        )
    }

    func listFeedback(kind: String?, status: String = "open", sort: String = "votes", accessToken: String) async throws -> FitFightFeedbackList {
        var query = URLComponents()
        query.queryItems = [URLQueryItem(name: "status", value: status), URLQueryItem(name: "sort", value: sort)]
        if let kind { query.queryItems?.append(URLQueryItem(name: "kind", value: kind)) }
        return try await get(path: "feedback?\(query.percentEncodedQuery ?? "")", accessToken: accessToken)
    }

    func archiveFeedbackPost(postID: UUID, archived: Bool, reason: String?, accessToken: String) async throws -> FitFightFeedbackArchive {
        struct ArchiveBody: Encodable {
            let archived: Bool
            let reason: String?
        }
        return try await request(
            path: "feedback/\(postID.uuidString.lowercased())",
            method: "PATCH",
            accessToken: accessToken,
            body: Self.encoder.encode(ArchiveBody(archived: archived, reason: reason))
        )
    }

    func feedbackDetail(postID: UUID, accessToken: String) async throws -> FitFightFeedbackDetail {
        try await get(
            path: "feedback/\(postID.uuidString.lowercased())",
            accessToken: accessToken
        )
    }

    func deleteFeedbackPost(postID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await delete(
            path: "feedback/\(postID.uuidString.lowercased())",
            accessToken: accessToken
        )
    }

    func createFeedback(
        _ payload: FitFightCreateFeedback,
        accessToken: String
    ) async throws -> FitFightFeedbackPostResponse {
        try await post(
            path: "feedback",
            accessToken: accessToken,
            body: payload,
            expected: [201]
        )
    }

    func toggleFeedbackVote(
        postID: UUID,
        accessToken: String
    ) async throws -> FitFightFeedbackVote {
        try await post(
            path: "feedback/\(postID.uuidString.lowercased())/vote",
            accessToken: accessToken,
            body: EmptyJSON()
        )
    }

    func createFeedbackComment(
        postID: UUID,
        body: String,
        metadata: FitFightFeedbackMetadata,
        accessToken: String
    ) async throws -> FitFightFeedbackCommentResponse {
        try await post(
            path: "feedback/\(postID.uuidString.lowercased())/comments",
            accessToken: accessToken,
            body: FeedbackCommentBody(body: body, metadata: metadata),
            expected: [201]
        )
    }

    func launchFeedbackFix(
        postID: UUID,
        metadata: FitFightFeedbackMetadata,
        accessToken: String
    ) async throws -> FitFightFeedbackFixAgent {
        try await post(
            path: "feedback/\(postID.uuidString.lowercased())/fix-agent",
            accessToken: accessToken,
            body: FeedbackFixAgentBody(metadata: metadata),
            expected: [201]
        )
    }

    func reportFeedbackPost(postID: UUID, reason: String, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "feedback/\(postID.uuidString.lowercased())/report",
            accessToken: accessToken,
            body: FightPostReportBody(reason: reason)
        )
    }

    func blockFeedbackAuthor(userID: UUID, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "feedback/blocks",
            accessToken: accessToken,
            body: FeedBlockBody(userId: userID)
        )
    }

    func stravaConnection(accessToken: String) async throws -> FitFightStravaConnection {
        try await get(path: "strava/connection", accessToken: accessToken)
    }

    /// Strava's sign-in page. It ends on fitfight://strava?code=...&state=...&scope=..., or ?status=denied.
    func startStravaConnection(accessToken: String) async throws -> URL {
        let response: StravaConnectResponse = try await post(path: "strava/connect", accessToken: accessToken, body: EmptyJSON())
        return response.url
    }

    /// Links the Strava sign-in to this account. The server only accepts a state this account started.
    func finishStravaConnection(code: String, state: String, scope: String?, accessToken: String) async throws -> FitFightStravaConnection {
        try await post(
            path: "strava/finish",
            accessToken: accessToken,
            body: StravaFinishBody(code: code, state: state, scope: scope)
        )
    }

    /// FitFight stops reading Strava. What it already copied stays until the account is deleted.
    func disconnectStrava(accessToken: String) async throws -> FitFightStravaConnection {
        try await post(path: "strava/disconnect", accessToken: accessToken, body: EmptyJSON())
    }

    /// The caller's own activities: around one Fight with whether each counts, or the last 30 days.
    func stravaActivities(fightID: UUID?, accessToken: String) async throws -> FitFightStravaActivities {
        let query = fightID.map { "?fight_id=\($0.uuidString.lowercased())" } ?? ""
        return try await get(path: "strava/activities\(query)", accessToken: accessToken)
    }

    /// Share or stop sharing your total in a Strava Fight. Sharing sends the consent version on screen.
    func setStravaSharing(fightID: UUID, share: Bool, accessToken: String) async throws -> FitFightStravaSharing {
        try await post(
            path: "fights/\(fightID.uuidString.lowercased())/sharing",
            accessToken: accessToken,
            body: StravaSharingBody(share: share, shareConsentVersion: share ? StravaConsent.version : nil)
        )
    }

    func whoopConnection(accessToken: String) async throws -> FitFightWhoopConnection {
        try await get(path: "whoop/connection", accessToken: accessToken)
    }

    /// WHOOP's sign-in page. It ends on fitfight://whoop?code=...&state=..., or ?status=denied.
    func startWhoopConnection(accessToken: String) async throws -> URL {
        let response: WhoopConnectResponse = try await post(path: "whoop/connect", accessToken: accessToken, body: EmptyJSON())
        return response.url
    }

    /// Links the WHOOP sign-in to this account. The server only accepts a state this account started.
    func finishWhoopConnection(code: String, state: String, accessToken: String) async throws {
        let _: DiscardBody = try await post(
            path: "whoop/finish",
            accessToken: accessToken,
            body: WhoopFinishBody(code: code, state: state)
        )
    }

    private func post<Body: Encodable, Response: Decodable>(
        path: String,
        accessToken: String,
        body: Body,
        idempotencyKey: String? = nil,
        expected: Set<Int> = [200]
    ) async throws -> Response {
        try await request(
            path: path,
            method: "POST",
            accessToken: accessToken,
            body: Self.encoder.encode(body),
            idempotencyKey: idempotencyKey,
            expected: expected
        )
    }

    private func delete<Response: Decodable>(
        path: String,
        accessToken: String,
        expected: Set<Int> = [200]
    ) async throws -> Response {
        try await request(
            path: path,
            method: "DELETE",
            accessToken: accessToken,
            body: nil,
            expected: expected
        )
    }

    private func get<Response: Decodable>(
        path: String,
        accessToken: String,
        expected: Set<Int> = [200],
        trace: HealthKitSyncTrace? = nil,
        traceStage: HealthKitSyncTrace.StageName? = nil,
        headers: [String: String] = [:]
    ) async throws -> Response {
        try await request(
            path: path,
            method: "GET",
            accessToken: accessToken,
            body: nil,
            expected: expected,
            trace: trace,
            traceStage: traceStage,
            headers: headers
        )
    }

    private func request<Response: Decodable>(
        path: String,
        method: String,
        accessToken: String,
        body: Data?,
        idempotencyKey: String? = nil,
        expected: Set<Int> = [200],
        trace: HealthKitSyncTrace? = nil,
        traceStage: HealthKitSyncTrace.StageName? = nil,
        headers: [String: String] = [:]
    ) async throws -> Response {
        let span = traceStage.flatMap { trace?.begin($0) }
        var succeeded = false
        var failure: Error?
        var serverTiming: [String: Double]?
        defer {
            trace?.end(span, outcome: Task.isCancelled ? .cancelled : (succeeded ? .succeeded : .failed), serverTiming: serverTiming, error: failure)
        }
        do {
            try Task.checkCancellation()
            guard let requestURL = endpoint(path) else {
                throw FitFightAPIError.notConfigured
            }

            var request = URLRequest(url: requestURL)
            request.httpMethod = method
            // Only sync requests carry a trace. A slow upload or server gets up to 2 minutes without data.
            // The refresh and background time limits still end the waits that people see.
            if trace != nil {
                request.timeoutInterval = 120
            }
            if !accessToken.isEmpty {
                request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
            }
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            request.setValue(AppVersion.marketing, forHTTPHeaderField: "X-FitFight-Version")
            request.setValue(AppVersion.build, forHTTPHeaderField: "X-FitFight-Build")
            // This build draws every unit and tolerates unknown value states, so it may receive Fights that
            // count something other than Steps. Older builds never send it and never get those Fights.
            request.setValue("fight-metrics", forHTTPHeaderField: "X-FitFight-Client-Features")
            if path.hasPrefix("ai/") {
                request.setValue(UUID().uuidString.lowercased(), forHTTPHeaderField: "X-FitFight-Trace-ID")
            }
            if let trace {
                request.setValue(trace.id.uuidString.lowercased(), forHTTPHeaderField: "X-FitFight-Trace-ID")
            }
            if body != nil {
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            }
            if let idempotencyKey {
                request.setValue(idempotencyKey, forHTTPHeaderField: "Idempotency-Key")
            }
            for (field, value) in headers {
                request.setValue(value, forHTTPHeaderField: field)
            }
            request.httpBody = body

            let (data, response) = try await URLSession.shared.data(for: request)
            let http = response as? HTTPURLResponse
            if trace != nil, let header = http?.value(forHTTPHeaderField: "Server-Timing") {
                var timing: [String: Double] = [:]
                for entry in header.split(separator: ",") {
                    let parts = entry.split(separator: ";").map { $0.trimmingCharacters(in: .whitespaces) }
                    guard let name = parts.first, ["auth", "db", "maintenance", "total"].contains(name),
                          let duration = parts.dropFirst().first(where: { $0.hasPrefix("dur=") }),
                          let value = Double(duration.dropFirst(4)), value.isFinite,
                          value >= 0, value <= 604_800_000 else { continue }
                    timing[name + "_ms"] = value
                }
                if !timing.isEmpty { serverTiming = timing }
            }
            let status = http?.statusCode ?? -1
            guard expected.contains(status) else {
                let payload = try? Self.decoder.decode(APIErrorResponse.self, from: data)
                if payload?.code.hasPrefix("ai_") == true,
                   let aiError = try? Self.decoder.decode(FitFightAIError.self, from: data) {
                    throw aiError
                }
                if payload?.code == "strava_invitee_not_eligible", let handles = payload?.handles, !handles.isEmpty {
                    let names = handles.map { "@\($0)" }.formatted(.list(type: .and).locale(AppLocalization.locale))
                    throw FitFightAPIError.http(
                        status: status,
                        code: payload?.code,
                        message: String(
                            appLocalized: "strava.invitees-not-eligible",
                            defaultValue: "Not in the Strava test yet: \(names). Remove them to start."
                        )
                    )
                }
                throw FitFightAPIError.http(
                    status: status,
                    code: payload?.code,
                    message: payload?.error
                )
            }
            if Response.self == DiscardBody.self {
                succeeded = true
                return DiscardBody() as! Response
            }
            do {
                let decoded = try Self.decoder.decode(Response.self, from: data)
                succeeded = true
                return decoded
            } catch {
                throw FitFightAPIError.decoding(error)
            }
        } catch {
            failure = error
            throw error
        }
    }

    private func endpoint(_ path: String) -> URL? {
        guard let baseURL else { return nil }
        var root = baseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if !root.lowercased().contains("/api/v1") {
            root += "/api/v1"
        }
        return URL(string: root + "/" + path)
    }

    private static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }()

    private static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let raw = try container.decode(String.self)
            if let date = fractional.date(from: raw) ?? plain.date(from: raw) { return date }
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Invalid ISO-8601 date \(raw)"
            )
        }
        return decoder
    }()
}

private struct EmptyJSON: Encodable {}

private struct WhoopConnectResponse: Decodable {
    let url: URL
}

private struct StravaConnectResponse: Decodable {
    let url: URL
}

private struct StravaFinishBody: Encodable {
    let code: String
    let state: String
    let scope: String?
}

private struct StravaSharingBody: Encodable {
    let share: Bool
    let shareConsentVersion: Int?
}

/// `POST /fights/{id}/sharing`: the caller's new score state, such as counting or not_sharing.
struct FitFightStravaSharing: Decodable {
    let fightId: UUID
    let scoreState: String

    enum CodingKeys: String, CodingKey {
        case fightId = "fight_id"
        case scoreState = "score_state"
    }
}

/// The words above Share and start and Share and join are consent version 1. Changing them needs a new
/// version here and on the server (STRAVA_SHARE_CONSENT_VERSION).
enum StravaConsent {
    static let version = 1
}

private struct WhoopFinishBody: Encodable {
    let code: String
    let state: String
}

/// `hosted` and `friends` are left out unless set: older servers reject unknown snapshot fields.
private struct FightSnapshotRequest: Encodable {
    let timeZone: String
    let hosted: Bool?
    let friends: Bool?

    enum CodingKeys: String, CodingKey {
        case timeZone = "time_zone"
        case hosted
        case friends
    }
}

private struct ProfileUpdate: Encodable {
    let handle: String?
    let displayName: String?
    let avatarMediaId: UUID?
    let companionId: String?
    let companionPrompt: String?
    let companionImage: FitFightAICompanionSelection?
    let timeZone: String?

    enum CodingKeys: String, CodingKey {
        case handle
        case displayName = "display_name"
        case avatarMediaId = "avatar_media_id"
        case companionId = "companion_id"
        case companionPrompt = "companion_prompt"
        case companionImage = "companion_image"
        case timeZone = "time_zone"
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encodeIfPresent(handle, forKey: .handle)
        try container.encodeIfPresent(displayName, forKey: .displayName)
        try container.encodeIfPresent(avatarMediaId, forKey: .avatarMediaId)
        try container.encodeIfPresent(companionId, forKey: .companionId)
        try container.encodeIfPresent(companionImage, forKey: .companionImage)
        try container.encodeIfPresent(timeZone, forKey: .timeZone)
        if companionId != nil {
            try container.encode(companionPrompt, forKey: .companionPrompt)
        }
    }
}

private struct MediaUploadBody: Encodable {
    let purpose: String
    let kind: String
    let originalFilename: String
    let contentType: String
    let byteSize: Int
    let width: Int
    let height: Int
    let durationMs: Int?
    let sha256: String

    enum CodingKeys: String, CodingKey {
        case purpose, kind, width, height, sha256
        case originalFilename = "original_filename"
        case contentType = "content_type"
        case byteSize = "byte_size"
        case durationMs = "duration_ms"
    }
}

struct FeedPostDestination: Encodable, Hashable {
    let type: String
    let fightId: UUID?

    static var main: FeedPostDestination { FeedPostDestination(type: "main", fightId: nil) }
    static var broadcast: FeedPostDestination { FeedPostDestination(type: "broadcast", fightId: nil) }
    static var friends: FeedPostDestination { FeedPostDestination(type: "friends", fightId: nil) }

    static func fight(_ id: UUID) -> FeedPostDestination {
        FeedPostDestination(type: "fight", fightId: id)
    }

    enum CodingKeys: String, CodingKey {
        case type
        case fightId = "fight_id"
    }
}

private struct FightPostUpdateBody: Encodable {
    let body: String
}

private struct FitFightFeedPeopleResponse: Decodable {
    let people: [FitFightFightPost.Author]
}

private struct FeedPostsBody: Encodable {
    let body: String
    let mediaIds: [UUID]
    let destinations: [FeedPostDestination]
    let taggedUserIds: [UUID]

    enum CodingKeys: String, CodingKey {
        case body
        case mediaIds = "media_ids"
        case destinations
        case taggedUserIds = "tagged_user_ids"
    }
}

private struct FightPostCommentLikeBody: Encodable {
    let liked: Bool
}

private struct FightPostCommentBody: Encodable {
    let body: String
    let parentId: UUID?

    enum CodingKeys: String, CodingKey {
        case body
        case parentId = "parent_id"
    }
}

private struct FightPostReactionBody: Encodable {
    let emoji: String
}

private struct FightPostReportBody: Encodable {
    let reason: String
}

private struct FeedBlockBody: Encodable {
    let userId: UUID

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
    }
}

private struct APIErrorResponse: Decodable {
    var code: String
    var error: String?
    /// strava_invitee_not_eligible: the usernames outside the Strava test.
    var handles: [String]?
}

private struct JoinFightBody: Encodable {
    var code: String?
    var fightId: UUID?
    var start: String?
    var shareConsentVersion: Int?
}

private struct LeaveFightBody: Encodable {
    var fightId: UUID
    var newOwnerId: UUID?
}

private struct AcceptBody: Encodable {
    var personalTarget: Double?
    var start: String?
    var shareConsentVersion: Int?
}

private struct AppleAuthorizationBody: Encodable {
    var authorizationCode: String

    enum CodingKeys: String, CodingKey {
        case authorizationCode = "authorization_code"
    }
}

private struct GoogleIdentityBody: Encodable {
    var idToken: String
    var accessToken: String
    var nonce: String

    enum CodingKeys: String, CodingKey {
        case idToken = "id_token"
        case accessToken = "access_token"
        case nonce
    }
}

private struct FeedbackCommentBody: Encodable {
    var body: String
    var metadata: FitFightFeedbackMetadata
}

private struct FeedbackFixAgentBody: Encodable {
    var metadata: FitFightFeedbackMetadata
}

private struct DiscardBody: Decodable {
    init() {}
}

struct FitFightNotificationDeliveryStatus: Decodable {
    var apnsConfigured: Bool

    enum CodingKeys: String, CodingKey {
        case apnsConfigured = "apns_configured"
    }
}

/// `beta` on the develop database, `production` on main. A String so a later name decodes.
struct FitFightEnvironment: Decodable {
    let environment: String
}

struct FitFightNotificationPreferences: Codable, Equatable {
    var enabled: Bool = true
    var fightInvite: Bool = true
    var ending24h: Bool = true
    var endingWeek: Bool = false
    var fightEnded: Bool = false
    var finalSync: Bool = true
    var fightFinalized: Bool = true
    var mention: Bool = true
    var feedPost: Bool = false
    var postComment: Bool = true
    var commentReply: Bool = true
    var postReaction: Bool = true
    var challengeReminder: Bool = true
    var dailyStatus: Bool = false

    enum CodingKeys: String, CodingKey {
        case enabled = "enabled"
        case fightInvite = "fight_invite"
        case ending24h = "ending_24h"
        case endingWeek = "ending_week"
        case fightEnded = "fight_ended"
        case finalSync = "final_sync"
        case fightFinalized = "fight_finalized"
        case mention = "mention"
        case feedPost = "feed_post"
        case postComment = "post_comment"
        case commentReply = "comment_reply"
        case postReaction = "post_reaction"
        case challengeReminder = "challenge_reminder"
        case dailyStatus = "daily_status"
    }

    init() {}

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        feedPost = try container.decode(Bool.self, forKey: .feedPost)
        postComment = try container.decode(Bool.self, forKey: .postComment)
        commentReply = try container.decode(Bool.self, forKey: .commentReply)
        postReaction = try container.decode(Bool.self, forKey: .postReaction)
        challengeReminder = try container.decode(Bool.self, forKey: .challengeReminder)
        dailyStatus = try container.decode(Bool.self, forKey: .dailyStatus)
        enabled = try container.decodeIfPresent(Bool.self, forKey: .enabled) ?? true
        fightInvite = try container.decodeIfPresent(Bool.self, forKey: .fightInvite) ?? true
        ending24h = try container.decodeIfPresent(Bool.self, forKey: .ending24h) ?? challengeReminder
        endingWeek = try container.decodeIfPresent(Bool.self, forKey: .endingWeek) ?? false
        fightEnded = try container.decodeIfPresent(Bool.self, forKey: .fightEnded) ?? false
        finalSync = try container.decodeIfPresent(Bool.self, forKey: .finalSync) ?? challengeReminder
        fightFinalized = try container.decodeIfPresent(Bool.self, forKey: .fightFinalized) ?? challengeReminder
        mention = try container.decodeIfPresent(Bool.self, forKey: .mention) ?? true
    }
}

struct FitFightNotificationPreferencesUpdate: Encodable {
    var enabled: Bool?
    var fightInvite: Bool?
    var ending24h: Bool?
    var endingWeek: Bool?
    var fightEnded: Bool?
    var finalSync: Bool?
    var fightFinalized: Bool?
    var mention: Bool?
    var feedPost: Bool?
    var postComment: Bool?
    var commentReply: Bool?
    var postReaction: Bool?
    var challengeReminder: Bool?
    var dailyStatus: Bool?

    enum CodingKeys: String, CodingKey {
        case enabled = "enabled"
        case fightInvite = "fight_invite"
        case ending24h = "ending_24h"
        case endingWeek = "ending_week"
        case fightEnded = "fight_ended"
        case finalSync = "final_sync"
        case fightFinalized = "fight_finalized"
        case mention = "mention"
        case feedPost = "feed_post"
        case postComment = "post_comment"
        case commentReply = "comment_reply"
        case postReaction = "post_reaction"
        case challengeReminder = "challenge_reminder"
        case dailyStatus = "daily_status"
    }
}

private struct FitFightDeviceInstallationBody: Encodable {
    var token: String
    var apnsEnvironment: String
    var locale: String
    var permissionStatus: String

    enum CodingKeys: String, CodingKey {
        case token
        case apnsEnvironment = "apns_environment"
        case locale
        case permissionStatus = "permission_status"
    }
}

private struct ProfileSettingsUpdate: Encodable {
    let settings: SharedProfileSettings
    enum CodingKeys: String, CodingKey {
        case competitive, audience, activityAudience = "activity_audience", activityDays = "activity_days", artworkAllowed = "artwork_allowed"
    }
    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(settings.competitive, forKey: .competitive)
        try container.encode(settings.audience, forKey: .audience)
        try container.encode(settings.activityAudience, forKey: .activityAudience)
        try container.encode(settings.activityDays, forKey: .activityDays)
        try container.encode(settings.artworkAllowed, forKey: .artworkAllowed)
    }
}
