import SwiftUI

enum FightComposerStep: Int, Hashable {
    case metric = 0
    case duration = 1
    case people = 2
    case details = 3
    case review = 4
}

struct FightComposerPerson: Identifiable, Equatable {
    let id: String
    let handle: String
    let name: String
    let isOwner: Bool
    let invited: Bool
    let deferred: Bool
    let pendingAdd: Bool

    func subtitle(createMode: Bool) -> String {
        if isOwner { return String(appLocalized: "Created this fight") }
        if pendingAdd {
            return createMode
                ? String(appLocalized: "Added to this fight")
                : String(appLocalized: "Will be invited")
        }
        if deferred { return String(appLocalized: "Next round") }
        if invited { return String(appLocalized: "Invited") }
        return String(appLocalized: "In this fight")
    }
}

enum FightComposer {
    static func durationLabel(days: Int, customSchedule: Bool) -> String {
        if customSchedule { return String(appLocalized: "Custom") }
        switch days {
        case 3: return String(appLocalized: "3 days")
        case 14: return String(appLocalized: "2 weeks")
        case 30: return String(appLocalized: "1 month")
        default: return String(appLocalized: "1 week")
        }
    }

    static func endDate(from startsAt: Date, days: Int, timeZone: TimeZone = .current) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar.date(byAdding: .day, value: days, to: startsAt)
            ?? startsAt.addingTimeInterval(TimeInterval(days * 86_400))
    }

    /// Apple Health sends distance as one total per day, so a distance Fight covers whole days in its
    /// zone: from midnight on its first day to midnight as its end day begins. The server stores the same.
    static func wholeDays(_ startsAt: Date, _ endsAt: Date, timeZone: TimeZone) -> (startsAt: Date, endsAt: Date) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let start = calendar.startOfDay(for: startsAt)
        let end = calendar.startOfDay(for: endsAt)
        return (start, end > start ? end : calendar.date(byAdding: .day, value: 1, to: start) ?? start.addingTimeInterval(86_400))
    }

    static func moveWallTime(_ date: Date, from oldZone: TimeZone, to newZone: TimeZone) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = oldZone
        let components = calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        calendar.timeZone = newZone
        return calendar.date(from: components) ?? date
    }
}

struct FightComposerMetricPage: View {
    // What counts?: the measure first, then the sport.
    @Binding var choice: FightMetricChoice
    /// Strava measures show only to people in the Strava test while sharing is on; someone in the
    /// test who isn't connected gets Connect.
    var strava: FitFightStravaConnection? = nil
    /// Edit: what counts can't change once a Fight exists.
    var locked = false
    var onConnectStrava: () -> Void = {}

    @Environment(\.ffTheme) private var theme
    @State private var showsMoreSports = false

