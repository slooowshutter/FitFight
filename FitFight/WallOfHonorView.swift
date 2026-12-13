import SwiftUI

struct HonorFinish: Identifiable {
    let id: UUID
    let name: String
    let start: Date
    let end: Date
    let place: Int
    let fieldSize: Int
    let standings: [Standing]
    let action: String?

    static func results(_ rows: [ProfileHistoryRow], rounds: [Fight]) -> [HonorFinish] {
        // A series can have several medals. Only the exact final round can supply its scores and action.
        var finals: [UUID: Fight] = [:]
        for round in rounds where round.serverState == "final" {
            if let id = UUID(uuidString: round.id) { finals[id] = round }
        }
        return rows.compactMap { row -> HonorFinish? in
            guard let place = row.medalPlace, let start = parseServerDate(row.startsAt),
                  let end = parseServerDate(row.endsAt), start < end else { return nil }
            let round = row.fightId.flatMap { finals[$0] }
            return HonorFinish(
                id: row.id, name: row.name ?? String(appLocalized: "Fight result"), start: start, end: end,
                place: place, fieldSize: row.fieldSize,
                standings: round?.standings.filter { !$0.invited && !$0.deferred } ?? [],
                action: round?.hasAction == true ? round?.actionText : nil
            )
        }.sorted { $0.end > $1.end }
    }

    var loser: Person? {
        guard standings.count == fieldSize, let last = standings.last, let rank = last.rank,
              !standings.dropLast().contains(where: { $0.rank == rank }) else { return nil }
        return last.person
    }

    @MainActor var placement: String {
        String(appLocalized: "fight.rank-of", defaultValue: "\(AppModel.ordinal(place)) of \(fieldSize)")
    }

    var summary: String {
        let days = Calendar.current.dateComponents([.day], from: start, to: end).day ?? 0
        let hours = max(1, Int((end.timeIntervalSince(start) / 3600).rounded()))
        let length: String = switch days {
        case 0: String(appLocalized: "duration.hours", defaultValue: "\(hours) hours")
        case 7: String(appLocalized: "1 week")
        case 14: String(appLocalized: "2 weeks")
        case 30: String(appLocalized: "1 month")
        default: String(appLocalized: "duration.days", defaultValue: "\(days) days")
        }
        let people: String
        if fieldSize == 2, let rival = standings.first(where: { !$0.person.isYou }) {
            people = String(appLocalized: "honor.duel", defaultValue: "1v1 with \(rival.person.name)")
        } else {
            people = String(appLocalized: "feed.audience-people", defaultValue: "\(fieldSize) people")
        }
        return [String(appLocalized: "Steps"), length, people].joined(separator: " · ")
    }
}

struct WallOfHonorView: View {
    let userID: UUID
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @Environment(\.scenePhase) private var scenePhase
    @State private var refreshID = 0
    @State private var finishes: [HonorFinish]?
    @State private var played = 0
    @State private var failure: String?
    @State private var selectedPlace: Int?
    @State private var selectedFight: HonorFinish?

