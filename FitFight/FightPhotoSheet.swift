import SwiftUI
import UIKit

/// Tap the group photo at the top of a fight: who is on it, when the next one comes, and why it takes a while.
struct FightPhotoSheet: View {
    let fight: Fight
    let photo: FightPhoto
    @Environment(\.dismiss) private var dismiss
    @Environment(\.ffTheme) private var theme
    @State private var height: CGFloat = 320
    @State private var bottomInset: CGFloat = 0

    var body: some View {
        ScrollView {
            content
        }
        .scrollBounceBehavior(.basedOnSize)
        .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { bottomInset = $0 }
        .presentationDetents([.height(height)])
    }

    private var content: some View {
        let racers = fight.standings.filter { !$0.invited && !$0.deferred }.map(\.person)
        let on = racers.filter { photo.runnerIDs.contains($0.id) }
        let missing = racers.filter { !photo.runnerIDs.contains($0.id) }
        return VStack(alignment: .leading, spacing: 16) {
            FFSheetHeader(title: String(appLocalized: "Fight photo")) { dismiss() }
                .padding(.bottom, -4)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    (Text(verbatim: "\(on.count) ")
                        + Text(String(appLocalized: "fight-photo.of-total", defaultValue: "of \(racers.count)"))
                            .foregroundStyle(theme.textTertiary))
                        .ffType(.metric)
                        .foregroundStyle(theme.text)
                    Text(String(appLocalized: "on this photo"))
                        .ffType(.label)
                        .foregroundStyle(theme.textSecondary)
                }
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    let scheduled = context.date < fight.windowEnd && (photo.nextAt.map { $0 < fight.windowEnd } ?? false)
                    let joining = photo.drawing || scheduled ? missing : []
                    Text(status(missing: joining, now: context.date))
                        .ffType(.caption)
                        .foregroundStyle(joining.isEmpty ? theme.textSecondary : gold)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)
            FFFlow(spacing: 16) {
                ForEach(on + missing) { person in
                    let later = !photo.runnerIDs.contains(person.id)
                    VStack(spacing: 4) {
                        CompanionAvatar(person, size: 48)
                            .opacity(later ? 0.45 : 1)
                        Text(person.isYou ? String(appLocalized: "You") : person.name)
                            .ffType(.micro)
                            .foregroundStyle(later ? gold : theme.textSecondary)
                            .lineLimit(1)
                    }
                    .frame(minWidth: 48, maxWidth: 120)
                    .accessibilityElement(children: .combine)
                }
            }
            (Text(String(appLocalized: "Why it takes a while.")).font(.ff(12, 800)).foregroundStyle(theme.text)
                + Text(verbatim: " ")
                + Text(String(appLocalized: "Each new photo costs us money to draw. So we wait an hour after someone joins or changes companion, then draw one photo with all the changes. Each fight gets up to 2 new photos a day.")))
                .ffType(.caption)
                .foregroundStyle(theme.textSecondary)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
        // The sheet adds the home indicator's inset below a height detent, and that inset counts toward the 24 pt.
        .padding(.bottom, max(0, 24 - bottomInset))
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
    }

    /// Gold is progress. Day's cream needs it darker to read, so there it mixes with text like the mirror.
    private var gold: Color {
        guard theme.mode == .day else { return theme.gold }
        var gold: (r: CGFloat, g: CGFloat, b: CGFloat, a: CGFloat) = (0, 0, 0, 0)
        var text = gold
        UIColor(theme.gold).getRed(&gold.r, green: &gold.g, blue: &gold.b, alpha: &gold.a)
        UIColor(theme.text).getRed(&text.r, green: &text.g, blue: &text.b, alpha: &text.a)
        return Color(.sRGB, red: gold.r * 0.58 + text.r * 0.42, green: gold.g * 0.58 + text.g * 0.42,
                     blue: gold.b * 0.58 + text.b * 0.42)
    }

    /// `missing` are the racers not on the photo yet.
    private func status(missing: [Person], now: Date) -> String {
        let calendar = Calendar.current
        let time = Date.FormatStyle(date: .omitted, time: .shortened).locale(AppLocalization.locale)
        guard !missing.isEmpty else {
            let at = photo.drawnAt.formatted(time)
            if calendar.isDateInToday(photo.drawnAt) {
                return String(appLocalized: "fight-photo.drawn-today", defaultValue: "Drawn today at \(at).")
            }
            if calendar.isDateInYesterday(photo.drawnAt) {
                return String(appLocalized: "fight-photo.drawn-yesterday", defaultValue: "Drawn yesterday at \(at).")
            }
            let day = photo.drawnAt.formatted(Date.FormatStyle(locale: AppLocalization.locale).day().month(.abbreviated))
            return String(appLocalized: "fight-photo.drawn-on", defaultValue: "Drawn on \(day) at \(at).")
        }
        // You first, so a sentence that starts with the names starts with You.
        let ordered = missing.filter(\.isYou) + missing.filter { !$0.isYou }
        let list = ListFormatter()
        list.locale = AppLocalization.locale
        let you = String(appLocalized: "You")
        if photo.drawing {
            let names = list.string(from: ordered.map { $0.isYou ? you.lowercased(with: AppLocalization.locale) : $0.name }) ?? ""
            return String(appLocalized: "fight-photo.drawing",
                          defaultValue: "The new photo with \(names) is being drawn. Ready in a few minutes.")
        }
        let names = list.string(from: ordered.map { $0.isYou ? you : $0.name }) ?? ""
        // English says "joins" for one other person and "join" otherwise; French also tells "vous" apart.
        let youJoin = ordered[0].isYou, one = ordered.count == 1
        if let next = photo.nextAt, next > now, calendar.isDateInToday(next) {
            let at = next.formatted(time), wait = RemainingTime.phrase(from: now, until: next)
            return youJoin
                ? String(appLocalized: "fight-photo.joins-today.you", defaultValue: "\(names) join the photo around \(at). In \(wait).")
                : one
                ? String(appLocalized: "fight-photo.joins-today.one", defaultValue: "\(names) joins the photo around \(at). In \(wait).")
                : String(appLocalized: "fight-photo.joins-today.many", defaultValue: "\(names) join the photo around \(at). In \(wait).")
        }
        if let next = photo.nextAt, next > now, calendar.isDateInTomorrow(next) {
            let at = next.formatted(time)
            return youJoin
                ? String(appLocalized: "fight-photo.joins-tomorrow.you", defaultValue: "\(names) join tomorrow’s photo around \(at).")
                : one
                ? String(appLocalized: "fight-photo.joins-tomorrow.one", defaultValue: "\(names) joins tomorrow’s photo around \(at).")
                : String(appLocalized: "fight-photo.joins-tomorrow.many", defaultValue: "\(names) join tomorrow’s photo around \(at).")
        }
        return youJoin
            ? String(appLocalized: "fight-photo.joins-next.you", defaultValue: "\(names) join the next photo.")
            : one
            ? String(appLocalized: "fight-photo.joins-next.one", defaultValue: "\(names) joins the next photo.")
            : String(appLocalized: "fight-photo.joins-next.many", defaultValue: "\(names) join the next photo.")
    }
}
