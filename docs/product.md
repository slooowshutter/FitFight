# Product

One line: challenge friends to a private Steps fight; most steps wins, and the loser does the agreed action.

## Names (they’re different)

| What                           | Value                                                        |
| ------------------------------ | ------------------------------------------------------------ |
| On-device display name         | **FitFight**                                                 |
| App Store Connect listing name | **FitFight MVP** (`FitFight` / `Fitfight` was already taken) |
| SKU                            | `fitfight`                                                   |
| Bundle ID                      | `com.fitfight.mvp`                                           |
| Team                           | Marc Lamy, Team ID `C92DPD8ME2`                              |
| Xcode target / scheme          | `FitFight`                                                   |

Do not rename the bundle ID without Apple + CI updates.

## Current 1.0 scope — 9 Sep 2026

- Four tabs: **Fights**, **New**, **Profile**, **Feedback**.
- Feedback has one ranked board with compact **Top**, **Features**, and **Bugs** tabs. Top shows both kinds together, ordered by votes. Plus and New request open the request form directly. There is no separate Report tab or second tab row. Profile still has a shortcut into Bugs & requests. Fight posts stay on Feed, where plus opens a new post.
- Feed is one list of posts from your friends and every fight you’re in. Each post has a badge for its fight, or Friends when it reached you as the author’s friend. Tap + to write a note, add a photo or video, and choose who sees it: **Everyone** (your friends and every fight you’re in) or **Choose** (tick My friends and any fights, for example to leave a work fight out). The composer is the same from Feed and from inside a fight; Feed starts on Everyone, a fight starts on Choose with only that fight ticked. A fight’s own Feed shows only posts sent to that fight. There is no Main destination. A tag does not add someone to a fight they are not in. Posts can take any emoji and nested comments. Other people in that fight can get a notification when you post in that fight’s Feed; comments and reactions notify the post author; a reply notifies the person you replied to, not everyone else on the thread.
- Each fight has Stats, Feed, Details, and History for recurring fights with earlier rounds. Details shows the current round's start and end dates/times in the Fight time zone, its creator when available, and the current participant count. Pending invites and people waiting for the next round are excluded from that count. Share, copy link, and copy code live inside Details when an invite code exists.
- New accounts pick an optional photo with their username, then connect Apple Health, then allow challenge reminders, then a last screen that the Feedback tab can take a feature or a bug.
- Every fight is **Steps × highest total**. There are no other metrics or scoring modes.
- New fights start private. Every fight has a code and a share link; people join with that code or invite link. Public fights are listed on Join; private fights are not. Exact usernames are optional. Friends are requested and accepted under You → Friends; a friend sees your shared stats and the posts you send to My friends.
- Friends and monthly friend fights (Marc, 15 Oct 2026): add friends by exact username or from "People you've fought with" (people you shared a fight with, most shared fights first). Every pair of friends has an automatic 1v1 Steps friend fight for the calendar month: the 1st to the last day, each person's own local days, results at one moment for everyone (midnight UTC on the 1st, then the usual 24-hour sync window). It repeats every month. Either friend can switch the pair to 1 week rounds and back in Edit (Marc, 17 Oct 2026): the live round keeps its start and ends at its next 7-day mark (never later than it would have), or, when switching back, at the end of the month it started in. A weekly round that already crossed into the next month keeps its 7-day end, and the next round runs to the end of that month, so last month's results push never waits a month (13 Dec 2026). A **Friends** card sits at the top of Fights for everyone ("Leading 7 of 12", or "Add friends to fight them every month", plus a requests badge) and opens the Friends screen: requests, then one fight per friend, with an **Add friends** button at the top that opens username search and "People you've fought with" (Marc, 17 Oct 2026). Ended rounds are in each friend fight's History, not on the Friends screen. Only the loser action and the length can be edited, by either friend. Removing or blocking a friend cancels the live round and pauses the fight; becoming friends again resumes it. Friend fights send no per-fight pushes: one "sync your last steps" push for the friend rounds ending at the same moment, and one monthly results push once the month is over ("October: you won 7 of 12 friend fights", counting weekly rounds that started that month). Builds before this change never see friend fights.
- Type an optional title and an optional action the loser must do. If there is no title, the action is the fight name. There is no money or bragging-rights option.
- Choose **1 hour**, **6 hours**, or **1 day** for testing, or **3 days**, **1 week**, **2 weeks**, or **1 month**.
- Apple Health sends merged Steps totals for active Fights. With permission, FitFight also imports accessible merged daily Steps history into a private activity pipeline. Since 14 Oct 2026 the app uploads no other activity type, workout summary, or individual sample; rows already received are kept. Other activity types are not Fight options yet.
- Settings keeps Refer a friend, Preferences, Privacy, Support, Versions, Sign out, and Delete account. Preferences sits below Refer a friend and saves language (Follow iPhone, English, French) and appearance (Follow iPhone, Light, Dark) to the account. Light and Dark use the existing Day and Night palettes. Notifications and Beta testing are inside Preferences, alongside installation source, version/build, and account environment. Beta testing keeps the TestFlight and App Store links and explains replacement and separate accounts, fights, progress, and preferences. On the beta, a slim Ember-tinted Beta strip sits at the top of every tab; tapping it opens Profile and Beta testing. The server's environment table, not the build, decides whether it shows. The admin (Marc or Rad, by the email of their Apple or Google sign-in; the app asks the server) also sees a neutral App Store strip on production, and both strips show the admin the version and build; other App Store users see nothing. Bugs & requests remains on Feedback, with a shortcut on Profile.
- Companion: Change animal opens the animal grid. Make it yours lets people save a description or create one complete animal for EUR 2.99 through Apple. One purchase runs the portrait workflow followed by five fitness images, saves the original Blend URLs to the account, and survives an interrupted session. A selected character changes on Fights, New and Profile with today's Steps at 2,000, 4,000, 6,000 and 8,000. The credit-based AI routes and group-photo adapter remain in the backend for compatibility, but the new character screen uses the paid pair. Purchases and generation remain disabled on staging until Apple and Blend configuration, hosted checks, and Sandbox verification are complete.
- Free characters: only from referrals and admin gifts (Marc, 14 Oct 2026). New accounts get none on their own. When a friend you refer connects Apple Health, you each get one free character, with no monthly limit. A free character creates your own animal or unlocks any Special. The friend signs up on fitfight.app first, so the referral survives the App Store install; sign-up connects Apple Health before choosing the companion, so the friend can use theirs at once.
- Specials: paid animals in the picker's Specials tab. They are not one of a kind: anyone can buy any Special, and one account can own as many as it likes. Each costs one charge of the single App Store consumable `com.fitfight.mvp.special` (EUR 0.99), unlocks the chosen Special for that FitFight account permanently, and lists under Yours. FitFight's server is the ownership record, so Restore purchases re-syncs from it. A refund removes only that purchase. Adding a Special never needs App Store work.
- Delete account removes the full account, uploaded Steps, memberships, owned fights, and bugs or requests the User posted; a stored Sign in with Apple authorization is revoked when available.
- The old Requests tab, money, unsupported metrics, and dead settings are removed.

