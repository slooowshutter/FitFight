import AuthenticationServices
import SwiftUI

/// The signed-in person's Strava connection. One store for the whole app: Settings, New and every
/// Strava Fight read the same answer. It belongs to one account and forgets it at sign-out.
@MainActor
final class StravaConnectionStore: ObservableObject {
    static let shared = StravaConnectionStore()

    @Published private(set) var connection: FitFightStravaConnection?
    /// True while Strava's sign-in is open or the link is being saved.
    @Published private(set) var connecting = false
    @Published private(set) var disconnecting = false
    /// Why the last sign-in or disconnect failed, shown on the sheet until the next try or until the
    /// connection itself changes (connected or not), so an old failure never hides a newer state.
    @Published private(set) var failure: String?
    private var userID: UUID?

    /// The answer for this account only, never one loaded before a switch of account.
    func connection(for session: SessionStore) -> FitFightStravaConnection? {
        userID == (session.authSession?.user.id ?? CompanionPreview.youID) ? connection : nil
    }

    /// The sheet's state for this account.
    func state(for session: SessionStore) -> StravaSheetState {
        if connecting { return .connecting }
        guard let connection = connection(for: session) else { return .loading }
        if connection.connected {
            if !connection.activitiesAllowed { return .noActivities }
            return connection.history.state == "done" ? .connected : .importing
        }
        if failure != nil { return .error }
        if !connection.tester { return .closedTest }
        if connection.spotsFull { return .full }
        switch connection.disconnectReason {
        case "strava_deauthorized", "refresh_refused": return .revoked
        case "user_disconnect", "moved_to_another_account": return .disconnected
        default: return .notConnected
        }
    }

    func refresh(session: SessionStore) async {
        if CompanionPreview.isEnabled {
            showPreview(ProcessInfo.processInfo.environment["FF_STRAVA"] ?? "connected")
            return
        }
        guard let accountID = session.authSession?.user.id else { return forget() }
        if userID != accountID {
            connection = nil
            failure = nil
            userID = accountID
        }
        guard let loaded = try? await FitFightAPI().stravaConnection(accessToken: session.freshAccessToken()),
              session.authSession?.user.id == accountID else { return }
        if let connection, loaded.connected != connection.connected { failure = nil }
        connection = loaded
    }

    /// Opens Strava's sign-in, which ends on fitfight://strava?code=...&state=...&scope=..., then
    /// saves the link with the account's own sign-in. A cancelled sign-in is not an error.
    func connect(session: SessionStore, with webAuthentication: WebAuthenticationSession) async {
        guard !CompanionPreview.isEnabled, let accountID = session.authSession?.user.id, !connecting else { return }
        connecting = true
        failure = nil
        defer { connecting = false }
        do {
            let url = try await FitFightAPI().startStravaConnection(accessToken: session.freshAccessToken())
            let callback = try await webAuthentication.authenticate(
                using: url, callbackURLScheme: "fitfight", preferredBrowserSession: .shared
            )
            let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
            let value = { (name: String) in items.first { $0.name == name }?.value }
            guard let code = value("code"), let state = value("state") else {
                failure = value("status") == "denied"
                    ? String(appLocalized: "You didn’t allow FitFight in Strava, so nothing was connected.")
                    : String(appLocalized: "Couldn’t connect Strava. Try again.")
                return
            }
            let saved = try await FitFightAPI().finishStravaConnection(
                code: code, state: state, scope: value("scope"), accessToken: session.freshAccessToken()
            )
            guard session.authSession?.user.id == accountID else { return }
            connection = saved
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
        } catch {
            failure = (error as? FitFightAPIError)?.errorDescription ?? String(appLocalized: "Couldn’t connect Strava. Try again.")
        }
        await refresh(session: session)
    }

    /// FitFight stops reading Strava. What it already copied stays until the account is deleted.
    func disconnect(session: SessionStore) async -> Bool {
        guard !CompanionPreview.isEnabled, let accountID = session.authSession?.user.id, !disconnecting else { return false }
        disconnecting = true
        defer { disconnecting = false }
        do {
            let ended = try await FitFightAPI().disconnectStrava(accessToken: session.freshAccessToken())
            guard session.authSession?.user.id == accountID else { return false }
            connection = ended
            failure = nil
            return true
        } catch {
            failure = (error as? FitFightAPIError)?.errorDescription ?? String(appLocalized: "Couldn’t disconnect Strava. Try again.")
            return false
        }
    }

    func forget() {
        connection = nil
        failure = nil
        userID = nil
    }

    /// The Simulator preview: one sample connection per sheet state, such as "connected" or "closedTest".
    func showPreview(_ state: String) {
        guard CompanionPreview.isEnabled else { return }
        userID = CompanionPreview.youID
        connection = Self.preview(state)
        failure = state == "error" ? String(appLocalized: "Couldn’t connect Strava. Try again.") : nil
        connecting = state == "connecting"
    }

