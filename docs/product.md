# Product

One line: challenge friends to a private Fight on Steps or distance; the best score wins, and the loser does the agreed action. Strava testers can also count their Strava activities.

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

## Current 1.0 scope, 9 Sep 2026

- Four tabs: **Fights**, **New**, **Profile**, **Feedback**.
- Feedback has one ranked board with compact **Top**, **Features**, and **Bugs** tabs. Top shows both kinds together, ordered by votes. Plus and New request open the request form directly. There is no separate Report tab or second tab row. Profile still has a shortcut into Bugs & requests. Fight posts stay on Feed, where plus opens a new post.
- Feed is one list of posts from your friends and every fight you’re in. Each post has a badge for its fight, or Friends when it reached you as the author’s friend. Tap + to write a note, add a photo or video, and choose who sees it: **Everyone** (your friends and every fight you’re in) or **Choose** (tick My friends and any fights, for example to leave a work fight out). The composer is the same from Feed and from inside a fight; Feed starts on Everyone, a fight starts on Choose with only that fight ticked. A fight’s own Feed shows only posts sent to that fight. There is no Main destination. A tag does not add someone to a fight they are not in. Posts can take any emoji and nested comments. Other people in that fight can get a notification when you post in that fight’s Feed; comments and reactions notify the post author; a reply notifies the person you replied to, not everyone else on the thread.
- Each fight has Stats, Feed, Details, and History for recurring fights with earlier rounds. Details shows the current round's start and end dates/times in the Fight time zone, its creator when available, and the current participant count. Pending invites and people waiting for the next round are excluded from that count. Share, copy link, and copy code live inside Details when an invite code exists.
- New accounts pick an optional photo with their username, then connect Apple Health, then allow challenge reminders, then a last screen that the Feedback tab can take a feature or a bug.
- A Fight counts **Steps**, **Apple Health distance**, or, for Strava testers, a **Strava measure**: see [Strava and Apple Health distance Fights](#strava-and-apple-health-distance-fights) (approved 20 Oct 2026, built 21 Oct 2026, not deployed). There are no other metrics.
- New fights start private. Every fight has a code and a share link; people join with that code or invite link. Public fights are listed on Join; private fights are not. Exact usernames are optional. Friends are requested and accepted under You → Friends; a friend sees your shared stats and the posts you send to My friends.
- Friends and monthly friend fights (Marc, 15 Oct 2026): add friends by exact username or from "People you've fought with" (people you shared a fight with, most shared fights first). Every pair of friends has an automatic 1v1 Steps friend fight for the calendar month: the 1st to the last day, each person's own local days, results at one moment for everyone (midnight UTC on the 1st, then the usual 24-hour sync window). It repeats every month. Either friend can switch the pair to 1 week rounds and back in Edit (Marc, 17 Oct 2026): the live round keeps its start and ends at its next 7-day mark (never later than it would have), or at the end of the month when switching back. A **Friends** card sits at the top of Fights for everyone ("Leading 7 of 12", or "Add friends to fight them every month", plus a requests badge) and opens the Friends screen: requests, then one fight per friend, with an **Add friends** button at the top that opens username search and "People you've fought with" (Marc, 17 Oct 2026). Ended rounds are in each friend fight's History, not on the Friends screen. Only the loser action and the length can be edited, by either friend. Removing or blocking a friend cancels the live round and pauses the fight; becoming friends again resumes it. Friend fights send no per-fight pushes: one "sync your last steps" push for the friend rounds ending at the same moment, and one monthly results push once the month is over ("October: you won 7 of 12 friend fights", counting weekly rounds that started that month). Builds before this change never see friend fights.
- Type an optional title and an optional action the loser must do. If there is no title, the action is the fight name. There is no money or bragging-rights option.
- Choose **1 hour**, **6 hours**, or **1 day** for testing, or **3 days**, **1 week**, **2 weeks**, or **1 month**.
- Apple Health sends merged Steps totals for active Fights. With permission, FitFight also imports accessible merged daily Steps history into a private activity pipeline. Since 14 Oct 2026 the app uploads no other activity type, workout summary, or individual sample; rows already received are kept. From the 1.3.0 build with distance Fights, it also uploads daily walking + running, cycling and swimming distance totals. Other activity types are not Fight options yet.
- Settings keeps Refer a friend, Preferences, Privacy, Support, Versions, Sign out, and Delete account. Preferences sits below Refer a friend and saves language (Follow iPhone, English, French) and appearance (Follow iPhone, Light, Dark) to the account. Light and Dark use the existing Day and Night palettes. Notifications and Beta testing are inside Preferences, alongside installation source, version/build, and account environment. Beta testing keeps the TestFlight and App Store links and explains replacement and separate accounts, fights, progress, and preferences. On the beta, a slim Ember-tinted Beta strip sits at the top of every tab; tapping it opens Profile and Beta testing. The server's environment table, not the build, decides whether it shows. The admin (username `marc` or `rad`) also sees a neutral App Store strip on production, and both strips show the admin the version and build; other App Store users see nothing. Bugs & requests remains on Feedback, with a shortcut on Profile.
- Companion: Change animal opens the animal grid. Make it yours lets people save a description or create one complete animal for EUR 2.99 through Apple. One purchase runs the portrait workflow followed by five fitness images, saves the original Blend URLs to the account, and survives an interrupted session. A selected character changes on Fights, New and Profile with today's Steps at 2,000, 4,000, 6,000 and 8,000. The credit-based AI routes and group-photo adapter remain in the backend for compatibility, but the new character screen uses the paid pair. Purchases and generation remain disabled on staging until Apple and Blend configuration, hosted checks, and Sandbox verification are complete.
- Free characters: only from referrals and admin gifts (Marc, 14 Oct 2026). New accounts get none on their own. When a friend you refer connects Apple Health, you each get one free character, with no monthly limit. A free character creates your own animal or unlocks any Special. The friend signs up on fitfight.app first, so the referral survives the App Store install; sign-up connects Apple Health before choosing the companion, so the friend can use theirs at once.
- Specials: paid animals in the picker's Specials tab. They are not one of a kind: anyone can buy any Special, and one account can own as many as it likes. Each costs one charge of the single App Store consumable `com.fitfight.mvp.special` (EUR 0.99), unlocks the chosen Special for that FitFight account permanently, and lists under Yours. FitFight's server is the ownership record, so Restore purchases re-syncs from it. A refund removes only that purchase. Adding a Special never needs App Store work.
- Delete account removes the full account, uploaded Steps, Strava data FitFight copied, memberships, owned fights, and bugs or requests the User posted; a stored Sign in with Apple authorization is revoked when available.
- The old Requests tab, money, unsupported metrics, and dead settings are removed.

## Strava and Apple Health distance Fights

Marc approved these on 20 Oct 2026. They were built on 21 Oct 2026 and are not deployed yet: see [status](status.md#strava-connection-prepared-21-oct-2026). How the server does it: [backend](backend.md#strava). The examples use the app's sample people: Alex (you), Leo, Nina, Sam and Theo.

**Connecting Strava.** Profile → Settings → Connectors lists Strava under WHOOP. The Strava sheet says five things above Strava's orange **Connect with Strava** button:

- **What FitFight copies:** your Strava profile, totals and training zones, clubs, gear, your routes and starred segments, and every activity. That is a summary of all of them, plus full detail for recent ones and for those inside a Fight: laps, splits, best efforts, calories, and second-by-second heart rate, power and cadence. Never GPS maps or where you live.
- **How:** from Strava when you connect, each time you save an activity, and by checking Strava once a day.
- **Who sees it:** only you, unless you share a Fight total.
- **How to stop:** tap Disconnect here, or remove FitFight in Strava's settings.
- **Deleting:** "Disconnect stops FitFight from reading Strava. What FitFight already copied stays in your FitFight account until you delete your account."

Connected, the sheet shows "Connected as Alex M.", **Your activities**, **View on Strava**, a red **Disconnect Strava** button and "Powered by Strava". During the test only listed testers can connect: Marc, up to 9 friends and 2 backups, because Strava caps an app it has not reviewed at 10 athletes. Everyone else sees "Strava is in a small test right now". On production, the Strava row stays hidden until Strava approves.

**What a Fight can count.** New → What counts? picks the measure first, then the sport.

| Source | Who | Measures | Sports |
| --- | --- | --- | --- |
| Apple Health | Everyone | Most Steps | - |
| Apple Health | Everyone | Most distance | Rides (cycling distance), Runs and walks (walking + running distance), Swims (swimming distance) |
| Strava | Testers | Most distance, moving time, elevation gain or activities; longest single activity by distance or by moving time | Rides, Runs, Walks and hikes, Swims, All sports; under More: E-bike rides, Water sports, Winter sports, Skating, Gym and other |

- Swims have no elevation choice, and Gym and other has no distance.
- Rides are road, gravel, mountain, indoor, velomobile and handcycle rides. E-bike rides are their own sport, and All sports leaves them out.
- **Most activities** counts only activities of 10 minutes or more, so nobody wins by starting and stopping a watch twenty times.
- **Most calories** and **fastest run** (best 1 km, mile, 5 km, 10 km, half or full marathon; the lowest time wins; runs only) are built but stay hidden. They open only if a live check shows that Strava's data marks the calories and pace a person chose to hide.
- **Not offered:** elevation loss (Strava's API does not give it), elapsed time (it rewards leaving the watch running), team goals (no loser) and segments (Strava ranks those itself).
- Each Strava measure matches one of Strava's Group Challenge kinds, as far as the API allows.

**One Fight, one source.** A Strava Fight counts Strava for everyone, and joining it needs Strava. No Fight ranks Strava values against Apple Health values. Strava bans combining its data with other data, and it would be unfair: Apple's walking distance counts every errand.

**Consent, and who counts as a member.**

- Above the button: for example, "Your ride distance, daily progress and place in this Fight are shown to its members. Rides you share with Everyone or Followers count. Never your rides or maps." The button says **Share and start**. The invitee's button says **Share and join**, or **Connect Strava to join**, which opens the Strava sheet and comes back to the invite.
- FitFight records who agreed, to which words, and when. New words need a new consent version.
- **Stop sharing** in Details withdraws. The others then see "Sam · Not sharing". Sam stays in the Fight but cannot win, and he can share again later.
- **Members are people who joined.** Invitees, people who declined and people who left see names only, no numbers.
- A Strava Fight is joined only by username invite: no code, no share link, no public listing. It is one round: no Repeat, no money, nothing behind Specials.
- While Strava is in its test, every invitee must be a tester. New marks anyone else: "Theo isn't in the Strava test yet".

**What counts.**

- An activity counts if it starts inside the Fight and is shared with Everyone or Followers.
- Activities typed in by hand, activities Strava flagged, and Only You activities never count.
- Overlapping activities, such as a bike computer plus Zwift, count once.
- **Your counted rides** (tap your own row) lists each activity with its value and **View on Strava**, and says why one did not count, for example "Not counted: typed in by hand". Other members see only your total.

**During and after the Fight.**

- The standings show each total in the phone's units (km or mi), with daily bars. When a total includes data from a Garmin device, "Includes data from Garmin devices" shows above the standings, on the Fight hero and on the Fights card. "Powered by Strava" sits under the standings. Text only, no Garmin badge.
- A new Strava upload moves the total within a minute. A ride deleted on Strava leaves the total.
- At the end: "Fight over. Late Strava uploads count until Monday 8 pm." The result is final 24 hours after the end. There is no early finish, because Strava totals can go down.
- Everyone who did not win owes the loser's action. Not sharing at the end still means losing.
- After the result, if someone deletes a counted activity or makes it Only You, their number disappears and the places stay as they were.
- **Disconnecting** Strava, in FitFight or in Strava's settings, stops FitFight reading Strava. In live Strava Fights the member shows "Disconnected" and stops counting. Connecting Strava again counts them again in those Fights, unless they had stopped sharing there. Finished Fights stay as they are. What FitFight copied stays until the account is deleted.

**Where Strava numbers appear.** Only inside the Fight, on its Fights list card, and on your own Strava sheet. Never on profiles, records, rivalries, the daily check-in message, admin charts, analytics, the Feed or notifications. Notifications about a Strava Fight carry no numbers.

**If sharing is turned off.** One switch in code turns sharing off, on every app version, with no update:

- everyone still sees their own Strava numbers: "Your Strava: 180.1 km. Only you see this." The other rows show a name and "Hidden";
- running Strava Fights end without a winner. Rides, E-bike rides, Runs, Walks and hikes, and Swims Fights show **Restart on Apple Health**: a new Fight with the same people and the same length that always counts Apple Health distance (rides, runs and walks, or swims), whatever the Strava Fight measured. Other sports end with no winner and no restart;
- nobody can start or join a new Strava Fight.

A running Fight never switches to Apple Health midway: anyone whose Garmin does not send rides to Apple Health would suddenly drop to 0.

**Apple Health distance Fights** are for everyone, with or without Strava. They share each member's distance total and daily progress with members who joined, as Steps Fights do. Apple Health gives distance as one total per day, so these Fights count whole days in the Fight's time zone: the first day counts from midnight, and the Fight ends at midnight. A "1 week" Fight started on Monday evening counts Monday to Sunday.

**Old versions** never receive Strava or distance Fights, so no phone ever shows kilometres as steps. An old version never lists them and cannot join them, and its invite notification says "Open the latest FitFight to join".

**Web.** fitfight.app/app shows these Fights read-only: the list, the Fight page, units, the Garmin line and the Hidden states. Connecting, creating and joining stay on the iPhone until Strava approves.

## v0.3 (approved design): historical

The web kit in [`docs/design/source/`](design/source/README.md) is the look. SwiftUI ports it:

- Four tabs: **Fights**, **New**, **Requests**, **You**
- Theme = dark/light × one of ten accents (default dark + blue)
- Live fight cards carry their own leaderboard and money line
- Version label at the top; Versions under You → Settings

That was the original port, not the current product. Marketing version is now `1.0.1`; CI bumps only the **build number** for TestFlight. Do **not** upload 1.0.0. Apple closed that train. See [`shipping.md`](shipping.md#versions-vs-builds-why-friends-wait).

## v0.6 (design exploration): retired 25 Aug 2026

The Design tab and the eleven experiment layouts are gone. The app is the
approved v0.3 Fights screen plus You → Look. Source mocks stay in
[`docs/design/source/`](design/source/README.md).

Historical note (what it was):

A fifth tab, **Design**, held eleven directions for the Fights screen (`original`
plus ten experiments), rendered live side by side. Tap one and the whole app takes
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

Placeholder themes (Arena, Pulse, Locker, Rogue) from v0.2 are retired. The v0.6
directions named Arena and Pulse are unrelated to them.

## v0.7 (talk to the boss): retired 30 Aug 2026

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

Honest works / doesn’t / next: [`status.md`](status.md). The living list is the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) (FitFight rows only). Sign-in, username, direct-username Steps fights, HealthKit upload, and standings work on the phone against staging Supabase. The golden guide is [`system-design.md`](system-design.md): follow it, do not implement all of it. The current product is Steps, plus Apple Health distance Fights and the Strava test. Don’t restore retired surfaces or invent the gaps listed in [`design/source/INVENTORY.md`](design/source/INVENTORY.md).
