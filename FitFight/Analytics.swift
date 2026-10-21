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
        config.sessionReplay = true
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
    private static var replayWasActive = false
    private static var lastStravaScreen: Date?

    /// A Strava screen is open or closed in the last 15 minutes, so a bug report or screenshot sent
    /// now can hold Strava data. Such feedback never goes to the automatic fix agent.
    static var recentStravaScreen: Bool {
        stravaScreens > 0 || lastStravaScreen.map { Date().timeIntervalSince($0) < 15 * 60 } == true
    }

    static func pauseReplay() {
        stravaScreens += 1
        lastStravaScreen = Date()
        guard started, stravaScreens == 1 else { return }
        replayWasActive = PostHogSDK.shared.isSessionReplayActive()
        PostHogSDK.shared.stopSessionRecording()
    }

    static func resumeReplay() {
        guard stravaScreens > 0 else { return }
        stravaScreens -= 1
        lastStravaScreen = Date()
        guard started, stravaScreens == 0, replayWasActive else { return }
        PostHogSDK.shared.startSessionRecording(resumeCurrent: true)
    }
}

/// Stops session replay while this view is on screen and `active` is true: any screen that shows
/// a Strava Fight, the Strava sheet, or Your activities.
struct StravaReplayPause: ViewModifier {
    let active: Bool

    func body(content: Content) -> some View {
        content
            .onAppear { if active { Analytics.pauseReplay() } }
            .onDisappear { if active { Analytics.resumeReplay() } }
            .onChange(of: active) { _, now in
                if now { Analytics.pauseReplay() } else { Analytics.resumeReplay() }
            }
    }
}

extension View {
    func pausesReplay(_ active: Bool = true) -> some View {
        modifier(StravaReplayPause(active: active))
    }
}
