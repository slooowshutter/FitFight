import Charts
import SwiftUI

/// Marc's analytics inside Profile > Dashboard. The server defines every section, card and
/// chart, so new ones need no app update. The copy is English only, so it uses verbatim text.
struct AdminDashboardView: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    /// Starts on Production and remembers the switch. A new key, so a Staging choice saved by
    /// an earlier build doesn't stick.
    @AppStorage("fitfight.admin-dashboard.environment") private var server = Server.production
    @State private var sectionID = "overview"
    /// The sections listed by the last payload. Empty until the first one loads.
    @State private var sections: [FitFightAdminDashboard.Section] = []
    /// The period of the charts over time only. Cards and breakdowns name their own fixed span.
    @State private var timeframe = Timeframe.month
    /// The bucket of the charts over time. Auto lets the server pick by period.
    @State private var granularity = Granularity.auto
    /// The period and bucket of the loaded payload, so its charts over time dim while others load.
    @State private var loaded = ""
    /// The chart whose page is open.
    @State private var openChartID: String?
    /// The card whose page is open.
    @State private var openCardID: String?
    @State private var dashboard: FitFightAdminDashboard?
    @State private var loading = false
    @State private var failure: String?
    /// Refresh and Retry bump this to rerun the load task.
    @State private var reloads = 0
    @State private var showingFounderFights = false

    enum Server: String, CaseIterable {
        case production, staging

        var title: String { self == .production ? "Production" : "Staging" }
        /// Both read through Vercel's preview branch address, which always serves the newest
        /// `preview` backend: staging from its own database, production through its read-only
        /// connection, so new charts reach production data without `main`. staging.fitfight.app
        /// is pinned to a hand-picked deployment in Vercel.
        var baseURL: URL? {
            URL(string: "https://fit-fight-git-preview-blendai.vercel.app")
        }
    }

    enum Timeframe: CaseIterable {
        case week, month, quarter, year, all
    }

    enum Granularity: String, CaseIterable {
        case auto, day, week, month
    }

    private var request: String { "\(days)-\(granularity.rawValue)" }

    private var days: Int {
        switch timeframe {
        case .week: return 7
        case .month: return 30
        case .quarter: return 90
        case .year: return 365
        // The server starts the charts at the first signup.
        case .all: return 3650
        }
    }

    /// Only the payload for the selected environment and section, so an earlier section's cards
    /// never sit under a newly selected chip while its data loads. Another period keeps the cards
    /// and breakdowns, which don't depend on it, and dims the charts over time until it loads.
    private var shown: FitFightAdminDashboard? {
        guard let dashboard, dashboard.section == sectionID,
              dashboard.environment == server.rawValue else { return nil }
        return dashboard
    }

    var body: some View {
        VStack(alignment: .leading, spacing: theme.space.cardGap) {
            FreeCharactersRow()
            FFGroupedRows {
                FFGroupedRow(
                    title: "Founder fights",
                    subtitle: "Everyone fighting Marc on \(AppVersion.backend == "prod" ? "Production" : "Staging"), and his record.",
                    subtitleTone: .neutral,
                    trailing: AnyView(FFChevron()),
                    action: { showingFounderFights = true }
                )
            }
            controls
            statusLine
            if let failure {
                FFNotice(text: failure, tone: .ember, systemImage: "exclamationmark.triangle")
                FFButton(title: "Retry", kind: .secondary) { reloads += 1 }
            }
            if let dashboard = shown {
                LazyVGrid(
                    columns: [
                        GridItem(.flexible(), spacing: 12, alignment: .top),
                        GridItem(.flexible(), spacing: 12, alignment: .top),
                    ],
                    spacing: 12
                ) {
                    ForEach(dashboard.cards) { card in
                        cardTile(card)
                    }
                }
                // The server's first chart decides which group leads, so Retention keeps its curves on top.
                if dashboard.charts.first?.xKind == "date" {
                    trendGroup(dashboard)
                    breakdownGroup(dashboard)
                } else {
                    breakdownGroup(dashboard)
                    trendGroup(dashboard)
                }
                ForEach(dashboard.tables ?? []) { table in
                    AdminTableCard(table: table, server: server)
                        .id("\(server.rawValue)-\(table.id)")
                }
            } else if loading && failure == nil {
                ProgressView()
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 40)
            }
        }
        .task(id: "\(server)-\(sectionID)-\(request)-\(reloads)") {
            await load()
        }
        .navigationDestination(item: $openChartID) { id in
            if let dashboard = shown, let chart = dashboard.charts.first(where: { $0.id == id }) {
                AdminDetailView(title: chart.title, definition: chart.definition, example: chart.example, note: chart.note) {
                    AdminChart(chart: chart, bucket: dashboard.bucket, interactive: true, height: 260)
                }
            }
        }
        .navigationDestination(item: $openCardID) { id in
            if let card = shown?.cards.first(where: { $0.id == id }) {
                AdminDetailView(title: card.title, definition: card.definition, example: card.example, note: card.note) {
                    cardFigure(card)
                }
            }
        }
        .navigationDestination(isPresented: $showingFounderFights) { FounderFightsView() }
    }

    @ViewBuilder
    private var controls: some View {
        FFSegmented(items: Server.allCases, selection: $server) { $0.title }
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(sections, id: \.id) { item in
                    let on = item.id == sectionID
                    Button {
                        sectionID = item.id
                    } label: {
                        Text(verbatim: item.title)
                            .ffType(.caption)
                            .fontWeight(.heavy)
                            .foregroundStyle(on ? theme.mossOn : theme.chipInk)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 7)
                            .background(on ? theme.mossFill : theme.chip, in: Capsule())
                            .overlay {
                                Capsule().strokeBorder(on ? theme.chipEdgeOn : theme.chipEdge, lineWidth: 1)
                            }
                    }
                    .buttonStyle(FFHapticPlainStyle())
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
    }

    private var statusLine: some View {
        let time = shown.map { " · " + $0.generatedAt.formatted(date: .omitted, time: .shortened) } ?? ""
        return HStack(spacing: 8) {
            Text(verbatim: "\(server.title)\(time)")
                .ffType(.caption)
                .foregroundStyle(theme.textSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            if loading {
                ProgressView()
                    .controlSize(.small)
            }
            Button {
                reloads += 1
            } label: {
                Image(systemName: "arrow.clockwise")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(theme.textSecondary)
                    .frame(width: 32, height: 32)
                    .background(theme.control, in: Circle())
            }
            .buttonStyle(FFHapticPlainStyle())
            .accessibilityLabel(Text(verbatim: "Refresh"))
        }
    }

    /// Charts over time under the period picker, which scopes only them. A new period dims
    /// them until it loads.
    @ViewBuilder
    private func trendGroup(_ dashboard: FitFightAdminDashboard) -> some View {
        let trends = dashboard.charts.filter { $0.xKind == "date" }
        if !trends.isEmpty {
            groupTitle("Over time")
            FFSegmented(items: Timeframe.allCases, selection: $timeframe) { item in
                switch item {
                case .week: "7D"
                case .month: "30D"
                case .quarter: "90D"
                case .year: "1Y"
                case .all: "All"
                }
            }
            FFSegmented(items: Granularity.allCases, selection: $granularity) { item in
                switch item {
                case .auto: "Auto"
                case .day: "Day"
                case .week: "Week"
                case .month: "Month"
                }
            }
            ForEach(trends) { chart in
                chartCard(chart, bucket: dashboard.bucket)
            }
            .opacity(loaded == request ? 1 : 0.4)
        }
    }

    /// Charts with fixed spans named in their titles.
    @ViewBuilder
    private func breakdownGroup(_ dashboard: FitFightAdminDashboard) -> some View {
        let breakdowns = dashboard.charts.filter { $0.xKind != "date" }
        if !breakdowns.isEmpty {
            groupTitle("Breakdowns")
            ForEach(breakdowns) { chart in
                chartCard(chart, bucket: dashboard.bucket)
            }
        }
    }

    private func groupTitle(_ title: String) -> some View {
        Text(verbatim: title)
            .ffType(.sectionEyebrow)
            .foregroundStyle(theme.textSecondary)
            .padding(.top, 8)
    }

    /// Tapping a chart opens its page, where the finger reads values off it.
    private func chartCard(_ chart: FitFightAdminDashboard.Chart, bucket: String?) -> some View {
        Button {
            openChartID = chart.id
        } label: {
            FFCard(padding: 16) {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(verbatim: chart.title)
                            .ffType(.heading)
                            .foregroundStyle(theme.text)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundStyle(theme.textSecondary)
                    }
                    AdminChart(chart: chart, bucket: bucket)
                    if let note = chart.note {
                        Text(verbatim: note)
                            .ffType(.micro)
                            .foregroundStyle(theme.textSecondary)
                            .multilineTextAlignment(.leading)
                    }
                }
            }
        }
        .buttonStyle(FFHapticPlainStyle())
    }

    /// Name, number and change only. Tapping opens the card's page with the rest.
    private func cardTile(_ card: FitFightAdminDashboard.Card) -> some View {
        let change = changeLine(card)
        return Button {
            openCardID = card.id
        } label: {
            FFCard(padding: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: card.title)
                        .ffType(.eyebrow)
                        .foregroundStyle(theme.textSecondary)
                        .lineLimit(2)
                    Text(verbatim: card.value.map { adminValue($0, unit: card.unit) } ?? "-")
                        .font(.ff(28, 800))
                        .monospacedDigit()
                        .foregroundStyle(theme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                    if let change {
                        Text(verbatim: change.text)
                            .ffType(.caption)
                            .foregroundStyle(change.color)
                    }
                }
            }
        }
        .buttonStyle(FFHapticPlainStyle())
    }

    /// The top of a card's page: the exact number, its change, and the number it compares with.
    private func cardFigure(_ card: FitFightAdminDashboard.Card) -> some View {
        let change = changeLine(card)
        return VStack(alignment: .leading, spacing: 6) {
            Text(verbatim: card.value.map { adminValue($0, unit: card.unit, exact: true) } ?? "-")
                .font(.ff(34, 800))
                .monospacedDigit()
                .foregroundStyle(theme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
            if let change {
                Text(verbatim: change.text)
                    .ffType(.label)
                    .foregroundStyle(change.color)
            }
            if let previous = card.previous {
                Text(verbatim: "Previous: " + adminValue(previous, unit: card.unit, exact: true))
                    .ffType(.caption)
                    .foregroundStyle(theme.textSecondary)
            }
        }
    }

    /// "+12% (+3)", "+3 from 0", or "+2.5 pts" on a percent card, and no line without a previous
    /// number. Moss is good news and ember bad, by the card's direction; a neutral card or no
    /// change stays secondary.
    private func changeLine(_ card: FitFightAdminDashboard.Card) -> (text: String, color: Color)? {
        guard let value = card.value, let previous = card.previous else { return nil }
        let delta = value - previous
        let deltaSign = delta > 0 ? "+" : ""
        let text: String
        if card.unit == "percent" {
            text = "\(deltaSign)\(adminNumber(delta)) pts"
        } else if previous == 0 {
            guard delta != 0 else { return (text: "No change", color: theme.textSecondary) }
            text = "\(deltaSign)\(adminValue(delta, unit: card.unit)) from 0"
        } else {
            let percent = delta / abs(previous) * 100
            let percentSign = percent > 0 ? "+" : ""
            text = "\(percentSign)\(adminNumber(percent))% (\(deltaSign)\(adminValue(delta, unit: card.unit)))"
        }
        guard let better = card.higherIsBetter, delta != 0 else {
            return (text: text, color: theme.textSecondary)
        }
        return (text: text, color: (delta > 0) == better ? theme.mossText : theme.emberText)
    }

    private func load() async {
        let target = server
        let section = sectionID
        let window = days
        let bucket = granularity == .auto ? nil : granularity.rawValue
        let requested = request
        loading = true
        do {
            let token = try await session.freshAccessToken()
            let project = SupabaseConfig.projectURL.host?.components(separatedBy: ".").first ?? ""
            let result = try await FitFightAPI(baseURL: target.baseURL).adminDashboard(
                section: section,
                days: window,
                bucket: bucket,
                environment: target.rawValue,
                authProject: project,
                accessToken: token
            )
            try Task.checkCancellation()
            dashboard = result
            loaded = requested
            if let listed = result.sections {
                sections = listed
            }
            failure = nil
        } catch {
            // A newer selection cancelled this load. Its own run owns the spinner and the result.
            guard !Task.isCancelled else { return }
            dashboard = nil
            if case FitFightAPIError.http(let status, _, _) = error, status == 403 {
                failure = "This account isn't the FitFight admin on \(target.title)."
            } else {
                failure = error.localizedDescription
            }
        }
        loading = false
    }
}