    var body: some View {
        FFScreen {
            if let failure {
                FFNotice(text: failure, tone: .ember, systemImage: "exclamationmark.triangle")
                FFButton(title: String(appLocalized: "Retry"), kind: .secondary) { refreshID += 1 }
            }
            if let finishes {
                if finishes.isEmpty {
                    VStack(spacing: 10) {
                        Image(systemName: "medal").font(.system(size: 64)).foregroundStyle(theme.textFaint)
                        Text(String(appLocalized: "Your wall is empty")).ffType(.heading)
                        Text(String(appLocalized: "Win a fight, finish second out of at least three people, or third out of at least four."))
                            .ffType(.body).foregroundStyle(theme.textSecondary).multilineTextAlignment(.center)
                        FFButton(title: String(appLocalized: "Start a fight")) { model.tab = .newFight }
                    }
                    .frame(maxWidth: .infinity).padding(.top, 40)
                } else {
                    collection(finishes)
                    if let selectedPlace {
                        HStack {
                            Text(String(appLocalized: "honor.filter", defaultValue: "Only \(AppModel.ordinal(selectedPlace)) places"))
                                .ffType(.caption).foregroundStyle(theme.textSecondary)
                            Spacer()
                            Button(String(appLocalized: "Show all")) { self.selectedPlace = nil }
                                .ffType(.label).foregroundStyle(theme.mossText).frame(minHeight: 32)
                        }
                    }
                    LazyVStack(spacing: theme.space.cardGap) {
                        history(finishes.filter { selectedPlace == nil || $0.place == selectedPlace })
                    }
                }
            } else if failure == nil {
                FFLoadingBlock()
            }
        }
        .navigationTitle(String(appLocalized: "Wall of Honor"))
        .task(id: refreshID) { await load() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { refreshID += 1 }
        }
        .sheet(item: $selectedFight) { finish in
            detail(finish)
                .presentationDetents([.height(finish.standings.isEmpty ? 360 : 560), .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(theme.overlay)
                .fitFightTheme(theme)
        }
    }

    private func load() async {
        failure = nil
        #if DEBUG && targetEnvironment(simulator)
        if CompanionPreview.isEnabled {
            if CompanionPreview.displayState == .loading { return }
            if CompanionPreview.displayState == .offline && refreshID == 0 {
                failure = URLError(.notConnectedToInternet).localizedDescription
                return
            }
            played = CompanionPreview.sampleHistory.count
            finishes = played == 0 ? [] : CompanionPreview.honorFinishes
            return
        }
        #endif
        do {
            await model.waitForRefresh()
            let history = try await ProfileScreenStore.medalHistory(userID: userID, session: session)
            let ids = Set(history.podiums.compactMap(\.fightId))
            let stale = model.fights.contains { fight in
                fight.serverState != "final" && UUID(uuidString: fight.id).map(ids.contains) == true
            }
            if !ids.isEmpty && (stale || model.refreshError != nil || model.friends == nil) {
                await model.refreshFromServer(session: session, trigger: .manual, performMaintenance: false)
                try Task.checkCancellation()
                guard session.authSession?.user.id == userID else { return }
                failure = model.refreshError
            }
            // Friend rounds have their own snapshot. They may never have been opened on this phone.
            let loaded = (model.fights + model.friendRounds).compactMap { $0.serverState == "final" ? UUID(uuidString: $0.id) : nil }
            if !ids.isSubset(of: loaded) && model.friends != nil {
                do {
                    try await model.refreshFriendRounds()
                } catch {
                    guard !Task.isCancelled, session.authSession?.user.id == userID else { return }
                    failure = error.localizedDescription
                }
                try Task.checkCancellation()
                guard session.authSession?.user.id == userID else { return }
            }
            let results = HonorFinish.results(history.podiums, rounds: model.fights + model.friendRounds)
            played = history.played
            finishes = results
            if let selectedPlace, !results.contains(where: { $0.place == selectedPlace }) { self.selectedPlace = nil }
            if let selectedFight { self.selectedFight = results.first { $0.id == selectedFight.id } }
        } catch is CancellationError {
        } catch {
            guard !Task.isCancelled, session.authSession?.user.id == userID else { return }
            finishes = nil
            selectedFight = nil
            failure = error.localizedDescription
        }
    }

    private func collection(_ results: [HonorFinish]) -> some View {
        let counts = Dictionary(grouping: results, by: \.place).mapValues(\.count)
        let places = counts.count == 3 ? [2, 1, 3] : counts.keys.sorted()
        let wins = counts[1] ?? 0
        let podiums = String(appLocalized: "honor.podiums", defaultValue: "\(results.count) podiums")
        let fights = profileFightCount(played).lowercased()
        var record = AttributedString(String(appLocalized: "honor.record", defaultValue: "\(podiums) in \(fights)"))
        if let range = record.range(of: podiums) {
            record[range].foregroundColor = theme.text
            record[range].font = Font.ff(13, 800)
        }
        return VStack(spacing: 0) {
            HStack(spacing: 4) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(verbatim: wins.formatted()).font(.ff(50, 800))
                        Text(wins == 1 ? String(appLocalized: "win") : String(appLocalized: "wins")).font(.ff(26, 800))
                    }
                    .foregroundStyle(theme.mossText).lineLimit(1).minimumScaleFactor(0.7)
                    .accessibilityElement(children: .combine)
                    Text(record)
                        .ffType(.body).foregroundStyle(theme.textSecondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                ZStack {
                    HonorWreath().fill(theme.mossEdge)
                    CompanionAvatar(
                        personID: userID.uuidString, companionID: session.profile?.companionId, isYou: true,
                        monogram: session.profile?.initials ?? "FF", photoURL: session.profile?.photoURL, size: 108
                    ).offset(y: -8)
                }
                .frame(width: 134, height: 134).padding(.trailing, -6)
            }
            .padding(.horizontal, 8).frame(minHeight: 138)
            Rectangle().fill(theme.hairline).frame(height: 1)
            HStack(spacing: -24) {
                ForEach(Array(places.enumerated()), id: \.element) { index, place in
                    let tilt = (Double(index) - Double(places.count - 1) / 2) * 16
                    Button { toggle(place) } label: {
                        HonorMedal(place: place, width: place == 1 ? 94 : 72)
                            .shadow(color: selectedPlace == place ? ink(place) : theme.scrim.opacity(0.4), radius: 6, y: 4)
                    }
                    .buttonStyle(FFPressStyle())
                    .rotationEffect(.degrees(tilt), anchor: UnitPoint(x: 0.5, y: 0.8))
                    .offset(y: place == 1 ? 9 : 0)
                    .zIndex(place == 1 ? 1 : 0)
                    .accessibilityHidden(true)
                }
            }
            .frame(maxWidth: .infinity).frame(height: 174)
            .background {
                RadialGradient(colors: [theme.medalGoldWash, .clear], center: .center, startRadius: 0, endRadius: 144)
                HonorSparks().fill(theme.medalGold).allowsHitTesting(false)
            }
            HStack(spacing: 0) {
                ForEach(places, id: \.self) { place in
                    let active = selectedPlace == place
                    let label = place == 1 ? String(appLocalized: "gold") : place == 2 ? String(appLocalized: "silver") : String(appLocalized: "bronze")
                    Button { toggle(place) } label: {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(verbatim: (counts[place] ?? 0).formatted()).font(.ff(23, 800)).foregroundStyle(ink(place))
                            Text(label).ffType(.label).foregroundStyle(theme.textDim)
                        }
                        .lineLimit(1).minimumScaleFactor(0.75)
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .background(active ? ink(place).opacity(0.14) : Color.clear, in: RoundedRectangle(cornerRadius: 16))
                        .ffBorder(active ? ink(place) : .clear, radius: 16)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(FFPressStyle())
                    .accessibilityAddTraits(active ? .isSelected : [])
                }
            }
        }
        .padding(.horizontal, 12).padding(.bottom, 10)
        .background(theme.card, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .continuous))
        .ffBorder(theme.hairline, radius: theme.radius.card)
    }

