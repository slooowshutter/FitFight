import SwiftUI
import UIKit

/// Renders every screen to PNG so CI can publish them as artifacts and we can
/// compare the app against docs/design/source/screenshots without a Mac.
/// Only runs when the app is launched with FF_SHOOT=1.
@MainActor
enum ScreenshotExport {
    static let isEnabled = ProcessInfo.processInfo.environment["FF_SHOOT"] == "1"

    static let canvas = CGSize(width: 393, height: 852)
    static let tallHeight: CGFloat = 1800
    static let designSystemSliceHeight: CGFloat = 2_600
    static let designSystemSlices = 4

    static func exportAll() {
        let themeStore = ThemeStore(transient: .night)

        let model = AppModel()
        let folder = URL.documentsDirectory.appendingPathComponent("shots", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)

        for shot in shots(model: model) {
            write(shot.view(themeStore, model), name: shot.name, height: canvas.height, to: folder)
            write(shot.view(themeStore, model), name: shot.name + "-full", height: tallHeight, to: folder)
        }

        let light = ThemeStore(transient: .day)

        write(
            sheet(WelcomeView(), themeStore: light, model: model),
            name: "light-welcome",
            height: canvas.height,
            to: folder
        )
        write(
            frame(FightsListView(), tab: .fights, themeStore: light, model: model),
            name: "light-fights",
            height: canvas.height,
            to: folder
        )
        write(
            frame(YouView(), tab: .you, themeStore: light, model: model),
            name: "light-you",
            height: canvas.height,
            to: folder
        )
        write(
            frame(NewFightView(opening: .choose), tab: .newFight, themeStore: light, model: model),
            name: "light-new",
            height: canvas.height,
            to: folder
        )
        write(
            sheet(PreferencesView(), themeStore: light, model: model),
            name: "light-preferences",
            height: tallHeight,
            to: folder
        )

        write(
            sheet(RequestsScreenshot.board(), themeStore: light, model: model),
            name: "light-feedback",
            height: canvas.height,
            to: folder
        )
        write(
            sheet(RequestsScreenshot.filters(), themeStore: light, model: model),
            name: "light-feedback-filters",
            height: canvas.height,
            to: folder
        )

        if var fight = model.fights.first(where: { $0.id == "sweat" }) {
            fight.id = "details-preview"
            fight.windowStart = Date(timeIntervalSince1970: 1_789_776_000)
            fight.windowEnd = fight.windowStart.addingTimeInterval(7 * 86_400)
            fight.timeZone = "Europe/Paris"
            fight.joinCode = "WALK742"
            for store in [themeStore, light] {
                for size in [DynamicTypeSize.large, .accessibility3] {
                    write(
                        frame(
                            FightDetailView(fight: fight, pane: .details).environment(\.dynamicTypeSize, size),
                            tab: .fights, themeStore: store, model: model
                        ),
                        name: "\(store.mode.rawValue)-details\(size == .large ? "" : "-large-text")",
                        height: size == .large ? canvas.height : tallHeight,
                        to: folder
                    )
                }
            }
            fight.joinCode = nil
            fight.inviter = nil
            fight.timeZone = nil
            write(
                frame(FightDetailView(fight: fight, pane: .details), tab: .fights, themeStore: themeStore, model: model),
                name: "night-details-legacy", height: canvas.height, to: folder
            )
        }

        write(
            sheet(NotificationSettingsView(), themeStore: light, model: model),
            name: "light-notifications", height: tallHeight, to: folder
        )

        // The design system page is one long scroll. ImageRenderer returns nil well
        // before the texture limit, so it is exported as a run of slices instead of
        // one tall canvas.
        for store in [themeStore, light] {
            for slice in 0..<designSystemSlices {
                write(
                    designSystem(store, slice: slice),
                    name: "09-design-system-\(store.mode.rawValue)-\(slice + 1)",
                    height: designSystemSliceHeight,
                    to: folder
                )
            }
        }

        let localization = Bundle.main.preferredLocalizations.first ?? "unknown"
        try? Data(localization.utf8).write(to: folder.appendingPathComponent("done.txt"))
    }

    private struct Shot {
        let name: String
        let view: (ThemeStore, AppModel) -> AnyView
    }