    private static func preview(_ state: String) -> FitFightStravaConnection? {
        let connected = ["connected", "importing", "noActivities"].contains(state)
        let reason = state == "revoked" ? "\"strava_deauthorized\"" : state == "disconnected" ? "\"user_disconnect\"" : "null"
        let json = """
        {"available": true, "tester": \(state != "closedTest"), "connected": \(connected),
         "athlete": \(connected ? #"{"id": 12345678, "name": "Alex M.", "profile_url": "https://www.strava.com/athletes/12345678"}"# : "null"),
         "scopes": \(state == "noActivities" ? #"["read"]"# : #"["read", "read_all", "profile:read_all", "activity:read_all"]"#),
         "activities_allowed": \(state != "noActivities"), "spots_full": \(state == "full"),
         "last_synced_at": \(connected ? "\"\(Date().addingTimeInterval(-60).ISO8601Format())\"" : "null"),
         "history": {"state": "\(state == "importing" ? "importing" : connected ? "done" : "pending")", "pages_read": \(state == "importing" ? 2 : 0)},
         "sharing": "on", "hidden_stat_metrics": false,
         "disconnected_at": \(reason == "null" ? "null" : "\"2026-10-20T08:00:00Z\""), "disconnect_reason": \(reason)}
        """
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(FitFightStravaConnection.self, from: Data(json.utf8))
    }
}

extension FitFightStravaConnection {
    /// Strava sharing is off on this server: Strava Fights show each person only their own numbers.
    var ownOnly: Bool { sharing == "own_only" }
}

/// Every state of the Strava sheet. The app mirror has one route per state.
enum StravaSheetState {
    case loading, notConnected, connecting, importing, connected, noActivities, error, closedTest, full, revoked, disconnected
}

/// Settings > Connectors > Strava. A neutral tile: Strava's own mark is never an app or row icon.
struct StravaConnectorRow: View {
    let state: StravaSheetState
    let connection: FitFightStravaConnection
    let action: () -> Void

    @Environment(\.ffTheme) private var theme

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: "figure.outdoor.cycle")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(theme.textSecondary)
                    .frame(width: 36, height: 36)
                    .background(theme.control, in: RoundedRectangle(cornerRadius: theme.radius.glyph, style: .continuous))
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: "Strava")
                        .ffType(.rowTitle)
                        .foregroundStyle(theme.text)
                    Text(status)
                        .ffType(.caption)
                        .foregroundStyle(tone)
                }
                Spacer(minLength: 0)
                FFChevron()
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 13)
            .contentShape(Rectangle())
        }
        .buttonStyle(FFPressStyle(scale: 0.99))
    }

    private var status: String {
        switch state {
        case .connected:
            return connection.lastSyncedAt.map {
                String(
                    appLocalized: "strava.connected-updated",
                    defaultValue: "Connected · Updated \($0.formatted(.relative(presentation: .named).locale(AppLocalization.locale)))"
                )
            } ?? String(appLocalized: "Connected")
        case .importing: return String(appLocalized: "Connected · Copying your history")
        case .noActivities: return String(appLocalized: "Connected · Can’t see your activities")
        case .closedTest: return String(appLocalized: "In a small test right now")
        case .full: return String(appLocalized: "Test spots are full")
        case .revoked: return String(appLocalized: "Removed in Strava")
        case .connecting: return String(appLocalized: "Connecting…")
        default: return String(appLocalized: "Rides, runs and more for Strava Fights")
        }
    }

    private var tone: Color {
        switch state {
        case .connected, .importing: theme.mossText
        case .noActivities, .revoked: theme.emberText
        default: theme.textSecondary
        }
    }
}

/// The Strava sheet: connect, what connecting means, your activities, and disconnect.
struct StravaSheet: View {
    /// Every way in opens the privacy policy at its Strava section.
    private var privacy: URL { URL(string: "#strava", relativeTo: YouView.sitePage("privacy"))!.absoluteURL }
    private var terms: URL { YouView.sitePage("terms") }

    @ObservedObject private var strava = StravaConnectionStore.shared
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @Environment(\.dismiss) private var dismiss
    @Environment(\.webAuthenticationSession) private var webAuthenticationSession
    @Environment(\.ffStaticRender) private var staticRender
    @State private var confirmDisconnect = false
    @State private var showingActivities = false