    private func toggle(_ place: Int) {
        selectedPlace = selectedPlace == place ? nil : place
    }

    private func ink(_ place: Int) -> Color {
        place == 1 ? theme.medalGold : place == 2 ? theme.medalSilver : theme.medalBronze
    }

    private func history(_ rows: [HonorFinish]) -> some View {
        let byMonth = Dictionary(grouping: rows) { Calendar.current.dateComponents([.year, .month], from: $0.end) }
        let months = byMonth.values.sorted { $0[0].end > $1[0].end }
        return ForEach(months, id: \.first?.id) { group in
            FFSection(title: group[0].end.formatted(.dateTime.month(.wide).year().locale(AppLocalization.locale))) {
                FFGroupedRows {
                    ForEach(group) { finish in
                        if finish.id != group.first?.id { FFDivider() }
                        Button { selectedFight = finish } label: {
                            HStack(spacing: 12) {
                                HonorMedal(place: finish.place, width: 31)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(verbatim: finish.name).ffType(.rowTitle)
                                    Text(finish.summary).ffType(.caption).foregroundStyle(theme.textSecondary)
                                }
                                Spacer(minLength: 0)
                                VStack(alignment: .trailing, spacing: 2) {
                                    Text(finish.placement).ffType(.label)
                                    Text(finish.end.formatted(.dateTime.month(.abbreviated).day().locale(AppLocalization.locale)))
                                        .ffType(.micro).foregroundStyle(theme.textSecondary)
                                }
                                .layoutPriority(1)
                            }
                            .lineLimit(1).padding(.horizontal, 16).padding(.vertical, 12).contentShape(Rectangle())
                        }
                        .buttonStyle(FFPressStyle())
                    }
                }
            }
        }
    }

    private func detail(_ finish: HonorFinish) -> some View {
        let shown = finish.standings.enumerated().filter { $0.offset < 3 || $0.element.person.isYou }
        let more = finish.fieldSize - shown.count
        return ScrollView {
            VStack(spacing: 16) {
                VStack(spacing: 6) {
                    HonorMedal(place: finish.place, width: 80)
                    Text(finish.placement).font(.ff(18, 800))
                    Text(verbatim: finish.name).ffType(.title)
                    Text(finish.start..<finish.end, format: .interval.month(.abbreviated).day().year().locale(AppLocalization.locale))
                        .ffType(.caption).foregroundStyle(theme.textSecondary)
                    Text(finish.summary).ffType(.caption).foregroundStyle(theme.textSecondary)
                }
                .multilineTextAlignment(.center)
                if !shown.isEmpty {
                    FFGroupedRows {
                        ForEach(shown, id: \.element.id) { index, row in
                            if index > 0 { FFDivider() }
                            HStack(spacing: 10) {
                                Text(verbatim: String(row.rank ?? index + 1)).foregroundStyle(theme.textSecondary).frame(width: 16)
                                CompanionAvatar(row.person, size: 30, halfBody: true)
                                Text(verbatim: row.person.isYou ? String(appLocalized: "You") : row.person.name).lineLimit(1)
                                Spacer()
                                Text(verbatim: row.score.formatted(.number.precision(.fractionLength(0)).locale(AppLocalization.locale)))
                            }
                            .ffType(.label).padding(.horizontal, 16).padding(.vertical, 10)
                            .background(row.person.isYou ? theme.mossWash : Color.clear)
                        }
                    }
                    if more > 0 {
                        Text(String(appLocalized: "honor.more", defaultValue: "\(more) more people"))
                            .ffType(.caption).foregroundStyle(theme.textSecondary).frame(maxWidth: .infinity, alignment: .leading)
                    }
                } else {
                    Text(String(appLocalized: "Final standings are unavailable for this fight."))
                        .ffType(.caption).foregroundStyle(theme.textSecondary).multilineTextAlignment(.center)
                }
                if let action = finish.action {
                    HStack(spacing: 8) {
                        Image(systemName: "flag")
                        if let loser = finish.loser {
                            Text(String(appLocalized: "honor.loser", defaultValue: "Loser's action · \(loser.name): \(action)"))
                        } else {
                            Text(String(appLocalized: "honor.action", defaultValue: "Loser's action · \(action)"))
                        }
                        Spacer(minLength: 0)
                    }
                    .ffType(.caption).foregroundStyle(theme.textDim).padding(10)
                    .background(theme.chip, in: RoundedRectangle(cornerRadius: 14))
                }
                FFButton(title: String(appLocalized: "Got it"), kind: .secondary, fullWidth: true) { selectedFight = nil }
            }
            .padding(20).padding(.top, 8)
        }
    }
}