    private var measure: FightMeasure { FightMeasure(choice) }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(String(appLocalized: "What counts?"))
                    .ffType(.heading)
                    .foregroundStyle(theme.text)
                Text(locked
                     ? String(appLocalized: "What a Fight counts can’t change after it is created.")
                     : String(appLocalized: "Pick what everyone measures, then the sport."))
                    .ffType(.body)
                    .foregroundStyle(theme.textSecondary)
                    .lineSpacing(2)
            }

            if locked {
                FFGroupedRows {
                    FFGroupedRow(
                        title: choice.label,
                        subtitle: choice.summary,
                        systemImage: measure.systemImage,
                        subtitleTone: .neutral,
                        trailing: AnyView(Image(systemName: "lock").foregroundStyle(theme.textSecondary))
                    )
                }
            } else {
                FFSection(title: String(appLocalized: "Apple Health"), extraTop: false) {
                    FFGroupedRows {
                        measureRow(.steps)
                        FFDivider()
                        measureRow(.appleHealthDistance)
                    }
                }
                if let strava, strava.available, strava.tester, !strava.ownOnly {
                    FFSection(title: "Strava") {
                        FFGroupedRows {
                            if strava.connected && strava.activitiesAllowed {
                                let measures = FightMeasure.strava(hiddenStatMetrics: strava.hiddenStatMetrics)
                                ForEach(Array(measures.enumerated()), id: \.element.id) { index, item in
                                    if index > 0 { FFDivider() }
                                    measureRow(item)
                                }
                            } else {
                                FFGroupedRow(
                                    title: String(appLocalized: "Connect Strava"),
                                    subtitle: strava.connected
                                        ? String(appLocalized: "FitFight can’t see your activities yet. Connect again to count them.")
                                        : String(appLocalized: "Count rides, runs and more from Strava"),
                                    systemImage: "link",
                                    subtitleTone: .neutral,
                                    trailing: AnyView(FFPill(String(appLocalized: "Connect"), style: .solidMoss)),
                                    action: onConnectStrava
                                )
                            }
                        }
                    }
                }
                if measure.needsSport {
                    sportSection
                } else if choice.aggregation == "fastest" {
                    FFSection(title: String(appLocalized: "Distance")) {
                        FFGroupedRows {
                            ForEach(Array(FightMetricChoice.effortDistances.enumerated()), id: \.element) { index, effort in
                                if index > 0 { FFDivider() }
                                option(
                                    title: FightSport.effortLabel(effort),
                                    subtitle: nil,
                                    selected: choice.effortDistance == effort,
                                    enabled: true
                                ) {
                                    choice = measure.choice(sportGroup: "runs", effortDistance: effort)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private var sportSection: some View {
        let groups = choice.source == "apple_health"
            ? FightMetricChoice.appleHealthGroups
            : FightMetricChoice.stravaGroups + (showsMoreSports || FightMetricChoice.moreStravaGroups.contains(choice.sportGroup ?? "")
                ? FightMetricChoice.moreStravaGroups : [])
        return FFSection(title: String(appLocalized: "Sport")) {
            FFGroupedRows {
                ForEach(Array(groups.enumerated()), id: \.element) { index, group in
                    if index > 0 { FFDivider() }
                    let candidate = FightMetricChoice(source: choice.source, key: choice.key, aggregation: choice.aggregation, sportGroup: group)
                    option(
                        title: FightSport.label(group),
                        subtitle: FightSport.detail(group),
                        selected: choice.sportGroup == group,
                        enabled: candidate.allowed(hiddenStatMetrics: true)
                    ) {
                        choice = candidate
                    }
                }
            }
            if choice.isStrava, !showsMoreSports, !FightMetricChoice.moreStravaGroups.contains(choice.sportGroup ?? "") {
                Button {
                    showsMoreSports = true
                } label: {
                    Text(String(appLocalized: "More sports"))
                        .ffType(.label)
                        .foregroundStyle(theme.mossText)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(FFHapticPlainStyle())
            }
        }
    }

    private func measureRow(_ item: FightMeasure) -> some View {
        option(title: item.title, subtitle: item.subtitle, systemImage: item.systemImage,
               selected: measure == item, enabled: true) {
            guard measure != item else { return }
            choice = item.choice(sportGroup: choice.sportGroup, effortDistance: choice.effortDistance)
        }
    }

    private func option(
        title: String, subtitle: String?, systemImage: String? = nil, selected: Bool, enabled: Bool,
        action: @escaping () -> Void
    ) -> some View {
        FFGroupedRow(
            title: title,
            subtitle: subtitle,
            systemImage: systemImage,
            enabled: enabled,
            subtitleTone: selected ? .moss : .neutral,
            trailing: selected ? AnyView(Image(systemName: "checkmark").foregroundStyle(theme.mossText)) : nil,
            action: enabled ? action : nil
        )
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct FightComposerDurationPage: View {
    @Binding var durationDays: Int
    @Binding var customSchedule: Bool
    @Binding var customStart: Date
    @Binding var customEnd: Date
    @Binding var recurring: Bool
    @Binding var timeZone: TimeZone
    var canEditStart: Bool
    var startsImmediately: Bool
    var constrainEnd: Bool
    var scheduleError: String?
    var metric: FightMetricChoice = .steps

    @Environment(\.ffTheme) private var theme

    private var duration: String {
        FightComposer.durationLabel(days: durationDays, customSchedule: customSchedule)
    }

    private var windowRule: String {
        if metric.isStrava {
            return customSchedule
                ? String(appLocalized: "Choose the exact start and end. Only activities that start inside this window count.")
                : startsImmediately
                    ? String(appLocalized: "It starts immediately. Activities that start after the exact end time do not count.")
                    : String(appLocalized: "Activities that start after the exact end time do not count.")
        }
        if !metric.isSteps {
            // Apple Health distance: whole days (FightComposer.wholeDays).
            return customSchedule
                ? String(appLocalized: "Choose the start and end. Distance counts in whole days, so both move to midnight.")
                : startsImmediately
                    ? String(appLocalized: "Distance counts in whole days: today counts from midnight, and the Fight ends at midnight.")
                    : String(appLocalized: "Distance counts in whole days, so the end moves to midnight.")
        }
        return customSchedule
            ? String(appLocalized: "Choose the exact start and end. Only steps inside this window count.")
            : startsImmediately
                ? String(appLocalized: "It starts immediately. Steps after the exact end time do not count.")
                : String(appLocalized: "Steps after the exact end time do not count.")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text("How long will the fight last?")
                    .ffType(.heading)
                    .foregroundStyle(theme.text)
                Text(windowRule)
                    .ffType(.body)
                    .foregroundStyle(theme.textSecondary)
                    .lineSpacing(2)
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Duration")
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.text)
                FFDurationPicker(
                    options: [
                        String(appLocalized: "3 days"),
                        String(appLocalized: "1 week"),
                        String(appLocalized: "2 weeks"),
                        String(appLocalized: "1 month"),
                    ],
                    selection: Binding(
                        get: { duration },
                        set: { selection in
                            customSchedule = false
                            if selection == String(appLocalized: "3 days") { durationDays = 3 }
                            else if selection == String(appLocalized: "2 weeks") { durationDays = 14 }
                            else if selection == String(appLocalized: "1 month") { durationDays = 30 }
                            else { durationDays = 7 }
                        }
                    )
                )
                FFButton(title: String(appLocalized: "Custom"), kind: customSchedule ? .primary : .secondary, fullWidth: true) {
                    customSchedule = true
                }
            }

            if customSchedule {
                FFCard {
                    VStack(alignment: .leading, spacing: 16) {
                        if canEditStart {
                            DatePicker("Start", selection: $customStart, in: Date()..., displayedComponents: [.date, .hourAndMinute])
                            FFDivider()
                        }
                        if constrainEnd {
                            DatePicker(
                                "End",
                                selection: $customEnd,
                                in: (canEditStart ? customStart : Date())...,
                                displayedComponents: [.date, .hourAndMinute]
                            )
                        } else {
                            DatePicker("End", selection: $customEnd, displayedComponents: [.date, .hourAndMinute])
                        }
                        if canEditStart {
                            FitFightTimeZonePicker(selection: $timeZone)
                        } else {
                            Text(verbatim: timeZone.identifier)
                                .ffType(.caption).foregroundStyle(theme.textSecondary)
                        }
                    }
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.text)
                    .tint(theme.mossText)
                    .environment(\.timeZone, timeZone)
                    .onChange(of: timeZone) { oldZone, newZone in
                        if canEditStart {
                            customStart = FightComposer.moveWallTime(customStart, from: oldZone, to: newZone)
                        }
                        customEnd = FightComposer.moveWallTime(customEnd, from: oldZone, to: newZone)
                    }
                }
                if let scheduleError {
                    FFNotice(text: scheduleError, tone: .ember, systemImage: "calendar")
                }
            }

            // Only Steps repeat. A Strava series would keep a history of everyone's Strava totals, and
            // History counts steps.
            if metric.isSteps {
                FFGroupedRows {
                    FFGroupedRow(
                        title: String(appLocalized: "Repeat when it ends"),
                        subtitle: String(appLocalized: "The next window starts when this one ends"),
                        systemImage: "arrow.clockwise",
                        subtitleTone: recurring ? .moss : .neutral,
                        trailing: AnyView(
                            Toggle("", isOn: $recurring)
                                .labelsHidden()
                                .tint(theme.mossFill)
                        )
                    )
                }
            }
        }
    }
}

struct FightComposerPeoplePage: View {
    @Binding var visibilityJoinable: Bool
    @Binding var username: String
    @Binding var usernameError: String?
    @Binding var people: [FightComposerPerson]
    var usernameFocused: FocusState<Bool>.Binding
    var createMode: Bool
    var onAdd: () -> Void
    /// A Strava Fight: invite by username only, and mark anyone outside the Strava test.
    var strava = false
    /// Lowercased username to whether they can join a Strava Fight, from the username search.
    @Binding var stravaEligibility: [String: Bool]

    @EnvironmentObject private var session: SessionStore
    @Environment(\.ffTheme) private var theme
    @Environment(\.ffStaticRender) private var staticRender
    @State private var results: [SharedProfileIdentity] = []
    /// The username the results belong to, so stale results never show for newer typing.
    @State private var searchedQuery: String?
    @State private var checking = false

    private var query: String { SessionStore.strippedHandle(username) }

    /// Earlier results narrowed to what is typed now, shown at once while the server answers.
    private var shown: [SharedProfileIdentity] {
        guard let searchedQuery, SessionStore.isValidHandle(query), query.hasPrefix(searchedQuery) else { return [] }
        return results.filter { $0.handle.lowercased().hasPrefix(query) }
    }

    /// The server returns at most 8, so fewer than 8 for a shorter prefix already holds every match.
    private var complete: Bool {
        guard let searchedQuery, SessionStore.isValidHandle(query), query.hasPrefix(searchedQuery) else { return false }
        return searchedQuery == query || results.count < 8
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Who can join?")
                    .ffType(.heading)
                    .foregroundStyle(theme.text)
                Text(
                    strava
                        ? String(appLocalized: "Only the people you add by username can join a Strava Fight. It has no code and no link.")
                        : visibilityJoinable
                            ? String(appLocalized: "Listed on Join. Anyone with the code or invite link can join. Usernames are optional.")
                            : String(appLocalized: "New fights start private. People still join with the code or invite link. Usernames are optional.")
                )
                    .ffType(.body)
                    .foregroundStyle(theme.textSecondary)
                    .lineSpacing(2)
            }

            if !strava {
                FFGroupedRows {
                    FFGroupedRow(
                        title: String(appLocalized: "Private"),
                        subtitle: String(appLocalized: "Default · code or invite link"),
                        systemImage: "lock",
                        subtitleTone: visibilityJoinable ? .neutral : .moss,
                        trailing: visibilityJoinable
                            ? nil
                            : AnyView(Image(systemName: "checkmark").foregroundStyle(theme.mossText)),
                        action: { visibilityJoinable = false }
                    )
                    FFDivider()
                    FFGroupedRow(
                        title: String(appLocalized: "Public"),
                        subtitle: String(appLocalized: "Listed on Join"),
                        systemImage: "link",
                        subtitleTone: visibilityJoinable ? .moss : .neutral,
                        trailing: visibilityJoinable
                            ? AnyView(Image(systemName: "checkmark").foregroundStyle(theme.mossText))
                            : nil,
                        action: { visibilityJoinable = true }
                    )
                }
            }

            VStack(alignment: .leading, spacing: 8) {
                Text("Username")
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.text)

                HStack(spacing: 8) {
                    Group {
                        if staticRender {
                            Text(verbatim: username.isEmpty ? String(appLocalized: "@username") : username)
                                .foregroundStyle(username.isEmpty ? theme.textFaint : theme.text)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        } else {
                            TextField("@username", text: $username)
                                .focused(usernameFocused)
                                .foregroundStyle(theme.text)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .submitLabel(.done)
                                .onSubmit {
                                    add()
                                    usernameFocused.wrappedValue = false
                                }
                        }
                    }
                    .font(.ff(15, 700))
                    .padding(.horizontal, 15)
                    .padding(.vertical, 13)
                    .background(theme.card, in: RoundedRectangle(cornerRadius: theme.radius.field, style: .continuous))
                    .ffBorder(usernameError == nil ? theme.line : theme.emberText, radius: theme.radius.field)
                    FFButton(
                        title: String(appLocalized: "Add"),
                        size: .small,
                        enabled: !username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                        busy: checking
                    ) {
                        add()
                    }
                }

                if let usernameError {
                    Text(usernameError)
                        .ffType(.caption)
                        .foregroundStyle(theme.emberText)
                } else if complete && shown.isEmpty && query != session.profile?.handle {
                    Text(noOneMessage)
                        .ffType(.caption)
                        .foregroundStyle(theme.textSecondary)
                }

                let added = Set(people.map { $0.handle.lowercased() })
                let matches = shown.filter { !added.contains($0.handle.lowercased()) }
                if !matches.isEmpty {
                    FFGroupedRows {
                        ForEach(Array(matches.enumerated()), id: \.element.id) { index, person in
                            if index > 0 { FFDivider() }
                            Button {
                                username = person.handle
                                onAdd()
                            } label: {
                                HStack(spacing: 12) {
                                    CompanionAvatar(
                                        personID: person.userId.uuidString, companionID: person.companionId, isYou: false,
                                        monogram: person.initials, photoURL: person.avatarUrl, size: 36
                                    )
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(verbatim: person.displayName)
                                            .ffType(.rowTitle)
                                            .foregroundStyle(theme.text)
                                        if strava && person.stravaCanJoin == false {
                                            Text(notInStravaTest(person.displayName))
                                                .ffType(.caption)
                                                .foregroundStyle(theme.emberText)
                                        } else {
                                            Text(verbatim: "@\(person.handle)")
                                                .ffType(.caption)
                                                .foregroundStyle(theme.textSecondary)
                                        }
                                    }
                                    Spacer(minLength: 8)
                                    Image(systemName: "plus")
                                        .font(.system(size: 13, weight: .bold))
                                        .foregroundStyle(theme.mossText)
                                }
                                .padding(.horizontal, 16)
                                .padding(.vertical, 7)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(FFHapticPlainStyle())
                            .accessibilityLabel(
                                String(
                                    appLocalized: "fight.add-handle",
                                    defaultValue: "Add @\(person.handle)"
                                )
                            )
                        }
                    }
                }
            }
            .task(id: query) {
                // Search as you type, after a short pause so each keystroke doesn't call the server.
                guard !staticRender, SessionStore.isValidHandle(query), !complete else { return }
                try? await Task.sleep(for: .milliseconds(150))
                guard !Task.isCancelled else { return }
                await search(query)
            }

            if !people.isEmpty {
                FFGroupedRows {
                    ForEach(Array(people.enumerated()), id: \.element.id) { index, person in
                        if index > 0 { FFDivider() }
                        HStack(spacing: 12) {
                            ProfileIdentityLink(userID: UUID(uuidString: person.id), source: "participants") {
                                HStack(spacing: 12) {
                                    FFAvatar(monogram: String(person.handle.prefix(2)).uppercased(), size: 36)
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(verbatim: person.name)
                                            .ffType(.rowTitle)
                                            .foregroundStyle(theme.text)
                                        if strava && person.pendingAdd && stravaEligibility[person.handle.lowercased()] == false {
                                            Text(notInStravaTest(person.name))
                                                .ffType(.caption)
                                                .foregroundStyle(theme.emberText)
                                        } else {
                                            Text(person.subtitle(createMode: createMode))
                                                .ffType(.caption)
                                                .foregroundStyle(person.isOwner ? theme.mossText : (createMode || person.pendingAdd ? theme.mossText : theme.textSecondary))
                                        }
                                    }
                                }
                            }
                            Spacer(minLength: 8)
                            if person.isOwner {
                                FFPill(String(appLocalized: "Owner"), style: .softMoss)
                            } else {
                                Button {
                                    people.removeAll { $0.id == person.id }
                                } label: {
                                    Image(systemName: "xmark")
                                        .font(.system(size: 12, weight: .bold))
                                        .foregroundStyle(theme.textSecondary)
                                        .frame(width: 44, height: 44)
                                        .background(theme.control, in: Circle())
                                }
                                .buttonStyle(FFHapticPlainStyle())
                                .accessibilityLabel(
                                    String(
                                        appLocalized: "fight.remove-handle",
                                        defaultValue: "Remove @\(person.handle)"
                                    )
                                )
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 7)
                    }
                }
            }
        }
    }

    private var noOneMessage: String {
        String(appLocalized: "fight.no-such-handle", defaultValue: "No one has the username @\(query).")
    }

    private func notInStravaTest(_ name: String) -> String {
        String(appLocalized: "strava.not-in-test", defaultValue: "\(name) isn’t in the Strava test yet")
    }

    private func search(_ handle: String) async {
        guard let token = try? await session.freshAccessToken(),
              let found = try? await FitFightAPI().searchProfiles(query: handle, accessToken: token),
              handle == query else { return }
        results = found.people
        searchedQuery = handle
        for person in found.people {
            if let canJoin = person.stravaCanJoin { stravaEligibility[person.handle.lowercased()] = canJoin }
        }
    }

    /// A username the search didn't find is refused. Tapping Add before it answers waits for it.
    private func add() {
        let handle = query
        // The search never returns you, so your own username gets the usual message from `onAdd`.
        guard SessionStore.isValidHandle(handle), handle != session.profile?.handle else { return onAdd() }
        Task {
            if !complete {
                checking = true
                await search(handle)
                checking = false
            }
            guard handle == query else { return }
            // No answer (older backend, offline): add as before. Saving the fight still rejects unknown usernames.
            if !complete || shown.contains(where: { $0.handle.lowercased() == handle }) {
                onAdd()
            } else {
                usernameError = noOneMessage
            }
        }
    }
}

struct FightComposerDetailsPage: View {
    @Binding var fightTitle: String
    @Binding var actionText: String
    var titleFocused: FocusState<Bool>.Binding
    var actionFocused: FocusState<Bool>.Binding
    var titlePlaceholder = String(appLocalized: "Weekend walk-off")

    @Environment(\.ffTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text("Title and action")
                    .ffType(.heading)
                    .foregroundStyle(theme.text)
                Text("Give the fight a title. The loser action is optional.")
                    .ffType(.body)
                    .foregroundStyle(theme.textSecondary)
                    .lineSpacing(2)
            }

            FightComposerLimitedField(
                label: String(appLocalized: "Title"),
                placeholder: titlePlaceholder,
                text: $fightTitle,
                focus: titleFocused,
                submitLabel: .next,
                onSubmit: { actionFocused.wrappedValue = true }
            )
            FightComposerLimitedField(
                label: String(appLocalized: "Loser action"),
                placeholder: String(appLocalized: "Cook dinner"),
                text: $actionText,
                focus: actionFocused,
                submitLabel: .done,
                onSubmit: { actionFocused.wrappedValue = false },
                limit: 240
            )
        }
    }
}