    #if DEBUG && targetEnvironment(simulator)
    static func exportCompanion() {
        guard CompanionPreview.isEnabled else { return }
        let folder = URL.documentsDirectory.appending(path: "companion-shots")
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
        catch { print("Companion capture directory could not be created."); return }

        for mode in Mode.allCases {
            let store = ThemeStore(transient: mode)
            let model = CompanionPreview.model()
            let session = SessionStore(companionPreview: ())
            let steps = HealthKitStepsStore()
            steps.setCompanionPreviewStatus(.steps(count: 8_432))
            let feed = FeedStore()
            feed.posts = CompanionPreview.posts()
            let companions = CompanionStore()
            let wrap: (AnyView, FFTab?) -> AnyView = { content, tab in
                AnyView(
                    VStack(spacing: 0) {
                        Color.clear.frame(height: 44)
                        content.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top).clipped()
                        if let tab { FFTabBar(tab: .constant(tab)) }
                        Color.clear.frame(height: 24)
                    }
                    .background(store.theme.bg)
                    .environmentObject(store)
                    .environmentObject(model)
                    .environmentObject(session)
                    .environmentObject(steps)
                    .environmentObject(feed)
                    .environmentObject(companions)
                    .environmentObject(SpecialPurchases())
                    .environmentObject(CustomCharacterPurchases())
                    .environmentObject(AccountPreferencesStore())
                    .environment(\.ffTheme, store.theme)
                    .environment(\.colorScheme, store.theme.colorScheme)
                    .environment(\.ffStaticRender, true)
                )
            }
            let group = model.fight(id: CompanionPreview.groupID)!
            let duel = model.fight(id: CompanionPreview.duelID)!
            let invite = model.fight(id: CompanionPreview.invitationID)!
            let shots: [(String, AnyView, FFTab)] = [
                ("fights", AnyView(FightsListView()), .fights),
                ("fights-invited", AnyView(FightsListView(filter: .invited)), .fights),
                ("fights-past", AnyView(FightsListView(filter: .past)), .fights),
                ("duel", AnyView(FightDetailView(fight: duel)), .fights),
                ("group", AnyView(FightDetailView(fight: group)), .fights),
                ("edit", AnyView(EditFightView(fight: group)), .fights),
                ("invitation", AnyView(FightDetailView(fight: invite)), .fights),
                ("history", AnyView(FightDetailView(fight: group, pane: .history)), .fights),
                ("details", AnyView(FightDetailView(fight: group, pane: .details)), .fights),
                ("fight-feed", AnyView(FightDetailView(fight: group, pane: .feed)), .fights),
                ("new", AnyView(NewFightView()), .newFight),
                ("review", AnyView(NewFightView(opening: .create, initialStep: 4)), .newFight),
                ("you", AnyView(YouView()), .you),
                ("picker", AnyView(CompanionPicker(selection: .badger)), .you),
                ("picker-limited", AnyView(CompanionPicker(selection: .limitedBlackPanther)), .you),
                ("feed", AnyView(FeedView()), .feed),
                ("compose", AnyView(FeedComposeSheet()), .feed),
            ]
            for (name, view, tab) in shots {
                write(wrap(view, name == "compose" ? nil : tab), name: "\(mode.rawValue)-\(name)", height: canvas.height, to: folder, scale: 1)
            }
            for kind in FightDayChartKind.allCases {
                let view = AnyView(FFScreen {
                    FFSection(title: String(appLocalized: "Every day so far")) {
                        FFCard {
                            FightDayChartsView(days: group.days, standings: group.standings, initialKind: kind) { value in
                                model.formatScore(value, metric: group.metric)
                            }
                        }
                    }
                })
                write(wrap(view, .fights), name: "\(mode.rawValue)-chart-\(kind.rawValue)", height: canvas.height, to: folder, scale: 1)
            }
            for (name, view, tab) in shots where ["fights", "group", "new", "you", "picker", "picker-limited"].contains(name) {
                write(
                    AnyView(wrap(view, tab).environment(\.dynamicTypeSize, .accessibility3)),
                    name: "\(mode.rawValue)-\(name)-large-text", height: canvas.height, to: folder, scale: 1
                )
            }
            let longNameCompanions = CompanionStore()
            longNameCompanions.selection = .limitedBaldEagle
            for width in [CGFloat(375), 393] {
                for size in [DynamicTypeSize.large, .accessibility3] {
                    write(
                        AnyView(wrap(AnyView(YouView().environmentObject(longNameCompanions)), .you)
                            .environment(\.dynamicTypeSize, size)),
                        name: "\(mode.rawValue)-you-special-\(Int(width))\(size == .large ? "" : "-large-text")",
                        size: CGSize(width: width, height: size == .large ? canvas.height : tallHeight),
                        scale: 1, to: folder
                    )
                }
            }
            // Every Strava screen, on the same sample people: what Strava's review asks to see.
            model.fights += CompanionPreview.stravaFights().filter { fight in !model.fights.contains { $0.id == fight.id } }
            let ride = model.fight(id: CompanionPreview.stravaIDs["ride"]!)!
            let stravaShots: [(String, AnyView, FFTab)] = [
                ("strava-fights", AnyView(FightsListView()), .fights),
                ("strava-ride", AnyView(FightDetailView(fight: ride)), .fights),
                ("strava-ride-details", AnyView(FightDetailView(fight: ride, pane: .details)), .fights),
                ("strava-minutes", AnyView(FightDetailView(fight: model.fight(id: CompanionPreview.stravaIDs["minutes"]!)!)), .fights),
                ("strava-fast5k", AnyView(FightDetailView(fight: model.fight(id: CompanionPreview.stravaIDs["fast5k"]!)!)), .fights),
                ("strava-activities", AnyView(StravaActivitiesView(fight: ride)), .fights),
                ("strava-what-counts", AnyView(NewFightView(opening: .create, initialStep: 0)), .newFight),
            ]
            for state in ["connected", "notConnected", "importing", "closedTest", "revoked"] {
                StravaConnectionStore.shared.showPreview(state)
                let sheet = StravaSheet(privacy: YouView.sitePage("privacy"), terms: YouView.sitePage("terms"))
                write(wrap(AnyView(sheet), nil), name: "\(mode.rawValue)-strava-sheet-\(state)", height: tallHeight, to: folder, scale: 1)
            }
            StravaConnectionStore.shared.showPreview("connected")
            for (name, view, tab) in stravaShots {
                write(wrap(view, tab), name: "\(mode.rawValue)-\(name)", height: tallHeight, to: folder, scale: 1)
            }
            for state in CompanionPreview.DisplayState.allCases where state != .populated && state != .offline {
                model.showCompanionPreviewState(state)
                steps.setCompanionPreviewStatus(state == .loading ? .reading : .empty)
                let content = model.fights.first.map { AnyView(FightDetailView(fight: $0)) } ?? AnyView(FightsListView())
                write(wrap(content, .fights), name: "\(mode.rawValue)-\(state.rawValue)", height: canvas.height, to: folder, scale: 1)
            }
        }
        try? Data("393 × 852 points; SwiftUI ImageRenderer; sample data".utf8).write(to: folder.appending(path: "done.txt"))
    }
    #endif

    private static func shots(model: AppModel) -> [Shot] {
        let fight = model.fights.first { $0.id == "sweat" }
        let invited = model.fights.first { $0.id == "desk" }
        return [
            Shot(name: "00-welcome") { store, _ in
                let theme = store.theme
                return AnyView(
                    WelcomeView()
                    .background(theme.bg)
                    .environmentObject(store)
                    .environmentObject(model)
                    .environmentObject(SessionStore(preview: ()))
                    .environmentObject(HealthKitStepsStore())
                    .environment(\.ffTheme, theme)
                    .environment(\.colorScheme, theme.colorScheme)
                    .environment(\.ffStaticRender, true)
                )
            },
            Shot(name: "01-fights") { store, model in
                frame(FightsListView(), tab: .fights, themeStore: store, model: model)
            },
            Shot(name: "02-fight-detail") { store, model in
                frame(detail(fight), tab: .fights, themeStore: store, model: model)
            },
            Shot(name: "02-edit-fight") { store, model in
                if let fight {
                    return sheet(EditFightView(fight: fight), themeStore: store, model: model)
                }
                return sheet(Color.clear, themeStore: store, model: model)
            },
            Shot(name: "03-fight-invited") { store, model in
                frame(detail(invited), tab: .fights, themeStore: store, model: model)
            },
            Shot(name: "04-new") { store, model in
                frame(NewFightView(opening: .choose), tab: .newFight, themeStore: store, model: model)
            },
            Shot(name: "04-new-join") { store, model in
                frame(NewFightView(opening: .join), tab: .newFight, themeStore: store, model: model)
            },
            Shot(name: "05-you") { store, model in
                frame(YouView(), tab: .you, themeStore: store, model: model)
            },
            Shot(name: "05-preferences") { store, model in
                sheet(PreferencesView(), themeStore: store, model: model)
            },
            Shot(name: "05-notifications") { store, model in
                sheet(NotificationSettingsView(), themeStore: store, model: model)
            },
            Shot(name: "05-in-app-alert") { store, model in
                let alert = InAppAlert(
                    id: "start-first-fight",
                    title: "Start your first fight",
                    body: "Add a friend by username, pick 3 days to a month, and see who walks more. You can also set what the loser has to do.",
                    imageURL: nil,
                    buttons: [
                        .init(title: "New fight", action: "new_fight", url: nil, primary: true),
                        .init(title: "Not now", action: "dismiss", url: nil, primary: false),
                    ]
                )
                return AnyView(
                    frame(FightsListView(), tab: .fights, themeStore: store, model: model)
                        .overlay {
                            InAppAlertView(inAppAlert: alert, onChoose: { _ in }, onDismiss: {})
                                .environment(\.ffTheme, store.theme)
                        }
                )
            },
            Shot(name: "05-notifications-large-text") { store, model in
                sheet(NotificationSettingsView().environment(\.dynamicTypeSize, .accessibility2), themeStore: store, model: model)
            },
            Shot(name: "05-feed") { store, model in
                frame(FeedView(), tab: .feed, themeStore: store, model: model)
            },
            Shot(name: "06-feedback-filters") { store, model in
                sheet(RequestsScreenshot.filters(), themeStore: store, model: model)
            },
            Shot(name: "06-requests") { store, model in
                sheet(RequestsScreenshot.board(), themeStore: store, model: model)
            },
            Shot(name: "07-request-detail") { store, model in
                sheet(RequestsScreenshot.detail(), themeStore: store, model: model)
            },
            Shot(name: "08-request-compose") { store, model in
                sheet(RequestsScreenshot.compose(), themeStore: store, model: model)
            },
        ]
    }

    /// Lays the whole page out once, then shows one slice of it.
    private static func designSystem(_ store: ThemeStore, slice: Int) -> AnyView {
        let theme = store.theme
        let full = designSystemSliceHeight * CGFloat(designSystemSlices)
        return AnyView(
            DesignSystemView()
                .environmentObject(store)
                .environment(\.ffTheme, theme)
                .environment(\.colorScheme, theme.colorScheme)
                .environment(\.ffStaticRender, true)
                .frame(width: canvas.width, height: full, alignment: .top)
                .offset(y: -CGFloat(slice) * designSystemSliceHeight)
                .frame(width: canvas.width, height: designSystemSliceHeight, alignment: .top)
                .clipped()
                .background(theme.bg)
        )
    }

    @ViewBuilder
    private static func detail(_ fight: Fight?) -> some View {
        if let fight {
            FightDetailView(fight: fight)
        } else {
            Color.clear
        }
    }

    private static func sheet<Content: View>(
        _ content: Content,
        themeStore: ThemeStore,
        model: AppModel
    ) -> AnyView {
        let theme = themeStore.theme
        return AnyView(
            Color.clear
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .overlay(alignment: .top) {
                    content
                }
                .background(theme.bg)
                .environmentObject(themeStore)
                .environmentObject(model)
                .environmentObject(CompanionStore())
                .environmentObject(AccountPreferencesStore())
                .environmentObject(SessionStore(screenshot: ()))
                .environmentObject(HealthKitStepsStore())
                .environment(\.ffTheme, theme)
                .environment(\.colorScheme, theme.colorScheme)
                .environment(\.ffStaticRender, true)
        )
    }

    private static func frame<Content: View>(
        _ content: Content,
        tab: FFTab,
        themeStore: ThemeStore,
        model: AppModel
    ) -> AnyView {
        let theme = themeStore.theme
        let session = SessionStore(screenshot: ())
        return AnyView(
            VStack(spacing: 0) {
                content
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .clipped()
                FFTabBar(tab: .constant(tab))
            }
            .background(theme.bg)
            .environmentObject(themeStore)
            .environmentObject(model)
            .environmentObject(CompanionStore())
            .environmentObject(AccountPreferencesStore())
            .environmentObject(session)
            .environmentObject(HealthKitStepsStore())
            .environmentObject(FeedStore())
            .environmentObject(SpecialPurchases())
            .environmentObject(CustomCharacterPurchases())
            .environment(\.ffTheme, theme)
            .environment(\.colorScheme, theme.colorScheme)
            .environment(\.ffStaticRender, true)
        )
    }

    private static func write(
        _ view: AnyView,
        name: String,
        size: CGSize,
        scale: CGFloat = 2,
        to folder: URL
    ) {
        let renderer = ImageRenderer(content: view.frame(width: size.width, height: size.height))
        renderer.scale = scale
        guard let data = renderer.uiImage?.pngData() else { return }
        try? data.write(to: folder.appendingPathComponent("\(name).png"))
    }

    private static func write(
        _ view: AnyView,
        name: String,
        height: CGFloat,
        to folder: URL,
        scale: CGFloat = 2
    ) {
        write(
            view,
            name: name,
            size: CGSize(width: canvas.width, height: height),
            scale: scale,
            to: folder
        )
    }
}