    var body: some View {
        let state = strava.state(for: session)
        let connection = strava.connection(for: session)
        VStack(spacing: 0) {
            FFSheetHeader(title: "Strava") { dismiss() }
                .padding(.horizontal, theme.space.screenPadding)
                .padding(.vertical, 12)

            StravaSheetScroll {
                VStack(alignment: .leading, spacing: theme.space.cardGap) {
                    Text(String(appLocalized: "Connect Strava and Fights can count your Strava rides, runs and other activities."))
                        .ffType(.body)
                        .foregroundStyle(theme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    status(state, connection: connection)
                    FFSection(title: String(appLocalized: "What connecting means")) {
                        StravaPoints()
                    }
                    if connection?.connected == true {
                        FFButton(
                            title: strava.disconnecting ? String(appLocalized: "Disconnecting…") : String(appLocalized: "Disconnect Strava"),
                            kind: .ember,
                            enabled: !strava.disconnecting,
                            busy: strava.disconnecting,
                            fullWidth: true
                        ) {
                            confirmDisconnect = true
                        }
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
        .task { if !staticRender { await strava.refresh(session: session) } }
        .pausesReplay()
        .confirmationDialog(String(appLocalized: "Disconnect Strava?"), isPresented: $confirmDisconnect, titleVisibility: .visible) {
            Button(String(appLocalized: "Disconnect"), role: .destructive) {
                Task { _ = await strava.disconnect(session: session) }
            }
            Button(String(appLocalized: "Cancel"), role: .cancel) {}
        } message: {
            Text(String(appLocalized: "FitFight stops reading Strava, and your total stops counting in live Strava Fights. What FitFight already copied stays in your account until you delete your account."))
        }
        .sheet(isPresented: $showingActivities) {
            StravaActivitiesView(fight: nil)
                .fitFightTheme(theme)
                .presentationBackground(theme.bg)
        }
    }

    @ViewBuilder
    private func status(_ state: StravaSheetState, connection: FitFightStravaConnection?) -> some View {
        switch state {
        case .loading:
            FFLoadingBlock()
        case .connecting:
            FFNotice(text: String(appLocalized: "Finish signing in to Strava in the window that opened."), tone: .neutral, systemImage: "arrow.triangle.2.circlepath")
        case .connected, .importing, .noActivities:
            if let connection {
                connectedRows(state, connection: connection)
            }
        case .closedTest:
            FFNotice(text: String(appLocalized: "Strava is in a small test right now. It opens to more people later."), tone: .neutral, systemImage: "hourglass")
        case .full:
            FFNotice(text: String(appLocalized: "Every spot in the Strava test is taken. Try again in a few days."), tone: .neutral, systemImage: "person.3")
        case .notConnected, .error, .revoked, .disconnected:
            VStack(alignment: .leading, spacing: 12) {
                if state == .error, let failure = strava.failure {
                    FFNotice(text: failure, tone: .ember, systemImage: "exclamationmark.triangle")
                } else if state == .revoked {
                    FFNotice(text: String(appLocalized: "You removed FitFight in Strava’s settings, so FitFight stopped reading Strava. Connect again to count Strava in Fights."), tone: .ember, systemImage: "xmark.octagon")
                } else if state == .disconnected {
                    FFNotice(text: String(appLocalized: "Disconnected. FitFight no longer reads Strava. What it already copied stays in your account until you delete your account."), tone: .neutral, systemImage: "checkmark.circle")
                }
                connectButton
            }
        }
    }

    private func connectedRows(_ state: StravaSheetState, connection: FitFightStravaConnection) -> some View {
        let name = connection.athlete?.name ?? "Strava"
        let updated = connection.lastSyncedAt?.formatted(.relative(presentation: .named).locale(AppLocalization.locale))
        let subtitle: String = switch state {
        case .importing:
            String(appLocalized: "strava.importing", defaultValue: "Copying your Strava history: \(connection.history.pagesRead) pages so far")
        case .noActivities:
            String(appLocalized: "FitFight can’t see your activities. Connect again and keep activity access on.")
        default:
            updated.map { String(appLocalized: "strava.updated", defaultValue: "Updated \($0)") } ?? String(appLocalized: "Connected")
        }
        return VStack(alignment: .leading, spacing: 12) {
            // A disconnect, or a new sign-in from here, that failed.
            if let failure = strava.failure {
                FFNotice(text: failure, tone: .ember, systemImage: "exclamationmark.triangle")
            }
            FFGroupedRows {
                FFGroupedRow(
                    title: String(appLocalized: "strava.connected-as", defaultValue: "Connected as \(name)"),
                    subtitle: subtitle,
                    systemImage: "checkmark.circle",
                    subtitleTone: state == .noActivities ? .ember : .moss
                )
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "Your activities"),
                    subtitle: String(appLocalized: "Only you see them"),
                    systemImage: "list.bullet",
                    subtitleTone: .neutral,
                    trailing: AnyView(FFChevron()),
                    action: { showingActivities = true }
                )
                if let profile = connection.athlete?.profileURL {
                    FFDivider()
                    Link(destination: profile) {
                        HStack {
                            StravaLinkLabel()
                            Spacer()
                            Image(systemName: "arrow.up.right")
                                .foregroundStyle(theme.textSecondary)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 14)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(FFHapticPlainStyle())
                }
            }
            if state == .noActivities {
                connectButton
            }
        }
    }

    /// Strava's own orange button, 48 points high, as its guidelines ask.
    private var connectButton: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                Task { await strava.connect(session: session, with: webAuthenticationSession) }
            } label: {
                Image("StravaConnect")
                    .resizable()
                    .scaledToFit()
                    .frame(height: 48)
            }
            .buttonStyle(FFPressStyle())
            .disabled(strava.connecting)
            .accessibilityLabel(String(appLocalized: "Connect with Strava"))
            Text(AttributedString(
                localized: "By connecting, you agree to our [Terms](terms) and [Privacy Policy](privacy).",
                bundle: AppLocalization.bundle, locale: AppLocalization.locale
            ))
            .ffType(.caption)
            .foregroundStyle(theme.textSecondary)
            .tint(theme.mossText)
            .environment(\.openURL, OpenURLAction { url in
                .systemAction(url.absoluteString == "terms" ? terms : privacy)
            })
        }
    }
}

/// What connecting means, in the five points Strava asks apps to state before connecting.
private struct StravaPoints: View {
    @Environment(\.ffTheme) private var theme