struct FightComposerLimitedField: View {
    let label: String
    let placeholder: String
    @Binding var text: String
    var focus: FocusState<Bool>.Binding
    var submitLabel: SubmitLabel
    var onSubmit: () -> Void
    var limit = 120

    @Environment(\.ffTheme) private var theme
    @Environment(\.ffStaticRender) private var staticRender

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label)
                .ffType(.rowTitle)
                .foregroundStyle(theme.text)
            Group {
                if staticRender {
                    Text(verbatim: text.isEmpty ? placeholder : text)
                        .foregroundStyle(text.isEmpty ? theme.textFaint : theme.text)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    // Starts as one line and grows as the text wraps.
                    TextField(placeholder, text: $text, axis: .vertical)
                        .lineLimit(1...6)
                        .focused(focus)
                        .foregroundStyle(theme.text)
                        .submitLabel(submitLabel)
                        .onChange(of: text) { _, value in
                            // NOTE: a vertical field types Return as a newline instead of submitting.
                            if value.contains("\n") {
                                text = value.replacingOccurrences(of: "\n", with: "")
                                onSubmit()
                            } else if value.count > limit {
                                text = String(value.prefix(limit))
                            }
                        }
                }
            }
            .font(.ff(15, 700))
            .padding(.horizontal, 15)
            .padding(.vertical, 13)
            .background(theme.card, in: RoundedRectangle(cornerRadius: theme.radius.field, style: .continuous))
            .ffBorder(theme.line, radius: theme.radius.field)

            Text(verbatim: "\(text.count)/\(limit)")
                .ffType(.caption)
                .foregroundStyle(theme.textFaint)
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }
}