private struct HonorWreath: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        for side in [-1.0, 1.0] {
            var branch = Path()
            branch.move(to: CGPoint(x: -5, y: 32))
            branch.addQuadCurve(to: CGPoint(x: -29, y: -9), control: CGPoint(x: -35, y: 22))
            branch.addQuadCurve(to: CGPoint(x: -5, y: 32), control: CGPoint(x: -32, y: 20))
            for (x, y, tipX, tipY) in [
                (-10.0, 30.0, -25.0, 24.0), (-10, 29, -15, 17), (-20, 24, -33, 14),
                (-20, 23, -20, 10), (-27, 14, -36, 2), (-27, 13, -22, 1),
                (-29, 3, -33, -11), (-29, 3, -22, -8), (-29, -6, -24, -20)
            ] {
                let base = CGPoint(x: x, y: y)
                let tip = CGPoint(x: tipX, y: tipY)
                let midX = (x + tipX) / 2, midY = (y + tipY) / 2
                let dx = (y - tipY) * 0.4, dy = (tipX - x) * 0.4
                branch.move(to: base)
                branch.addQuadCurve(to: tip, control: CGPoint(x: midX + dx, y: midY + dy))
                branch.addQuadCurve(to: base, control: CGPoint(x: midX - dx, y: midY - dy))
            }
            path.addPath(branch, transform: CGAffineTransform(translationX: rect.midX, y: rect.midY)
                .scaledBy(x: side * rect.width / 84, y: rect.height / 84))
        }
        return path
    }
}