/// `POST /api/v1/admin/free-characters`: one username, or every current account when `username` is nil.
struct FitFightFreeCharacterGiftBody: Encodable {
    let quantity: Int
    let username: String?
    let everyone: Bool?
}

struct FitFightFreeCharacterGift: Decodable {
    let people: Int
    let quantity: Int
}

/// A server-defined table: its first rows come with the dashboard, and "Show more" reads the next
/// ones. The first column stays put while the others scroll sideways. A new table or column needs
/// no app update.
private struct AdminTableCard: View {
    let table: FitFightAdminDashboard.Table
    let server: AdminDashboardView.Server
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    /// The rows after the dashboard's first page.
    @State private var more: [FitFightAdminDashboard.TableRow] = []
    @State private var loading = false
    @State private var failure: String?

    private static let rowHeight: CGFloat = 36

    /// A signup since the first page shifts the offsets by one, so a page can repeat a row.
    private var rows: [FitFightAdminDashboard.TableRow] {
        var seen = Set<String>()
        return (table.rows + more).filter { seen.insert($0.id).inserted }
    }

    var body: some View {
        let shown = rows
        FFCard(padding: 16) {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: table.title)
                        .ffType(.heading)
                        .foregroundStyle(theme.text)
                    Text(verbatim: "\(shown.count) of \(table.total)." + (table.description.map { " \($0)" } ?? ""))
                        .ffType(.caption)
                        .foregroundStyle(theme.textSecondary)
                }
                if !shown.isEmpty && !table.columns.isEmpty {
                    grid(shown)
                }
                if let failure {
                    Text(verbatim: failure)
                        .ffType(.caption)
                        .foregroundStyle(theme.emberText)
                }
                if shown.count < table.total {
                    FFButton(
                        title: "Show \(min(table.pageSize, table.total - shown.count)) more",
                        kind: .secondary,
                        size: .small,
                        enabled: !loading,
                        busy: loading
                    ) {
                        Task { await loadMore(offset: shown.count) }
                    }
                }
                if let note = table.note {
                    Text(verbatim: note)
                        .ffType(.micro)
                        .foregroundStyle(theme.textSecondary)
                }
            }
        }
    }

    /// Column by column with one row height, so the rows line up across the fixed first column
    /// and the scrolling ones.
    private func grid(_ rows: [FitFightAdminDashboard.TableRow]) -> some View {
        HStack(alignment: .top, spacing: 0) {
            column(0, rows: rows)
                .frame(width: 124)
                .overlay(alignment: .trailing) {
                    Rectangle().fill(theme.hairline).frame(width: 1)
                }
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(Array(table.columns.indices.dropFirst()), id: \.self) { index in
                        column(index, rows: rows)
                            .fixedSize(horizontal: true, vertical: false)
                    }
                }
            }
        }
    }

    private func column(_ index: Int, rows: [FitFightAdminDashboard.TableRow]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            cell(table.columns[index].title, bold: true, muted: true)
            ForEach(rows) { row in
                // An older app can meet a row with more or fewer cells than it expects; never crash on it.
                let value = row.cells.indices.contains(index) ? row.cells[index] : nil
                cell(value?.text ?? "", bold: value?.bold ?? false, muted: value?.muted ?? false)
            }
        }
    }

    private func cell(_ text: String, bold: Bool, muted: Bool) -> some View {
        Text(verbatim: text)
            .ffType(.caption)
            .fontWeight(bold ? .heavy : .regular)
            .foregroundStyle(muted ? theme.textSecondary : theme.text)
            .lineLimit(1)
            .truncationMode(.tail)
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, minHeight: Self.rowHeight, maxHeight: Self.rowHeight, alignment: .leading)
            .overlay(alignment: .bottom) {
                Rectangle().fill(theme.hairline).frame(height: 1)
            }
    }

    private func loadMore(offset: Int) async {
        loading = true
        defer { loading = false }
        do {
            let token = try await session.freshAccessToken()
            let project = SupabaseConfig.projectURL.host?.components(separatedBy: ".").first ?? ""
            let page = try await FitFightAPI(baseURL: server.baseURL).adminTable(
                id: table.id,
                environment: server.rawValue,
                limit: table.pageSize,
                offset: offset,
                authProject: project,
                accessToken: token
            )
            more += page.rows
            failure = nil
        } catch {
            failure = error.localizedDescription
        }
    }
}

