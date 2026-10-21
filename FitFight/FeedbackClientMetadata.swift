import Foundation
import UIKit

struct FitFightFeedbackMetadata: Equatable, Hashable {
    var appVersion: String?
    var appBuild: String?
    var backend: String?
    var bundleId: String?
    var language: String?
    var preferredLanguages: [String]?
    var locale: String?
    var region: String?
    var timeZone: String?
    var calendar: String?
    var hourCycle: String?
    var measurementSystem: String?
    var os: String?
    var osVersion: String?
    var deviceModel: String?
    var idiom: String?
    var look: String?
    var appearance: String?
    var layoutDirection: String?
    var contentSize: String?
    var reduceMotion: Bool?
    var boldText: Bool?
    var increaseContrast: Bool?
    var voiceOver: Bool?
    var lowPowerMode: Bool?
    var thermalState: String?
    var backgroundRefresh: String?
    var screenScale: Double?
    var screenWidth: Double?
    var screenHeight: Double?
    /// Sent from a Strava screen, or soon after one: the server keeps the report away from Cursor.
    var stravaScreen: Bool?

    @MainActor
    static func current() -> FitFightFeedbackMetadata {
        let locale = Locale.current
        let traits = UITraitCollection.current
        let screen = UIScreen.main.bounds
        var info = utsname()
        uname(&info)
        var machine = info.machine
        let machineBytes = MemoryLayout.size(ofValue: machine)
        let model = withUnsafePointer(to: &machine) { pointer in
            pointer.withMemoryRebound(to: CChar.self, capacity: machineBytes) {
                String(cString: $0)
            }
        }

        let hour: String?
        switch locale.hourCycle {
        case .zeroToEleven, .oneToTwelve:
            hour = "12"
        case .zeroToTwentyThree, .oneToTwentyFour:
            hour = "24"
        @unknown default:
            hour = nil
        }

        let idiom: String
        switch UIDevice.current.userInterfaceIdiom {
        case .phone: idiom = "phone"
        case .pad: idiom = "pad"
        case .mac: idiom = "mac"
        default: idiom = "other"
        }

        let thermal: String
        switch ProcessInfo.processInfo.thermalState {
        case .nominal: thermal = "nominal"
        case .fair: thermal = "fair"
        case .serious: thermal = "serious"
        case .critical: thermal = "critical"
        @unknown default: thermal = "unknown"
        }

        let refresh: String
        switch UIApplication.shared.backgroundRefreshStatus {
        case .available: refresh = "available"
        case .denied: refresh = "denied"
        case .restricted: refresh = "restricted"
        @unknown default: refresh = "unknown"
        }

        return FitFightFeedbackMetadata(
            appVersion: AppVersion.marketing,
            appBuild: AppVersion.build,
            backend: AppVersion.backend,
            bundleId: Bundle.main.bundleIdentifier,
            language: locale.language.languageCode?.identifier,
            preferredLanguages: Array(Locale.preferredLanguages.prefix(8)),
            locale: locale.identifier,
            region: locale.region?.identifier,
            timeZone: TimeZone.current.identifier,
            calendar: String(describing: locale.calendar.identifier),
            hourCycle: hour,
            measurementSystem: locale.measurementSystem == .metric ? "metric" : "us",
            os: UIDevice.current.systemName,
            osVersion: UIDevice.current.systemVersion,
            deviceModel: model,
            idiom: idiom,
            look: UserDefaults.standard.string(forKey: "ff.mode") ?? Mode.night.rawValue,
            appearance: traits.userInterfaceStyle == .dark ? "dark" : "light",
            layoutDirection: traits.layoutDirection == .rightToLeft ? "rtl" : "ltr",
            contentSize: UIApplication.shared.preferredContentSizeCategory.rawValue,
            reduceMotion: UIAccessibility.isReduceMotionEnabled,
            boldText: UIAccessibility.isBoldTextEnabled,
            increaseContrast: UIAccessibility.isDarkerSystemColorsEnabled,
            voiceOver: UIAccessibility.isVoiceOverRunning,
            lowPowerMode: ProcessInfo.processInfo.isLowPowerModeEnabled,
            thermalState: thermal,
            backgroundRefresh: refresh,
            screenScale: UIScreen.main.scale,
            screenWidth: screen.width,
            screenHeight: screen.height,
            stravaScreen: Analytics.recentStravaScreen ? true : nil
        )
    }
}

extension FitFightFeedbackMetadata: Codable {
    enum CodingKeys: String, CodingKey {
        case appVersion = "app_version"
        case appBuild = "app_build"
        case backend
        case bundleId = "bundle_id"
        case language
        case preferredLanguages = "preferred_languages"
        case locale
        case region
        case timeZone = "time_zone"
        case calendar
        case hourCycle = "hour_cycle"
        case measurementSystem = "measurement_system"
        case os
        case osVersion = "os_version"
        case deviceModel = "device_model"
        case idiom
        case look
        case appearance
        case layoutDirection = "layout_direction"
        case contentSize = "content_size"
        case reduceMotion = "reduce_motion"
        case boldText = "bold_text"
        case increaseContrast = "increase_contrast"
        case voiceOver = "voice_over"
        case lowPowerMode = "low_power_mode"
        case thermalState = "thermal_state"
        case backgroundRefresh = "background_refresh"
        case screenScale = "screen_scale"
        case screenWidth = "screen_width"
        case screenHeight = "screen_height"
        case stravaScreen = "strava_screen"
    }
}
