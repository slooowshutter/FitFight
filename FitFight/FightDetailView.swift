import Combine
import SwiftUI
import UIKit

enum FightDetailPane: Hashable {
    case stats
    case history
    case feed
    case details

    var title: String {
        switch self {
        case .stats:
            return String(appLocalized: "Stats")
        case .history:
            return String(appLocalized: "History")
        case .feed:
            return String(appLocalized: "Feed")
        case .details:
            return String(appLocalized: "Details")
        }
    }
}

struct FightDetailView: View {
    private let initialFight: Fight
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var steps: HealthKitStepsStore
    @Environment(\.ffTheme) private var theme

    @State private var copiedCode = false
    @State private var copiedLink = false
    @State private var fightsRevision = 0
    @State private var pane: FightDetailPane = .stats
    @State private var showingEdit = false
    @State private var canAdminister = false
    @State private var adminBusy = false
    @State private var confirmOwnerLeave = false
    @State private var confirmFriendLeave = false
    @State private var adminAction: String? = nil
    @StateObject private var fightFeed = FeedStore()
    @State private var isRefreshingFeed = false
    @State private var expandedRounds: Set<String> = []
    @State private var board: SeriesBoard = .wins
    @State private var showsWholeBoard = false
    @State private var placeRound: Fight?
    @State private var showingStrava = false
    @State private var showingActivities = false
    @State private var confirmStopSharing = false
    @State private var sharingBusy = false
    /// The last create came from Restart on Apple Health, so its error shows under that button.
    @State private var restartTried = false
    @ObservedObject private var strava = StravaConnectionStore.shared
    @AppStorage("fight.dismissedLastRounds") private var dismissedLastRounds = ""

    init(fight: Fight, pane: FightDetailPane = .stats) {
        initialFight = fight
        _pane = State(initialValue: pane)
    }

    private var fight: Fight {
        model.detailFight(for: initialFight.id) ?? initialFight
    }

    private var panes: [FightDetailPane] {
        var items: [FightDetailPane] = [.stats]
        if showsHistory {
            items.append(.history)
        }
        items.append(.feed)
        items.append(.details)
        return items
    }

    private var showsHistory: Bool {
        fight.recurring && fight.seriesId != nil && !model.seriesHistory(for: fight).isEmpty
    }

    private var pendingJoin: Bool {
        (fight.status == .invited || fight.pendingJoin) && !model.joined.contains(fight.id)
    }

    private var canLeave: Bool {
        !pendingJoin
            && (fight.status == .live || fight.status == .pending)
    }

    private var isOwner: Bool { fight.inviter?.isYou == true }

    private var otherMembers: [Standing] {
        fight.standings.filter { !$0.person.isYou && !$0.invited }
    }

    private var youDeferred: Bool {
        you?.deferred == true
    }

    var body: some View {
        FFScreen(top: AnyView(nav), refresh: pendingJoin ? nil : fightsRefresh) {
            if pendingJoin {
                JoinFightPreview(
                    fight: fight,
                    joining: model.isJoiningFight,
                    onJoinNow: { Task { await join(start: "now") } },
                    onJoinNext: { Task { await join(start: "next") } },
                    onDismiss: {
                        Task {
                            await model.declineFight(id: fight.id)
                            if (model.createError ?? "").isEmpty {
                                model.openFightID = nil
                            }
                        }
                    },
                    strava: strava.connection(for: session),
                    onConnectStrava: { showingStrava = true }
                )
                .id(fightsRevision)
            } else {
                if let lastRound = model.lastRound(before: fight), !dismissedLastRounds.contains(lastRound.id) {
                    lastRoundNotice(lastRound)
                        .contentShape(Rectangle())
                        .onTapGesture { pane = .history }
                }
                FFSegmented(items: panes, selection: $pane) { item in
                    item.title
                }
                .padding(.bottom, 4)

                switch pane {
                case .stats:
                    statsPane
                case .history:
                    historyPane
                case .feed:
                    if let fightID = UUID(uuidString: fight.id) {
                        FightPostsSection(fightID: fightID, fightFeed: fightFeed)
                    }
                case .details:
                    detailsPane
                }
            }
        }
        .onReceive(model.$fights) { _ in
            fightsRevision += 1
        }
        .onChange(of: fight.id) { _, _ in
            pane = .stats
        }
        .onChange(of: showsHistory) { _, hasHistory in
            if pane == .history && !hasHistory {
                pane = .stats
            }
        }
        .sheet(isPresented: $showingEdit) {
            EditFightView(fight: fight)
                .fitFightTheme(theme)
                .presentationBackground(theme.bg)
        }
        .sheet(isPresented: $showingStrava) {
            StravaSheet()
                .fitFightTheme(theme)
                .presentationBackground(theme.bg)
        }
        .sheet(isPresented: $showingActivities) {
            StravaActivitiesView(fight: fight)
                .fitFightTheme(theme)
                .presentationBackground(theme.bg)
        }
        .task(id: fight.metric.isStrava) {
            // Join, Share and Stop sharing depend on the caller's own Strava connection.
            if fight.metric.isStrava { await strava.refresh(session: session) }
        }
        .pausesReplay(fight.metric.isStrava)
        .confirmationDialog(String(appLocalized: "Stop sharing in this Fight?"), isPresented: $confirmStopSharing, titleVisibility: .visible) {
            Button(String(appLocalized: "Stop sharing"), role: .destructive) {
                Task { await setSharing(false) }
            }
            Button(String(appLocalized: "Cancel"), role: .cancel) {}
        } message: {
            Text(String(appLocalized: "The others see “Not sharing” instead of your total. You stay in the Fight but can’t win it. You can share again later."))
        }
        .task(id: session.authSession?.user.id) {
            canAdminister = false
            guard let accountID = session.authSession?.user.id else { return }
            do {
                let token = try await session.freshAccessToken()
                let capabilities = try await FitFightAPI().fightAdministrationCapabilities(accessToken: token)
                guard session.authSession?.user.id == accountID else { return }
                canAdminister = capabilities.manageFights
            } catch { }
        }
        .confirmationDialog(String(appLocalized: "Stop this Fight?"), isPresented: Binding(
            get: { adminAction != nil }, set: { if !$0 { adminAction = nil } }
        ), titleVisibility: .visible) {
            Button(adminAction == "pause_series" ? String(appLocalized: "Stop future rounds") : String(appLocalized: "Stop current and future rounds"), role: .destructive) {
                let action = adminAction
                adminAction = nil
                Task { await administer(AdministerFightRequest(action: action)) }
            }
        } message: {
            Text(String(appLocalized: "Finalized results are kept. Stopping future rounds lets the current round finish."))
        }
        .confirmationDialog(
            otherMembers.isEmpty ? String(appLocalized: "Delete fight?") : String(appLocalized: "Choose a new owner"),
            isPresented: $confirmOwnerLeave,
            titleVisibility: .visible
        ) {
            if otherMembers.isEmpty {
                Button(String(appLocalized: "Delete"), role: .destructive) {
                    Task { _ = await model.deleteFight(id: fight.id) }
                }
            } else {
                ForEach(otherMembers) { member in
                    Button(member.person.name) {
                        Task { await model.leaveFight(id: fight.id, newOwnerID: member.person.id) }
                    }
                }
            }
            Button(String(appLocalized: "Cancel"), role: .cancel) {}
        } message: {
            Text(otherMembers.isEmpty
                ? String(appLocalized: "You are the only one in this fight. Deleting it can’t be undone.")
                : String(appLocalized: "You own this fight. Pick who takes over, then you leave."))
        }
        .confirmationDialog(String(appLocalized: "Leave this fight?"), isPresented: $confirmFriendLeave, titleVisibility: .visible) {
            Button(String(appLocalized: "Leave fight"), role: .destructive) {
                Task { await model.leaveFight(id: fight.id) }
            }
            Button(String(appLocalized: "Cancel"), role: .cancel) {}
        } message: {
            Text(String(appLocalized: "fight.friend-leave", defaultValue: "This pauses your monthly fight with \(fight.listTitle)."))
        }
        .navigationBarBackButtonHidden(true)
        .toolbar(.hidden, for: .navigationBar)
    }