/// `GET /api/v1/admin/free-characters`: the newest referral characters. A deleted friend has no username.
struct FitFightFreeCharacterReferrals: Decodable {
    struct Grant: Decodable {
        let referrer: String
        let friend: String?
        let createdAt: Date
        enum CodingKeys: String, CodingKey {
            case referrer, friend
            case createdAt = "created_at"
        }
    }
    let total: Int
    let grants: [Grant]
}

/// Free characters stay behind this row, so the dashboard opens on its charts. Like the gift card, it
/// reads this build's own data.
struct FreeCharactersRow: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @State private var referrals: FitFightFreeCharacterReferrals?
    @State private var failure: String?
    @State private var showing = false

    var body: some View {
        Button { showing = true } label: {
            FFCard {
                HStack(spacing: 13) {
                    Image(systemName: "gift").font(.system(size: 20, weight: .semibold)).foregroundStyle(theme.mossText)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: "Free characters").ffType(.heading).foregroundStyle(theme.text)
                        Text(verbatim: failure ?? referrals.map { "\($0.total) from referrals. Tap to see them or give some." } ?? "Tap to give some.")
                            .ffType(.caption)
                            .foregroundStyle(failure == nil ? theme.textSecondary : theme.emberText)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").foregroundStyle(theme.textTertiary)
                }
            }
        }
        .buttonStyle(FFHapticPlainStyle())
        .task { await load() }
        .sheet(isPresented: $showing) {
            ScrollView {
                VStack(alignment: .leading, spacing: theme.space.cardGap) {
                    FreeCharacterGiftCard()
                    FFCard {
                        VStack(alignment: .leading, spacing: 10) {
                            Text(verbatim: "Referral characters").ffType(.heading).foregroundStyle(theme.text)
                            Text(verbatim: "Each friend who connects Apple Health gives 1 to the referrer and 1 to the friend. The newest 100 referrers:")
                                .ffType(.caption).foregroundStyle(theme.textSecondary)
                            if let failure {
                                Text(verbatim: failure).ffType(.caption).foregroundStyle(theme.emberText)
                            }
                            ForEach(Array((referrals?.grants ?? []).enumerated()), id: \.offset) { _, grant in
                                HStack {
                                    Text(verbatim: "@\(grant.referrer)").ffType(.label).foregroundStyle(theme.text)
                                    Text(verbatim: "invited \(grant.friend.map { "@\($0)" } ?? "a deleted account")")
                                        .ffType(.caption).foregroundStyle(theme.textSecondary)
                                    Spacer(minLength: 0)
                                    Text(grant.createdAt, format: .dateTime.day().month(.abbreviated))
                                        .ffType(.caption).foregroundStyle(theme.textTertiary)
                                }
                            }
                        }
                    }
                }
                .padding(theme.space.screenPadding)
            }
            .fitFightTheme(theme)
            .presentationBackground(theme.bg)
            .presentationCornerRadius(theme.radius.shell)
            .presentationDragIndicator(.visible)
            .task { await load() }
        }
    }

    private func load() async {
        do {
            let api = AppVersion.backend == "prod" ? FitFightAPI() : FitFightAPI(baseURL: AdminDashboardView.Server.staging.baseURL)
            referrals = try await api.freeCharacterReferrals(accessToken: try await session.freshAccessToken())
            failure = nil
        } catch {
            guard !Task.isCancelled else { return }
            failure = error.localizedDescription
        }
    }
}

