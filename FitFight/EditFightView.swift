import SwiftUI

struct EditFightView: View {
    private let fight: Fight
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var steps: HealthKitStepsStore
    @Environment(\.ffTheme) private var theme
    @Environment(\.ffStaticRender) private var staticRender
    @Environment(\.dismiss) private var dismiss

    @State private var step = FightComposerStep.review
    @State private var fightTitle: String
    @State private var actionText: String
    @State private var visibilityJoinable: Bool
    @State private var recurring: Bool
    @State private var durationDays: Int
    @State private var customSchedule: Bool
    @State private var customStart: Date
    @State private var customEnd: Date
    @State private var timeZone: TimeZone
    @State private var joinCode: String
    @State private var people: [FightComposerPerson]
    @State private var closesAfterGrace: Bool
    /// A friend round's length: "month" or "week".
    @State private var friendRoundLength: String
    @State private var username = ""
    @State private var usernameError: String?
    @State private var stravaEligibility: [String: Bool] = [:]
    @State private var confirmDelete = false
    @FocusState private var usernameFocused: Bool
    @FocusState private var titleFocused: Bool
    @FocusState private var actionFocused: Bool

    init(fight: Fight) {
        self.fight = fight
        _timeZone = State(initialValue: fight.timeZone.flatMap(TimeZone.init(identifier:)) ?? .current)
        let stored = fight.name.trimmingCharacters(in: .whitespacesAndNewlines)
        _fightTitle = State(initialValue: stored == "Steps Fight" || stored == "Défi de pas" ? "" : stored)
        _actionText = State(initialValue: fight.actionText)
        _joinCode = State(initialValue: fight.joinCode ?? "")
        _closesAfterGrace = State(initialValue: fight.graceEndsAt != nil)
        _friendRoundLength = State(initialValue: fight.friendRoundLength ?? "month")
        _visibilityJoinable = State(initialValue: fight.visibility == "joinable")
        _recurring = State(initialValue: fight.recurring)
        let days = max(1, Int((fight.windowEnd.timeIntervalSince(fight.windowStart) / 86_400).rounded()))
        let preset = [3, 7, 14, 30].contains(days)
        _durationDays = State(initialValue: preset ? days : 7)
        _customSchedule = State(initialValue: !preset)
        _customStart = State(initialValue: fight.windowStart)
        _customEnd = State(initialValue: fight.windowEnd)
        let ownerID = fight.inviter?.id
        _people = State(initialValue: fight.standings.map { row in
            FightComposerPerson(
                id: row.person.id,
                handle: SessionStore.strippedHandle(row.person.handle),
                name: row.person.name,
                isOwner: row.person.id == ownerID || (row.person.isYou && fight.inviter?.isYou == true),
                invited: row.invited,
                deferred: row.deferred,
                pendingAdd: false
            )
        })
    }

    private var duration: String {
        FightComposer.durationLabel(days: durationDays, customSchedule: customSchedule)
    }

    private var canEditStart: Bool { fight.isUpcoming }

    private var durationStart: Date {
        canEditStart && customSchedule ? customStart : fight.windowStart
    }

    private var scheduleError: String? {
        let startsAt = durationStart
        let endsAt = customSchedule ? customEnd : FightComposer.endDate(from: startsAt, days: durationDays, timeZone: timeZone)
        if canEditStart, customSchedule, customStart <= Date() {
            return String(appLocalized: "Choose a start time in the future.")
        }
        if endsAt <= startsAt { return String(appLocalized: "The end must be after the start.") }
        if endsAt <= Date() { return String(appLocalized: "The end must be in the future.") }
        return nil
    }

