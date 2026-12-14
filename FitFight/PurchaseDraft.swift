import Foundation

/// Apple identifies the consumable and account, but only the sheet's result identifies the choice.
struct PurchaseDraft {
    private let key: String
    private let defaults = UserDefaults.standard

    init(key: String) {
        self.key = key
    }

    private var earlierKey: String { key + ".earlier" }
    private var receiptKey: String { key + ".receipt" }
    private var startedKey: String { key + ".started" }

    func begin(_ choice: String) {
        let now = Date()
        // Keep only the last interrupted choice. Anything older needs explicit recovery.
        if let prior = defaults.string(forKey: key), prior != choice {
            let start = defaults.object(forKey: startedKey) as? Date ?? .distantPast
            let attempt: [String: Any] = ["choice": prior, "start": start, "end": now]
            defaults.set(attempt, forKey: earlierKey)
        }
        defaults.removeObject(forKey: receiptKey)
        defaults.set(now, forKey: startedKey)
        defaults.set(choice, forKey: key)
    }

    func bind(_ id: UInt64) {
        defaults.set(String(id), forKey: receiptKey)
    }

    func match(_ id: UInt64, purchasedAt: Date) -> (choice: String?, current: Bool) {
        let current = defaults.string(forKey: key)
        let receipt = defaults.string(forKey: receiptKey)
        if receipt == String(id) { return (current, true) }
        let earlier = defaults.dictionary(forKey: earlierKey)
        if let start = earlier?["start"] as? Date, let end = earlier?["end"] as? Date,
           start <= purchasedAt, purchasedAt < end {
            return (earlier?["choice"] as? String, false)
        }
        // A delayed approval can fall after the next sheet opened. Never guess which choice it paid for.
        let started = defaults.object(forKey: startedKey) as? Date ?? .distantPast
        guard receipt == nil, earlier == nil, purchasedAt >= started else { return (nil, false) }
        return (current, current != nil)
    }

    func clear(earlier: Bool = false) {
        if earlier {
            defaults.removeObject(forKey: earlierKey)
        } else {
            defaults.removeObject(forKey: key)
            defaults.removeObject(forKey: receiptKey)
            defaults.removeObject(forKey: startedKey)
        }
    }
}