/// Gives free characters on this build's own data: a staging build writes staging accounts through
/// the preview server, like the rest of this tab; an App Store build writes production accounts.
/// New accounts get none on their own; referrals and these gifts are the only way.
struct FreeCharacterGiftCard: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @State private var everyone = false
    @State private var username = ""
    @State private var quantity = 1
    /// The same gift keeps its key until the server answers, so a retry never gives twice.
    @State private var key = UUID()
    @State private var busy = false
    @State private var confirming = false
    @State private var result: String?
    @State private var failure: String?

    private var production: Bool { AppVersion.backend == "prod" }

    var body: some View {
        FFCard {
            VStack(alignment: .leading, spacing: 12) {
                Text(verbatim: "Free characters").ffType(.heading).foregroundStyle(theme.text)
                Text(verbatim: "Give to \(production ? "Production" : "Staging") accounts.")
                    .ffType(.caption).foregroundStyle(theme.textSecondary)
                FFSegmented(items: [false, true], selection: $everyone, fill: true) { $0 ? "Everyone" : "One person" }
                if !everyone {
                    FFField(label: "Username") {
                        TextField("username" as String, text: $username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }
                Stepper(value: $quantity, in: 1...10) {
                    Text(verbatim: "\(quantity) free").ffType(.label).foregroundStyle(theme.text)
                }
                FFButton(title: "Give", enabled: everyone || !username.trimmingCharacters(in: .whitespaces).isEmpty,
                         busy: busy, fullWidth: true) {
                    if everyone { confirming = true } else { Task { await give() } }
                }
                if let failure {
                    Text(verbatim: failure).ffType(.caption).foregroundStyle(theme.emberText)
                } else if let result {
                    Text(verbatim: result).ffType(.caption).foregroundStyle(theme.mossText)
                }
            }
        }
        .confirmationDialog(Text(verbatim: "Give \(quantity) free to every account?"), isPresented: $confirming, titleVisibility: .visible) {
            Button { Task { await give() } } label: { Text(verbatim: "Give to everyone") }
        }
        .onChange(of: "\(everyone)-\(username)-\(quantity)") { _, _ in key = UUID() }
    }

    private func give() async {
        guard !busy else { return }
        busy = true
        failure = nil
        result = nil
        defer { busy = false }
        do {
            let api = production ? FitFightAPI() : FitFightAPI(baseURL: AdminDashboardView.Server.staging.baseURL)
            let gift = try await api.giftFreeCharacters(
                username: everyone ? nil : username.trimmingCharacters(in: .whitespaces),
                quantity: quantity, idempotencyKey: key, accessToken: try await session.freshAccessToken()
            )
            key = UUID()
            result = "Gave \(gift.quantity) free to \(gift.people) \(gift.people == 1 ? "person" : "people")."
        } catch FitFightAPIError.http(let status, _, _) where status == 403 {
            failure = "This account isn't the FitFight admin."
        } catch FitFightAPIError.http(let status, _, _) where status == 404 {
            failure = "No account has this username."
        } catch {
            failure = error.localizedDescription
        }
    }
}

/// Everyone fighting Marc on this build's own data, like the free character gifts, newest first.
/// The record is Marc's over finished rounds; the steps are the current round's.
private struct FounderFightsView: View {
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @State private var challengers: [FitFightFounderFights.Challenger]?
    @State private var loading = false
    @State private var failure: String?

    var body: some View {
        FFScreen(refresh: FFRefreshConfig(isRefreshing: loading, message: "Loading", error: failure, action: { await load() })) {
            if let challengers {
                FFCard {
                    HStack {
                        total(challengers.reduce(0) { $0 + $1.wins }, "Won", theme.mossText)
                        total(challengers.reduce(0) { $0 + $1.draws }, "Drew", theme.textSecondary)
                        total(challengers.reduce(0) { $0 + $1.losses }, "Lost", theme.emberText)
                    }
                }
                if challengers.isEmpty {
                    Text(verbatim: "No one is fighting Marc yet.").ffType(.body).foregroundStyle(theme.textSecondary)
                } else {
                    FFGroupedRows {
                        ForEach(challengers) { row in
                            if row.id != challengers.first?.id { FFDivider() }
                            FFGroupedRow(
                                title: row.displayName,
                                subtitle: "@\(row.handle) · Day \(row.day) of \(row.days)" + (row.state == "live" ? "" : " · \(row.state)"),
                                subtitleTone: .neutral,
                                trailing: AnyView(
                                    VStack(alignment: .trailing, spacing: 2) {
                                        Text(verbatim: adminValue(row.steps, unit: "steps", exact: true) + " vs "
                                            + adminValue(row.founderSteps, unit: "steps", exact: true))
                                            .ffType(.label).monospacedDigit().foregroundStyle(theme.text)
                                        Text(verbatim: "Marc \(row.wins)-\(row.losses)" + (row.draws > 0 ? "-\(row.draws)" : ""))
                                            .ffType(.caption).foregroundStyle(theme.textSecondary)
                                    }
                                )
                            )
                        }
                    }
                }
            } else if loading {
                FFLoadingBlock()
            }
        }
        .navigationTitle(Text(verbatim: "Founder fights"))
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func total(_ value: Int, _ label: String, _ color: Color) -> some View {
        VStack(spacing: 2) {
            Text(verbatim: "\(value)").font(.ff(44, 800)).monospacedDigit().foregroundStyle(color)
            Text(verbatim: label).ffType(.caption).foregroundStyle(theme.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let api = AppVersion.backend == "prod" ? FitFightAPI() : FitFightAPI(baseURL: AdminDashboardView.Server.staging.baseURL)
            challengers = try await api.founderFights(accessToken: try await session.freshAccessToken()).challengers
            failure = nil
        } catch FitFightAPIError.http(let status, _, _) where status == 403 {
            failure = "This account isn't the FitFight admin."
        } catch {
            guard !Task.isCancelled else { return }
            failure = error.localizedDescription
        }
    }
}

/// One server chart. Unknown kinds draw as bars, unknown units read as counts. A chart over
/// time reads out the latest bucket, or on its page the bucket under the finger.
private struct AdminChart: View {
    let chart: FitFightAdminDashboard.Chart
    /// The payload's bucket for charts over time; nil from older servers, then read from the dates.
    let bucket: String?
    var interactive = false
    var height: CGFloat = 160
    @Environment(\.ffTheme) private var theme
    /// The date under the finger on a chart over time.
    @State private var selected: Date?

    var body: some View {
        let colors = seriesColors
        let marks = plottedMarks(colors: colors)
        let hasData = chart.kind == "heatmap"
            ? chart.cells.contains(where: { $0.value != 0 })
            : marks.contains(where: { $0.value != 0 })
        VStack(alignment: .leading, spacing: 10) {
            if !hasData {
                Text(verbatim: "No data yet")
                    .ffType(.body)
                    .foregroundStyle(theme.textSecondary)
            } else if chart.kind == "table" && chart.id == "metrics_by_source" {
                scoringTable(marks)
            } else if chart.kind == "heatmap" {
                heatmap
            } else if chart.xKind == "date" {
                let unit = dateUnit
                let latest = marks.compactMap(\.day).max()
                let open = inProgress(latest, unit: unit) ? latest : nil
                let focus = focusDay(marks, unit: unit)
                let shownDay = focus ?? latest
                readout(marks.filter { $0.day == shownDay }, day: shownDay, unit: unit, open: shownDay == open)
                if chart.kind == "line" {
                    dateLine(marks, unit: unit, focus: focus, open: open)
                } else {
                    columns(marks, unit: unit, focus: focus, open: open)
                }
            } else if chart.kind == "line" {
                labelLine(marks)
            } else {
                rows(marks)
            }
            if hasData, chart.kind != "heatmap", chart.id != "metrics_by_source", chart.series.count > 1 {
                legend(colors)
            }
        }
    }

    /// Up to three series take moss, gold and ember, the order that keeps neighbours apart for
    /// colour-blind eyes, and their lines differ by dash too. More series are ordered, like signup
    /// cohorts newest first, so they share one moss ramp that fades with age. A previous period
    /// from an older server reads secondary.
    private var seriesColors: [Color] {
        chart.series.indices.map { index in
            if chart.series[index].previous { return theme.textSecondary }
            if chart.series.count <= 3 { return [theme.mossFill, theme.gold, theme.emberFill][index] }
            return theme.mossText.opacity(1 - 0.55 * Double(index) / Double(chart.series.count - 1))
        }
    }

    private func lineDash(_ index: Int) -> [CGFloat] {
        if chart.series[index].previous { return [4, 3] }
        guard chart.series.count <= 3 else { return [] }
        let dashes: [[CGFloat]] = [[], [6, 3], [1, 3]]
        return dashes[index]
    }

    /// Every point flattened with its series style, so each chart builder holds one mark.
    /// A date chart skips a point whose day doesn't parse.
    private func plottedMarks(colors: [Color]) -> [AdminMark] {
        var marks: [AdminMark] = []
        for (index, series) in chart.series.enumerated() {
            for point in series.points {
                let day = chart.xKind == "date" ? adminDay(point.x) : nil
                if chart.xKind == "date" && day == nil { continue }
                marks.append(AdminMark(
                    id: marks.count,
                    series: series.name,
                    color: colors[index],
                    dash: lineDash(index),
                    label: point.x,
                    day: day,
                    value: point.y
                ))
            }
        }
        return marks
    }

    /// Weekly or monthly points make each bar span its whole bucket.
    private var dateUnit: Calendar.Component {
        switch bucket {
        case "month": return .month
        case "week": return .weekOfYear
        case "day": return .day
        default: break
        }
        let days = Set(chart.series.filter { !$0.previous }.flatMap { $0.points.compactMap { adminDay($0.x) } }).sorted()
        let gap = zip(days, days.dropFirst()).map { $1.timeIntervalSince($0) }.min() ?? 86_400
        return gap >= 27 * 86_400 ? .month : gap >= 6 * 86_400 ? .weekOfYear : .day
    }

    /// The latest bucket is still filling while it ends after now: today, this week or this month.
    private func inProgress(_ day: Date?, unit: Calendar.Component) -> Bool {
        guard let day, let end = Calendar.current.date(byAdding: unit, value: 1, to: day) else { return false }
        return end > Date()
    }

    /// The bucket whose middle is nearest the finger.
    private func focusDay(_ marks: [AdminMark], unit: Calendar.Component) -> Date? {
        guard let selected else { return nil }
        func distance(_ day: Date) -> TimeInterval {
            let end = Calendar.current.date(byAdding: unit, value: 1, to: day) ?? day
            return abs(day.addingTimeInterval(end.timeIntervalSince(day) / 2).timeIntervalSince(selected))
        }
        return Set(marks.compactMap(\.day)).min { distance($0) < distance($1) }
    }

    /// "Week of 5 Oct so far  DAU 12 · WAU 40": exact values, with series names when there are several.
    private func readout(_ values: [AdminMark], day: Date?, unit: Calendar.Component, open: Bool) -> some View {
        let date = day.map { adminBucketLabel($0, unit: unit) } ?? ""
        let numbers = values.map { mark in
            let value = adminValue(mark.value, unit: chart.unit, exact: true)
            return chart.series.count > 1 ? "\(mark.series) \(value)" : value
        }
        return (Text(verbatim: open ? "\(date) so far   " : "\(date)   ").foregroundStyle(theme.textSecondary)
            + Text(verbatim: numbers.joined(separator: " · ")).foregroundStyle(theme.text))
            .font(.ff(12, 800))
            .lineLimit(2)
    }

    /// Lines with dots while each has few points, so a single week still shows. The bucket
    /// still filling gets a hollow dot.
    private func dateLine(_ marks: [AdminMark], unit: Calendar.Component, focus: Date?, open: Date?) -> some View {
        let few = Dictionary(grouping: marks, by: \.series).values.allSatisfy { $0.count <= 14 }
        return Chart {
            ForEach(marks) { mark in
                LineMark(
                    x: .value("Day", mark.day ?? Date.distantPast, unit: unit),
                    y: .value("Value", mark.value),
                    series: .value("Series", mark.series)
                )
                .foregroundStyle(mark.color)
                .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round, dash: mark.dash))
                .symbol {
                    if few {
                        Circle()
                            .fill(mark.color)
                            .frame(width: 6, height: 6)
                    }
                }
            }
            ForEach(marks.filter { open != nil && $0.day == open }) { mark in
                PointMark(
                    x: .value("Day", mark.day ?? Date.distantPast, unit: unit),
                    y: .value("Value", mark.value)
                )
                .symbol {
                    Circle()
                        .strokeBorder(mark.color, lineWidth: 2)
                        .background(Circle().fill(theme.card))
                        .frame(width: 9, height: 9)
                }
            }
            if let focus {
                RuleMark(x: .value("Day", focus, unit: unit))
                    .foregroundStyle(theme.textSecondary.opacity(0.4))
            }
        }
        .chartXAxis { dayAxis }
        .chartYAxis { valueAxis }
        .modifier(AdminChartSelection(enabled: interactive, selected: $selected))
        .frame(height: height)
    }

    private func labelLine(_ marks: [AdminMark]) -> some View {
        Chart {
            ForEach(marks) { mark in
                LineMark(
                    x: .value("Label", mark.label),
                    y: .value("Value", mark.value),
                    series: .value("Series", mark.series)
                )
                .foregroundStyle(mark.color)
                .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round, dash: mark.dash))
            }
        }
        .chartXAxis { labelAxis(leading: false) }
        .chartYAxis { valueAxis }
        .frame(height: height)
    }

    /// Vertical bars per bucket; several series stack. The bucket still filling is faded.
    private func columns(_ marks: [AdminMark], unit: Calendar.Component, focus: Date?, open: Date?) -> some View {
        Chart {
            ForEach(marks) { mark in
                BarMark(
                    x: .value("Day", mark.day ?? Date.distantPast, unit: unit),
                    y: .value("Value", mark.value)
                )
                .foregroundStyle(mark.color.opacity(open != nil && mark.day == open ? 0.45 : 1))
            }
            if let focus {
                RuleMark(x: .value("Day", focus, unit: unit))
                    .foregroundStyle(theme.textSecondary.opacity(0.4))
            }
        }
        .chartXAxis { dayAxis }
        .chartYAxis { valueAxis }
        .modifier(AdminChartSelection(enabled: interactive, selected: $selected))
        .frame(height: height)
    }

    private func scoringTable(_ marks: [AdminMark]) -> some View {
        var labels: [String] = []
        for mark in marks where !labels.contains(mark.label) { labels.append(mark.label) }
        return ScrollView(.horizontal) {
            Grid(alignment: .trailing, horizontalSpacing: 12, verticalSpacing: 12) {
                GridRow {
                    Text(verbatim: "Source and metric").gridColumnAlignment(.leading)
                    ForEach(chart.series.indices, id: \.self) { index in
                        Text(verbatim: chart.series[index].name)
                    }
                }
                .foregroundStyle(theme.textSecondary)
                ForEach(labels, id: \.self) { label in
                    GridRow {
                        Text(verbatim: label).frame(width: 152, alignment: .leading)
                        ForEach(chart.series.indices, id: \.self) { index in
                            let point = chart.series[index].points.first { $0.x == label }
                            Text(verbatim: point.map { adminValue($0.y, unit: chart.unit) } ?? "-")
                        }
                    }
                }
            }
            .ffType(.caption)
            .monospacedDigit()
        }
    }

    /// Horizontal bars so long labels read in full, with each value at the bar's end.
    private func rows(_ marks: [AdminMark]) -> some View {
        let low = min(marks.map(\.value).min() ?? 0, 0)
        // Headroom past the longest bar for its value text.
        let high = max((marks.map(\.value).max() ?? 0) * 1.25, 1)
        let labels = Set(marks.map(\.label)).count
        return Chart {
            ForEach(marks) { mark in
                BarMark(
                    x: .value("Value", mark.value),
                    y: .value("Label", mark.label)
                )
                .foregroundStyle(mark.color)
                .position(by: .value("Series", mark.series))
                .annotation(position: .trailing, alignment: .leading, spacing: 4) {
                    Text(verbatim: adminValue(mark.value, unit: chart.unit))
                        .font(.ff(10, 700))
                        .foregroundStyle(theme.textSecondary)
                }
            }
        }
        .chartXScale(domain: low...high)
        .chartXAxis(.hidden)
        .chartYAxis { labelAxis(leading: true) }
        .frame(height: CGFloat(labels) * 26)
    }

    /// One moss shade per cell, darker for more. About six column labels, so hours don't overlap.
    private var heatmap: some View {
        let peak = chart.cells.map(\.value).max() ?? 0
        let shades = chart.cells.map { peak > 0 ? 0.08 + 0.92 * max($0.value / peak, 0) : 0.08 }
        let rowCount = Set(chart.cells.map(\.y)).count
        var xLabels: [String] = []
        for cell in chart.cells where !xLabels.contains(cell.x) {
            xLabels.append(cell.x)
        }
        let step = max(1, Int((Double(xLabels.count) / 6).rounded(.up)))
        let labelled = xLabels.indices.filter { $0 % step == 0 }.map { xLabels[$0] }
        return Chart {
            ForEach(chart.cells.indices, id: \.self) { index in
                RectangleMark(
                    x: .value("Column", chart.cells[index].x),
                    y: .value("Row", chart.cells[index].y)
                )
                .foregroundStyle(theme.mossText.opacity(shades[index]))
            }
        }
        .chartXAxis {
            AxisMarks(values: labelled) { value in
                AxisValueLabel {
                    Text(verbatim: value.as(String.self) ?? "")
                        .font(.ff(10, 700))
                        .foregroundStyle(theme.textSecondary)
                }
            }
        }
        .chartYAxis { labelAxis(leading: true) }
        .frame(height: CGFloat(rowCount) * 24 + 24)
    }

    /// Line keys for lines and swatches for bars, so the legend mirrors the marks.
    private func legend(_ colors: [Color]) -> some View {
        FFFlow(spacing: 12) {
            ForEach(chart.series.indices, id: \.self) { index in
                HStack(spacing: 6) {
                    if chart.kind == "line" {
                        Path { path in
                            path.move(to: CGPoint(x: 1, y: 1))
                            path.addLine(to: CGPoint(x: 15, y: 1))
                        }
                        .stroke(colors[index], style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: lineDash(index)))
                        .frame(width: 16, height: 2)
                    } else {
                        RoundedRectangle(cornerRadius: 2)
                            .fill(colors[index])
                            .frame(width: 8, height: 8)
                    }
                    Text(verbatim: chart.series[index].name)
                }
                .ffType(.micro)
                .foregroundStyle(theme.textSecondary)
            }
        }
    }

    private var valueAxis: some AxisContent {
        AxisMarks { value in
            AxisGridLine()
            AxisValueLabel {
                // Under 10 the ticks can fall between whole numbers, so they keep one decimal.
                Text(verbatim: adminValue(value.as(Double.self) ?? 0, unit: chart.unit,
                                          exact: abs(value.as(Double.self) ?? 0) < 10))
                    .font(.ff(10, 700))
                    .foregroundStyle(theme.textSecondary)
            }
        }
    }

    private var dayAxis: some AxisContent {
        AxisMarks(values: .automatic(desiredCount: 4)) { value in
            AxisGridLine()
            AxisValueLabel {
                Text(verbatim: value.as(Date.self).map { adminDayLabel.string(from: $0) } ?? "")
                    .font(.ff(10, 700))
                    .foregroundStyle(theme.textSecondary)
            }
        }
    }

    private func labelAxis(leading: Bool) -> some AxisContent {
        AxisMarks(position: leading ? .leading : .automatic) { value in
            AxisValueLabel {
                Text(verbatim: value.as(String.self) ?? "")
                    .font(.ff(10, 700))
                    .foregroundStyle(theme.textSecondary)
            }
        }
    }
}

