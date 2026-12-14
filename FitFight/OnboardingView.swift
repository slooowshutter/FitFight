import SwiftUI

/// The signed-in part of the selected Full of life flow. Only page changes replace the screen.
struct OnboardingView: View {
    var isReplay = false
    var onFinished: (() -> Void)? = nil
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var companions: CompanionStore
    @EnvironmentObject private var characters: CustomCharacterPurchases
    @EnvironmentObject private var model: AppModel
    @Environment(\.ffTheme) private var theme
    @State private var progress = FirstFightOnboarding()
    @State private var ownerID: UUID?
    @State private var handle = ""
    @State private var selected: StockCompanion = .goat
    @State private var busy = false
    @State private var error: String?
    @State private var backwards = false
    @State private var creatingCharacter = false
    /// A free character is being drawn; the chosen stock animal stays until it is ready.
    @State private var characterStarted = false
    @FocusState private var usernameFocused: Bool
    private let animals: [StockCompanion] = [.goat, .fox, .otter, .bear, .rabbit, .sloth, .badger, .raccoon, .redPanda, .boar, .dog, .turtle]

    /// The replay shows only Health, Fight offers and reminders.
    private var previous: FirstFightOnboarding.Page? {
        guard isReplay else { return progress.page.previous }
        switch progress.page {
        case .health: return nil
        case .founderFight: return .healthResult
        default: return progress.page.previous
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            OnboardingHeader(step: progress.page.step, onBack: previous.map { page in
                { go(page, backwards: true) }
            }, busy: busy)
            Group {
                switch progress.page {
                case .username: username
                case .companion: companion
                case .health, .healthResult:
                    HealthOnboardingView(
                        showingResult: progress.page == .healthResult,
                        animal: selected, referralPending: characters.referralPending, busy: $busy,
                        onResult: { go(.healthResult) },
                        // Progress saved by an older build already has its companion.
                        onFinished: { go(isReplay || companions.hasChosen ? .founderFight : .companion) }
                    )
                case .founderFight: founderFight
                case .firstFight:
                    SuggestedFightsOnboardingView(
                        onFinished: { go(.reminders) },
                        onJoined: { id, name in
                            progress.joinedFightID = id
                            progress.joinedFightName = name
                            go(.reminders)
                        },
                        joinedFightID: progress.joinedFightID,
                        joinedFightName: progress.joinedFightName,
                        busy: $busy
                    )
                case .reminders:
                    NotificationOnboardingView(animal: selected, busy: $busy) {
                        if let page = progress.pageAfterReminders { go(page) } else { finish() }
                    }
                case .celebration: celebration
                }
            }
            .id(progress.page)
            .environment(\.onboardingDirection, backwards ? -1 : 1)
        }
        .background(theme.bg.ignoresSafeArea())
        .onAppear {
            ownerID = session.profile?.userId
            progress = isReplay ? FirstFightOnboarding(page: .health) : session.firstFightOnboarding ?? FirstFightOnboarding()
            handle = session.needsOnboarding ? "" : session.profile?.handle ?? ""
            selected = companions.hasChosen ? companions.selection : .goat
        }
    }

    private var username: some View {
        OnboardingPage {
            OnboardingHeading(title: String(appLocalized: "onboarding.username.title", defaultValue: "What should your\nopponents call you?"))
            OnboardingSpeech(animal: selected, text: String(appLocalized: "A name for the leaderboard."))
            FFField(label: String(appLocalized: "Your username"), state: error == nil ? .normal : .error, help: error) {
                TextField("your_name", text: $handle)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textContentType(.username)
                    .submitLabel(.continue)
                    .focused($usernameFocused)
                    .onSubmit { if SessionStore.isValidHandle(handle) && !busy { Task { await saveUsername() } } }
            }
            .modifier(OnboardingEntrance(order: 2))
            Text(String(appLocalized: "2 to 30 characters. Letters, numbers and underscores."))
                .ffType(.caption).foregroundStyle(theme.textSecondary)
        } actions: {
            FFScreenCTA(title: String(appLocalized: "That's me"), enabled: SessionStore.isValidHandle(handle) && !busy, busy: busy) {
                Task { await saveUsername() }
            }
        }
    }