struct FightComposerReviewPage: View {
    var isEditing: Bool
    var fightTitle: String
    var actionText: String
    var duration: String
    var customSchedule: Bool
    var customStart: Date
    var customEnd: Date
    var durationStart: Date
    var durationDays: Int
    var timeZone: TimeZone
    var visibilityJoinable: Bool
    var opponentHandles: [String]
    var recurring: Bool
    var healthConnected: Bool
    var healthBusy: Bool
    var onChange: (FightComposerStep) -> Void
    var onConnectHealth: () -> Void
    var metric: FightMetricChoice = .steps
    /// Edit: what counts can't change.
    var metricLocked = false
    var strava: FitFightStravaConnection? = nil
    /// Usernames outside the Strava test, which the server refuses for a Strava Fight.
    var ineligibleHandles: [String] = []
    var onConnectStrava: () -> Void = {}

    @Environment(\.ffTheme) private var theme

    var body: some View {
        let title = fightTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        let action = actionText.trimmingCharacters(in: .whitespacesAndNewlines)
        let listing = metric.isStrava
            ? String(appLocalized: "Only people you invite by username")
            : visibilityJoinable
                ? String(appLocalized: "Listed on Join")
                : String(appLocalized: "Join with code or invite link")
        let opponents = opponentHandles.map { "@\($0)" }.formatted(.list(type: .and).locale(AppLocalization.locale))
        let matchup = opponents.isEmpty ? String(appLocalized: "people who join") : opponents
        let privacy = opponents.isEmpty
            ? listing
            : "\(listing) · \(opponents)"
        let stravaReady = strava?.connected == true && strava?.activitiesAllowed == true
        var windowStart = customStart
        var windowEnd = customSchedule
            ? customEnd
            : FightComposer.endDate(from: durationStart, days: durationDays, timeZone: timeZone)
        if !metric.isSteps && !metric.isStrava {
            (windowStart, windowEnd) = FightComposer.wholeDays(
                customSchedule ? customStart : durationStart, windowEnd, timeZone: timeZone
            )
        }
        let dateFormat = Date.FormatStyle(date: .abbreviated, time: .shortened, timeZone: timeZone)
            .locale(AppLocalization.locale)

        return VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text(isEditing ? String(appLocalized: "This fight") : String(appLocalized: "Ready to fight?"))
                    .ffType(.heading)
                    .foregroundStyle(theme.text)
                Text(isEditing
                     ? String(appLocalized: "Change a row, then save.")
                     : String(appLocalized: "Check the agreement before you start."))
                    .ffType(.body)
                    .foregroundStyle(theme.textSecondary)
            }