## v0.3 (approved design) — historical

The web kit in [`docs/design/source/`](design/source/README.md) is the look. SwiftUI ports it:

- Four tabs: **Fights**, **New**, **Requests**, **You**
- Theme = dark/light × one of ten accents (default dark + blue)
- Live fight cards carry their own leaderboard and money line
- Version label at the top; Versions under You → Settings

That was the original port, not the current product. Marketing version is now `1.0.1`; CI bumps only the **build number** for TestFlight. Do **not** upload 1.0.0. Apple closed that train. See [`shipping.md`](shipping.md#versions-vs-builds-why-friends-wait).

## v0.6 (design exploration) — retired 25 Aug 2026

The Design tab and the eleven experiment layouts are gone. The app is the
approved v0.3 Fights screen plus You → Look. Source mocks stay in
[`docs/design/source/`](design/source/README.md).

Historical note (what it was):

A fifth tab, **Design**, held eleven directions for the Fights screen — `original`
plus ten experiments — rendered live side by side. Tap one and the whole app takes
its palette. The pick persists in `UserDefaults` under `ff.design`.

- One file per direction lived in `FitFight/Designs/`; `DesignVariant.swift`
  holds the enum, the palettes and the dispatcher.
- A direction owns colour and corner radius only. Type scale and spacing still come
  from `tokens.json`, so the approved system is still the base underneath.
- Every direction reads the same `AppModel`. Same fights, same names, same money.
  If a redesign needs different data, that is a product change, not a design one.
- `original` is the approved v0.3 design and the default. Only it follows You → Look;
  the other ten pin their own palette and light/dark mode.
- `ScreenshotExport` renders `design-<name>.png` for each one, so CI publishes all
  eleven on every PR.

This is an experiment shelf, not a shipped feature set. When one wins, keep it, delete
the rest and the tab with them.

Placeholder themes (Arena, Pulse, Locker, Rogue) from v0.2 are retired — the v0.6
directions named Arena and Pulse are unrelated to them.

## v0.7 (talk to the boss) — retired 30 Aug 2026

Requests has a **Talk to the boss** button. It opens a private chat with Marc,
separate from the public vote board. There is still no server, so sending a
message opens Mail to `marc@marclamy.com`. He replies from his inbox. This was
removed with the Requests tab.

## v0.8 (Apple account + HealthKit Steps)

You can **Sign in with Apple**. You shows the real `profiles` handle. You → Data sources
reads today’s Apple Health **Steps** aggregate (not a sum of every raw source) and
lists contributing apps when HealthKit names them. Empty reads say “No accessible data”.
You → Settings has **Delete account**. Fights are still fixtures. HealthKit is not
uploaded to the server yet.

## v0.9 (live Steps Fight)

Sign in, add people directly by exact username, type the loser action, choose a
1-hour, 6-hour, 1-day, 3-day, 1-week, 2-week, or 1-month duration, and start a Steps fight. Apple Health
uploads merged Steps aggregates; standings come from the database. When the days
are up, opening the app marks the fight finished. Signed out, the app is only a
welcome screen plus Sign in with Apple.

**Honest status (31 Aug 2026):** the phone creates the fixed Steps fight, uploads
Apple Health Steps, and reads standings from Supabase. Username onboarding is
required. Friends, Requests, money, and alternate metrics are not part of the app. See
[`status.md`](status.md).

## Not this project

- Hermes (a home-Mac agent) is unrelated. Ignore it.
- GoPrime / humanedger is a different app Marc tested. Not source of truth here.

## Next product work

Honest works / doesn’t / next: [`status.md`](status.md). The living list is the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) (FitFight rows only). Sign-in, username, direct-username Steps fights, HealthKit upload, and standings work on the phone against staging Supabase. The golden guide is [`system-design.md`](system-design.md) — follow it, do not implement all of it. The current product is **Steps only**. Don’t restore retired surfaces or invent the gaps listed in [`design/source/INVENTORY.md`](design/source/INVENTORY.md).
