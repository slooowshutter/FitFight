# FitFight status: what works, what’s fake, what’s next

Read this before building. Last updated **13 Dec 2026**. Production release: **1.3.0 (238)** (live release endpoint, 13 Dec).

Do **not** restore removed surfaces. Do **not** build Apple Health Active Minutes or Workout Count, payments beyond the approved Specials and custom-character purchases, or a broader marketing site unless the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) says so. The WHOOP connection (raw data pull) was approved on 18 Oct 2026; WHOOP-based Fights and other WHOOP UI still wait for the backlog. The direct Strava connection, Strava Fights for up to 10 testers and Apple Health distance Fights for everyone were approved on 20 Oct 2026 and built on 21 Oct 2026, code only: see [Strava connection](#strava-connection-prepared-21-oct-2026). Agents never read Strava data (`AGENTS.md`). Fight posts, the Feedback tab, challenge-reminder pushes, and feed social notifications are in this build. On the web, the home page, the privacy, terms and support pages, the invite and referral pages, and the signed-in web app at `/app` exist. The terms page is new on the Strava branch and waits for Marc's approval.

---

## Strava connection, prepared 21 Oct 2026

Marc approved the direct Strava connection on 20 Oct 2026 (Notion backlog row "Strava
connection: pull Strava API data, Strava Fights shared with per-Fight consent (10 testers,
then Strava review)", now Building). On 21 Oct 2026 he asked for it to be built fully, with
no design options round, and chose to keep every Strava row: "not deleting pls". How it
works: [backend](backend.md#strava). Fight rules: [product](product.md#strava-and-apple-health-distance-fights).

**What exists: code only, not merged, not deployed.** It is on branch
`brazzaville/strava-tos-workaround` (from `develop` at `a503dcf3`), pushed as
`origin/brazzaville/strava`. On 13 Dec 2026 it merged `develop` at `637ec698`, and the
Strava build moved to 1.4.0 because Apple released 1.3.0 (238). Marc has not asked for a
PR, so there is none.

- **Connection.** Profile → Settings → Connectors lists Strava under WHOOP. The Strava
  sheet says what FitFight copies, how, who sees it and how to stop, then: "Disconnect
  stops FitFight from reading Strava. What FitFight already copied stays in your FitFight
  account until you delete your account." Strava's orange **Connect with Strava** button
  opens Strava's sign-in. Connected, the sheet shows the athlete, **Your activities**,
  **View on Strava**, **Disconnect Strava** and "Powered by Strava". The server copies
  everything Strava gives about the connected athlete except GPS, maps, home location and
  other athletes' kudos and comments: the full history at connect, each new activity by
  webhook, and a daily relist.
- **Strava Fights (testers).** New → What counts? shows Steps, Apple Health distance, then
  the Strava measures: most distance, moving time, elevation or activities, and the
  longest single activity, for one sport group or All sports. Calories and fastest run
  are built but hidden until live check 5. A Strava Fight is invite-only by username, one
  round, no money. Members see each other's totals only after each one taps **Share and
  start** or **Share and join** under the consent sentence. **Stop sharing** is in
  Details. The Garmin line shows above the standings, on the hero and on the Fights card.
  The result is final 24 hours after the end.
- **Apple Health distance Fights (everyone).** Rides, Runs and walks, or Swims, from
  Apple Health's merged distance, counted in whole days. They are also the fallback for
  Rides, E-bike rides, Runs, Walks and hikes, and Swims Fights: **Restart on Apple
  Health** when the switch is off. Other sports end with no winner and no restart.
- **Old builds** never receive non-Steps Fights. Invite pushes say "Open the latest
  FitFight to join".
- **Web /app** shows Strava Fights read-only. Connecting, creating and joining stay on the
  iPhone until Strava approves.
- **Admin:** one card in Metrics, "Strava spots used, of 10", on the iPhone and the web.
- **Privacy:** a Strava section on the English and French Privacy Policy.
- **Settings in code:** staging `connect: "testers"`, `friendDisplay: true`,
  `webhook: true`; production all off. `STRAVA_CLIENT_ID` is `0`, so nobody can connect
  until Marc creates the Strava app. `STRAVA_TESTER_HANDLES` is `["marc"]`. A listed
  username cannot change, and nobody else can take it.
- **Review fixes (21 Oct 2026).** A review of the integrated branch found 25 defects. All
  are fixed on the branch:
  - Scores: a ride made private and then public again after the end counts again; after
    the result, only a counted activity that leaves removes a number (a late upload never
    does); a Strava reconnect counts the member again in running Fights; a privacy change
    within 10 minutes of an earlier, processed webhook event is no longer dropped.
  - Apple Health distance Fights cover whole days (midnight to midnight), on the server,
    in the app and in the mirror. Join previews and the web join dialog name the metric.
  - Privacy: session replay now starts only by hand and stays off on Strava screens, even
    when PostHog's settings load later; Strava sync errors in `after()` log a code only;
    Postgres errors on the Fight routes that score Strava Fights keep no row values.
  - App: no crash on New in the Simulator preview; units follow the iPhone's Measurement
    System; every Strava sport type has a French name; failures of Disconnect and Restart
    on Apple Health show; finished Fights say "No place" and "No result"; an invitee who
    never joined sees no "No winner"; the 20 Oct release note is back (develop's #451
    later removed that placeholder note on purpose).
  - The mirror matches Swift on the Strava join preview, New (People, Duration, Review),
    the Fights card, Edit and the result-pending hero.

**Evidence, kept separate.**

- **Code (13 Dec 2026, after the merge with `develop` `637ec698`, local only):** these
  checks passed on this workspace's local Supabase stack and this Mac.
  - `web`: `npx next typegen`, `npm run typecheck`, `npm test` (628 tests), and
    `npm run build` against the local database.
  - Database, in CI order: `forbid-destructive-sql.py`, `supabase db reset` (all
    migrations, `20261020120000_ai_steps` then the two Strava ones), `supabase db lint`,
    `npm run test:legacy-113`, the staging cutoff and pgTAP (22 files, 351 tests),
    `npm run test:database` (171 tests), the deferred client cutoff with its pgTAP
    (18 tests) and `test:database` (166 passed, 5 skipped, as before), the Strava metric
    migration replayed after the staging cutoff (351 tests), and the legacy deletion
    boundary (45 tests and its compatibility test).
  - iOS: the Simulator build.
  - `scripts/app-mirror-check.sh` (35 screens): the Fights list, October Ride, Moving
    time, Fastest 5k, the Strava join preview, New, Feed and Profile match in Night and
    Day. Differences that `develop` has too, because this branch does not touch their
    code: the empty and loading Fights previews, the tab bar icons, the paid character
    Done scroll position, and the By sport number size. The Strava join preview and
    October Ride differ by about 6 pt of spacing.
  - A review of the merge found 2 defects, both fixed: the chart legend spacer now holds
    the widest value of a fastest Fight, and the mirror's Pace chip says Pace, as in Swift.
- **Code (21 Oct 2026, after the review fixes, local only):** these checks passed on a
  local Supabase stack and this Mac.
  - `web`: `npx next typegen`, `npm run typecheck`, `npm test` (605 tests), and
    `npm run build` with the staging Supabase URL.
  - Database, in CI order: `forbid-destructive-sql.py`, `supabase db reset`,
    `supabase db lint` (no errors), `npm run test:legacy-113` before the staging cutoff,
    then the cutoff and pgTAP (22 files, 351 tests), `npm run test:database` (168 tests),
    the deferred client cutoff with its pgTAP (18 tests) and `test:database` (162 passed,
    5 skipped: the service-role Fight updates, as before), and the Strava metric
    migration replayed after the staging cutoff (351 tests). In one closed-access run,
    the admin dashboard test saw a users card change between two reads. It passed 3 of 3
    reruns, so it is a timing flake, not a change in this branch.
  - iOS: the Simulator build, `check_localizations.py`, the Swift contract tests
    against `contracts/fixtures`, and the other native checks in `ios-build.yml`.
    `AppUpdateCheckerTests` and `test_ai_companion_state.py` refuse to run off
    GitHub-hosted macOS, and `fastlane/testflight_test.rb` needs minitest 5 (this Mac
    has 6), so CI must confirm those three.
  - `scripts/app-mirror-check.sh`: the app and the mirror show the same Fights list,
    October Ride, Moving time, Fastest 5k, the Strava invite's join preview and the New
    tab, in Night and Day. Before the fixes the app crashed on New in the preview, so New
    was never compared. The 10K streak flame next to Fights shows only in the mirror, as
    it did before this branch. The New steps and Edit cannot be launched from a
    variable yet, so they were checked against the Swift code.
  - No cloud database, deploy or Strava call was used.
- **Cloud checks:** none yet. Before any deploy, run on the disposable cloud database:
  the two migrations; a byte-for-byte diff of every header-less response (snapshot,
  refresh, joinable, suggested, code lookup, `/provider-uploads/context`) before and
  after the change, with Strava Fights in the seed; the existing `fight-snapshot*.json`
  fixtures in `tests/APIContractTests.swift`; `legacy-client-113.compatibility.ts` with a
  Strava Fight present; `/healthkit/steps` and the legacy NDJSON upload for a member in
  both a Steps and a Strava Fight. Add `me/rivalries`, `profiles/{id}/history`, `feed`,
  `feed/activity` and the admin Metrics tab to the byte diff.
- **Known gap:** `GET /feed` and `/feed/activity` have no client-metrics filter. An account
  in a Strava or distance Fight that also opens build 237 or 238 sees that Fight's posts,
  and a tap opens no Fight. Nothing fails to decode. Fix it before testers start.
- **Live deployment:** none. On 13 Dec 2026, signed out, `GET /api/v1/strava/connection`
  returned 404 on both hosts. `/api/app-release` on 13 Dec: staging latest 1.1.1 (201),
  review and internal 1.3.0 (237); production latest 1.3.0 (238), no review or internal
  build; enforcement off on both. Keep these builds working: 113, 201, 210, 225, 226, 232,
  233, 234, 235, 236, 237 and 238. No installed build sends `fight-metrics`. Read both hosts
  again before each deploy.

**Marc only (about 15 minutes):**

1. In Strava → Settings → Subscription, check that the subscription is active (about
   EUR 60 a year). Strava requires it to create and keep the API app. If it lapses, the
   connection stops for everyone.
2. On a computer, open strava.com/settings/api and create the app. Name: FitFight, never
   with "Strava" in it. Website: `https://fitfight.app`. Authorization Callback Domain:
   `fitfight.app`. Icon: FitFight's. Accepting the API Agreement is a legal act.
3. On the same page, raise the capacity from 1 to 10 athletes.
4. Paste the Client Secret into Vercel as `STRAVA_CLIENT_SECRET`: all environments,
   Sensitive.
5. Send the Client ID in chat. It is a public number and goes in code.
6. Name the testers by FitFight username: up to 9 friends who use Strava, plus 2 backups.
7. Approve the Terms page wording (`fitfight.app/terms`, English and French) before any
   tester connects. Strava's agreement asks for terms that disclaim warranties on its
   behalf. The page is a draft, not legal advice, and names no governing law or operator.
   Also confirm 2 Privacy sentences: what happens if Strava ends FitFight's access (it
   implies deletion), and the consent and data-rights paragraph that names the CNIL.
8. Say yes to a PR and to the merges when you want testers to start.
9. After the staging deploy, connect your own Strava first. If Strava rejects the staging
   address, change the callback domain to `staging.fitfight.app` for the test.
10. Do live checks 4, 5 and 6 below when asked.

**Agent steps:**

1. Generate `STRAVA_TOKEN_ENCRYPTION_KEY` (base64 of 32 random bytes, a different key for
   Production and Preview) and `STRAVA_WEBHOOK_SECRET` (43 random URL-safe characters) in
   Vercel. Never print them. Never rotate the encryption key: a new key disconnects
   everyone. Check that `STRAVA_CLIENT_SECRET` exists without reading it.
2. Commit the Client ID in `web/lib/strava/strava-settings.ts`.
3. Commit Marc's testers in `STRAVA_TESTER_HANDLES`.
4. Before the migrations merge into `develop`, read `pg_policies` names (names only, no
   rows) for `fights` and `fight_members` on staging and production, and record them
   here. Hosted staging may not have `fight_members_update_legacy_invitee`; M2 skips that
   policy when it is missing.
5. Notion: the backlog row moved to Building on 21 Oct 2026.

**Deploy order.**

1. Marc does steps 1 to 5 and says yes to the PR and merges. The agent does steps 1 to 4.
2. Run the cloud checks above.
3. PR into `develop`, merged with Marc's OK. M1 and M2 apply to the staging database on
   that merge. The Steps-only RLS twins change nothing for Steps Fights.
4. `develop` → `preview`, with Marc's OK. The staging host gets the backend, and a 1.4.0
   TestFlight build uploads. Tell Marc it is coming. With the Client ID committed, the
   next hourly tick creates Strava's push subscription for staging. Marc connects, then
   the live checks run.
5. Testers join through Friends Beta. The TestFlight notes in
   [review notes](app-store/review-notes.md#testflight-friends-beta-notes-for-the-strava-test)
   describe the test.
6. The next production release Marc ships carries the migrations, the backend and the
   Privacy and Terms pages, with production `connect: "off"`, `friendDisplay: false` and
   `webhook: false`. Production applies migrations only after `preview` merges into
   `main`. Read `/api/app-release` first.
7. Tester phase, 2 to 3 weeks, then the Strava review below.
8. If Strava says yes: merge staging `webhook: false` first, then production
   `webhook: true`, `connect: "everyone"` and `friendDisplay: true`, in an App Store
   version whose review notes and App Privacy describe Strava
   ([privacy compliance](app-store/privacy-compliance.md#strava-connection-prepared-21-oct-2026)),
   with `AFTER_APPROVAL` verified. Staging then relies on the daily relist.
9. If Strava says no: the switch hotfix the same day
   ([backend](backend.md#the-switch-and-its-hotfix-path)). If Strava then ends FitFight's
   access, or Marc winds the connection down, Strava's terms require deleting Strava data;
   any deletion waits for Marc's decision in that chat.

**What the testers prove:** one finished Fight of each kind; a ride deleted on Strava stops
counting; a tester who disconnects sees the Disconnected state and keeps their data; a
tester who removes FitFight inside Strava gets the same; the switch drill works on a
throwaway Vercel preview.

**Live checks with the first connection.** Scripts print only booleans, counts, status
codes or key names. Marc does anything on strava.com. Record each result here.

1. Does callback domain `fitfight.app` accept `https://staging.fitfight.app/api/strava/callback`? (agent: redirect status)
2. Do webhook requests carry a signature header? (agent: header names)
3. What do a refused refresh and a 429 return? The code expects a 400 or 401 whose `errors` name `field: refresh_token` or `resource: RefreshToken` (`code` or `AuthorizationCode` for a code exchange), and finds a full app by the words "limit of connected athletes". (agent: status and key names)
4. Does the token scope reflect boxes Marc unticks on Strava's sign-in page? (Marc unticks one; the script prints whether the scopes match)
5. **Gate:** Marc hides calories and pace on one test activity in Strava. The script prints which keys are present for that activity id. The code reads Strava's undocumented `stats_visibility` entries with visibility `only_me`, and stores them as `calories` and `pace`. If no key or flag marks them hidden, `STRAVA_HIDDEN_STAT_METRICS_ENABLED` stays false.
6. How fast does the 10-athlete counter drop after a revoke? (Marc reads strava.com/settings/api)
7. Does `/athlete/activities` with `after` return ascending ids? (script: boolean)
8. Which `api-v3` host spelling is right before Jan 2027? (Strava docs only; recheck in Dec 2026)
9. On the first in-app disconnect, does `POST https://www.strava.com/oauth/deauthorize` answer 200, and 401 once FitFight is already removed? The code treats 401 as already revoked. (agent: status codes)

**The Strava review submission.**

- **When:** with 10 athletes connected. Strava denies applications that have not reached
  that threshold.
- **Who:** an agent prepares every answer and the screenshots. Marc pastes them, ticks the
  three compliance boxes (legal statements) and presses Submit, about 10 minutes.
- **Form:** app name FitFight and its Client ID; no other apps; 10 current users, 999
  intended; support `https://fitfight.app/support`.
- **Screenshots** of every place Strava data shows, from the real app with the sample
  people (Alex, Leo, Nina, Sam, Theo), never testers' data:
  1. Connectors row
  2. Strava sheet, not connected
  3. Strava sheet, connected
  4. Your activities with reasons and devices
  5. Disconnect confirmation and the Disconnected state
  6. What counts? picker
  7. Sport picker
  8. Review page with the consent sentence
  9. Invite with the consent sentence
  10. Invite while not connected
  11. Fight header and standings with the Garmin line and Powered by Strava
  12. Every chart style
  13. Your counted rides
  14. Details with Stop sharing, and a Not sharing row
  15. Finished Fight
  16. A number removed after the result, and a Disconnected row
  17. Fights list card
  18. Notifications with no numbers
  19. Sharing off on October Ride: own-only view, Hidden rows, No winner, Restart on
      Apple Health (only ride, run, walk and swim Fights have it)
  20. Web list and Fight page
  21. Admin "Strava spots used, of 10" card
  22. Privacy and Terms sections
- **Description:**

> FitFight is an iPhone app for private challenges ("Fights") among small groups of friends, usually 2 to 8 people, lasting 3 days to a month. A member who connects Strava can count their own Strava activities in a Fight, for example total ride distance for one week. Fights that count Strava are joined only by username invitation: there is no public listing, code or link.
>
> What we ask you to approve. In such a Fight, each member's single Fight total, daily progress and place are shown to the other members who joined that Fight. A total is shown only after its owner taps "Share and join" under a sentence saying exactly this (Policy §5.13), and "Stop sharing" withdraws it at any time. Members never see each other's activities, titles, routes or maps. Only activities the athlete shares with Everyone or Followers count. We have read §2.3. Policy §6.1 limits display to the athlete's own data "unless your Developer Application has an athlete capacity of 9,999 or less"; FitFight asks for 999 athletes. Please confirm this falls within §6.1, or tell us what to change. During the 10-athlete test, testers who tapped Share saw each other's Fight totals. If you do not approve, a switch already in our code (screenshot 19) shows each athlete only their own Strava numbers.
>
> What we store, and for how long. FitFight keeps what it copies from Strava for as long as the athlete keeps a FitFight account. We know this differs from §6.2 (seven-day cache), §5.5 and §7.4, so we state it plainly and ask what you require. For each connected athlete we store: profile, stats, zones, clubs, gear, the route and starred-segment lists, a summary of every activity, and full detail, zones and streams for the 7 days before connecting and for activities inside a live Fight. We re-list each athlete's activities daily. An activity deleted on Strava stops counting within minutes and is marked removed; an activity switched to Only You stops counting. Webhooks handle deletions and deauthorization within minutes. Disconnecting in FitFight revokes the token; disconnecting either way stops all reading and takes the athlete out of live Fights. The copied data stays until the athlete deletes their FitFight account, which deletes it. The connect screen says this before the athlete authorizes. Scopes: read, read_all, profile:read_all and activity:read_all, so athletes see all their own activities in FitFight. Only You activities never count and are never shown to others. No GPS, maps, polylines or home location are stored, and no other athletes' kudos or comments. Tokens are encrypted. No AI, analytics, advertising or charging involves Strava data. Garmin attribution and Strava brand assets are used as required. Privacy: fitfight.app/privacy#strava. Terms: fitfight.app/terms.

- **After Marc submits:** watch for mail from developers@strava.com. Strava says 7 to 10
  business days; other developers report weeks to months. Approvals seen in 2026 landed at
  999 athletes.

**Risks.**

- **Strava refuses. This is likely.** §2.3 shows a user's Strava data "only to that user",
  with no consent exception. The §6.1 capacity sentence is the one opening. Keeping every
  row also differs from §6.2, §5.5 and §7.4, and the review text says so.
- **Strava calls it competing** (§5.2), because Group Challenges are a paid Strava product.
- **Strava cuts access during the test**, because sharing is on before approval. Every
  sync fails at once and the admin card shows it. Turn the switch off. Production never
  showed any of it.
- **Account deletion does not revoke at Strava.** The athlete keeps one of the 10 spots
  until they remove FitFight in Strava's settings, and a new tester can get
  `409 strava_full` meanwhile.
- **Cheating:** typed-in, flagged, duplicate, e-bike and under-10-minute activities are
  handled, and each person sees why an activity was left out. A car trip logged as a ride
  still counts.
- **Strava's 2027 API host change** is one line in `strava-settings.ts`. Recheck in Dec 2026.

---

## FitFight runs its own AI workflows, prepared 20 Oct 2026

Marc asked to leave Blend because it is slow: on staging (12 to 17 Oct) Blend took a median
44 s for a prompt check that OpenRouter answers in 2 to 3 s, 130 s for a portrait and 134 s for
a fitness set. See [AI workflows](ai-workflows.md).

**Code:** all seven Blend workflows are now functions in `web/lib/ai/workflows.ts`, run by the
Vercel Workflow SDK, with every prompt copied word for word (`prompts.ts`, checked against the
versions Blend published, read from Blend's database on 21 Oct). Text goes through OpenRouter.
Sunburst drawings run on Blend's five Azure regions with their per-minute limits, paid with
Azure credits, and go to OpenRouter only when every region is full or down. Every model call
writes a row to the new `private.ai_steps` (time, first token, tokens, cost, model, input, output).
Drawings go to the new public `ai-images` bucket. `/api/v1/ai/runs` and its contract are
unchanged; old Blend runs still finish through Blend. The admin dashboard has a new **AI**
section (iPhone, web and mirror): spend, success, times, wait, cost per character, four charts
and four tables. The iPhone change is the `usd` unit only; older builds show dollars without
the sign. Migration `20261020120000_ai_steps.sql` adds the table, bucket and new allowed
picture hosts.

**Checked on this Mac, 20 Oct:** typecheck, 116 unit tests, `next build` (7 workflows compiled),
the iPhone Simulator build, the migration, schema lint and pgTAP (333) on a disposable local
database, and the database tests (44 local failures, the same tests that fail on `develop`
locally, 45 there; all of them pass once the local API port clash is avoided, except one
HealthKit date test near midnight). Live runs of all seven workflows on the local database:
prompt check 4.3 s, names and lines 17 s, portrait 42 s, fitness set 42 s (five drawings at
once), group photo 47 s, trail image 53 s (check passed), race start 61 s (check missed two
featured runners, so the cron would retry), all logged with cost. Local drawing links are refused
by the picture checks, as expected, so those requests released their credit.

**Contract:** `/api/v1/ai/runs` requests and answers are unchanged, so every installed build works;
Blend runs started before the deploy still finish on Blend. The admin dashboard adds the `ai`
section and the `usd` unit (`contracts/openapi.yaml`); older builds decode both as strings and
show dollars without the sign. **Order:** the migration first (the old checks refuse FitFight
picture links, so a backend without it would fail to settle completed drawings), then the
backend.

**Not done:** not deployed, not merged. Staging needs the migration, the secret
`AI_WORKFLOWS_OPENROUTER_API_KEY` and the five `AZURE_IMAGE_*_API_KEY` secrets are in Vercel
for Development and Preview (21 Oct), and staging still needs a real paid character end to end.
Production needs the same six secrets before `main` ships this; do not use `OPENROUTER_API_KEY`
there, it turns the paused daily statuses back on.

**Review fixes, 31 Oct:** drawing and upload now use separate durable steps. A storage retry
reuses the saved bytes, and the model charge is logged before upload. Streamed OpenRouter
400/403 errors stop immediately, while 408/429 and server errors remain retryable. Fight-image
timings require a successful final runner count, so partial runs do not lower the median.
The app/API contracts and migration are unchanged by these fixes.

**Checks for these fixes:** typecheck, all 573 unit tests and `git diff --check` passed in
this workspace. The image regressions use the real Workflow compiler with a mocked scheduler
and services. Before the fix, each storage scenario called the model twice. All four now call
it once. Eleven text tests cover streamed and HTTP errors with mocked provider responses.
The dashboard database regression is prepared for cloud CI, but was not run here because
it requires the disposable CI database. Hosted Workflow persistence and live deployment remain unverified.

**Review fixes, 1 Nov:** app workflows now carry their reserved request ID into every model log.
The prepared `ai_steps` migration links those logs to the request with account-deletion cascade.
The foreign key also rejects logs from workflows that finish after their owner deletes the account.
Normal retention stays unlimited. Fight-image timings now require a saved `ready` image for the
same run ID. Rejected counts, unreadable answers and unjudged runs stay in counts but not successful-run timings.

**Contract and order:** `/api/v1/ai/runs`, account deletion and dashboard response shapes remain unchanged.
The request ID is internal workflow input, supplied by the backend. Old Blend runs still use their existing inputs.
The unshipped migration changed in place. Apply it before the backend, as above. No new native build is required.

**Checks:** 16 request/log ownership assertions failed before the fix. All 64 targeted checks now pass.
The full suite passed all 573 unit tests, typecheck, the destructive-SQL guard and whitespace checks.
Database regressions cover account deletion before run-handle persistence, late callbacks, other-account isolation,
rejected and unreadable counts, unjudged runs and a successful retry. They await the disposable cloud CI database,
which this workspace cannot start. No hosted database, deployment or supported installed build was tested for these fixes.

---

## User feedback from @rad: pose, Feed composer, new companion, prepared 30 Oct 2026

From the production Feedback tab (@rad, build 234, 19-26 Oct).

- **Pose on Profile** ("Animal not syncing", 26 Oct): Fights shows your companion in the pose today's steps reached, but the Profile header showed the saved picture. For a custom character that is always the Resting pose (armchair, coffee), so 18K steps showed the couch. The custom poses now load in `ContentView` into `CompanionStore.fitnessImages` (a failed load tries again every 30 seconds), and the Profile header avatar (`CompanionAvatar(effort:)`) uses the same pose as Fights, stock animals too. What friends see (`companion_image_url`, Resting) is unchanged.
- **Feed composer** ("Feed posting", 22 Oct): Choose no longer ticks every fight; it keeps what started ticked (nothing from Feed, the fight from a fight's Feed). Fights that are over leave the list and Everyone: only live fights, a recurring series between rounds, and the fight the post starts in.
- **New companion** ("Animal generation special", 19 Oct; "Wording Change", 22 Oct): Create another shows on every step of a paid character (drawing, portrait pick, poses, problem), not only when finished. The old one stays on Yours and keeps drawing. The second step is now "Pick from our suggestions" ("Choisis parmi nos suggestions").

**Not done:** hiding an unwanted custom character (needs a server column and route), changing a post's fights after posting and tagging people (API change, feature), an Add people button on the fight screen (new UI, mirror proposal first). "Character display bug" (22 Oct, an old uploaded photo on Fights) is handled by open PR #427.

**Contract:** none. App and mirror only; no API, database or migration change.

---

## Dashboard: Fights first, values under the finger, fight days, Day/Week/Month pages, prepared 20 Oct 2026

Marc (build 223, then 18 Oct): many charts let you slide but show no number;
the dashed average needs a readable value, as a small badge; the Dashboard
should lead with fights; keep Sports. From the proposals he picked the win rate
ring (thin gaps), History's place squares and the rival cards.

**Code (native only):**

- Profile -> Dashboard opens on **Fights** (tabs: Fights, Steps, Sports, Admin).
  Fights: the win rate in a ring split into won, drew and lost, with the three
  counts beside it; your place in your last 10 fights as the same squares as a
  fight's History (`FFPlaceSquare`), each opening the same round summary
  (`RoundSummarySheet`) when the fight is loaded; your run and best win run;
  Friends head to head: one card per rival (companion, score, who leads, a
  won/drew/lost bar) from `/me/rivalries`, opening their profile, sorted A to Z by
  handle, or by most fights, oldest or newest friends, with the Fights tab's Sort by
  link and drawer (now shared as `FFSortButton` and `.ffSortSheet`); then history.
- Steps: the dashed line's value ("Avg 8,771") sits in a small solid badge on the
  line; the first date and Today sit under the bars; today reads "Today so far".
  The top card compares the last 15 finished days with the 15 before. Averages
  skip days without Steps, as on Profile. Days that overlap a fight from your
  history are bright, the rest dimmed, with a "Fight day" tag and a Fight days vs
  other days card. Average by weekday uses the last 8 weeks without today, and
  you can slide on it.
- Weeks and months (Steps) or a tap on any sport opens a page with Day (31
  days), Week (26 weeks) and Month (12 months) bars from a year of Apple
  Health, a labelled average, and Average, Best and Total.
- Fight screen: on Line, Histogram and Pace the day and everyone's number read
  above the chart instead of below it.
- Empty Steps state has a Connect Apple Health button. Sport totals say "min".
- Companion preview history: three-day fights with a free day between, so the
  preview has fight days; the newest is the finished Coffee is on you fight, so its
  square opens a summary. One 1.3.0 release note in English and French.

**Mirror:** `app.html` has the same Dashboard, the chart page and the new preview
history (data version 3). The `dashboard-fights` options are gone now that Marc
picked: the winner is plain mirror code.

**Contract:** additive. `GET /api/v1/me/rivalries` rows gain `friends_since`
(when the friendship was accepted, null when not friends), in `contracts/openapi.yaml`.
Older builds ignore it; a build with this change reads a missing field as null, so
on an older server the friendship sorts fall back to A to Z. No database change.
Order: deploy the backend, then ship the app. Fight days come from the first page
of `/profiles/{id}/history`.

**Verification (local, 20 Oct):** web typecheck and all 550 unit tests passed; the
rivalries database test was updated but not run (needs a database). Generic Simulator build (Xcode 27) succeeded
with no warnings in the changed files. Localization, fight chart, profile
refresh and native API boundary checks passed. The mirror screens were rendered
in headless Chrome. Not checked: the app in the Simulator (this Mac has no
Simulator runtime installed since 18 Oct) and a device with real Apple Health data.

## Marketing version 1.4.0, 13 Dec 2026

Apple released 1.3.0 (238) on 3 Nov 2026; production `/api/app-release` shows it as
`latest`. That closed the 1.3.0 train, so a 1.3.0 upload would fail with 90186. On the
Strava branch, `MARKETING_VERSION`, the TestFlight, App Store and release-tools workflows,
`AGENTS.md`, `shipping.md`, the mirror and the two Strava release notes say 1.4.0.

## Marketing version 1.3.0, 20 Oct 2026

Apple approved and released 1.2.1 (234) on 19 Oct 2026; production `/api/app-release`
shows it as `latest`. That closed the 1.2.1 train: the staging TestFlight upload for #434
(`preview` `6f9304b`, build 235) failed with "Invalid Pre-Release Train. The train version
'1.2.1' is closed for new build submissions" (90186). By Marc's rule the next version is
**1.3.0**: `MARKETING_VERSION`, the TestFlight, App Store and release-tools workflows,
`AGENTS.md`, `shipping.md` and the mirror say 1.3.0. Nothing players see changed since
1.2.1, so the required 1.3.0 release note says so (English and French); replace it when
1.3.0 gets real changes.

The first 1.3.0 upload (`preview` `88274c6`) stopped before building: the release-availability
step crashed on a build that App Store Connect returned without beta detail (`undefined method
external_build_state for nil`, `Fastfile` 196), first seen after 1.2.1 was released. Such a
build is now treated as in no TestFlight state; `fastlane/testflight_test.rb` covers it.

Also seen on 19 Oct: TestFlight installs the highest build by default, so Marc got the
App Store build 1.2.1 (234, `prod`) instead of staging 233 ("App Store" strip). A staging
1.3.0 build is higher and fixes that.

---

## Admin dashboard tables on iPhone and web, prepared 19 Oct 2026

Marc saw no table on the iPhone Users tab: #431 built it on the web only. He wants every admin
dashboard feature on both, always (now a hard rule in `AGENTS.md`), and the dashboard fully
server-driven so it needs no TestFlight build.

**Code:** tables are now server-defined like sections, cards and charts: the dashboard payload
has `tables`, and "Show more" reads `GET /api/v1/admin/table`. The iPhone dashboard
(`AdminTableCard`) and the web page (`TableCard`) draw any table: a fixed first column and
scrolling columns. **Newest users** is the first table. `GET /api/v1/admin/users` (from #431,
used only by the web page, never on `main`) is replaced by `/admin/table`. The mirror shows the
table on the Users tab (map: "Users tab: newest users table"). No release note (admin only).
See [backend](backend.md#admin-dashboard-tables-prepared-19-oct-2026).

**Contract:** additive for installed apps: `tables` is a new optional field that builds before
this one ignore. `/admin/users` had no app client. `contracts/fixtures/admin-dashboard.json`
has a table, and `tests/APIContractTests.swift` decodes it.

**Verification (local, 19 Oct):** web typecheck passed; the dashboard integration test passed on
a migrated Postgres 17 copy, including the table's first page, its cells in Paris time, and the
next pages. The mirror table rendered in Chrome: 10 rows, the fixed handle, then 30. Swift was
not compiled here; the simulator build and contract tests run in CI.

---

## Home page: WHOOP, paid extras and closing art, prepared 19 Oct 2026

Marc asked on 19 Oct 2026 for the home page to say FitFight has WHOOP too, to stop
calling the companions "coming later", and to replace the tennis picture under "Your
friends are already walking."

- **Copy (English and French):** the hero line reads Free · iPhone · Apple Health ·
  WHOOP, and the pricing list says "Apple Health and WHOOP sync". The card of paid extras
  is titled "Optional extras" / "En option", and the FAQ cost answer calls Specials and custom
  companions optional purchases. A new FAQ, "Does it work with WHOOP?", says that WHOOP
  connects for sleep, recovery, strain and workouts and that Fight steps still come from Apple Health.
- **Art:** the closing card shows `friends-running.webp`: Rabbit, Turtle, Fox and Badger
  jogging on a trail, transparent, 786 x 404. It is the approved "FitFight Group
  Vignette" Blend image `stb-s04-classic-race`, copied unchanged from
  `docs/design/source/kit/fight-group-image-proposals.html`. The edge-fade mask that hid the
  old opaque picture's box is removed. `tennis-night.webp` is removed. Marc found the
  `raceNight.png` art ugly, and its background was black, not transparent.
- **FAQ text:** the WHOOP answer names the screens in words. Nunito has no `→` glyph,
  so the browser drew the arrows from another font, smaller and lower than the text.
- **Live:** nothing deployed. Production gets it when `preview` merges to `main`. The
  App Store version with WHOOP is 1.2.1, still in review. 1.1.3 has no WHOOP.

---

## Sample fight names and home page line, prepared 19 Oct 2026

Marc asked on 19 Oct 2026 to rename the sample fight Eat it and to reword the home page
line that said "get" twice.

- **Names:** Eat it is now Roommate Rumble (Duel de colocs in French). A fourth live fight,
  Office Showdown (Le match du bureau), joins: Alex, Sam and Theo, 2 weeks, 4 days left,
  Alex 430 steps behind Sam, loser brings donuts on Friday.
- **Home page line:** "Choose a length, set the stakes, then start walking." French:
  "Choisissez une durée, fixez l’enjeu, puis mettez-vous en marche."
- **Where:** `web/components/landing/landing-copy.ts`, `FitFight/CompanionPreview.swift`
  (debug simulator only, so no release note) and the mirror. The next Screenshots run
  captures the App Store set with the new names. App Store Connect still has the 1.2.0 set
  until a new set is uploaded with the next App Store version.

---

## Admin Users table and referral stats, prepared 19 Oct 2026

Marc asked on 19 Oct 2026 for a table of the latest users on the admin dashboard's Users tab,
and for stats on whether people refer their friends.

**Code:** the web admin page (`/app/admin`), Users tab, has a **Newest users** table: 10 rows on
load, then **Show 20 more**. Columns: Handle (sticky while the others scroll sideways), Name,
Email, Joined, Friends, Everybody fight, Fights, Referred by, Referrals, Apple Health, Last sync,
App, Notifications, Sign-in, Time zone. Hovering a header explains its rule. It reads the new
`GET /api/v1/admin/users` (replaced the same day by [server-defined tables](backend.md#admin-dashboard-tables-prepared-19-oct-2026)). The
Users tab also has three referral tiles, in the app and on the web: **Monthly referrers**
(people whose link brought a signup in the last 30 days), **Users who referred someone** (share
of all users, now vs 7 days ago) and **Onboarding by referral, all users** (referred vs other
users: picked a username, connected Apple Health, joined a fight, referred someone; groups under
5 left out). No release note (admin only). This first version was web only; see the entry above.

**Contract:** additive. One new admin route and three new dashboard tiles; the dashboard's shape,
ids, kinds and units are unchanged, and the iPhone app draws new tiles without an update. The
dashboard route's Production / Staging code moved into `openAdminDatabase`, unchanged.

**Database:** migration `20261019120000_account_auth` adds the view `private.account_auth` (no
table, no data copied) and grants it to `fitfight_analytics` where that role exists (production).
Staging gets it with the `develop` merge. Production gets it only with a `main` release; until
then the Production table shows every column except Email and Sign-in, with a note.

**Verification (local, 19 Oct):** web typecheck and all 550 unit tests passed. On a scratch
Postgres 17 with Supabase stubs and all 78 migrations, the 21 database-only integration files
passed (83 tests), including a new test for the table (rules, order, paging, and the no-view
path). A role without `auth` access read emails through the view and was refused `auth.users`.
`next dev` with recorded API answers showed the table at 402 and 1280 px wide: 10, 30, then 35
rows, the sticky handle, and no page-wide sideways scroll.

**Live deployment:** #431 merged into `develop` and #432 into `preview` on 19 Oct; `preview` deployed.

---

## Website Steps total matches the admin, prepared 19 Oct 2026

On 19 Oct 2026 Marc saw 10.6M Steps recorded on fitfight.app and 12.4M in the admin
All-time steps card.

- **Cause:** the home page summed `public.step_days`. Since the activity pipeline (#306,
  23 Sep), new builds write `step_days` only for days inside an open Fight, so most days
  were missing.
- **Code:** `readCachedTotalSteps` now sums the admin's `stepHistory`, now shared: complete
  Apple Health days from each person's signup day to yesterday in Paris, with the Fight
  fallback for 1.1.2 (210). The hourly cache is unchanged. No API, database, app or release
  setting changed.
- **Verification (local):** web typecheck and 550 unit tests passed. The new query gave the
  expected total on a local Postgres 16 with a small fake schema. The Database workflow
  (migrated schema, `npm run build` prerenders `/`) has not run on it. Not deployed.

---

## App Store 1.2.1 submitted for review, 19 Oct 2026

Marc asked on 19 Oct 2026 to merge `develop` → `preview` → `main` and submit the new App
Store version as **1.2.1**, with full control. The code is the 1.2.0 (232) release plus
`develop`'s documentation commits; only the marketing version changed.

- **Version:** `MARKETING_VERSION`, the TestFlight, App Store and release-tools workflows,
  every Versions row since 1.1.3 and the mirror say 1.2.1 (#424).
- **Merges:** #424 into `develop`; `develop` → `preview` (`677f60e`); #425 `preview` → `main`
  (`06cce99`). No migration or backend change.
- **Builds:** TestFlight 1.2.1 (233, staging) and App Store candidate 1.2.1 (234, `prod`).
- **App Store Connect:** `scripts/app-store-release-audit.rb rename 1.2.0` cancelled the
  1.2.0 (232) review submission and renamed that same version to 1.2.1, so the listing,
  What's new, review notes, screenshots and `AFTER_APPROVAL` carried over. `submit 234`
  selected build 234 and submitted it: `WAITING_FOR_REVIEW` on 19 Oct at about 00:30 UTC.
  The release-tools workflow is back to a read-only audit.
- **Release endpoint:** `testflight-latest/releases.json` admits prod review 1.2.1 (234),
  latest stays 1.1.3 (226).
- **App Privacy:** checked in App Store Connect on 19 Oct: 14 data types including Product
  Interaction and Purchase History, published 14 Oct. Unchanged.

---

## App Store 1.2.0 submitted for review, 18 Oct 2026

Marc asked on 18 Oct 2026 to merge everything on `preview` into `main` and submit the
next App Store version right away. He said 1.2.1; the version is 1.2.0 because 1.1.3 (226)
is the live version, no 1.2.0 was ever on the App Store, and his rule is 1.1.3, 1.2.0, 1.3.0.

- **Production:** PR #423 merged (`b735a82`), `preview` plus #346. Supabase applied
  `20261014140000` to `20261018120000` (the management API lists all 13), then Vercel
  deployed. `/api/health` ok, privacy and support 200, the privacy page has the WHOOP section.
- **Build:** the App Store candidate workflow uploaded 1.2.0 (232), registered as `prod`.
- **App Store Connect:** version 1.2.0 with the listing in `app-store/metadata.md` (English
  and French), What's new extended with the 16 to 18 Oct work, the 1.2.0 review notes
  (3,988 characters), the `2026-10-16` screenshots and `AFTER_APPROVAL`. Submitted on 18 Oct
  at about 23:25 UTC: `WAITING_FOR_REVIEW`. Both In-App Purchases were already approved
  with 1.1.3, so the submission holds only the version.
- **Release endpoint:** production `/api/app-release` shows latest 1.1.3 (226) and review
  1.2.0 (232), so App Review can buy in Sandbox on production.
- **App Privacy:** unchanged. It was published on 14 Oct with Product Interaction, User ID
  for Analytics and Purchase History; WHOOP data fits the declared Health type, which
  matches `PrivacyInfo.xcprivacy`.
- **Until people install 1.2.0, 1.1.3 users:** get friend-round pushes that open "That fight
  isn't on your list", see friends-only posts labeled Public, and count friend rounds in
  profile records. Fight group pictures start generating for active production fights
  (about $0.12 to $0.17 each, capped at 1,000 a week).

---

## WHOOP connection, prepared 18 Oct 2026

Marc approved it on 18 Oct 2026 (Notion backlog row "WHOOP connection: pull all WHOOP
API data (steps stay on Apple Health)", now Building).

**What exists: deployed on staging and production** (production since the 1.2.0 release merge,
#423, 18 Oct 2026; signed out, `GET /api/v1/whoop/connection` returned 401 on both hosts on
21 Oct 2026). Profile → Settings → Connectors → WHOOP → Connect opens WHOOP
sign-in; the row says "By connecting, you agree to our Privacy Policy." The server pulls
everything the WHOOP API offers (cycles, recovery, sleep, workouts, body measurements,
WHOOP user ID): the full history at connect, then every hour and whenever WHOOP sends a
webhook. Records stay raw in `private.activity_raw` (provider `whoop`) and are not cleaned
into `activity_metrics` yet. Fight Steps still come only from Apple Health; WHOOP-based
Fights and other WHOOP UI wait for the backlog. The English and French Privacy Policy
have a WHOOP section, effective 18 Oct 2026. Routes, table and sync model:
[backend](backend.md#whoop-connection-prepared-18-oct-2026).

**Before it works:**
- Done 18 Oct 2026: `WHOOP_CLIENT_SECRET` is in Vercel Production, Preview and
  Development (Marc), and `WHOOP_TOKEN_ENCRYPTION_KEY` in Production and Preview (a
  different random key each, added by the agent; never printed).
- The migration (`private.whoop_connections`) applies before the backend deploys, and the
  backend and Privacy Policy deploy before the app ships.
- Staging's hourly sync runs from the GitHub Actions workflow only once that workflow
  reaches `main` (scheduled workflows run from the default branch). Until then, WHOOP
  webhooks trigger staging syncs.
- The WHOOP app is in the sandbox tier: up to 10 WHOOP members until WHOOP approves a
  higher tier.
- The admin dashboard's **Metrics** tab shows every raw record type and cleaned metric
  per source, plus live WHOOP connections.

---

## Web app Staging / Production switch, prepared 18 Oct 2026

Marc asked to see production's Feedback, Feed and Profile from the staging web
app, signed in automatically, Production by default, admins only.

**Code:** the sidebar of `/app` on a staging (or local) server has a Database
switch, Staging or Production, only for the accounts in
`productionAccountByStagingAccount` (`web/lib/types/admin/fitfight-admin.ts`):
Marc's staging account `87434630…` opens his production account `854ed9b9…`.
Account IDs, not usernames, because a username can change hands; rad is not
listed until his two IDs are added. Production is always the default: the
admin's first visit marks the browser, and every visit opens Production;
picking Staging lasts for that tab. In Production the browser keeps its staging
login and trades it for a production one: `POST /api/v1/admin/production-sign-in`
checks the staging login, looks up its production account in that list and
returns a one-time magic-link token for it (nothing is emailed, no account is
created). Every screen then calls production's own API through a
same-origin rewrite, `/api/production/v1/*` to `https://fitfight.app/api/v1/*`
(`web/next.config.ts`), so production code checks the production login and
reads and writes its own database. Anything done in Production is real
production data. Anyone else gets 403 and stays on Staging. The route answers
only `next dev` on localhost (`isLocalDevRequest`), even if the key ever reaches
a deployed server, and needs `PRODUCTION_SUPABASE_SECRET_KEY` (see Setup). A production server shows no
switch. No release note (admin only, web only).

**Setup:** the key is production's existing secret key; nothing new is created.
Vercel keeps production's `SUPABASE_SECRET_KEY` Sensitive, so `vercel env pull`
returns it empty; `supabase projects api-keys --project-ref pvqntpteehdvhqyctwum
--reveal` reads it. It lives only in `web/.env.local` as
`PRODUCTION_SUPABASE_SECRET_KEY` (done 18 Oct in the provo-v2 workspace). Marc
chose on 18 Oct not to add it to Vercel, so the switch works from `next dev`
only. On staging.fitfight.app, Production shows a card explaining that (503)
with Back to Staging; the Admin page still reads production there through its
read-only connection.

**Pictures:** the web app's avatars for the 12 original animals (badger, bear,
boar, dog, fox, goat, otter, rabbit, raccoon, red panda, sloth, turtle) were
removed from `web/public/landing` in #387, so people wearing them showed
initials on staging too. They are back as 128 px WebP copies of the app's
avatar art.

**Contract:** none changed. No database, migration or iPhone change; one new
admin route.

**Version skew:** the staging web app is newer than production's API (`main`,
14 Oct). The web app now accepts the snapshot's `hosted` and a post's
`to_friends` as absent (older responses), so Fights, Feed, Feedback and Profile
load in Production. Username search and friend suggestions on New fight fail
there until the next `preview` to `main` release (routes not on `main`).

**Verification (local, 18 Oct):** web typecheck and all 549 unit tests pass. On
`next dev`: the switch shows for Marc's account, which opens on Production with
no saved choice, Back to Staging sticks, the rewrite reaches production (`/me`
answers production's 401), and with a dummy key the route passes the staging
login and account check and is refused by production ("Invalid API key"). The
route answers 401 without a login or with a bad one. With the real key, a fresh
`next dev` opens Production signed in as Marc's production `@marc` with no
sign-in screen: Fights (10 live), Feed and Feedback (9 open posts) load, with
every avatar. Staging in one tab, a new tab opens Production.

---

## Feed photo picker and named evening summary, prepared 17 Oct 2026

From production feedback. @rad (13 Oct, build 210): adding a photo to a Feed post "doesn't
work", then worked. Production had no upload row for the failed try, so it never left the
phone: the composer opened the library only after its "Add media" dialog closed, behind a
450 ms wait, and that sometimes showed nothing. @marc (19 Sep): "Fighter posted in the feed"
did not say who or where.

**App:** "Photo or video" is now a Menu (Take Photo, Photo Library). Menu actions run after
the menu has closed, so they set the existing `.photosPicker` and camera cover directly, as
Apple recommends; without a camera the button opens the library directly. The dialog, the
wait and the "Add media" string are gone. Mirror updated; its shared menu now opens to the
right of a left-side button instead of running off the screen.

**Backend:** the evening summary names the posters and the fight: "@a and 2 others posted in
Weekend Warriors." (several fights: "in 3 fights"), French too. It used to say "N new posts in
your fights." Single-post pushes already named both since #300.

**Contract:** no API, schema or migration change; only push text changes.
**Deployment order:** backend and app are independent.

**Verification (local, 17 Oct, on develop at 27871a51):** web typecheck clean, 546 of 546
unit tests, localization check, Simulator compile (no Simulator runtime on this Mac, so the
picker was not tapped). `test:database` on a private disposable Supabase: notification
controls 2 of 2; whole suite 140 of 144, the 4 failures unrelated (three
`complete_through cannot be in the future` clock checks, one realtime test with realtime not
started). Not deployed.

---

## User feedback: username search, required title, longer loser action, Feed count, prepared 17 Oct 2026

From the production Feedback tab (@fabi and @claire). Marc picked option B in
`docs/design/source/kit/feed-unread-proposals.html`.

**App:**
- The Feed tab shows an Ember count (1-9, then 9+) of posts by other people newer than
  the last time you opened Feed on this phone. It checks the newest feed page (10 posts)
  when the app comes to the foreground, after the in-app alerts load, and clears when you open or leave Feed. The first
  launch of this build starts counting from then, so nobody sees old posts as new. The
  time is kept per account on the phone only; no server change.
- New fight and Edit fight, People step: matching usernames show under the box as you
  type (from 2 characters, after a 150 ms pause, at most 8, people already added hidden).
  Typing more narrows the last results on the phone at once, and skips the server when
  that list was under 8. Tap one to add it. With no match it says "No one has the
  username @x.". Add refuses a username the search didn't find: tapped early, it waits
  for the answer; if the search can't load, Add works as before and saving the fight
  still rejects unknown usernames. Your own username keeps "Add someone else's username.".
- The loser action takes 240 characters (was 120). Title and loser action boxes start
  as one line and grow up to 6 lines as you type; Return still moves on or closes the
  keyboard. The web app's New fight uses a growing text area for the loser action.
- A fight needs a title now (Marc, 17 Oct); the loser action stays optional. New fight's
  Next on the title step and Start, and the web app's Start, stay off until a title is
  typed. Edit fight asks for one before Save when the fight has none; a friend round keeps
  its name. The fight name is the title, so it never takes the loser action's 240. The
  home page demo asks for a title too.

**Contract (additive, `/api/v1`):** new `GET /profiles/search?q=` (signed in; `q` is a
username prefix, 2-30 of `a-z 0-9 _`, a leading `@` is ignored) returns
`{ people: [{ user_id, handle, display_name, companion_id, avatar_url }] }`: never the
caller, deleted accounts, or anyone either side blocked; exact match first. Unlike the
exact lookup it has no hourly cap. Create and update accept `actionText` up to 240
characters; older apps still stop at 120. `name` stays optional, so older apps can still
create a fight without a title; the server names it after their loser action (120 at
most). No migration. Deploy the backend before distributing the app; on an older backend
the search fails quietly and Add behaves as before.

**Checks:** web typecheck and `npm test` pass (549 tests); the search SQL ran read-only
on staging; simulator build succeeded; localization check passed. Typecheck, `npm test`,
the localization checks, and the simulator build were rerun after the required title.
Not yet seen on a device.

---

## Friends screen: Add friends button, History, weekly rounds, prepared 17 Oct 2026

Marc picked option B from `docs/design/source/kit/friends-group-add-proposals.html` and asked
that past friend rounds live in each fight's History instead of a "Last month" section, and
that a friend fight can be switched from a month to 7 days.

**App:** the Friends screen shows requests, then one card per friend (headed "Current" only
when requests are above). An **Add friends** button in the header opens a sheet with the
username search and "People you've fought with"; closing it reloads the screen. With nobody
yet, one large Add friends button replaces it. "Last month" is gone. A friend fight's History
tab and "Last round" banner now read friend rounds (`AppModel.seriesHistory`). Edit on a
friend round adds **Length: 1 month / 1 week** with a line saying when this round will end.
The 24-hour switch is now "Results 24 hours after the end", saying what happens either way:
on, anyone not synced keeps the steps they last synced; off, results wait for everyone.
Release note 1.2.0, English and French.

**Backend:**
- Friends snapshot (`friends: true`) returns every round with each current friend that was not
  cancelled, instead of the live one plus the last ended one for 7 days. Series rows gain
  `friend_round_length` (`month`, `week`, null for other series).
- `PATCH /fights/{id}` accepts `friendRoundLength` on friend rounds, from either friend.
  `fight_series.duration_seconds = 604800` means weekly; any other value means monthly
  (switching back stores 30 days). Switching keeps the live round's start and moves its end:
  weekly to the next 7-day mark from its start, never later than its current end; monthly to
  the end of the current month. A round whose end has passed answers 409. `endsAt` from edit
  screens is still ignored for friend rounds. No migration.
- Mint: a weekly series' next round runs 7 days; a monthly one to the end of the next month.
- Pushes: `friends_sync` is keyed by round end date (was start month), so weekly rounds get a
  reminder each and monthly rounds still batch into one. `friends_results` waits for the month
  to be over; the catch-up also waits until all that person's rounds started that month
  ended a day ago, within 9 days of the month's end. October's results count every round
  that started in October.

**Contract:** additive. Old builds never send the new field; the snapshot only adds
`friend_round_length` and more ended rounds. Staging builds with "Last month" keep showing the
latest ended round per friend, now all month instead of 7 days. Old fixtures unchanged; new
fixture `fight-snapshot-friends-history.json`. A weekly pair that becomes friends again, or
gets a refresh before the mint, stays on its 7-day grid. Known gaps: the results push still
opens the Friends screen, where each friend's fight shows the last round and History; the
friends snapshot carries every ended round (about 52 a year for a weekly pair), unpaged.

**Deployment order:** backend, then the app (no migration). Friend fights are on `preview`
(staging), not production.

**Verification (local, 17 Oct, on develop at 5f36e5e7):** web typecheck clean, 545 of 545
unit tests. On a private disposable Supabase from every migration: build 113 compatibility 1
of 1, `test:database` 143 of 144 (new: weekly switch, refriend grid, weekly pushes, full
friend history); the one failure is the admin "fixed spans" clock-skew check, which passes
alone. With direct access closed, before the review fixes: 139 passed, 3 skipped and the
same one failure.
iOS simulator build succeeded; API contract, localization, native boundary, trophy, past
rounds and series stats checks passed. The real app ran against that database: Friends
screen, Add friends sheet, History and the Edit length row. One review pass; its four
findings are fixed. Not deployed; no staging or production check.

---

## Leaving the Everybody fight sticks, prepared 17 Oct 2026

Feedback from @c_cool_la_vie (29 Sep): they could not leave "Everybody on the app". They
left on 6 Oct, but the auto-invite on `/fights/refresh` and `/fights/snapshot` only checked
the current round's membership, so each new round invited them again, with a push.

**Fix:** the auto-invite and the invite-everyone step when a fight is marked Suggested now
skip anyone whose series membership is `withdrawn` (they left or the owner removed them).
Joining by code sets it back to `accepted`, so they can still come back. Declining a
single round's invite is unchanged.

**Contract:** no API or schema change, no migration. Only who gets an `invited` row and
an invite push changes. **Checks:** invite unit tests (new regression for a leaver) and
`npm run typecheck`. Not deployed.

---

## Player card profile and 10K streak, prepared 16 Oct 2026

Built from the designs Marc approved in PR #389 (`docs/design/source/kit/fights-profile-prototype.html`).

**App:**
- Another person's Profile is the Player card: companion, @username, their 10K streak
  (friends only, tap for the explanation), companion line, member since, and one
  friend button (Add friend, Requested, Friends; an Accept/Decline card when they asked).
  Below: their record and win rate, their shared average and best day, **Against you**
  (wins-draws-losses and the last 10 results) with **Compare steps** since you became
  friends, their last shared days as bars with activity levels, and **Fights together**
  (5 rows, then Show all; live rows show your lead). Block is removed from the app;
  Report stays. The Challenge button is gone, as Marc said.
- Tapping your own name anywhere opens the Profile tab.
- A flame badge next to the Fights title shows your 10K streak; it opens a drawer with
  today's progress, the last two weeks, and your current and best streak with dates.

**Privacy:** step data still follows each person's Share Steps setting. A friend sees
the streak and the since-friends totals only when that person shares Steps with friends.
Edit profile says so. Head-to-head and Fights together use only Fights both people are
still members of, the same rule as before.

**Contract (additive, `/api/v1`):** `GET /profiles/{id}` gains optional `member_since`,
`head_to_head` (1v1 and group Fights, group places compared), `ten_k_streak` (owner gets
`best` and the 13 `recent` days; friends get `current` only) and `friend_comparison`.
Shared history rows gain optional `viewer_placement` and `head_to_head`. Older apps
ignore them; the new app handles their absence. No migration. The legacy `rivalry`
field is unchanged.

---

## Last sync counts, final-sync deadline as a fight setting: prepared 16 Oct 2026

Marc's decisions (15-16 Oct 2026, brainstormed in chat): a winner who forgets to open
FitFight after the end should not lose, and friends should not be cut off after 24
hours. Friends' fights wait until everyone syncs, repeating rounds included; fights
everyone is invited to keep the 24-hour deadline; the owner can change it.

**Rules (server):**
- A member without final Steps is ranked by their last synced total instead of
  forfeiting. Nobody syncing is no longer a draw; last syncs decide.
- Steps only go up, so a Fight finalizes as soon as no missing final sync can change a
  rank: everyone has final Steps, or the only member without them is strictly ahead of
  every other racer (`highest_total`, two or more racers). Otherwise it waits.
- New column `fights.closes_after_grace` (migration
  `20261016140000_last_sync_counts.sql`): on, the Fight also finalizes 24 hours after the
  end; off, it waits for everyone. Defaults: on for the Everybody fight, founder rounds
  and a round Marc suggests; off for fights people make and friend rounds. New rounds
  copy it. The migration turns it off for open fights people made and open friend
  rounds, as a metadata backfill (replica mode only around that update, so no triggers,
  broadcasts or timestamps, while PostgREST still reloads its schema; it also sends
  `notify pgrst, 'reload schema'`). Older backends ignore the column and keep the 24-hour
  rule.
- Edit fight has a "Results 24 hours after the end" switch (named "Close 24 hours after the end" until 17 Oct; owner, or either friend in a
  friend round, until the fight ends): `closesAfterGrace` on `PATCH /api/v1/fights/{id}`.
  Fight Marc rounds, the Everybody fight and Suggested fights refuse switching it off
  (`403` with a reason the app shows as is, in English, since it cannot tell those
  fights apart to hide the switch), so none of them can wait forever on one person.
- The closer and app refresh recalculate an awaiting fight only once it is settled or
  past its deadline (`awaitingDueAt`), so settled fights close within one cron tick even
  if nobody opens the app, and fights still waiting cost nothing per tick or refresh.
- Seven days after a fight ends, a member who already sent final Steps stops re-reading
  it while it waits for someone else (`SETTLED_FINAL_SYNC_DAYS`: the upload context, its
  validation, and the daily-Steps scoring of friend and founder rounds): no Apple Health
  day changed after 6 days, and waiting rounds cannot pile up in active members' uploads.
- A finalized fight still ignores later uploads, so it keeps the counted total.
- Profile wins, draws and rivalries count every first place. New result summaries add
  `rank_one_finishers` (same migration replaces `private.snapshot_profile_result_evidence`);
  summaries frozen earlier keep their forfeits, "incomplete" labels and all-missing draws.
- The final-sync push names a deadline only when the fight has one.

**App (1.2.0 release note):** a finalized row without final Steps says "Didn’t sync in
time", or "Last sync counted" for first place (the only case a fight can close early
without someone). While pending, Tentative lead/loss/Tied and the rank numbers count
missing members' last synced totals. A fight without a deadline shows no "left to sync"
line. Edit fight shows the switch, starting from the fight's current setting. A tie for
first while pending reads Tied in neutral text, and a finalized tie without final Steps
reads "Didn’t sync in time".

**Contract:** `/api/v1` keeps every field. `grace_ends_at` in the fights snapshot is now
null when a fight waits for everyone (OpenAPI updated); every installed iOS build decodes
it as optional and hides the countdown. `closesAfterGrace` is a new optional PATCH field.
Ranks and outcomes keep their meaning; installed builds read W/L/draw from the server
rank. Until people update, installed builds label a finalized member without final Steps
"Did not sync · forfeited" (even when they won), a pending fight of three or more can
show Tentative lead to someone a missing member already beats, and Edit fight has no
switch. Deployment order: migration, then backend, then app. Without the migration the
backend fails on the missing column.

**Friend rounds that wait (#395 interplay, fixed):** the monthly results push still goes
out when a person's last friend round of the month finalizes, and now also a day after
the month to anyone with a finished friend round (cron catch-up, same idempotency key),
so a round stuck on someone who stopped syncing no longer holds everyone's push back. A
friend or founder round also completes once a later date is stored for that phone: the
app stores no day without Steps, so a friend with no Steps on the 31st no longer holds
the round. An awaiting round still cannot be edited, left or cancelled.

**Known limits:** a fight that waits for everyone stays Pending while someone behind
never syncs again (Marc's choice; one person can hold a result back). Only that person's
own uploads keep listing such rounds; someone returning with more than 100 pending
fights would fail upload validation until some finalize. A browser tab still running the
old `/app` code fails to read fights with a null `grace_ends_at` until it reloads. Unrelated to this change: the
admin dashboard "fixed spans" check fails when the database already holds rows from an earlier run, the
`When Apple Health wakes FitFight in the background` release note on develop has no
French entry (`check_localizations.py` fails on develop), and
`scripts/test_fight_localization.py` fails on develop (`refreshError`).

**Verification (local, disposable Supabase on a fresh reset):** web typecheck; 508 of
508 unit tests; `test:database` 136 of 136 (new: a missing leader wins at once and gets
`rank_one_finishers`; the worker closes a settled fight without a deadline within a
tick and leaves one where someone behind is missing; deadline fights close at 24 hours;
the snapshot's `grace_ends_at` is null or ends + 24h; friend and founder rounds keep
their setting into the next round; suggesting turns it on; a settled member's upload
drops a week-old waiting fight; an awaiting fight that becomes settled closes on the
next tick and on an app refresh, which skips one still waiting; a friend with no Steps
on the last date completes from a later date; a stuck friend round no longer holds the
results push back past a day); pgTAP 329 of 329; the
PostgREST schema reload after the migration without a restart (Edit PATCH of the new
column returns 200); the closed-client-access flow
(client-access-closed and backend_reader pgTAP, then `test:database` passed, 2
skipped); the legacy migration boundary (three migration tests and the profile backfill
compatibility test, standard-row 20 of 20 with no Realtime messages); a manual backfill
check on one open fight of each kind; `test:legacy-113`; `db lint`; destructive-SQL and
native API boundary checks. `npm run build` fails on `app/api/admin/notifications/route.ts`
route types, the same on an untouched develop checkout. Not compiled for iOS here
(AGENTS.md); the PR's simulator build does that. Not on staging or TestFlight.
## App Store 1.2.0: version, website sample data and screenshots, prepared 16 Oct 2026

Marc asked to start 1.2.0 for the App Store, with screenshots and listing that match the
fitfight.app redesign of 15 Oct.

**Version:** `MARKETING_VERSION`, the TestFlight and App Store workflows and the docs say
1.2.0 (the 15 Oct `version-1.2.0` commit, replayed on develop). Every Versions row added
since 1.1.3 (226) says 1.2.0; rows shipped in 226 keep 1.1.3. The 16 Oct release note got its
missing French, which had turned develop's Screenshots and simulator checks red. New's
"Create, join, or post?" heading and its line had no French entry at all (the localization
check only covers `String(appLocalized:)` keys); both are translated, with a release note.

**Sample data:** Companion preview now uses the website's cast: Alex (you, Tiger), Leo
(Silverback), Nina (Capybara), Sam (Hedgehog), Theo (Panda); fights Walk Wars, Eat it and
Step it Up with the website's gaps and time left; the website's three Feed posts. Change
`FitFight/CompanionPreview.swift` and `web/components/landing/landing-copy.ts` together.
Preview only; no production code path or API contract changed.

**Screenshots:** the Screenshots workflow now captures six real-simulator screens per language
on an iPhone 17 Pro Max (1320 x 2868), replacing the five ImageRenderer JPEGs, which showed no
steps, initials instead of companions and a broken search field. The set is in
`docs/app-store/2026-10-16/`, which `scripts/app-store-release-audit.rb prepare` now uploads. Listing copy (promotional text, description, What's new) is in
`docs/app-store/metadata.md`, from the website's English and French.

**Not done:** nothing is uploaded to App Store Connect. 1.1.3 (226) is still in review
(`/api/app-release`, 16 Oct), so no 1.2.0 version can be created yet. No 1.2.0 build exists;
the first one uploads when this reaches `preview`.

---

## Create your own companion: new drawer, prepared 16 Oct 2026

Marc and his wife found the drawer confusing, and paying showed two spinners (the buy button and
Restore purchases shared one busy flag) while the drawing section appeared under them. Marc picked
the One page layout from `docs/design/source/kit/character-creator-proposals.html`: the drawer is
one page of four parts (Describe your animal, Pick the words we draw, Pick a portrait, Name it).
The open part has a gold border and a Now tag, finished parts fold to one line, and later parts
are dashed with one line about what comes. One main button sits at the bottom. Restore purchases
is a small link with its own spinner on the first part only. The "Your characters" gallery left
the drawer; Yours already lists them, and a long press on a finished one opens its name editor.

- **Prompt check (Blend):** "Next" opens "Your idea" at once and starts the new Blend workflow
  FitFight Prompt Check through `POST /ai/runs` with workflow `prompt_check`
  ([backend](backend.md#character-prompt-check-prepared-16-oct-2026)). A run takes about a
  minute, so people can buy their own words right away; a question and three richer rewrites
  appear when it ends. If the check fails, they still buy their own words. The app never says
  "AI" ("Reading your idea"). Words can change until paying; portraits are never redone.
- **Portraits:** tiles are portrait-shaped and show the whole figure, feet included. The chosen
  one has a thin green border and a check.
- **Snake record:** the board shows the record across all players
  ([backend](backend.md#snake-record-prepared-16-oct-2026)); every finished game is saved in the
  new `private.snake_scores` table with its playing time. A basic guard refuses scores faster
  than the snake can move and games sent before they could have been played. The migration runs
  with the usual preview and main merges.
- **While it draws:** a Snake board (swipe to turn, edges wrap, the record of all players) and
  "Notify me when it's ready", which asks for notification permission if never asked, then closes.
  The character push (`/characters/{id}`) now opens that character's screen over Fights; before,
  the app dropped the route.
- **Not verified:** a real purchase, a prompt check through a deployed backend (the workflow
  itself ran 5 times in Blend: 44 s to 2 min 52 s), the new admission and Snake SQL against a
  database (`snake-scores.integration.ts` runs in CI),
  and swiping in Snake on a device (the loop, wrap and drawing were checked in the Simulator).
- One new table (`private.snake_scores`). `/ai/runs` accepts one more workflow; older builds never send it. Deploy the
  backend before the app: an old backend instance rejects a `prompt_check` row while it drains.

---

## Fight group image, prepared 16 Oct 2026

Marc asked for one AI picture at the top of each fight with every runner's
companion. The approved look (16 Oct): one transparent image, everyone running
left to right on ground. 2 to 16 runners: a straight trail. 17 or more: a race
start at head height, 12 featured runners up front (creator, then custom
companions, then Specials, then join order) and the rest as a crowd behind.
Model: GPT Image 2.5 Sunburst through two published Blend workflows, "FitFight
Group Vignette" and "FitFight Race Start Close", each with a Claude count check.
Plan and evidence: [companion plan, Stage 5](design/companion-implementation-plan.md).

**When it draws:** a running or upcoming fight with 2 or more accepted runners
gets an image an hour after it is created, someone joins, or a runner changes
companion; changes inside that hour fold into one image. At most 2 per fight
per rolling 24 hours; app-wide, 1,000 a week and 30 at once. The check needs every
runner drawn once (trail) or every featured runner present (race start) and
nobody facing left, with up to 3 tries. A failed image keeps the previous one
and waits for the next change of runners; a failure before Blend judged a run
(Blend or storage down) queues the fight again. A new round of a repeating fight
(including Fight Marc and friend fights) reuses the last picture at once while
its runners and companions are the same. Every image and attempt stays in `private.fight_group_images`. FitFight pays
(about $0.12 to $0.17 an image). Settings are code in
`web/lib/types/fight-images/fight-image.ts`; it runs inside the existing
`/api/internal/ai/reconcile` cron, so no new cron or secret.

**Contract:** additive optional `group_image_url` on each fight in
`POST /api/v1/fights/snapshot` and `/refresh`. Older builds ignore it; the new
build shows the image instead of the four-companion preview, and keeps the
roster when there is none. Rollout: apply `20261016160000_fight_group_images.sql`
(table plus the private `fight-group-references` storage bucket), deploy the
backend, then distribute the app. Turning it on draws images for every active
fight with 2+ runners in its first hours, within the weekly cap.

**Verified locally (16 Oct, on develop):** web typecheck and build, all unit
tests and 13 new ones; the queue, daily allowance, cancel, retry, snapshot and
permissions tests against a disposable local database with every migration;
schema lint; all 333 pgTAP checks; the native contract test; an iOS simulator
build; reference sheets rendered by the production code; one end-to-end run of
each published workflow (5 runners passed first try, 30 runners passed on the
retry after one runner faced left). Not yet: a staging deploy, or the image on a signed-in phone.

**WebP copy and prefetch, prepared 17 Oct:** opening a fight took over 5 seconds
on a phone because Blend's PNGs are 1.7 to 3 MB, served `no-cache`, and only
downloaded on open. Each pass of the same cron now copies every ready image
without one (newest first, old ones included) to a 1200-pixel WebP at quality
90, about 300 KB, into the public `fight-group-images` bucket with a one-year
cache, and stores it in `webp_url`. `image_url` keeps Blend's PNG. The snapshot
serves `coalesce(webp_url, image_url)` in the same `group_image_url` field, so
the contract and every installed build are unchanged (iOS 17 decodes WebP).
The app downloads and decodes every fight's picture at launch and on each
refresh, so a fight opens with it already on screen. Rollout: apply
`20261017120000_fight_group_image_webp.sql`, deploy the backend, then the app.
Verified locally: unit, database and build checks; one cron pass turned a real
2.7 MB staging PNG into a 303 KB `image/webp` with `max-age=31536000` in 1.5 s;
in the Simulator, the first frame of an opened fight already shows the picture.

**Custom characters drawn naked, prepared 31 Oct:** production images drew custom
characters naked or in made-up clothes, because the model got the equipped Resting
picture (armchair, blanket). #444 (on `develop` only) sends the Pushing picture in
the running kit instead. The cast key now uses that same picture, so each running
fight with a custom character draws once more (35 of 53 on production on 31 Oct,
about $5), and a new round no longer reuses a naked picture. Verified locally:
typecheck, 550 unit and 147 database tests; the new check fails on the old key.
Not yet deployed.

---

## In-app alerts, prepared 15 Oct 2026

Marc asked for messages inside the app that reach the right people: news for a
new version, tips for new users, a pitch for characters. When the app opens, the
backend picks up to three alerts from rules over the account (days since signup,
fights, characters, purchases, friends, Steps this week, app version, Apple's
latest build) and the app shows them one at a time in a centered dialog with one
or two buttons; tapping outside closes it. Tapping or closing one stops it for good; every show, tap, and close is
kept in `private.alert_responses`. Alerts are code in
`web/lib/alerts/in-app-alerts.ts`, so agents add them in a PR with no app build;
see [backend](backend.md#in-app-alerts-prepared-15-oct-2026). Two alerts ship
with it: "Start your first fight" (3+ days after signup, no fight yet; automatic friend
and founder fights do not count) and "Make
your own character" (1+ day after signup, no custom character). Buttons can open
the update link, the character screen, or New. New 1.1.3 release note.

**Contract:** new `GET /api/v1/alerts` and `POST /api/v1/alerts/{id}/responses`;
no existing contract changes. Older builds never call them and keep the update
toast. Rollout: apply `20261016120000_alert_responses.sql`, deploy the backend,
then distribute the app.

**When update alerts turn on:** the GitHub release job that feeds the update
toast runs only every 3 to 10 hours, not every 15 minutes as scheduled. On
production, update alerts instead ask Apple's public App Store lookup (no key,
reused for 5 minutes), so a pitch starts within minutes of the App Store offering
the new version. Staging still uses the GitHub job's `releases.json`. No new
secret or cron.

**Verified locally (16 Oct, rebased on develop):** web typecheck and alert unit tests; the facts
query, responses, permissions, and account-deletion cascade against a disposable
local database with every migration; all 333 pgTAP checks; the native contract
test; an iOS simulator build; the dialog rendered by the screenshot export. Not
yet: a staging deploy, or the dialog on a signed-in phone.

---

## Admin dashboard: audit fixes, prepared 15 Oct 2026

Marc asked to fix the admin dashboard after the 15 Oct audit compared every tile with production
(64 findings; F26, F55, F58, F60 and one opens claim were refuted and left alone). All number
fixes are server SQL, so they correct history for every installed build. Admin-only app changes
ride the next build. One ReleaseNote: Fights refresh on open after a background Apple Health launch.

**App opens (F1, F2, F7, F9, F10, F59):** an open is a `foreground` trace that read Apple
Health, or that only refreshed Fights with no background sync in the minute before (people
without Apple Health). Not opens: the activity import each sync starts (1,625 a week), the
Fights refresh within 60 s after a background sync, and relaunches by 1.1.2 (210) and the 1.1.3
in review on a locked phone (HealthKit error 6) or 59.5 to 66 minutes after the person's
previous Health sync (iOS delivers late, never early). In the week to 15 Oct the hour rule drops
about 550 relaunches and about 25 real opens. An open during a background sync now counts (598 a
week). About 150 later relaunches a week still count, so opens read slightly high until people
update. Opens are complete from 2 Oct 2026: comparisons whose earlier window starts before that
are empty (weekly from 16 Oct, return rate 23 Oct, monthly 1 Dec) and activity charts start on 2
Oct (WAU 8 Oct, MAU 31 Oct). The next app build waits for the open before its launch refresh
when Apple Health launches it in the background; the deferred launch still considers the push
pre-prompt, as today.

**App tab (F3, F18, F19, F36, F37, F54):** sync tiles count only traces that read Steps. Errors
by code show failed syncs, split into Steps and Other activity. Sync time leaves out cancelled
syncs and syncs over 2 minutes (iOS suspension). "Steps sync failing now" reads each person's
latest Steps sync. The Health cards count people whose phone completed a Steps sync, not
Fights-only refreshes. Push tiles say "registered": the app never reports a denial.

**Steps (F8, F13, F30-F32, F42, F50):** 15 accounts that connected Apple Health before 16 Sep
store no daily Steps since 24-27 Sep: on 1.1.2 (210) the activity import stops at HealthKit
error 5 for types they were never asked for. 1.1.3 already fixes it (#376, 12 Oct). Until then
the dashboard reads those days from Fight daily checkpoints (read-only; 13 of 15 covered, silly
and samuel upload no Fights). Single fallback days can differ from the phone's daily total (more
than 10% on about a quarter of days that have both); totals and 10K-day counts agree within 1%.
Fight-day lift compares each person with themselves. Change after joining, Steps around signup
and People by daily average need complete, balanced data.

**Fights (F4, F5, F12, F14-F16, F24, F33-F35, F44, F51, F52):** a Fight counts once someone
besides its owner joined it, which drops Marc's 14 solo test Fights of 26-28 Aug. Roster copies
into a new round are not joins. A repeating Fight counts once in funnels, sizes, Most fights
joined and posts. Recurring share dates Fights by their first round. Live fights and Rounds
finished count rounds with 2+ fighters. Cancel rate counts every cancelled round, joined or not;
all 4 cancellations behind today's 9.1% are Fights nobody joined. Time to first fight is in
minutes.

**Founder filters (F6, F41, F63, F64):** develop's founder filters read `host_id`, which
production lacks until 20261014140000, so a develop to preview merge would have blanked 34 tiles
on the Production view. Every filter now reads `to_jsonb(row) ->> 'host_id'`, valid on both
schemas; switch back once production has the migration. Founder Fights count for the challenger,
never the founder, in person-progress tiles; fight-count and social tiles still leave them out.
The Founder fights admin row names its environment.

**Users, retention, churn, social (F11, F22, F23, F25, F27-F29, F43, F45, F47, F53, F57):**
referrals apply the 7-day new-account rule (3 late claims dropped). Connected Apple Health means
the phone sent a day with steps. Health cards count phones that completed a Steps sync in the
last 7 days. Small groups are hidden: retention cards under 10 people, churn points under 10,
onboarding and retention-by-signup points under 5 signups, growth points on a base under 20.
Internal accounts still count (F20 skipped: no staff list, not asked).

**Server errors (F17):** `private.server_error_logs` had no row since 12 Sep while sync traces
show 9 HTTP 500s on `GET /api/v1/provider-uploads/context` (3 to 13 Oct, 8 users, build 210).
Next 15 passes no params to static routes, so `apiRoute` handed `undefined` to the 5xx logger,
which threw and swallowed the row. `apiRoute` now uses `{}` (unit test added). Weeks before the
deploy read 0. Errors by route group by method and route template.

**App rendering (F40, F24):** cards keep one truncated decimal under 10 (2.68 shows 2.6, not 2),
and a previous of 0 shows "+3 from 0" instead of "New" (app and web /app/admin).

**Production, merged code, read-only, 15 Oct 20:15 to 20:55 UTC (deployed in brackets):** weekly
opens 1,697, no comparison [3,328 vs 2,731]; 14 Oct opens 235 [572]; opens per active user 28.3
[55.5]; stickiness 65.8% [32.3%]; DAU 49, WAU 60, MAU 75. Weekly steps 2,775,929 vs 2,146,823
[1,889,114 vs 1,319,628 on the same day]: the whole rise is about 887K Fight-checkpoint steps of
13 people whose daily Steps upload fails on 1.1.2, not growth; walkers 56 [44]; fight-day lift
+17.7% [+84.6%]; change after joining +17.8% of 12 [+3.5% of 34]. Weekly fight joins 10 vs 2 [37
vs 14]; users in a live fight 43.2% [77.8%]; fighters per fight 3.2 vs 2.88 [2.68 vs 1.97];
recurring share 80% vs 68.8% [43.3% vs 68.4%]; time to first fight 36.1 min vs 8.6 min [0 d vs 0
d]; Most fights joined @marc 15 [51]. Health connect rate 80.7% [91.4%]; people syncing Health
59 vs 45 [connected 76]; share syncing Health 72.8% [93.8% connected]; monthly referrals 6 [9].
Weekly background syncs 2,705 vs 2,376 [71,510 vs 54,582]; sync success 87.8% [89.5%]; median
sync time 3.29 s [4.17 s]; Steps sync failing now 9 [Sync errors now 29]; 14 Oct Syncs by
trigger 748 [13,067]. Retention week 1 89.6% of 48 [76.8%], week 2 82.9% [53.1%]; week 4 and
every previous are hidden until cohorts reach 10. Weekly sync churn 2.3% vs 9.1% [0% vs 40.9%].

**Contract:** `/api/v1/admin/dashboard` response shape, ids, kinds and units unchanged
(`minutes` already renders in build 210); only titles, notes, definitions, examples and label
values change. No migration, no database write, no app-facing RPC. **Checked:** with every
changed web file in place, `npm test` passed 457 of 457 and `npm run typecheck` showed no new
error versus develop (the pre-existing errors are missing shadcn dependencies under `app/app`
and `components` in the local tree); every section ran on production read-only with no failed
tile. **Not run here (CI):** `npm run test:database` on a disposable database, which must pass
before the develop PR merges: its new asserts (13 opens, 7 background syncs, the founder
challenger adding exactly one person to join rate and users in a live fight) have never
executed; the web typecheck with full dependencies, the only full check of `/app/admin`; the iOS
simulator build. **Live:** nothing merged or deployed.

## Monthly friend fights, prepared 15 Oct 2026

Marc asked (14 and 15 Oct) that every pair of friends fights automatically: one 1v1 Steps
round per calendar month, all ending together, grouped in a Friends card at the top of
Fights for everyone, with one sync reminder and one results push instead of one per friend.
Product rules: [product](product.md). Plan: `.context/friend-fights-plan.md` in the
`winnipeg` workspace (not committed).

**Design.** Migration `20261015210000_friend_fights.sql` adds `fight_series.friend_low` /
`friend_high` (one series per pair forever, no cascade) and `fights.friends` (the marker
every filter reads; `host_id` stays null, so friend rounds keep Feed, rivalry and profile
behavior). `ensureFriendFights` creates this month's round when a request is accepted and,
on `/fights/refresh`, for friendships that existed before deploy. Rounds run from the 1st
00:00 to the next 1st 00:00 in `FRIEND_FIGHT_TIME_ZONE` (`UTC`, one constant in
`web/lib/types/fights/friend-fight.ts`); the mint adds one calendar month. Every member is
scored from their stored daily Steps by their own local dates (`publishCivilDayScores`, the
founder scorer generalized), and is complete only once their own last day is fully
observed, so people west of UTC keep their evening. Window uploads skip friend rounds.
Members only use an Apple Health source they already have; none is created. Only the loser
action can be edited, by either friend; invites, join by code and cancel are refused (409).
Removing, declining, any of the three blocks, or deleting an account cancels the live round
and pauses the series; leaving pauses it; becoming friends again resumes the same series.
Account deletion keeps the surviving friend's series and history. A user's own refresh also
closes their due friend rounds, and the closer now runs batches of 25 for up to 30 s.

- Snapshot and refresh: optional request flag `friends: true` returns only the caller's
  friend rounds (this month's live rounds plus each pair's last ended round for 7 days, only
  for current friends). Default snapshots exclude friend rounds for everyone. New response
  field `friends: { rounds, leading, requests }` (current rounds only) and a boolean
  `friends` on each fight row.
- `GET /api/v1/friends/suggestions`: up to 10 people who shared a fight with you, most
  shared first; excludes friends, pending requests, blocked and deleted people, friend
  rounds, founder rounds, the app-wide and suggested Fights.
- Notifications (`20261015210100_friend_fight_notifications.sql`): friend rounds get no
  ending, final-sync, fight-ended, finalized or daily-status pushes. New `friends_sync`
  (once per month to people still missing steps, at the later of the end and 09:00 on the
  1st in their own zone; skipped if their phone already synced) and `friends_results`
  ("October: you won 7 of 12 friend fights", after their last friend round of the month is
  final). Gated by the existing final-sync and finalized preferences. Route
  `/fights/<round id>?friends=1`.
- Admin: friend rounds are left out of every fight metric (like founder rounds). New
  **Friends** section: friendships, new friendships, average and median friends, share with
  a friend, requests, acceptance rate, time to accept, pending, live friend fights, sync
  completion, and four charts. Declined or removed requests delete their row (existing
  behavior), so request counts only see rows still present.
- App: Friends card on Current for everyone ("Leading X of Y", "Add friends to fight them
  every month", requests badge). Friends screen: Requests, This month, Last month (result or
  waiting for final steps), Add friends (username search and "People you've fought with").
  Friend rounds are titled with the friend's name; Edit shows only the loser action; Leave
  asks first. Profile keeps its Friends section. Release note 1.1.3, English and French.
- Feed is untouched (another workspace reworks posting).

**Contract:** `/api/v1` unchanged for installed builds. Additive only: one optional request
flag, two response fields, one endpoint, two notification kinds. Old builds never send the
flag and never receive friend rounds through the API. Known gaps: public build 113 reads
`public.fights` directly and RLS lets it see friend rounds; installations record no build,
so `friends_sync` / `friends_results` also reach older builds, which open the named round
and show "That fight isn't on your list". Old fixtures unchanged; new fixtures
`fight-snapshot-friends.json`, `fight-snapshot-friends-month-turn.json`,
`friend-suggestions.json`.

**Deployment order:** both migrations (additive), then backend, then the app. The new
backend reads `fights.friends` in the snapshot, closer, scorer and outbox, so the migration
must be live first. Friend rounds appear once the new backend runs: on the next accept, or
on either friend's next refresh from any build.

**Verification (local, 15 Oct, after merging develop at 4ddc72d9):** web typecheck clean,
507 of 507 unit tests, Next.js production build (before the merge). On a private
disposable Supabase rebuilt from every migration, in CI's order: schema lint clean,
destructive-SQL check ok, build 113 compatibility 1 of 1, pgTAP passed, `test:database` 129
of 130; with direct access closed pgTAP passed and `test:database` 127 of 130 with 2
skipped. `feed-friends.integration.ts` (#388) now sets the Supabase URL and removes the
friend round its accept creates. The one failure is the admin "fixed spans" check,
which fails only from a 30 ms clock skew between this Mac and its Docker database (a fight
created 30 ms "in the future"), as recorded for the founder fight. iOS simulator build of the
FitFight scheme succeeded; API contract, localization, native boundary and 17 other iOS
scripts passed. Three review passes (backend, API and notifications, iOS) found 27 issues;
all confirmed ones are fixed and covered by tests. Not deployed; no staging or production
check.

## Marc's TestFlight Steps copied to production, prepared 15 Oct 2026

Marc syncs from TestFlight, so production never got his Steps: people saw no
stats for him, and production founder rounds score him from his daily Steps
stored there, so he would show 0 and forfeit every round. Marc asked (15 Oct)
for his syncs to reach production too, only for him.

**Code:** after staging stores an activity sync from Marc's staging account
(`founderUserIds.beta`), `POST /api/v1/healthkit/activity` sends the same
batch, after responding, to production's new
`POST /api/internal/founder-activity` with `Authorization: Bearer CRON_SECRET`.
That route stores it under the environment's founder (`readFounderId`) through
`receiveHealthKitActivity`, the same path as a phone sync, so his profile Steps
and founder rounds update there. A failed copy is logged on staging and never
fails the phone's sync; the next sync sends the days again. Nobody else's sync
is copied. Fight-window totals (`/healthkit/steps`) are not copied: they name
staging Fight ids. The staging read-only production database user is unchanged.

**Contract:** no `/api/v1` request or response changed and there is no
migration or app change, so every installed build is unaffected.

**Deployment:** both backends must run it. Production needs the new route
(merge to `main`) before copies succeed; until then staging logs a 404 per
Marc sync and nothing else changes. It relies on `CRON_SECRET` having the same
value on Production and Preview, as recorded on 11 Oct; not checked live.

**Verification (local):** web typecheck and all 458 unit tests passed,
including `founder-activity.test.ts`: Marc's staging sync is copied with the
exact body and secret after responding, another user's is not, and production
rejects a wrong secret. The test failed when the founder check was removed.
Not merged or deployed.

## Companion names and lines, prepared 15 Oct 2026

A custom character gets a name and a line, shown on the owner's Profile, a
friend's view of the profile, and the Yours tile (the Fights card has no name slot). Blend's FitFight Companion Lines
workflow suggests four pairs per batch in the app's language; the owner picks
one, edits it, or types their own. "Four more" gives up to three extra batches
per character; a failed batch, or any batch before the first completed one, is
free, but no character gets more than six batches of any status, so a
description that makes every run fail cannot buy unlimited Blend runs. Details: [backend](backend.md#companion-names-and-lines-prepared-15-oct-2026).

**Contract:** additive. `GET /api/v1/me/custom-characters` characters add
`suggestions`, `suggestions_pending`, `more_suggestions_left`, `name` and `line`.
New `POST /api/v1/me/custom-characters/{purchase_id}/label` and
`POST /api/v1/me/custom-characters/{purchase_id}/suggestions`. `GET /api/v1/me`
and `GET /api/v1/profiles/{user_id}` add optional `companion_name` and
`companion_line` (another viewer only when the profile is shared with them).
`private.ai_requests.provider_response` keeps Blend's raw response for failed,
cancelled and unreadable runs; it never reaches the app or the server error log.

**Supported builds checked:** code only. Older builds ignore the new store and
profile fields and never call the two routes; every existing fixture passes
untouched, and the native contract tests decode a profile with the pair through
the build 201 decoder.

**Deploy order:** migration `20261015120000_companion_labels.sql` (additive
columns, widened `ai_paid_character_no_credits`), then the backend, then the app.
**Rollback hazard:** once a `companion_lines` row exists, an older backend fails
to parse it: its store and `/advance` return 400 for that user and the old
reconciler throws. Do not roll the backend back past this change.

**Cost:** after deploy, the reconciler starts a first batch for every existing
character with a chosen portrait, one per run and only while fewer than 10 AI
runs are unresolved. About $0.02 and one of the 500 daily Blend starts each. A
batch is first read 30 seconds after it starts, then every 10 seconds, so a
40 to 55 second run costs 3 or 4 reads of the shared 60 per minute.

**Verification (local):** web typecheck and 482 of 482 unit tests passed.
Not yet verified: staging deploy, the `/api/app-release` check, and a run of
`test:database` on a real Supabase stack.

## Editable fight codes, prepared 15 Oct 2026

Marc asked that people can change a fight's code instead of keeping the random one, and
that a custom code can be longer than 4. The owner edits it in Edit fight (below the
summary, before Save): 4 to 12 letters or digits, any letter, stored uppercase. Random
codes are unchanged (4 characters from `23456789ABCDEFGHJKMNPQRSTVWXYZ`). The unique index
on `fight_series.join_code` decides "taken"; the app says "That code is taken. Try
another." The code belongs to the series, so later rounds keep it. The old code is freed:
an old link opens whichever fight takes that code next. `PGG7` cannot change and no other
fight can take it. Join, `/j/<code>` links (app and web page), the web app's Join box and the
join lookup accept the wider format. New 1.1.3 release note, English and French.

**Older builds (every installed build today, including App Store 1.1.2):** their Join
field keeps only 4 characters from the random alphabet, and their link parser ignores
other codes. So a custom code that is longer than 4, or uses I, L, O, U, 0 or 1, cannot be
typed or opened by link on them until they update. They still join by username invite,
and from the Join list for a public fight (they send the server's code back unchanged).
Random codes keep working everywhere.

**Contract:** `PATCH /api/v1/fights/{fightID}` gains an optional `joinCode` and a new error
code `join_code_taken`, returned only when `joinCode` is sent. Older builds never send it.
`joinCode` in responses is still a string; older builds decode any length. Migration
`20261015180000_custom_join_codes.sql` replaces the `fight_series_join_code_format` check
with `^[0-9A-Z]{4,12}$` (relaxing; every existing code passes).

**Deployment order:** migration, then backend, then the app. The new backend writes codes
the old check rejects, so confirm the migration applied before it promotes. An older
backend drops the unknown field, so a code-only save there returns "Nothing to update".

**Verification (local, rebased on develop 5b777ed):** web typecheck and all 456 unit tests passed (new: 4 to 12
characters, normalized, lookalikes allowed for custom codes; code written before other
fields; a taken code changes nothing; `PGG7` refused both ways). On a disposable local
Supabase rebuilt from every migration (CLI 2.115.0), in CI's order: schema lint clean,
build 113 compatibility 1 of 1, pgTAP 329 of 329, `test:database` 112 of 112, then with
direct access closed pgTAP 18 of 18 and `test:database` 111 of 112 with the existing
founder-rename skip. The new case renames to a 12-character custom code through the real
check and unique index, gets `join_code_taken` for a held code with the name untouched,
finds the fight by the new code typed lowercase and 404s on the old one. Localization
check passed. Not run here: iOS simulator build (CI only).

## Post to friends, Everyone or Choose, prepared 15 Oct 2026

Marc picked composer design H (15 Oct 2026): one composer from Feed and from inside
a fight; only what starts ticked differs.

**App:** New post shows the note card (with your animal), a "Photo or video" button,
"Who sees this" with **Everyone | Choose**, and a full-width Post. Everyone = My
friends + every postable fight, with the faces of who will see it. Choose lists My
friends and each fight with a tick and a people count. "Seen by N people" counts
friends (loaded from `GET /friends?kind=accepted`, all pages) plus fight rosters
without pending invites. Feed opens on Everyone; a fight opens on Choose with that
fight. A post that reached you only as a friend shows a **Friends** badge. The old
Channels menu and "All fights" are gone. New 1.1.3 release note.

**Backend:** `POST /api/v1/feed/posts` accepts `{ "type": "friends" }`. Migration
`20261015170000_feed_friends_audience.sql` adds `fight_posts.to_friends` (default
false) and updates `current_user_can_see_fight_post`, the fight-delete rehome (a
friends post becomes friends-only instead of being deleted) and `feed_changed` pings
(author and friends). Friends see these posts on Feed only, never in a fight's list;
a friend outside the fight gets it as friends-only, with no fight id or name. Feed blocks hide them both
ways; removing a friend hides them again. A friends-only post is Main-shaped (no
fight) and never uses the old shared-fight Main rule.

**Contract:** `/api/v1` only, additive. Old requests are unchanged. Responses gain
`to_friends`; released Swift decoders ignore it and read `audience` as a string.
Supported builds checked against the live manifests on 15 Oct: staging 201 and 225,
production 210 and 226, enforcement off. Those builds show friends-only posts with a
"Public" badge. Not built: pushes for friends posts (notification intents need a
fight), Feed Activity for friends-only posts (its contract requires a fight), and
@mentions of friends who share no finished fight.

**Deploy order:** migration, then backend (the backend reads `to_friends`), then the
app. Do not roll the backend back once friends posts exist: older backend code would
show friends-only posts to shared-fight opponents through the old Main rule. Not yet
deployed or run in GitHub CI.

**Checked locally:** web typecheck and 455 unit tests; pgTAP (all files, new
`feed_friends.sql`) and `npm run test:database` with the new
`feed-friends.integration.ts` on a disposable local Supabase (the admin dashboard
"fixed spans" test is flaky there, unrelated); iOS simulator build; Swift API
contract test; native script checks. `test_fight_localization` and
`test_fight_live_updates` also fail on `develop` since #384 (`refreshError`).


## Last round result card, prepared 15 Oct 2026

Repeating rounds restart the moment one ends, so Marc's brother did not notice
his fight had finished. A repeating fight's screen now opens with a card above
Stats/History/Feed/Details when the round that ended as the live one started is
final and you raced in it: "Last round: you won 41,203 to 38,900. New round
started." (lost, and a draw, the same way), or "you came 2nd of 4" with three or
more people. Moss for first place, Ember otherwise, neutral for a tie for first.
Tapping the card opens History ("See more in History."); ✕ hides it; the dismissal is stored on the phone only (`UserDefaults`
`fight.dismissedLastRounds`, the finished round's id), so a reinstall or another
phone shows it again. The card uses the rounds already in the Fights snapshot
(the History cards); a round still settling, a round you only waited out, or a
gap before the live round shows nothing. New 1.1.3 release note.

**Contract:** native only, no API or database change.

## Web app at /app, prepared 15 Oct 2026

Marc asked (15 Oct 2026) to use everything in the app from a browser, mostly on
desktop, as a shadcn dashboard.

**Code:** `web/app/app/` is a signed-in web app at `fitfight.app/app` (and
`staging.fitfight.app/app`). Sign in with Apple or Google (same Services ID, Google
Web client and nonce flow as the referral page, now shared in
`web/components/sign-in-buttons.tsx`); the Supabase session stays in the browser.
Every screen calls the existing `/api/v1` with the bearer token, exactly like the
iPhone app, and parses answers with the server's Zod schemas. Screens: Fights
dashboard (live, lead and invitation counts, Current / Invited / Past), Fight detail
(standings, daily steps chart, details, accept, decline, leave, delete, posts), New
fight (create with the app's defaults, join by code, public and suggested fights),
Feed (posts, reactions, comments, new post, edit, delete, report), Feedback (filters,
vote, detail, comments, new request, admin archive and delete), Profile and other
people's profiles (record, step statistics and chart, rivalries, history, friends,
edit name). Signing out on the web ends only that browser's session (`scope:
"local"`), so the iPhone app stays signed in. Sidebar navigation, Night/Day from the system setting, colours mapped
from `tokens.json`. Tailwind v4 and shadcn load only under `/app`: the marketing
pages moved into the `web/app/(site)/` route group with their own `globals.css`, so
their URLs and styles are unchanged. The 30 Specials avatars were exported from
`Assets.xcassets` to `web/public/landing/` as small webp files.

**Local testing:** Apple and Google accept only fitfight.app and
staging.fitfight.app, so on `next dev` the web app signs in by itself as
`DEV_AUTOLOGIN_EMAIL` from `web/.env.local` (Blend's switch): `POST /api/v1/dev/sign-in`
mints a one-time magic-link token for that existing account and the browser trades it
for a session. It answers 404 unless NODE_ENV is development, the variable is set, the
Host is localhost and the browser marks the call same-origin (so another site open in
the same browser cannot use it), and it never creates an account. `npm run dev` now listens on
127.0.0.1 only, so nobody else on the network can reach it or forge that Host. Remove
the variable to stay signed out.

**Admin (15 Oct):** `/app/admin`, in the sidebar for the app's admin usernames
(marc, rad), draws the iPhone admin dashboard from `GET /admin/dashboard`: every
section, period and bucket, cards with their change, line, bar and heatmap charts, and
a Production / Staging switch (Production by default, like the app; a production
server shows Production only). Production comes through the server's read-only
`PRODUCTION_ANALYTICS_DATABASE_URL`. Vercel marks that and every production secret
Sensitive, so `vercel env pull` returns them empty and `next dev` cannot reach
production; on `next dev` the page reads through the `preview` server instead
(`GET /api/v1/dev/admin-dashboard`, localhost only), exactly as the iPhone app does.

**Not on the web:** Apple Health sync, purchases (Specials, custom characters),
companion and photo changes, photo and video upload in posts and feedback,
notifications, fight editing and admin tools, account deletion, French.

**Contract:** none changed. No API, database or iPhone app change.

**Verification (local, 15 Oct):** web typecheck, all 451 unit tests (one new:
`web-fight-view.test.ts`) and `next build` passed. Against `next dev` and a local
Supabase stack with four test users, every screen loaded real data in Chrome and
every call it makes was exercised (create, join, accept, decline, leave, delete,
post, react, comment, vote, feedback, friends, edit name). The home, privacy,
support, French and referral pages rendered from the production build, and the
referral page still shows both sign-in buttons. Not run: a real Apple or Google
sign-in (works only on `fitfight.app` and `staging.fitfight.app`) and GitHub CI.

**Live:** nothing deployed.

## Open on saved data, 10-second refresh limit, prepared 15 Oct 2026

Several App Store users reported the app spinning forever on open. Production
data (read-only, 14 Oct) on 1.1.2 (210), which has no refresh limit: a Fights
refresh request sometimes stalls on the phone and fails with URL error -1001
only after 7 to 12 minutes, while a parallel request a few seconds later
succeeds in about 1.5 seconds. The server never answers the stalled request, so
nothing reaches `private.server_error_logs`; the evidence is in
`private.healthkit_sync_attempts`. In the last 7 days, 33 of 60 active users on
210 had a foreground refresh over 30 seconds, and 153 refreshes lasted over 2
minutes (some of those are suspensions, not someone watching). TestFlight 224
(staging) shows the 12 Oct limit working: a stalled request cancelled at 30.2
seconds.

Marc asked for a shorter limit than 30 seconds. Over 14 days of successful
production foreground refreshes (9,967), the network part took 1.1 s at the
median, 3.3 s at p95 and 6.7 s at p99; 53 (0.5%) took over 10 seconds. The
foreground/manual limit is now **10 seconds**. Nothing else changed: same
"Refreshing took too long" message and Try again, same start after the
HealthKit read. New 1.1.3 release note.

**Contract:** native only, no API or database change.

**Reaching App Store users:** the limit (12 Oct) and this change are on
`develop`/`preview` paths only. App Store builds come only from `main`, so 210
users keep spinning until 1.1.3 ships. Force-quitting and reopening clears a
stuck refresh on 210.

**Open on saved data (15 Oct):** the app already restored cached Fights, the
profile and today's Steps at launch, but the full-screen spinner waited for
Supabase Auth's initial session. With default options supabase-swift 2.55
refreshes an expired access token (1 hour) over the network before emitting it,
so most opens needed the internet before anything showed: a stalled connection
kept the spinner up for its timeouts and retries, and offline the failed refresh
emitted no session, which showed Welcome as if signed out. The client now sets
`emitLocalSessionAsInitialSession: true`: the saved session is emitted at once
and an expired token refreshes in the background. API calls still go through
`freshAccessToken()`, which refreshes first; Realtime and Functions get the new
token on `tokenRefreshed`. A network failure keeps the saved session; a revoked
refresh token still signs out. A Fights refresh that fails (offline, server
error) keeps the saved fights and now shows "Not up to date. Check your internet
connection." with Try again on Fights, a Fight and Profile; before, only the
time limit showed a notice. A later successful refresh clears it. New 1.1.3
release note.

**Not covered:** a hung Supabase Auth token refresh ignores the 10-second
cancel (the library runs it in its own task with retries). Not seen in the data.

## Fight Marc (founder fight): prepared 14 Oct 2026

Marc asked (11 and 14 Oct) that every new user can fight him 1v1 on Steps, repeating, most
steps wins, no prize. Each user sees only their own fight against him. He sees every
challenger on one admin page. Decisions: 30-day rounds from the day the user joins, new
users only (offered in onboarding), one tap records consent, and no wait for the Steps sync
rework. That rework (#376) landed first: the activity sync still uploads daily Steps, which
is what scores Marc, so nothing here changed for it.

**Why Marc is not an ordinary member of hundreds of 1v1s:** his phone would run about 31
Apple Health queries per fight on every sync, `POST /api/v1/healthkit/steps` takes at most
100 fight totals and rejects an upload that leaves out a live fight, and his snapshot,
pushes, Feed, profile access and rivalry would fill with every challenger.

**Design: a virtual opponent.** Migration `20261014140000_founder_fights.sql` adds
`fight_series.host_id` and `fights.host_id` (copied to every round), with one series per
user and host. Marc is an accepted member of every round, so older builds show a normal 1v1.
The backend scores him from his stored daily Steps (`private.activity_metrics`, scope `day`):
the sum of the round's dates, published through the same snapshot path as a phone upload.
That runs for all his founder rounds whenever his phone's activity sync stores daily Steps,
and once when a round is created. His score is complete once the round's last date is.
Rounds run on GMT days (his phone stores GMT days; no daylight saving, so repeating rounds
keep midnight bounds) and last 30 days. Matching dates rather than instants keeps every day
counted while his phone is in another zone. The challenger owns the series and can rename
it, but its schedule, visibility and repetition stay fixed; older Edit screens still send
those fields, so the server ignores them instead of rejecting the save.

- `POST /api/v1/founder-fight`: idempotent, one series per user, returns `{ id, state }`.
  The founder id per environment is in `web/lib/types/fights/founder-fight.ts`, resolved with
  `readEnvironment`.
- `GET /api/v1/admin/founder-fights`: admin only. Each challenger's current round (day,
  their Steps, Marc's Steps, or `left`) and Marc's wins, losses and draws over finished
  rounds.
- Founder rounds are left out of Marc's upload context, Steps sync check, snapshot, due-fight
  closing, live-update pings, reminders, daily status and pushes. They create no Main Feed
  visibility, Feed activity, tag or mention eligibility, current-opponent profile access,
  record, rivalry or share event, in either direction, and no admin social metric counts
  them.
- Nobody can invite or join into a founder fight. Leaving it, or removing anyone from it,
  pauses the series; the owner does not need a successor there.
- App: a "Fight Marc" page in onboarding ("Fight Marc" or "Not now") after Apple Health and
  the companion, right before the Everybody page; both share step 5. Admin tab: "Founder fights" lists every challenger. Release note
  1.1.3, 14 Oct, English and French.

**Host view (14 Oct, Marc):** every round Marc hosts is one card at the top of his Fights
tab, with the challenge name and "Leading 12 of 20". Tapping it shows the same summary and
each 1v1 as a normal Fights card under the challenger's handle; tapping one opens the
normal fight screen. It is keyed on `host_id`, not on Marc, so a future host of any
challenge gets the same card. `POST /api/v1/fights/snapshot` and `/refresh` return an
additive `hosted` summary (null for everyone else) and accept an optional `hosted: true`
that returns only the caller's current hosted rounds where both racers are still in, in the
same shape. Older builds never send the flag and ignore the field. The admin menu cannot make
a founder round public, and so cannot suggest it. In a round, Leave is still shown to the
host: it ends that challenger's series. No release note: only hosts see this.

**Known limits:** if Marc's phone does not sync within the 24-hour final sync grace after a
round ends, his last synced total counts (since 15 Oct 2026; before that he forfeited). While his phone is in another zone, his days are that zone's
local days. A new round shows Marc at 0 until his phone's next sync. A result appears at
the challenger's next refresh, or when the grace ends.

**Everybody fight on production is full:** read-only on 14 Oct, `PGG7` had 50 of 50
accepted or deferred members (the cap), 11 more invited who cannot accept, and 81 profiles.
New users already see "Couldn't accept." on that onboarding page. Marc removed the cap on
21 Oct 2026: fights have no member limit. The apps still handle `fight_full` from older
servers. The new backend never sends it. Production stays capped until `preview` merges to `main`.

**Contract:** `/api/v1` unchanged for every installed build. Two new endpoints; no request or
response field changed. Read-only `/api/app-release` on 14 Oct: production latest 1.1.2
(210); staging latest 1.1.1 (201), review and internal 1.1.3 (224); enforcement off. Those
builds never call the new endpoints. For them a founder round is an ordinary 1v1. Marc's
own builds get fewer fight windows and fights, which they already handle. An owner leaving
from an older build still sends a successor, which the server ignores for founder series.

**Deployment order:** migration (additive columns, three replaced trigger and policy
functions), then backend, then the app. The new backend reads `host_id` in the snapshot,
upload context, Steps sync, closer and outbox, so confirm the migration has applied before
the backend promotes; both run from the same merge. No founder round exists until the new
backend creates one, so an older backend instance never sees a `host_id`. Do not roll the
backend back once founder rounds exist: older code expects Marc's phone to upload a total
for each of them and would reject his Steps sync.

**Verification (local):** web typecheck and all 449 unit tests passed. On a disposable
local Supabase rebuilt from every migration, in CI's order: schema lint clean, build 113
compatibility 1 of 1, pgTAP 316 of 316 (including `supabase/tests/founder_fights.sql`: no
fight or Feed ping to the host, no Main post visibility through a founder round),
`test:database` 109 of 110, then with direct access closed pgTAP 18 of 18 and
`test:database` 108 of 110 with 1 skipped (after merging develop at 21f52d57). The one failure in both runs, "every admin
dashboard card and chart runs on the migrated schema", fails the same way with develop's code
on that database (local clock skew), so CI decides it. The skipped case renames a founder
fight; with direct access closed every service-role fight update already fails on
`allow_score_correction`, which predates this change. The founder-fight integration tests
cover scoring from daily rows, rescoring on his activity sync, completion with his phone in
another zone, no push queued for him at the end of a round, idempotency, his Steps sync with
no founder totals, his source left untouched by signups, the upload context, invite, join and
edit guards, the admin list, leaving pausing the series and the next round keeping its host.
The Feed, mention, push, profile and admin cases cover the exclusions. iOS simulator build of
the FitFight scheme succeeded, and every iOS CI script, localization and API contract check
passed. Not deployed; no staging or production check of the new code.

---

## App Store 1.1.3 with both in-app purchases, prepared 14 Oct 2026

**Apple (checked in App Store Connect, 14 Oct):** two consumables, both complete
with English and French names, a review screenshot and review notes, available
in all 175 territories with France as the price base:
`com.fitfight.mvp.special` at EUR 0.99 and `com.fitfight.mvp.custom_character`
at EUR 2.99. Both are "Prepare for Submission": Apple reviews a first consumable
only with a new app version. Paid Apps Agreement, Mercury bank account and W-9
are Active. The updated Apple Developer Program License Agreement is not accepted
yet, which blocks every submission.

**Review blocker fixed in code:** App Review signs in with its own Apple Account
and buys in Sandbox against production. Production has no
`APPLE_IAP_REVIEW_USER_IDS`, and a list could never name a reviewer in advance,
so the reviewer's charge failed verification. Now a Special or character charge
that names Sandbox moves an account with no purchases to the Sandbox shelf, and
the charge is verified there by Apple's signature. On production this works only
while the release registry (`testflight-latest/releases.json`, refreshed every
15 minutes) lists a production build in review. The allowlist is removed.
App Store users only make Production charges.

**Real charge after Sandbox purchases (fixed in code 20 Oct 2026):** Marc
bought two characters in Sandbox on production on 15 Oct, which locked his
account to the Sandbox shelf. His later real App Store purchase was then
verified as Sandbox and failed with "Apple purchase signature could not be
verified", so the app showed Purchase pending forever. A Production charge now
moves the account back to the Production shelf. His production account row was
moved by hand on 20 Oct so his pending charge can be claimed before the deploy.

**Accepted risk:** during a review window, a TestFlight tester who rewrites the
app's traffic could buy in Sandbox for their own production account and get a
Special or a custom character free. This needs deliberate tampering and ends
when the review ends. The 23 Sep design accepted the same risk without a window.

**Contract:** no API or database change. Purchase requests and responses are
unchanged.

**Release prep:** the App Store workflows name 1.1.3. Review notes and the
promotional text no longer say the app has no purchases.

**Checks (local):** `npm run typecheck` and all 445 backend unit tests passed,
including a new Sandbox-claim test. The rewritten `specials.integration.ts`
review-shelf test needs the disposable database in CI. No genuine Sandbox
purchase has been verified on a device.
## Admin dashboard: Churn tab and local-time opens heatmap, prepared 14 Oct 2026

Marc asked for churn numbers, weekly and monthly, with a trend and charts. He
also asked for the opens heatmap in each person's time zone, counting people
instead of opens.

**Server:** a new `churn` section (Churn chip after Retention). A person churned
when they were active in the 7 (or 30) complete days before the latest 7 (or
30) and not active in the latest. Two meanings of active:

- **App opens**, as Weekly and Monthly active users. Cards: Weekly churn,
  Monthly churn, Weekly churned users, Monthly churned users. Charts: weekly and
  monthly churn over time, weekly users gained and lost (New, Came back, and
  Stopped below zero), and weekly churn for people in a live fight against
  people with none.
- **Phone syncs**, as Retention: a complete Apple Health step day. Cards: Weekly
  and Monthly sync churn. Chart: both over time. A phone stops syncing when the
  app is deleted or Health is turned off.

Production deleted sync reports until 1 Oct and kept the last reports of people
who left, so churn by app opens reads only periods from 2 Oct 2026: weekly
numbers show from 16 Oct, monthly numbers from 1 Dec, and their comparisons a
week (or 30 days) later. staging.fitfight.app pruned until it moved to newer
code after 11 Oct, so staging reads high for a while. A returning phone uploads
the days it missed, so older sync churn drops when people come back.

The Engagement heatmap "When people open the app, last 30 days" now counts the
people who opened the app at least once in each weekday and hour, in their own
saved time zone (Paris when it is missing or invalid), instead of all opens in
Paris time.

**Compatibility:** additive `section` value in `contracts/openapi.yaml`. The
response shape does not change, and there is no migration. The app draws chips,
cards and charts from the payload, so builds from 30 Sep 2026 on show the tab
with no app build. No release note (admin only).

**Verification (local):** web typecheck and all 444 unit tests passed. The
dashboard database test passed on Postgres 16 with all 64 migrations. It now
adds a phone that stopped syncing and checks that Weekly sync churn counts it;
it failed when churn ignored the latest week. A seeded copy with 11 people and
known open and sync days gave the expected values: weekly churn 33.3% against
100%, monthly churn 66.7% against 0%, sync churn 50%, gained and lost 1, 2 and
-1, churn by fight 0% and 50%, and chart end points equal to the cards. The
heatmap counted a person once per cell and moved a New York person to 06:00.

**Live deployment:** Marc asked for a PR into `develop` on 14 Oct. Nothing is
merged or deployed. A `preview` merge deploys the preview server, which serves
both dashboard environments.

## Steps sync: fewer HealthKit reads, Steps-only history (prepared 14 Oct 2026)

Marc asked for each day to be read once for all Fights, and for the app to stop
uploading every activity type other than Steps.

**Code:** a Fight upload now runs one exact window query per Fight (the score),
one exact query for the Fight's first day, and one shared merged daily read per
Fight time zone for the later days. Three month-long Fights on day 25 drop from
about 78 HealthKit queries to 7. Earlier checkpoints never exceed the score,
because summed days can drift a few steps from Apple's window total. The
activity sync uploads daily Steps only: no other metric, workout summary or
deletion. It rereads from 7 days before the last acknowledged upload, so a
phone that missed syncs for days leaves no gap. Only Steps registers for
background delivery. The upload contracts are unchanged, so no backend or
database change is needed and older builds keep working. Profile's own activity
screen still reads workouts directly from Apple Health on the phone.

**Evidence for 7 days (staging, 14 Oct 2026):** across 53 people's Fight
checkpoints, a finished day still changed later in 6.8% of reads 0-12 h after
midnight, 3.6% at 12-36 h, 2.2% at 60-72 h, 0.8% at 108-120 h and 0.3% at
132-144 h. No day read 144 h or more after midnight ever changed (1,919
reads). Late changes are rare but large: a few hundred to about 2,900 steps.
Fights still close 24 h after they end, so a rare late Watch sync can miss the
result; Marc kept that grace period.

**Verification (local):** simulator build and `scripts/test_fight_chart_scores.py`
passed, including a new overlapping-Fights case. Not on TestFlight yet.

## Referral free characters and website sign-in, prepared 14 Oct 2026

**Product (Marc, 14 Oct 2026):** free characters come only from referrals (and
Marc's admin gifts). For each new friend you refer, you and the friend each get 1
free character when the friend connects Apple Health; no monthly limit. New accounts
get none on their own, and every unused free character given before today is taken
back. A free character makes your own animal or unlocks any Special. The custom
character price on the website is EUR 2.99, matching the App Store product.

**Code:**

- Migration `20261014120000_referral_free_characters.sql`: grants may be negative only
  for reason `taken_back`; one `taken_back` row per account cancels its unused free
  characters; `special_purchases` gains `free_claim_key` with nullable Apple columns
  behind a funding check (same shape as free custom characters). No row is changed
  or removed.
- `POST /api/v1/referrals` counts only accounts created at most 7 days earlier and
  adds `account_not_new`.
- `grantReferralFreeCharacters` (one insert, keyed by the friend's id, so it is
  idempotent) gives `referral` to the referrer and `referred` to the friend once the
  friend has an Apple Health steps day above 0. Only referrals recorded since 14 Oct
  2026, within 7 days of the friend's signup, pay, so old referrals pay nothing. It
  runs after a claim, after each HealthKit upload (`after()`), and in the 15-minute
  `close-fights` sweep. The referrer gets one push: "<friend> joined FitFight" /
  "You have a free character." (French too), respecting
  `notification_preferences.enabled`; a failed push is logged and not retried.
- `GET /me/custom-characters` stops adding the `signup` grant and adds
  `referral_pending`. New `POST /me/specials/free` (Idempotency-Key,
  `{ companion_id }`). New admin `GET /admin/free-characters` lists referral grants.
- `POST /auth/google`: `access_token` is optional, because the website's Google button
  gives only the ID token.
- Website: `/r/<code>` and `/fr/r/<code>` show Sign in with Apple (Services ID
  `com.fitfight.mvp.web`, popup) and Sign in with Google (the project's existing Web
  client), sign in to Supabase with the ID token, and save the referral at once. Then
  the download step says to sign in with the same email. An older account is told
  so and sent to the app. "Download without the free character" keeps the old flow.
  Pricing copy: Make it yours EUR 2.99, "Invite a friend and you each get one free."
- App: sign-up order is Username, Apple Health, Companion. A referred friend sees
  "Connect Apple Health to get the free character from your friend's invite", and the
  Companion step reloads until it arrives. The companion picker shows "N free" and
  "Unlock with 1 free" on Specials. Refer a friend explains the reward. Admin → Free
  characters is now a row that opens the gift card and the referral list. Three
  1.1.3 release notes; the 12 Oct note no longer says every account gets one.

**Contract:** additive. Older apps ignore `account_not_new` and `referral_pending`,
never call the new routes, and still claim from a reopened link. Older builds
during onboarding keep their page order. Order: apply the migration, then deploy
the backend, then ship the app. Between the migration and the backend deploy on
staging, the old backend can still add a `signup` grant for an account that opens
the store; check `select * from private.free_character_grants where reason = 'signup'
and created_at > <migration time>` after the deploy.

**Verification (local, 14 Oct):** local Supabase (CLI 2.109.1, Colima) applied the
migration; a seeded check took back exactly the unused grants. Strict TypeScript,
the new `free-characters.integration.ts` (7-day rule, steps rule, once per referral,
concurrent grants, sweep, muted and deleted referrers, free Special and wearing it,
negative grants) and the updated referral and custom-character database tests passed.
Against `next dev` and the local stack: an old account got `account_not_new`; a new
friend's claim then an Apple Health upload gave both grants once; the referrer
unlocked and wore a Special for free; the admin list showed the grant. All 444 unit
tests passed; 101 of 102 database tests passed, and the one failure (admin dashboard
cards across periods) fails the same way on unchanged `develop` locally. The
`FitFight` scheme built for the iOS Simulator with Xcode 27, and the native script
checks passed, including new onboarding-order and free-Special cases. The referral
page rendered in English and French with both buttons (the Google button text stays
English until the origin is registered). Not run: a real Apple or Google sign-in
(needs Marc's setup below), a push on a device, and GitHub CI.

**Known risk:** the steps condition trusts the uploaded steps, so one person with a
second account and a scripted upload can earn characters. Add a stricter signal
(steps on two days, a joined Fight) if abuse shows up in the admin list.

**Live:** nothing deployed.

**Marc's setup (staging and production), done by Marc on 14 Oct 2026, not yet checked with a real sign-in:** an Apple Services ID
`com.fitfight.mvp.web` grouped with the App ID `com.fitfight.mvp`, domains
`fitfight.app` and `staging.fitfight.app`, return URLs `https://fitfight.app/` and
`https://staging.fitfight.app/`; add it to the Apple provider client IDs in both
Supabase projects; add `https://fitfight.app` and `https://staging.fitfight.app` as
JavaScript origins on each project's existing Google Web client, and publish both
Google consent screens (both now published). No Supabase redirect URL is needed
(ID-token sign-in, no redirect).

## Race Day home page: prepared 12 Oct 2026

Marc picked the Race Day landing page design (round 2, design 6) and asked to
ship it with a wider hero and the phone only, without the race art.

**Code:** `/` and `/fr` now render one shared page from `web/components/landing/`
in English or French. Sections: hero with a tappable phone (Fights, New, Feed,
Feedback and Profile screens; text left and phone right on computers, stacked
on phones; on computers the hero fills the first screen), steps recorded, what it is, the goal, how it
works (the five New fight steps, nothing is saved), companions (pick one of the
30 Specials and see its five poses; people in the mockups wear Specials too), fight options, pricing, FAQ with search,
and a closing card. All people, fights and posts are fictional. The download
buttons keep the App Store link in production and the TestFlight dialog on
staging. The pricing card shows Specials (EUR 0.99, buy any and keep it) and
Make it yours (EUR 4.99, the first one free) as coming later. Images are WebP copies of the bundled app artwork
in `web/public/landing/`. The old home page styles and `total-steps.css` are
removed. The browser tab, `favicon.ico` and iPhone home-screen icons now use the
app's FF icon instead of the older arch mark. No API, database, app or release setting changed.

**Published figures (Marc chose option A, 12 Oct 2026):** the public steps
total stays. The privacy policy, English and French, effective 12 Oct 2026,
now says FitFight may publish anonymous, aggregate figures on fitfight.app,
such as the total Steps recorded. Marc accepted the remaining risk under Apple
guideline 5.1.3 (HealthKit data in marketing) for this anonymous total. A
"change in steps after joining" figure was tried and removed at his request.

**Verification (local):** web typecheck, all 438 unit tests and the CI privacy
disclosure check passed. A production build kept `/` and `/fr` static with
hourly revalidation. Against `next start` and a disposable Postgres, both
languages rendered at 393 and 1440 pixels wide with the sample steps total;
the phone tabs, the New fight steps, the companion picker, the FAQ search and
the staging TestFlight dialog worked in Chrome.

**Live deployment:** none. Nothing is merged or deployed.

## Free characters, prepared 12 Oct 2026

**Product (Marc):** no credits. Each account has a number of free characters
("1 free"). Every account, current and new, gets 1 (changed 14 Oct 2026: only
referrals and gifts, see above). Marc can give more from the
app. A later "beat Marc" challenge can add one the same way. Onboarding can
create one and moves on at once; the push and the Fights card say when it is ready.

**Code:**

- Migration `20261012200000_free_characters.sql` adds `private.free_character_grants`
  (user, quantity, reason `signup` or `gift`, giver, operation key). Rows are never
  changed or removed. A free character is a `custom_character_purchases` row with
  `free_claim_key` instead of the Apple columns, which become nullable behind a
  check, so it uses the same three portraits, choice, poses, reconciler and pushes.
- Remaining = sum of grants minus free characters created. The first
  `GET /me/custom-characters` adds the one `signup` grant (unique per account).
- `POST /api/v1/me/custom-characters/free` (`Idempotency-Key`, `{ description }`)
  returns the paid claim's `{ purchase_id, refunded }`; `409 no_free_characters`
  when none are left. The app then calls `/advance` in the background.
- `POST /api/v1/admin/free-characters` (`Idempotency-Key`, `{ quantity, username }`
  or `{ quantity, everyone: true }`), FitFight admin only.
- App: "N free" on the create screen and on the Create your own tile, "Create for
  free", four idea cards (real prompt and the portrait it gave, see
  [Blend workflows](blend-workflows.md#free-characters)), "Or create your own" on the
  onboarding companion step, and a Free characters card at the top of
  Profile → Dashboard → Admin. A 1.1.3 release note in English and French.

**Contract:** additive. The store adds `free_characters`; builds that decode it
read a missing field as 0. Older builds ignore it and still show the price; a
free character appears to them like a paid one. Both routes are in
`contracts/openapi.yaml`. Order: apply the migration, then deploy the backend
(it reads the new table and column), then ship the app.

**Verification (local):** strict TypeScript and all unit tests passed. A local
Supabase stack (CLI 2.115.0) applied every migration; all database tests passed,
including a new free-character case (signup grant once, claim replay, no free
left, another account's key, gift by username and to everyone, gift replay, the
funding check). pgTAP (308) and schema lint passed. Localization and native API
boundary checks passed, and every changed Swift file parses (Swift 6.0.3, Linux).
Not run: the iOS simulator build, which needs CI on a PR, and a device check.

**Live:** nothing deployed. On 12 Oct the new route answered 404 on staging,
preview and production, as expected. TestFlight builds call staging.fitfight.app,
which must follow `preview` before they get free characters; the admin card on a
staging build writes through the preview server. Giving to production accounts
needs the App Store build.

## Lighter background sync and refresh time limits, prepared 12 Oct 2026

Marc saw about 200 background sync attempts per person each day in
`private.healthkit_sync_attempts`. 84% of the background attempts only waited
for another upload, and 7% stopped at the 25-second limit, often after iOS
suspended the app. Some attempts and refreshes lasted minutes or hours. 3,131
activity syncs failed with HealthKit error 5 (authorization not determined).

**Code (native only):**

- An observer call answers HealthKit at once and records nothing while a sync
  runs, or for 15 minutes after a successful Steps upload. One upload reads
  every type, so no data is skipped.
- Requests that carry a sync trace time out after 120 seconds without data.
- A foreground or manual refresh stops its network part after 30 seconds.
  Fights, a Fight and Profile then show "Refreshing took too long" with Try
  again. The limit starts after the HealthKit read, so the permission sheet does
  not count.
- A refresh holds an iOS background task, so leaving the app lets it finish.
- A cancelled sync caller now cancels the shared sync.
- A foreground refresh shows the Health permission sheet again when some read
  types were never requested. iOS lists only the new types.
- HealthKit error 6 (phone locked) records `protected_data_unavailable`, not
  `sync_failed`.
- Three 1.1.3 release notes, in English and French.

**Contract:** no API, response or database change. The diagnostics endpoint
receives fewer attempts.

**Verification (local):** `scripts/check_localizations.py` and
`scripts/check_native_api_boundary.py` passed. Swift 6.0.3 on Linux parsed every
changed Swift file. It compiled and ran `scripts/test_native_state.py` with a
stand-in for the Apple-only `AppLocalization.swift`: all 127 checks passed,
including 2 new ones, and `develop` failed both new checks. A stub check compiled
the changed `syncToBackend` and showed that a cancelled caller stops the shared
sync. No iOS simulator build ran, because CI compiles iOS only on a pull request.

**Still needed:** the iOS simulator build in CI, a TestFlight check of the
permission sheet and the Try again notice, and the attempts queries after the
release.

## Specials for everyone, one consumable, prepared 12 Oct 2026

**Product (Marc):** Specials are no longer one of a kind. Anyone can buy any Special, an account can own many, and there are no holds, Taken, or one-per-account limit. Every Special is one charge of the consumable `com.fitfight.mvp.special` (EUR 0.99, being created in App Store Connect by someone else); the server records which Special each charge unlocked.

**Code:** Migration `20261012150000_specials_for_everyone.sql` adds `private.special_purchases` (account, environment, `companion_id`, unique transaction id, `revoked_at`, evidence) and widens `private.require_special_ownership` so a profile may equip a Special when the account owns it through a non-revoked purchase or an edition already owned under the old model. Nothing is deleted; `special_editions` and `special_transactions` keep every row. New `POST /api/v1/me/specials/purchases` takes `{ companion_id, signed_transaction }`, verifies the consumable against Apple's current record for this account token, and returns the existing `SpecialClaimResult`. A replay returns the Special the charge first unlocked. App Store refund notifications revoke that one purchase and unequip the Special only when no other ownership remains. The native picker saves the chosen Special before Apple's sheet, shows "Buy for" with StoreKit's price or "Yours", and keeps the picker open after buying. An unfinished charge whose choice was lost unlocks the next Special picked without paying again. Restore purchases finishes unfinished charges and re-reads the server.

**Compatibility:** Additive. `GET /api/v1/me/specials` keeps every field and adds `product_id`; editions now report only `available` or `yours` (never `taken`, `reserved` or `refunded`), and `purchases_enabled` stays `true`. Older builds (206 to 222, production 210) still decode it and can equip owned Specials. Their `POST /checkout` `reserve` now returns `410 special_update_required` with "Update FitFight to buy Specials." before Apple can charge; `cancel` returns `{ saved: true }`. Legacy per-Special non-consumables (Sandbox only) still record through `/transactions` and notifications, never newly sold. Deploy order: migration, backend, then the app.

**Checks:** Strict TypeScript and all 443 backend unit tests passed. Native Special purchase, companion state, localization and API boundary checks passed; the companion preview simulator build succeeded. The rewritten `specials.integration.ts` needs the disposable database (`npm run test:database`) and was not run here. No migration, deployment, App Store or TestFlight change was made.

## No on/off switches for paid features: 12 Oct 2026

Marc removed the `APPLE_SPECIALS_ENABLED`, `APPLE_CUSTOM_CHARACTERS_ENABLED` and
`BLEND_ENABLED` environment switches. Sales are open wherever the Apple keys are
configured, and Blend starts wherever its key and workflow ids are configured.
Apple's own review is the gate: unapproved products never load in StoreKit, so
the app shows "Purchases unavailable" until approval. `purchases_enabled` stays in
the API (always `true`) for older builds.
## TestFlight syncs card for the admin, prepared 12 Oct 2026

**Removed from the app 14 Oct 2026** at Marc's request: the card, its sheet and
the native client for the route are gone. The `GET /api/v1/admin/recent-syncs`
route stays, because installed staging builds still call it.

On TestFlight, Marc saw a person in the app-wide Fight who synced 45 minutes
before. That person should use the App Store version, which uses production.
Marc asked for a number on Fights, only in the staging app, with the names on tap.

**Code:** new `GET /api/v1/admin/recent-syncs` lists every account whose Apple
Health upload reached the server's database in the last 7 days
(`data_sources.last_success_at`, provider `apple_health`). Newest sync is first,
and deleted accounts are left out. Only the FitFight admin (`marc`, `rad`) can
read it. Anyone else gets 403. On the staging build, the admin's Fights tab shows
a card under the header: the count, "Synced on TestFlight" and "Last 7 days". A
tap opens the names, usernames and the time since each last sync. The card reads
the preview server, like the Admin tab. App Store builds, other people, the
companion preview and screenshots do not get the card, and it takes no space for
them. Admin only, so the copy is English only and there is no release note.

**Contract:** additive route in `contracts/openapi.yaml`, with
`contracts/fixtures/admin-recent-syncs.json`. No existing route, response or
table changes, and there is no migration. Older builds never call the route.
Read-only `/api/app-release` at 10:16 UTC on 12 Oct: staging latest 1.1.1 (201),
review and internal 1.1.3 (222); production latest 1.1.2 (210), no candidates;
`enforced: false` on both. The preview server answered 404 for the new route,
as expected before deployment.

**Verification (local):** web typecheck and all 439 unit tests passed. A local
Supabase stack (CLI 2.115.0, as in CI) applied every migration and passed all 100
database tests, including the new `recent-syncs.integration.ts`. It checks the
7-day window, deleted accounts, the order, 401 without a session, 403 for a
non-admin and 200 for the admin. It failed when the window was 9 days and when
the admin check was removed. Swift 6.4 on Linux compiled and ran the native
contract test with the new fixture, using a stand-in for the Apple-only
localization file. It failed on a renamed field. The changed Swift files parse,
and the localization, native API boundary and contract YAML checks passed.
[PR #357](https://github.com/slooowshutter/FitFight/pull/357) CI passed: the
simulator build and native checks, migrations and database tests, web tests,
screen renders and Vercel. Not run: a device check.

**Live deployment:** Marc asked for a PR into `develop` on 12 Oct. Nothing is
merged or deployed. A `preview` merge
deploys the route to the preview server and uploads a staging TestFlight build
with the card. `main` is not needed, because App Store builds never show it.

## Admin dashboard: card pages and sync time percentiles, prepared 11 Oct 2026

Marc asked to see a definition and an example for each card, like the charts.
He asked for cards with only the name, the number and the change, and for all
the details on a tap. He also asked for more percentiles on the sync time
chart, lower and higher than P50 and P90.

**Server:** every card now has a `definition` and an `example`. The definition
says what the card measures and what it compares with. The example reads the
number in a sentence, for instance "52 people opened the app in the last 7
days, against 47 in the 7 days before." A card without a value has no example.
The App section's sync time chart is now "Sync time: P10 to P99", with seven
lines: P10, P25, P50, P75, P90, P95 and P99. Chart and card sentences now say
"1 day" and "1 time" when a value shows as 1.

**App:** a card shows its name, its rounded number and its change. Its note
moved to the card's page. A tap opens that page: the card name in the bar, the
exact number, the change, the previous number, "What it shows", "In numbers",
and the note with the query time. Before, a tap switched the card to the exact
number. The chart page and the card page share one view. Admin only, no release
note.

**Compatibility:** additive. The two card fields are optional in
`contracts/openapi.yaml`. The fixture has one card with the texts and one
without, and the native contract test decodes both. Older builds ignore the new
fields and keep the note on the card. The new percentiles reach every build,
because the server defines the chart.

**Verification (local):** web typecheck passed. The dashboard database test
passed on Postgres 16 with all 61 migrations. It now also checks that every
card has a definition, that a card has an example only when it has a value,
that no sentence prints `undefined` or `NaN`, that the app opens card reads as
a full sentence, and that the sync time chart has the seven lines in order.
Every card sentence was read with fake values (1, 0, negative, 1.04 and large)
and on a seeded copy. The Swift files were parsed with Swift 6.3.3 on Linux,
and the native contract test compiled and passed there. The SwiftUI views
compile only in CI.

**Live deployment:** not merged or deployed. After a `preview` merge, the
preview server sends the texts and the new percentiles to every build. The card
page needs a new TestFlight build.

## Admin access for username rad, prepared 11 Oct 2026

Marc asked to make his wife an admin. She works on the app with him. Her
username is `rad`.

**Code:** the server list (`fitFightAdminHandleValues`) and the app
(`SessionStore.isFitFightAdmin`) accept `rad` next to `marc`. She gets the
Dashboard Admin tab, the debug menu, Settings → Developer with Broadcast, the
App Store strip with the build, and feedback archive, delete and Cursor fix.
Fight management, suggested Fights, profile measurements and AI grants still
trust only `FITFIGHT_ADMIN_USER_ID`, so she does not get them.

**Risk:** people can change their username. If `rad` is free on staging or
production, the person who takes it becomes admin there, like `marc` today.

**Compatibility:** no API, database or copy change. Web typecheck and all 438
unit tests passed. Swift was not compiled here; CI compiles it.

**Live deployment:** Marc asked for `develop` and `preview` on 11 Oct 2026. The
`preview` merge uploads a staging TestFlight build and deploys the preview
server, which serves the Admin tab data. Feedback admin and Broadcast call
staging.fitfight.app, which still serves a deployment from before 1 Oct
(`/api/v1/environment` answered 404 on 11 Oct). They work for her only after
staging.fitfight.app follows `preview` (Marc's open Vercel action below). The
App Store app gets this only after `main` and an App Store release.

## Paid character: three portraits, server-side progress, ready push, prepared 11 Oct 2026

**Code:** A purchase from a current app sends the description with the Apple claim, so the server saves it with the purchase. It then draws three portraits with the pinned avatar workflow (three runs, about $0.09 each). The owner picks one; the other two stay in `private.custom_character_portraits` with no `selected_at`. Only the chosen portrait feeds the five-pose fitness run. Generation no longer needs the app open: `/api/internal/ai/reconcile` now runs every minute on production Vercel Cron (the `blendai` Enterprise team allows it), and a run that settles during reconciliation advances its character in the same call. A new GitHub Actions workflow, `ai-reconcile.yml`, calls staging (and production as a backup) every 5 minutes, because Vercel Cron never runs on Preview. Each "Your character is ready" push (portraits ready to choose, then poses done) is sent at most once through the existing APNs client, honoring the global notification switch. A paid run is exempt from the free three-per-minute cap and from the one-unresolved-request rule within its own purchase. The native screen shows three steps, the three portraits to pick from, a support link for `needs_support`, and keeps working after you leave. `PaidCharacterProgressCard` is ready for Fights. `CustomCharacterPurchases` exposes `inProgress`, `unseenReady`, `portraitURL` and `candidateURLs`.

**Contract:** Additive. Store, `/advance`, and `/choose` progress rows gain `phase`, `portrait_url` and `candidates`; `status` keeps its six values, so the choice reads as `generating` to older builds. The claim body accepts an optional `description`, and `/advance` accepts an optional `choose_portrait`. New `POST /api/v1/me/custom-characters/{purchase_id}/choose` takes `{ "candidate_id": uuid }`. Purchases started by older builds (no `choose_portrait`) keep the single-portrait flow. Migration `20261011120000_custom_character_portrait_choices.sql` adds the portraits table and two push timestamps, and marks finished characters as already notified. It must be applied before the backend deploys. The backend must deploy before a build that sends `description` with the claim, because the old claim schema is strict.

**Checks:** Strict TypeScript and all 438 backend unit tests passed. A new disposable-database case covers claim-time description, three parallel portraits, choice, and chosen-only poses; it needs `DATABASE_URL` and was not run here. Localization and native API boundary checks passed. The simulator build succeeded. No migration, deployment, secret or TestFlight change was made.

**Cron secret:** one `CRON_SECRET` value for Production, Preview and Development in Vercel, copied to the repository secret `CRON_SECRET` for the GitHub backup schedule. GitHub runs schedules only from `main`.

## Personal Dashboard empty on TestFlight, prepared 11 Oct 2026

Marc's build 218, just after midnight: Profile → Dashboard showed 0 steps on
every day, Profile's By sport showed 0, and the Fights tab showed "-" for won,
drew and lost while Profile showed 11-4.

**Causes:** (1) staging.fitfight.app, the backend of every TestFlight build,
still serves a deployment from before 1 Oct: `/api/v1/environment` (added 1
Oct) answers 404 there and 200 on the preview server. That old backend sends
no draws or losses. Profile falls back to wins and played; the Dashboard waited
for every history page instead. (2) The Steps tab and By sport read the last 56
days from Apple Health on the phone. A failed read showed every day as 0. The
server numbers on Profile (this week, average, best day) come from earlier
uploads, so uploads worked. Why the read failed is not proven; reading while
the iPhone is locked fails that way.

**Code:** the Dashboard Fights tab falls back like Profile: won = wins, lost =
played - wins, drew "-". The phone's Apple Health read does nothing while the
iPhone is locked and keeps the last numbers when the read fails; Profile reads
again when the app opens. No API, database or copy change.

**Marc's action (open since 30 Sep):** in Vercel, set staging.fitfight.app to
follow the `preview` branch. Until then TestFlight builds miss every backend
change since that deployment, for example exact won, drew and lost, the
environment strip, and the never-delete code.

**Verification:** Swift parsed locally and the localization check passed. CI
compiles the app and runs the native checks.

## Admin dashboard: chart pages and a day, week or month choice, prepared 10 Oct 2026

Marc asked to tap a chart and get its own page: the chart name on top, a back
arrow, a definition, and a sentence with a real number. He also asked to choose
the granularity of the charts over time.

**Server:** every chart now has a `definition` and an `example`. The example
reads one current number off the chart, for instance "41 people opened the app
on Fri 9 Oct. 50 opened it in the 7 days up to then, and 52 in the 30 days.", or
"3-5 fighters is the most common size: 22 fights out of 29." Date charts read the
newest complete day, week or month ("so far" when none is complete yet); totals
and states read now; breakdowns read their largest row. An optional `bucket`
(day, week or month) overrides the automatic bucket; each metric is computed per
bucket (counts add up, people count once, averages use every person-day, DAU is
the daily average). The response says which bucket it used. Companion names read
"Red Panda" instead of `red-panda`, and a monthly DAU no longer divides by the days
before sync history started.

**App:** a chart card has a chevron and opens a page: the chart name in the bar
(two lines when long), the back arrow, the chart taller, "What it shows" and "In
numbers". Reading values with a finger moved to that page, so a tap on a list card
always opens it. Under the period picker, Auto, Day, Week and Month choose the
bucket; Auto keeps the server's choice. Admin only, no release note.

**Compatibility:** additive. The new query parameter and response fields are
optional in `contracts/openapi.yaml`; the fixture now has one chart with the texts
and one without, and the native contract test decodes both. Older builds ignore
the new fields and keep the automatic bucket.

**Verification (local):** web typecheck, all 437 unit tests and the dashboard
database test passed on Postgres 16 with every migration. The test now also
checks that every chart has a definition, that no sentence prints `undefined` or
`NaN`, and that a chosen week bucket starts on Mondays. Every sentence was read on
a seeded copy at 30 days by day, 30 days by week, 90 days by month and a year by
day. Swift was parsed only; CI compiles it.

**Live deployment:** shipped like the change below, on Marc's same request:
`develop`, then `preview` for the preview server and a staging TestFlight build.

## Admin dashboard: fixed cards, period only on charts over time, prepared 10 Oct 2026

Marc saw the cards change when he moved the period. He asked for cards on a fixed
weekly or monthly basis named in their titles, the period only on charts that
show change over time, more of those charts, the charts fixed, and the weak ones
removed.

**Server:** every card has a fixed span. "Weekly" is the last 7 days against the
7 before, "Monthly" the last 30 against the 30 before, and a card without either
word (Total users, Live fights) is now against 7 days ago. `days` sets only the
charts over time (`x_kind` date). They start no earlier than the first signup,
so 1Y and All no longer draw empty months before launch. They use whole days,
weeks or months and no previous-period overlay, and averages skip empty buckets
instead of dropping to 0. Activity charts start where sync history starts.
Every other chart names its span in its title ("last 30 days", "all time",
"now").

- Removed: duplicates (signups per week, steps per month, all-time steps over
  time, the rolling average, regions, opens by weekday and by hour, opens by
  version, the Engagement retention heatmap, the Social heatmap) and weak charts
  (account age, signups by weekday and hour, best single days, steps by region
  and weekday, Health history depth, fights by state and weekday, public vs
  private, rounds per series, media uploads, syncs per person-day, errors by
  status). Cards removed: best day and the two Health history cards.
- Added over time: onboarding by signup week, retention by signup week, signups
  with Apple Health, people with step data, steps on fight days against other
  days, users in a live fight, invites and joins, posts with comments and
  reactions in one chart, syncs by trigger, and notifications sent.

**App:** the period picker sits under the cards, over the charts over time, with
7D, 30D (default), 90D, 1Y and All; 1D and Custom are gone. The other charts sit
under Breakdowns; the server's first chart decides which group leads, so
Retention keeps its cohort curves on top. A new period keeps the cards and dims the charts until it
loads. A chart over time reads out the exact value under the finger, else the
latest bucket, marked "so far" while it is still filling, with that bar faded
and that point hollow. Several series stack as bars; lines take moss, gold and
ember (the colour-blind-safe order) with a dash each; cohort curves share one
moss ramp, newest strongest; heatmaps label about six columns. No release note
(admin only).

**Also fixed:** five French strings from the fight-leaving change (#347) were
missing, which stopped the iOS check before it compiled anything.

**Compatibility:** response shape unchanged, no migration. Older builds still
work: their cards no longer follow their period picker, and charts do (1D draws
7 days, as before).

**Verification (local):** web typecheck, all 437 unit tests and the dashboard
database test passed on Postgres 16 with every migration. The test now also
checks that cards are identical at 1, 30 and 3650 days, that 7 days gives 7
daily points, and that All starts at the first signup. A seeded copy (90
people, 50 days) checked every chart's numbers, and a copy with older signups
checked weekly and monthly buckets. Swift was parsed only; CI compiles it.

**Live deployment:** Marc asked for `develop` and `preview` on 10 Oct 2026. The
`preview` merge deploys the preview server, which serves both dashboard
environments, and uploads a staging TestFlight build with the new app layout.
`main` is not needed.

## Admin dashboard: user growth charts, prepared 7 Oct 2026

Marc asked for week-over-week and month-over-month growth on the Users tab,
right under the scorecards.

**Code:** the Users section gets two line charts first in its chart list:
**Week-over-week user growth** and **Month-over-month user growth**. Each point
is the % change in total users on that date against 7 (or 30) days earlier, so
each day is its own growth reading. Deleted accounts are not counted, and a date
with no users 7 (or 30) days earlier is left out. Long periods use the same
weekly or monthly points as every other chart. Server only: the app draws charts
from the payload, so no app build, contract or database change.

**Verification (local):** typecheck and all 204 query unit tests passed. The new
queries ran through `readAdminDashboard` on a scratch Postgres with fake
profiles for 7, 30, 90 and 400 days. The dashboard database test (every tile
runs on the migrated schema) runs in CI.

## One push per phone and local deadlines: prepared 5 Oct 2026

Marc, on TestFlight, got "2 pintes: One day left" twice on 5 Oct and "Tournée à la
félicita: Fight ended" twice on 2 Oct, both showing UTC times.

**Cause:** The 16 Sep beta import copied Fights into production, so both backends
mint the same recurring rounds with identical end times. TestFlight and App Store
builds share one APNs token, and production still had Marc's phone. Read-only
staging checks: each duplicate maps to a single staging intent key, and a staging
resend would reuse its collapse ID and merge on the phone. Staging closed the
2 Oct round and minted the next at 18:03:12 UTC, matching the first push; the
second came about two minutes later. Production's delivery log was not readable
from this workspace, so its send is inferred, not observed. Twelve recurring series
from before the import still run on staging, with 23 people. All 26 staging
profiles have no saved time zone, so push deadlines fell back to UTC.

**Code:** After responding, `POST /api/v1/device-installations` sends the token to
the other environment's new `POST /api/v1/device-installations/release`, which
revokes the matching installation with reason `other_environment` for whichever
account holds it. Push deadlines use the Fight's time zone, as its Details screen
does, instead of the profile's. Saving the phone's zone on the profile was not
used: the app splits Health days with the saved profile zone. See
[notifications](notifications.md#one-backend-per-phone).

**Contract:** Additive release endpoint with no session; body `{ "token": "<hex>" }`
(strict), response `{ "released": true }`. Registration's request and response are
unchanged, and a failing other backend cannot fail it. No app, schema or migration
change. Read-only `/api/app-release` on 5 Oct: staging latest 1.1.1 (201), review
and internal 1.1.3 (216), `enforced: false`; production latest 1.1.2 (210), no
candidates, `enforced: false`. Every one of those builds registers through the
unchanged route.

**Verification (local):** Typecheck and all 437 unit tests passed, including new
release, environment routing and no-wait registration tests. All 59 migrations
applied to a scratch Postgres 16 with Supabase stubs, and
`notification-controls.integration.ts` passed there. On that database, the real
outbox claimed a 24-hour reminder for an account with no saved zone and produced
"One day left. Ends Tue 6 Oct, 08:33." (French: "Fin : mar. 6 oct., 08:33."). A
release revoked only the matching token, across accounts.

**Deployment:** Both backends must run it: staging releases on production and
production releases on staging. Each phone is fixed at its next app launch.
Nothing has been committed, pushed, merged or deployed.

## Beta strip: prepared 29 Sep, revised 1 Oct 2026

Marc's P0 backlog item (24 Sep), built on his 29 Sep request: on the beta, show
a big Beta bar at the top. Tapping it opens the setting in Profile to switch back
to the other environment. The app learns it is on the beta from an API that reads
an environment table, not from a build flag alone.

**Code:** Migration `20260929190000_environments.sql` adds
`private.environments` with one row per Supabase project: develop is `beta`,
production is `production`. Both databases get both rows. Public
`GET /api/v1/environment` returns the row for the backend's own
`NEXT_PUBLIC_SUPABASE_URL` project, so develop answers `beta` and main answers
`production` with no dashboard step. The app calls it at launch. When the answer
is `beta`, a slim full-width strip reading Beta, Ember text on the Ember wash,
sits under the status bar on every tab. On 1 Oct Marc found the first solid
Ember block behind the status bar too loud and picked this strip over a slim
solid one. It takes layout space above the tabs because a top `safeAreaInset`
does not reach screens inside a `NavigationStack`: the first capture had it
covering the Fights and Feed titles, the Profile version label and the fight
detail's back button. Tapping it switches to Profile and opens Beta testing, the
same sheet as Profile → Settings → Preferences → Beta testing; its Return to the
App Store link is the way back. The answer is cached per API address, so the bar
shows at once on the next launch and an App Store install that replaces
TestFlight never inherits it. A failed call keeps the last answer. The build's
own backend setting is not used for the bar. Also on 1 Oct, Marc asked to see
which install he is on: the admin (username `marc`) also gets the strip on the
App Store version, neutral and reading App Store, and on both builds it adds the
version and build. Other App Store users see nothing, and the admin strip waits
for the backend's answer. English and French copy and a 1.1.3 release note are
included. Swift type names are unchanged.

**Contract:** Additive `GET /api/v1/environment`, no sign-in, returning
`{ "environment": "beta" | "production" }`, in `contracts/openapi.yaml` and
`contracts/fixtures/environment.json`. A project with no row returns
`503 config`. No existing route, response or table changes. Read-only checks on
29 Sep: staging `/api/app-release` lists latest 1.1.1 (201), review 1.1.3 (212),
internal 1.1.3 (213), `enforced: false`; production lists latest 1.1.2 (210), no
candidates, `enforced: true`. None of those builds calls the new route, and it
returns 404 on both hosts today. A new build talking to a backend without the
route gets 404 and shows no bar.

**Verification (local):** Web typecheck and all 427 unit tests passed. All 59
migrations applied to a Postgres 16 copy with Supabase stubs. The new
`environment.integration.ts` passed there: the query and the HTTP route answer
`beta` and `production` for the two projects without a token, send
`Cache-Control: no-store`, return 503 for an unknown project, enforce the name
check, and deny reads to `anon`, `authenticated` and `fitfight_backend_reader`.
It failed as expected when the develop row was flipped. The row-convention checks
(id, timestamps, update trigger) found no gaps. Localization, native API boundary
and destructive-SQL checks passed, and every native test script still extracts
its source without the new code.

**Verification (hosted simulator):** A throwaway branch, since deleted, built
the Debug app on GitHub-hosted `macos-26` and captured the fixture preview on an
iPhone 17 with the Beta answer seeded: Fights, a fight detail, New, Feed,
Feedback, Profile, and Beta testing in Night and Day
([run](https://github.com/slooowshutter/FitFight/actions/runs/36638237055)), then
the softer strip next to a slim solid alternative on 1 Oct
([run](https://github.com/slooowshutter/FitFight/actions/runs/36838149434)), and
the admin strip on beta and App Store with a non-admin control
([run](https://github.com/slooowshutter/FitFight/actions/runs/36889502829)). The
sheet shot comes from a preview-only launch shortcut that sets the same tab and
sheet as the tap. The build compiled the change. Without the Beta answer, Fights
matches the first run's capture pixel for pixel, so the layout change moves
nothing when the bar is hidden. Not yet verified: the CI database suite (lint,
pgTAP), a real tap, and the bar on a device.

**Rollout:** A `develop` merge applies the migration to the develop database.
The route ships with the backend on the next `preview` deployment; the bar
appears on TestFlight once `staging.fitfight.app` points at that deployment.
Production gets the table and route when `preview` is merged to `main`; App Store
builds then read `production` and show no bar. Marc asked for a PR on 1 Oct:
[#343](https://github.com/slooowshutter/FitFight/pull/343) into `develop`. No
merge, deployment or TestFlight upload has happened.

## Admin dashboard speed: prepared 1 Oct 2026

Marc reported the Fights, Social and App tabs timing out on production. Each tab
runs 20 to 30 queries, and requests the app had already given up on kept
running and holding the pool's 3 connections, so later tabs queued past 60
seconds.

**Code:** the route reuses a running or under-5-minute-old result for the same
environment, section and period (not when a tile failed). The read-only
production connection gets 10 connections instead of 3. Tiles take turns on the
connections and every note ends with the tile's own query time (`Took 1.2 s.`),
so slow charts on real data show up. Server only: no app build, no contract or
database change.

**Verification (local):** typecheck, all 431 unit tests and the dashboard
database test (every tile reports a time) passed.

**Live deployment:** pending.

## No automatic deletion left in the code: prepared 30 Sep 2026

Marc repeated the rule on 30 Sep: never delete data; only a user deleting their
own account removes it.

**Code:** the last two automatic cleanups are gone. AI HTTP logs are no longer
pruned after 7 days or past 100,000 rows (the nightly reconciler no longer runs
retention), and reserving an AI action no longer deletes finished unpaid
requests older than 7 days. A replayed action now gets its original request back
instead of "expired"; requests already deleted still answer "expired". The
database tests now check that these rows are kept and that account deletion
still removes them.

**Still deleting live until the servers run this code:**

- Production (`main`): Health sync reports (7 days or 100 per person), profile
  views (30 days), username lookups (1 hour), AI logs and unpaid AI requests.
  Needs a production ship; Marc must say so.
- staging.fitfight.app: pinned in Vercel to an older deployment, so it still
  prunes Health sync reports and the AI rows. Marc must set the domain to follow
  the `preview` branch (Vercel, Settings, Domains).

**Still erased by user actions (awaiting Marc):** removing one's own post,
comment, like, vote or friend deletes the row; linking Google deletes an empty
duplicate sign-in account.

**Verification:** typecheck, all 431 unit tests and all 21 AI database tests
passed locally on a disposable Postgres; CI's web and database checks passed on
PR #340 (the AI library test now ages its source request instead of expecting it
deleted).
## Admin dashboard Retention tab: prepared 30 Sep 2026

Marc asked for a tab with just retention, by week and by month, one curve per
signup week and per signup month.

**Code:** a new `retention` section (Retention chip after Overview). It follows
people who connected Apple Health: someone is retained in week N (or 30-day
month N) after their own signup day when their phone synced steps then.
Background syncs run without an open until the app is deleted or Health is
turned off. People count for a week only once it has passed. Charts: one line
per signup week (last 8, W0 to W7) and per signup month (last 6, M0 to M5).
Cards: signups with Apple Health, and Week 1, 2, 4 and Month 1, 3 retention for
signups in the period vs the period before. Additive `section` value in
`contracts/openapi.yaml`; no migration. No release note (admin only).

**Server-driven chips (Marc's ask):** every payload now lists the sections
(`sections`: id and title) and this build draws its chips from that list, so
adding or removing a section, card or chart is a server deploy only, with no app
build. Additive response field in `contracts/openapi.yaml` and the fixture; the
native contract test decodes it.

**Not app opens yet:** staging.fitfight.app (a pinned older deployment) and
production (`main`) still delete Health sync reports after 7 days or 100 per
person, so open-based week 1 retention would read close to 0%. Add it
server-side once both run the never-delete code.

**Verification (local):** on a disposable Postgres, four fixture people with
known sync days gave the expected weekly curve (75, 25, 50, 25, 25, 33.3%) and
cards. The dashboard integration test (every section at 1, 30 and 3650 days)
and all 431 unit tests passed. Swift was syntax-checked only; CI compiles it.

**Live deployment:** pending.

## Website language follows the visitor: prepared 29 Sep 2026

Backlog P0 "FitFight site i18n": the website picks English or French the way
the app does, instead of showing English to everyone who arrives outside the app.

**Code:** `web/middleware.ts` runs only on `/`, `/privacy`, `/support`,
`/j/:code` and `/r/:code`. A saved choice (`NEXT_LOCALE` cookie) wins;
otherwise the visitor's most preferred supported browser language decides,
else English. French visitors get the `/fr` page at the same address (a rewrite,
not a redirect), so invite links keep working as universal links. `/fr/...`
addresses stay French for the app's French links. Every page has an English or
Français footer link (`?lang=`) that saves the choice and returns to the clean
address. New French home, join and referral pages use the approved App Store
French copy and the app's French wording; the invite and TestFlight components
take a language. The middleware keeps the default Edge runtime because it only
reads the request, and Node.js middleware would send every page view through
iad1. No API, database, app or release setting changed.

**Verification (local):** Web typecheck and all 431 unit tests passed, including
5 middleware tests. A production build kept `/` and `/fr` static with hourly
revalidation. Against `next start` and a disposable Postgres, French,
German-then-French, English, Spanish-only and missing headers, saved choices,
the switch links, `/fr` addresses, invalid codes (404), and the untouched API
and apple-app-site-association routes all behaved as expected. A Chrome
click-through confirmed the choice sticks across navigation, and the CI privacy
disclosure check passed. A staging build showed the French TestFlight steps.

**Live deployment:** none. Nothing is merged or deployed. After a `develop`
promotion, check staging.fitfight.app with a French and an English browser.

## Admin dashboard reads production from preview: prepared 29 Sep 2026

Marc asked for the Admin tab to show production data without shipping to
`main`.

**Code:** both environment buttons (Production, now the default, and Staging)
call the preview server (`fit-fight-git-preview-blendai.vercel.app`) with
`environment=production` or `staging`. The choice is saved under a new key, so
an earlier Staging choice does not stick. The preview server reads staging from
its own database and production through a new read-only connection,
`PRODUCTION_ANALYTICS_DATABASE_URL`. A production read requires the admin check
on the server's own project and the same Apple or Google account owning an
admin profile in production; otherwise 403. The connection helper refuses a
`postgres.` user and any user outside production. New charts reach production
data with a `preview` merge. A 403 reads "This account isn't the FitFight admin
on Production" (or Staging); other errors show the server's message. The old
"Production doesn't have the dashboard yet" message is gone. No release note
(admin only). See [backend](backend.md#admin-dashboard-prepared-29-sep-2026).

**Marc's setup:**

1. In the production Supabase project (`pvqntpteehdvhqyctwum`), create the
   Postgres role `fitfight_analytics`: login, SELECT only on the `public` and
   `private` tables, BYPASSRLS, `statement_timeout` 20 s, read-only
   transactions. Supabase refuses it the `auth` schema ("permission denied for
   schema auth" on 29 Sep), so the production admin check matches the same
   account ID or the Apple ID in `private.apple_sign_in_tokens` instead.
   Marc's accounts differ (staging `87434630…`, production `854ed9b9…`, no
   Apple sign-in on file in production), so production reads also accept the
   preview server's `FITFIGHT_ADMIN_USER_ID`, set to his staging account.
2. In Vercel, add `PRODUCTION_ANALYTICS_DATABASE_URL` for Preview, branch
   `preview` only: the Supavisor pooler URL whose user is
   `fitfight_analytics.pvqntpteehdvhqyctwum`, never the `postgres` user.
3. The variable must exist before the `preview` deployment that uses it. Vercel
   applies variables at deploy time, so adding it later needs a redeploy. Until
   then Production shows "Production data isn't set up on this server yet"
   (503).

**Compatibility:** additive. `environment` is optional and defaults to the
server's own database; the response shape is unchanged and there is no
migration. Builds 213 and 214 are unaffected: their Staging view calls the
preview server without `environment` and still gets staging, and their
Production view still calls `fitfight.app`, unchanged until this backend
reaches `main` (there, no `environment` still means production).

**Verification (local):** web typecheck and all 426 unit tests passed;
`admin-dashboard.integration.ts` passed on the migrated Postgres 16 copy. A
throwaway script ran `verifyProductionDashboardAdmin` there: Marc's one Apple
identity passed; a stranger's identity, no identities, Marc's subject under the
other provider, an unconfirmed admin email and a deleted profile got 403; a
confirmed admin email passed. Through the real route handler, with only the
own-project admin check stubbed: no `environment` or `staging` returned
staging; a missing variable returned 503; an invalid URL, a `postgres.` user, a
staging user and a direct (non-pooler) user returned 500, and no error log
carried the password; with a local SELECT-only, BYPASSRLS, read-only role,
every section returned production data with no query failure and a stranger
got 403; a production server asked for staging returned 400. Swift was only
parsed here; the simulator build and contract tests run in CI.

**Live deployment:** not deployed. Production data appears once this reaches
`preview` and Marc's variable exists.

## Steps on open: prepared 29 Sep 2026

Marc's P0 backlog item (23 and 27 Sep): after a restart, the Fights header
showed "-" and "Connect Apple Health" even though today's steps had loaded
before.

**Code:** `HealthKitStepsStore` saves today's count per account after each
Apple Health read, with the read time and time zone, and restores it when the
account is activated. Fights, the companion pose and Profile show it at once.
The count stays on screen while Apple Health is read again and after a failed
read. It is dropped after midnight in the time zone it was read in, when a read
finds no steps, and on account deletion. The launch task keeps the saved
account active while sign-in is restored, as the fights cache already did, so
the first frame is not an empty account. With no count yet, the header shows a
spinner and "Synchronizing your steps." (Nunito ExtraBold 16). It says "Connect
Apple Health" only when Health was never connected. A dash remains only when
Apple Health has no steps for today or Health is not connected. English and
French copy and a 1.1.3 release note are included.

**Contract:** No API, database or release-setting change. The saved count stays
on the device (UserDefaults) and is never uploaded.

**Verification:** `scripts/check_localizations.py` and
`scripts/check_native_api_boundary.py` passed. A Linux Swift 6.4 harness
(Swift 5 mode, like the app) compiled the new store code unchanged from
`HealthKitStepsStore.swift` against a fake read and passed 23 checks: relaunch,
reads, failed reads, empty reads, account separation and midnight in four time
zones. Mutations that restore the old behavior failed it. The GitHub-hosted
simulator build runs on the PR into `develop`; the SwiftUI changes in
`CompanionViews.swift` and `FitFightApp.swift` are compiled only there. Not
run: a device check. Not merged or uploaded.

## Admin dashboard: prepared 29 Sep 2026

Marc asked for a Marc-only analytics tab with sections, a timeframe picker,
scorecards against the previous period, and as many charts as possible.

**Code:** Profile -> Dashboard gains an **Admin** tab for username `marc`, with
a Production/Staging switch, sections (Overview, Users, Engagement, Steps,
Fights, Social, App), a 1D/7D/30D/90D/1Y/Custom timeframe, cards with the change
against the previous period, and line, bar and heatmap charts. Numbers always
round down (999,999 shows 999K). About 70 cards and 90 charts come from
`GET /api/v1/admin/dashboard`, one SQL query each, computed live from Postgres;
see [backend](backend.md#admin-dashboard-prepared-29-sep-2026). A TestFlight
build reads production with its normal staging login: the backend matches the
same Apple or Google account. App opens come from the existing foreground Health
sync reports, which are now kept (see below).

**Contract:** additive `GET /api/v1/admin/dashboard` in `contracts/openapi.yaml`
and `contracts/fixtures/admin-dashboard.json`. No migration and no change to
existing responses. Production data needs this backend on `main`; until then
the app says so and Staging works.

**Verification (local):** all 58 migrations applied to a Postgres 16 copy with
Supabase Auth stubs; every card and chart ran for 1 to 3,650 days with no query
failure, including a 2.2M-row stress load (Steps section about 3 s). The new
database test passed there; web typecheck and all 426 unit tests passed; a
mocked cross-project check allowed Marc's matching Apple identity and refused a
stranger (403) and an unknown project (401). Swift cannot compile here; the
simulator build and contract tests run in CI.

**Live deployment (29 Sep):** PR #327 was squash-merged to `develop` (`ffa484e`)
and merged into `preview` (`230ebe8`). CI passed on both: iOS simulator build and
contract tests, database tests (including `admin-dashboard.integration.ts` on the
Supabase stack), web tests and screenshots. TestFlight **1.1.3 (212)** uploaded
and processed; it is the staging `internal` release. Vercel skips `develop`
builds. The `preview` deployment `fit-fight-nynycl8vv-blendai.vercel.app` serves
the new backend and privacy page, but `staging.fitfight.app` stays on an older
deployment until Marc points the domain at it in Vercel, as on 23 Sep. Build
212 therefore showed a 404 on its Staging view. From the next build, the
dashboard's Staging view calls Vercel's preview branch address
(`fit-fight-git-preview-blendai.vercel.app`), which always serves the newest
`preview` backend on staging data; the rest of the app still uses
`staging.fitfight.app`. Production has none of this until `preview` is merged
to `main`.

**Privacy:** the English and French privacy pages (effective 29 Sep) no longer
promise deleting sync reports, profile-measurement events or username lookups,
say sync reports record whether a sync started on opening the app, and list
internal aggregate statistics as a use. The app privacy manifest adds Analytics
purposes and Product Interaction. Marc must mirror those in App Store Connect
before the next App Store submission.

## Never delete data: recorded 29 Sep 2026

Marc's rule: FitFight keeps every row it collects. Only a user's own account
deletion removes data, and that flow is unchanged. The rule is in `AGENTS.md`,
`.cursor/rules/never-delete-data.mdc`,
[`system-design.md`](system-design.md#retention-classes) and
[`backend.md`](backend.md#standard-row-columns).

Removed with Marc's privacy approval: the 7-day/100-row Health sync report prune,
the 30-day profile-event cleanup (its cron call and rollup) and the 1-hour
username-lookup cleanup; the lookup rate limit still counts only the last hour.
The last two, AI HTTP logs and finished unpaid AI requests (7 days each), were
removed on 30 Sep (entry above).

## You tab renamed Profile: prepared 29 Sep 2026

Marc asked on 29 Sep for the You tab to be called Profile.

**Code:** The tab bar label reads Profile (French: Profil). The Health
onboarding hint now reads "Connect later from Profile → Settings → Apple
Health.", since Apple Health moved under Settings. Swift names (`YouView`,
`FFTab.you`) and the `you` deep link are unchanged. A 1.1.3 release note with
English and French copy is included; 1.1.3 is the marketing version on
`preview`. The support and privacy pages (English and French) and the living
docs now say Profile. The privacy page's effective date is unchanged because
only the in-app path wording changed. Dated status entries, changelog rows and
design proposals keep their historical wording.

**Contract:** No API, database or release-setting change.

**Verification:** `scripts/check_localizations.py` passed. Marc asked on
29 Sep to merge straight to `develop` and `preview` for TestFlight; the
GitHub-hosted simulator build runs on those pushes.

## Update toast, no forced update: prepared 28 Sep 2026

Marc's P0 backlog item (27 Sep): never force an update. When a newer version is
out, show a dismissible toast and keep the installed version usable.

**Code:** App Store builds now get the same toast as TestFlight: "New FitFight
version", "Ready in the App Store.", Update (opens the App Store page) and
Close. It appears at most once every three days and closes after 10 seconds
unless VoiceOver is running. The required-update screen, its saved lock, the
native request blocking and the `update_required` handling are removed, and a
lock saved by an older binary is ignored. The backend no longer returns
`426 update_required` in production, and `/api/app-release` reports
`enforced: false` on both channels whatever the publisher records. English and
French copy and a 1.1.2 release note are included. Fastlane and the release
publisher are unchanged.

**Contract:** `/api/app-release` keeps every field; `enforced` is now always
false. Released apps decode it but their lock logic ignores it (checked in the
1.1.1 source at `e2783be`). No `/api/v1` request or response shape changes:
older builds that production used to reject with 426 now reach normal
authentication. The 426 responses are removed from `contracts/openapi.yaml`.
No database migration.

**Supported builds checked:** read-only `/api/app-release` at 09:09 UTC on
28 Sep returned staging latest 1.1.1 (201), review/internal 1.1.2 (209),
enforcement off; production latest **1.1.2 (210)**, no review/internal,
enforcement **on**. So production 1.1.1 (202) installs are locked right now, by
their own saved lock and by the backend 426. Deploying this backend removes the
426, but a 202 lock only clears when that phone updates. Builds up to 210 keep
their built-in lock, so 210 installs will be locked once when the next App Store
version becomes `latest`. Builds with this change never lock.

**Deploy order:** backend first (staging on `develop`, production on `main`),
then the native build through `preview` and the App Store. Production keeps
returning 426 until the `main` promotion.

**Verification:** a Linux Swift 6.4 run of `tests/AppUpdateCheckerTests.swift`
(Combine shim, FoundationNetworking) passed. The same harness passed the old
tests on the old code, and a mutation that disabled App Store toasts failed the
new tests. The Google sign-in harness passed with a local CryptoKit stand-in.
Web typecheck and all 426 backend tests passed; with the old backend, the new
authentication test failed on 426. Localization and native API boundary checks
passed, and the contract YAML parses. Not run: the GitHub-hosted macOS simulator
build (GitHub login was unavailable in this session) and a device check on
TestFlight and App Store builds. No PR, push, merge, deployment or upload.

AGENTS.md still says API behavior can be retired once a replacement is
"installable and required". Updates can no longer be required, so any
retirement now needs Marc's explicit compatibility cutoff.

## Preview sync fixes and faster You: prepared 26 Sep 2026

**Symptoms on the 1.1.2 preview build:** You stayed on "Updating the database"
and never loaded, the app did not sync Health until You was opened, Fights
showed "-" before steps arrived, Dashboard asked to connect Apple Health, and
nobody could share Steps with friends because #311 removed the controls.

**Code:**
- The Apple Health activity import no longer blocks the Steps upload or the
  fights refresh. It runs as one background task, reruns with the newest
  context, and is cancelled on account switch, deletion or a permission reset.
- New builds stop uploading raw Health samples. Nothing read them, and a Watch
  user needed about 10,000 requests per year of history. Daily totals, the
  40-day window and workouts still upload. Observers and background delivery
  cover only the types the sync reads.
- The launch refresh waits for the restored Supabase session, so Health is read
  at app open.
- You shows a cached profile at once, no longer re-uploads Steps on every visit,
  no longer pages the whole fight history, and loads rivals in parallel.
- Edit profile has Profile visibility, Share Steps history and the audience
  preview again. Friend profiles show the shared statistics and custom fighters.
- Backend: `fights/refresh` sends global notification work after the response;
  the snapshot query uses indexed owner/member lookups and per-fight shared day
  windows; rivalries are computed without one profile read per opponent;
  profile history pages in SQL; the Steps upload processes only its own rows;
  exhausted activity rows no longer keep `processing` pending.
- Paid characters: a failed or cancelled portrait can take a new description,
  and the reconciler skips owners with an unresolved request.

**Contracts:** `/api/v1` only. `GET /profiles/{id}` gains required
`record.draws` and `record.losses`; installed builds ignore unknown keys
(checked by decoding the new fixtures with the 811579c0 model). New builds treat
both as optional against an older backend. `POST /healthkit/activity` requests
from new builds omit `samples` and `deleted_samples`, which the schema already
defaults to empty; older builds keep sending them and the server keeps accepting
them. `/fights/refresh`, `/fights/snapshot`, `/fights/sync-due`,
`/me/rivalries`, `/profiles/{id}/history` and the Steps POST keep their shapes,
ordering and cursor contracts. The snapshot, rivalries and history SQL were
compared old against new on a scratch Postgres with seeded data: 0 mismatches.
Behavior changes: the Steps POST `processing` now describes only that upload,
and activity `processing` reports processed when only exhausted rows remain.

**Deploy order:** no migration. Deploy the backend, then ship the app; either
order is safe. Not yet verified: the CI database suite on the PR, staging
refresh latency, and a device run of the preview build (Health sync at launch,
You loading, friend sharing).

## Custom companion workflows and daily image: prepared 24 Sep 2026

**Code:** The example Blend configuration now pins Marc's published portrait
workflow `c405d12d-fa25-4e67-8d4d-8336e741cbbc` at version
`ff4f26b1-48f3-4352-bd7d-913e3a481aa4` and five-image workflow
`fa770c5b-25ba-46cc-a758-a08aeebc1c92` at version
`cf9177c3-9ba5-4a53-87df-e8e304490f43`. Read-only publication inspection
found both valid and confirmed the portrait and five named image outputs. The
app now uses a selected fitness set on Fights, New and You according to today's
existing 2,000, 4,000, 6,000 and 8,000 Step thresholds. If the saved set is
unavailable, it displays the selected image. Marc specified **EUR 4.99 per complete
character**, so a repeatable Apple consumable funds exactly one portrait and one
five-image set. The new native screen buys, resumes and restores account-linked
characters. The backend verifies Apple's current signed record, binds the charge
to one FitFight account, saves stage keys before Blend starts, and advances the
second workflow through background reconciliation. A confirmed failure can be
retried without paying again; an unconfirmed start waits for operator evidence.
Refunded images are hidden and unequipped. Group photos are unchanged.

**Contract and checks:** New `/api/v1/me/custom-characters`, `/purchases`, and
`/{purchase_id}/advance` endpoints are additive. Existing `/api/v1/ai/runs`,
`/library`, `/api/v1/me` and Specials response shapes are unchanged. Older
clients keep their static image and saved requests keep pinned workflow versions.
The migration adds a private transaction ledger and links paid runs through the
previously unused `ai_requests.resource_id`; existing null rows remain valid.
Strict TypeScript and all 430 backend tests passed. Localization, native API
boundary, Ruby and Xcode project syntax, destructive-SQL guard, and whitespace
checks passed. Restore checks the account ledger if Apple sync fails, and a
product lookup error no longer prevents unfinished transaction recovery. A new
disposable database regression covers
replay, account isolation, both workflow stages, refunds and reversals, but it
still needs hosted execution. Next.js compiled and typechecked; static page
rendering requires the disposable `DATABASE_URL` absent from this workspace.
The native code still needs a GitHub-hosted
simulator build and a real Sandbox purchase and restore. Read-only live
release checks on 24 Sep returned staging latest 1.1.1 (201), review 1.1.2
(205), internal 1.1.2 (206), enforcement off; production latest 1.1.1 (202),
no candidates, enforcement on. No merge, hosted configuration change, new
generation, deployment or TestFlight upload was performed here. Starts remain
disabled until the payment and Blend rollout are ready.

**Rollout:** On an authorized `develop` merge, hosted CI prepares the Apple
`com.fitfight.mvp.custom_character` consumable with EUR 4.99 as the French base
price. Apply `20260924004156_paid_custom_characters.sql` before deploying the
compatible backend. Pin both published Blend versions, enable Blend and the
server purchase flag only after Apple product lookup and Specials Sandbox
checkout work. Then distribute a `preview` TestFlight build and verify a paid
character, interrupted generation, another FitFight account, restart and Restore
purchases. TestFlight purchases use Sandbox and do not charge real money.
Production remains separately gated. No PR or merge was opened from this branch.

**Payment gate:** Marc reported the disabled "Purchases unavailable" button in
TestFlight on 24 Sep. He confirmed the Paid Apps Agreement, bank account and W-9
are still pending. Build 206 contains the Specials checkout, but no completed
Sandbox purchase or restore has been verified. Apple's product lookup remains a
live blocker; Restore purchases cannot make a missing product available.

**Last documented TestFlight upload:** 23 Sep 2026 at 23:03 UTC. **1.1.2 (206)** from preview merge `318e6fb4`, including the Specials and Blend code. [Upload and Apple processing succeeded](https://github.com/slooowshutter/FitFight/actions/runs/35930657617): `VALID`, unexpired, and registered as a staging candidate. External groups were left untouched. The 24 Sep staging release endpoint lists internal 206, review 205 and latest 201; production remains 1.1.1 (202). Upload and processing do not verify a completed Sandbox purchase or installed-device behavior.

## Apple Health activity pipeline: prepared 23 Sep 2026

**Code and affected contract:** The branch `explain-activity-sync-tables` adds
`private.activity_raw` for received Apple-merged daily and exact Fight totals,
individual supported quantity/category samples, workout summaries, and explicit
sample/workout deletions. A bounded TypeScript resolver publishes
`private.activity_metrics`, including sample measurements and separate workout duration,
active-minutes, distance, and energy rows, plus Fight scores/charts and the legacy
Steps mirror. Profile Steps reads the newest legacy or new row during rollout.
Personal history can be corrected; finalized Fight results stay frozen. The phone
keeps a workout anchor and per-type history cursors locally, registers only the
merged-total and workout types it reads for background observation, imports
accessible merged-total history in acknowledged
pages, and distinguishes durable receipt awaiting processing from partial
activity failure after a successful Steps upload. The new `POST /api/v1/healthkit/activity` is additive. Existing
`POST /api/v1/healthkit/steps` requests and decoded response fields remain valid;
its optional `processing` response field is ignored by older Swift decoders.

**Raw samples, 26 Sep 2026:** New builds no longer upload individual Apple Health
samples or sample deletions. That import cost tens of thousands of requests per
Watch user and nothing read the stored `scope = 'sample'` rows. New builds omit
`samples` and `deleted_samples`; the server still defaults both to empty and keeps
accepting them from older builds that already upload them. After the one-time
history import, new builds refresh only the latest 40 days of merged totals, so a
Health edit to an older day is not re-sent. The three effort types stay in the read
permissions for workout effort, and new builds disable their old background
delivery at launch. No backend or database change was needed.

**Supported builds checked:** Read-only `/api/app-release` checks on 23 Sep UTC
returned staging `latest` **1.1.1 (201)**, `review`/`internal` **1.1.2 (205)**,
`enforced: false`; production `latest` **1.1.1 (202)**, no review/internal build,
`enforced: true`. Legacy builds also remain relevant on staging while enforcement
is off. Disposable database regressions exercise old Steps uploads and direct
Steps readers as well as new activity requests. This is source-level evidence,
not a released-binary or signed-in device check for build 205.

**Cloud checks:** [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35888258868)
passed strict typechecking, full tests, and contract checks at `6cad60f`.
[Disposable Database](https://github.com/slooowshutter/FitFight/actions/runs/35888258957)
passed migrations, legacy-client compatibility, pgTAP, and transaction tests,
including sample UUID replay and deletion, at the same commit.
[Hosted iOS](https://github.com/slooowshutter/FitFight/actions/runs/35888258895)
passed native regressions, English/French localization, full simulator compilation,
and app packaging. Background delivery, initial history duration, and corrections
from a real HealthKit store remain device checks. No individual user data was used
in CI.

**Deployment order and live state:** Apply the additive migration and backfill,
then deploy the compatible backend and English/French privacy pages before a new
native build reaches staging TestFlight. Keep `/api/v1`, the old tables, and old
client behavior during overlap. None of those steps has happened from this
branch: no merge, hosted migration, backend/privacy deployment, TestFlight upload,
production promotion, or PR. A later authorized rollout must check both
staging and production separately. Older builds' sample anchors have no date predicate;
temporary HealthKit deletion history and empty reads after permission revocation
remain known limits. The daily worker resumes persisted rows
until a more frequent hosted cron is activated.

## Top header overlap: prepared 23 Sep 2026

**Code:** The shared `FFScreen` now keeps an eight-point pinned top inset and paints it through the iPhone safe area. Scrolling sections cannot show behind the status bar or the version line on You. The version label remains on You only. A 1.1.2 release note and English/French copy are included. No API, database, or release setting changed.

**Verification:** A [hosted iPhone 17 simulator probe](https://github.com/slooowshutter/FitFight/actions/runs/35873299914) of the original screen shell reproduced the overlap with 40,182 colored pixels in the pinned header region. The [corrected hosted build and capture](https://github.com/slooowshutter/FitFight/actions/runs/35875860093) passed with zero colored pixels there. The simulator-only probe and temporary CI workflow were removed. A [hosted build and You capture](https://github.com/slooowshutter/FitFight/actions/runs/35878501603) passed with the TestFlight update toast code present. Local localization, native state, native API boundary, and whitespace checks passed. No merge into develop/preview/main, TestFlight upload, or production deployment has occurred.

**Latest merge:** After merging develop `4ec2450d`, Web typechecking and all 423 unit tests passed locally. Localization, Xcode project syntax, native state, native API boundary, onboarding, profile interaction, Fight localization, and Special purchase checks also passed. The combined revision still needs its PR simulator build. No deployment or TestFlight upload occurred.

## Quieter notifications and complete controls: prepared 20 Sep 2026

**Code:** You > Settings > Preferences > Notifications has a master switch and
every automatic category. Invitations, the 24-hour ending reminder, one conditional
post-end final-sync request, final results, comments, replies, reactions, and
mentions default on. Fight ended, daily status, feed posts, and the one-week
reminder default off. The week reminder only applies to 30-calendar-day fights.
Reactions and opted-in posts combine into one summary around 20:00 in the account's
saved time zone. Existing saved choices remain. Repeated grace countdowns are
removed. Delivery uses @usernames, Fight/deadline context, and post/comment excerpts.
A notification service extension can attach a single post's photo. English/French
copy and a 1.1.2 release note are included. See [the complete behavior](notifications.md).

**Contract:** `GET/PATCH /api/v1/notifications/preferences` keeps all six released
fields and partial updates, with eight additive switches. The legacy
`challenge_reminder` field continues to control its ended/sync/result group;
individual writes maintain the aggregate. Migration
`20260920172636_notification_controls_and_digests.sql` retains old outbox kinds,
slots, and grants while adding preferences and summary metadata. Feed visibility
is unaffected by notification preferences. Old builds open the first related
Fight from a multi-post digest; the new app opens Notifications & activity.

**Supported clients:** read-only release checks on 20 Sep returned staging latest
**1.1.1 (201)**, review **1.1.2 (204)**, internal **1.1.2 (205)**, enforcement off;
production latest **1.1.1 (202)**, no review/internal candidates, enforcement on.
The six-field preference models from sources `d97145a` (201), `e2783be` (202),
`c80e642a` (204), and `bd7283d1` (205) are identical. Frozen decoder/encoder fixtures
retain that contract, including old responses and partial legacy patches.

**Cloud backend checks:** at `32d341c2`, [Web API typecheck and all 320 tests](https://github.com/slooowshutter/FitFight/actions/runs/35527589992)
passed. [Disposable database verification](https://github.com/slooowshutter/FitFight/actions/runs/35527589944)
passed migrations/lint, 255 pgTAP checks, build 113 compatibility, and all 46
transaction tests before and after the deferred client-permission cutoff.
Historical migration replay also passed. Notification coverage includes concurrent
partial writes and digest workers, defaults and opt-outs, local evening timing and
DST, distinct actor/post counts, exact destinations, blocks, removed reactions,
deleted posts, mention fallback, and a single conditional final-sync request.

**Native verification:** [all native regressions and the simulator build](https://github.com/slooowshutter/FitFight/actions/runs/35528448727)
passed at `ce74cc6e`, including frozen preference decoders, partial patches,
defaults, and the photo URL allowlist. [English/French cloud captures](https://github.com/slooowshutter/FitFight/actions/runs/35528448726)
passed and were visually checked in Night and Day: all switches, default states,
and wrapped explanations remain visible. Capture mode shares the screen content
with a static viewport, following Preferences; the app retains its ScrollView.
Rows expose localized VoiceOver labels, state, and action. Static captures do not
verify touch interaction, VoiceOver operation, or system text scaling.
Localization, native API-boundary, migration-safety, and whitespace checks passed.
Temporary feature-branch CI triggers were removed after verification. No native
compilation ran on the workstation.

**Integration checks, 23 Sep:** After merging develop `a1b79cb1`, local Web API
typechecking and all 322 tests passed. Notification preference, localization,
native API boundary, push state, and Xcode project syntax checks also passed.
The linked cloud checks above cover the notification code before this merge;
the merged revision still needs its PR CI run.

**Latest merge, 23 Sep:** With develop `3c9309c7` included, local Web API
typechecking and all 387 tests passed. Xcode project syntax, localization,
notification preferences, native API boundary, and remote photo checks also
passed. The AI native generation check requires GitHub-hosted macOS, and this
combined revision still needs PR simulator and disposable database CI. No
hosted migration or deployment occurred.

**Closer merge, 23 Sep:** With develop `27f75330` included, local Web API
typechecking and all 387 tests passed, plus localization, notification
preferences, native state, native API boundary, and Fight localization checks.
The incoming disposable database test now expects the single conditional
final-sync request used by this branch. The combined revision still needs PR
simulator and disposable database CI; no hosted job or deployment changed.

**Rollout:** apply the additive migration, deploy the compatible backend, let old
backend instances drain, then distribute the app. The prepared production
15-minute Vercel schedule activates only after an authorized `main` promotion;
staging needs a separate hosted Supabase Cron job and matching Preview secret.
Verify both schedules before rollout. Signed archive
provisioning for `com.fitfight.mvp.notifications` and physical-device APNs/photo
delivery remain release checks. No deployment, release-branch merge, live
notification send, or TestFlight upload was performed. The feature branch disables
automatic Vercel deployment while these changes are prepared.

## Fight clock, keyboard, and Current Fights sort: prepared 23 Sep 2026

**Code:** The protected closer selects at most 25 fights whose next state transition is due. It no longer spends its batch or 200-row read cap on fights waiting within the final Steps grace period. The exact `ends_at` and grace deadline now count as due. The production Vercel close-fights schedule is prepared for every 15 minutes; Preview still needs its separate hosted Supabase Cron job. Current Fights defaults to earliest end, offers latest end and recently started, and shows the countdown with the exact local deadline. Tapping noninteractive screen space dismisses the keyboard on entry forms; scrolling can also dismiss it. The app has an English/French `1.1.2` release note.

**Compatibility:** No `/api/v1` request or response shape, database schema, direct-access grant, or marketing version changes. The worker route remains protected and still drains notification intents. Read-only `/api/app-release` checks on 23 Sep returned staging `latest` 1.1.1 (201), `review`/`internal` 1.1.2 (205), `enforced: false`; production returned `latest` 1.1.1 (202), no candidate, `enforced: true`. These clients keep their existing requests and decoders. Stage the compatible backend before distributing the native build; the new Production cron schedule takes effect only after an authorized `main` promotion.

**Checks:** Web typechecking and all 389 unit tests passed after bringing in current develop. The fixed-clock test demonstrated the exact end and grace boundaries; the existing security integration suite covers early completion from exact final snapshots. New disposable database tests cover 25 waiting fights, more than 200 waiting fights, the grace deadline, and reminder idempotence. English/French localization, native API boundary, native state, and destructive-SQL checks passed. The database integration tests, GitHub-hosted iPhone simulator, native compilation, compact-phone and larger-text layout, Night/Day layout, and physical-device reminder still need cloud verification.

**Hosted state:** A read-only Vercel check found the `fit-fight` project under the Enterprise `blendai` team, which supports the 15-minute cron interval. Production has a `CRON_SECRET` variable. Neither `CRON_SECRET` nor `FITFIGHT_CRON_SECRET` was listed for Preview. No staging Cron job, Vault value, route logs, or three-run history was verified. No hosted setting or deployment changed, and this work has not entered develop, preview, main, or TestFlight. The staging Preview secret and matching hosted Supabase Vault/job setup are required before scheduled staging verification.

## Fight creation transaction: reviewed 23 Sep 2026

**Code and contract:** `POST /api/v1/fights` still accepts the existing create request, including omitted `start`, `visibility`, and `recurring` fields, and returns the existing `{ id, state }` response. The backend now resolves and deduplicates invitees before writing, then inserts the series, round, owner and invited memberships, invite records, and notification intents in one Postgres transaction. The route, request schema, response shape, tables, and client permissions are unchanged. This backend change needs no database migration or native API update; it does not authorize retiring older clients.

**Supported builds checked:** Read-only `/api/app-release` checks at **11:45 UTC on 23 Sep** returned staging `latest` **1.1.1 (201)**, `review`/`internal` **1.1.2 (205)**, `enforced: false`; production `latest` **1.1.1 (202)**, no review/internal build, `enforced: true`. These are admitted release-policy builds, not proof that build 205 or every older installed TestFlight client has been exercised against this branch. The existing create request defaults and `{ id, state }` response remain compatible with the released native call shape. Legacy clients must remain supported on staging while enforcement is off.

**Checks:** In this workspace on 23 Sep, `npm run typecheck` and all **324** `npm test` cases passed from `web/`. The Fight creation tests cover immediate and scheduled rounds, default fields, duplicate invite handles, and the new SQL statements through a mocked transaction. No disposable cloud database transaction test, released-client HTTP regression against this changed backend, or new GitHub cloud CI run has been recorded for this workspace.

**Deployment order and live state:** Read-only staging and production `/api/health` checks at 11:45 UTC on 23 Sep returned `schema: ready` and `profile_api: true`; they do not show that this workspace's code is deployed. No merge, hosted database write, backend deployment, TestFlight upload, or production promotion was performed for this change. Before an authorized staging promotion, verify the transaction against a disposable cloud database and preserve representative older create requests and responses. Deploy the compatible backend through `develop`, verify authenticated creation and invitations on staging with admitted builds, and keep the same API contract for any later authorized `preview` and `main` promotions.

## Full of life onboarding, prepared 23 Sep 2026

Marc selected onboarding option 10 for native implementation. The first-run flow
is account, username, companion, Apple Health with a same-step count reveal, a real
Fight offer, and reminders. Confirmed joins celebrate after reminders. Explore
still visits reminders. The old Feedback introduction is removed. Existing
accounts bypass completed setup; interrupted setup is stored per account.

Native screens use the existing Night/Day tokens, Nunito, stock companion art,
320 ms page/element entrances and 65 ms staggering. Companion selection animates
only the hero artwork; controls stay mounted. System Reduce Motion suppresses
motion and counting. Health reads, sign-in and Fight membership use existing
services and `/api/v1` contracts. No API model, backend or database schema changed.

Code is prepared on `build-onboarding`. The final [GitHub-hosted native checks,
full simulator build and signed simulator package](https://github.com/slooowshutter/FitFight/actions/runs/35792404282)
passed at `7a62986b`. Checks include onboarding progress and account isolation,
confirmed membership ordering, Google sign-in, Health/Feed refresh state, supported
API decoding, English/French localization, token parity and project compilation.
Back returns to the Health reveal, skipped Health stays on step four, and joining
keeps the primary action mounted during refresh. A branch push runs these hosted
checks; it does not upload TestFlight. PR #299 is open; no merge to develop, release-branch promotion, or TestFlight upload was requested.
Physical-device permission and animation verification remain pending.

The [private reference](https://fitfight-onboarding.marc719509.chatgpt.site) now
contains only Full of life. Other treatments and the picker are removed. Twelve
complete prototype journeys and 36 companion-selection checks passed; source and
DOM checks confirm the original timing, stable Health heading and reduced-motion
controls. Native membership remains joined when navigating back; no UI action
pretends that a confirmed server membership was undone.

**Develop merge, 23 Sep:** `build-onboarding` now includes develop `1e984aa9`.
The six-step flow, new keyboard dismissal, incoming Specials and notification
features, both release-note sets, and all localization entries are preserved.
No onboarding API contract or database schema changed in this branch. After the
merge, Web API typechecking and all 423 unit tests passed locally, along with
English/French localization, native API boundary, Fight localization, native
state, remote photo, and Xcode project syntax checks. The combined revision still
needs GitHub-hosted simulator and disposable database checks. No live deployment,
TestFlight upload, or merge to `develop`, `preview`, or `main` occurred here.

## TestFlight version toast prepared 23 Sep 2026

The native app now shows an optional update as a toast when a newer public
TestFlight build is available. It offers Update and Close, disappears after 10
seconds unless VoiceOver is running, and can appear again after three days if
the app is still behind, even across app launches or newer public releases.
Marc selected the top card. Its reusable toast has an optional action
button height, set to 48pt for the update action. You -> Developer keeps one
preview, which stays open until closed. The existing
`./scripts/run-companion-preview.sh` launches this preview in a
fixture session under You -> Developer, without a login or live release check.
Production still uses its mandatory update screen. No release API
field or `/api/v1` contract changed.

**Live release policy read on 23 Sep:** staging `latest` 1.1.1 (201),
`review`/`internal` 1.1.2 (205), enforcement off; production `latest` 1.1.1
(202), no review/internal candidate, enforcement on. The toast uses only
staging's installable `latest`, so internal build 205 does not offer an
unavailable beta update. Existing installed clients keep their current update
behavior until they install this native change.

**Verification:** English/French localization validation passed. The updated
native release regression and simulator compile still need GitHub-hosted
`macos-26` CI. No PR, merge, upload, or live deployment was performed here.

## Specials review fixes, 23 Sep 2026

Marc asked to fix every finding from the 22 Sep branch review. These are code
changes only; nothing was pushed, merged, deployed or uploaded.

- **Unpaid holds lapse after 30 minutes.** Reading the store releases older
  holds, so an abandoned checkout, a declined Ask to Buy, an app killed during
  Apple's sheet, a deleted account or a deliberate never-paid reservation can no
  longer lock a Special forever. A late verified charge is still recorded: owned
  if the Special is free, otherwise a conflict with Apple's refund request. The
  app releases the hold when StoreKit throws (no network, Screen Time) and clears
  a submitted attempt once the server no longer holds it.
- **Specials are hidden while sales are off.** With `APPLE_SPECIALS_ENABLED=false`
  the picker shows only a Special the account already owns, so production builds
  no longer show 40 unbuyable items.
- **App Review Sandbox shelf.** The app adds `?storekit=sandbox` when
  `AppTransaction` reports Sandbox. On production, an account with no hold or
  purchase then moves to the separate Sandbox inventory, so reviewers buy without
  touching real stock. App Store users never send it. The hint is unsigned: a
  false claim only strands the claimant's own purchases, and a TestFlight tester
  replaying Sandbox evidence to production could at most show a Sandbox Special
  on their own profile.
- **The TestFlight notification check is advisory** and no longer blocks uploads.
- **Removed the unshipped free-claim layer:** `/api/v1/me/companions/limited`,
  the profile unique index and its `companion_taken` mapping, the write-only
  `special_notifications` table and the unused native wrappers. Checkout still
  returns `409 companion_taken`. The two unapplied migrations are now one,
  `20260920222056_paid_specials.sql`; `20260920185244_limited_companions.sql` no
  longer exists.
- **Offline saves restored for stock and custom animals.** Only Specials wait for
  the server.
- One changelog note replaces the three Specials notes. The one-shot Apple setup,
  key audit and cutout workflows were deleted; their scripts remain. The branch
  name triggers, preview render step and `vercel.json` entry stay until merge
  because this branch still needs them for CI.

**Verified locally on 23 Sep:** web typecheck; 360 of 361 web unit tests (the
failure is `update-fight-supabase-query.test.ts`, whose fixed 21 Sep end date is
now past; this branch does not touch it and develop CI will hit it too); full
iOS simulator build; all 20 native check scripts, including new purchase
scenarios that fail on the previous code; native API contracts; OpenAPI parse.
The merged migration and the real query functions ran against a local
PostgreSQL 16 with Supabase stand-ins: lapse at 30 minutes, harmless stale
cancels, late charge as conflict, owner-only equip, the review shelf and staging
refusing Production accounts. The disposable Supabase suite, including updated
lapse and Sandbox-shelf integration tests, has not run; it needs a push.

## Paid Specials implementation, 21 Sep 2026

Marc authorized finishing the Apple purchase flow at **EUR 0.99 per Special**.
The native app now reserves before checkout, displays Apple's localized price,
binds StoreKit to a server-created account token, restores purchases, handles
pending payments, and offers Apple refund requests for unfulfilled charges.
Unpaid reservations lapse after 30 minutes (23 Sep change above). A lost reservation response reuses the same attempt;
a submitted attempt is never automatically repurchased. Paid ownership is
permanent, separate from the selected profile animal, and limited to one Special
per account and one owner per artwork. Refunds retire the artwork instead of
reselling it; reversals reinstate ownership. Deletion removes the profile link
but retains purchase reconciliation records and the retired artwork.

**Contract and compatibility:** additive `/api/v1/me/specials`, `/checkout` and
`/transactions` endpoints. `/api/v1/me` keeps its existing request/response
shape; the new `403 special_purchase_required` applies to unowned new Specials.
The private ledger and an integrity trigger protect profile writers. The
three-state limited-availability response was removed on 23 Sep. Existing released-client
fixtures remain unchanged. The unpublished free-edition test was replaced with
permanent paid-ownership, concurrent checkout, refund and restore scenarios.
No existing free Special profile needs conversion in shipped clients because
this collection has not been distributed. Existing unchanged Special selections
are tolerated by the migration for an older in-flight backend write; they do not
grant a purchase or reserve paid inventory.

**Configuration:** Vercel Preview now has `APPLE_IAP_ENVIRONMENT=Sandbox` and
`APPLE_SPECIALS_ENABLED=true`; Production has `Production` and `false`.
These settings are saved for subsequent deployments, not evidence of a deployed
checkout. The previously verified purchase keys and 40 EUR 0.99 prices remain.
[Apple setup run 35542291302](https://github.com/slooowshutter/FitFight/actions/runs/35542291302)
now verifies all 40 draft products available in 175 current Apple territories.
No product was submitted for review.
Banking and tax forms are still the Account Holder's responsibility. The signed
agreement does not need to be signed again.

**Verified code and cloud checks:** at `57e2b4b1`, the [Web API run](https://github.com/slooowshutter/FitFight/actions/runs/35543678359)
passed generated Next.js route signatures, strict TypeScript, all **361**
unit/security tests and OpenAPI parsing. The [disposable database run](https://github.com/slooowshutter/FitFight/actions/runs/35543678377)
passed schema lint, pgTAP, all **54** transaction/compatibility tests both before
and after the separately deferred client permission cutoff, legacy build 113,
and deletion/row-backfill migration fixtures. The optimized Next.js build also
passed against that disposable database, including static page generation.
The eight purchase scenarios cover concurrent checkout, matching cancellation,
permanent ownership, conflicts, refunds, reversals, delayed delivery, immutable
transaction binding and account deletion. Existing HTTP regression requests and
response assertions cover builds 113, 190, 200, 201, 202, 203, 204 and 205; their
new-Special setup now establishes paid ownership first.

The [native run at `f801ca11`](https://github.com/slooowshutter/FitFight/actions/runs/35543330392)
passed the full iOS simulator build, localization and API-boundary checks,
purchase-controller recovery/cancellation/account-binding tests, and existing
native regressions. Subsequent commits changed backend route validation and CI,
not native code. English/French Day/Night captures, including large text, were
exported and inspected: cutouts are transparent, the selected caption stays in
the footer, and long profile names fit. These captures use fixture mode and do
not verify StoreKit product lookup or a charge. No genuine Apple Sandbox
purchase has been made. CI now generates Next.js route validators before
TypeScript checks and runs the optimized backend build with its disposable DB.

**Live deployment:** unchanged. A 21 Sep read-only recheck still shows staging
latest 201, review/internal 205 with enforcement off; production latest 202 with
enforcement on. Migrations must precede backend deployment and TestFlight.
Feature-branch Vercel deployment remains disabled. No PR, develop/preview/main
merge, TestFlight upload or App Store submission has been performed. The preview
upload workflow requires the working staging endpoint and configures only the
Sandbox V2 notification URL; since 23 Sep, Apple's test-delivery check only warns.
This gate has not run against a deployed payment endpoint yet. Production remains
separately gated: the App Review account allowlist (23 Sep) and final legal/payout setup.

**Next release and device check:** after an authorized PR and develop/preview
promotion, the release job requests Apple's signed Sandbox test notification
before upload (advisory since 23 Sep). Update in TestFlight, open You's companion picker, choose
Specials and confirm the Apple purchase sheet. TestFlight never charges real
money. Check cancellation before purchase, successful ownership, restart and
Restore purchases, and a second account seeing the same artwork as taken.
Use the regular Apple Account; a dedicated Sandbox account is only needed for
extra controls such as clearing Apple purchase history or interrupted payments.
Banking/tax setup, production reviewer isolation and App Store submission remain
separate from this TestFlight test.

## Specials companion collection and payment preparation, 20 Sep 2026

**Companion code, before paid purchases:** all 40 supplied photos are bundled as transparent PNGs with specific animal names in All and the new
Specials category. Each has English/French names and a funny caption on
You and shared profiles. Tapping previews the image, name and caption above a
persistent Save button; it no longer immediately saves. Taken editions are
marked and disabled. Each photo, including alternate species poses, is one
edition with one active owner per environment. An account has one current
companion, and switching or account deletion releases its edition. A unique
index prevents simultaneous claims; failed saves retain the previous companion
and never create an offline claim. Stock animals/custom descriptions remain
unlimited. Marketing version remains 1.1.2 with a new release note.

**Compatibility:** `/api/v1/me` keeps its request and response shapes and existing
`handle_taken` error. New IDs are strings; `409 companion_taken` applies to new
limited selections. The authenticated read `/api/v1/me/companions/limited` (removed 23 Sep)
returned only `{ id, availability }`, never owner IDs. Existing fixtures are
retained. Regression coverage includes legacy builds 113, 190, 200, 201, 202,
203, 204, and 205, ordinary profile edits while a limited edition is selected,
legacy stock requests with explicit null prompts, and the frozen production
profile decoder. Older apps retain their existing photo/initials fallback for
unbundled artwork.

**Read-only live evidence:** on 20 Sep, staging `/api/app-release` returned latest
1.1.1 (201), review/internal 1.1.2 (205), enforcement off. Production returned
latest 1.1.1 (202), review/internal null, enforcement on. Legacy staging clients
therefore remain in scope. No hosted database, release policy, or live backend
was changed by this work.

**Rollout:** apply `20260920185244_limited_companions.sql` (merged into `20260920222056_paid_specials.sql` on 23 Sep), deploy the compatible
backend, allow old backend instances with closed companion enums to drain, then
distribute the native app through an authorized preview promotion. Production
requires its own authorized promotion and verification. No PR, merge, TestFlight
upload, or production deployment is included.

**Cloud verification:** at `f06f0b56`, the [Web API check](https://github.com/slooowshutter/FitFight/actions/runs/35531913350),
[disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35531913228),
[full simulator build and native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35531913341),
and [reproducible ISNet cutout job](https://github.com/slooowshutter/FitFight/actions/runs/35531913284)
all passed. The database suite preserves older-client fixtures before and after
the separately deferred direct-client permission cutoff. Actual running simulator
captures show the Specials category, image grid, selected caption and Save footer
in English/French and Day/Night. All 80 bundled full-image/portrait assets are RGBA
PNGs; the original opaque JPGs remain source references. Light/dark cutout sheets
were inspected, including a correction that preserves the pangolin's pale sock.

**Paid purchase request:** Marc subsequently requested paid Specials through
Apple. This supersedes the free claim/release behavior above, which must not ship
as the completed paid feature. StoreKit non-consumable purchases are the appropriate
Apple mechanism. This section records earlier preparation; the newer paid
implementation section above is the current code state. Marc's original "users can only have one" instruction is being
treated as one permanently owned Special per account. On 21 Sep, Marc set the
price to EUR 0.99 each. France is the base territory, with Apple's automatic
equivalent prices elsewhere. The paid implementation and its verification are described in the newer section
above. Pending reservations persisted until 23 Sep, when unpaid holds began lapsing after 30 minutes; deleted-account purchase recovery requires
support and cannot transfer a live owner’s purchase. See [the Apple research](research/apple-specials-purchases.md)
for the limitations of combining one-of-one stock with delayed StoreKit payments.

**Receipt-verification preparation:** `web/lib/apple/special-purchase.ts` uses
Apple's App Store Server Library 3.1.0 and bundled public Apple root certificates
with online certificate checks. It verifies the submitted JWS, the account,
animal, purchase type and environment, then fetches and verifies Apple's current
transaction. Current refund fields remain in the result for later reconciliation;
an old signed receipt is never a fallback when Apple's lookup fails. This module
did not grant ownership or have a route/native caller at that preparation step. That verification-only commit added no API,
database, or native model changes beyond the separately tested companion baseline.
At `7dd49c4d`, [cloud Web API checks](https://github.com/slooowshutter/FitFight/actions/runs/35539628204)
passed strict TypeScript, all 353 backend tests (including 28 purchase tests),
and contract parsing. Business cases use a mocked Apple boundary; the forgery
test exercises the real verifier. A genuine Sandbox purchase and refund have
not been verified. The unchanged companion database baseline passed its
[latest completed database run](https://github.com/slooowshutter/FitFight/actions/runs/35539222143).
The earlier branch push reports a completed Vercel preview check. Automatic
Vercel deployments are now disabled for `exclusive-animal-avatars` while the paid
flow is incomplete; GitHub-hosted verification remains enabled. This work has
not promoted the branch to staging or production.

**Apple setup:** [cloud preparation](https://github.com/slooowshutter/FitFight/actions/runs/35538448305)
created all 40 non-consumable product records and verified Family Sharing is off
for every product. Product IDs use `com.fitfight.mvp.special.` followed by the
animal ID without `limited-`, with remaining hyphens replaced by underscores.
All 40 draft prices are now set to **EUR 0.99** with France as the base territory
and automatic Apple equivalents elsewhere. The [pricing job](https://github.com/slooowshutter/FitFight/actions/runs/35541096200)
read back and verified every saved price, including no scheduled end date.
The setup reuses matching schedules and stops rather than replacing conflicting
pricing. Two earlier runs stopped before pricing: Apple's territory API requires
collection lookup, and price-point territory data needs an explicit include.
Sale availability was subsequently configured for all 40 drafts in run
35542291302. Review submissions remain unconfigured. All 80
English/French localizations are prepared. The [metadata job](https://github.com/slooowshutter/FitFight/actions/runs/35538808865)
passed on its second attempt after an Apple HTTP 500 interrupted the first pass.
Existing drafts and localizations were reused, preserving product IDs.

After Marc signed in, the dedicated `FitFight Specials` In-App Purchase key was
created and downloaded once. Its private key, key ID, and issuer ID are stored as
`APPLE_IAP_PRIVATE_KEY`, `APPLE_IAP_KEY_ID`, and `APPLE_IAP_ISSUER_ID` in GitHub
secrets and Vercel Preview/Production sensitive environment variables. A backup
outside the repository has owner-only file permissions. The private key passed
an OpenSSL structural check. [Cloud authorization checks](https://github.com/slooowshutter/FitFight/actions/runs/35539159367)
returned HTTP 200 from the read-only notification-history API in both Production
and Sandbox, with no purchase data logged. Live transaction verification is
still outstanding.
On 21 Sep, Apple's Business page lists the Paid Apps Agreement as **Pending User
Info**, dated 20 Sep 2026. The signing step is complete. Bank Accounts offers
**Add Bank Account**, with no bank listed, and the requested **U.S. Form W-9**
shows **Missing Tax Info**. Marc needs to provide these legal and payout details;
the agent has not entered or submitted them. No live payment or purchase
entitlement has been created.

**TestFlight testing:** Apple confirms TestFlight purchases always use Sandbox
and do not charge real money. The build installed at this preparation step lacked
checkout; build 206 with checkout uploaded on 23 Sep, as noted above. Once Apple
returns the products, update through
TestFlight, open You's companion picker, select Specials, and confirm the purchase
with Apple's sheet. Normal beta purchases use the tester's usual Apple Account.
A dedicated Sandbox Apple Account is needed only to use controls such as clearing
purchase history or simulating interrupted payments. Production inventory must
remain separate. Verify purchase, cancel, restart/restore and a second account
being unable to claim the same Special before calling payments ready.

## Preview promotion, 19 Sep 2026

Marc authorized merging all current develop work into preview for internal
TestFlight testing. The merge incorporates develop `f206592`, including Profiles,
Friends, rivalry and Steps statistics, saved companion descriptions and habitat
tabs, account language/appearance preferences, and comment Send button colours.
App, backend, migrations, and regression fixtures match that tested develop
revision. Preview retains its internal-only Fastlane lane and release tests;
the incoming production `automatic_release: true` setting is preserved.

**Existing cloud checks:** develop `f206592` passed the
[simulator and native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35443269621)
and [disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35443269602).
The unchanged backend passed [Web API checks at `2ea285f`](https://github.com/slooowshutter/FitFight/actions/runs/35360100259).
The latest develop commit also has successful Supabase staging and Vercel
deployment checks. Staging health reports `schema: ready` and `profile_api: true`.

**Compatibility and rollout:** `/api/v1` is retained. The three additive migrations
for Profiles/Friends, saved companion descriptions, and account preferences land
with the compatible staging backend before native distribution. Existing cloud
regressions retain builds 113, 190, 200, 201, 202, and 203, including frozen native
feedback models and the separately deferred permission cutoff. Public staging
build 201, internal build 203, and legacy clients remain admitted with enforcement
off. No production promotion or external TestFlight distribution is authorized
by this release. Signed-in physical-device testing follows installation.

**Preview verification:** the authorized merge is `c80e642`. Its app, backend,
migrations, and preserved fixtures are byte-identical to develop `f206592`.
[Web API](https://github.com/slooowshutter/FitFight/actions/runs/35444706464)
passed strict typechecking, all 318 tests, and contract parsing.
[Database](https://github.com/slooowshutter/FitFight/actions/runs/35444706482)
passed 233 pgTAP checks, all 41 transaction tests before and after the deferred
permission cutoff, legacy build 113 compatibility, and migration replay.
[Native checks and full simulator compilation](https://github.com/slooowshutter/FitFight/actions/runs/35444706444)
passed on GitHub-hosted `macos-26`. Release checks passed 18 tests and 69 assertions,
including no external submission or notification. Vercel deployment succeeded.
The [TestFlight job](https://github.com/slooowshutter/FitFight/actions/runs/35444706489)
passed distribution checks, live staging-backend readiness, archive, upload, and
Apple processing. It uploaded **1.1.2 (204)** at 13:12 UTC; Apple marked it `VALID`
and unexpired at 13:14 UTC, and confirmed internal group `Tester` receives it.
Friends Beta was left untouched. The release registry contains build 204.
Staging health remains ready; its release endpoint was still propagating the new
candidate at the final check above. The separate English/French screenshot export
was still running when this evidence was recorded. Main and its production
release policy remain unchanged; physical-device verification is Marc's next step.

## Google sign-in: prepared 19 Sep 2026

**Code:** Apple and Google sign-in are available on the welcome and signed-out
You screens. GoogleSignIn 9.2.0 uses the iOS client and Web server client for the
actual Supabase project, including Release builds pointed at staging. Both
callback schemes are registered. A fresh nonce is hashed for Google and sent raw
with the ID/access tokens to Supabase. Supabase continues to own session restore,
profile loading, and onboarding. Cancellation is silent; failed exchanges clear
Google state. Sign-out clears both sessions. Account deletion attempts Google
revocation and shows Apple disconnect instructions only for Apple identities.
English/French copy, the 1.1.2 release note, and privacy disclosures are updated.

**Live configuration:** Google is enabled in staging `zstzbfocunthczzubggz` and
production `pvqntpteehdvhqyctwum`. Each has its matching Web and iOS client IDs;
nonce checks remain enabled and email is required. The native ID-token flow does
not use a Supabase browser OAuth callback or JavaScript origin. Both Google
projects remain External / Testing. Public publishing and any required Google
branding verification are still outstanding. Credentials were exported outside
the repository to Marc's Documents/FitFight-Google-Auth folder. The app contains
only public client IDs, never the Web client secret.

**Compatibility:** additive `POST /api/v1/auth/google`. No database schema or
RLS change. Existing Apple login still works. This adds a Supabase Auth
provider using the existing profile and onboarding paths. Google and Apple
accounts with different emails, including Apple private relay, stay separate.
The same verified email attaches Google to the existing account before a
second user is created. The first Apple sign-in now stores the email Apple
sends, when it sends one.

**Cloud checks:** at `0ac4011`, [Google auth regressions, all existing native checks,
and the complete simulator build](https://github.com/slooowshutter/FitFight/actions/runs/35450678742)
passed. Google tests cover environment/client selection, registered callbacks,
fresh nonce hashing and exchange, cancellation, missing tokens, rejected exchanges,
duplicate taps, and the update gate. [TypeScript and all 318 backend tests](https://github.com/slooowshutter/FitFight/actions/runs/35450678738)
passed. [English/French screen rendering](https://github.com/slooowshutter/FitFight/actions/runs/35450678723)
passed; the Google button and welcome copy were visually checked in both languages.
The Apple system control appears as an ImageRenderer placeholder in these captures,
so its device appearance remains unverified. Localization, native API-boundary,
plist/project parsing, and whitespace checks passed. The downloaded simulator bundle preserves the existing camera and
Health permissions, both Google callback schemes, and Google SDK resources.
The staging simulator ZIP is saved in Marc's Documents/FitFight-Google-Auth/simulator.
All native compilation and simulator execution ran on GitHub-hosted macOS.
Normal CI branch triggers are restored after verification; the Google regression
stays in the regular native checks.

**Live and release:** read-only checks on 19 Sep returned HTTP 200 with Google,
Apple, and email enabled in both Supabase projects. Staging release policy lists
latest 1.1.1 (201), review/internal 1.1.2 (204), enforcement off. Production lists
latest 1.1.1 (202), enforcement on. These contracts and database grants are unchanged.
End-to-end Google consent and Supabase session creation still require an interactive
account login; device testing must include returning users, sign-out, deletion,
and Apple private-relay identities. Staging Google login on 20 Sep opened the
existing Apple `marc` account after that inbox was stored on the user. Promote
the privacy copy before distributing the new app. This branch does not upload
TestFlight or change production.

## Google button and simulator login follow-up: 19 Sep 2026

The Google control now uses a flat white surface, a centered current Google logo
and Google Sans Medium label, and the same 44pt height and 6pt corners as Apple.
Provider colors live in the design tokens. The unused GoogleSignInSwift UI product
is removed; the GoogleSignIn authentication SDK and token flow are unchanged.
English/French release copy and Day/Night screenshot coverage are included.
Asset and font provenance is recorded in `docs/design/source/google-sign-in.md`.

The first simulator ZIP was a compile artifact with linker ad-hoc signing and no
app entitlements. Marc's existing simulator security logs reported `-34018`:
"Client has neither application-identifier nor keychain-access-groups entitlements".
HealthKit also reported its missing entitlement. Recent Supabase logs contained
refreshes but no failed Google token exchange. The exported bundle itself had no
entitlements and its signing identifier was `FitFight`, not `com.fitfight.mvp`.
This makes the original artifact unsuitable for testing secure sign-in storage.

The workflows now use Xcode's ad-hoc signing path, which embeds simulator entitlements
at link time. Applying iOS entitlements afterward to the host code signature was
rejected at launch in the first validation runs. The exporter checks the embedded
XML/DER entitlement sections and signature, and rejects device archives. A disposable
hosted-simulator regression compares a probe without capabilities against the same
probe linked with Xcode's generated simulator entitlements, then verifies
generic-password add/read/delete. It uses no real account or external auth request.

**Verified at `a98a4b8`:** [all native regressions, the simulator build, and artifact
export](https://github.com/slooowshutter/FitFight/actions/runs/35454559457) passed.
The [hosted storage regression and screen rendering](https://github.com/slooowshutter/FitFight/actions/runs/35454559425)
passed: without embedded entitlements, add/read/delete returned `-34018`; with
Xcode's simulator entitlements, all three returned `0`. The complete app then
launched and rendered in English and French. The Google button's logo, font,
centering, and border were visually checked in both Day and Night for each language.
Apple's system control still appears as the known ImageRenderer placeholder.
The downloaded universal bundle's
XML/DER sections, app identifier, HealthKit capability, Google callback schemes,
SDK resources, font, staging endpoints, and signature were checked. The verified
ZIP and extracted app replaced the old download in Marc's
`Documents/FitFight-Google-Auth/simulator`; `build-verification.json` records the
commit, checksum, and cloud evidence. Native compilation and execution stayed in
GitHub-hosted CI. Normal workflow branch triggers are restored after verification.

A complete Google consent/login still requires an interactive retry after installing
the replacement. No hosted auth configuration, API, or database contract changed for
this fix. No PR, merge, deployment, or TestFlight upload was made.

## Compact suggested fight cards: prepared 19 Sep 2026

**Code:** Suggested fights on New and under Fights > Invited use compact rows
with the invitation card's spacing, green surface, title, participant count, and
small Join pill. Tapping the row opens the existing fight preview before joining.
The full schedule, recurrence, stake, and sharing disclosure appear in that
preview. Already joined fights open their existing detail screen. The onboarding
offer keeps its full details because its button joins directly. A localized
1.1.2 release note and a Day screenshot of New were added.

**Verification:** localization, native API-boundary, and whitespace checks passed.
The [hosted simulator build and English/French captures](https://github.com/slooowshutter/FitFight/actions/runs/35455820424)
passed at `813e1bb`. The 72-point rows were visually checked in both Night and Day.
These are static captures; signed-in device interaction was not tested. No local
native compilation ran. The temporary feature-branch screenshot trigger was
removed after verification; native sources are unchanged from the checked commit.
API contracts and the database are unchanged; no backend rollout is needed. No
PR, deployment, release-branch merge, or TestFlight upload was performed.

## Feed comments and hearts: prepared 19 Sep 2026

**Code:** Feed and Fight-thread comments use one newest-first conversation with
replies nested beneath their parent. The Most comments / Most recent control is
removed. Bold names and muted times sit above lighter comment text, with compact
Reply controls below and a heart on the right. The composer centers its text,
inline send arrow, and reply dismiss button. Emoji reactions start on the left,
ranked by count, followed by unused presets in a horizontal strip. The Other
emoji button stays visible beside the strip. Profile links, translation, reporting, deletion, mention
suggestions, reaction identities, and comment pagination remain available.
English and French copy and a 1.1.2 release note are included.

**Contract:** additive optional `like_count` and `liked_by_me` comment fields and
idempotent `PUT /api/v1/posts/{postID}/comments/{commentID}/like` with `{ liked }`.
`/api/v1`, existing comment creation/deletion, omitted sort, both explicit sort
values, and cursors stay supported. Migration
`20260919160000_feed_comment_likes.sql` adds private comment likes with forced RLS,
server-only grants, deletion cascades, and the existing live Feed invalidation.
The backend checks post access, comment ownership by that post, deleted authors,
and bilateral author blocks before saving a heart.

**Supported clients:** read-only `/api/app-release` checks on 19 Sep returned
staging latest **1.1.1 (201)**, review/internal **1.1.2 (204)**, enforcement off;
production latest **1.1.1 (202)**, null review/internal candidates, enforcement on.
The released comment decoders in sources `d97145a` (201), `e2783be` (202), and
`origin/fitfight-1.1.2-preview` (204) are identical. Preserved legacy fixtures and a
frozen released decoder cover old responses and the additive fields. Staging's
legacy request behavior remains supported while enforcement is off.

**Cloud checks:** backend typecheck and all 319 unit tests passed in
[Web API](https://github.com/slooowshutter/FitFight/actions/runs/35446705100).
[All native regressions and the iOS simulator build](https://github.com/slooowshutter/FitFight/actions/runs/35447298734)
passed at `3a4f811`. Coverage includes optimistic like/unlike, duplicate taps,
rollback, pending refreshes, account changes, request encoding, and released-client
decoding. [Database verification](https://github.com/slooowshutter/FitFight/actions/runs/35446705120)
passed migrations, SQL lint, pgTAP, legacy build 113, and all 42 transaction tests
both before and after the existing client-permission cutoff. Comment checks cover
persistence, access, cascade deletion and legacy reads. No native build ran on the
workstation. [Live iPhone simulator captures](https://github.com/slooowshutter/FitFight/actions/runs/35447298734)
were visually checked in English/French and both themes, including the inline reply
state and a larger text setting. Names and comment text, heart states/counts, preset
emoji, the fixed custom-emoji button, and composer controls remain visible without
overlap. Temporary CI triggers and capture steps were then removed. Backend,
migration, and test sources are unchanged from their successful cloud runs.

**Native layout refinement:** the spacing, typography, centered composer, and
reaction-order revision passed all native regressions and simulator compilation
at `f755da43` in [hosted verification](https://github.com/slooowshutter/FitFight/actions/runs/35450260915).
Live English/French captures in Night/Day confirm wrapped comment text, name/time
hierarchy, ranked reactions, visible custom emoji, and heart states/counts. The
French reply state was also checked at the larger simulator text setting. The
focused cloud captures exposed a separate keyboard visibility issue: the keyboard
tutorial covered one capture and the other did not scroll the input into view.
The cloud-built app was installed in the existing iPhone 17 simulator without a
local build. Direct interaction checks confirmed centered single-line and
multiline reply controls, enabled Send with text, disabled Send after clearing,
draft retention on Cancel reply, and opening/cancelling the custom emoji picker.

**Still open:** showing the software keyboard can cover the inline composer.
The screenshot check in `.context/check_comment_keyboard.py` reproduced this on
the cloud captures and the local simulator. Two scroll-target adjustments also
failed that check and were removed. Native sources are restored byte-for-byte to
the verified `f755da43` layout revision. Keyboard auto-scroll and physical signed-in
two-device checks remain outstanding; this sample preview does not save reactions
or comments. Temporary cloud capture steps and branch triggers are restored to
their normal configuration.

**Rollout:** apply the additive migration first, deploy the compatible backend,
then distribute the new native build. PR review into `develop` was requested;
no release-branch merge, staging/production deployment, or TestFlight upload was performed.
Physical signed-in two-device heart/reply verification remains outstanding.

**Develop integration, 19 Sep:** merged `c78f02de` into this feature branch,
preserving both sets of release notes, translations, and status entries. Comment
likes now follow the incoming standard-row convention: a UUID primary key,
default creation/update timestamps, the shared update trigger, and a unique
comment/user pair that preserves idempotent writes. The two new profile joins use
the canonical `profiles.id`; the API contract and legacy foreign key stay unchanged.
Read-only release rechecks still admit staging 201/204 and production 202 as above.
Localization, native API boundary, migration safety, and whitespace checks passed;
post-merge backend, disposable database, and native checks will run on the PR push.

## Manual notification endpoint: prepared 19 Sep 2026

`POST /api/admin/notifications` accepts `{ "username": "@marc", "message": "Bonjour !" }`
with `Authorization: Bearer <cron secret>`. It reuses `CRON_SECRET`, or
`FITFIGHT_CRON_SECRET` when the primary variable is unset, and the existing profile
lookup, active-device lookup, and APNs sender. It sends once to the newest active
device and returns Apple's acceptance, HTTP status, request ID, and reason.
Manual sends are not recorded in the database; each POST is a new send.
No admin page, migration, mobile API change, or iOS update is included.
After merging `develop` at `05e2ffb9`, cloud TypeScript and all 321 backend tests
passed. Handler checks also passed authentication, validation, missing
configuration/device/profile, and Apple acceptance/rejection with mocked external
boundaries. Endpoint not deployed; verification sent no real notifications.

## Feedback filtering and management: prepared 19 Sep 2026

**Code:** the existing Feedback cards and screen styling remain. The filter tabs
are replaced by the loaded post count and a small, bare filter icon using the
same `mossText` green as Edit profile, aligned with the header's plus button. Its
drawer applies status (Open/Archived), type (All/Features/Bugs), and order (Most
upvoted/Newest first/Oldest first) together. Defaults show both types, hide archives,
and rank by votes. Authors can delete their own posts; admins can delete any post,
archive with an optional public reason, and reopen. Archived posts retain their
votes and discussion while closing new votes/comments. Actions live in the
existing ellipsis menus. The HTML prototype was removed, and a localized 1.1.2
release note was added. See [implementation details](proposals/feedback-management.md).

**Contract:** `/api/v1/feedback` adds optional status/sort inputs and additive
archive/capability fields. Existing DELETE permits authors as well as admins; PATCH
on the post route archives/reopens for admins only. Migration
`20260919135803_feedback_archiving.sql` adds archive columns and an index without
changing client grants or RLS. Sorting/filtering happens before the existing
100-post limit. Votes/comments serialize against archival; attempts on an already
archived post use the existing `409 conflict` error shape. Legacy request/response
fixtures remain intact.

**Supported clients:** read-only release checks on 19 Sep found staging latest
1.1.1 (201), review/internal 1.1.2 (204), enforcement off; production latest 1.1.1
(202), enforcement on, no review/internal candidate. Released feedback decoders for
201 and 202 are identical. Frozen decoders preserve those builds plus 204;
HTTP/database coverage retains builds 113, 190, 200, 201, 202, 203, and 204.
Build 204's source is `c80e642a`, confirmed by its
[TestFlight workflow](https://github.com/slooowshutter/FitFight/actions/runs/35444706489).

**Cloud checks:** [web typecheck, contract parsing, and all 321 tests](https://github.com/slooowshutter/FitFight/actions/runs/35448105709)
passed at `8433799`. [Disposable database verification](https://github.com/slooowshutter/FitFight/actions/runs/35448105721)
passed migrations/lint, 233 pgTAP checks, preserved build 113 fixtures, and all 44
transaction tests both before and after the deferred client-permission cutoff.
Historical migration replay and deletion checks also passed. New checks cover
owner/admin permissions, archive/reopen, cascade deletion, ordering, and concurrent
votes/comments waiting for an archive commit before rejecting the write. These
runs predate integration with the latest standard-row changes from `develop`.

The [native regressions and full simulator build](https://github.com/slooowshutter/FitFight/actions/runs/35449011830)
passed at `37f364b` on GitHub-hosted macOS, including frozen decoders for builds
201/202 and 204, archive failure/reopen, and protection against stale responses.
The [database recheck](https://github.com/slooowshutter/FitFight/actions/runs/35449011825)
also passed. [English/French screen captures](https://github.com/slooowshutter/FitFight/actions/runs/35449011795)
were inspected in Night and Day: the filter drawer shows every choice at normal
text size, and the count/icon row uses the existing palette. The capture path
renders the drawer's scroll content explicitly, matching the existing Preferences
capture approach. Static ImageRenderer captures still substitute placeholders for
UIKit menus, so they do not verify menu interaction. Localization, native
API-boundary, migration-safety, and whitespace checks passed. No native compilation
or database testing ran on the workstation.

**Icon refinement, 19 Sep:** the filter is a smaller, bare icon in `mossText`,
matching Edit profile. Its 36-point layout column aligns with the header's plus
button while the label retains a 44-point tap target. The
[hosted simulator compile and screenshot export](https://github.com/slooowshutter/FitFight/actions/runs/35449754472)
passed at `33164d3`; the final icon was visually checked in Night and Day captures.
Localization and
whitespace checks passed. This refinement changes no API, schema, or business logic.

**PR preparation, 19 Sep:** merged `develop` at `8f1e58ed` into the feature branch,
preserving both sets of release notes, translations, and screenshots. Feedback
queries retain the new `profiles.id` lookups alongside archive write locks.
[PR #290](https://github.com/slooowshutter/FitFight/pull/290) targets `develop`;
its checks revalidate the combined native, backend, and migrated database sources.
Those checks were running when the PR opened; earlier runs above are separate
evidence, not a result for the integrated branch.

**Rollout:** apply the additive migration, deploy the compatible backend and drain
older instances, then distribute the native controls. No hosted database change,
live deployment, release-branch merge, or TestFlight upload was performed.
Signed-in device checks for author deletion, admin archive/reopen, VoiceOver, and
larger text remain outstanding. Cloud screenshots and regressions do not replace
those device checks or establish production readiness.

## Standard row columns with API v1: prepared 19 Sep 2026

**Code:** the additive `20260919131732_standard_row_columns.sql` migration
standardizes all 60 FitFight-owned `public` / `private` tables. It adds 36
missing IDs, 30 creation timestamps, and 49 update timestamps. Existing keys,
foreign keys, grants, RLS, and domain timestamps remain. Generated ID aliases
reuse existing unique identifiers; compound-key tables receive UUID defaults
without changing their conflict targets. A private trigger maintains update
timestamps, including writes from older backends. Backfill provenance and the
rollout order are documented in [backend](backend.md#standard-row-columns).

**Contract:** backend profile queries read `id`, while `/api/v1` retains
`user_id` in the existing profile and embedded-identity responses. No v2,
native model, API fixture, marketing version, or client permission cutoff is
included. `profiles.user_id` remains for legacy signup, direct clients, existing
foreign keys, and running backends. Its generated `id` cannot drift. Aliases
use non-unique lookup indexes because their existing source keys already
ensure uniqueness; a cloud concurrency regression caught that redundant
unique indexes could break legacy `ON CONFLICT` writes.

**Supported clients:** read-only release checks on 19 Sep returned staging
latest **1.1.1 (201)**, review/internal **1.1.2 (203)**, enforcement off;
production latest **1.1.1 (202)**, no candidates, enforcement on. The preserved
build 113 direct-Supabase fixture remains unchanged. HTTP compatibility checks
cover builds 113, 190, 200, 201, 202, and 203, including the exact v1 profile
field set. Optional staging updates still require legacy compatibility.

**Cloud verification:** [strict TypeScript, all 318 backend tests, and API contract
parsing](https://github.com/slooowshutter/FitFight/actions/runs/35445877648)
passed at `97947dc`; backend and contract files remain unchanged since that run.
The final [disposable database replay](https://github.com/slooowshutter/FitFight/actions/runs/35446703437)
passed at `b2b8de6`: migrations, SQL lint, preserved build 113 requests, 249
schema/RLS assertions, and all 41 integration tests both before and after the
deferred client-permission cutoff. Populated historical replay passed 45
assertions and the profile-record compatibility test. It verifies backfill
timestamps, retained rows/values/keys, and no metadata-only Realtime events.
Migration and test files remain unchanged since this run. The temporary
feature-branch CI triggers were removed after verification. Native checks were
not rerun because no native code or contract fixture changed.

**Live rollout:** no staging or production deployment, hosted migration,
release-branch merge, TestFlight upload, or PR was performed. Apply the additive
migration, verify it, then deploy the compatible backend through the normal
authorized staging and production promotions. The updated readiness check
requires the migration record and profile columns. Verify live schema/row
counts and signed-in behavior for each environment before its rollout. Staging
database/backend changes reach testers on `develop`; `preview` cuts the TestFlight
binary. Production migration/backend changes on `main` must serve the installed
App Store build while Apple reviews the next one. This code requires no new app
build. Removing legacy identifiers and direct access remains a separate rollout.

## Fight Details tab: prepared 19 Sep 2026

**Code:** the [Details backlog item](https://app.notion.com/p/3e08907c7ecf8156a21ed76c23276427)
replaces the Fight's Share tab with Details. It shows the current round's start
and end dates/times in the Fight time zone, creator when available, and current
participant count. Invited and next-round members are excluded from that count.
The information card has a Details heading and separator, matching Share above
the existing share sheet, invite link, and copy-code controls grouped below.
Details remains available without a join code; legacy fights without a stored
time zone use the phone's zone, matching the existing editor. Stats, Feed,
recurring History, and the pre-join preview keep their existing behavior.
A 1.1.2 release note includes English and French copy.

**Cloud checks:** [simulator compilation and all native regression checks](https://github.com/slooowshutter/FitFight/actions/runs/35445969544)
passed at `4dfcdb4` on GitHub-hosted `macos-26`, including preserved API decoding,
language switching, standings, and navigation. [English/French screen captures](https://github.com/slooowshutter/FitFight/actions/runs/35445969554)
passed and were visually checked in Night/Day, with accessibility text, and for a
legacy fight without a code, creator, or stored time zone. Source localization,
native API-boundary, and whitespace checks also passed. No native build ran on
the workstation. The temporary feature-branch CI triggers were then removed.
The follow-up Details section heading uses the existing localized section-header
component. Its [cloud simulator build and refreshed English/French captures](https://github.com/slooowshutter/FitFight/actions/runs/35447146255)
passed at `249a240`; the matching headings and spacing were visually checked in
Night and Day. The temporary screenshot trigger was removed after this run,
with no subsequent app-source changes.

**Contract and deployment:** native presentation only. API requests/responses,
native API models, database schema, and supported-client contracts are unchanged.
No backend rollout is required. No PR, release-branch merge, or TestFlight upload
was made. Physical-device share-sheet and clipboard checks remain outstanding.

## Notification destinations: prepared 19 Sep 2026

**Code:** Fight notification links now preserve the exact round in their URL.
The six-hour final-sync reminder already carried the correct Fight ID, but native
navigation replaced a pending or completed round with the current live round of
the same recurring series. The destination stays on the notified round after a
snapshot refresh or a cold start that loads the Fight later. Ordinary Fight-list
and Feed channel navigation retain their current-round behavior. A 1.1.2 release
note includes English and French copy.

**Sender audit:** all ten existing notification kinds retain their targets through
the outbox and APNs payload. No file-target notification kind exists in FitFight.

| Notification kinds | Existing target |
| --- | --- |
| `fight_ended`, `grace_reminder` (12h, 6h, 1h), `fight_finalized`, `fight_invite` | Exact Fight ID in `/fights/{id}` |
| `daily_status` | Exact Fight ID plus `daily_status=1` |
| `feed_post`, `post_reaction`, post `mention` | Exact `post` ID |
| `post_comment`, `comment_reply`, comment `mention` | Exact `post` and `comment` IDs |

**Regression evidence:** `python3 scripts/test_feed_activity.py`
[reproduced the wrong round on hosted macOS](https://github.com/slooowshutter/FitFight/actions/runs/35444007879)
before the fix: "A reminder must open its exact Fight round even after the next
round starts". The runner now exercises the production tab state, Fight selection,
and navigation methods instead of stubbing `openFight`. Coverage includes every
tab, pending/completed/invited/live rounds, delayed snapshots, subsequent refreshes,
post/comment replacement, unavailable targets, daily recaps, and the unchanged
build 201/202 route parsers. Push delegate checks also cover both current nested
and legacy flat payloads before startup configures navigation.

**Cloud checks:** [the iOS simulator build and all native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35444061127)
passed at `2d40a1d` on GitHub-hosted `macos-26`. This includes the corrected
notification tests, session/push checks, normal Profile/Feed navigation, preserved
API decoding, and localization checks. No native build ran on the workstation.
The temporary feature-branch CI trigger was then removed; app and test sources
are unchanged from that successful run.

**Contract and deployment:** native navigation only. API, APNs payload, database
schema, and backend behavior are unchanged. No server rollout is required for
this fix. No PR, release-branch merge, deployment, or TestFlight upload was made.
The fix needs a new app build through the usual authorized release process.
Physical-device APNs tap verification remains outstanding.

## Account preferences: prepared 17 Sep 2026

**Code:** You → Settings → Preferences appears immediately below Refer a friend.
It saves language (Follow iPhone, English, French) and appearance (Follow iPhone,
Light, Dark) to the account. Existing notification settings and beta access are
available there, alongside installed source, version/build, and account
environment. Versions remains under Settings and the main version label stays
at the top of You. A 1.1.2 release note includes English and French copy.

**Contract:** additive `GET/PATCH /api/v1/me/preferences` and private
`account_preferences` storage. Existing profile, notification, and Fight API
contracts and client grants are unchanged. Partial updates preserve concurrent
changes to other fields. Settings are cached per account/environment; sign-out,
account switching, failed writes, and stale reads cannot apply another account's
preferences. Beta and App Store preferences remain separate.

**Cloud checks:** [TypeScript and all 294 backend tests](https://github.com/slooowshutter/FitFight/actions/runs/35176446458)
passed. [Disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35176526612)
passed migrations, SQL lint, pgTAP, preserved build 113 fixtures, and all 23
transaction tests both before and after the existing client-permission cutoff.
Preference checks cover defaults, persistence, concurrent updates, account
isolation, grants, constraints, and deletion cleanup. The account-preference
backend and migration files are unchanged since those runs.

The earlier [native regression checks and simulator build](https://github.com/slooowshutter/FitFight/actions/runs/35177250042)
passed at `38e1d46`. The production preference store was checked for language
switching, response decoding, partial requests, cache restoration, failed saves,
stale reads, and account changes. [English/French screen captures](https://github.com/slooowshutter/FitFight/actions/runs/35177250117)
include Preferences in both themes; the captured layouts were visually checked.
Localization, native API-boundary, and whitespace checks also passed. No native
build ran on the workstation. Physical App Store/TestFlight identification and
signed-in two-device UI checks remain outstanding.

**Review fixes, 18 Sep:** Follow iPhone preserves the device locale. Explicit
English/French choices retain its region, calendar, first weekday, and clock
preferences. SwiftUI observes language selection without recreating the signed-in
view, so unfinished fights and posts keep their state while text updates. Account
changes still reset that state. An English/French 1.1.2 release note records the fix.

Hosted regressions [reproduced both review findings](https://github.com/slooowshutter/FitFight/actions/runs/35338416694).
The corrected preference checks passed for UK English, Canadian French, and US
English with a 24-hour override. A SwiftUI hosting check exercises the production
signed-in identity modifiers and preference store, checking draft retention during
remote refresh and local saves, live translation, and draft isolation on account
switches. All existing native checks and the iOS simulator build also passed in
[the cloud verification run](https://github.com/slooowshutter/FitFight/actions/runs/35338717280)
at `b0c33aa`. That run covers the regional-format and draft-state fixes.
No API or database contract changed, and no live deployment or TestFlight upload
was made. These hosted checks do not replace physical signed-in two-device checks.

**Offline Fight copy fix, 18 Sep:** app-generated status, invitation, and end-date
labels now rebuild from existing confirmed Fight data on a language change. They
no longer depend on a successful snapshot request. The updated labels are cached
for offline relaunch. Fight names, user-written stakes, participant names, scores,
and deadlines are preserved. API and database contracts are unchanged. A 1.1.2
release note includes English and French copy.

The new `python3 scripts/test_fight_localization.py` regression
[failed against the previous implementation on hosted macOS](https://github.com/slooowshutter/FitFight/actions/runs/35347152418/job/105606316598):
"Ended must switch to French even when every Fight request fails". It exercises
the production language-change handler, snapshot mapping, and local cache with
failed HTTP reads. The corrected regression, all existing native checks, and the
iOS simulator build passed in [hosted verification](https://github.com/slooowshutter/FitFight/actions/runs/35347513091)
at `8d76256`. Checks cover English/French switching, invitation previews, preserved
names and stakes, unchanged scores and deadlines, and offline cache restoration.
Localization, native API-boundary, and whitespace checks also passed. That run
predates the develop integration below; normal CI branch triggers are restored.
Physical-device verification remains outstanding.
At that stage, no PR, release-branch merge, live deployment, or TestFlight upload
was made.

**Live and supported clients:** read-only release checks at **03:20 UTC on
17 Sep** returned staging latest **1.1.1 (201)**, review/internal **1.1.2 (203)**,
with enforcement off. Production latest is **1.1.1 (202)**, enforcement on, with
null review/internal candidates. Before the develop integration below, the
profile model was byte-identical in sources `d97145a` (201), `e2783be` (202),
`83ac0d8` (203), and the preferences branch. Legacy staging clients remain
supported. Apply the additive migration, deploy the compatible backend, then
distribute the app. These release checks made no hosted database writes or live
deployments.

**Develop integration, 18 Sep:** merged `origin/develop` at `f17a456` into the
preferences branch, retaining profile navigation, friend controls, saved companion
descriptions and habitat tabs. Those screens use the account language; the Fight
composer retains its saved time zone alongside the selected language and device
region. Both sets of translations, release notes, and native regressions remain.

Combined revision `9d5b076` passed cloud checks on
[PR #285](https://github.com/slooowshutter/FitFight/pull/285):

- [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35348759910): strict typechecking, all 317 backend tests, and API contract parsing.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35348760015): migrations, SQL lint, 233 pgTAP checks, build 113 compatibility, and all 36 transaction tests before and after the deferred client-permission cutoff, without skips; historical deletion and profile-record migration replay also passed.
- [Native](https://github.com/slooowshutter/FitFight/actions/runs/35348760090): preference persistence, regional formats, draft retention, offline Fight localization, existing profile/companion regressions, older API response decoding, and full iOS simulator compilation on hosted `macos-26`.
- [Screenshots](https://github.com/slooowshutter/FitFight/actions/runs/35348759988): English/French simulator screen exports completed.

Vercel created a Preview deployment automatically for the PR. No hosted database
changes, staging or production deployment, or TestFlight upload was made.
Physical signed-in two-device checks remain outstanding. The migration, backend,
then-app rollout order above still applies.

**Further develop integration, 18 Sep:** merged `origin/develop` at `c86d657`
into the preferences branch in `0d3f08b`. Resolutions preserve shared-membership
Profile history, invitation-aware join buttons, post-join HealthKit sync, and
Feedback refresh and comment controls while keeping app copy in the account
language. Both translation catalogs and all native regressions remain. The new
feedback decoder runner includes the existing app-localization dependency;
frozen build 201/202 models and fixtures are unchanged.

Cloud verification of `0d3f08b` passed:

- [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35357049487): strict typechecking, all 318 backend tests, and API contract parsing.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35357049512): migrations, SQL lint, 233 pgTAP checks, legacy build 113 compatibility, and all 41 transaction tests before and after the deferred permission cutoff without skips; historical migration replay also passed. Retained HTTP cases cover builds 113, 190, 200, 201, 202, and 203.
- [Native](https://github.com/slooowshutter/FitFight/actions/runs/35357049486): all preference, offline localization, Profile interaction, rematch, and frozen build 201/202 feedback checks, plus the full simulator build on hosted `macos-26`.
- [Screenshots](https://github.com/slooowshutter/FitFight/actions/runs/35357049537): English/French simulator screen exports completed.

These are cloud checks of the combined code. No hosted database change, staging
or production deployment, release-branch merge, or TestFlight upload was performed.
Installed-device verification and the existing rollout order remain unchanged.

## Develop merge verification, 18 Sep 2026

Merged `origin/develop` at `f17a456` into `feedback-status-notifications`. The
resolution retains shared-membership Profile visibility, onboarding HealthKit sync,
separate Feedback comment buttons, and deferred feedback progress. It incorporates
the incoming Profile statistics, saved time zones, Feed, companion, administration,
and release configuration changes. History uses `develop`'s explicit selected-round
navigation. Calendar-day rematch data takes precedence when present; older responses
retain the saved-time-zone and exact-duration behavior.

The original Profile expansion migration from `develop` already creates private
history identifiers. The redundant, undeployed follow-up migration was removed;
the merged backfill checks retain both scheduled-result and identifier-isolation
coverage. `/api/v1` and the optional `membershipState` and `duration_days` additions
remain compatible. Frozen build 201/202 decoders and legacy request fixtures are
unchanged.

**Cloud checks passed on `6a060e2`:**

- [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35352310881):
  strict typecheck, all 315 backend tests, and API contract parsing.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35352310911):
  schema lint, 228 pgTAP checks, all 40 integration tests before and after the
  deferred permission cutoff, build 113 compatibility, and historical
  backfill/deletion rehearsals. Supported-client HTTP cases include builds
  113, 190, 200, 201, 202, and 203.
- [iOS simulator](https://github.com/slooowshutter/FitFight/actions/runs/35352310913):
  app compilation on GitHub-hosted `macos-26`, all native regression checks from
  both branches, and English/French validation passed.
- [Bugbot routing tests](https://github.com/slooowshutter/FitFight/actions/runs/35352310894)
  passed for the incoming workflow.

The validation snapshot matches the merged app, backend, migrations, and tests.
Only this evidence record and isolated CI/deployment configuration differ.
Read-only release checks still show staging latest 1.1.1 (201), review/internal
1.1.2 (203), enforcement off; production latest 1.1.1 (202), no candidates,
enforcement on. No live deployment occurred. Existing rollout order remains
additive migrations, compatible backend, then an authorized native release.
Installed-device HealthKit, interaction, and accessibility checks remain outstanding.

## Profile interaction fixes, 18 Sep 2026

**Code prepared, not deployed.** Joining a Suggested Fight during onboarding now
waits for the existing post-membership HealthKit sync, standings refresh, and offer
reload. The sync reads the newly joined Fight windows instead of coalescing with an
earlier sync. Continue and Skip stay disabled during the join; account changes stop
the old screen from publishing a later response.

Profile history opens the exact selected round through navigation and subsequent
refreshes. The main Fight list and Feed/deep links still select the current round
when opening it. In Feedback, the author opens their Profile and the separate
comment-count button opens the request discussion, both with 44-point tap targets.

**Contract:** these are native interaction changes using existing `/api/v1` requests
and models. No API field, database schema, or frozen client fixture changed. The
previous release-policy observations and backend compatibility checks below still
apply. The new English/French release note keeps marketing version **1.1.1**.

**Cloud checks passed on `b5b6bf2`:**

- [iOS simulator](https://github.com/slooowshutter/FitFight/actions/runs/35349335903):
  the GitHub-hosted `macos-26` app build, English/French validation, existing native
  regressions, and the new onboarding/navigation interaction checks passed.
  Suspended API and HealthKit boundaries verify join-before-sync ordering, no
  coalescing with earlier windows, repeated taps, rejected joins, account changes,
  selected finished/pending rounds, final-sync refreshes, and current-round Feed links.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35349335792):
  all 35 integration tests passed before and after the deferred client-permission
  cutoff, with schema lint, pgTAP, build 113 compatibility, and deletion rehearsals.
  Supported-build HTTP coverage remains unchanged.
- Backend code is unchanged from the [277-test Web API run](https://github.com/slooowshutter/FitFight/actions/runs/35347391067)
  recorded below, including its strict typecheck and contract parsing.

The [initial interaction run](https://github.com/slooowshutter/FitFight/actions/runs/35349065629)
reproduced the missing sync and wrong-round navigation before the fixes. The passing
snapshot matches the workspace's app, backend, and test contents; only documentation
and isolated CI/deployment configuration differ. Feedback tap routing was checked
in the view code. Real-device HealthKit, tap, and VoiceOver checks remain after an
authorized release. No PR, merge, TestFlight upload, or deployment was performed.

## Shared Fight list correction, 18 Sep 2026

**Code prepared, not deployed.** Another person's Profile now requests **Fights
together**, regardless of their Competitive/Public settings. Both people must still
have accepted or deferred membership in the round and, when present, its series.
Scheduled, live, finished, and cancelled shared rounds remain eligible. Leaving a
series hides its older rounds from this list even when their frozen results remain.
The standalone Rivalry Rematch button is removed. A person's own result history
and historical competitive totals are unchanged.

**Contract:** `/api/v1/profiles/{userID}/history?shared=true` now applies current
shared membership before pagination. Response fields and cursors keep their existing
shapes. The existing nullable `rivalry.rematch` field also requires current shared
membership, preventing private action text from leaking through historical scores.
No database schema change or fixture replacement is required for this correction.

**Cloud checks passed on `5119c57`:**

- [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35347391067):
  strict typecheck, all 277 backend tests, and API contract parsing.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35347391089):
  disposable migrations, schema lint, pgTAP, build 113 compatibility, and all 35
  integration tests before and after the deferred client-permission cutoff.
  The existing HTTP cases for builds 113, 190, 200, 201, 202, and 203 still pass.
- [iOS simulator](https://github.com/slooowshutter/FitFight/actions/runs/35347391041):
  GitHub-hosted `macos-26` app build, English/French validation, Profile state tests,
  unchanged frozen build 201/202 decoders, and existing native regressions.

The new regressions cover departure by either person, series departure with retained
old-round membership, scheduled/final/cancelled rounds, private/Casual profiles, and
pagination. The first cloud run reproduced the shared-history and native filter
failures before implementation. This snapshot checked the shared-list changes;
the subsequent native interaction fixes are recorded above.
The live release policies remain as recorded below. These are cloud test results,
not installed-client or live deployment evidence.

**Remaining:** the per-Fight new-week action is not implemented while the choice
between another round in the original series and a separate Fight is pending.
The three other review findings are addressed above. Deploy the branch's existing
additive Profile migrations, then the compatible backend, then an authorized native release.
Neither environment was changed; installed-device checks remain after rollout.

## Feedback progress deferred, 18 Sep 2026

Marc deferred request progress tracking. The current branch removes its status and
Next UI, status command, automatic system comments, Send approval/build transitions,
workflow configuration, and unapplied two-column migration. Ordinary feedback,
votes, user comments, author Profile links, and the existing explicit Send to Cursor
remain. Profiles, Friends, rivalries, Suggested Fights, and their review fixes stay.
The [proposal](proposals/feedback-workflow.md) and [historical plan](proposals/feedback-implementation-plan.md)
are marked deferred. A Notion backlog entry is pending a connected Notion account.

**Contract:** `/api/v1` is unchanged. Feedback uses its existing request/response
contract, with the retained optional comment `author_id` for shared Profiles.
The removed workflow fields and endpoint were unreleased. Frozen build 201/202
feedback decoders and the old response fixture remain unchanged; current Profile
responses receive a separate fixture. No hosted schema or data was changed.

**Live policy observation, 18 Sep:** staging latest **1.1.1 (201)**, review/internal
**1.1.2 (203)**, enforcement **off**; production latest **1.1.1 (202)**, no
review/internal candidates, enforcement **on**. These were read-only observations,
not deployments or installed-client tests. Legacy staging clients still require
compatibility while enforcement is off.

**Cloud verification passed on `e798399`:**

- [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35339092473):
  strict typecheck, all 276 backend tests, and API contract parsing.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35339092545):
  disposable migrations, schema lint, pgTAP, build 113 compatibility, and all 33
  integration tests before and after the separately deferred client-permission
  cutoff. Deletion and historical backfill rehearsals also passed. Feedback HTTP
  requests cover builds 113, 190, 200, 201, 202, and 203, ordinary comments/votes,
  optional Profile author IDs, metadata privacy, and authorized explicit Send.
  A controlled provider response verifies Send without launching a real agent.
- [iOS simulator](https://github.com/slooowshutter/FitFight/actions/runs/35339092465):
  GitHub-hosted `macos-26` app build, English/French validation, frozen build 201/202
  feedback decoding, Profile access/state tests, rematches, and existing native
  regressions. Build 203 is covered by HTTP headers, not a separately frozen decoder.

The validation snapshot matches the workspace's app, backend, migrations, and tests.
Its only configuration differences select the isolated validation branch for CI and
disable that branch's Vercel deployment. All 21 pre-existing Profile/discovery fixes
were checked unchanged against the starting workspace. These cloud checks do not
constitute a live deployment or installed-device verification.

**Rollout:** no workflow schema/configuration step is needed. Retained Profile
migrations still precede compatible backend code and a separately authorized native
release. No branch merge, PR, TestFlight upload, or production deployment was performed.
Signed-in device checks remain after rollout.

### Retained Profile review fixes, 17 Sep 2026

Suggested Fight cards now distinguish invitations from accepted/deferred membership.
The `/api/v1` list response adds optional `membershipState` without changing
`alreadyMember`, so existing clients retain their contract. New native cards keep
invitations actionable on both New and onboarding.

Rematches add optional `duration_days`, calculated in the original Fight's time
zone, while preserving `duration_seconds` and `action_text`. Native composition uses
calendar days for the existing presets, including Fights spanning either clock
change. Older responses without the new field still decode.

Profile history rows and cursors now use stable, random identifiers for each
participant's record. After merging `develop` on 18 Sep, these identifiers are part
of the original Profile expansion migration. The redundant, undeployed follow-up
migration was removed. Identifiers remain stable during participation updates.
A reader with Fight access still receives the real `fight_id`; other readers
cannot correlate participants through identical IDs. Profiles remain an unreleased
contract; installed builds 113, 190, 200, 201, and 202 do not use these history cursors.

## Companion descriptions and habitat tabs: prepared 17 Sep 2026

**Code:** choosing a stock animal keeps the saved custom description. The picker
has All, Yours, Make it yours, Mountains, Water, Forest, and Jungle tabs using
the 12 existing animals. Yours reuses saved descriptions without duplicates; the account library
also works on another device. Local caches are scoped to the user, hidden while
signed out, and removed on account deletion. English/French copy and a 1.1.2 release
note are included. This is a description library, not image generation. Additional
species and their artwork are not implemented. Previously erased descriptions
cannot be reconstructed from the current profile.

**Contract and rollout:** `GET /api/v1/me/companions` is a new authenticated read
returning a string array. Existing profile requests/responses and `/api/v1` remain
unchanged, including null `companion_prompt` for stock animals. The additive
`20260917010915_saved_companion_prompts.sql` migration backfills current descriptions
into a private library. An internal capture trigger preserves subsequent writes
from both older and newer backends; there is no app-facing RPC or client grant.
Deploy the migration, then the backend, then distribute the native build through
an authorized preview promotion. Read-only release checks on 17 Sep returned
staging latest 1.1.1 (201), enforcement off, and production latest 1.1.1 (202),
enforcement on; review/internal were null in both. Those builds' profile decoders
were inspected; their contract is unchanged. Legacy build 113 fixtures are retained.

**Cloud checks:** the [native regression](https://github.com/slooowshutter/FitFight/actions/runs/35169363752)
reproduced the erased prompt before the fix. [Web checks](https://github.com/slooowshutter/FitFight/actions/runs/35170095838)
pass TypeScript and all 272 tests. [Disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35170095821)
pass migrations/RLS, build 113 compatibility, and all 21 integration tests before
and after the deferred permission cutoff, without skips. The companion assertions
cover legacy stock requests with an explicit null prompt, reuse, concurrent saves,
failed writes, owner isolation, and account deletion. A separate migration rehearsal
preserved a pre-existing prompt through backfill and a subsequent old backend write.
The [iOS checks](https://github.com/slooowshutter/FitFight/actions/runs/35170180506)
pass the actual companion-store regressions, existing native/API checks, localization,
and a simulator build on `macos-26`. Seventeen running simulator captures were
inspected: All, Yours, Custom, and Mountains in English/French and Day/Night, plus
Yours at the largest French accessibility text size. The retained prompt is visible
in Custom and prior descriptions are visible in Yours. These use isolated preview
fixtures and verify layout, not touch interactions or live signed-in writes.
Validation-only workflow triggers and screenshot fixture injection stayed on a
temporary branch. These checks preceded integration with develop at `85d054f`;
PR CI verifies the combined branch. No app tests ran on the workstation.

**Live deployment:** none. No hosted database changes, release-branch merge,
TestFlight upload, or production deployment. Physical-device interaction remains
separate from cloud state and layout checks.

**Develop integration, 18 Sep:** merged `origin/develop` at `51e777f`, retaining
the direct Make it yours and Change animal entry points, editor guidance,
accessible field label, and save errors beside the editor. Tabs handle the
switch between the animal grid and editor without clearing the draft. Both
sets of translations and release notes are retained. Cloud checks for the
combined revision run on PR #272; no API or schema contract was changed
while resolving this merge.

## Develop merge into Profiles branch, 17 Sep 2026

**Code:** merged `develop` at `88c5932` into `profiles-friends-and-stats`.
Profile identity links, exact historical-round navigation, saved personal and
Fight time zones, and the Health upload/refresh ordering remain alongside the
new Feed activity, notification targets, pagination, and companion controls.
Suggested Fights retain immutable-admin authorization and transaction locks;
the same transaction creates upstream's pending invitations and notification
intents. Acceptance stays explicit. Upstream's approved 1.1.2 version is retained.

**Cloud checks:**

- [Web API at `ab8fe24`](https://github.com/slooowshutter/FitFight/actions/runs/35248653718): strict typechecking, all 312 backend tests, API contract parsing, and English/French privacy-page rendering passed.
- [Database at `ab8fe24`](https://github.com/slooowshutter/FitFight/actions/runs/35248653719): all 35 integration tests passed before and after the deferred client-permission cutoff, including invitation idempotency and real WebSocket commit/rollback delivery. Build 113 compatibility, 223 pgTAP checks, 18 cutoff checks, and historical deletion/profile-record migration replay passed. Authenticated `/me` fixtures retain builds 113, 190, 200, 201, 202, and 203.
- [iOS simulator at `f35e254`](https://github.com/slooowshutter/FitFight/actions/runs/35247525681): full compilation on GitHub-hosted `macos-26`, native regression tests, and English/French localizations passed. Native source and fixtures are unchanged in `ab8fe24`.

Database validation exposed interference between shared fixtures once suggestions
began inviting all users: the live-update case passed in isolation after failing
in the parallel suite. Database files now run sequentially; explicit concurrent
joins, privacy edits, and finalization races still run inside their tests. Both
complete passes now succeed without the temporary diagnostic run or changed
assertions. Existing supported-client fixtures remain in place.

**Live deployment:** none. The feature branch has Vercel deployment disabled and
cannot upload TestFlight. No hosted database, `develop`, `preview`, or `main` was
changed. The documented additive-migration, compatible-backend, then-app rollout
and separate permission-cutoff requirements still apply.

## Selective Bugbot reviews, prepared 17 Sep 2026

**Code:** the prepared GitHub workflow requests reviews for ready PRs into
`preview` or `main`, labeled `origin:cursor`, or on same-repository `cursor/*`
branches. It skips other development PRs and duplicate requests for the same
diff. Cursor cloud instructions preserve the origin label across agent handoffs.
The release-ruleset payload targets only `preview` and `main` and starts disabled.

**Checks:** workflow syntax passes `actionlint`. All 20 routing tests passed on
[GitHub-hosted Ubuntu](https://github.com/slooowshutter/FitFight/actions/runs/35170980509)
at `09ab408`. They cover selection, forks, drafts, missing credentials, duplicate
events, changing commits/targets, and trigger failure. The live `Cursor Bugbot`
check was verified as originating from GitHub App `cursor`, ID `1210556`.

**Activation:** not enabled. The available Cursor key received HTTP 401,
`Invalid Team API Key`, from the Bugbot settings API; no connected browser is
available. The GitHub repository has no `BUGBOT_GITHUB_TOKEN` secret. The
`origin:cursor` label exists, `BUGBOT_ROUTING_ENABLED=false`, and the prepared
[release ruleset](https://github.com/slooowshutter/FitFight/rules/23573610) is
disabled. Existing automatic reviews and active branch protections remain unchanged. Activation
requires the dedicated credential, Cursor manual-only configuration, and the
workflow on `main` through separately authorized PRs and merges. Live trigger
delivery and fail-on-unresolved-issues behavior remain unverified. See the
[activation order](shipping.md#selective-cursor-bugbot-reviews).

## Mention notifications: prepared 17 Sep 2026

**Code:** typing `@` in a Feed post or comment shows username typeahead from
`GET /api/v1/feed/people`. The backend parses `@handle` tags (and existing
`tagged_user_ids` on posts), persists eligible post tags, and enqueues a
FitFight-sent `mention` alert that names the author. Copy has no scores. Tagged
people skip the generic fight-post or comment alert for that event. Older create
post/comment requests stay valid: `tagged_user_ids` remains optional, comment
bodies are unchanged, and a missing mention kind is unused by old backends.

**Contract:** additive `mention` outbox kind plus `mention_post` /
`mention_comment` copy keys. No app-facing RPC. Preference GET/PATCH shape is
unchanged. Mentions are not user-toggleable.

**Checks:** `npm run typecheck` passed. `npm test` passed (291 tests).
`python3 scripts/check_localizations.py` and
`python3 scripts/check_native_api_boundary.py` passed. Cloud iOS compile,
screenshots, and disposable-database migration checks are on
[#275](https://github.com/slooowshutter/FitFight/pull/275).

**Live deployment:** not deployed. No hosted database write or reset. Deploy the
additive migration and compatible backend before the native app. Physical-device
two-user mention delivery remains outstanding.

## In-app beta access: prepared 17 Sep 2026

**Code:** You → Settings → Try the beta opens a scrollable sheet in English or
French. It includes the existing Friends Beta TestFlight invite and App Store
listing, warns that accounts, fights, and progress use separate databases without
automatic syncing, and explains how to reinstall the App Store version to return.
Both links remain available in both builds. The version banner stays on You, and
a 1.1.1 release note is included. Apple's [TestFlight guidance](https://testflight.apple.com/)
confirms that installing a beta replaces the installed App Store app.

**Checks:** localization, native API-boundary, download-link consistency, and
whitespace checks passed. All seven new catalog entries have French translations;
existing entries and pre-existing duplicate keys are unchanged. The public beta
invite returned HTTP 200. Apple's App Store endpoint rate-limited the automated
check with HTTP 429; its URL matches the existing website destination. Cloud iOS
compilation and device checks remain pending, including sheet scrolling at large
text sizes, dismissal, and opening both stores. No app build ran on the workstation.

**Rollout:** UI only, with no API, native API model, database, or supported-client
contract changes. No PR, merge, cloud CI run, TestFlight upload, or live deployment
was made. Merging code does not synchronize user data between the databases; the
existing [data transfer](../scripts/data-transfer/README.md) is a separate,
explicitly authorized maintenance operation.

## Stronger slide haptics: prepared 17 Sep 2026

**Code:** The existing 20 slide presets now cover soft starts, early builds, late
surges, and accelerating pulses, with strength displayed on a 0-100 scale. Every
preset reaches its maximum intensity at the existing 85% confirmation threshold.
Saved recipe IDs and the on-device selection are preserved. Continuous patterns
use neutral base parameters so the starting intensity no longer caps their
output, following [Apple's dynamic parameter semantics](https://developer.apple.com/documentation/corehaptics/updating-continuous-and-transient-haptic-parameters-in-real-time).
Timed pulses also respond immediately to track movement. Confirmation uses the
final finger position and plays a full-strength heavy impact only when the action
succeeds.

The lab also has a **Custom** editor with a test slider pinned below its controls.
It exposes rumble strength/crispness endpoints and separate ramp powers; ticks
with texture or five system impact styles; track counts or clock frequency
endpoints; extra movement ticks; tick strength/crispness endpoints and ramp power;
and the finishing hit's enablement, style, and strength. Confirmation distance is
adjustable from 50-100% of the track, and its haptic ramp reaches the selected end
values there. Changing a recipe resets any active test.

Every control edit immediately saves the full custom configuration in this
phone's app preferences, including settings hidden by disabled controls. The
custom draft survives switching presets, closing the lab, and app relaunch.
**Use custom on Slide to start** persists the selection; the New fight slider
observes the saved configuration, including its confirmation point and finishing
hit. Saved values are range-checked when restored. Save errors keep the previous
record and appear in the editor. Localized 1.1.1 release notes cover both changes.

**Checks:** The regression harness compiles the production recipes, engine, and
gesture/confirmation methods against recording hardware/UI boundaries. Cloud
Swift 6.2.4 in Swift 5 mode reproduced the old weak-output and missed-pulse
behavior; the final harness passed 182/182 checks for ramps, fast swipes,
reversal/cancellation, held pulses, recipe changes, repeated lab tests, accessible
confirmation, failed actions, disabled/busy controls, and the existing UIKit
fallback. Custom checks cover all persisted fields, immediate editor binding
saves, reopening preferences, retaining inactive settings, malformed saved data,
failed-save preservation, recipe edits with the same ID, and applying the saved
confirmation point and finishing hit to the production control. The harness is
included in hosted iOS CI. Localization, native API boundary, saved preset IDs,
and whitespace checks passed.

**Cloud iOS and live:** The [hosted iOS build and native checks](https://github.com/slooowshutter/FitFight/actions/runs/35166645031)
and [simulator screen export](https://github.com/slooowshutter/FitFight/actions/runs/35166645125)
passed for `04e5cc1`, before merging the newer `develop` changes. CI for the
combined revision and physical iPhone vibration verification are pending.
Recording boundaries verify hardware commands, not perceived strength or latency.
The haptics change adds no API contract, native API model, database, deployment
order, or supported-client requirement changes. No release-branch promotion,
TestFlight upload, or production deployment was performed.

## App Store descriptions: saved for the next release, 17 Sep 2026

**Latest decision:** Marc deferred the description update to the next normal app
release. Do not continue the standalone release promotion. Both descriptions stay
saved in the 1.1.2 App Store draft, and automatic publication after approval remains
the default. [Release PR #270](https://github.com/slooowshutter/FitFight/pull/270)
is closed. No preview/main merge, 1.1.2 upload, or review submission was performed
for this update. The next release still needs its own normal authorization.

Marc authorized the English/French description refresh, creation of the 1.1.2
App Store version, and publication. Both descriptions and the required localized
release notes in [App Store metadata](app-store/metadata.md) are saved in App Store
Connect under **1.1.2, Prepare for Submission**. The new version inherited the
English/French screenshots; its promotional-text fields are blank.

Apple's Add for Review validation now reports only **You must choose a build**.
No 1.1.2 build is available, so nothing was submitted or published. The current
App Store version is **1.1.1 (202), Ready for Distribution**. A compatible 1.1.2
production build and Apple review are still required.

Marc also requested automatic publication after every approved App Store review.
The workspace prepares native/CI version 1.1.2, an English/French release note,
and Fastlane/release-tool defaults for `AFTER_APPROVAL`. The release tool targets
`FITFIGHT_RELEASE_VERSION` and verifies Apple's saved release mode. Local release
regressions passed (20 tests, 92 assertions), as did localization, Ruby syntax,
project-file syntax, and whitespace checks. The release workflow YAML and all
native/CI version values also passed validation.

[Cloud configuration](https://github.com/slooowshutter/FitFight/actions/runs/35168925860)
confirmed 1.1.2 has `releaseType: AFTER_APPROVAL`, state `PREPARE_FOR_SUBMISSION`,
and no selected build. A separate [cloud readback](https://github.com/slooowshutter/FitFight/actions/runs/35169051669)
confirmed automatic publication and exact English/French description and release
note matches (434 and 529 description characters). The one-time configuration
trigger was removed; the release-tools workflow is back to its original audit-only
branch trigger. The setting is saved at Apple.

[Release PR #268](https://github.com/slooowshutter/FitFight/pull/268) merged the
1.1.2 build files and automatic-release defaults into develop as `85d054f` before
the deferral. Standards and spec reviews found no actionable issues. All 20 release
tests passed. The final integrated revision passed the
[cloud simulator and native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35170672471),
[English/French screenshot checks](https://github.com/slooowshutter/FitFight/actions/runs/35170672595),
and [disposable database compatibility checks](https://github.com/slooowshutter/FitFight/actions/runs/35170672460).
The closed release branch preserves preview's internal-only TestFlight lane from
[#257](https://github.com/slooowshutter/FitFight/pull/257); its 18 release tests also
passed (69 assertions). Production remains on 1.1.1 (202).

**Compatibility and order:** the metadata/version change adds no API or schema
change. The release also carries the previously merged compatible Feed, chart,
notification, and Activity work documented below. At 01:14 UTC on 17 Sep, staging
reported latest **1.1.1 (201)** with enforcement off; production reported latest
**1.1.1 (202)** with enforcement on. Both had null review/internal candidates and
healthy profile APIs. Staging's Supabase integration and Vercel deployment at
`511f400` succeeded. The three additive migrations retain existing client grants
and `/api/v1` contracts; preserved build 113 fixtures and 201/202 native contracts
remain in the cloud checks. Verify those checks before promotion. Production's
migration and backend deployment must succeed after the authorized main merge,
before submitting the production candidate. Physical-device checks remain
separate from the cloud evidence.

## Companion customization: prepared 17 Sep 2026

**Code:** You has Make it yours, which opens the companion picker at the expanded
description, and Change animal, which opens the animal grid. The former Custom
button is now Make it yours. The description explains that any animal can be
chosen and keeps guidance for species, breed or race, accessories, colors, and
other details. Change animal within the form returns to the grid without clearing
the draft. Save companion keeps the existing account save, blank-input validation,
and 1,000-character limit; save errors appear beside the form. English/French copy
and a 1.1.1 release note are included. Custom image generation is still not built.

**Checks:** localization, native API-boundary, and whitespace checks passed.
Cloud iOS compilation and device interaction checks remain pending. Verify both
entry buttons, scrolling to and from the description, editing a saved description,
Save and failed-save feedback, and English/French layouts at larger text sizes.

**Live deployment:** not deployed. No API contract, native API model, or database
change. No PR, merge, TestFlight upload, or production deployment was made.

## Admin feedback deletion: prepared 17 Sep 2026

**Code:** admins can open a Feedback request, tap its ellipsis menu, and choose
Delete request. Confirmation removes the request from the board and returns to
the list. The server checks the existing admin handle/email allowlist for every
deletion; regular accounts cannot delete feedback, including their own requests.
The shared admin reader now accepts only the stored profile handle and confirmed
Auth account email. User-editable metadata and identity email copies cannot grant
admin access. English/French copy and a 1.1.1 release note are included.
The review fix records deleted request IDs so stale list/detail responses cannot
restore them. Finishing a deletion preserves another request's pending load,
comments, admin actions, and errors when the user has already navigated away.

**Contract:** additive `DELETE /api/v1/feedback/{postID}` and `can_delete` on the
existing detail response. Older native decoders ignore the new key; the new app
defaults to false when an older backend omits it. Existing request fields and
response fields retain their shape. No database migration or permission change;
existing foreign keys cascade comments, votes, reports, and attachment links.

**Checks:** TypeScript, all 277 backend tests, localization, native API-boundary,
and whitespace checks passed. Regression coverage includes missing authentication,
admin handle/case/confirmed-email access, regular accounts, spoofed metadata,
unconfirmed email, deleted accounts, missing requests, and legacy detail responses.
Database calls were mocked; no cloud deletion or cascade integration test was run.
Native ordering regressions are added to the existing cloud state-test runner for
both detail/deletion completion orders, stale list/detail responses, and failed
deletion. Review-fix checks passed for localization, native API-boundary, whitespace,
and regression-source assembly. The native regressions have not been executed in
this local workspace, following the cloud-only build rule.
Cloud iOS compilation and signed-in device checks of confirmation, cancellation,
failure handling, and list refresh remain pending.

**Supported builds and rollout:** read-only release checks on 17 Sep returned
staging latest 1.1.1 (201), enforcement off, and production latest 1.1.1 (202),
enforcement on; both had null review/internal candidates. Legacy staging users
remain supported. Source inspection at `d97145a` (201) and `e2783be` (202) confirms
the feedback decoder reads only its named keys; no installed binary was tested.
Deploy the compatible backend before the native app. No PR,
push, merge, live deployment, TestFlight upload, or hosted data write was performed.

## Interrupted comment requests, prepared 17 Sep 2026

**Code:** a comment refresh queued behind a failed read now runs after that failure.
Failures without queued work still surface their error without another request.
Live updates retain the requested page count for More comments while refreshing
the loaded thread. Changing the sort still starts at the first page. The 1.1.1
release note includes English and French copy.

**Checks:** the new regressions reproduced both defects in
[cloud native checks](https://github.com/slooowshutter/FitFight/actions/runs/35166089672)
with `python3 scripts/test_native_state.py`. Localization and native API-boundary
checks pass in the workspace. At `0e4e631`, the
[cloud iOS build and native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35166290185)
passed. The cases cover queued refreshes after failures, failures without queued
work, pagination interrupted by successful or failed reads, and sort changes
during pagination. [Backend checks](https://github.com/slooowshutter/FitFight/actions/runs/35166290196)
and [disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35166290204)
also passed. Physical-device verification remains pending.

**Deployment:** native UI state only, with no API contract or schema changes.
No merge into develop, preview, or main, and no TestFlight or production upload.

## Feed review fixes, prepared 17 Sep 2026

**Code:** automatic thread refresh preserves all previously loaded comments,
including confirmed local comments below the first ranked page. It publishes the
refreshed pages together, removes deleted comments, and preserves the previous
thread and cursor if a later page fails. Changing the comment sort starts at its
first page. Feed events invalidate posts returned by an in-flight page, and
pagination reconciles visible stale cards when it supersedes an earlier live read.
App-wide post writes now send empty invalidations to every active profile's
existing private topic, including users with no shared Fight. The 1.1.1 release
note has English and French copy.

**Cloud checks:** at `b1efa8d`, the
[iOS simulator build and native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35160730520)
passed on GitHub-hosted macOS. The regressions cover loaded comment pages,
confirmed lower-ranked comments, deleted comments, later-page failures, sort
changes, arriving-card invalidation, and both live read/pagination completion
orders. [TypeScript and all 270 backend tests](https://github.com/slooowshutter/FitFight/actions/runs/35160730532)
passed. [English/French screen rendering and screenshot asset checks](https://github.com/slooowshutter/FitFight/actions/runs/35160730592)
also passed. The [disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35160730447)
passed all 21 transaction tests before and after the deferred client-permission
cutoff, pgTAP, the preserved build 113 fixture, and legacy migration replay. Real
WebSocket checks cover app-wide post creation, edits, comments, reactions, and
deletion, including a user with no shared Fight. Private Fight events still
exclude that user.

Before the fixes,
[native regression tests](https://github.com/slooowshutter/FitFight/actions/runs/35160578605)
reproduced the loaded-comment loss, arriving-page invalidation gap, and both live
read/pagination completion orders. The
[disposable database test](https://github.com/slooowshutter/FitFight/actions/runs/35160359036)
reproduced the missing app-wide invalidation.

**Compatibility and live evidence:** `/api/v1`, post/comment request and response
fields, private topic names, and existing client permissions are unchanged. This
adjusts the pending additive feed migration, with no new app-facing RPC. At 22:57
UTC on 16 September, staging `/api/app-release` listed latest **1.1.1 (201)**,
review/internal null, enforcement off. Production listed latest **1.1.1 (202)**,
review/internal null, enforcement on. Legacy clients remain supported in staging.

**Deployment:** code only. No hosted migration, backend promotion, TestFlight
upload, or production deployment. After authorized merges, deploy the additive
migration and compatible backend before the native app. Physical-device and
two-user live verification remain outstanding.

## Feed pagination and direct refresh, prepared 17 Sep 2026

**Code:** root Feed and each Fight's feed now request ten posts per page through
the existing `limit` parameter. A lazy list automatically appends the next page at
the bottom. Stable post IDs, reserved photo dimensions, and unchanged existing
rows preserve the reading position. Page requests deduplicate overlapping triggers;
failed pages keep their cursor and offer a retry at the bottom. Pagination does not
reload comments on earlier cards.

Pull-to-refresh fetches the latest ten posts and supersedes older page responses.
It awaits the feed request directly, without first waiting for HealthKit/Fight
sync. Server feed responses already use `Cache-Control: no-store`; this corrects
the refresh sequencing and stale thread state. Background events refresh displayed
cards in place and mark offscreen cards for refresh on reappearance, preserving
the reading order and pagination cursor. New posts appear on initial load or pull.

**Cloud checks:** [iOS build and native regression checks](https://github.com/slooowshutter/FitFight/actions/runs/35157007769)
passed on GitHub-hosted macOS. The actual API methods request ten posts and retain
opaque cursors. Suspended-request tests verify direct pull-to-refresh and its
indicator, one request per page, stable append order, no reload of earlier threads,
refresh/page races, error recovery, end-of-feed behavior, visible/offscreen live
updates, and account isolation.

The [hosted iOS simulator scroll check](https://github.com/slooowshutter/FitFight/actions/runs/35157007857)
also passed with the actual feed layout and an isolated 25-post fixture. Initial
load stopped at ten posts; scrolling requested exactly two more pages, reaching
20 and then 25 posts. The same visible card moved **0 points** on both appends.
The final page stopped pagination. This measures fixture layout on iOS 26.5;
physical-device and two-user live verification remain separate.

**Compatibility and deployment:** no additional API or schema changes. Older
clients retain the default 30-post page and existing response fields. The earlier
single-post endpoint and feed invalidation migration below still deploy before the
native app. No hosted promotion or TestFlight upload was performed.

## Feed refresh, notification targets and Activity, prepared 16 Sep 2026

**Code:** reproduced two defects in cloud regression checks: a loaded thread did
not refresh when its comment count changed from one positive number to another,
and social pushes carried only a Fight destination. Existing Realtime covered
standings, not feed content. The prepared change adds private `feed_changed`
invalidations, refreshes visible posts and threads, and retains post/comment
targets through foreground taps, cold starts and sign-in. A dedicated post read
resolves targets outside the feed's loaded pages. Equal-timestamp post/comment
pagination preserves microseconds and accepts existing opaque cursors.

You -> Activity lists currently accessible Fight posts, comments, reactions and
membership history, with timestamps and links. New membership transitions are
recorded privately. Existing acceptance times are backfilled; older invitations
display **Time not recorded**. This is available product activity, not a push
delivery log. Deleted/blocked content and inaccessible Fights are excluded.

**Cloud checks:** [iOS simulator build and native regressions](https://github.com/slooowshutter/FitFight/actions/runs/35153263762)
passed on GitHub-hosted macOS. Tests cover comment refresh during another read,
confirmed local writes, retained feed pages, independent live-update streams,
exact post/comment routes, account changes, and shared Swift/API fixtures.
[TypeScript and all 251 backend tests](https://github.com/slooowshutter/FitFight/actions/runs/35153836885)
passed. The [disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35153836954)
passed before and after the deferred client-permission cutoff, including legacy
migration replay. They cover real WebSocket commit/rollback behavior, membership history, blocks,
withdrawals, deletion, private-table permissions, and pagination beyond 40
equal-timestamp comments. Compatibility includes the preserved build 113 SQL
fixture and the unchanged notification parsers from builds 201 and 202.

**Live evidence:** at 21:02 UTC on 16 September, staging `/api/app-release`
advertised latest **1.1.1 (201)**, no review/internal candidates, enforcement off.
Production advertised latest **1.1.1 (202)**, no review/internal candidates,
enforcement on. These reads supersede the older manifest observations below.
`/api/v1`, existing post/comment response fields, and direct-client permissions
remain unchanged. Notification URLs retain `/fights/{id}` and add query targets;
installed 201/202 clients still open the Fight.

**Deployment:** no hosted schema/backend promotion, TestFlight upload, production
deployment was performed. After authorized merges, apply the additive
`20260916210740_feed_activity_updates.sql` migration, deploy the compatible backend,
then distribute the native build through preview. Production needs its own
authorized rollout and checks. A two-device live comment/tap check remains.
The specific reported missing comment is not confirmed without both phones'
build/environment labels; staging and production use separate databases.

## Review fixes: prepared 17 Sep 2026

**Code:** reaction chips remain a swipeable horizontal carousel, as Marc requested.
A separate actions row provides like, comments, preset reactions, and an Other emoji
entry. The newer comment sorting and request sequencing are retained. Chart refresh
recreates only the progress fill, preserving the chart picker and selected day.
Pace keeps missing or stale participant history unavailable instead of showing zero.
Legacy cumulative uploads no longer become invented daily checkpoints; confirmed
totals still appear under So far when no daily history exists. Most comments uses
the same timestamp precision for sorting and pagination. Create, edit, invite, and
suggest commands deliver notifications after their successful HTTP response.

**Contract and supported builds:** `/api/v1` routes, request/response fields, scores,
and legacy `step_days` are unchanged. `step_checkpoints` was already nullable.
Read-only release checks on 17 Sep returned staging `latest` 1.1.1 (201), enforcement
off, and production `latest` 1.1.1 (202), enforcement on; both had null review/internal
candidates. The native decoders from build 201 (`d97145a`) and 202 (`e2783be`) accept
null/missing checkpoints. Existing API fixtures and build 113 SQL compatibility
checks are retained because staging still admits older clients. No migration or
client-permission change is required.

**Cloud checks:** the regressions first failed against the reviewed code on
GitHub-hosted runners: all four saved commands returned HTTP 500 on delivery failure,
Pace drew unavailable history as zero, comment pagination skipped roots, and sparse
legacy uploads with a downward correction fabricated checkpoints. At `d14671c`,
[web checks](https://github.com/slooowshutter/FitFight/actions/runs/35158343483)
passed typecheck and all 270 tests. The
[disposable database checks](https://github.com/slooowshutter/FitFight/actions/runs/35158343440)
passed migrations/RLS, build 113 compatibility, and all 21 integration tests both
before and after the deferred client-permission cutoff, with no skips. The
[iOS checks](https://github.com/slooowshutter/FitFight/actions/runs/35158343485)
passed chart/HealthKit, native state, API fixtures, localization, and the simulator
build on `macos-26`. The
[running simulator captures](https://github.com/slooowshutter/FitFight/actions/runs/35160392966)
show visible reaction chips, the emoji menu icon, and unclipped like/comment actions
in English and French, Night and Day. Static export omitted the scroll contents and
menu, so it was not used to verify those controls. Captures verify layout, not swipe
or menu interactions. Validation-only workflow triggers were confined to a temporary
branch; all 17 changed application and test files matched the passing revision
byte-for-byte before PR preparation integrated the newer `develop` changes.
PR CI will verify the combined branch. No app tests ran on the workstation.

**Rollout:** compatible backend fixes can land on staging through an authorized
`develop` merge before the native update. A later authorized `preview` merge ships
the native changes with a 1.1.1 release note. Production still requires its separate
authorized `preview` to `main` promotion. This work has not merged a release branch,
changed the hosted database, or uploaded a TestFlight build. Physical
device interaction and HealthKit verification remain separate from cloud checks.

## Blend workflows: URL storage simplification, 19 Sep 2026

**Code prepared, not deployed.** Avatar, Five Fitness Levels and Group Photo remain
on `blend-backend-client`. Marc confirmed that Blend is his service and retains the
image files. FitFight now stores the original URLs and metadata only. The phone's
download/re-upload flow, PNG conversion, upload-progress persistence and separate
image-attachment endpoint are removed. Completion and credit settlement save the
library rows in one database transaction, including background completion.

You -> Make it yours -> Generate images still displays credits, resumes the same
paid action after interruption and shows the account library. Avatar and Fitness
images can be selected as companions. Group photos stay in the library. Automatic
fitness-pose switching and fight-image assignment remain outside this change.

**Compatibility:** `/api/v1` is unchanged. Existing uploaded-photo API fields and
fixtures stay intact. `PATCH /me` adds an optional owned result selection and
profile/Fight/Feed responses add optional `companion_image_url`. Existing shared
identity `avatar_url` fields can directly return a Blend URL. Old profile edits
that omit companion changes preserve the selected image. Native coverage includes
a frozen copy of the pre-change profile decoder; no released fixture was replaced.
Only the never-deployed AI library fixture and attachment contract changed.

The library migration has not been deployed and is revised in this branch to store
URLs instead of media-object references. It also adds the private request description
and nullable profile image URL. Rollout remains schema first, compatible backend
second, then the new native client. Existing client permissions are preserved.

**Test simplification:** Removed upload/attachment tests and five overlapping mocked
checks already covered by database or HTTP tests. Retained credit arithmetic,
last-credit concurrency, once-only settlement, duplicate-start protection, ownership,
provider-contract and interruption tests. The database library scenario asserts exact
provider URLs, no image downloads or Storage calls, automatic complete saving,
owned companion selection, old profile command behavior, pruning and deletion.

**Cloud checks passed:**

- [Web API](https://github.com/slooowshutter/FitFight/actions/runs/35445062344): TypeScript, all 380 backend tests and contract parsing on `e98ab95`; backend code is unchanged in the final implementation.
- [Database](https://github.com/slooowshutter/FitFight/actions/runs/35445411309): migrations, schema lint, pgTAP, real transaction tests before and after the permission cutoff, legacy build 113 compatibility and deletion/backfill checks on `e414239`.
- [iOS simulator](https://github.com/slooowshutter/FitFight/actions/runs/35445411296): full app compilation, native recovery/account isolation, pre-change profile decoding and existing native regressions on `e414239`.

Localization, native API boundary, remote image loading, migration guard, project
syntax and whitespace checks also passed. Cloud compilation caught a thumbnail
still using the removed media field; the view was corrected to read the Blend URL.
The existing standings test stayed unchanged when an unnecessary prefetch edit was
reverted. Only documentation changed after these runs. No local iOS or database
runtime was used. A full Next.js production build was not rerun; the earlier build
required a database credential for homepage prerendering.

**Live:** Read-only checks at **13:02 UTC on 19 Sep** found staging latest
**1.1.1 (201)** and review/internal **1.1.2 (203)**, enforcement off. Production
latest remains **1.1.1 (202)**, no review/internal build, enforcement on. Both
`/api/v1/ai/library` routes still return 404. These are manifest observations,
not installed-binary or live feature tests.

**Still needed:** Authorized staging deployment of all three migrations and backend,
Blend key and limits, Fitness/Group prices, explicit grants and a frequent hosted
reconciler. Starts remain disabled by default. No PR, release-branch merge,
hosted migration, TestFlight upload or paid generation was performed. See
[workflow contracts and rollout](blend-workflows.md).

## Website download destinations: prepared 17 Sep 2026

The homepage, fight/referral invite pages, and English/French support pages use
the configured backend environment to choose the download destination.
Production links to `https://apps.apple.com/app/id6804230516`. Staging keeps the
Friends Beta TestFlight link and installation instructions. Invite pages retain
their five-second iOS redirect and original-link reopening instructions. The
App Store destination returned HTTP 200. A 1.1.1 release note is included.

Workspace checks passed: TypeScript, all 266 existing tests, optimized builds for
both environments, and HTTP-rendered link/copy checks for all five affected routes
in each environment. Browser redirect execution and native compilation were not
run. No API contract or database change, cloud CI run, PR, merge, or live deployment
was performed. The live sites still need the normal authorized promotions.

## Post and comment translation prepared, 16 Sep 2026

**Code:** Feed and fight-thread posts, comments, and replies have an A speech-bubble
translation icon at the top right, immediately left of the ellipsis. Apple's
[`NLLanguageRecognizer`](https://developer.apple.com/documentation/naturallanguage/nllanguagerecognizer) detects the text's language on device before displaying the
icon. It appears only when the detected language differs from the first language
in `Locale.preferredLanguages`; regional variants count as the same language.
Empty text, text without letters, and unrecognized languages have no icon.
Detection is best-effort for short or mixed-language text. Tapping opens Apple's system translation sheet,
which chooses a target from the reader's language preferences and lets them change
it. Original content stays intact. The control uses the existing theme, a 44-point
tap target, an English/French accessibility label, and a `1.1.1` release note. It is
available on iOS 17.4+ and hidden on earlier supported iOS versions, matching
[Apple's translation API](https://developer.apple.com/documentation/swiftui/view/translationpresentation(ispresented:text:attachmentanchor:arrowedge:replacementaction:)).
The English simulator preview keeps Bertille's first post in French so the icon
can be inspected alongside English posts where it stays hidden.

**Checks:** localization, native API-boundary, Xcode project-file syntax, and
whitespace checks passed. Cloud iOS compilation and physical-device translation
checks are pending. Verify icon visibility for same/different languages and regional
variants, both English/French translation directions, target-language changes, and
dismissal back to the unchanged post or comment on a device.

**Live deployment:** not deployed. No API contract, native API model, or database
schema changed. No merge, TestFlight upload, or production deployment was made.

## Marc broadcast posts, 16 Sep 2026

**Contract:** `POST /api/v1/feed/posts` accepts `{ "type": "broadcast" }` as a
lone destination. Only username `marc` (same You → Developer gate) can create
it. The row is `audience=main`, `app_wide=true`, no fight channels. `GET /api/v1/feed`
with no scope now also returns those rows to every signed-in caller. Old
`main` / `fight` requests and response shapes stay the same. No lock-screen
intent is queued; existing `feed_post` alerts still cover fight-channel posts
only.

**Checks:** workspace TypeScript and feed unit tests. Migration is additive.
No hosted `db push`. Not on TestFlight until an authorized `preview` merge.

## PGG7 app-wide invite: prepared 16 Sep 2026

**Contract:** `POST /api/v1/fights/refresh` and `POST /api/v1/fights/snapshot` stay on `/api/v1`. Request and response shapes are unchanged except `alreadyMember` on joinable/suggested summaries is now true for pending invitees as well as accepted/deferred members. Older apps already treat `alreadyMember` as "open this fight," so a tap on New opens the existing Accept invitation. After auth, the backend invites the caller to `PGG7` and every currently suggested fight when they have no membership row. Marking a series suggested invites every active profile the same way.

**Choice:** join-by-code still requires an explicit Join. Auto-invite creates the same pending invite the username-invite path already shows on Fights. Suggested fights were already listed on New from `GET /api/v1/fights/suggested`.

**Notifications:** invite pushes did not exist (feed post/reaction kinds did). Additive migration `20260916210000_fight_invite_notifications.sql` allows `fight_invite` outbox rows with a personalized `alert_body` that names the person and fight and includes no scores. Existing clients already open `/fights/{id}` from the payload. No new preference toggle.

**Supported builds checked:** read-only `https://staging.fitfight.app/api/app-release` on 16 Sep 2026 returned `latest` 1.1.1 (201) with `enforced: false` (`review`/`internal` null). Staging still has installed users on older binaries while enforcement is off. Those clients already render `invited` rows and suggested New rows. No required request field.

**Staging evidence:** series `PGG7` exists as `EVERYBODY ON THE APP`, `joinable`, recurring, suggested, current fight `live`. Production was not queried from this change. If that code is absent in an environment, the lookup is a no-op and no fight is invented.

**Deployment order:** apply the additive invite-notification migration and this backend to staging with `develop` first. Existing TestFlight builds pick up invites and the New-tab tap behavior on the next open/sync. The 1.1.1 changelog row ships only when this native change later reaches `preview`. No production deploy, `preview` merge, hosted `db push`, or TestFlight upload from this work.

**Cloud checks vs live:** unit tests cover missing/closed/already-member/new-invite/suggested-everyone paths and invite copy against mocks. No hosted write, disposable migrated-database check, or signed-in device verification was run here.

## Profiles, Friends, and Rivalry implementation, 17 Sep 2026

**Review fixes and saved time zones, 17 Sep:** prepared on this branch, not deployed.
You waits for Health upload completion before reloading statistics on first load,
foregrounding, pull to refresh, and Health actions. Feedback usernames open Profile;
comment counts open the discussion. Shared activity and statistics use one saved
personal date boundary, including audience previews, so a seven-day grant cannot
expose an eighth date after travel.

The existing `profiles.time_zone` column is now exposed as optional `/api/v1/me`
`time_zone` and an optional PATCH input. Existing values are preserved; accounts
without a stored zone use fixed UTC until they choose one. New username
onboarding saves the phone's zone, and Edit profile can change it. Daily Health
aggregates and new Fight durations use the saved zone. Custom Fight date pickers
and review use a selectable Fight zone; changing it preserves the entered local
times and recalculates their UTC instants. The zone can be edited before a Fight
starts and is locked afterward. Snapshot Fight rows gain optional `time_zone`.
Old fixtures still omit these fields. No database migration is needed for these
fixes, and no finalized daily totals are relabeled.

**Cloud checks:** the new regression commit `c07ad09` reproduced both defects:
[iOS refresh](https://github.com/slooowshutter/FitFight/actions/runs/35239173445)
failed all three upload-order checks, and the
[database test](https://github.com/slooowshutter/FitFight/actions/runs/35239173174)
returned eight dates for a seven-day grant. Both regressions pass with the fixes.

- [Web API, `613b388`](https://github.com/slooowshutter/FitFight/actions/runs/35241578740): strict typecheck, all 268 unit/contract tests, API contract parsing, and privacy-page rendering passed. Coverage includes valid/invalid zones, unset legacy accounts, and rejecting a zone edit once the Fight's start instant has passed.
- [Database, `613b388`](https://github.com/slooowshutter/FitFight/actions/runs/35241578761): all 32 transaction/HTTP tests passed both before and after the deferred client-permission cutoff. The mixed-zone sharing regression returns exactly seven dates; owner statistics and previews use the same saved zone. Authenticated `/me` requests cover build headers 113, 190, 200, 201, 202, and 203, including legacy PATCH requests that omit and preserve the zone. The 211 pgTAP checks, 18 cutoff checks, and historical backfill/deletion rehearsal also passed.
- [iOS simulator, `733f642`](https://github.com/slooowshutter/FitFight/actions/runs/35241180293): full app compilation on GitHub-hosted `macos-26`, Health upload/refresh ordering, saved-zone travel, daylight-saving custom/preset windows and rematches, old/new optional-field decoding, and English/French localizations passed. Native source and fixtures are unchanged in `613b388`.

These are disposable cloud database and simulated native checks. They do not
replace installed-device verification or prove live deployment.

**Live and rollout:** read-only `/api/app-release` checks at **17 Sep 15:41:31 UTC**
show staging latest 1.1.1 (201), review/internal 1.1.2 (203), enforcement off;
production latest 1.1.1 (202), review/internal null, enforcement on. Those live
candidates do not contain this branch. Deploy the compatible backend after the
branch's existing Profile expansion migration, then distribute the native app.
No merge, deployment, TestFlight upload, or change to the live database was made.
Installed-device verification remains outstanding.

**Steps statistics extension, 17 Sep:** prepared on this branch. You and Profile
sheets now show best recorded day, average per recorded day, weekly average and
total, and day distributions/current/longest recorded streaks across five activity
levels. Levels use the companion's existing 2k/4k/6k/8k thresholds. The owner's
avatar opens their Profile. Only finalized days with known time zones count,
through yesterday; missing days are unknown. Exact-category streaks cannot bridge
unknown days. Weekly summaries disclose their recorded-day denominator and use
the person's saved Profile time zone. Travel does not change that setting; existing
recorded days retain their original zone and finalized value.

Owners see available recorded history. Other viewers and previews receive only
statistics within their explicit activity audience and 7/30-day period. Earlier
records and streak lengths remain private. The existing v1 Profile response gains
optional `step_statistics`; existing daily-history and legacy `/me` contracts stay
intact. No new schema or HealthKit collection is added by this extension.

**Cloud checks for the statistics extension:**

- [Web API, `9513ee6`](https://github.com/slooowshutter/FitFight/actions/runs/35172085761): strict typecheck, all 265 unit/contract tests, API contract parsing, and the existing Privacy-page rendering checks. Eight new calculation tests cover thresholds, exact-category streaks, gaps, partial days, observed weekly denominators, sharing windows, empty history, DST, leap days, and year boundaries.
- [Database, `9513ee6`](https://github.com/slooowshutter/FitFight/actions/runs/35172085773): all 31 transaction/HTTP tests pass before and after the separately deferred grant cutoff, alongside 211 pgTAP checks, build 113 compatibility, and the historical backfill/deletion rehearsal. New checks prove older personal records remain owner-only, shared streaks clip to 7/30 days, previews use the same limits, sharing revocation/friend removal/blocking take effect, and recorded time zones govern the date boundary. Existing authenticated `/me` compatibility covers build headers 113, 190, 200, 201, and 202.
- [iOS simulator, `2ab9359`](https://github.com/slooowshutter/FitFight/actions/runs/35171964316): app compilation on GitHub-hosted `macos-26`, new statistics response decoding, old optional-field compatibility, stale-response/revocation/account-switch tests, and English/French localizations. The later review-fix checks above cover the current native source and fixtures.

The checks use disposable cloud data and simulated native responses, not installed
versions of every supported build. No live deployment or app distribution has
occurred. Read-only manifests at **17 Sep 01:45:27 UTC** still list staging 1.1.1
(201), enforcement off, and production 1.1.1 (202), enforcement on, with null
review/internal in both. Backend support precedes native distribution, after the
already-required Profile expansion rollout. Installed-device verification remains
outstanding.

**Code prepared on `profiles-friends-and-stats`, not deployed.** The
[implementation plan](design/profiles-friends-implementation-plan.md) now has
native Profile sheets and editing, mutually accepted Friends and request lists,
Competitive/Public controls, explicit 7/30-day Steps sharing, records, shared
history, 1v1 rivalry summaries, and composer-based challenges/rematches. Avatars
and usernames open Profiles from standings, participants, Feed, comments,
reactions, Feedback, and Friends. Defaults are Private, Casual, and no daily
Steps sharing. Identity-only lookup never returns referral codes, companion
prompts, a friends roster, or private Fight titles/actions.

**Suggested Fights:** the existing New/discovery and invitation surfaces and an
optional final onboarding step use the eligible server list. No automatic joining
or sharing change occurs. New administrative capability depends only on
`FITFIGHT_ADMIN_USER_ID`, an immutable Auth UUID configured on the server. It is
disabled when absent. Admin visibility, recurrence, suggestion, and stop controls
serialize with joins and recurring rounds; stopped/private series lose Suggested.
No new global leaderboard or recurring-league scoring system was added.

**Records and privacy:** the additive migration captures participation and
freezes category/result evidence without changing Fight scoring. Anonymous field
and tie counts preserve surviving Users' results when a participant deletes their
account. Existing account deletion still removes the deleting owner's own Fights.
Historical category/departure facts remain unknown when evidence is missing;
there is no invented lifetime completeness date. Backfill locks existing Fight
writes until its snapshot and triggers commit. Old backend departures remain
unclassified; full-fidelity capture begins only after the new mutation paths are
live and old instances drain. That has not happened in either live environment.
The new friendship store never trusts legacy client-created accepted rows.

**Review fixes:** history row IDs and pagination cursors are now random,
participant-specific UUIDs. Authorized navigation still uses `fight_id`; a
shared identifier no longer links private participants across Profiles. The
backfill preserves reliable membership evidence for accepted future rounds, so
their later completed results count. Historical Profile links keep the selected
round through navigation and refresh. Rematches use a custom schedule whenever
a preset would change the prior elapsed duration, including daylight-saving
transitions. Each defect was reproduced in cloud CI before its fix.

**Measurement:** authenticated display events deduplicate replay, qualify at most
once per rolling 30 minutes per direction, and expire after 30 days through the
existing daily maintenance route. Friend actions and actual participation
transactions record seven-day last-visit attribution. Anonymous aggregate counts
remain after raw events expire. Reports are operator-only. Measurement defaults
off (`FITFIGHT_PROFILE_MEASUREMENT_ENABLED=false`), pending publication of the
prepared English/French Privacy disclosure.

**Held parts of the plan:** artwork has private storage metadata only; there is
no provider request, runner, paid generation, delivery route, or loading card.
Artwork opt-in is rejected until implemented. Marc still needs to supply the
provider/model, credentials through secret storage, budget, and approved companion
input policy. Terms pages and native sign-in/settings Terms links remain unbuilt
until the actual operator/address, jurisdiction, and minimum-age facts are supplied.
No placeholder legal page or extra Terms acceptance flow was introduced.

**Cloud checks passed:**

- [Web API, `712fd22`](https://github.com/slooowshutter/FitFight/actions/runs/35167142686): strict typecheck, all 257 unit/contract tests, API contract parsing, and cloud Chrome rendering of both signed-out Privacy pages at 393 by 852. Web source has not changed since this run.
- [Database, `90b9211`](https://github.com/slooowshutter/FitFight/actions/runs/35170544134): additive migration, schema lint, 211 pgTAP checks, build 113 compatibility, and all 30 transaction/HTTP tests before and after the separately deferred client-permission cutoff. The new privacy regression proves independent stable history IDs, scoped pagination, and preserved authorized Fight navigation. The backfill rehearsal starts with an accepted future round before migration and proves its completed result counts afterward while uncertain historical results stay excluded. Existing account-deletion, friendship, concurrency, attribution, and retention checks still pass.
- [iOS simulator, `90b9211`](https://github.com/slooowshutter/FitFight/actions/runs/35170544151): app compilation on GitHub-hosted `macos-26`, exact historical-round navigation through destination/detail resolution and refresh, normal Feed navigation, custom and daylight-saving rematch durations, and ordinary duration presets. Profile DTO/redaction, response ordering/revocation/account-switch checks, existing native regressions, English/French localizations, API boundary, and design tokens also pass.

These checks use disposable cloud data and simulated network responses for native
state tests. They do not establish a live deployment, real image generation, or
installed-device verification. No workstation Xcode or local database tests were
used.

**Compatibility and rollout:** API stays `/api/v1`; existing `/me`, Fight and
media payloads and build 113 fixtures remain intact. The new Profile history
contract keeps UUID-shaped IDs/cursors and its existing fixtures; `fight_id`
remains nullable and available only to authorized viewers. These Profile routes
and the expansion migration have not been deployed, so the migration itself
includes both review corrections. Feedback comment `author_id` is additive and
optional in native decoding. Cloud authenticated `/me` requests
cover version/build headers 113, 190, 200, 201, and 202; this is contract evidence,
not installed-device testing of each build. The separately deferred direct-client
grant cutoff is rehearsed in CI only, not activated by this migration.
Read-only live checks at **17 Sep 01:27:12 UTC** returned staging latest 1.1.1 (201),
null review/internal, enforcement off; production latest 1.1.1 (202), null
review/internal, enforcement on. No live schema, backend, release manifest, or
app distribution changed in this work. Feature-branch Vercel deployment is
explicitly disabled while cloud checks run.

Before release: recheck both manifests, apply the additive schema then compatible
backend, publish the accurate legal disclosures, configure the admin UUID, and
verify with two installed staging clients before distributing the native build.
Keep measurement/artwork disabled until their respective dependencies are met.
Physical-device VoiceOver, Dynamic Type, Night/Day, onboarding, Apple sign-in and
HealthKit verification remains outstanding. Marketing version stays `1.1.1`, with
a 17 September release note prepared. No PR, branch merge, TestFlight upload,
production deployment, or App Store action was performed for this feature.

## Marc broadcast posts, 16 Sep 2026

**Contract:** `POST /api/v1/feed/posts` accepts `{ "type": "broadcast" }` as a
lone destination. Only username `marc` (same You → Developer gate) can create
it. The row is `audience=main`, `app_wide=true`, no fight channels. `GET /api/v1/feed`
with no scope now also returns those rows to every signed-in caller. Old
`main` / `fight` requests and response shapes stay the same. No lock-screen
intent is queued; existing `feed_post` alerts still cover fight-channel posts
only.

**Checks:** workspace TypeScript and feed unit tests. Migration is additive.
No hosted `db push`. Not on TestFlight until an authorized `preview` merge.

## PGG7 app-wide invite: prepared 16 Sep 2026

**Contract:** `POST /api/v1/fights/refresh` and `POST /api/v1/fights/snapshot` stay on `/api/v1`. Request and response shapes are unchanged except `alreadyMember` on joinable/suggested summaries is now true for pending invitees as well as accepted/deferred members. Older apps already treat `alreadyMember` as "open this fight," so a tap on New opens the existing Accept invitation. After auth, the backend invites the caller to `PGG7` and every currently suggested fight when they have no membership row. Marking a series suggested invites every active profile the same way.

**Choice:** join-by-code still requires an explicit Join. Auto-invite creates the same pending invite the username-invite path already shows on Fights. Suggested fights were already listed on New from `GET /api/v1/fights/suggested`.

**Notifications:** invite pushes did not exist (feed post/reaction kinds did). Additive migration `20260916210000_fight_invite_notifications.sql` allows `fight_invite` outbox rows with a personalized `alert_body` that names the person and fight and includes no scores. Existing clients already open `/fights/{id}` from the payload. No new preference toggle.

**Supported builds checked:** read-only `https://staging.fitfight.app/api/app-release` on 16 Sep 2026 returned `latest` 1.1.1 (201) with `enforced: false` (`review`/`internal` null). Staging still has installed users on older binaries while enforcement is off. Those clients already render `invited` rows and suggested New rows. No required request field.

**Staging evidence:** series `PGG7` exists as `EVERYBODY ON THE APP`, `joinable`, recurring, suggested, current fight `live`. Production was not queried from this change. If that code is absent in an environment, the lookup is a no-op and no fight is invented.

**Deployment order:** apply the additive invite-notification migration and this backend to staging with `develop` first. Existing TestFlight builds pick up invites and the New-tab tap behavior on the next open/sync. The 1.1.1 changelog row ships only when this native change later reaches `preview`. No production deploy, `preview` merge, hosted `db push`, or TestFlight upload from this work.

**Cloud checks vs live:** unit tests cover missing/closed/already-member/new-invite/suggested-everyone paths and invite copy against mocks. No hosted write, disposable migrated-database check, or signed-in device verification was run here.

## Production rollout and App Store submission, 16 Sep 2026

This section supersedes the earlier held-rollout and screenshot-upload notes below.
Marc authorized the complete production rollout and App Store submission.
[#245](https://github.com/slooowshutter/FitFight/pull/245) integrated release tools,
[#246](https://github.com/slooowshutter/FitFight/pull/246) promoted them to preview,
and [#247](https://github.com/slooowshutter/FitFight/pull/247) merged preview into
main at 23:30 UTC on 15 September, commit `e2783be`.

**Live backend:** all 40 production migrations are applied. The Supabase deployment
completed while the operator migration command was running; that command stopped
during media-policy creation. A fresh migration listing matches all 40
repository versions and another `migration up` applied nothing. Production health
returns `ok: true`, `backend: prod`, `schema: ready`, and `profile_api: true`.
English and French Privacy and Support pages return 200. The old build 113 SQL
request and forbidden-write checks passed on production with the fixture rolled
back. `/api/v1/me` reaches authentication and returns 401 without credentials for
build headers 113, 190, 200, 201, and 202. No API version changed. Production still
advertises public 1.0.0 (113), with update enforcement off.

**Live data:** a fresh cloud copy of production was created and verified before
the rollout. The real import combined 23 beta accounts and 3 production accounts,
matching 2 shared Apple identities, into 24 accounts, 36 Fights, and 88 memberships.
Beta profile details win; production IDs, referral codes, and unrelated history
remain. All 52 ready media files passed source/destination checksum and size checks;
2 unfinished uploads were excluded. Two downloads initially failed; after the
temporary worker was restarted, both passed the same byte checks. No account rows
were committed until every media file passed.

The production rehearsal verified the planned result then rolled back to the exact
original digest. The committed import matched the planned digest; all foreign keys,
24 Auth account/Apple-identity reads, and 50 account/role visibility checks passed.
Repeating the import reported `already_applied: true`, with no duplicate rows.
Checkpoint: `6b482e49-29d7-4442-b87c-871ac4c776cc`. Verified row digest:
`c0d5a6c2b3ef0c6e30788e51c0bf74ecf6f7ef1f760d4c2b6b13ec8d3e7844db`.
Data and media moved only between cloud services. Both temporary transfer functions,
all three temporary secrets on both projects, and the local token file were removed.
The private checkpoint and pre-rollout backup are retained for the final catch-up.

**Production archive:** [App Store candidate CI](https://github.com/slooowshutter/FitFight/actions/runs/35036003664)
uploaded 1.1.1 (202) at 23:37 UTC. The signed IPA passed production URL/key checks,
HealthKit background-delivery entitlement verification, and bundled privacy-manifest
validation. Database, backend, simulator, and native regression checks passed.
The twelve English/French screenshots are uploaded and processed. The 12-category
App Privacy disclosure is published, and the age questionnaire reflects Health or
Wellness Topics, Messaging and Chat, and Social Media. The production OpenRouter
key was removed, so AI daily statuses and recaps are disabled for this release.
The existing availability and legal/account settings were preserved.

**Review submission:** [submission CI](https://github.com/slooowshutter/FitFight/actions/runs/35036799296)
selected production 1.1.1 (202) and submitted it at 23:42 UTC on 15 September,
01:42 Paris time on 16 September. Both Apple's API and App Store Connect display
`WAITING_FOR_REVIEW`; release type is `MANUAL`. The production release manifest
admits review build 202 while public build 113 remains supported. The release-tools
workflow now defaults to a read-only audit, so another push cannot resubmit the app.
Beta stays usable during review; repeat the catch-up
from the retained checkpoint immediately before the manual public release. No
physical-device Apple sign-in or HealthKit test of build 202 has been performed;
Auth reads and cloud checks do not replace that installed-app verification.

## Data transfer implementation and cloud rehearsal, 16 Sep 2026

**Code:** the [one-time transfer tool](../scripts/data-transfer/README.md) is
implemented. It matches Apple identities, preserves production IDs and referral
codes, copies 33 allowlisted tables and actual media bytes, and records private
cloud checkpoints. Conflicts and deletions stop the operation. Later runs compare
source changes against their prior import and current production values. The
environment allowlist accepts only the disposable rehearsal project, never live
production. No app API, native model, or application schema changed in this work.

**Cloud checks:** the restored production copy has all 40 migrations. The frozen
beta source contained 23 accounts, with 2 identities shared by the 3 production
accounts. The import produced 24 accounts, 36 Fights, and 88 memberships while
preserving the original production history. All 52 ready media files passed
source and destination SHA-256/size checks; 2 unfinished uploads were excluded.
The default import rolled back to its exact original row digest. The committed
import matched the complete planned digest, all foreign keys passed, and repeating
the run created no duplicates. A subsequent catch-up transferred 86 changed rows,
including later Health activity and its score, with no new accounts or Fights.
That catch-up also passed rollback, commit, full-digest, and Auth checks.

Supabase Auth successfully read all 24 users and their Apple identities. A fresh
synthetic account was inserted through the corrected importer, read through Auth,
and removed; the existing dataset's digest remained unchanged. The rehearsal
caught and fixed SQL-driver JSON double encoding and Auth's required zero instance
ID/empty token fields. No passwords, sessions, devices, or Apple refresh credentials
were copied. The 50 account/role visibility checks passed for the 24 users plus an
unrelated identity, using both `authenticated` and `fitfight_backend_reader`.
The released build 113 SQL read/write fixture and forbidden-write checks passed
after import and rolled back. TypeScript, Deno checking, and all 247 backend tests
passed, including 10 transfer tests.

Initial applied checkpoint: `61c40c23-34ab-44b0-b45d-6582c68d5ec3`. Catch-up:
`29d24695-87bc-4361-a5e8-727b6d7e7f41`. Final row digest:
`b40a21dc8c809c42c6adc2348e99dc8a1faad8c3f27c2f48c357666217c01800`.
Snapshots and media stayed inside Supabase; workstation evidence contains only
aggregate results. Existing completed production backups were verified. A fresh
backup is still required immediately before any live import.
All five temporary audit/transfer/test functions were deleted, all three temporary
secrets were removed from both projects, and the local token file was deleted.
The disposable branch is paused with its private checkpoints retained for the
release follow-up.

**Live deployment:** main and production data remain untouched. At 22:57 UTC on
15 September, staging health returns 200 and its release endpoint advertises
latest 190, review 200, internal 201, with enforcement off. Production health
returns 200 without `profile_api`; its release endpoint still returns 404. The
public build 113 remains supported. No physical-device Apple sign-in or candidate
HTTP smoke test against the imported copy was performed.

Marc chose **beta always** for the shared profiles. Beta usernames, names, avatars,
and companions win on both the initial import and catch-ups. Production account
IDs, referral codes, and unrelated history stay intact. The operator's production-
profile option is removed; existing beta checkpoints remain readable.

Before production: Marc must authorize the held main/live rollout and agree the
final beta cutoff.
Apply compatible production schema/backend first, preserve a fresh recoverable
backup, repeat the verified transfer, then check installed-client login and the
production API. The completed cloud rehearsal used the now-approved beta details.
The fixed preference and profile catch-up precedence were checked with TypeScript,
Deno, and the 247 backend tests; no new cloud import was run for this policy change.

## Release workspace reconciliation, 15 Sep 2026 evening

Release preparation is merged into develop at `25f8ac8` through [#241](https://github.com/slooowshutter/FitFight/pull/241).
The 1.1.1 app, 237 backend unit tests, build 113 Auth/PostgREST compatibility,
migration/RLS and transaction tests, native build, and English/French cloud
screenshots passed. Fresh gallery captures use that native source, with the 1.1.1
version label on You only. The App Store Connect 1.1.1 draft has saved English and
French listing text and updated review instructions; production build selection,
privacy answers, final screenshots, and submission remain pending.

The direct develop-to-preview PR conflicted with prior snapshot history.
[#243](https://github.com/slooowshutter/FitFight/pull/243) resolves both histories
to the exact tested develop tree, `8f49dc4a3e3d5548e2c2b0c055a99d85d35d2f6e`.
It replaced #242 and merged to preview as `d97145a` at 22:05 UTC on 15 September.
The [TestFlight upload](https://github.com/slooowshutter/FitFight/actions/runs/35029178930)
succeeded, including processing and assignment to both tester groups. Database,
Web API, and simulator checks on the preview merge also passed. Main and the
production data transfer remain on hold.

At 22:17 UTC, the published release manifest contains internal build 201, while
the live staging endpoint still returns internal build 200 with enforcement off.
The endpoint's refresh remains to be observed; this does not prevent build 201
from using staging. No physical-device login or HealthKit check was performed.
Safari's screenshot picker stopped responding to Computer Use. The twelve new
gallery images are verified, but none is uploaded to the 1.1.1 draft yet; its
English 6.9-inch screenshot set is empty pending replacement. Saved listing text
was verified before the picker failure. Privacy answers and submission are pending.

Staging now has the three previously missing migrations: notification preferences
and social outbox kinds, Fight Realtime invalidations, and chart checkpoints.
Their tables, columns, function, and four triggers were verified live. Six older
migration timestamps were corrected only after the recorded SQL matched repository
SQL apart from whitespace. All 40 migration versions now match; a subsequent
`migration up` applied nothing. Staging health returns 200 with `profile_api: true`.

The earlier disposable production-copy rehearsal applied 28 pending migrations
and preserved 3 accounts, 14 Fights, and 14 memberships. Legacy SQL request and
permission checks passed. The completed 40-migration/data-transfer rehearsal
above supersedes this earlier evidence. The production rollout remains on hold.

Read-only live check at 21:38 UTC: staging advertises public 1.0.0 (190) and
review/internal 1.1.0 (200), with enforcement off. Production still returns 404
for `/api/app-release`; its health response lacks `profile_api`. These live results
take precedence over older availability descriptions below. Preview was at
`025f55c` at that check; the new upload is tracked by #243.

## Multiple-objective Fight rules: specified 16 Sep 2026

The [Fight rules](fight-rules.md#multiple-objectives-all-are-required),
[engine design](system-design.md#multiple-objective-goals-engine-design), and
domain glossary now define goals requiring **every Objective** to pass. Each
Objective retains its own progress, unit, source completeness, and explanation;
extra progress cannot compensate for a missed Objective. Independent Objectives
may share a Measure or use different approved Measures in the common window.

**Implementation:** documentation only. The isolated Zod draft already represents
this through named conditions and `all`; it does not evaluate activity. Runtime
scoring, APIs, database schema, and the native app are unchanged. No cloud checks
or deployment were performed. Shipping still requires approved presets, evidence
for every Metric, engine tests, and the normal compatibility rollout.

## Release workspace reconciliation, 15 Sep 2026 evening

Latest merged application code is 1.1.1 at `685507d`. The release workspace now
includes those fixes plus the English/French screenshot package and the legacy
App Store build 113 database compatibility repair. Earlier screenshot labels and
the 1.1.0 App Store draft need to be refreshed for 1.1.1.

The earlier disposable production-copy rehearsal applied 28 pending migrations
and preserved 3 accounts, 14 Fights, and 14 memberships. Legacy SQL request and
permission checks passed. That rehearsal predates the latest 1.1.1 migrations;
those still require validation. No beta history/media import or production
rollout has been performed by this workspace.

Read-only live check at 21:38 UTC: staging advertises public 1.0.0 (190) and
review/internal 1.1.0 (200), with enforcement off. Production still returns 404
for `/api/app-release`; its health response lacks `profile_api`. These live results
take precedence over older availability descriptions below. Preview is still at
`025f55c`; the newest develop fixes have not been uploaded to TestFlight yet.

## Fight chart views from stored scores: prepared 16 Sep 2026

**Code:** Oval already plots `fight_members` scores. Bars, line, histogram, and
pace now use that same stored revision: HealthKit `step_checkpoints` when the
latest snapshot has them, otherwise one point per Fight day from
`private.fight_score_snapshots.value`. Calendar `step_days` stay unused. Native
`dayCards` charts whoever already matches and leaves a gap for everyone else.
If no daily history is attached, those views plot the same totals as Oval.
A HealthKit last-day stamp uses the current Fight day, not `cutoff - 1ms`.

**Compatibility:** `/api/v1` remains. `members[].step_checkpoints` stays nullable
and additive. Older clients ignore extra populated history. Required fields,
legacy uploads, and client permissions are unchanged. No schema migration.

**Checks:** native chart regressions cover mixed/legacy peers, stale history,
totals fallback, and a cutoff 1ms after Fight-day midnight. Backend snapshot
tests cover preferring real checkpoints, synthesizing score-only days, and
leaving `step_days` unused. Cloud CI on this branch is the remaining evidence.
No hosted database mutation or TestFlight upload.

**Deployment:** prepare only. Deploy the compatible backend, then distribute
the app through the authorized `preview` flow. Do not infer production
readiness from staging.

## Fight charts and standings: prepared 15 Sep 2026

**Code:** all Fight charts now use the same confirmed score revision as standings.
Apple Health collection reads cumulative checkpoints from the Fight start to each
Fight-day boundary and the server cutoff, using the Fight's time zone. The final
query supplies both the last checkpoint and total. The backend validates and saves
them together. Daily bars are differences between those checkpoints; cumulative
curves end at the ranked total. Oval always uses the confirmed standings values.
No calendar-day total is substituted, scaled, or added to a Fight score.

Late syncs refresh the whole provisional history. Final history freezes with its
score. Missing daily data is a gap rather than a zero; cumulative views retain the
last confirmed total. Older uploads without matching history show an explicit
empty state while confirmed totals remain visible. The old native cache is not
reused, and preview fixtures now have internally consistent daily sums.

**Compatibility:** `/api/v1` remains. Upload checkpoints and context `time_zone`
are additive, as is nullable member `step_checkpoints` in snapshot responses. Existing
`step_days`, required fields, older upload behavior, and client permissions remain.
Live staging checks still admit public **1.0.0 (190)** and review/internal
**1.1.0 (200)**. Their unchanged native snapshot decoders both passed the old fixture
and new checkpoint fixture in the cloud. A new app talking to an older backend
without the context addition omits checkpoint fields. Old apps keep their original
chart behavior until upgraded; the backend cannot change their native rendering.

**Checks:** the original noon-start disagreement was reproduced in the cloud before
the fix. Production chart and collection regressions now pass for matching totals,
legacy/mismatched history, missing days, corrections, final rank ordering, DST,
midnight, and upload encoding. The
[web run](https://github.com/slooowshutter/FitFight/actions/runs/35020170623)
passed strict typecheck and **226 unit tests** on the final backend source. The
[disposable-database run](https://github.com/slooowshutter/FitFight/actions/runs/35018467286)
passed all migrations, schema lint, **204 pgTAP assertions**, **19 transaction/API
tests** before and after the later permission cutoff, and the legacy migration
replay. These cover roster privacy, canonical Fight-day boundaries, corrections,
replayed uploads, old requests without checkpoints, and final-history immutability.
Migration and query code are unchanged from that tested snapshot.
The final [hosted iOS run](https://github.com/slooowshutter/FitFight/actions/runs/35019580941)
passed at `ecbc58a`, including the complete Simulator build, native state and
API regressions, chart/cache/collection regressions, and localization checks.
Real HealthKit sample allocation, sync duration, and two signed-in phones remain
device checks; cloud collection tests use deterministic query boundaries. Collection
now performs a cumulative query per elapsed Fight day to refresh its history.

**Deployment:** prepared only. Apply `20260915200338_fight_step_checkpoints.sql`,
deploy the compatible backend, then distribute **1.1.1** through the authorized
`preview` flow. There is no trustworthy backfill for old exact daily history from
unrelated calendar totals; active Fights acquire it on new-version sync, and old
finished Fights retain their saved total without invented history. The temporary
CI branch was removed after validation; it also caused Vercel to create an automatic
branch Preview. No PR,
environment merge, hosted database mutation, staging/production deployment, or
TestFlight upload was performed. Production requires its own authorized rollout
and verification.

## Live standings: prepared 15 Sep 2026

**Code:** foreground apps listen on one private per-user Realtime topic. Committed
membership, score, rank, and Fight changes trigger an authenticated read through
`POST /api/v1/fights/snapshot`. This returns the existing snapshot contract without
maintenance or HealthKit work. The app rereads on subscription, reconnect, and
replication readiness, coalesces bursts, and rejects superseded or previous-account
responses. Local unconfirmed HealthKit totals no longer edit standings. A failed
peer refresh does not become a local HealthKit sync error.

**Compatibility:** read-only release checks on 15 Sep returned staging `latest`
**1.0.0 (190)** and `review`/`internal` **1.1.0 (200)** with enforcement on.
Production `/api/app-release` still returned **404**. Existing `/fights/refresh`,
HealthKit upload requests, snapshot fields, tables, and client grants remain
compatible. The additive migration only adds trigger-driven notifications and a
private Realtime receive policy. No `/api/v2` or permission cutoff ships here.

**Cloud database and web:** the [disposable database run](https://github.com/slooowshutter/FitFight/actions/runs/35015708589)
passed at `cfb29b1`: all migrations, 204 pgTAP assertions, 18 transaction/API tests
before and after the deferred permission cutoff, and the legacy migration replay.
The live-notification test uses ordinary local Auth sessions and actual WebSockets.
It verifies private receive permissions, denied client publication, no rollback
message, committed publication to both participants, identical confirmed members,
reconnect reconciliation, removals, unchanged writes, and sync freshness. It also
executes the existing refresh requests labelled as builds 190 and 200 and the new
read-only route. This is disposable cloud evidence, not a hosted environment test.
[Web CI](https://github.com/slooowshutter/FitFight/actions/runs/35015708541) passed
strict typecheck and all 223 unit tests.

**Native verification:** cloud Swift 6.2.4 regressions execute the production
listener and snapshot-loading methods with suspended network/platform boundaries.
They cover bursts, an event during a fetch, reconnect, replication readiness,
rapid background/foreground changes, account switching, sign-out, old responses,
and offline behavior. The original snapshot decoders from build 190 (`96b1921`)
and build 200 (`025f55c`) also decoded the preserved snapshot fixture in the cloud.
The build 200 replay only shims Linux's unavailable string-localization initializer;
its decoding logic is unchanged. The final [hosted macOS simulator build](https://github.com/slooowshutter/FitFight/actions/runs/35016144257)
passed at `97751cb`, including the live-listener/snapshot regressions, native API
fixtures, session/state checks, localization, and complete iOS compilation.

**Deployment:** prepared only. The temporary hosted-CI validation branch was removed.
No PR, environment merge, hosted database mutation, deployment, or TestFlight
upload was performed. Apply `20260915193015_broadcast_fight_changes.sql` and deploy
the compatible backend before distributing the native app through the authorized
`preview` flow. Verify two signed-in phones, with one uploading and the other
remaining on the Fight screen, plus background/reconnect and expired-session cases.
Production needs its own authorized migration, API, and release-policy verification.

Shared standings refresh is separate from the chart discrepancy. The subsequent
[chart fix](#fight-charts-and-standings-prepared-15-sep-2026) is now prepared too.

## Release review fixes: prepared 15 Sep 2026

The [release review](reviews/2026-09-15-release-review.md) records reproduced bugs,
prepared fixes, and remaining submission checks initially reviewed from `fc6d971`
on `develop`. At Marc's request, this workspace now includes `develop` at `5420653`,
including PRs #236 (release publishing), #237 (photo/caption taps), and #238
(version label on You only).
Marc requested **1.1.1** for this candidate. Release settings, the new release note,
and current shipping instructions use that version; the last upload remains **1.1.0 (200)**.
Changes are in the workspace only. No PR, push, deployment, TestFlight upload,
hosted database mutation, or new cloud CI run was performed.

- Reactions update immediately, roll back on failure, and preserve concurrent
  comments/edits. Feed writes no longer return an error just because notification
  delivery fails after the write was saved. This failure was reproduced locally;
  no live signed-in error log was available to attribute all reported errors.
- Pull refresh uses one spinner, overlapping refreshes wait for the same work,
  and the three forced 480 ms phase delays are removed. Session restoration shows
  neutral loading until Auth restores a session or confirms signed-out state.
- Suggested/Join prefetch at launch and foreground, share a 60-second account
  memory cache, retain cached rows on failure, and load independently. The normal
  joinable list uses one database request instead of `1 + 4N` requests for `N` rows.
- Fixed cancelled photo loads, unbounded outer image retries, hidden-parent
  comment display, stale comment descendants after deletion, push registration
  after sign-out, and account deletion losing media references on Storage failure.
  Daily-status generation now checks preference and device eligibility first.
- Added missing privacy-manifest declarations and corrected privacy/submission
  drafts. AI-sharing consent and external feedback/crash-copy retention remain
  unresolved; documentation changes do not implement those decisions.

**Startup review follow-up:** the loading gate now also accepts a valid session
from `tokenRefreshed`, which Supabase can emit before `initialSession` on cold
launch. A cached signed-in session is usable while the profile request runs.
Added a regression that queues both events and suspends profile loading; native
execution remains pending in the existing GitHub-hosted session/push suite.
Localization, native API-boundary, and whitespace checks passed. No API or
database contract changes are involved.

**Code checks before develop integration:** web typecheck, 217/217 unit tests and production build passed.
Remaining-time and API contract checks passed; normal signed-out launch and fixture
navigation were exercised. Web code was preserved byte-for-byte during integration.

**After develop integration:** the user-authorized iOS Simulator build passed and
its bundled marketing version is **1.1.1**. Native async-state checks passed 38/38;
discovery, session/push, image, update-gate, API boundary and localization checks
passed. Fastlane passed 20 tests / 92 assertions. The overlapping photo, refresh,
reaction, and startup changes received an independent integration review. These
checks do not authenticate a real account, deliver APNs, or exercise HealthKit on a phone.

**Compatibility:** read-only checks on 15 Sep still admit public **1.0.0 (190)**
and review/internal **1.1.0 (200)** on staging, with enforcement on. Their source
request/response contracts were inspected, and their actual native decoders passed
the affected reaction, discovery, and old/new comment-creation/deletion fixtures. Existing
`/api/v1` fields remain intact. Device revocation is an additive authenticated
`DELETE /api/v1/device-installations`; comment creation/deletion add `comment_count`
alongside the existing response fields, with optional native decoding for the older server.
There is no database migration or permission cutoff in this change.

**Cloud/live:** staging `/api/health` returned ready with `profile_api: true`.
Production `/api/app-release` still returned **404**, and its ready health response
still omitted `profile_api`. The new joinable-list integration test is wired to the
existing disposable cloud database suite but has not run without its credentials.
No cloud or production readiness is inferred from the local or staging results.

**Order and remaining checks:** deploy the compatible backend via an authorized
`develop` promotion before distributing the native update via `preview`. Run
cloud database/CI checks and the exact candidate with signed-in accounts on
devices. Production needs its own authorized rollout, release-policy/profile-API
verification, and the existing migration checks. The candidate version is **1.1.1**;
CI will allocate its build number at archive time.

## Feedback navigation simplification: prepared 15 Sep 2026

Feedback now opens on one ranked **Top** board, with the compact **Features** and
**Bugs** filters beside it. The large Bugs / Top / Report row and embedded Report
pane are removed. Both **+** and **New request** open the request form directly;
the Feedback plus menu no longer offers a feed post. The Feed plus still opens
its post composer. The You shortcut and Feedback reselect return to Top.
A **1.1.1** release note and French translation are included.

**Checks:** the Debug build passed and was relaunched in the requested iPhone 17
Simulator. Top showed the combined board; Features and Bugs filtered it correctly.
Tapping plus opened New request directly, Close returned to the board, and the
request sheet had no version label. Localization, native API-boundary, and whitespace
checks passed. These UI checks used sample data and did not submit a request.

This is native navigation only. Existing vote ordering, request creation, API
contracts, and database schema are unchanged. No deployment or TestFlight upload
was performed.

## Feed comment order: prepared 16 Sep 2026

Feed post comment threads now show an on-thread **Most comments** / **Most recent**
control. Default is **Most comments**. This is not a new tab and does not change
Feedback comments or the Feed post list.

**Contract:** additive optional `sort=comments|recent` on
`GET /api/v1/posts/{postID}/comments`. Omitted `sort` keeps the installed oldest-first
page. Response shape is unchanged. No database migration. No app-facing RPC.

**Live rollout check:** staging `/api/app-release` on 16 Sep 2026 returned
`latest` **1.1.1 (201)**, `review`/`internal` null, `enforced: false`. Preserve that
omitted-sort contract for admitted clients. Production readiness is recorded in the
production rollout section above. This change is not deployed yet.

## Post reactions and expanded comments: prepared 15 Sep 2026

Feed and fight posts now offer **View reactions**, listing usernames, display names,
and emoji with pagination. Existing comments expand and load when the post appears;
the first comments added to an empty post also open after its count refreshes.
English/French copy and a **1.1.1** release note are included.

**Contract:** additive authenticated `GET /api/v1/posts/{postID}/reactions`, returning
`people` and `next_cursor`. Access uses the existing post-membership check; the query
omits deleted profiles and people the viewer has hidden, including a hidden post author.
The existing reaction `POST`, feed summaries, and comment responses are unchanged.
No database migration is required. The read-only staging release-policy recheck still
admits public **1.0.0 (190)** and review/internal **1.1.0 (200)**, with enforcement on.
Production `/api/app-release` still returns **404**.

**Checks:** web typecheck and **220/220 unit tests** passed, including the unchanged
reaction write fixture and new list-pagination/access/query-validation cases.
Localization and native API-boundary checks passed when this change was prepared.
At Marc's subsequent simulator-preview request, the Debug Simulator build, shared
native-decoding fixtures, and 38 native async-state checks passed. The preview now
supplies sample reaction names without authentication and was launched on iPhone 17
with iOS 26.5 using `./scripts/run-companion-preview.sh`.
Disposable-database membership/block/deletion tests are wired into existing cloud CI
but remain unrun without its credentials. Signed-in UI verification remains pending.

**Rollout:** workspace changes only. Deploy the compatible backend through an authorized
`develop` promotion before distributing the native change via `preview`. No PR, push,
deployment, TestFlight upload, or hosted database write was performed for this change.

## Cancellable TestFlight updates: prepared 15 Sep 2026

Marc requested a way to keep using FitFight when TestFlight has nothing to install.
The prepared **1.1.1** app replaces TestFlight's Check again button with **Cancel**.
It only offers a newer public `latest`, never an internal/review-only release or an
older build from stale metadata. Cancel remembers the dismissed release across
foreground/minute checks and relaunches, including a check already in flight.
Failed checks clear the notice, and legacy saved locks or stale `426` responses
cannot block TestFlight app/API use. Production retains its existing mandatory gate.

**Backend and compatibility:** staging always returns `enforced: false`, including
when the raw publisher manifest says true. Authenticated commands no longer reject
TestFlight versions/builds; account authentication remains required. The
`/api/app-release` JSON fields and `/api/v1` request/response shapes stay intact.
Regression requests include public **1.0.0 (190)**, review/internal **1.1.0 (200)**,
older builds **189/199**, and an unregistered newer **1.1.1 (201)**. No database
migration or permission change is included. Optional updates cannot authorize
retiring older clients' API contracts.

**Workspace checks:** the release regression first failed with `Update FitFight to
continue` and then passed after the backend fix. All **222 backend tests** passed,
including **14 release tests**, authentication/account checks, and the existing
contract coverage. English/French localization and native API-boundary checks passed.
Full web typecheck was blocked by the separate in-progress `fights_snapshot` argument
in `web/app/api/v1/fights/snapshot/route.ts`, which is outside this update change.
Native cancellation/availability tests are added to the existing GitHub-hosted
macOS check, but were not compiled or executed in this turn. No local Xcode build
or new cloud CI run was performed.

**Live evidence:** read-only checks on 15 Sep still returned staging public
**1.0.0 (190)**, review/internal **1.1.0 (200)**, and `enforced: true`. A request to
`GET /api/v1/me` with **1.1.0 (199)** and an intentionally invalid audit bearer
returned **426 update_required** before authentication. Production's release
endpoint returned **404**. These observations describe the existing deployment;
the fix is in the workspace only.

**Rollout:** deploy the compatible backend via an authorized `develop` promotion
first, verify staging `enforced: false` and that old-version requests reach normal
authentication, then distribute the native update via `preview`. Older installed
binaries ignore `enforced` in their overlay logic, so the backend alone cannot add
Cancel or clear every old native lock. They must install this new build once.
Cloud iOS checks and device verification of Cancel/returning from TestFlight remain
pending. No PR, push, deployment, TestFlight upload, or hosted database write was
performed for this change.

## API and update rollout (verified 13 Sep 2026)

Read-only checks on **13 Sep 2026 (UTC)** supersede the earlier blanket "prepared, not deployed"
description for staging. Recheck these endpoints before any rollout; build numbers
and availability are observations, not permanent configuration.

| Part                           | Observed status                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native/API separation          | Current source calls `/api/v1`, sends app version/build headers, and routes application database access through `FitFightAPI`. The full update overlay checks release eligibility at launch/foreground and every minute while active, and only replaces the app when the installed build is known to be outdated. A failed or offline check leaves the app usable. No `/api/v2` is needed or implemented. |
| Staging release policy         | [`/api/app-release`](https://staging.fitfight.app/api/app-release) returned 200: `latest` 184, `review`/`internal` 189, all `1.0.0`, `enforced: true`.                                                                                                                                                                                                                                                    |
| Staging backend enforcement    | A read-only `GET /api/v1/me` with build 183 and an intentionally invalid audit bearer returned `426 update_required` before authentication. No real user session or data was used.                                                                                                                                                                                                                        |
| Staging profile readiness      | [`/api/health`](https://staging.fitfight.app/api/health) returned `schema: ready`, `profile_api: true`. This readiness check includes the additive profile migration and backend reader role.                                                                                                                                                                                                             |
| Production                     | [`/api/app-release`](https://fitfight.app/api/app-release) returned 404. `/api/health` returned 200 with `schema: ready` but no `profile_api` marker. The public release manifest had no production latest/review/internal build and `enforced: false`. Production rollout of these protections is incomplete.                                                                                            |
| Automatic availability refresh | `.github/workflows/app-releases.yml` is absent from default branch `main`, so its 15-minute schedule is not active. Uploads and matching `develop` pushes refresh the manifest; background discovery of later Apple availability still needs normal authorized promotion.                                                                                                                                 |

Cloud evidence: the [preview simulator run](https://github.com/slooowshutter/FitFight/actions/runs/34764089855)
passed native update tests, API fixtures, release-selection tests, and compilation at
`2b03b13`. The latest checked `develop` commit `c819fd2` passed
[web typecheck/tests](https://github.com/slooowshutter/FitFight/actions/runs/34766054191)
and [database/RLS/permission-cutoff tests](https://github.com/slooowshutter/FitFight/actions/runs/34766054167).
These runs test repository code in disposable environments; they are not a production
deployment or proof of every historical client's compatibility.

Still needed: signed-in device verification of the public/internal builds, production
migration/backend/release-policy rollout, the scheduled updater on `main`, and a
separately authorized direct-client permission cutoff. This audit did not inspect
hosted database grants or perform App Store/device testing. Future changes follow
[the mandatory API compatibility procedure](shipping.md#api-compatibility-for-every-change).

## Companion and custom schedule PR: prepared 13 Sep 2026

The live staging policy still admits public build **184** and review/internal **189**, all `1.0.0`, with enforcement on (read-only recheck before PR preparation). This change keeps the existing `/api/v1/fights` request/response shape: old requests still default to `start: now`, while explicit scheduled requests retain their exact timestamps and enter the existing `scheduled` state even with invitees. Regression tests cover both creation paths; shared native decoding fixtures remain unchanged. No database migration or direct-access cutoff is included. Deploy the compatible backend from `develop` before distributing the native change via `preview`; no hosted deployment or individual released-binary/device test was performed here.

## Backend-only database access: staging ready, production pending

Native profile loading, username selection, and Apple display-name saving now use
`GET/PATCH /api/v1/me`; all application database traffic goes through the backend.
Supabase Auth stays direct. The Fight snapshot uses a restricted backend read role
with the existing row-visibility rules. Staging readiness and cloud checks passed as
recorded above; production must verify/apply the additive migration and deploy the backend
before distributing its app. The separate direct-client permission cutoff remains outside
automatic migrations, as described in [backend.md](backend.md#application-database-boundary).
Signed-in staging-device verification was not performed by this audit.

## Prepared, not deployed: Notion Product Backlog (9 Sep)

New Bugs & requests posts create a **P0 Inbox** row in Blend HQ → Product Backlog
(Product FitFight, Source App feedback, Type Bug or Feature). Add `NOTION_TOKEN`
to Vercel Preview and Production and share Product Backlog with that integration.
A missing token leaves the in-app post working and skips Notion.

## GitHub vs Supabase (the two pairs)

There are two **hosted databases**. Git uses a promotion train.

|             | Integration                                              | TestFlight                                                                                  | Real users / App Store                            |
| ----------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| GitHub      | `develop`                                                | `preview`                                                                                   | `main`                                            |
| TestFlight  | no upload                                                | push/merge to `preview` (optional manual `workflow_dispatch` on that branch; no daily cron) | never; `main` does not upload to TestFlight       |
| Supabase    | develop project (`zstzbf…`, version line says `staging`) | same staging backend                                                                        | production (`pvqn…`, version line says `prod`)    |
| What you do | Merge PRs **into `develop`**.                            | Merge `develop` → `preview` for a TestFlight.                                               | Merge `preview` → `main` only when Marc says ship |

A feature PR is another git branch. Merge it **into `develop`**. That updates the **staging** database (new SQL) and is the home for later chats. It does **not** upload TestFlight.

Once configured, Vercel accepts small authenticated Apple Health aggregate requests and receives account-deletion commands. The phone sends Apple's merged Steps total for each exact Fight window, plus merged daily buckets only for the relevant Fight chart days. The same request may also send private merged activity totals and workout summaries. Those extras are stored for later challenge types and do not score Steps fights. Create, join, and leave go through the API. Opening the app closes a fight whose days are up. Standings are a comparison of rows already in the database.

You still do **not** paste `sb_secret_...` anywhere.

---

## Before this branch ships

The mandatory-update manifest and `GET /api/app-release` are live on staging; production still needs the endpoint before its native build, and the scheduled publisher must reach `main`. The existing server `NEXT_PUBLIC_SUPABASE_URL` selects the staging/production release channel. The deployed native app still uses the blocking overlay. The [prepared cancellation fix](#cancellable-testflight-updates-prepared-15-sep-2026) makes TestFlight updates optional and stops staging API version blocks. No database migration is part of the update check itself. See [update policy and database rollout](shipping.md#optional-updates-and-database-rollout).

The 7 Sep referral changes require the referral migration, `POST /api/v1/referrals`,
and updated Universal Link association before the native build. You → Settings →
Refer a friend shares `/r/{profile-referral-code}`; fight links include `?ref={code}`.
Uninstalled iPhone users go to TestFlight after five seconds. They must reopen the
original message link after installing; sign-in and username setup then resume the
referral and challenge. Workspace checks do not replace cloud CI or two-phone testing.

The 5 Sep performance changes require the timing-history migration and the backend's new `POST /api/v1/fights/refresh` before the native build. Fights now load through one API request; aggregate uploads and finalization batch their database writes. Private timing attempts distinguish HealthKit, authentication, upload and final refresh time. Workspace checks are not a deployed TestFlight build; cloud iOS/PostgreSQL validation and staging measurement remain required.

Apple Health synchronization requires `FITFIGHT_API_URL=https://staging.fitfight.app` plus Vercel's server-only Supabase URL/secret and pooled `DATABASE_URL`. Fresh Apple sign-in and automatic revocation also require the Vercel Sign in with Apple Team/key/private-key/client-ID values and stable token-encryption key. Configure those first; otherwise sign-in fails visibly. Do not expose schema `private`.

After the backend is configured, merge the feature PR into **`develop`**, not `main`. The staging migration must land before merging `develop` → `preview` for the TestFlight build.

The 9 Sep Feed destinations change needs `20260909233000_feed_destinations_and_engagement.sql` plus the feed/posts, people, comments, and reactions APIs deployed before the native build. Old `GET /api/v1/feed` still returns only fight-audience posts so installed builds keep decoding. The 12 Sep one-feed list uses `GET /api/v1/feed?scope=all` (Main and fight posts). Current Feed uses `GET /api/v1/feed` with no scope (fight posts from membership only), plus Marc `app_wide` broadcasts after `20260916204500_feed_app_wide_broadcast.sql`.

Verify the minimal product alongside Apple Health synchronization:

1. After the 1.1.1 candidate is uploaded and available, TestFlight → **Update**. Look for `1.1.1 · build N · staging` at the top of You.
2. Check Fights, a Fight detail, New, You, and Feedback in both Night and Day. There are four tabs: Fights, New, You, Feedback. Feedback opens on the same fight posts Feed; Bugs, Top, and Report sit beside Feed. Each post identifies its channel with plain text beneath the author. A fight opens on Stats, with Feed and Share beside it.
3. New starts on Create, Join, or Post. Create still guides Steps, duration, private by default (or public), optional usernames, repeat on by default, optional title and action, and review. Every fight has a code and a share link; people join with that code or invite link. Join is that code plus a live public list with no scores. Private fights stay off the list. Suggested fights that Marc flags show under those choices. Earlier create steps use **Next**. Review uses **Slide to start**.
4. Confirm sign-in, username, Apple Health Steps, Fight invitations, standings with last-sync times, Privacy, Support, Bugs & requests, Versions, sign out, and Delete account.
5. Confirm the old Requests tab, friend requests/lists, money, other Metrics, and dead settings are absent.
6. If sign-in fails: hosted **develop** Supabase → Authentication → Providers → Apple → On, client ID `com.fitfight.mvp`.

The native Fight path uses the API to create and join; Apple Health synchronization and account deletion also require Vercel.

---

## What this build does

| Surface                 | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Welcome + Apple sign-in | Works                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Languages               | English and French follow the iPhone's per-app language. Usernames, Fight names, and loser actions remain exactly as entered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Username onboarding     | Works. Required once after sign-in. Optional profile photo on the same screen; then Connect Apple Health; then challenge reminders (pre-prompt before iPhone’s sheet); then a last screen that the Feedback tab can take a feature or a bug. Existing accounts keep Profile → Apple Health.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Version line            | The next prepared release-candidate TestFlight says `1.1.1 · build N · staging` at the top of Profile only; the App Store build says `prod`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Create Steps challenge  | Follow a guided flow: Create, Join, or Post, then Steps × highest total, 3 / 7 / 14 / 30 days or Custom with exact future start and end dates/times, private by default (or public), optional usernames, repeat on by default, optional title and loser action, and review. Public and private fights may start with the owner alone. Every fight gets a code and a share link; people join with that code or invite link. Suggested fights that Marc flags appear on New. The person who created a live or upcoming fight can Edit it from the same last-step summary as create: Change opens that create page, then back. The owner also gets Delete at the bottom, which cancels the fight (final stays frozen) and pauses a repeating series. Finished fights stay frozen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Accept / Join           | Invites still accept in the fight. Anyone can open the same Accept/Join screen from a code or a shared link. Public fights also appear on the live Join list with no scores. Private fights do not. Joins go through the server. If a repeating fight is past its start day, joiners choose this round (steps count from that start date) or the next round. Same-day joins, even hours later, still count as this round. People waiting for the next round are visible on the fight and do not count in this round. Leave a public, private, or repeating fight from the fight itself so the next window does not copy you in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Invite participants     | Exact username in New is optional on public and private fights. They must have signed in and chosen a username. There is no friendship or friend-request layer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Apple Health            | Installs background delivery at launch, keeps one interrupted opportunity for foreground reconciliation, and shows private capability/sync status under Profile → Apple Health → More settings. It sends Apple's merged cumulative Steps total for each exact active/ending Fight window in one small authenticated request. The same request may also send private active and resting energy, distance, exercise, stand, flights, and workout summaries including each workout's active minutes. Extra activity is stored separately so a workout-details failure cannot roll back Steps. Profile shows the real server or network error on the Apple Health row instead of only "Sync failed", and a failed sync is Retry, not Connected. Extra activity is not a Fight option yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Daily totals            | Sends Apple's merged daily buckets only for days relevant to active Fight charts. They are display data, not the source of the Fight score.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Fights list             | Every row is titled by the fight name. If there is no title, the loser action is used; older fights still stored as `Steps Fight` show the action the same way. The right-hand number is your gap to the person you are racing, moss when ahead and ember when behind; remaining time sits under the title as months, weeks, days, hours, and minutes, with days and hours when under two days, and without the calendar end date. There is no moss hero: live Fights are all the same size. Pull to refresh on Fights, a fight, Feedback, and You stays open with the current sync sentence; opening the app shows the same while Steps are read, uploaded, and standings refresh.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Standings               | Live scoring uses exact Fight-window HealthKit aggregates, not overlapping whole-day totals. Both phones read the same serving rows. Each standing shows relative sync freshness; ended Fights distinguish exact final-window coverage from the last available Steps.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Fight end               | Exact `ends_at` is the final cutoff. The fight screen and finished list show that date and time. The live list shows remaining months, weeks, days, hours, and minutes instead of the stop date; under two days it shows days and hours. Opening the app closes due fights; the protected Vercel cron runs daily if nobody opens it. After finalization, later Steps cannot change the result. **Fix in PR (not on TestFlight yet):** Finished shows **P** during `awaiting_final_sync`. After 24h, people who did not submit forfeit; both miss is a draw.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Tabs                    | Fights, New, Profile, Feedback. Feedback holds the same fight posts Feed, Bugs & requests, Top ranking, and a Report form. The old Requests tab and Design are removed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Look                    | Night/Day, Nunito, fixed Moss/Ember/Gold semantics; no accent picker or public design-system showcase.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Versions                | Works under Profile → Settings (the public changelog). The version label is only on Profile. Do not put it on Fights, New, Feed, or Feedback. Tapping it opens the admin/debug menu only for signed-in username `marc` or `rad`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Bugs & requests         | Works on the Feedback tab (Bugs, Top, and Report), with a shortcut still on Profile above Settings. Signed-in people can post a bug or a feature request, attach a photo, a video, or any file, browse the board, upvote, and comment with their username. Device/debug metadata is stored when someone posts or comments, omitted from the board API, and attached again when Marc taps Send to Cursor (original snapshot plus the phone that sent it, plus attachment links). After `NOTION_TOKEN` is on Vercel, each new post also lands as a P0 Inbox row in the Product Backlog. After `CURSOR_API_KEY` is on Vercel, Marc sees **Send to Cursor** on a post and can start a cloud agent with the post, comments, those device snapshots, and attachment URLs. A successful send moves the matching Notion Product Backlog row to Building; when that agent finishes and opens a PR, FitFight marks the same row Done.                                                                                                                                                                                                                                                                                                                                                                       |
| Privacy / Support       | Pages are implemented and linked under Profile → Settings. Staging uses `staging.fitfight.app`; production uses `fitfight.app`. Each route must be deployed before that build is tested or submitted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Fight posts / Feed      | An admin (username `marc` or `rad`, Profile → Developer) can post one Broadcast that every signed-in user sees on the Feed tab; it is a normal post, not copied into each Fight, and it does not send a new lock-screen alert. Accepted and waiting-next-round members can post a short note, up to four photos, or one short video. Root Feedback → Feed is the same fight posts list as before (not a Recent/Top ranking of loaded posts). Root + chooses a new post or a new request. Media can take a photo with the camera or pick photos and video from the library. Posting to several fights keeps one post and shows those fight names; All fights shows Public. A fight’s Feed tab starts on that fight and can add other channels. There is no Main destination or tag-people picker. Each card puts its plain channel label, then the relative time, beneath the author, with actions at the top right. Posts support emoji reactions, nested comments, editing/deleting your own post, reporting another post and hiding its author. Other members of that fight can get a push when you post in that fight’s Feed; the post author can get comments and reactions; a reply notifies the parent commenter, not sibling commenters. Profile → Settings → Notifications turns each of those on or off, plus challenge reminders and daily status. Fight detail opens on Stats, with Feed, Details and recurring History alongside it. Details shows the round schedule, time zone, creator, current participant count, and sharing controls. Recurring fights retain earlier posts; invited-only people gain access after joining. |
| Companion               | Saved on the account. Change animal opens the animal grid. Make it yours opens a description to edit and save (species, breed or race, accessories, colors, and other details). You can change animals anytime. That text is stored for later image generation; generation is not built. Other people see the stock animal, or initials until a custom image exists. People who have not chosen an animal are asked the next time they open a build that includes this. Pose and generation controls are not shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Account deletion        | Permanently deletes the profile, photos, username, authentication, Health/Steps data, relationships, invitations, memberships, scores, owned Fights, fight posts, and bugs/requests the User posted; removes participation from other Fights; clears local Health sync state; and revokes a stored Apple credential when available.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| WHOOP / Strava          | WHOOP: connection deployed on both hosts (checked 21 Oct 2026). It pulls raw WHOOP data only; Fight Steps stay on Apple Health. See [WHOOP connection](#whoop-connection-prepared-18-oct-2026). Strava: connection, Strava Fights for testers and Apple Health distance Fights built 21 Oct 2026, not deployed. See [Strava connection](#strava-connection-prepared-21-oct-2026).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Removed scope           | No persistent friends, Requests tab, money/payouts, bragging-rights option, Metrics beyond Steps, Apple Health distance and the Strava test's, goals, or dead settings/actions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

---

## Honest limits

- The server accepts a signed-in User's device upload as their own activity. Fine for two friends; not anti-cheat yet.
- FitFight trusts Apple's current merged aggregate from the signed-in User's device. It does not retain the underlying raw samples or source/device provenance, so this is not an anti-cheat or audit trail.
- Apple may revise its merged total after a Watch sync, edit, or deletion. Live snapshots can change until the exact Fight-end value is finalized; chart buckets never overwrite that exact-window score.
- Same Apple ID on production vs staging is **two** accounts.
- `web/` owns Apple Health aggregate ingestion and account deletion. There are no app-facing Postgres RPCs.
- Companion sport scenes are not generated. Custom descriptions are stored on the account for a later job. The 12 regular stock animals have five effort forms each on You and fights, chosen by today's steps (3k / 6k / 10k / 15k). Tapping the companion on Fights opens a levels drawer with each form, its step minimum, and the steps left today for the next one, plus a Change animal button that opens the picker; Specials have no effort forms, so tapping a Special does not open it.

---

## Next product work

Honest pending result after a fight ends (P, not W) while someone still has not submitted final steps. Then 24h forfeit + server-owned final-sync reminders. Plans: [`research/pending-final-sync-plan.md`](research/pending-final-sync-plan.md), [`research/apns-remote-push-plan.md`](research/apns-remote-push-plan.md).

Two phones: invite by exact username, accept, run a 3-day Steps challenge, verify the title or action and matching standings, and confirm the Fight finishes at the cutoff. Also smoke-test creation for 7 / 14 / 30 days. Then App Store when Marc says.