            FFGroupedRows {
                FFGroupedRow(
                    title: metric.isSteps ? String(appLocalized: "Metric") : String(appLocalized: "What counts"),
                    subtitle: metric.isSteps ? String(appLocalized: "Steps · highest total wins") : metric.summary,
                    systemImage: FightMeasure(metric).systemImage,
                    subtitleTone: .neutral,
                    trailing: metricLocked ? nil : AnyView(Text("Change").ffType(.caption).foregroundStyle(theme.mossText)),
                    action: metricLocked ? nil : { onChange(.metric) }
                )
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "Duration"),
                    subtitle: (customSchedule ? String(
                        appLocalized: "fight.custom-window",
                        defaultValue: "\(windowStart.formatted(dateFormat)) → \(windowEnd.formatted(dateFormat))"
                    ) : String(
                        appLocalized: "fight.duration-end",
                        defaultValue: "\(duration) · ends \(windowEnd.formatted(dateFormat))"
                    )) + " · \(timeZone.identifier)",
                    systemImage: "calendar",
                    subtitleTone: .neutral,
                    trailing: AnyView(Text("Change").ffType(.caption).foregroundStyle(theme.mossText)),
                    action: { onChange(.duration) }
                )
                FFDivider()
                FFGroupedRow(
                    title: metric.isStrava ? String(appLocalized: "Invite only")
                        : visibilityJoinable ? String(appLocalized: "Public") : String(appLocalized: "Private"),
                    subtitle: privacy,
                    systemImage: visibilityJoinable && !metric.isStrava ? "link" : "lock",
                    subtitleTone: .neutral,
                    trailing: AnyView(Text("Change").ffType(.caption).foregroundStyle(theme.mossText)),
                    action: { onChange(.people) }
                )
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "Title"),
                    subtitle: title.isEmpty ? String(appLocalized: "Add a title.") : title,
                    systemImage: "textformat",
                    subtitleTone: title.isEmpty ? .ember : .neutral,
                    trailing: AnyView(Text("Change").ffType(.caption).foregroundStyle(theme.mossText)),
                    action: { onChange(.details) }
                )
                FFDivider()
                FFGroupedRow(
                    title: String(appLocalized: "Loser action"),
                    subtitle: action.isEmpty ? String(appLocalized: "None") : action,
                    systemImage: "flag",
                    subtitleTone: .neutral,
                    trailing: AnyView(Text("Change").ffType(.caption).foregroundStyle(theme.mossText)),
                    action: { onChange(.details) }
                )
                FFDivider()
                if metric.isStrava {
                    FFGroupedRow(
                        title: "Strava",
                        subtitle: stravaReady
                            ? String(appLocalized: "strava.connected-as", defaultValue: "Connected as \(strava?.athlete?.name ?? "Strava")")
                            : String(appLocalized: "Connect Strava to start this Fight"),
                        systemImage: "figure.outdoor.cycle",
                        subtitleTone: stravaReady ? .moss : .ember,
                        trailing: AnyView(
                            FFPill(
                                stravaReady ? String(appLocalized: "Connected") : String(appLocalized: "Connect"),
                                style: stravaReady ? .softMoss : .solidMoss
                            )
                        ),
                        action: stravaReady ? nil : onConnectStrava
                    )
                } else {
                    FFGroupedRow(
                        title: metric.isSteps ? String(appLocalized: "Apple Health Steps") : String(appLocalized: "Apple Health distance"),
                        subtitle: CompanionPreview.isEnabled ? String(appLocalized: "Sample steps · preview") : healthConnected
                            ? String(appLocalized: "Ready to score this fight")
                            : String(appLocalized: "Connect to score this fight"),
                        systemImage: "heart",
                        enabled: !healthBusy,
                        subtitleTone: healthConnected ? .moss : .ember,
                        trailing: AnyView(
                            FFPill(
                                healthConnected ? String(appLocalized: "Connected") : String(appLocalized: "Connect"),
                                style: healthConnected ? .softMoss : .solidMoss
                            )
                        ),
                        action: healthConnected ? nil : onConnectHealth
                    )
                    .disabled(healthBusy)
                }
            }

            if !ineligibleHandles.isEmpty {
                let names = ineligibleHandles.map { "@\($0)" }.formatted(.list(type: .and).locale(AppLocalization.locale))
                FFNotice(
                    text: String(appLocalized: "strava.invitees-not-eligible", defaultValue: "Not in the Strava test yet: \(names). Remove them to start."),
                    tone: .ember,
                    systemImage: "person.crop.circle.badge.xmark",
                    actionTitle: String(appLocalized: "Change"),
                    action: { onChange(.people) }
                )
            }

            FFCard(fill: theme.mossWash, stroke: theme.mossText.opacity(0.18)) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(
                        String(
                            appLocalized: "fight.you-versus",
                            defaultValue: "You vs \(matchup)"
                        )
                    )
                        .ffType(.rowTitle)
                        .foregroundStyle(theme.text)
                    Text(
                        !metric.isSteps
                            ? customSchedule
                                ? String(appLocalized: "fight.rule-in-window", defaultValue: "\(metric.winRule) inside the selected window.")
                                : String(appLocalized: "fight.rule-after-duration", defaultValue: "\(metric.winRule) after \(duration.lowercased()).")
                            : customSchedule ? String(appLocalized: "Most Steps inside the selected window wins.") : String(
                                appLocalized: "fight.winner-after-duration",
                                defaultValue: "Most Steps wins after \(duration.lowercased())."
                            )
                    )
                        .ffType(.body)
                        .foregroundStyle(theme.textSecondary)
                    ForEach(metric.countingRules, id: \.self) { rule in
                        Text(rule)
                            .ffType(.body)
                            .foregroundStyle(theme.textSecondary)
                    }
                    if recurring && metric.isSteps {
                        Text("When it ends, the next window starts automatically.")
                            .ffType(.body)
                            .foregroundStyle(theme.textSecondary)
                    }
                    if !action.isEmpty {
                        Text(
                            String(
                                appLocalized: "fight.loser-will",
                                defaultValue: "The loser will \(action)."
                            )
                        )
                            .ffType(.body)
                            .foregroundStyle(theme.text)
                    }
                }
            }
        }
    }
}