    var body: some View {
        let points: [(String, String, String)] = [
            ("tray.and.arrow.down", String(appLocalized: "What FitFight copies"),
             String(appLocalized: "Your Strava profile, totals and training zones, clubs, gear, your routes and starred segments, and every activity: a summary of all of them, plus full detail for recent ones and those inside a Fight, such as laps, splits, best efforts, calories, and second-by-second heart rate, power and cadence. Never GPS maps or where you live.")),
            ("arrow.triangle.2.circlepath", String(appLocalized: "How"),
             String(appLocalized: "From Strava when you connect, each time you save an activity, and by checking Strava once a day.")),
            ("eye", String(appLocalized: "Who sees it"),
             String(appLocalized: "Only you, unless you share a Fight total. In a Fight you join, its members see your total, daily progress and place after you tap Share. Never your activities or maps.")),
            ("hand.raised", String(appLocalized: "How to stop"),
             String(appLocalized: "Tap Disconnect here, or remove FitFight in Strava’s settings.")),
            ("trash", String(appLocalized: "Deleting"),
             String(appLocalized: "Disconnect stops FitFight from reading Strava. What FitFight already copied stays in your FitFight account until you delete your account.")),
        ]
        FFCard(padding: 16) {
            VStack(alignment: .leading, spacing: 16) {
                ForEach(points.indices, id: \.self) { index in
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: points[index].0)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(theme.text)
                            .frame(width: 26, height: 26)
                            .background(theme.control, in: Circle())
                        VStack(alignment: .leading, spacing: 3) {
                            Text(points[index].1)
                                .ffType(.rowTitle)
                                .foregroundStyle(theme.text)
                            Text(points[index].2)
                                .ffType(.caption)
                                .foregroundStyle(theme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
        }
    }
}

/// "View on Strava": bold, one of the styles Strava's guidelines allow for links to its pages.
struct StravaLinkLabel: View {
    @Environment(\.ffTheme) private var theme

    var body: some View {
        Text(String(appLocalized: "View on Strava"))
            .ffType(.label)
            .fontWeight(.bold)
            .foregroundStyle(theme.text)
    }
}

/// Strava's "Powered by Strava" logo: orange on Day, white on Night. Never larger than FitFight's name.
struct StravaPoweredBy: View {
    @Environment(\.ffTheme) private var theme

    var body: some View {
        Image("StravaPoweredBy")
            .resizable()
            .scaledToFit()
            .frame(height: 14)
            .environment(\.colorScheme, theme.colorScheme)
            .accessibilityLabel(String(appLocalized: "Powered by Strava"))
    }
}

/// A sheet's scrolling body. Screenshot export renders it flat, because ImageRenderer draws no
/// ScrollView content.
struct StravaSheetScroll<Content: View>: View {
    @ViewBuilder var content: () -> Content
    @Environment(\.ffStaticRender) private var staticRender

    var body: some View {
        if staticRender {
            content()
            Spacer(minLength: 0)
        } else {
            ScrollView { content() }
        }
    }
}

/// Garmin's attribution, as text near the top wherever a total includes Garmin data. Never Garmin's logo.
struct GarminAttributionLine: View {
    @Environment(\.ffTheme) private var theme

    var body: some View {
        Text(String(appLocalized: "Includes data from Garmin devices"))
            .ffType(.caption)
            .foregroundStyle(theme.textSecondary)
    }
}