    private var companion: some View {
        OnboardingPage {
            OnboardingHeading(title: String(appLocalized: "onboarding.companion.title", defaultValue: "Find your kind\nof competitive."))
            CompanionStage(
                animals: animals,
                selection: Binding(get: { selected }, set: { if let animal = $0 { selected = animal } }),
                disabled: busy
            )
            .modifier(OnboardingEntrance(order: 2))
            if characterStarted {
                FFNotice(text: String(appLocalized: "We are drawing your character. Keep going, we will tell you when it is ready."),
                         tone: .moss, systemImage: "sparkles")
            } else if characters.freeCharacters > 0 {
                Button { creatingCharacter = true } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "wand.and.stars")
                            .font(.system(size: 17, weight: .semibold))
                            .foregroundStyle(theme.mossText)
                            .frame(width: 40, height: 40)
                            .background(theme.mossWash, in: Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text(String(appLocalized: "Or create your own")).ffType(.heading).foregroundStyle(theme.text)
                            Text(String(appLocalized: "Describe any animal and we draw it for you."))
                                .ffType(.caption).foregroundStyle(theme.textSecondary)
                        }
                        Spacer(minLength: 0)
                        FreeCharacterBadge(count: characters.freeCharacters)
                    }
                    .padding(14)
                    .background(theme.card, in: RoundedRectangle(cornerRadius: theme.radius.card, style: .continuous))
                    .ffBorder(theme.hairline, radius: theme.radius.card)
                }
                .buttonStyle(FFHapticPlainStyle())
                .disabled(busy)
                .modifier(OnboardingEntrance(order: 3))
            }
            if let error { FFNotice(text: error, tone: .ember, systemImage: "exclamationmark.triangle") }
        } actions: {
            FFScreenCTA(title: String(appLocalized: "onboarding.go-with", defaultValue: "Go with \(selected.name)"), enabled: !busy, busy: busy) {
                Task { await saveCompanion() }
            }
        }
        .task {
            // A referred friend's free character arrives just after the first Apple Health upload.
            for attempt in 0..<4 {
                if attempt > 0 { try? await Task.sleep(for: .seconds(3)) }
                try? await characters.refresh(session: session)
                if !characters.referralPending || Task.isCancelled { break }
            }
        }
        .sheet(isPresented: $creatingCharacter) {
            OnboardingCharacterSheet(animal: selected) {
                creatingCharacter = false
                characterStarted = true
                // The drawing takes minutes, so onboarding moves on with the stock animal right away.
                Task { await saveCompanion() }
            }
            .fitFightTheme(theme)
            .presentationBackground(theme.bg)
            .presentationCornerRadius(theme.radius.shell)
            .presentationDragIndicator(.visible)
        }
    }

    private func saveCompanion() async {
        guard !busy, let ownerID else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await session.setCompanion(id: selected.id, prompt: nil)
            try Task.checkCancellation()
            guard session.profile?.userId == ownerID else { return }
            companions.apply(session.profile)
            go(.founderFight)
        } catch is CancellationError {
        } catch { self.error = error.localizedDescription }
    }

    /// One tap is the consent: it starts the repeating fight against Marc, then moves on.
    private var founderFight: some View {
        OnboardingPage {
            OnboardingHeading(title: String(appLocalized: "Fight Marc"))
            OnboardingSpeech(animal: selected, text: String(appLocalized: "FitFight's founder. 30 days, most steps wins. It starts again every 30 days."))
            if let error { FFNotice(text: error, tone: .ember, systemImage: "exclamationmark.triangle") }
        } actions: {
            FFScreenCTA(title: error == nil ? String(appLocalized: "Fight Marc") : String(appLocalized: "Retry"),
                        enabled: !busy, busy: busy) {
                Task { await joinFounderFight() }
            }
            OnboardingSkip(title: String(appLocalized: "Not now")) { go(.firstFight) }
                .disabled(busy)
        }
    }

    private func joinFounderFight() async {
        guard !busy, let ownerID else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let fight = try await FitFightAPI().joinFounderFight(accessToken: try await session.freshAccessToken())
            try Task.checkCancellation()
            guard session.profile?.userId == ownerID else { return }
            progress.founderFightID = fight.id
            await model.syncStepsAfterMembershipChange(session: session)
            try Task.checkCancellation()
            guard session.profile?.userId == ownerID else { return }
            go(.firstFight)
        } catch is CancellationError {
        } catch { self.error = error.localizedDescription }
    }

    private var celebration: some View {
        OnboardingPage {
            OnboardingCelebration(animal: selected)
            OnboardingHeading(
                title: String(appLocalized: "onboarding.youre-in", defaultValue: "You're in,\n\(session.profile?.handle ?? handle)."),
                subtitle: progress.joinedFightName ?? (progress.founderFightID == nil ? nil : String(appLocalized: "Fight Marc"))
            )
        } actions: {
            FFScreenCTA(title: String(appLocalized: "Continue")) { finish() }
        }
    }

    private func go(_ page: FirstFightOnboarding.Page, backwards: Bool = false) {
        usernameFocused = false
        error = nil
        self.backwards = backwards
        progress.page = page
        if !isReplay, let ownerID { session.saveFirstFightOnboarding(progress, userID: ownerID) }
    }

    private func saveUsername() async {
        guard !busy, let ownerID else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await session.setHandle(handle)
            try Task.checkCancellation()
            guard session.profile?.userId == ownerID else { return }
            go(.health)
        } catch is CancellationError {
        } catch { self.error = error.localizedDescription }
    }

    private func finish() {
        if !isReplay, let ownerID, session.profile?.userId == ownerID {
            model.tab = .fights
            session.finishFirstFightOnboarding(userID: ownerID)
        }
        onFinished?()
    }
}