struct FitFightTimeZonePicker: View {
    @Binding var selection: TimeZone
    @Environment(\.ffTheme) private var theme
    @State private var showingPicker = false
    @State private var search = ""

    var body: some View {
        Button {
            search = ""
            showingPicker = true
        } label: {
            HStack {
                Text(String(appLocalized: "Time zone"))
                Spacer(minLength: 8)
                Text(verbatim: selection.identifier.replacingOccurrences(of: "_", with: " "))
                    .foregroundStyle(theme.textSecondary).multilineTextAlignment(.trailing)
                Image(systemName: "chevron.right").foregroundStyle(theme.textFaint)
            }.ffType(.body).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(FFHapticPlainStyle())
        .sheet(isPresented: $showingPicker) {
            NavigationStack {
                List {
                    ForEach(Array(Set(TimeZone.knownTimeZoneIdentifiers + ["UTC", selection.identifier])).sorted().filter {
                        search.isEmpty || $0.replacingOccurrences(of: "_", with: " ").localizedCaseInsensitiveContains(search)
                    }, id: \.self) { identifier in
                        if let zone = TimeZone(identifier: identifier) {
                            Button {
                                selection = zone
                                showingPicker = false
                            } label: {
                                HStack {
                                    Text(verbatim: identifier.replacingOccurrences(of: "_", with: " "))
                                    Spacer()
                                    if zone == selection { Image(systemName: "checkmark").foregroundStyle(theme.mossText) }
                                }.ffType(.body).frame(minHeight: 44).foregroundStyle(theme.text)
                            }.listRowBackground(theme.card)
                        }
                    }
                }
                .scrollContentBackground(.hidden)
                .background(theme.bg)
                .searchable(text: $search, prompt: String(appLocalized: "Search time zones"))
                .navigationTitle(String(appLocalized: "Time zone"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(String(appLocalized: "Done")) { showingPicker = false }
                    }
                }
            }.tint(theme.mossText).fitFightTheme(theme).presentationBackground(theme.bg)
        }
    }
}