/// Finger reading only where the chart is the page, so a tap on a list card opens it instead.
private struct AdminChartSelection: ViewModifier {
    let enabled: Bool
    @Binding var selected: Date?

    @ViewBuilder
    func body(content: Content) -> some View {
        if enabled {
            content.chartXSelection(value: $selected)
        } else {
            content
        }
    }
}

/// A chart or card on its own page: the chart bigger with the value under the finger, or the
/// card's exact number, then what it measures and a sentence that reads its current number.
private struct AdminDetailView<Hero: View>: View {
    let title: String
    let definition: String?
    let example: String?
    let note: String?
    @ViewBuilder var hero: Hero
    @Environment(\.ffTheme) private var theme

    var body: some View {
        FFScreen {
            FFCard(padding: 16) {
                hero
            }
            if let definition {
                FFSection(title: "What it shows") {
                    paragraph(definition)
                }
            }
            if let example {
                FFSection(title: "In numbers") {
                    paragraph(example)
                }
            }
            if let note {
                Text(verbatim: note)
                    .ffType(.micro)
                    .foregroundStyle(theme.textSecondary)
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // Two lines, so long names stay whole.
            ToolbarItem(placement: .principal) {
                Text(verbatim: title)
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.text)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.8)
            }
        }
    }

    private func paragraph(_ text: String) -> some View {
        FFCard(padding: 16) {
            Text(verbatim: text)
                .ffType(.body)
                .foregroundStyle(theme.text)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// One plotted value with its series style.
private struct AdminMark: Identifiable {
    let id: Int
    let series: String
    let color: Color
    let dash: [CGFloat]
    let label: String
    /// Set only on date charts.
    let day: Date?
    let value: Double
}

/// "2026-09-22" as the start of that day in the phone's calendar. Swift Charts bins
/// `unit: .day` with that same calendar; UTC midnight would slide every bar onto the
/// previous day west of Greenwich.
private func adminDay(_ raw: String) -> Date? {
    let parts = raw.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    return Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
}

/// "22 Sep" whatever the phone's language.
private let adminDayLabel: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "d MMM"
    return formatter
}()

/// "Mon 22 Sep" whatever the phone's language.
private let adminWeekdayLabel: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "EEE d MMM"
    return formatter
}()