/// Creates a free character from onboarding. The server keeps drawing after this closes, and the
/// Fights card and a push say when the portraits are ready to pick.
private struct OnboardingCharacterSheet: View {
    let animal: StockCompanion
    let onStarted: () -> Void
    @EnvironmentObject private var session: SessionStore
    @EnvironmentObject private var characters: CustomCharacterPurchases
    @Environment(\.ffTheme) private var theme
    @Environment(\.dismiss) private var dismiss
    @State private var description = ""
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                FFSheetHeader(title: String(appLocalized: "Create your own")) { dismiss() }
                FreeCharacterBadge(count: characters.freeCharacters)
                Text(String(appLocalized: "We draw three portraits from your words. You pick one, then we make its five fitness poses. It takes a few minutes, so you can keep going."))
                    .ffType(.body).foregroundStyle(theme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                CharacterIdeas(description: $description, disabled: characters.isBusy)
                // The server counts UTF-16 units, so an emoji uses two of the 1000.
                FFField(label: String(appLocalized: "Your animal"), counter: "\(description.utf16.count)/1000", minHeight: 120) {
                    TextField(String(appLocalized: "Species, breed, accessories, colors…"), text: $description, axis: .vertical)
                        .lineLimit(4...8)
                        .onChange(of: description) { _, text in
                            var text = String(text.prefix(1000))
                            while text.utf16.count > 1000 { text.removeLast() }
                            description = text
                        }
                }
                if let error { FFNotice(text: error, tone: .ember, systemImage: "exclamationmark.triangle") }
                FFButton(title: String(appLocalized: "Create for free"), kind: .primary,
                         enabled: !description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                         busy: characters.isBusy, fullWidth: true) {
                    Task {
                        error = nil
                        do {
                            try await characters.claimFree(description: description, session: session)
                            onStarted()
                        } catch is CancellationError {
                        } catch { self.error = error.localizedDescription }
                    }
                }
                Text(String(appLocalized: "onboarding.character.keep", defaultValue: "Until it is ready, you keep \(animal.name)."))
                    .ffType(.caption).foregroundStyle(theme.textSecondary)
            }
            .padding(20)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(theme.bg)
        .interactiveDismissDisabled(characters.isBusy)
    }
}