    private var canSave: Bool {
        // A friend round keeps its name, so only other fights need a title.
        (fight.friends == true || !fightTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            && fightTitle.trimmingCharacters(in: .whitespacesAndNewlines).count <= 120
            && actionText.trimmingCharacters(in: .whitespacesAndNewlines).count <= 240
            && scheduleError == nil
            && (fight.joinCode == nil || AppModel.joinCodeLength.contains(joinCode.count))
            && !model.isUpdatingFight
            && !model.isDeletingFight
    }

    private var isOwner: Bool { fight.inviter?.isYou == true }

    var body: some View {
        FFScreen(top: AnyView(header), clearance: false) {
            currentStep
            Spacer(minLength: theme.space.lg)
            flowAction
        }
        .confirmationDialog(
            String(appLocalized: "Delete fight?"),
            isPresented: $confirmDelete,
            titleVisibility: .visible
        ) {
            Button(String(appLocalized: "Delete"), role: .destructive) {
                Task { await deleteFight() }
            }
            Button(String(appLocalized: "Cancel"), role: .cancel) {}
        } message: {
            Text(String(appLocalized: "This ends the fight for everyone in it. If it repeats, the next windows stop too. This can’t be undone."))
        }
    }

    private var header: some View {
        VStack(spacing: 0) {
            ZStack {
                Text(String(appLocalized: "Edit fight"))
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.text)
                HStack {
                    FFNavGlyph(systemName: "xmark") { dismiss() }
                    Spacer()
                    if step != .review {
                        Button(String(appLocalized: "Done")) { returnToSummary() }
                            .ffType(.label)
                            .foregroundStyle(theme.mossText)
                            .buttonStyle(FFHapticPlainStyle())
                    }
                }
            }
            .padding(.horizontal, theme.space.screenPadding)
            .padding(.top, theme.space.base)
        }
        .background(theme.bg)
    }

    @ViewBuilder
    private var currentStep: some View {
        // A friend round keeps its pair and start: only its loser action and length can change.
        if fight.friends == true {
            FightComposerLimitedField(
                label: String(appLocalized: "Loser action"),
                placeholder: String(appLocalized: "Cook dinner"),
                text: $actionText,
                focus: $actionFocused,
                submitLabel: .done,
                onSubmit: { actionFocused = false },
                limit: 240
            )
            friendLengthRow
            deadlineRow
        } else {
            composerStep
        }
    }

    @ViewBuilder
    private var composerStep: some View {
        switch step {
        case .metric:
            FightComposerMetricPage(choice: .constant(fight.metric.choice), locked: true)
        case .duration:
            FightComposerDurationPage(
                durationDays: $durationDays,
                customSchedule: $customSchedule,
                customStart: $customStart,
                customEnd: $customEnd,
                recurring: $recurring,
                timeZone: $timeZone,
                canEditStart: canEditStart,
                startsImmediately: false,
                constrainEnd: true,
                scheduleError: scheduleError,
                metric: fight.metric.choice
            )
        case .people:
            FightComposerPeoplePage(
                visibilityJoinable: $visibilityJoinable,
                username: $username,
                usernameError: $usernameError,
                people: $people,
                usernameFocused: $usernameFocused,
                createMode: false,
                onAdd: addUsername,
                strava: fight.metric.isStrava,
                stravaEligibility: $stravaEligibility
            )
        case .details:
            FightComposerDetailsPage(
                fightTitle: $fightTitle,
                actionText: $actionText,
                titleFocused: $titleFocused,
                actionFocused: $actionFocused
            )
        case .review:
            FightComposerReviewPage(
                isEditing: true,
                fightTitle: fightTitle,
                actionText: actionText,
                duration: duration,
                customSchedule: customSchedule,
                customStart: customStart,
                customEnd: customEnd,
                durationStart: durationStart,
                durationDays: durationDays,
                timeZone: timeZone,
                visibilityJoinable: visibilityJoinable,
                opponentHandles: people.filter { !$0.isOwner }.map { $0.handle },
                recurring: recurring,
                healthConnected: steps.hasAsked,
                healthBusy: model.isRefreshingFights,
                onChange: { step = $0 },
                onConnectHealth: connectAppleHealth,
                metric: fight.metric.choice,
                metricLocked: true,
                strava: StravaConnectionStore.shared.connection(for: session),
                ineligibleHandles: fight.metric.isStrava
                    ? people.filter { $0.pendingAdd && stravaEligibility[$0.handle.lowercased()] == false }.map(\.handle)
                    : []
            )
            if fight.joinCode != nil {
                codeField
            }
            // Strava Fights always close 24 hours after the end: uploads can arrive late.
            if !fight.metric.isStrava {
                deadlineRow
            }
        }
    }

