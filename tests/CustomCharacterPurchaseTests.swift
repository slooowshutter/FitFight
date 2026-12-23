// StoreKit and HTTP are the replaced boundaries; the purchase controller is compiled unchanged.
enum VerificationResult<Value> {
    case verified(Value), unverified
    var jwsRepresentation: String { "verified-receipt" }
}

@MainActor
struct Product {
    enum PurchaseResult { case success(VerificationResult<Transaction>), userCancelled, pending }
    enum PurchaseOption: Hashable { case appAccountToken(UUID) }
    enum PurchaseError: Error { case purchaseNotAllowed }
    enum ProductType { case consumable, nonConsumable }
    let id: String
    let type = ProductType.consumable
    static var result = PurchaseResult.pending
    static var presented = 0
    static var failure: Error?
    static func products(for ids: [String]) async throws -> [Product] { ids.map { Product(id: $0) } }
    func purchase(options: Set<PurchaseOption>) async throws -> PurchaseResult {
        Self.presented += 1
        if let failure = Self.failure { throw failure }
        return Self.result
    }
}

@MainActor
final class Transaction {
    let id: UInt64
    let purchaseDate = Date()
    let productID = "com.fitfight.mvp.custom_character"
    let appAccountToken: UUID?
    var finished = false
    static var continuation: AsyncStream<VerificationResult<Transaction>>.Continuation?
    static var pending: [Transaction] = []
    static var updates: AsyncStream<VerificationResult<Transaction>> {
        AsyncStream { continuation = $0 }
    }
    static var unfinished: AsyncStream<VerificationResult<Transaction>> {
        AsyncStream { stream in
            for item in pending where !item.finished { stream.yield(.verified(item)) }
            stream.finish()
        }
    }
    init(account: UUID, id: UInt64) {
        appAccountToken = account
        self.id = id
    }
    func finish() async { finished = true }
}

enum AppStore { static func sync() async throws {} }
enum StoreKitError: Error { case userCancelled, networkError(URLError), notAvailableInStorefront, unknown }

@MainActor
final class SessionStore {
    struct Profile { let userId: UUID }
    var profile: Profile? = Profile(userId: UUID())
    func freshAccessToken() async throws -> String { "test-token" }
    func loadProfile() async {}
}

@MainActor
struct FitFightAPI {
    static let account = UUID()
    static var failClaim = false
    /// The description each paid claim carried.
    static var claims: [String?] = []
    static var freeClaims: [String] = []
    func customCharacters(accessToken: String) async throws -> CustomCharacterStoreSnapshot {
        try JSONDecoder().decode(CustomCharacterStoreSnapshot.self, from: Data("""
            {"app_account_token":"\(Self.account.uuidString)","environment":"Sandbox","purchases_enabled":true,
             "product_id":"com.fitfight.mvp.custom_character","characters":[]}
            """.utf8))
    }
    func claimCustomCharacter(signedTransaction: String, description: String?, accessToken: String) async throws -> CustomCharacterClaim {
        if Self.failClaim {
            Self.failClaim = false
            throw URLError(.networkConnectionLost)
        }
        Self.claims.append(description)
        return CustomCharacterClaim(purchaseID: UUID(), refunded: false)
    }
    func claimFreeCustomCharacter(description: String, idempotencyKey: UUID, accessToken: String) async throws -> CustomCharacterClaim {
        Self.freeClaims.append(description)
        return CustomCharacterClaim(purchaseID: UUID(), refunded: false)
    }
    // Drawing is out of scope here; the controller treats a failed start as one the server retries.
    func advanceCustomCharacter(id: UUID, description: String?, retry: Bool, accessToken: String) async throws -> CustomCharacterProgress {
        throw URLError(.notConnectedToInternet)
    }
    func chooseCustomCharacterPortrait(id: UUID, candidateID: UUID, accessToken: String) async throws -> CustomCharacterProgress {
        throw URLError(.notConnectedToInternet)
    }
    func labelCustomCharacter(id: UUID, name: String, line: String, accessToken: String) async throws -> CustomCharacterProgress {
        throw URLError(.notConnectedToInternet)
    }
    func suggestCustomCharacterLabels(id: UUID, attemptID: UUID, accessToken: String) async throws -> CustomCharacterProgress {
        throw URLError(.notConnectedToInternet)
    }
}

