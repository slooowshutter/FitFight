import Foundation
import PostHog
import SwiftUI

@MainActor
enum Analytics {
    private static let defaultHost = "https://us.i.posthog.com"
    private static var started = false

    static func start() {
        guard !started else { return }
        guard !ScreenshotExport.isEnabled, !CompanionPreview.isEnabled else { return }

        let token = BuildEnv.posthogProjectAPIKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard token.hasPrefix("phc_") else { return }

        let hostRaw = BuildEnv.posthogHost.trimmingCharacters(in: .whitespacesAndNewlines)
        let config = PostHogConfig(
            projectToken: token,
            host: hostRaw.isEmpty ? defaultHost : hostRaw
        )
        config.errorTrackingConfig.autoCapture = true
        // Manual replay: only startSessionRecording() starts it, so a stop for a Strava screen holds even
        // when remote config, event triggers or a new session would start it again.
        config.sessionReplay = false
        // SwiftUI needs screenshot mode. The default masks keep every text and image hidden,
        // so step counts and other Health numbers never leave the phone in a replay.
        config.sessionReplayConfig.screenshotMode = true
        // Request URLs carry join codes and fight IDs.
        config.sessionReplayConfig.captureNetworkTelemetry = false
        config.captureApplicationLifecycleEvents = true
        // UIKit screen names are SwiftUI hosting controllers; ContentView names the tabs instead.
        config.captureScreenViews = false
        config.captureElementInteractions = true
        // Tap text would leak what replay masks: step counts, usernames, typed Fight names.
        config.captureAutocaptureElementText = false
        config.surveys = true
        PostHogSDK.shared.setup(config)
        // Staging (TestFlight) and prod (App Store) share one PostHog project; filter on this.
        PostHogSDK.shared.register(["environment": AppVersion.backend])
        started = true
        startReplayUnlessStrava()
        // The first launch has no cached replay settings, so the start above waits for them.
        PostHogSDK.shared.onFeatureFlags { _ in
            Task { @MainActor in startReplayUnlessStrava() }
        }
    }

    static func identify(userId: UUID) {
        guard started else { return }
        PostHogSDK.shared.identify(userId.uuidString)
    }

    /// Makes people findable by username in PostHog replays and persons.
    static func describe(_ profile: FitFightProfile) {
        guard started else { return }
        PostHogSDK.shared.setPersonProperties(userPropertiesToSet: [
            "username": profile.handle,
            "environment": AppVersion.backend,
            "app_version": "\(AppVersion.marketing) (\(AppVersion.build))",
        ])
    }

    static func reset() {
        guard started else { return }
        PostHogSDK.shared.reset()
    }

    /// Screens open that show Strava data. Strava data never goes to analytics, and screenshot mode
    /// masks text but not drawn bars, so replay stops while any of them is on screen.
    private static var stravaScreens = 0
    private static var lastStravaScreen: Date?

    /// A Strava screen is open or closed in the last 15 minutes, so a bug report or screenshot sent
    /// now can hold Strava data. Such feedback never goes to the automatic fix agent.
    static var recentStravaScreen: Bool {
        stravaScreens > 0 || lastStravaScreen.map { Date().timeIntervalSince($0) < 15 * 60 } == true
    }

    static func pauseReplay() {
        stravaScreens += 1
        lastStravaScreen = Date()
        guard started else { return }
        PostHogSDK.shared.stopSessionRecording()
    }

    static func resumeReplay() {
        guard stravaScreens > 0 else { return }
        stravaScreens -= 1
        lastStravaScreen = Date()
        startReplayUnlessStrava()
    }

    /// PostHog's own sampling and project settings still decide whether this session records.
    private static func startReplayUnlessStrava() {
        guard started, stravaScreens == 0 else { return }
        PostHogSDK.shared.startSessionRecording(resumeCurrent: true)
    }
}

/// Stops session replay while this view is on screen and `active` is true: any screen that shows
/// a Strava Fight, the Strava sheet, or Your activities. Each view releases only the pause it took,
/// and a view under a pushed page (still alive, not on screen) takes none.
struct StravaReplayPause: ViewModifier {
    let active: Bool
    @State private var visible = false
    @State private var holding = false

    func body(content: Content) -> some View {
        content
            .onAppear {
                visible = true
                hold(active)
            }
            .onDisappear {
                visible = false
                hold(false)
            }
            .onChange(of: active) { _, now in hold(visible && now) }
    }

    private func hold(_ wanted: Bool) {
        guard wanted != holding else { return }
        holding = wanted
        if wanted { Analytics.pauseReplay() } else { Analytics.resumeReplay() }
    }
}

extension View {
    func pausesReplay(_ active: Bool = true) -> some View {
        modifier(StravaReplayPause(active: active))
    }
}