private struct HonorSparks: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        for (x, y, size) in [(37.0, 28.0, 9.0), (282, 113, 10), (262, 15, 6), (59, 125, 7)] {
            let center = CGPoint(x: x, y: y)
            path.move(to: CGPoint(x: x, y: y - size))
            for point in [CGPoint(x: x + size * 0.8, y: y), CGPoint(x: x, y: y + size),
                          CGPoint(x: x - size * 0.8, y: y), CGPoint(x: x, y: y - size)] {
                path.addQuadCurve(to: point, control: center)
            }
        }
        for (x, y) in [(18, 48), (300, 81), (269, 140), (79, 10)] {
            path.addEllipse(in: CGRect(x: x, y: y, width: 3, height: 3))
        }
        return path.applying(CGAffineTransform(scaleX: rect.width / 320, y: rect.height / 160))
    }
}

private struct HonorMedal: View {
    let place: Int
    let width: CGFloat
    @Environment(\.ffTheme) private var theme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hanging = false

    var body: some View {
        // Use the metal itself for the face in both modes. Day's darker inks are for text.
        let metal = ThemeCatalog.theme(.night)
        let face = place == 1 ? metal.medalGold : place == 2 ? metal.medalSilver : metal.medalBronze
        let shade = place == 1 ? theme.goldInk : metal.bg
        let large = width > 50
        Canvas { context, size in
            context.scaleBy(x: size.width / 102, y: size.width / 102)
            context.translateBy(x: 51, y: 95)
            for direction in [1.0, -1.0] {
                var ribbon = context
                ribbon.scaleBy(x: direction, y: 1)
                for (start, span, color) in [(-46.0, 31.0, theme.mossFill), (-39, 5, face), (-28, 3, face)] {
                    var path = Path()
                    path.move(to: CGPoint(x: start, y: -94))
                    path.addLine(to: CGPoint(x: start + span, y: -94))
                    path.addLine(to: CGPoint(x: start + span + 25, y: -48))
                    path.addLine(to: CGPoint(x: start + 25, y: -48))
                    path.closeSubpath()
                    ribbon.fill(path, with: .color(color))
                }
                var hem = Path()
                hem.addLines([CGPoint(x: -46, y: -94), CGPoint(x: -15, y: -94),
                              CGPoint(x: -12, y: -88), CGPoint(x: -43, y: -88)])
                ribbon.fill(hem, with: .color(theme.scrim.opacity(0.55)))
                if direction == 1 {
                    var fold = Path()
                    fold.addLines([CGPoint(x: -13, y: -55), CGPoint(x: 0, y: -79),
                                   CGPoint(x: 10, y: -48), CGPoint(x: -9, y: -48)])
                    ribbon.fill(fold, with: .color(theme.scrim.opacity(0.6)))
                }
            }
            let light = theme.mossOn.opacity(0.58)
            let deep = shade.opacity(0.3)
            let rim = GraphicsContext.Shading.linearGradient(Gradient(stops: [
                .init(color: .clear, location: 0), .init(color: light, location: 0.24),
                .init(color: .clear, location: 0.47), .init(color: deep, location: 0.72),
                .init(color: .clear, location: 0.91), .init(color: light, location: 1)
            ]), startPoint: CGPoint(x: -47, y: -48), endPoint: CGPoint(x: 28, y: 46))
            let loop = Path(roundedRect: CGRect(x: -20, y: -55, width: 40, height: 16), cornerRadius: 6)
            context.stroke(loop, with: .color(face), lineWidth: 6)
            context.stroke(loop, with: rim, lineWidth: 6)
            let coin = Path(ellipseIn: CGRect(x: -47, y: -48, width: 94, height: 94))
            let edge = coin.offsetBy(dx: 0, dy: 4)
            context.fill(edge, with: .color(face))
            context.fill(edge, with: .color(deep))
            context.stroke(edge, with: .color(shade), lineWidth: 1.5)
            context.fill(coin, with: .color(face))
            context.fill(coin, with: rim)
            context.stroke(coin, with: .color(light), lineWidth: 1.5)
            let inset = Path(ellipseIn: CGRect(x: -40, y: -41, width: 80, height: 80))
            context.fill(inset, with: .color(face))
            context.fill(inset, with: .linearGradient(Gradient(stops: [
                .init(color: light, location: 0), .init(color: .clear, location: 0.4),
                .init(color: .clear, location: 0.76), .init(color: deep, location: 1)
            ]), startPoint: CGPoint(x: -24, y: -41), endPoint: CGPoint(x: 24, y: 39)))
            context.stroke(inset, with: .color(deep), lineWidth: 2)
            if large {
                let ticks = Path(ellipseIn: CGRect(x: -43, y: -44, width: 86, height: 86))
                context.stroke(ticks, with: .color(shade.opacity(0.34)), style: StrokeStyle(lineWidth: 2.5, dash: [1, 3]))
                context.fill(HonorWreath().path(in: CGRect(x: -42, y: -42, width: 84, height: 84)), with: .color(deep))
                var star = Path()
                for i in 0..<10 {
                    let angle = Double(i) * .pi / 5
                    let radius = i.isMultiple(of: 2) ? 5.5 : 2.6
                    let point = CGPoint(x: sin(angle) * radius, y: -28 - cos(angle) * radius)
                    if i == 0 { star.move(to: point) } else { star.addLine(to: point) }
                }
                star.closeSubpath()
                context.fill(star, with: .color(shade))
                for x in [-12, 10] {
                    context.fill(Path(ellipseIn: CGRect(x: x, y: -29, width: 3, height: 3)), with: .color(shade))
                }
            }
            let number = Text(verbatim: String(place)).font(.ff(large ? 47 : 62, 800))
            context.draw(number.foregroundColor(light), at: CGPoint(x: 0, y: 3))
            context.draw(number.foregroundColor(shade), at: CGPoint(x: 0, y: 1))
        }
        .frame(width: width, height: width * 147 / 102)
        .rotationEffect(.degrees(!reduceMotion && width >= 72 && !hanging ? -8 : 0), anchor: .top)
        .onAppear {
            if !reduceMotion && width >= 72 {
                withAnimation(.spring(duration: 0.7, bounce: 0.45)) { hanging = true }
            }
        }
        .accessibilityHidden(true)
    }
}