    private var fightsRefresh: FFRefreshConfig {
        FFRefreshConfig(
            isRefreshing: pane == .feed ? isRefreshingFeed : model.isRefreshingFights,
            message: pane == .feed ? String(appLocalized: "Loading") : model.refreshStatusText,
            error: pane == .feed ? nil : model.refreshError,
            action: {
                if pane == .feed, let fightID = UUID(uuidString: fight.id) {
                    isRefreshingFeed = true
                    defer { isRefreshingFeed = false }
                    await fightFeed.load(session: session, fightID: fightID)
                } else {
                    await model.refreshFights(session: session, steps: steps, trigger: .manual)
                    if model.hostedRounds.contains(where: { $0.id == fight.id }) {
                        try? await model.refreshHostedRounds()
                    }
                }
            }
        )
    }

    private var you: Standing? { model.youStanding(in: fight) }

    private var isPendingSettlement: Bool {
        fight.status == .pending && !youDeferred
    }

    @ViewBuilder
    private var statsPane: some View {
        if fight.metric.ownOnly {
            sharingOffNotice
        }
        Group {
            if youDeferred {
                deferredHero
            } else if fight.status == .pending {
                settlementHero
            } else {
                CompanionFightSummary(fight: fight)
            }
        }
        .id(fightsRevision)

        standingsSection
        daysSection

        if canLeave {
            FFButton(
                title: isOwner && otherMembers.isEmpty && fight.friends != true
                    ? String(appLocalized: "Delete fight") : String(appLocalized: "Leave fight"),
                kind: .ghost,
                fullWidth: true
            ) {
                // A friend round has no owner to hand over: either friend can leave, which pauses it.
                restartTried = false
                if fight.friends == true {
                    confirmFriendLeave = true
                } else if isOwner {
                    confirmOwnerLeave = true
                } else {
                    Task { await model.leaveFight(id: fight.id) }
                }
            }
            .padding(.top, theme.space.lg)
            if !restartTried, let error = model.createError, !error.isEmpty {
                Text(error)
                    .ffType(.caption)
                    .foregroundStyle(theme.emberText)
                    .padding(.top, 10)
            }
        }
    }

    private var standingsSection: some View {
        FFSection(title: String(appLocalized: "Standings")) {
            VStack(alignment: .leading, spacing: theme.space.cardGap) {
                if fight.metric.garminData {
                    GarminAttributionLine()
                }
                if let meta = fight.standingsMeta {
                    Text(meta)
                        .ffType(.caption)
                        .foregroundStyle(theme.textSecondary)
                }
                standingsBands(for: fight)
                ForEach(fight.standings.filter { $0.invited || $0.deferred }) { row in
                    standingRow(index: 0, row: row, contextFight: fight)
                }
                if fight.metric.isStrava {
                    StravaPoweredBy()
                        .frame(maxWidth: .infinity)
                        .padding(.top, 4)
                }
            }
            .id(fightsRevision)
        }
    }

    /// Strava sharing is off: every other member shows Hidden, and the Fight can restart on Apple
    /// Health distance with the same people.
    private var sharingOffNotice: some View {
        let restart = fight.metric.choice.appleHealthRestart
        return VStack(alignment: .leading, spacing: 10) {
            FFNotice(
                text: fight.status == .finished
                    ? String(appLocalized: "Strava sharing is off. Only you see your Strava numbers.")
                    : String(appLocalized: "Strava sharing is off. Only you see your Strava numbers, and this Fight ends without a winner."),
                tone: .neutral,
                systemImage: "eye.slash"
            )
            if let restart, fight.status != .invited {
                FFButton(
                    title: model.isCreatingFight ? String(appLocalized: "Starting…") : String(appLocalized: "Restart on Apple Health"),
                    kind: .secondary,
                    enabled: !model.isCreatingFight,
                    busy: model.isCreatingFight,
                    fullWidth: true
                ) {
                    restartTried = true
                    Task { await model.restartOnAppleHealth(fight, metric: restart) }
                }
                if restartTried, let error = model.createError, !error.isEmpty {
                    Text(error)
                        .ffType(.caption)
                        .foregroundStyle(theme.emberText)
                }
                Text(String(appLocalized: "restart.explain", defaultValue: "Starts a new Fight with the same people, counting \(restart.label.lowercased(with: AppLocalization.locale)) from Apple Health from the start of today."))
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
            }
        }
    }