    /// Switching moves this round's end, like the server: weekly to the next 7-day mark from its
    /// start but never later, monthly to the end of this month.
    private var friendLengthRow: some View {
        let weekly = friendRoundLength == "week"
        var note = weekly
            ? String(appLocalized: "Each round lasts 7 days.")
            : String(appLocalized: "Each round runs to the end of the month.")
        if friendRoundLength != (fight.friendRoundLength ?? "month") {
            let now = Date()
            let week: TimeInterval = 7 * 86_400
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = timeZone
            let end = weekly
                ? min(fight.windowStart.addingTimeInterval(((now.timeIntervalSince(fight.windowStart) / week).rounded(.down) + 1) * week), fight.windowEnd)
                : calendar.dateInterval(of: .month, for: now)?.end ?? fight.windowEnd
            let day = end.formatted(.dateTime.day().month(.wide).locale(AppLocalization.locale))
            note += " " + String(appLocalized: "friends.length-ends", defaultValue: "This round will end on \(day).")
        }
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(String(appLocalized: "Length"))
                    .ffType(.rowTitle)
                    .foregroundStyle(theme.text)
                Spacer(minLength: 8)
                FFSegmented(items: ["month", "week"], selection: $friendRoundLength) { item in
                    item == "week" ? String(appLocalized: "1 week") : String(appLocalized: "1 month")
                }
            }
            Text(note)
                .ffType(.caption)
                .foregroundStyle(theme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var deadlineRow: some View {
        FFGroupedRows {
            FFGroupedRow(
                title: String(appLocalized: "Results 24 hours after the end"),
                subtitle: closesAfterGrace
                    ? String(appLocalized: "Anyone who hasn’t synced by then keeps the steps they last synced.")
                    : String(appLocalized: "Off: results wait until everyone has synced, however long that takes."),
                systemImage: "clock",
                subtitleTone: closesAfterGrace ? .moss : .neutral,
                trailing: AnyView(
                    Toggle(String(appLocalized: "Results 24 hours after the end"), isOn: $closesAfterGrace)
                        .labelsHidden()
                        .tint(theme.mossFill)
                )
            )
        }
    }

    private var codeField: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(String(appLocalized: "Fight code"))
                .ffType(.rowTitle)
                .foregroundStyle(theme.text)
            Group {
                if staticRender {
                    Text(verbatim: joinCode)
                        .foregroundStyle(theme.text)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    TextField("K7M2", text: $joinCode)
                        .foregroundStyle(theme.text)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .onChange(of: joinCode) { _, value in
                            joinCode = AppModel.typedJoinCode(value)
                        }
                }
            }
            .font(.ff(15, 700))
            .padding(.horizontal, 15)
            .padding(.vertical, 13)
            .background(theme.card, in: RoundedRectangle(cornerRadius: theme.radius.field, style: .continuous))
            .ffBorder(theme.line, radius: theme.radius.field)
            Text(String(appLocalized: "4 to 12 letters or numbers, not used by another fight. The old code and link stop working."))
                .ffType(.caption)
                .foregroundStyle(theme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var flowAction: some View {
        if step == .review {
            FFButton(
                title: model.isUpdatingFight ? String(appLocalized: "Saving…") : String(appLocalized: "Save changes"),
                size: .large,
                enabled: canSave,
                busy: model.isUpdatingFight,
                fullWidth: true
            ) {
                save()
            }

            if isOwner, fight.friends != true {
                FFButton(
                    title: model.isDeletingFight ? String(appLocalized: "Deleting…") : String(appLocalized: "Delete"),
                    kind: .ember,
                    size: .large,
                    enabled: !model.isUpdatingFight && !model.isDeletingFight,
                    busy: model.isDeletingFight,
                    fullWidth: true
                ) {
                    confirmDelete = true
                }
                .padding(.top, theme.space.sm)
            }

            if let error = model.createError, !error.isEmpty {
                FFNotice(text: error, tone: .ember, systemImage: "exclamationmark.triangle")
            }
            if let scheduleError {
                FFNotice(text: scheduleError, tone: .ember, systemImage: "calendar")
            }
        } else {
            FFButton(title: String(appLocalized: "Done"), size: .large, enabled: step != .duration || scheduleError == nil, fullWidth: true) {
                returnToSummary()
            }
        }
    }

    private func returnToSummary() {
        if step == .people, !username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            addUsername()
            if usernameError != nil { return }
        }
        step = .review
    }

    private func addUsername() {
        let handle = SessionStore.strippedHandle(username)
        usernameError = nil
        guard SessionStore.isValidHandle(handle) else {
            usernameError = String(appLocalized: "Use 2-30 letters, numbers, or underscores.")
            return
        }
        if handle == session.profile?.handle {
            usernameError = String(appLocalized: "Add someone else’s username.")
            return
        }
        guard !people.contains(where: { $0.handle == handle }) else {
            usernameError = String(
                appLocalized: "fight.handle-already-added",
                defaultValue: "@\(handle) is already in this fight."
            )
            return
        }
        people.append(
            FightComposerPerson(
                id: "handle:\(handle)",
                handle: handle,
                name: "@\(handle)",
                isOwner: false,
                invited: true,
                deferred: false,
                pendingAdd: true
            )
        )
        username = ""
    }

    private func connectAppleHealth() {
        Task {
            await model.refreshFights(session: session, steps: steps, trigger: .manual, requestAccess: true)
        }
    }

    private func save() {
        guard canSave else { return }
        let startsAt = durationStart
        let endsAt = customSchedule ? customEnd : FightComposer.endDate(from: startsAt, days: durationDays, timeZone: timeZone)
        let originalIDs = Set(fight.standings.map { $0.person.id })
        let remainingIDs = Set(people.filter { !$0.pendingAdd }.map { $0.id })
        let removeUserIds = originalIDs.subtracting(remainingIDs).filter { id in
            people.first(where: { $0.id == id })?.isOwner != true
                && fight.standings.first(where: { $0.person.id == id })?.person.isYou != true
        }
        let inviteHandles = people.filter { $0.pendingAdd }.map { $0.handle }
        Task {
            let saved = await model.updateFight(
                id: fight.id,
                name: fightTitle,
                actionText: actionText,
                visibility: visibilityJoinable ? "joinable" : "invite_only",
                recurring: recurring,
                startsAt: canEditStart ? startsAt : nil,
                endsAt: endsAt,
                timeZone: canEditStart && timeZone.identifier != fight.timeZone ? timeZone.identifier : nil,
                joinCode: fight.joinCode != nil && joinCode != fight.joinCode ? joinCode : nil,
                inviteHandles: inviteHandles,
                removeUserIds: Array(removeUserIds),
                closesAfterGrace: closesAfterGrace != (fight.graceEndsAt != nil) ? closesAfterGrace : nil,
                friendRoundLength: friendRoundLength != (fight.friendRoundLength ?? "month") ? friendRoundLength : nil
            )
            if saved {
                dismiss()
            }
        }
    }

    private func deleteFight() async {
        let deleted = await model.deleteFight(id: fight.id)
        if deleted {
            dismiss()
        }
    }
}