/// "Sep 2026" whatever the phone's language.
private let adminMonthLabel: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "MMM yyyy"
    return formatter
}()

/// A bucket in the readout: "Today", "Mon 22 Sep", "Week of 22 Sep" or "Sep 2026".
private func adminBucketLabel(_ day: Date, unit: Calendar.Component) -> String {
    switch unit {
    case .weekOfYear: return "Week of " + adminDayLabel.string(from: day)
    case .month: return adminMonthLabel.string(from: day)
    default: return Calendar.current.isDateInToday(day) ? "Today" : adminWeekdayLabel.string(from: day)
    }
}

/// Marc's rule: round down, never up. 999,999 is "999K", 1,099,999 is "1M" and 2.68 is "2.6".
private func adminNumber(_ value: Double) -> String {
    let magnitude = abs(value)
    let tier = [(1e15, "Q"), (1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")].first { magnitude >= $0.0 }
    let scaled = magnitude / (tier?.0 ?? 1)
    let digits: String
    if scaled < (tier == nil ? 10 : 100) {
        // The epsilon stops floating error from truncating 1.1M to 1M.
        let tenths = Int((scaled * 10 + 1e-9).rounded(.down))
        digits = tenths % 10 == 0 ? "\(tenths / 10)" : "\(tenths / 10).\(tenths % 10)"
    } else {
        digits = String(format: "%.0f", (scaled + 1e-9).rounded(.down))
    }
    let sign = value < 0 && digits != "0" ? "-" : ""
    return sign + digits + (tier?.1 ?? "")
}

/// A value in its unit: "42%", "4.2%", "3 h", "1.5K", "$0.0693". `exact` shows grouped digits instead, whole for steps.
private func adminValue(_ value: Double, unit: String, exact: Bool = false) -> String {
    // Dollars, like the server: a model call costs cents, so amounts under $1 keep four decimals.
    if unit == "usd" {
        let size = abs(value)
        let digits = size < 1 ? 2...4 : size < 100 ? 2...2 : 0...0
        return (value < 0 ? "-$" : "$") + size.formatted(.number.precision(.fractionLength(digits)).locale(Locale(identifier: "en_US")))
    }
    let suffix: String
    switch unit {
    case "percent": suffix = "%"
    case "days": suffix = " d"
    case "hours": suffix = " h"
    case "minutes": suffix = " min"
    case "seconds": suffix = " s"
    default: suffix = ""
    }
    if exact {
        return value.formatted(.number.precision(.fractionLength(unit == "steps" ? 0...0 : 0...1))) + suffix
    }
    return adminNumber(value) + suffix
}