    @ViewBuilder
    private var historyPane: some View {
        let history = model.seriesHistory(for: fight)
        let stats = SeriesStats(rounds: ([fight] + history).sorted { $0.windowStart > $1.windowStart })
        let ranked = stats.entries.sorted { ($0.value(board), $0.steps) > ($1.value(board), $1.steps) }
        let shown = Array(ranked.enumerated()).filter { showsWholeBoard || $0.offset < 3 || $0.element.person.isYou }

        // Same type as the Stats tab's summary, so History reads like the rest of the fight.
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text([
                    String(appLocalized: "series.rounds", defaultValue: "\(stats.rounds) rounds"),
                    stats.since.map { since in
                        String(appLocalized: "series.since", defaultValue: "since \(since.formatted(Date.FormatStyle.dateTime.day().month(.abbreviated).locale(AppLocalization.locale)))")
                    },
                ].compactMap { $0 }.joined(separator: " · "))
                    .ffType(.label)
                    .foregroundStyle(theme.textSecondary)
                Spacer(minLength: 0)
                Text(String(appLocalized: "series.racers", defaultValue: "\(stats.entries.count) racers"))
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(fullNumber(stats.together))
                    .font(.custom("Nunito-ExtraBold", size: 34, relativeTo: .largeTitle))
                    .monospacedDigit()
                    .foregroundStyle(theme.text)
                Text(String(appLocalized: "steps together"))
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
            }
            .padding(.bottom, 8)
            if !stats.yourPlaces.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text(stats.yourPlaces.count > 10
                        ? String(appLocalized: "Your place, last 10 rounds")
                        : String(appLocalized: "Your place each round"))
                        .ffType(.eyebrow)
                        .foregroundStyle(theme.textTertiary)
                    HStack(spacing: 6) {
                        ForEach(Array(stats.yourPlaces.prefix(10).enumerated()), id: \.offset) { _, place in
                            let medal: (ink: Color, wash: Color)? = switch place.rank {
                            case 1: (theme.medalGold, theme.medalGoldWash)
                            case 2: (theme.medalSilver, theme.medalSilverWash)
                            case 3: (theme.medalBronze, theme.medalBronzeWash)
                            default: nil
                            }
                            Button {
                                placeRound = place.round
                            } label: {
                                Text("\(place.rank)")
                                    .font(.ff(14, 800))
                                    .monospacedDigit()
                                    .foregroundStyle(medal?.ink ?? theme.textDim)
                                    .frame(width: 30, height: 32)
                                    .background(
                                        medal?.wash ?? theme.control,
                                        in: RoundedRectangle(cornerRadius: theme.radius.glyph, style: .continuous)
                                    )
                            }
                            .buttonStyle(FFHapticPlainStyle())
                            .accessibilityLabel(dateSpan(place.round.windowStart, place.round.windowEnd.addingTimeInterval(-1)))
                            .accessibilityValue("\(place.rank)")
                        }
                    }
                }
                .sheet(item: $placeRound) { round in
                    roundSummary(round)
                        .fitFightTheme(theme)
                        .presentationBackground(theme.bg)
                        .presentationDetents([.medium, .large])
                }
            }
        }
        .padding(.top, 4)

        FFSection(title: String(appLocalized: "All time")) {
            FFSegmented(items: SeriesBoard.allCases, selection: $board, fill: true) { item in
                switch item {
                case .wins: return String(appLocalized: "Wins")
                case .podiums: return String(appLocalized: "Podiums")
                case .steps: return String(appLocalized: "Steps")
                }
            }
            ForEach(shown, id: \.element.id) { index, entry in
                ProfileIdentityLink(userID: UUID(uuidString: entry.person.id), source: "standings") {
                    FFLeaderboardRow(
                        rank: index + 1,
                        monogram: entry.person.initials,
                        name: entry.person.name,
                        value: board == .steps
                            ? model.formatScore(entry.steps, metric: fight.metric)
                            : "\(Int(entry.value(board)))",
                        isYou: entry.person.isYou,
                        avatar: AnyView(CompanionAvatar(entry.person, size: 38)),
                        captionAt: { _ in
                            String(appLocalized: "series.rounds", defaultValue: "\(entry.rounds) rounds")
                        }
                    )
                }
            }
            if ranked.count > shown.count || showsWholeBoard {
                showAllButton(expanded: showsWholeBoard, count: ranked.count) { showsWholeBoard.toggle() }
            }
        }

        let records: [(title: String, holder: Person, value: Double, when: String?, mine: String?)] = [
            (String(appLocalized: "Best day"), stats.bestDay),
            (String(appLocalized: "Best round"), stats.bestRound),
        ].compactMap { (title: String, record: SeriesStats.Record) in
            guard let holder = record.holder, record.value > 0 else { return nil }
            let mine = holder.isYou ? nil : record.you.map { value in
                String(appLocalized: "series.your-best", defaultValue: "Your best: \(fullNumber(value))")
            }
            let when = record.start.flatMap { start in record.end.map { dateSpan(start, $0) } }
            return (title, holder, record.value, when, mine)
        }
        let finishes = [
            (String(appLocalized: "Closest finish"), stats.closestFinish),
            (String(appLocalized: "Biggest win"), stats.biggestWin),
        ].compactMap { title, finish in finish.map { (title, $0) } }

        FFSection(title: String(appLocalized: "Records")) {
            FFCard {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(Array(records.enumerated()), id: \.offset) { index, record in
                        if index > 0 { FFDivider(inset: 0) }
                        recordRow(
                            record.title,
                            holder: record.holder,
                            headline: record.holder.isYou ? String(appLocalized: "You") : record.holder.name,
                            value: record.value,
                            when: record.when,
                            mine: record.mine
                        )
                    }
                    ForEach(Array(finishes.enumerated()), id: \.offset) { _, item in
                        FFDivider(inset: 0)
                        recordRow(
                            item.0,
                            holder: item.1.winner,
                            headline: String(
                                appLocalized: "series.over",
                                defaultValue: "\(item.1.winner.isYou ? String(appLocalized: "You") : item.1.winner.name) over \(item.1.runnerUp.isYou ? String(appLocalized: "You") : item.1.runnerUp.name)"
                            ),
                            value: item.1.margin,
                            when: dateSpan(item.1.start, item.1.end)
                        )
                    }
                }
            }
        }

        ForEach(history) { window in
            historyWindowCard(window)
        }
    }

    /// One round at a glance, opened from Your place each round.
    private func roundSummary(_ round: Fight) -> some View {
        let racers = round.standings
            .filter { !$0.invited && !$0.deferred }
            .sorted { ($0.rank ?? .max) < ($1.rank ?? .max) }
        let you = racers.first { $0.person.isYou }
        let detail = { (title: String, value: String) in
            FFGroupedRow(
                title: title,
                trailing: AnyView(
                    Text(value)
                        .font(.ff(17, 800))
                        .monospacedDigit()
                        .foregroundStyle(theme.text)
                )
            )
        }
        return ScrollView {
            VStack(alignment: .leading, spacing: theme.space.cardGap) {
                FFSheetHeader(title: dateSpan(round.windowStart, round.windowEnd.addingTimeInterval(-1))) { placeRound = nil }
                if let rank = you?.rank {
                    Text(String(appLocalized: "series.place-of", defaultValue: "Your place: \(rank) of \(racers.count)"))
                        .ffType(.heading)
                        .foregroundStyle(theme.text)
                }
                // The top three, plus you when you finished lower.
                ForEach(Array(racers.enumerated()).filter { $0.offset < 3 || $0.element.person.isYou }, id: \.element.id) { index, row in
                    FFLeaderboardRow(
                        rank: row.rank ?? index + 1,
                        monogram: row.person.initials,
                        name: row.person.name,
                        value: fullNumber(row.score),
                        isYou: row.person.isYou,
                        avatar: AnyView(CompanionAvatar(row.person, size: 38))
                    )
                }
                FFGroupedRows {
                    detail(String(appLocalized: "Racers"), "\(racers.count)")
                    FFDivider()
                    detail(String(appLocalized: "Steps together"), fullNumber(racers.reduce(0) { $0 + $1.score }))
                    if racers.count > 1 {
                        FFDivider()
                        detail(String(appLocalized: "Won by"), fullNumber(racers[0].score - racers[1].score))
                    }
                    if let you {
                        FFDivider()
                        detail(String(appLocalized: "Your steps"), fullNumber(you.score))
                    }
                }
            }
            .padding(20)
        }
    }

    /// The record and when it was set, then its holder and your own best.
    private func recordRow(_ title: String, holder: Person, headline: String, value: Double, when: String?, mine: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(when.map { "\(title) · \($0)" } ?? title)
                .ffType(.eyebrow)
                .foregroundStyle(theme.textTertiary)
            HStack(spacing: 12) {
                CompanionAvatar(holder, size: 38)
                VStack(alignment: .leading, spacing: 2) {
                    Text(headline)
                        .ffType(.rowTitle)
                        .foregroundStyle(theme.text)
                    if let mine {
                        Text(mine)
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                    }
                }
                Spacer(minLength: 8)
                Text(fullNumber(value))
                    .font(.ff(20, 800))
                    .foregroundStyle(holder.isYou ? theme.mossText : theme.text)
            }
        }
    }

    private func fullNumber(_ value: Double) -> String {
        Int(value.rounded()).formatted(.number.locale(AppLocalization.locale))
    }

    private func dateSpan(_ start: Date, _ end: Date) -> String {
        let day = Date.FormatStyle.dateTime.day().month(.abbreviated).locale(AppLocalization.locale)
        if Calendar.current.isDate(start, inSameDayAs: end) {
            return start.formatted(day.weekday(.abbreviated))
        }
        return "\(start.formatted(day)) - \(end.formatted(day))"
    }

    private func showAllButton(expanded: Bool, count: Int, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(expanded
                ? String(appLocalized: "Show less")
                : String(appLocalized: "series.show-all", defaultValue: "Show all \(count)"))
                .ffType(.label)
                .foregroundStyle(theme.mossText)
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(FFHapticPlainStyle())
    }

    private func lastRoundNotice(_ round: Fight) -> some View {
        let tied = round.rank == 1 && round.isTiedForFirst
        let text: String
        if round.of == 2,
           let you = model.youStanding(in: round),
           let rival = round.standings.first(where: { !$0.person.isYou && !$0.invited && !$0.deferred }) {
            let yours = Int(you.score).formatted(.number.locale(AppLocalization.locale))
            let theirs = Int(rival.score).formatted(.number.locale(AppLocalization.locale))
            text = tied
                ? String(appLocalized: "fight.last-round-draw", defaultValue: "Last round: a draw, \(yours) to \(theirs). New round started. See more in History.")
                : round.rank == 1
                    ? String(appLocalized: "fight.last-round-won", defaultValue: "Last round: you won \(yours) to \(theirs). New round started. See more in History.")
                    : String(appLocalized: "fight.last-round-lost", defaultValue: "Last round: you lost \(yours) to \(theirs). New round started. See more in History.")
        } else {
            text = tied
                ? String(appLocalized: "fight.last-round-tied-place", defaultValue: "Last round: you tied for 1st of \(round.of). New round started. See more in History.")
                : String(appLocalized: "fight.last-round-place", defaultValue: "Last round: you came \(AppModel.ordinal(round.rank)) of \(round.of). New round started. See more in History.")
        }
        // Stored on this phone only, keyed by the finished round's id.
        return FFNotice(text: text, tone: tied ? .neutral : round.rank == 1 ? .moss : .ember, onDismiss: {
            dismissedLastRounds += round.id + " "
        })
    }

    /// `expandable` is a History round: a plain ranking, the top three plus you until Show all.
    @ViewBuilder
    private func standingsBands(for fight: Fight, expandable: Bool = false) -> some View {
        // Hidden, not sharing and no-activity rows have no number, so they rank after everyone else.
        let racing = fight.standings.filter { !$0.invited && !$0.deferred && $0.showsValue }
        let unranked = fight.standings.filter { !$0.invited && !$0.deferred && !$0.showsValue }
        let winners = fight.metric.ownOnly || fight.hasNoWinner ? [] : winnerStandings(in: racing, fight: fight)
        let losers = racing.filter { row in !winners.contains(where: { $0.id == row.id }) }

        VStack(alignment: .leading, spacing: theme.space.cardGap) {
            if expandable {
                let expanded = expandedRounds.contains(fight.id)
                let shown = Array((winners + losers).enumerated()).filter { expanded || $0.offset < 3 || $0.element.person.isYou }
                ForEach(shown, id: \.element.id) { index, row in
                    standingRow(index: index, row: row, contextFight: fight)
                }
                if expanded || racing.count > shown.count {
                    showAllButton(expanded: expanded, count: racing.count) {
                        if expanded {
                            expandedRounds.remove(fight.id)
                        } else {
                            expandedRounds.insert(fight.id)
                        }
                    }
                }
            } else {
                // Steps Fights keep the band even before anyone races; a Strava Fight without a
                // winner, such as while sharing is off, lists everyone plainly.
                if !winners.isEmpty || fight.metric.isSteps {
                    VStack(alignment: .leading, spacing: theme.space.cardGap) {
                        ForEach(Array(winners.enumerated()), id: \.element.id) { index, row in
                            standingRow(index: index, row: row, contextFight: fight, inWinnerBand: true)
                        }
                    }
                    .padding(.horizontal, 4)
                    .padding(.vertical, 4)
                    .background(theme.mossWash, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .continuous))
                    .ffBorder(theme.mossEdge, radius: theme.radius.card)
                }

                if !losers.isEmpty {
                    if !winners.isEmpty {
                        standingsSeparator(for: fight)
                    }
                    ForEach(Array(losers.enumerated()), id: \.element.id) { index, row in
                        standingRow(index: index + winners.count, row: row, contextFight: fight, inWinnerBand: false)
                    }
                }
            }
            ForEach(unranked) { row in
                stateRow(row, contextFight: fight)
            }
        }
    }

    /// A member without a number on screen: Hidden, Not sharing, Disconnected, Removed, or no activity yet.
    private func stateRow(_ row: Standing, contextFight: Fight) -> some View {
        let label: String = switch row.valueState ?? "shown" {
        case "shown":
            contextFight.status == .finished ? String(appLocalized: "No result")
                : contextFight.metric.aggregation == "fastest"
                ? String(appLocalized: "No run yet") : String(appLocalized: "No activity yet")
        case "not_sharing": String(appLocalized: "Not sharing")
        case "disconnected": String(appLocalized: "Disconnected")
        case "removed": String(appLocalized: "Removed")
        default: String(appLocalized: "Hidden")
        }
        return Button {
            if row.person.isYou, contextFight.metric.isStrava { showingActivities = true }
        } label: {
            HStack(spacing: 13) {
                Text("-")
                    .ffType(.button)
                    .foregroundStyle(theme.textFaint)
                    .frame(width: 22)
                CompanionAvatar(row.person, size: 38, pending: true)
                Text(row.person.name)
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                FFPill(label, style: .neutral)
            }
            .padding(.horizontal, 15)
            .padding(.vertical, 12)
            .background(row.person.isYou ? theme.mossWash : theme.card, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .continuous))
            .ffBorder(row.person.isYou ? theme.mossEdge : theme.hairline, radius: theme.radius.card)
            .contentShape(Rectangle())
        }
        .buttonStyle(FFHapticPlainStyle())
        .disabled(!(row.person.isYou && contextFight.metric.isStrava))
        .accessibilityElement(children: .combine)
    }

    private func standingsSeparator(for fight: Fight) -> some View {
        HStack(spacing: 10) {
            Text(standingsSeparatorLabel(for: fight))
                .ffType(.eyebrow)
                .foregroundStyle(theme.textTertiary)
            Rectangle()
                .fill(theme.track)
                .frame(height: 1)
        }
        .padding(.vertical, 2)
    }

    private func standingsSeparatorLabel(for fight: Fight) -> String {
        if fight.status == .live {
            return String(appLocalized: "fight.standings-chasing", defaultValue: "Chasing the lead")
        }
        return String(appLocalized: "fight.standings-everyone-else", defaultValue: "Everyone else")
    }

    private func winnerStandings(in racing: [Standing], fight: Fight) -> [Standing] {
        guard !racing.isEmpty else { return [] }
        if fight.status == .finished || fight.status == .pending {
            let leaders = racing.filter { $0.rank == 1 }
            if !leaders.isEmpty { return leaders }
        }
        let scores = racing.map(\.score)
        let topScore = (fight.metric.lowerWins ? scores.min() : scores.max()) ?? 0
        return racing.filter { $0.score == topScore }
    }

    @ViewBuilder
    private func historyWindowCard(_ window: Fight) -> some View {
        FFSection(title: historyWindowTitle(window)) {
            FFCard {
                VStack(alignment: .leading, spacing: theme.space.cardGap) {
                    HStack(alignment: .top, spacing: 12) {
                        FFResultGlyph(model.fightResult(for: window))
                        VStack(alignment: .leading, spacing: 4) {
                            Text(window.deadlineLabel)
                                .ffType(.caption)
                                .foregroundStyle(theme.textSecondary)
                            Text(historyWindowResult(window))
                                .ffType(.rowTitle)
                                .foregroundStyle(theme.text)
                        }
                        Spacer(minLength: 0)
                    }
                    standingsBands(for: window, expandable: true)
                }
            }
        }
    }

    private func historyWindowTitle(_ window: Fight) -> String {
        dateSpan(window.windowStart, window.windowEnd.addingTimeInterval(-1))
    }

    private func historyWindowResult(_ window: Fight) -> String {
        let leaders = winnerStandings(
            in: window.standings.filter { !$0.invited && !$0.deferred },
            fight: window
        )
        if leaders.count > 1 {
            return String(appLocalized: "Tied")
        }
        if let winner = leaders.first {
            return winner.person.isYou
                ? String(appLocalized: "You won")
                : String(
                    appLocalized: "fight.history-winner",
                    defaultValue: "\(winner.person.name) won"
                )
        }
        return String(appLocalized: "No result yet")
    }

    @ViewBuilder
    private var daysSection: some View {
        FFSection(title: String(appLocalized: "Every day so far")) {
            daysCard(initialKind: isPendingSettlement ? .pace : nil)
        }
    }

    private var nav: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .top, spacing: 8) {
                Button { model.openFightID = nil } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(theme.text)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(FFHapticPlainStyle())
                .accessibilityLabel(String(appLocalized: "Back"))
                VStack(alignment: .leading, spacing: 3) {
                    Text(fight.listTitle)
                        .font(.custom("Nunito-ExtraBold", size: 18, relativeTo: .headline))
                        .foregroundStyle(theme.text)
                        .fixedSize(horizontal: false, vertical: true)
                    if !pendingJoin, fight.hasAction, fight.actionText != fight.listTitle {
                        Text(fight.actionText)
                            .font(.custom("Nunito-Bold", size: 12, relativeTo: .caption))
                            .foregroundStyle(theme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                if canAdminister, !pendingJoin {
                    Menu {
                        Button(fight.suggested ? String(appLocalized: "Remove suggestion") : String(appLocalized: "Suggest")) {
                            Task { await model.setFightSuggested(id: fight.id, suggested: !fight.suggested) }
                        }
                        .disabled(!fight.suggested && fight.visibility != "joinable")
                        if fight.visibility != "joinable" {
                            Text(String(appLocalized: "Only public Fights can be suggested."))
                        }
                        // Strava Fights stay invite-only and one-off; the server refuses both changes.
                        if !fight.metric.isStrava {
                            Button(fight.visibility == "joinable" ? String(appLocalized: "Make private") : String(appLocalized: "Make public")) {
                                Task { await administer(AdministerFightRequest(visibility: fight.visibility == "joinable" ? "invite_only" : "joinable")) }
                            }
                            Button(fight.recurring ? String(appLocalized: "Turn recurrence off") : String(appLocalized: "Turn recurrence on")) {
                                Task { await administer(AdministerFightRequest(recurring: !fight.recurring)) }
                            }
                        }
                        Button(String(appLocalized: "Stop future rounds"), role: .destructive) { adminAction = "pause_series" }
                        Button(String(appLocalized: "Stop current and future rounds"), role: .destructive) { adminAction = "stop_round" }
                            .disabled(fight.status == .finished)
                    } label: {
                        Image(systemName: "slider.horizontal.3").frame(width: 44, height: 44).foregroundStyle(theme.mossText)
                    }.disabled(adminBusy).accessibilityLabel(String(appLocalized: "Manage Fight"))
                }
                if fight.canOwnerEdit || (fight.friends == true && fight.status == .live), !pendingJoin {
                    Button {
                        model.createError = nil
                        showingEdit = true
                    } label: {
                        Text(String(appLocalized: "Edit"))
                            .ffType(.label)
                            .foregroundStyle(theme.mossText)
                            .frame(height: 44)
                    }
                    .buttonStyle(FFHapticPlainStyle())
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, theme.space.screenPadding)
        .padding(.bottom, 4)
        .background(theme.bg)
    }

    private func administer(_ input: AdministerFightRequest) async {
        guard !adminBusy, let fightID = UUID(uuidString: fight.id) else { return }
        adminBusy = true
        defer { adminBusy = false }
        do {
            let token = try await session.freshAccessToken()
            _ = try await FitFightAPI().administerFight(fightID: fightID, input: input, accessToken: token)
            await model.refreshFromServer()
        } catch { model.createError = error.localizedDescription }
    }

    private var joinRoundNext: String {
        Fight.deadlineStamp(fight.windowEnd)
    }

    private func join(start: String) async {
        await model.acceptFight(id: fight.id, start: start)
        if (model.createError ?? "").isEmpty {
            model.joined.insert(fight.id)
        }
    }

    private var settlementHero: some View {
        FFCard(padding: 24) {
            VStack(alignment: .leading, spacing: 10) {
                FFResultGlyph(.pending)
                Text(fight.kickerEmphasis)
                    .ffType(.title)
                    .foregroundStyle(settlementTitleColor)
                Text(fight.deadlineLabel)
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
                if fight.metric.isStrava {
                    // Strava totals can still move: late uploads count, so there is no early result.
                    Text(fight.listSubtitle)
                        .ffType(.caption)
                        .foregroundStyle(theme.goldInk)
                } else if let grace = fight.graceEndsAt {
                    TimelineView(.periodic(from: .now, by: 30)) { context in
                        if grace > context.date {
                            Text(
                                String(
                                    appLocalized: "fight.sync-time-left",
                                    defaultValue: "\(RemainingTime.phrase(from: context.date, until: grace)) left to sync"
                                )
                            )
                            .ffType(.caption)
                            .foregroundStyle(theme.goldInk)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var settlementTitleColor: Color {
        if fight.metric.isStrava { return theme.text }
        guard let you, you.finalStepsComplete == true else { return theme.emberText }
        let racers = fight.standings.filter { !$0.invited && !$0.deferred && $0.person.id != you.person.id }
        if racers.contains(where: { $0.score > you.score }) { return theme.emberText }
        return racers.contains { $0.score == you.score } ? theme.text : theme.mossText
    }

    private var deferredHero: some View {
        FFCard(padding: 24) {
            VStack(alignment: .leading, spacing: 8) {
                FFTag(String(appLocalized: "Next round"))
                Text(String(appLocalized: "You start next round"))
                    .ffType(.title)
                    .foregroundStyle(theme.text)
                Text(
                    String(
                        appLocalized: "fight.deferred-copy",
                        defaultValue: "Your steps count from \(joinRoundNext). This round’s standings are still visible."
                    )
                )
                .ffType(.caption)
                .foregroundStyle(theme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var detailsPane: some View {
        let timeZone = fight.timeZone.flatMap(TimeZone.init(identifier:)) ?? .current
        let dateFormat = Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: timeZone)
            .locale(AppLocalization.locale)
        let participantCount = fight.standings.filter { !$0.invited && !$0.deferred }.count

        return VStack(alignment: .leading, spacing: theme.space.cardGap) {
            FFSectionHeader(title: String(appLocalized: "Details"))
            FFGroupedRows {
                if !fight.metric.isSteps {
                    FFGroupedRow(
                        title: String(appLocalized: "What counts"),
                        subtitle: fight.metric.choice.summary,
                        systemImage: FightMeasure(fight.metric.choice).systemImage,
                        subtitleTone: .neutral
                    )
                    if let group = fight.metric.sportGroup, fight.metric.aggregation != "fastest" {
                        FFDivider()
                        FFGroupedRow(
                            title: String(appLocalized: "Sport"),
                            subtitle: "\(FightSport.label(group)) · \(FightSport.detail(group))",
                            systemImage: "sportscourt",
                            subtitleTone: .neutral
                        )
                    }
                    FFDivider()
                }
                FFGroupedRow(
                    title: String(appLocalized: "Start"),
                    subtitle: fight.windowStart.formatted(dateFormat),
                    systemImage: "calendar",
                    subtitleTone: .neutral
                )
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "End"),
                    subtitle: fight.windowEnd.formatted(dateFormat),
                    systemImage: "calendar.badge.checkmark",
                    subtitleTone: .neutral
                )
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "Time zone"),
                    subtitle: timeZone.identifier,
                    systemImage: "globe",
                    subtitleTone: .neutral
                )
                if let creator = fight.inviter {
                    FFDivider()
                    FFGroupedRow(
                        title: String(appLocalized: "Created by"),
                        subtitle: creator.isYou ? String(appLocalized: "You") : creator.name,
                        systemImage: "person",
                        subtitleTone: .neutral
                    )
                }
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "Participants"),
                    subtitle: String(
                        appLocalized: "fight.participant-count",
                        defaultValue: "\(participantCount) in this fight"
                    ),
                    systemImage: "person.2",
                    subtitleTone: .neutral
                )
            }
            if fight.metric.isStrava {
                stravaSharingSection
            } else if fight.joinCode != nil, fight.friends != true {
                // A Strava Fight has no code and no link: only people invited by username join it.
                FFSection(title: String(appLocalized: "Share")) {
                    shareCard
                }
            }
        }
    }

    /// Stop sharing withdraws your consent in this Fight; Share again gives it under the same words.
    @ViewBuilder
    private var stravaSharingSection: some View {
        let state = you?.valueState ?? "shown"
        let open = fight.status == .live || fight.status == .pending
        if let you, !you.invited, !fight.metric.ownOnly, open, state == "shown" || state == "not_sharing" {
            FFSection(title: String(appLocalized: "Your Strava total")) {
                VStack(alignment: .leading, spacing: 10) {
                    if state == "not_sharing" {
                        Text(fight.metric.choice.consent)
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        FFButton(
                            title: String(appLocalized: "Share again"),
                            kind: .primary,
                            enabled: !sharingBusy,
                            busy: sharingBusy,
                            fullWidth: true
                        ) {
                            Task { await setSharing(true) }
                        }
                    } else {
                        Text(String(appLocalized: "The members of this Fight see your total, daily progress and place. Never your activities or maps."))
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        FFButton(
                            title: String(appLocalized: "Stop sharing"),
                            kind: .ghost,
                            enabled: !sharingBusy,
                            busy: sharingBusy,
                            fullWidth: true
                        ) {
                            confirmStopSharing = true
                        }
                    }
                    if let error = model.createError, !error.isEmpty {
                        Text(error)
                            .ffType(.caption)
                            .foregroundStyle(theme.emberText)
                    }
                }
            }
        }
    }

    private func setSharing(_ share: Bool) async {
        sharingBusy = true
        defer { sharingBusy = false }
        _ = await model.setStravaSharing(id: fight.id, share: share)
    }

    private var shareCard: some View {
        FFCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                if let code = fight.joinCode {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Fight code")
                                .ffType(.rowTitle)
                                .foregroundStyle(theme.text)
                            Text("Anyone with the code or invite link can join.")
                                .ffType(.caption)
                                .foregroundStyle(theme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer()
                        Button {
                            UIPasteboard.general.string = code
                            copiedCode = true
                        } label: {
                            Text(copiedCode ? String(appLocalized: "Copied") : code)
                                .ffType(.heading)
                                .foregroundStyle(theme.mossText)
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                                .frame(minHeight: 44)
                        }
                        .buttonStyle(FFHapticPlainStyle())
                        .accessibilityLabel(String(appLocalized: "Copy code"))
                        .accessibilityValue(code)
                    }
                    let url = APIConfig.joinShareURL(code: code, referralCode: session.profile?.referralCode)
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Link")
                                .ffType(.caption)
                                .foregroundStyle(theme.textSecondary)
                            Text(url.absoluteString)
                                .ffType(.caption)
                                .foregroundStyle(theme.textSecondary)
                                .lineLimit(1)
                        }
                        Spacer()
                        Button {
                            UIPasteboard.general.string = url.absoluteString
                            copiedLink = true
                        } label: {
                            Text(copiedLink ? String(appLocalized: "Copied") : String(appLocalized: "Copy link"))
                                .ffType(.caption)
                                .foregroundStyle(theme.mossText)
                        }
                        .buttonStyle(FFHapticPlainStyle())
                    }
                    ShareLink(item: url) {
                        Label(String(appLocalized: "Share fight"), systemImage: "square.and.arrow.up")
                            .ffType(.label)
                            .foregroundStyle(theme.mossText)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func standingRow(
        index: Int,
        row: Standing,
        contextFight: Fight,
        inWinnerBand: Bool = false
    ) -> some View {
        if row.person.isYou, contextFight.metric.isStrava, !row.invited {
            // Your own row opens your counted activities, which only you see.
            Button { showingActivities = true } label: {
                if contextFight.metric.ownOnly || row.rank == nil && contextFight.status == .finished {
                    // No place to show: sharing is off, or your number left a finished Fight.
                    HStack(spacing: 13) {
                        Text("-")
                            .ffType(.button)
                            .foregroundStyle(theme.textFaint)
                            .frame(width: 22)
                        CompanionAvatar(row.person, size: 38)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(row.person.name)
                                .ffType(.rowTitle)
                                .foregroundStyle(theme.text)
                                .lineLimit(1)
                            Text(String(appLocalized: "Only you see this"))
                                .ffType(.micro)
                                .foregroundStyle(theme.textSecondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(model.formatScore(row.score, metric: contextFight.metric))
                            .font(.ff(17, 800))
                            .tracking(17 * -0.02)
                            .foregroundStyle(theme.text)
                    }
                    .padding(.horizontal, 15)
                    .padding(.vertical, 12)
                    .background(theme.mossWash, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .continuous))
                    .ffBorder(theme.mossEdge, radius: theme.radius.card)
                } else {
                    FFLeaderboardRow(
                        rank: contextFight.status == .finished ? (row.rank ?? (index + 1)) : index + 1,
                        monogram: row.person.initials,
                        name: row.person.name,
                        value: model.formatScore(row.score, metric: contextFight.metric),
                        isYou: true,
                        avatar: AnyView(CompanionAvatar(row.person, size: 38)),
                        captionAt: { _ in String(appLocalized: "Tap for your activities") },
                        radius: inWinnerBand ? theme.radius.card - 4 : theme.radius.card
                    )
                }
            }
            .buttonStyle(FFHapticPlainStyle())
        } else {
            otherStandingRow(index: index, row: row, contextFight: contextFight, inWinnerBand: inWinnerBand)
        }
    }

    private func otherStandingRow(
        index: Int,
        row: Standing,
        contextFight: Fight,
        inWinnerBand: Bool
    ) -> some View {
        ProfileIdentityLink(userID: UUID(uuidString: row.person.id), source: "standings") {
            if row.invited || row.deferred {
                HStack(spacing: 13) {
                    Text("-")
                        .ffType(.button)
                        .foregroundStyle(theme.textFaint)
                        .frame(width: 22)
                    CompanionAvatar(row.person, size: 38, pending: true)
                    Text(row.person.name)
                        .ffType(.rowTitle)
                        .foregroundStyle(theme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    FFPill(
                        row.deferred ? String(appLocalized: "Next round") : String(appLocalized: "Invited"),
                        style: .gold
                    )
                }
                .padding(.horizontal, 15)
                .padding(.vertical, 12)
                .background(theme.card, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .continuous))
                .ffBorder(theme.hairline, radius: theme.radius.card)
            } else if contextFight.status == .pending, !contextFight.metric.isStrava {
                pendingStandingRow(
                    row,
                    contextFight: contextFight,
                    radius: inWinnerBand ? theme.radius.card - 4 : theme.radius.card
                )
            } else {
                FFLeaderboardRow(
                    rank: contextFight.status == .finished ? (row.rank ?? (index + 1)) : index + 1,
                    monogram: row.person.initials,
                    name: row.person.name,
                    value: model.formatScore(row.score, metric: contextFight.metric),
                    isYou: row.person.isYou,
                    trophies: model.trophies(in: contextFight)[row.person.id] ?? 0,
                    avatar: AnyView(CompanionAvatar(row.person, size: 38)),
                    captionUrgent: !inWinnerBand && row.person.isYou && contextFight.status == .live,
                    captionAt: { now in
                        model.formatStandingFreshness(row, fight: contextFight, now: now)
                    },
                    radius: inWinnerBand ? theme.radius.card - 4 : theme.radius.card
                )
            }
        }
    }

    private func pendingStandingRow(_ row: Standing, contextFight: Fight, radius: CGFloat) -> some View {
        let needsSync = row.finalStepsComplete != true
        // A missing final sync keeps its last synced total, so it counts toward every rank.
        let rank = contextFight.standings.filter { !$0.invited && !$0.deferred && $0.score > row.score }.count + 1
        return HStack(spacing: 13) {
            Text(needsSync ? "-" : "\(rank)")
                .ffType(.button)
                .foregroundStyle(needsSync ? theme.textFaint : (rank == 1 ? theme.gold : theme.textTertiary))
                .frame(width: 22)
            CompanionAvatar(row.person, size: 38, pending: needsSync)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.person.name)
                    .ffType(.rowTitle)
                    .foregroundStyle(needsSync ? theme.textSecondary : theme.text)
                    .lineLimit(1)
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    Text(model.formatStandingFreshness(row, fight: contextFight, now: context.date))
                        .ffType(.micro)
                        .foregroundStyle(needsSync && row.person.isYou ? theme.emberText : theme.textSecondary)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            FFPill(
                needsSync
                    ? String(appLocalized: "fight.pending-sync", defaultValue: "Pending")
                    : String(appLocalized: "Synced"),
                style: needsSync ? .gold : .neutral
            )
            Text(model.formatScore(row.score, metric: contextFight.metric))
                .font(.ff(17, 800))
                .tracking(17 * -0.02)
                .foregroundStyle(theme.text)
        }
        .padding(.horizontal, 15)
        .padding(.vertical, 12)
        .background(
            row.person.isYou ? theme.mossWash : theme.card,
            in: RoundedRectangle(cornerRadius: radius, style: .continuous)
        )
        .ffBorder(row.person.isYou ? theme.mossEdge : theme.hairline, radius: radius)
    }

    private func daysCard(initialKind: FightDayChartKind? = nil) -> some View {
        FFCard {
            VStack(alignment: .leading, spacing: 12) {
                if fight.metric.garminData {
                    GarminAttributionLine()
                }
                FightDayChartsView(
                    days: fight.days, standings: fight.standings.filter(\.showsValue), initialKind: initialKind,
                    metric: fight.metric
                ) { value in
                    model.formatScore(value, metric: fight.metric)
                }
            }
        }
    }
}

/// Title, rules, and Join — used before someone is in the fight. Not the live Stats view.
struct JoinFightPreview: View {
    let fight: Fight
    var joining: Bool
    let onJoinNow: () -> Void
    let onJoinNext: () -> Void
    let onDismiss: () -> Void
    /// A Strava Fight's invite: the caller's connection decides Share and join or Connect Strava to join.
    var strava: FitFightStravaConnection? = nil
    var onConnectStrava: () -> Void = {}

    @EnvironmentObject private var model: AppModel
    @Environment(\.ffTheme) private var theme

    var body: some View {
        FFCard(padding: 20) {
            VStack(alignment: .leading, spacing: 20) {
                VStack(spacing: 8) {
                    Text(fight.listTitle)
                        .ffType(.title)
                        .foregroundStyle(theme.text)
                    if let pitch = fight.invitePitch {
                        Text(pitch)
                            .ffType(.body)
                            .foregroundStyle(theme.textSecondary)
                    }
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)

                VStack(alignment: .leading, spacing: 8) {
                    Text(
                        fight.metric.isSteps
                            ? String(
                                appLocalized: "fight.duration-rule",
                                defaultValue: "\(fight.durationLabel) · Most steps wins"
                            )
                            : "\(fight.durationLabel) · \(fight.metric.choice.summary)"
                    )
                    .ffType(.label)
                    .foregroundStyle(theme.text)
                    ForEach(fight.metric.choice.countingRules, id: \.self) { rule in
                        Text(rule)
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Group {
                        if fight.pendingJoin || fight.suggested {
                            Text(verbatim: "\(Fight.deadlineStamp(fight.windowStart)) → \(Fight.deadlineStamp(fight.windowEnd))")
                        } else {
                            Text(fight.deadlineLabel)
                        }
                    }
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
                    if fight.recurring && (fight.pendingJoin || fight.suggested) {
                        Text(String(appLocalized: "Repeats until you leave. Each round has its own result."))
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                    }
                    if fight.hasAction, fight.actionText != fight.listTitle {
                        Text(fight.actionText)
                            .ffType(.body)
                            .foregroundStyle(theme.text)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Rectangle().fill(theme.line).frame(height: 1)

                if fight.pendingJoin || fight.suggested {
                    Text(fight.metric.choice.joinNotice)
                        .ffType(.caption)
                        .foregroundStyle(theme.textSecondary)
                }

                VStack(alignment: .leading, spacing: 16) {
                    if fight.metric.isStrava {
                        stravaJoin
                    } else if fight.offersJoinNext {
                        VStack(alignment: .leading, spacing: 10) {
                            Text(
                                String(
                                    appLocalized: "fight.join-now-copy",
                                    defaultValue: "This round started \(joinRoundStarted). Join now and your steps count from that date."
                                )
                            )
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                            FFScreenCTA(
                                title: joining ? String(appLocalized: "Joining…") : String(appLocalized: "Join this round"),
                                busy: joining,
                                action: onJoinNow
                            )
                        }
                        VStack(alignment: .leading, spacing: 10) {
                            Text(
                                String(
                                    appLocalized: "fight.join-next-copy",
                                    defaultValue: "Or start next round, from \(joinRoundNext)."
                                )
                            )
                            .ffType(.caption)
                            .foregroundStyle(theme.textSecondary)
                            FFButton(
                                title: String(appLocalized: "Start next round"),
                                kind: .secondary,
                                enabled: !joining,
                                fullWidth: true,
                                action: onJoinNext
                            )
                        }
                    } else {
                        FFScreenCTA(
                            title: joining
                                ? String(appLocalized: "Joining…")
                                : (fight.pendingJoin ? String(appLocalized: "Join fight") : String(appLocalized: "Accept challenge")),
                            busy: joining,
                            action: onJoinNow
                        )
                    }
                }
                FFButton(
                    title: fight.pendingJoin ? String(appLocalized: "Not now") : String(appLocalized: "Decline"),
                    kind: .ghost,
                    enabled: !joining,
                    fullWidth: true,
                    action: onDismiss
                )
                if let error = model.createError, !error.isEmpty {
                    Text(error)
                        .ffType(.caption)
                        .foregroundStyle(theme.emberText)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var joinRoundStarted: String {
        Fight.deadlineStamp(fight.windowStart)
    }

    private var joinRoundNext: String {
        Fight.deadlineStamp(fight.windowEnd)
    }

    /// Share and join under the consent words, or what is missing first. Until someone joins they see
    /// names only, no numbers.
    @ViewBuilder
    private var stravaJoin: some View {
        if let strava, strava.ownOnly {
            FFNotice(text: String(appLocalized: "Strava sharing is off right now, so nobody can join Strava Fights."), tone: .neutral, systemImage: "eye.slash")
        } else if let strava, strava.available, !strava.tester {
            FFNotice(text: String(appLocalized: "Strava is in a small test right now. It opens to more people later."), tone: .neutral, systemImage: "hourglass")
        } else if strava?.connected == true && strava?.activitiesAllowed == true {
            VStack(alignment: .leading, spacing: 10) {
                Text(fight.metric.choice.consent)
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                FFScreenCTA(
                    title: joining ? String(appLocalized: "Joining…") : String(appLocalized: "Share and join"),
                    busy: joining,
                    action: onJoinNow
                )
            }
        } else {
            VStack(alignment: .leading, spacing: 10) {
                Text(String(appLocalized: "This Fight counts Strava activities. Connect Strava, then come back here to join."))
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                FFScreenCTA(title: String(appLocalized: "Connect Strava to join"), action: onConnectStrava)
            }
        }
    }
}