@main
struct CustomCharacterPurchaseTests {
    @MainActor static func main() async throws {
        let session = SessionStore()
        let userID = session.profile!.userId
        let draftKey = "ff.character.draft.\(userID.uuidString)"
        let pendingKey = "ff.character.pending.\(userID.uuidString)"
        defer {
            for key in [draftKey, draftKey + ".started", draftKey + ".receipt", draftKey + ".earlier",
                        pendingKey, "ff.character.pending.since.\(userID.uuidString)", "ff.character.seen.\(userID.uuidString)"] {
                UserDefaults.standard.removeObject(forKey: key)
            }
        }
        let purchases = CustomCharacterPurchases()
        let observer = Task { await purchases.observe(session: session) }
        defer { observer.cancel() }
        for _ in 0..<500 where purchases.product == nil || Transaction.continuation == nil { try await Task.sleep(for: .milliseconds(10)) }
        precondition(purchases.product != nil && Transaction.continuation != nil)

        // The server counts UTF-16 units, so an emoji uses two of the 1000. Text it would refuse is never charged or sent.
        let over = String(repeating: "a", count: 999) + "😀"
        precondition(over.count == 1000 && over.utf16.count == 1001)
        await purchases.buy(description: over, session: session)
        precondition(Product.presented == 0 && !purchases.pendingPurchase, "Apple never charges for a description the server refuses")
        do {
            try await purchases.claimFree(description: over, session: session)
            preconditionFailure("A free claim the server refuses is never sent")
        } catch is CancellationError {}
        precondition(FitFightAPI.freeClaims.isEmpty)

        // Apple's sheet fails without charging: buying stays open, and the description waits for a charge that lands later.
        let fits = String(repeating: "a", count: 998) + "😀"
        for failure: Error in [StoreKitError.networkError(URLError(.notConnectedToInternet)),
                               StoreKitError.notAvailableInStorefront, StoreKitError.unknown] {
            Product.failure = failure
            let shown = Product.presented
            await purchases.buy(description: fits, session: session)
            precondition(Product.presented == shown + 1 && !purchases.message.isEmpty)
            precondition(!purchases.pendingPurchase && !UserDefaults.standard.bool(forKey: pendingKey), "A failed payment never blocks buying")
            precondition(UserDefaults.standard.string(forKey: draftKey) == fits)
        }
        Product.failure = nil
        let late = Transaction(account: FitFightAPI.account, id: 1)
        Transaction.continuation?.yield(.verified(late))
        for _ in 0..<500 where !late.finished { try await Task.sleep(for: .milliseconds(10)) }
        precondition(late.finished && FitFightAPI.claims == [fits], "A late charge still draws the saved description")

        // Apple charged but the server claim failed: buying waits until Restore records the charge.
        let charged = Transaction(account: FitFightAPI.account, id: 2)
        Product.result = .success(.verified(charged))
        FitFightAPI.failClaim = true
        await purchases.buy(description: "A fox", session: session)
        precondition(!charged.finished && purchases.pendingPurchase && UserDefaults.standard.bool(forKey: pendingKey))
        Transaction.pending = [charged]
        await purchases.restore(session: session)
        precondition(charged.finished && FitFightAPI.claims.last == "A fox" && !purchases.pendingPurchase)

        // Cancelling charges nothing and forgets the description.
        Product.result = .userCancelled
        await purchases.buy(description: "A heron", session: session)
        precondition(!purchases.pendingPurchase && UserDefaults.standard.string(forKey: draftKey) == nil)
        // The first receipt arrives during a different Ask to Buy.
        Product.failure = StoreKitError.networkError(URLError(.networkConnectionLost))
        await purchases.buy(description: "First choice", session: session)
        let first = Transaction(account: FitFightAPI.account, id: 3)
        try await Task.sleep(for: .milliseconds(5))
        Product.failure = nil
        Product.result = .pending
        await purchases.buy(description: "Second choice", session: session)
        Transaction.continuation?.yield(.verified(first))
        for _ in 0..<500 where !first.finished { try await Task.sleep(for: .milliseconds(10)) }
        precondition(first.finished && FitFightAPI.claims.last == "First choice" && purchases.pendingPurchase)
        precondition(UserDefaults.standard.string(forKey: draftKey) == "Second choice")
        let second = Transaction(account: FitFightAPI.account, id: 4)
        Transaction.continuation?.yield(.verified(second))
        for _ in 0..<500 where !second.finished { try await Task.sleep(for: .milliseconds(10)) }
        precondition(second.finished && FitFightAPI.claims.last == "Second choice" && !purchases.pendingPurchase)
        // A charge approved after both sheets opened could belong to either attempt.
        let draft = PurchaseDraft(key: draftKey)
        draft.begin("Otter")
        draft.begin("Falcon")
        let ambiguous = Transaction(account: FitFightAPI.account, id: 5)
        Transaction.continuation?.yield(.verified(ambiguous))
        for _ in 0..<500 where !ambiguous.finished { try await Task.sleep(for: .milliseconds(10)) }
        precondition(ambiguous.finished && FitFightAPI.claims.last! == nil, "Wait for an explicit description")
        precondition(UserDefaults.standard.string(forKey: draftKey) == "Falcon")
        draft.bind(6)
        let restored = PurchaseDraft(key: draftKey)
        precondition(restored.match(6, purchasedAt: Date()).choice == "Falcon")
        precondition(restored.match(7, purchasedAt: Date()).choice == nil)
        print("Custom character server-length, failed-payment, late-charge, failed-claim and cancel checks passed")
    }
}
