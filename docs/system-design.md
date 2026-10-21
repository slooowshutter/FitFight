# FitFight system design

Status: **approved architecture and composable Fight-rule model; provider-specific Metric and payment specifications remain future work**

Last reviewed: **2026-08-30**
Decision horizon: **the next 6-12 months**

This is the source of truth for how the real FitFight product should be built. It covers the iOS app, website, backend, authentication, access, fitness providers, synchronization, scoring, notifications, links, privacy, operations, and repository layout.

**How to use this document:** it is a golden guide, not a build checklist. Follow it so new work fits the same model. The current product scores private **Steps** Fights; the approved activity pipeline also retains private merged daily history and workout summaries. Do not build Apple Health Active Minutes or Workout Count Fights, payments, or a broader website until the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) says so. The direct WHOOP connection (raw data pull) was approved on 18 Oct 2026; WHOOP-based Fights and other WHOOP UI still wait for the backlog. The [direct Strava connection](#direct-strava), with Fights that count Strava for up to 10 testers and Apple Health distance Fights for everyone, was approved on 20 Oct 2026 and built on 21 Oct 2026. Production scoring stays Steps only until that code deploys, and production keeps Strava off until Strava approves.

This is a reference, not a requirement to build everything at once. Sections 1-9 contain the product and architecture decisions; the later sections explain how those decisions can be implemented safely when their phase arrives.

The product language is fixed in [`CONTEXT.md`](../CONTEXT.md). The current SwiftUI app is a design-accurate mock with fixtures; this document describes the production system that replaces those fixtures.

## 1. Architecture decisions

These are the recommended calls that will still look sensible in a year:

1. **Use one modular monorepo.** Keep the existing iOS project where it is for now; add `web/`, `supabase/`, and `contracts/` without a disruptive move.
2. **Use Supabase in US East for data infrastructure.** Use Postgres, Auth, Queues, Cron, and Storage. Production is the main hosted project; staging is a persistent Supabase branch; local development uses the CLI stack. Do not use Supabase Edge Functions.
3. **Use one Next.js Node.js project for the website and backend.** The visible website is marketing, legal, authentication, invitation fallback, and download pages. Route Handlers provide the iOS API, provider webhooks, and queue workers; there is no web version of the native product.
4. **Keep application database access behind the backend.** Swift uses Supabase for Auth and the FitFight API for all database reads and writes. The backend owns stable contracts, validation, authorization, and queries; clients never decide scores, ranks, state transitions, or final results.
5. **Start with Apple Health as the iOS data gateway.** It already aggregates Apple Watch, iPhone, WHOOP, Garmin, Strava, and many other apps when users enable those connections.
6. **Put provider behavior behind adapters while keeping available provenance visible.** Provider-specific APIs do not enter scoring logic. Every score identifies its selected provider; originating app/device detail is shown only when FitFight deliberately collects and can support that provenance. The aggregate-only Apple Health MVP labels the source as Apple Health and does not infer an underlying device.
7. **Synchronize the approved activity history after one clear Collection consent.** Query exact active/ending Fight windows and cumulative checkpoints for scoring. Import accessible Apple-merged daily Steps for personal history, and keep a legacy Steps mirror for installed clients. Since 14 Oct 2026 the native app uploads no other activity type, workout summary, or individual sample; the server still accepts them from older builds.
8. **Make data sharing part of Fight acceptance.** Accepting a Fight authorizes its relevant stored Metric and selected Data source to produce a derived score visible to the other members; it does not require a second granular health-permission flow.
9. **Use one scoring Data source per member, per Metric, per Fight.** Do not add Apple Health steps to Garmin steps or a WHOOP workout to its Strava copy. Show the chosen source so everyone understands the comparison.
10. **Keep one authoritative representation per calculation.** Apple's merged Fight-window Steps total and same-revision checkpoints determine scores and charts. Apple-merged daily totals determine personal activity; workout summaries determine workout counts and duration. Keep local per-type anchors and upload explicit sample and workout deletion IDs for correction. Retain limited sample source metadata privately. Do not upload per-source statistics or GPS routes.
11. **Use durable jobs and idempotent processing.** Webhooks are hints, delivery can repeat or arrive out of order, and provider data can be edited or deleted.
12. **Compose each Fight from Measure, Score, and Result while shipping Steps first.** Add a Measure or Score operation once instead of creating a new type for every combination. The server exposes only reviewed combinations, not arbitrary formulas. Numeric Metrics still share canonical Observation storage; Activities later share a separate generic activity model. See [`fight-rules.md`](fight-rules.md).
13. **Keep stakes informational in v1.** FitFight records the agreed outcome but does not hold funds, operate a wallet, or automatically pay winners until legal, payments, and App Store review are complete.
14. **Use Universal Links as the one link system.** The same HTTPS URL opens the exact native screen when installed and a useful Next.js page when it is not.
15. **Treat data freshness as product data.** Every score carries its source, last successful sync, completeness state, and revision.
16. **Open-source the monorepo under Apache-2.0.** Keep the FitFight name, logo, App Store identity, infrastructure, secrets, and User data outside that license or protected separately.
17. **Do not start with microservices, Kafka, GraphQL, or a separate data warehouse.** A modular Next.js/Postgres system with a durable queue is enough for the next 6-12 months and leaves clean extraction seams.

## 2. Product and system boundaries

FitFight needs to answer two questions reliably:

> For each accepted member of this Fight, what qualifying activity occurred inside the agreed Fight window, and what result follows from the agreed rules?

> Outside a Fight, what activity history is useful to the User for progress, a future feed, and fair Goal recommendations?

FitFight still does **not** need to become a general health warehouse. It stores the minimum authoritative aggregates for explicitly supported product Metrics (Steps first) and avoids raw records, unrelated biometrics, and provider payloads that no shipped FitFight feature uses.

The system has six logical areas:

```mermaid
flowchart LR
    Sources[Wearables, provider apps, Apple Health, direct APIs]
    Ingest[Provider adapters and ingestion]
    Facts[Canonical observations]
    Score[Versioned scoring and outcomes]
    API[Public RLS views and Next.js API]
    Clients[iOS app and Next.js website]

    Sources --> Ingest
    Ingest --> Facts
    Facts --> Score
    Score --> API
    API --> Clients
    Clients -->|reviewed public reads| API
    Clients -->|small aggregate sync and commands| Ingest
```

### Sources of truth

| Concern                                          | Authority                                                                                     |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| User identity and sessions                       | Supabase Auth                                                                                 |
| Profiles, friendships, Fights, membership, rules | Postgres                                                                                      |
| Provider authorization                           | The provider plus FitFight's encrypted connection record                                      |
| Raw activity                                     | `private.activity_raw` retains supported individual samples, merged totals, workout summaries, and explicit deletion events |
| Canonical aggregates                             | Postgres after adapter validation                                                             |
| Live scores and ranks                            | Server scoring engine                                                                         |
| Final result                                     | Versioned server outcome transaction                                                          |
| UI state                                         | Server read model; local state is only a cache or draft                                       |
| Notification delivery                            | Server outbox plus APNs delivery state                                                        |

## 3. Deployment and repository shape

### Keep one repository

Use the existing public repository as a modular monorepo:

```text
FitFight/                       existing native SwiftUI app
FitFight.xcodeproj/             existing Xcode project
web/                            Next.js App Router website
    app/api/                      iOS API, callbacks, webhooks, workers
    lib/                          shared domain, validation, and scoring modules
        supabase/                   Supabase clients and Postgres connection
            queries/                  all Supabase data-access queries, split by domain
supabase/
    migrations/                   reviewed schema and RLS migrations
    tests/                        pgTAP RLS and database tests
contracts/
    openapi.yaml                  versioned client/server contract
    schemas/                      shared JSON schemas and event envelopes
docs/
    system-design.md              this document
```

Do not move the iOS files merely to create an aesthetically perfect `apps/ios` folder; that would create Xcode and CI churn without product value. A later move is harmless once the backend and web layouts have stabilized.

One repository is the right call because a Fight schema, invitation route, scoring rule, privacy copy, and iOS/web presentation often change together. Pull requests can validate the whole contract atomically. Split repositories only when separate teams require independent permissions or release ownership, not because there are multiple deployables.

### Deployables

| Deployable                  | Platform                               | Trigger                               |
| --------------------------- | -------------------------------------- | ------------------------------------- |
| iOS app                     | GitHub Actions `macos-26` → TestFlight | Existing app push flow                |
| Next.js website and backend | Vercel, Node.js runtime                | Changes under `web/`                  |
| Database                    | Supabase migrations                    | Explicit CI deployment by environment |
| Scheduled jobs              | Supabase Cron                          | Migration-managed schedules           |

The repo remains public. Publishable Supabase keys and project URLs may be client configuration, but provider secrets, the Supabase secret/service key, APNs `.p8`, OAuth client secrets, database credentials, and encryption keys must stay in GitHub/Vercel/Supabase secret stores.

### Open-source posture

Keep the iOS, web, backend Route Handlers/modules, migrations, contracts, and documentation public. Database rows, production logs, secrets, provider credentials, and user media are infrastructure/data and are never committed.

A public GitHub repository is not legally open source until it has a license. The approved setup is:

- Apache-2.0 for code
- `CONTRIBUTING.md` with the local test and pull-request flow
- `SECURITY.md` with private vulnerability reporting
- A Code of Conduct and lightweight contributor sign-off/DCO
- A trademark notice reserving the FitFight name, logo, and App Store identity

Publishing the schema and RLS policies is acceptable: security must come from authentication, grants, RLS, encryption, and secret management, not from hiding the source. Apache-2.0 permits use, modification, redistribution, and commercial forks while preserving notices and providing an explicit patent grant. A separate trademark notice reserves the FitFight name, logo, App Store listing, and hosted service identity.

### Environments

Use one local stack, one persistent staging branch, and one production project:

- **Local**: `supabase start` runs Postgres, Auth, and Storage locally. It is not a hosted Supabase environment and costs nothing.
- **Staging**: GitHub branch `develop` for the hosted database and site. TestFlight binaries are cut from GitHub `preview`. A long-lived persistent branch of the production Supabase project, also named `develop`, with fake/test Users, stable branch credentials, staging OAuth callbacks, and staging secrets.
- **Production**: GitHub branch `main`. The main Supabase project in **US East (North Virginia)** with real Users, production OAuth callbacks, and production secrets.

The persistent branch is still a fully isolated Supabase instance: it has its own project URL, publishable key, secret key, database, Auth users, Storage, secrets, and provider callback URLs. Production data is never copied into it. The branch remains attached to the production project for management, GitHub integration, and schema promotion.

Connect Supabase Branching to GitHub. Migrations, seed data, and non-secret Auth/API settings live in `supabase/` and `config.toml`; branch-specific secrets are injected separately and never copied automatically. Required GitHub checks must pass before a migration reaches production. Temporary preview branches may later test migrations and seeded data per pull request, but Apple/Google authentication and TestFlight use the persistent `develop` branch so callback URLs stay stable ([Supabase Branching](https://supabase.com/docs/guides/deployment/branching), [branch configuration](https://supabase.com/docs/guides/deployment/branching/configuration), [GitHub integration](https://supabase.com/docs/guides/deployment/branching/github-integration)).

Branching reduces dashboard/configuration duplication but does not share Users, keys, secrets, or OAuth callback registrations. Production Auth/API configuration is promoted explicitly and reviewed because the GitHub production deployment ignores those settings by default. Persistent and preview branches also incur their own compute/usage charges ([Supabase branch usage](https://supabase.com/docs/guides/platform/manage-your-usage/branching)).

Environment selection is ordinary configuration:

- iOS gets a project URL and **publishable** key from compile-time build configuration generated by CI. TestFlight always uses staging; the App Store flow uses production.
- Vercel stores separate variables for Preview and Production deployments.
- Next.js Route Handlers receive the correct Supabase URL and server credentials from Vercel environment variables.
- GitHub environments hold branch/production deployment credentials and require different jobs/secrets.

Staging and production builds share the same app and bundle ID, so they cannot be installed side by side. Each uploaded binary has a fixed environment and a distinct build number; a staging binary is never promoted to the App Store as if it had become production.

Never point a preview deployment at the production database. US hosting does not remove privacy obligations for Users elsewhere; it is a deliberate hosting decision, not a compliance claim.

Before real users, use a paid Supabase plan with daily backups. Enable point-in-time recovery when losing a day of Fight state or outcome records would be unacceptable; Supabase database backups do not restore deleted Storage objects, so media requires a separate retention/backup plan ([Supabase backups](https://supabase.com/docs/guides/platform/backups)).

## 4. Domain model and Fight lifecycle

### Fight state machine

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> inviting: creator sends invites
    draft --> live: creator starts now
    draft --> scheduled: future start chosen
    inviting --> live: creator starts now
    inviting --> scheduled: future start chosen
    inviting --> cancelled
    scheduled --> live: starts_at reached
    scheduled --> cancelled
    live --> awaiting_final_sync: ends_at reached
    awaiting_final_sync --> final: all complete or grace expires
    final --> [*]
```

Recommended states:

- `draft`: creator can change anything; invisible to invitees.
- `inviting`: pre-start invites exist. Invitees may accept or decline, choose a Data source, and set a Personal target; the creator does not need to wait for every answer.
- `scheduled`: the Fight has a future start. Rules, the common window, and already accepted members' targets/sources are locked; pending invites remain valid.
- `live`: observations inside the window affect projections. Pending invitees may still accept and receive full-window credit from accessible history; new invitations cannot be created after the Fight starts.
- `awaiting_final_sync`: activity window is closed, but late provider processing and HealthKit aggregate synchronization are allowed during a disclosed grace period.
- `final`: scores and outcomes are immutable except through an audited dispute correction.
- `cancelled`: terminal, with a reason and actor.

A Fight member has a separate state: `invited`, `accepted`, `deferred`, `declined`, `withdrawn`, or `disqualified`. Do not overload the Fight state with membership state.

All members of one Fight use the same `starts_at` and `ends_at`, including a member who accepts late. Different clocks would make standings, daily goals, notifications, and outcomes unnecessarily ambiguous. Personal targets provide accessibility for different fitness levels; different windows do not.

The creator may start immediately without waiting for invitees or schedule a future start. The creator is the initial accepted member. Pre-start invitations remain pending through `scheduled` and `live`, expire at `ends_at`, and do not reveal standings before acceptance. A late member who joins the current round accepts the original rules, selects a source and target once, and is scored over the entire Fight window from accessible historical and new data. On a **recurring** Fight, late means a later calendar day than the start day in the Fight time zone. That person may join this round or join as `deferred`: they are visible on this Fight, they are not scored until the next window, and the next window copies them in as `accepted`. Joining later on the start day is not late. Everyone is notified when the lineup changes. Non-recurring Fights have no next window, so late joiners only have the current round.

Starting before every invitee answers means every accepted member agrees that the disclosed pending invitees may still join before `ends_at`. When one does, the server atomically adds them and recomputes every lineup-dependent projection for all members, including ranks, Proportional shares, and the informational pot or obligations. The immutable per-person Stake and Result rule do not change; only the result of applying them to the newly accepted lineup does. No undisclosed person can be invited after the Fight starts.

### Rules, targets, and locking

Fight-level terms become immutable when the first invite is accepted or the Fight becomes `scheduled`/`live`, whichever happens first:

- Every Measure, Score rule, required Objective and its combination, Result rule, their versions, and all of their values
- Fight start and end instants
- Fight time zone
- Stake and currency/action text
- Goal policy and shared/default target
- Final synchronization grace period
- Tie-breaking rule

An accepted member's Personal target and scoring Data source may change only before the Fight becomes `scheduled` or `live`. A pending invitee who accepts after that lock chooses both as part of acceptance and they become immutable immediately. Every accepted target and source is visible to the group.

After the lock, no creator can change another member's target and no member can lower their own target. If an injury or difficult week begins after the Fight starts, the member can continue, withdraw under the disclosed rule, or choose a recovery target in the next Fight. A future adaptive Fight may change targets only if its adaptation formula was part of the rules everyone accepted; v1 has no hidden or mid-Fight goal adjustment.

If Fight-level terms need to change after an acceptance, cancel and create another Fight. Silent changes after acceptance destroy trust.

### Shared and Personal targets

The creator selects one Goal policy:

- **Shared target**: the creator proposes one target and every member competes against it.
- **Personal targets**: the creator may provide a default, but each invitee chooses their own target before their membership locks.
- **Recommended personal targets**: FitFight privately proposes Easy, Steady, and Hard targets from that User's activity history; the User selects or overrides one.

The creator sets only the policy and any shared/default value. They never choose another person's final Personal target. A member who needs a lighter week can choose Easy or a custom lower target without disclosing an injury or medical reason. The purpose is to keep everyone moving, not to force identical physical output.

The Fight also fixes one Result rule:

- **Highest**: the largest Score wins.
- **Proportional**: the outcome is divided according to each member's share of the Score when the Measure and Score combination permits proportional comparison.
- **Reach**: each member succeeds by reaching the stated Score using their accepted shared or Personal target; FitFight does not rank percentage-of-target by default because an artificially low target would be easy to game.

Personal targets affect the result only in Hit Your Goal. Highest Score and Proportional require shared qualification thresholds so member Scores remain comparable.

Start recommendations with a deterministic, explainable baseline rather than machine learning. Use a versioned rolling-history algorithm with enough valid days, produce three bands, and let the User override it. Store the algorithm version and lookback window so a recommendation can be reproduced, but keep the private baseline hidden from other members. Machine learning is only worth considering after FitFight has enough consented history and can show that it improves recommendations.

### Time

Store timestamps as UTC instants. When the creator creates a Fight, automatically capture their current IANA time zone and store it as the immutable Fight time zone. Do not make them configure it manually in v1; show it in the summary before invitations are accepted. Every Fight day uses that zone, including daylight-saving transitions. Never use each participant's current device time zone to construct the same leaderboard.

Use a half-open Fight window: `[starts_at, ends_at)`. An event exactly at `ends_at` belongs to the next period, not this Fight. The server clock decides state transitions; the phone clock is never authoritative.

## 5. Access control for v1

Do not build a staff-role system now. V1 has only:

- **Authenticated User**: normal product access, constrained by ownership and Fight membership.
- **Backend service**: provider synchronization, scoring, finalization, and notification work. Its secret credentials never reach a client.

Fight owner is a relationship to one Fight, not a platform role. The creator can invite before start, choose an immediate or scheduled start, and cancel before start, but cannot inspect another member's private activity history or Provider connection.

### Minimal permission matrix

| Resource or action                                 |               Self/owner |      Accepted Fight member |             Unrelated User |        Backend service |
| -------------------------------------------------- | -----------------------: | -------------------------: | -------------------------: | ---------------------: |
| Own profile, preferences, connections, history     |                   Manage | Public profile subset only | Public profile subset only |  Process when required |
| Raw provider payloads and observations             | Export where terms allow |                         No |                         No |           Process only |
| Fight rules, lineup, targets, score, source labels |                     Read |            Same Fight only |                         No | Compute and transition |
| Create or cancel a pre-start Fight                 |               If creator |                         No |                         No |     Enforce transition |
| Accept/decline and set own target/source           |                     Self |                         No |                         No |   Validate and persist |
| Finalize a Fight                                   |                       No |                         No |                         No |                    Yes |

Do not create blocking, support, or moderator models in v1. Blocking/reporting arrives only with social posting or messaging; staff tooling gets narrowly scoped backend access and audit logs rather than a generic “admin can read everything” permission.

### Supabase enforcement

- Use Supabase Auth for identity and JWT sessions.
- Keep authorization data out of user-editable `user_metadata`. Supabase explicitly warns that user metadata is unsafe for authorization.
- Enable RLS and explicit grants on every exposed table. Supabase notes that grants determine whether a role can reach a table and RLS determines which rows; both are required ([Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)).
- Use `security_invoker = true` for any exposed Postgres view.
- Put privileged `security definer` functions and token tables in an unexposed private schema.
- Test every RLS policy as the owner, another Fight member, a stranger, and an unauthenticated request in the same migration.
- The Supabase service/secret key bypasses RLS and must never enter iOS, browser JavaScript, logs, or this repository.

Swift uses the Supabase SDK directly for Auth, reviewed reads such as profiles, friendships, invitations, Fight lists/details, shared scores, source labels, and freshness, and a small whitelist of self-only profile/preference writes. RLS, not the schema name, decides which rows a signed-in User can see or change. Sensitive history and domain commands go through Next.js; the app never receives access to `private`.

## 6. Authentication and identity

### Recommended sign-in methods

- **Native Sign in with Apple** as the primary iOS experience.
- **Google sign-in** on iOS and web.
- **Email magic link/OTP** as a passwordless fallback and recovery path.
- **Sign in with Apple on the web** when authenticated web pages launch, so an Apple-created User can remain the same User on both clients.

Native and web clients use the same Supabase Auth environment and therefore the same User ID within that environment. Staging-branch and production Auth users remain intentionally isolated. Supabase supports Apple sign-in on web and native Apple platforms ([Supabase Apple Auth](https://supabase.com/docs/guides/auth/social-login/auth-apple)). Capture Apple's supplied name on the first native sign-in because it may not be returned later. The web Apple OAuth secret must be rotated every six months; track this as an automated operational alert, not someone's memory.

Use Supabase's current asymmetric JWT signing keys and new API keys. New projects use asymmetric signing by default, which allows `getClaims()` to validate User JWTs locally against cached public JWKS keys instead of calling the Auth server on every request. This is likely the faster authentication path Marc was remembering. Protect Next.js pages and backend requests with verified claims; never trust `getSession()` alone on a server ([Supabase server-side Auth](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [Supabase signing keys](https://supabase.com/docs/guides/auth/signing-keys)).

Use `sb_publishable_...` keys in iOS and browser clients and `sb_secret_...` keys only in trusted backend environments. Supabase is deprecating the legacy JWT-based `anon` and `service_role` keys by the end of 2026 ([Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)). A publishable key identifies the app; the signed-in User's JWT determines the RLS identity.

Never use email as the domain primary key. Apple private relay addresses can change behavior, and one person may link multiple login identities. Store `auth.users.id` as the stable User ID and keep display identity in `profiles`.

Do not allow anonymous users into real Fights. A local demo may use fixtures, but accepting an invite, granting health access, or agreeing to a Stake requires a durable authenticated identity.

### Sessions

- Store native refresh credentials only in the iOS Keychain.
- Use secure, HTTP-only cookies through Supabase's supported Next.js SSR flow on the website.
- Use short access-token lifetimes appropriate to the product and rotate refresh tokens.
- Re-authenticate before User deletion, provider export, connection replacement, or other sensitive operations.
- Revoking or deleting a User must terminate sessions before deletion; deleting an auth user alone is not an immediate guarantee that every already-issued token is dead.

## 7. Collection consent and Fight acceptance

“Permission” still has separate layers, but the User should experience only one connection flow and one Fight acceptance flow:

| Layer              | Example                                                                   | Controlled by                  |
| ------------------ | ------------------------------------------------------------------------- | ------------------------------ |
| OS permission      | Read steps from Apple Health                                              | iOS Settings / Health app      |
| Provider scope     | WHOOP `read:workout`                                                      | Provider OAuth consent         |
| Collection consent | Import supported history and keep synchronizing                           | FitFight connection flow       |
| Fight acceptance   | Use the selected source for this Fight and share the derived score/source | FitFight acceptance flow       |
| Visibility         | Show only totals to the other three members                               | FitFight authorization and RLS |

### Connect once, synchronize approved activity

When a User connects Apple Health, FitFight asks for ongoing Collection consent.
Once accepted, the approved collector:

- Queries Apple-merged cumulative Steps for each live or awaiting-final-sync Fight window and its same-revision chart checkpoints.
- Imports accessible merged daily Steps history once, then rereads from 7 days before the last acknowledged upload. Finished days stopped changing within 6 days of midnight in staging Fight data (14 Oct 2026).
- Uploads no other activity type, workout summary, or individual sample (14 Oct 2026). Older builds may still send them.
- Retries acknowledged pages on failure; a server intake acknowledgement advances the local checkpoint even when processing remains pending.
- Stops future collection when access or Collection consent is revoked. Already uploaded data is removed through account deletion.

Apple can restrict HealthKit history access. FitFight uses only what Apple makes
readable and cannot infer denial from an empty query. Exact Fight scores remain
separate from personal daily history. Provider terms can also limit retention.

### Accepting a Fight

Accepting a Fight does not ask the User to re-grant each individual health field. It records that the User agrees to:

- The Fight rules and common Fight window
- Their selected scoring Data source
- Their Personal target, when applicable
- Use of relevant already-collected and newly synchronized data inside the Fight window
- Sharing their derived score, selected target, provider/source label, and freshness with the named Fight members

Acceptance may occur before or during `live`. A late member is scored from the common `starts_at`, not from `accepted_at`; FitFight asks Apple for the merged aggregate over the accessible common Fight window. If the source cannot provide complete history, the member remains eligible but is visibly incomplete.

If the required source is disconnected or the Metric was never authorized, acceptance contains one clear “Connect Steps” prerequisite. Otherwise it is a normal Fight acceptance, not another privacy questionnaire.

The acceptance screen can say:

> Join Maya, Leo, and Sam from 25-31 Aug using Steps from Apple Health. They will see your target, score, source, and sync freshness, not your full activity history. FitFight may process late updates until 1 Sep to finalize the result.

The consent record belongs on `fight_members`: acceptance copy version, source, target, accepted time, and sharing terms. A separate per-Fight health-data-grant object is unnecessary.

### Revocation

Disconnecting a provider or revoking Collection consent stops future ingestion and applies that provider's deletion/retention policy. A live Fight visibly marks the source incomplete and applies the disclosed withdrawal/incomplete-data rule. Completed history can remain only where the User's consent, applicable law, and provider terms allow it.

## 8. Provider strategy: hardware, apps, and cloud APIs

### Provider categories

1. **On-device health hubs**: Apple Health/HealthKit now; Health Connect if Android is built.
2. **Cloud fitness platforms**: WHOOP, Strava, Fitbit, Garmin, Oura, Polar, COROS.
3. **Hardware through a companion app**: Apple Watch, WHOOP band, Garmin watch, smart scale, bike computer.
4. **Direct hardware/Bluetooth**: only later for a device whose data cannot reach a supported hub or API.
5. **Manual/user-submitted evidence**: photos, videos, manual values; always labeled and never silently treated as verified sensor data.

Provider **behavior** must not leak into the scoring engine, but provider **identity** is first-class product data. The core model keeps a Data source reference with provider, connection route, attribution, and verification state. Originating app/device detail is attached only for an integration that deliberately collects reliable provenance. The leaderboard, Fight detail, personal history, and future feed may eventually show labels such as:

- Apple Watch via Apple Health
- Garmin via Apple Health
- WHOOP direct
- Strava activity
- Manual / unverified

This is necessary for fairness: two providers can report different values for similar activity. It also gives shared feed activities honest provenance. The v1 Steps source is simply **Apple Health**; FitFight does not collect enough detail to claim that its merged total came from Apple Watch, Garmin, or another contributor. Any future raw health detail remains private unless the User deliberately shares a specific activity.

Every provider still implements the same adapter contract:

```text
connect / disconnect
capabilities(metric)
backfill(earliestAllowed, checkpoint)
fetchChanges(checkpoint)
normalize(providerRecord) -> canonical observations
handleDeletion(providerRecordID)
freshness()
retentionPolicy()
attribution()
```

### Recommended order

| Source                          | What it can contribute                                                                     |                                                 Server sync without FitFight open? | Initial decision                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------: | --------------------------------------------------- |
| Apple Health / HealthKit        | Merged Steps aggregate first; later approved workout metrics may add justified provenance  | Sometimes via background delivery; final certainty still requires device execution | **Build first**                                     |
| iPhone / Apple Watch            | Native HealthKit activity                                                                  |                                                          Same HealthKit constraint | **Supported through HealthKit**                     |
| WHOOP app/band → Apple Health   | Workouts, active energy, heart rate, sleep, optional steps                                 |                                       Depends on WHOOP/iOS sync reaching HealthKit | **Supported through HealthKit first**               |
| Garmin app/watch → Apple Health | Steps and workouts among other types                                                       |                 Garmin states its app must be foregrounded to send to Apple Health | **Supported with freshness warning**                |
| Strava app → Apple Health       | Recorded activity type, time, distance, calories                                           |                                              Depends on Strava's sync to HealthKit | **Use HealthKit copy where valid**                  |
| Direct WHOOP API                | Workouts, cycles/strain, recovery, sleep; current API does not provide a general step feed |                              Yes, via refresh tokens, webhooks, and reconciliation | **Second-wave candidate after approval**            |
| Direct Strava API               | Recorded activities, not general daily step totals                                         |                                               Yes, via refresh tokens and webhooks | **Built 21 Oct 2026: 10 testers, then review**      |
| Health Connect                  | Android steps, exercise, intensity and other approved records                              |                                   Background read can be requested where supported | **Adapter seam now; build with Android**            |
| Direct Bluetooth hardware       | Device-specific                                                                            |                                   Only while supported device/app execution allows | **Do not build in v1**                              |

Apple Health is a hub, not a guarantee that every manufacturer's cloud is current. WHOOP can export workouts and optional steps to Apple Health, while Garmin documents that Garmin Connect must be open in the foreground to transfer data to Apple Health ([WHOOP Apple Health](https://support.whoop.com/s/article/Apple-Health-Integration?language=en_US), [Garmin Apple Health](https://support.garmin.com/en-AU/?faq=lK5FPB9iPF5PXFkIpFlFPA)). FitFight must show freshness rather than claim “automatic” without qualification.

Apple Health also lets users prioritize multiple sources. FitFight uses the default merged HealthKit cumulative statistic as the v1 Steps total and never naïvely sums raw sources. It queries each exact Fight interval directly; merged daily buckets may accompany the request for charts but never replace that interval total. The collector uses per-type anchored queries to send individual samples and explicit deletions. It does not use `separateBySource` to construct scores; selected source and device fields are retained as private provenance. The UI therefore says **Apple Health**, not “Apple Watch” or another contributing device ([Apple Health sources](https://support.apple.com/en-lamr/108779)).

### Direct WHOOP

WHOOP uses OAuth 2.0 and granular scopes such as `read:workout`, `read:cycles`, `read:recovery`, and `read:sleep`; request only scopes needed for a selected Metric ([WHOOP API](https://developer.whoop.com/api/)). WHOOP webhooks signal workout, sleep, and recovery updates; verify the HMAC signature and then fetch the authoritative object ([WHOOP webhooks](https://developer.whoop.com/docs/developing/webhooks/)).

WHOOP's terms permit exposing data to other users only with explicit opt-in and prohibit permanent copies/caches beyond allowed terms. Before launch, obtain WHOOP app approval and written confirmation that FitFight may compute and display the proposed per-Fight derived score to the named, consenting participants ([WHOOP API terms](https://developer.whoop.com/api-terms-of-use/)).

### Direct Strava

Strava has OAuth refresh tokens, activity webhooks, and strict rate limits, so a technical integration is straightforward. The product permission is not. Strava's 2026 API Policy says Strava data is displayable only to the authenticated Strava user (§2.3), limits cache retention to seven days (§6.2), and requires deletion after revocation (§7.4); this conflicts with a shared leaderboard and permanent Fight history ([Strava API Policy](https://www.strava.com/legal/api_policy), [Strava webhooks](https://developers.strava.com/docs/webhooks/), [Strava rate limits](https://developers.strava.com/docs/rate-limits/)). Its one opening is §6.1, which limits display to the athlete's own data "unless your Developer Application has an athlete capacity of 9,999 or less".

**Decision, 20 Oct 2026.** Marc chose to build first and then ask. The direct Strava connection is approved: a raw pull of the connected athlete's Strava data, Fights that count Strava, per-Fight sharing behind a code switch, 10 testers on staging, then Strava's Developer Program review. On 21 Oct 2026 he chose to keep every Strava row. How it works: [backend](backend.md#strava).

The review path:

- **Consent is not assumed to be enough.** Each member's Fight total reaches the Fight's joined members only after that member taps **Share and start** or **Share and join** under a sentence that says what is shown and to whom (§5.13). **Stop sharing** withdraws it. Strava Fights are invite-only by username, with no code, link or public listing.
- **One switch.** `friendDisplay` in `web/lib/strava/strava-settings.ts` shows each member only their own Strava numbers. It is on for staging testers and off on production. Other members' Strava numbers leave the server only through the Fight snapshot, so the switch works on every app version.
- **Production stays off** (`connect: "off"`, `friendDisplay: false`) until Strava approves and an App Store version describes Strava in its review notes and App Privacy.
- **The review text says what FitFight stores and keeps**, including that it keeps copied rows while the account exists, which differs from §6.2, §5.5 and §7.4. If Strava refuses, the switch goes off the same day; any deletion Strava then requires waits for Marc's decision.
- **Attribution** follows Strava's brand rules ("Powered by Strava", "View on Strava", the official Connect button, never the Strava logo as an app icon) and Garmin's (a text line wherever a total includes Garmin data).
- **No AI, analytics, advertising or charging** involves Strava data (§5.3). Agents never read it.
- **Apple Health stays separate.** Activity that Strava writes into Apple Health counts in Apple Health Fights only through Apple's merged totals. FitFight does not infer or claim Strava provenance for it, and no Fight ranks Strava values against Apple Health values.

### Provider launch gate

No provider adapter moves to production until it has:

- Approved application/client and production capacity
- Minimal OAuth/OS scopes
- Documented allowed social display and derived use
- Retention, cache, revocation, and deletion rules encoded as policy
- Signed and replay-protected webhooks where supported
- Rate-limit budgeting and exponential backoff
- Fixture payloads and contract tests
- Attribution and trademark-compliant UI
- User-facing consent and disconnect flow
- Incident contact and kill switch

## 9. Steps first; compose Fight rules

Provider payloads must be normalized before scoring. Do not calculate one Fight from WHOOP fields, another from Strava fields, and another from HealthKit UI totals with subtly different semantics. Numeric Metrics share a generic canonical Observation model; do not create one table per Metric. **Recorded exception (21 Oct 2026):** Strava data lives in its own `private.strava_records` and `private.strava_activities`, not in `private.activity_raw` or `activity_metrics`. A Strava Fight scores whole activities with Strava's own fields (sport type, manual, flagged, visibility, best efforts), its rows fall under Strava's terms and its review, and agents must never read them; keeping them apart keeps every Strava rule to one set of tables. It is one table per provider, not per Metric.

A Fight rule has three independent, readable parts:

- **Measure**: Steps, distance, active minutes, workouts, or another supported activity value
- **Score**: total, average per day, days reaching a value, or another reviewed calculation
- **Result**: highest wins, last loses, reach a value, ranking zones, or proportional sharing

For the multiple-objective design, a Fight may use several named Measures and Scores under one Result. Each **Objective** is a condition on a Score, and a goal succeeds only when **all required Objectives pass** for the stated member or group. Extra progress on one never compensates for another. This extends the composition model; the live product remains Steps-only.

This avoids a separate `daily_steps`, `daily_distance`, `average_daily_steps`, and `average_daily_distance` implementation. It also avoids an arbitrary formula language: the server owns a compatibility list of approved Measure and Score combinations.

[`fight-rules.md`](fight-rules.md) is the detailed specification, with every worked example, the 8,000-plus-12,000 case, workout-gaming limits, invariants, and a draft Zod shape.

### Production scope

Only **Steps × Total × Highest** is production scope now. It sums accepted Steps inside the Fight window from one explicitly selected Apple Health Data source. Other Measures, Score rules, and Result rules remain future product decisions.

Do not equate Apple Exercise Minutes, WHOOP Strain, Strava Relative Effort, and workout duration. They are different products. If FitFight later offers them, each receives a separately named, provider-constrained definition.

### Workout rules

A Workout Count type must state which workouts count. At minimum it needs the allowed Activity types, minimum active minutes, whether manual workouts count, how overlapping/duplicate workouts are handled, whether adjacent fragments are merged, and any maximum counted per day.

A two-minute workout does not count when the type says `minimumMinutes: 20`. Merging adjacent fragments makes it harder to turn one workout into several. A Workout Days type with a maximum of one successful day per calendar day removes the incentive to split sessions further.

These rules reduce casual gaming but cannot prove that someone exercised. A person can still deliberately create a fake 20-minute workout. Keep source and verification visible, and do not market consumer fitness data as cheat-proof.

### Steps and source precision

A Steps Data source can eventually be:

- A direct provider feed
- An Apple Health aggregate, using HealthKit's aggregation/deduplication semantics
- A specific source inside Apple Health, such as Garmin or Apple Watch, when the Metric definition and HealthKit query support that filter

For v1, the selected source is **Apple Health aggregate**. It is not presented as if it were “Apple Watch,” and FitFight does not collect contributing-source labels in the aggregate-only MVP. Never add every raw HealthKit source together. The precise interval query, time-boundary behavior, manual-step policy, and late corrections belong in the first Metric specification before implementation.

Future running, swimming, volleyball, and similar records are **Activities**, not new Metric tables. Add one generic `activities` model for session identity/type/window/provenance when the first workout feature is approved; associated numeric distance, duration, or energy uses generic Metric storage.

### Invariants

- Each Measure references exactly one Metric definition version. Current production Fights have one Steps Measure.
- A Fight has one Result rule over immutable validated Measures, Score rules, and, for a goal, required Objectives. Current production uses one Measure and one Score; the multiple-objective design combines its Objectives with `all`.
- A Fight member has at most one active Data source per Measure. Objectives sharing that Measure share its selected source and qualified evidence.
- Every Observation has event time, received time, source, external identity, revision, and provenance.
- The same provider record revision is idempotent.
- A provider deletion retracts the corresponding Observation and triggers recomputation.
- Scores are deterministic for the same observations, rules, and engine version.
- A Score exposes its unit and explanation; the UI never presents successful days as if they were raw steps.
- Daily averages divide by every scheduled Fight day, not only days with recorded activity.
- Incomplete data is represented separately from zero activity.
- Projection rows can change; Final result rows cannot change without an audited correction.
- Other members never receive raw observations.

## 10. Data pipeline

### These are modules, not separate servers

The diagram below is logical. It does not mean FitFight needs a fleet of microservices:

- **SwiftUI is the native client.** It uses Supabase Swift directly for Auth and the versioned FitFight backend for every application database read and write. It asks HealthKit for exact-window Steps and merged daily Steps, and sends one Fight request plus acknowledged daily Steps pages to Next.js. It does not use TUS, hold provider secrets, consume queues, normalize cloud-provider payloads, or finalize Fights.
- **Next.js is the only TypeScript backend and the website.** Node.js Route Handlers expose the iOS application API, receive OAuth callbacks and webhooks, and run bounded worker batches. Marketing/legal/auth pages live in the same project; native product screens do not.
- **Supabase Postgres is the database**, with backend-accessible `public` product models and unexposed `private` health/integration data.
- **Normalizer and Scoring engine are ordinary backend TypeScript modules**, imported by Next.js workers. Their names describe responsibilities, not machines.
- **Supabase Queues is internal backend plumbing.** Swift never needs its JavaScript SDK. A protected Next.js worker Route Handler pulls jobs using server credentials.
- **Supabase Edge Functions are not part of the architecture.**

There is no always-on application server initially. Vercel invokes Next.js Route Handlers on demand; Supabase Cron invokes a protected queue-worker endpoint periodically. If volume later requires a continuously running worker, move the same TypeScript consumer to a managed Node runtime without changing the iOS read paths, API contract, or Postgres model.

```mermaid
sequenceDiagram
    participant P as Provider or HealthKit
    participant I as Next.js ingestion API
    participant Q as Durable queue
    participant N as Normalizer
    participant S as Scoring engine
    participant DB as Postgres
    participant C as Client

    P->>I: merged HealthKit aggregate or signed webhook
    I->>I: authenticate and validate
    I->>DB: persist validated HealthKit aggregate
    I->>Q: enqueue fetch/normalize job
    Q->>N: deliver job
    N->>P: fetch authoritative changes when needed
    N->>DB: upsert/retract canonical observations
    N->>Q: enqueue affected Fight recalculations
    Q->>S: score affected member/day/Fight
    S->>DB: transactionally update aggregates and projections
    DB-->>C: direct RLS-protected public read
```

### Layer 1: intake

Inputs are either:

- A signed provider webhook containing an object/event identifier
- A strict client-authenticated Apple Health aggregate request
- A scheduled reconciliation request
- A user-triggered refresh request

Webhook handlers do only four things: validate signature and timestamp, persist a deduplicated envelope, enqueue work, and return quickly. A webhook is a notification that something changed, not necessarily the full data or the final ordering.

### Layer 2: provider fetch and raw cache

For a future direct cloud provider, the worker refreshes tokens if necessary, fetches the authoritative object/page, records the provider checkpoint, and temporarily caches only what provider terms allow. Every direct-provider record has `purge_at` derived from provider policy. The Apple Health path uses its own authenticated raw intake: supported samples and deletion tombstones are retained in `private.activity_raw`.

### Layer 3: normalization

Future direct-provider adapters produce canonical Observations with units and intervals. For v1 Apple Health Steps, validation instead checks the authenticated User, accepted membership, server-issued Fight window and cutoff, relevant chart days, units, and non-negative integer totals. FitFight trusts Apple's merged result and does not reconstruct it from raw records.

### Layer 4: aggregation

Apple computes the v1 Steps aggregate. The exact `starts_at...cutoff_at` cumulative statistic becomes the per-member Fight snapshot and is authoritative for scoring. The final cumulative checkpoint and score reuse the same query. The first Fight day is its own exact query from `starts_at`; later days come from one shared merged daily read per Fight time zone, so overlapping Fights never reread a day. Earlier checkpoints never exceed the score. Their differences supply daily charts. Legacy Apple-merged calendar buckets cannot overwrite the score or supply a new chart. Live values remain provisional because Apple may incorporate a late device sync, edit, or deletion; finished Fights freeze the exact-window snapshot at `ends_at`. Future interval Metrics must still split at Fight boundaries before aggregation.

### Layer 5: scoring

The versioned scoring engine reads member aggregates and immutable Fight rules, then writes:

- Current total and today total
- Rank and tie state
- Goal safety/on-pace status
- Projected net outcome
- Completeness and freshness
- Scoring engine version and input revision

### Layer 6: presentation

Reviewed `public` views shape direct Swift reads for the Fights list and Fight detail. Next.js shapes private personal-history and command responses. Neither contains provider tokens or raw health payloads. A score response includes:

```json
{
    "value": 41600,
    "unit": "steps",
    "rank": 2,
    "sourceLabel": "Apple Health",
    "lastSyncedAt": "2026-08-24T15:42:00Z",
    "completeThrough": "2026-08-24T15:40:00Z",
    "freshness": "recent",
    "revision": 18
}
```

The UI can truthfully say “updated 8 min ago,” “waiting for Maya to sync,” or “provider delayed.” It must never imply that an old score is live.

## 11. Database boundaries and initial tables

Start with **two application schemas and seven core product tables**, plus the aggregate serving/snapshot tables used by the first Metric:

- `public`: product rows reached by the backend through its database connection or server Data API. “Public” names a schema; it does not authorize direct iOS access. Existing client grants remain only until the separate permission-cutoff rollout.
- `private`: canonical fitness history, provider credentials, raw caches, webhook envelopes, and operational details. It is not exposed through the Data API; only Next.js server code can reach it.
- Supabase continues to own its managed `auth`, `storage`, and `pgmq`/queue schemas.

The separate `private` schema is defense in depth. Even if a future `public` grant or RLS policy is wrong, the mistake must not expose personal activity history, OAuth refresh tokens, or raw provider payloads. There is no need for additional `app` or `api` schemas.

### Seven initial product tables

1. `public.profiles(user_id, handle, display_name, avatar_path, time_zone, deleted_at)`
2. `public.friendships(requester_id, addressee_id, state, created_at)`
3. `public.fights(id, owner_id, name, state, starts_at, ends_at, time_zone, metric, metric_definition_version, outcome_rule, goal_policy, default_goal_value, tie_rule, stake_kind, stake_minor, currency, action_text, rules_version, scoring_engine_version, final_sync_grace_seconds, created_at)`
4. `public.fight_members(fight_id, user_id, state, accepted_at, selected_source_id, personal_target, target_origin, target_formula_version, acceptance_copy_version, current_value, rank, outcome_minor, freshness, input_revision, final_value, finalized_at)`
5. `public.fight_invites(id, fight_id, invited_user_id, token_hash, expires_at, revoked_at, accepted_at)`
6. `public.data_sources(id, user_id, provider, source_label, contributing_source_labels, connection_route, capabilities, status, consent_version, connected_at, revoked_at, last_success_at, complete_through, last_error_code)`
7. `private.metric_observations(id, user_id, source_id, external_record_id, metric, starts_at, ends_at, value, unit, revision, provenance, retracted_at, created_at)`

The prepared Apple Health path durably stores received merged totals, supported individual samples, workout summaries, and explicit deletions in `private.activity_raw`. Its TypeScript resolver replaces current `private.activity_metrics` measurements and publishes exact-window revisions in `private.fight_score_snapshots` plus scores in `public.fight_members`. The legacy `public.metric_days` / `public.step_days` Steps mirror remains for older clients. Fight snapshots keep their same-revision cumulative checkpoints. The path does not write `private.metric_observations`, provider events, or source-day rows.

Earlier additive migrations created `private.provider_uploads`, `private.provider_events`, the private `provider-inbox` Storage bucket, and the NDJSON archive contract. Those objects remain **legacy schema/storage** during rollout so migration history and older TestFlight compatibility are not rewritten. The activity path uses its new private raw-record table, with no Storage object or TUS session. Uploaded samples live in `activity_raw`. Remove older surfaces only in a separate compatible migration.

This deliberately keeps Fight rules on `fights` and current/final score fields on `fight_members` until measured complexity requires history tables or projections. Backend responses select only the member-safe subset; a future database view must preserve the same row visibility.

API clients never receive `fight_invites.token_hash`; expose only the explicit invitation-summary contract. The raw token appears only in the incoming Universal Link and Next.js acceptance command.

`metric_observations` remains a generic seam for a future Metric or full-fidelity provider path that actually needs canonical records; the aggregate-only Apple Health MVP does not write it. When session-based workout features arrive, add one generic `private.activities` table rather than a table for every sport.

Provider identity stays attached through `data_sources` and Fight score projections. The v1 label is Apple Health; contributing-source identity is absent rather than guessed. A future provider path may add reviewed Observation provenance without letting provider-specific payload shapes enter Fight rules or scoring code.

### Tables added only with the feature that needs them

- Direct cloud provider: `private.provider_credentials`, `private.provider_webhook_events`, `private.provider_records`, and `private.sync_checkpoints`.
- Notifications: `private.device_installations`, preferences, and notification outbox.
- Social posting: activities/posts/media plus reporting, blocking, and moderation tables in the same release.
- Material correction/audit workflow: append-only score revisions and audit events.

Use integer minor units for money (`1000` = $10.00), never floating point. FitFight does not maintain a wallet balance. Index membership lookup, active Fight windows, source ownership, Metric time ranges, and provider external identities. Do not add partitioning until measured growth requires it.

## 12. Backend API and database access

Swift uses Supabase directly for Auth and sessions. Every application database read and write goes through versioned Next.js Route Handlers under `/api/v1`. The backend owns validation, authorization, queries, and stable response fields. Database schema changes must preserve the supported API, rather than require Swift to track table columns.

### Reads and writes

- **Reads** use authenticated API endpoints. `GET /api/v1/me` returns the signed-in profile; Fights refresh returns its explicit snapshot contract. The app sends a User JWT and never receives server credentials.
- **Profile writes** use `PATCH /api/v1/me` for handle and display name. Ownership and handle timestamps come from the server; omitted fields remain unchanged. Apple Health Steps use `POST /api/v1/healthkit/steps`; TypeScript validates server-issued Fight windows and chart days and commits aggregates and score projections together. Direct client grants are removed separately after the compatible native build is installable and required.
- **Commands** go through authenticated Next.js Route Handlers: create/start/cancel a Fight, create an invite, accept with a source and target, request synchronization, disconnect a provider, and register a device.
- **Private reads and writes** go through Next.js; Swift never queries or writes `private`. Next.js reaches Postgres through the server-only transaction pooler, while the private schema remains absent from the Data API.
- **Fights refresh** combines due maintenance and the Fights/members/profiles/series/chart snapshot in one authenticated `POST /api/v1/fights/refresh`. Its read-only snapshot transaction assumes `fitfight_backend_reader` with transaction-local claims for the verified User. This no-login role has explicit reads, no RLS bypass, and no client-role membership; existing SELECT predicates preserve privacy. Role and claims reset on commit and rollback. The server admin Data API remains available for owner-filtered profile operations and reviewed commands.
- **Provider callbacks/webhooks** use separate unauthenticated endpoints that verify provider state/signatures before any privileged action.
- **Workers** authenticate service-to-service and never accept a User ID from the body as proof of authority.

Use the default Next.js **Node.js runtime**, not its restricted Edge runtime. Route Handlers are the portable HTTP boundary for the iOS client and provider webhooks ([Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)).

### Initial endpoint surface

```text
POST   /api/v1/fights
POST   /api/v1/fights/{fightID}/start
POST   /api/v1/fights/{fightID}/cancel
POST   /api/v1/fights/{fightID}/invites
POST   /api/v1/invites/{token}/accept
PATCH  /api/v1/fights/{fightID}/membership
GET    /api/v1/me/activity
POST   /api/v1/sources/{sourceID}/sync
GET    /api/v1/provider-uploads/context
POST   /api/v1/healthkit/steps
GET    /api/v1/me
PATCH  /api/v1/me
DELETE /api/v1/me
POST   /api/v1/provider-connections/{provider}/authorize
DELETE /api/v1/provider-connections/{provider}
POST   /api/v1/device-installations
DELETE /api/v1/device-installations/{installationID}
```

Provider-specific paths stay under private integration routes, not the client contract.

Invite acceptance contains the member's selected Steps source and Personal target. An accepted membership can change either only before the Fight becomes `scheduled`/`live`; a late acceptance locks both immediately. Connecting or disconnecting a provider is account-level Collection consent, not a Fight-level permission endpoint.

### Form handling

- Keep an unsent New Fight draft locally so a navigation interruption does not lose work.
- Validate immediately in the client for feedback and again on the server for authority.
- Return stable field error codes, not only English strings.
- Send an idempotency key for create/accept/start actions so retries cannot create duplicate Fights or memberships.
- The server constructs the immutable rule record and returns its normalized summary for confirmation.
- Never optimistically show a Fight as accepted or final until the authoritative transaction succeeds. Lightweight actions such as votes may be optimistic and roll back on failure.

### Contract versioning

Maintain OpenAPI and Zod schemas for the Next.js API. Swift models may be hand-written but must pass shared fixture-based contract tests for profile and Fight snapshot responses. Generated Supabase types, when used by server queries, describe a backend implementation detail rather than an iOS contract. Additional response fields are compatible only when existing decoders ignore them; old requests must remain valid. Renaming fields, changing types or meaning, adding required inputs, and returning unknown enum values can break installed apps.

**Release policy (27 Sep 2026): updates are optional on every channel.** The app checks at launch, on foregrounding, and every minute while active, matching both marketing version and build. When its channel's latest installable release is newer than the installed build, it shows a dismissible toast at most once every three days and stays usable. No build is locked and there is no minimum supported build.

The public `GET /api/app-release` returns the deployment's release policy, with `enforced` always false. Authenticated API commands never reject a version or build; clients still send `X-FitFight-Version` and `X-FitFight-Build` for diagnostics. The registered TestFlight beta-review build and the selected, registered production candidate are also admitted on their respective channels so Apple can review them before release. See [shipping.md](shipping.md#optional-updates-and-database-rollout) for availability tracking and deployment order.

**Database compatibility and Apple availability are separate.** Internal columns may be added, renamed, constrained, or removed when supported app API contracts and running backend versions remain compatible. Use staged backend/database changes where needed; do not tie every internal cleanup to an iOS release. Removing required API behavior or information waits until affected apps are retired, including admitted review candidates. The initial move away from direct profile queries keeps old grants until the backend-only app is installable and a compatibility cutoff is approved, then revokes them in a separate rollout after old backend instances drain. All migrations still follow staging/production and destructive-SQL authorization rules. Version headers are a compatibility signal, not an authorization boundary.

## 13. Jobs, retries, and scheduling

Use **Supabase Queues** for provider fetches, normalization, score recalculation, finalization, and notification sends. It is the Postgres-backed `pgmq` queue product ([Supabase Queues](https://supabase.com/docs/guides/queues)). Only trusted Next.js server code or a future dedicated Node worker consumes it. Swift never needs a queue SDK; it sends an aggregate request or command, and Next.js enqueues work when needed.

Initial queues:

- `provider-sync`
- `normalize-observations`
- `recalculate-fight`
- `finalize-fight`
- `send-notification`
- `privacy-deletion`

Every message includes a stable idempotency/deduplication key, attempt count, not-before time, correlation ID, and minimal identifiers, not health payloads. Consumers claim with a visibility timeout, perform one bounded unit of work, commit, then archive/delete. Failed jobs retry with exponential backoff and jitter; permanent errors enter a dead-letter state and alert.

Initially, Supabase Cron calls a protected Next.js Route Handler. The handler claims a small batch, invokes the normalizer/scoring modules in the same Node.js process, commits, and exits. Cron also schedules reconciliation, Fight transitions, finalization checks, token health checks, and permitted temporary-data cleanup. Authenticate the worker route with a dedicated server secret and allow no User-supplied job payload. Supabase recommends bounded Cron jobs and documents a 10-minute job ceiling, so each invocation processes bounded batches rather than performing a giant sync itself ([Supabase Cron](https://supabase.com/docs/guides/cron)).

If queue processing outgrows Vercel function limits, run the same consumers on a dedicated managed Node worker such as Cloud Run or Fly. The queue and adapter contract mean that move does not change iOS, Next.js request routes, or the domain schema.

## 14. Synchronization and refresh behavior

### Does daily collection require the app to be open?

It depends on the source:

- **Direct WHOOP/Strava-style cloud API**: no. Once connected, the server can refresh tokens, receive webhooks, and reconcile without FitFight being open.
- **Apple Health/HealthKit**: the data lives on the person's device. HealthKit observer queries can wake an app for background delivery, but collection still depends on iOS giving FitFight execution time and on upstream companion apps having written their data into HealthKit. It is not a server API.
- **Silent APNs refresh**: useful as a nudge, never a guarantee. Apple states background notifications are low priority, can be throttled/coalesced, and are not guaranteed ([Apple background pushes](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app)).
- **Health Connect**: Android can grant background read access where supported, but this is still device-side permission and execution, not a cloud guarantee ([Health Connect sync](https://developer.android.com/health-and-fitness/health-connect/sync-data)).

### HealthKit sync loop

1. Register an observer and background delivery for every supported sample type, including workouts. iOS determines when those callbacks run.
2. Fetch the server's time and exact live/awaiting-final-sync Fight windows. Query Apple's cumulative Steps over each `starts_at...cutoff_at` window and its Fight-day checkpoints.
3. Send only the Fight readings to `POST /api/v1/healthkit/steps`. Older installed clients may still send their existing daily and workout fields to that same endpoint.
4. Reread the latest 40 civil days of Apple-merged totals. On first sync, import all accessible daily history in acknowledged pages. Query per-type anchored changes across accessible sample history, upload additions and explicit deletion UUIDs, refresh affected merged days, and query workouts for summaries and deletions.
5. Send pages to `POST /api/v1/healthkit/activity`. Save each local anchor or history cursor only after its page receives durable intake acknowledgement.
6. The backend saves received records in `private.activity_raw`; a bounded resolver replaces `private.activity_metrics`, publishes Fight revisions and the legacy Steps mirror, and retries pending work from the close-fights worker.
7. Refresh server standings after Steps intake. Show a partial failure when Steps succeeded but another activity type was not acknowledged. Foreground, manual, and background triggers share this flow; an incoming trigger during a sync requests another pass.

Apple says observer queries can receive background delivery and then require another query to fetch the current value ([HealthKit observer queries](https://developer.apple.com/documentation/healthkit/executing-observer-queries)). HealthKit does not reveal whether read access was denied; an empty result can look like no data, so FitFight must say “No accessible data” and link to Health settings rather than falsely claiming “Permission denied.”

### Cloud-provider sync loop

1. Provider sends a signed webhook.
2. Handler validates and deduplicates it, then queues a fetch.
3. Worker obtains the latest token under a per-connection lock, fetches the changed object, and stores the newest rotated refresh token atomically.
4. Adapter normalizes/retracts observations and queues affected Fight recalculations.
5. Scheduled reconciliation periodically lists changes since the checkpoint in case a webhook was lost.

Respect provider response rate-limit headers. User pull-to-refresh requests a sync but does not bypass rate limiting; coalesce repeated requests for the same source.

### Fight close

Final-sync grace: **24 hours**, a per-fight setting the owner can change. It starts on for the Everybody fight, Suggested Fights and founder rounds, and off for fights people make and friend rounds, which wait for everyone (Marc, 16 Oct 2026).

At `ends_at`:

1. Move the Fight to `awaiting_final_sync`; stop counting event times outside the window.
2. Immediately notify every accepted member that the Fight ended and ask device-source members to open FitFight for a final HealthKit sync.
3. Continue accepting late-arriving provider records whose event times are inside the window.
4. Finalize early when no missing final sync can change a rank: every accepted member's source is complete through `ends_at`, or the only incomplete member is already ahead of everyone else.
5. Send one reminder to members whose source is still incomplete, then finalize when the grace expires, ranking incomplete members by their last verified totals.
6. Store the final input revision and scoring engine version atomically with results.

The default incomplete-data rule should be “score only verified data received by the deadline and clearly mark it incomplete,” not invent activity. Money-stake Fights should remain informal until disputes and the legal payment model are designed.

### Client refresh

- Fetch on app foreground, screen entry if stale, push route open, and explicit pull-to-refresh.
- Cache last-known read models for fast launch, but label their `asOf` time.
- Use ETags/revisions so unchanged responses are cheap.
- Realtime may send a “Fight changed” invalidation, but the client refetches the authoritative read model; do not stream raw table rows into the UI.
- If offline, show cached data and queue only safe drafts. Do not queue acceptance, provider consent, or finalization as if they succeeded.

## 15. Scoring and results

The scoring engine is pure and versioned:

```text
(fight rules, accepted members, canonical aggregates, cutoff revision)
    -> projections or final results
```

### Multiple-objective goals: engine design

Use the existing draft's named Scores, comparison conditions, and `all` condition, with one goal Result. Evaluate the complete condition graph for each member or the explicitly declared group scope. Reuse shared Score calculations and keep each Objective's value, Target, unit, condition state, completeness, and evidence revision alongside the combined outcome.

All required Objectives must pass. Do not average completion percentages, allow surplus on one Objective to offset another, or combine different members' achievements unless the accepted rule explicitly uses group Scores. Objectives can use different approved Measures within the common Fight window; requiring the same day or workout is a separate shared-bucket rule.

Unknown evidence stays unknown. Condition evaluation and coverage are separate: an unmet Objective can make the combined condition false while another Objective still lacks data. Live progress stays provisional; finalization first applies the locked cutoff and incomplete-data policies, then records the final per-Objective and combined outcomes. The UI renders these server explanations as a checklist, including outstanding and unsynchronized Objectives.

See [multiple-objective rules and evaluation cases](fight-rules.md#multiple-objectives-all-are-required). The draft schema already represents independent Objectives; the runtime scoring engine, API, persistence, and native creation flow do not implement them. Shipping requires reviewed presets and Metric evidence, a compatible API/database rollout, and engine regression tests. Preserve existing Most Steps contracts and results during that rollout.

### Result rules

- **Highest**: the highest Score receives the winning outcome; an optional `count` marks a podium of the top N. Define a tie rule before launch (recommended: split evenly, with integer remainder handled deterministically). The current Steps-only API value `highest_total` is the v1 name for this rule.
- **Last loses**: the lowest-ranked member (or last N) is on the hook. Higher Scores still rank higher; this only assigns the losing outcome. Use it for a group Fight where only last place pays, such as a Station F _tournée_.
- **Ranking zones**: named rank bands with `win`, `lose`, or `safe` outcomes, the way a European league table colors qualification and relegation rows. Standings chrome follows these zones.
- **Proportional**: divide the pot by each member's share of the Score when that Measure and Score combination permits proportional comparison; specify zero-score behavior and integer rounding.
- **Reach**: succeed by reaching the stated Score. Depending on the Score rule, that can mean total Steps, average Steps per day, five successful days, or every Fight day. Do not compare or rank percentage-of-target unless a future rule explicitly defines and constrains that behavior.

The same Score rule can therefore use Highest for a competition or Reach for a goal Fight.

Do not let the UI independently calculate money copy. It renders server-returned amounts and explanation codes. Store money as integer minor units and record currency on the Fight.

### Money boundary

In the next phase, `$10 each` means an agreement between friends; FitFight shows projected obligations and users settle outside the app. Do not call it a wallet, balance, deposit, escrow, or payout.

Before holding or transmitting money:

- Obtain jurisdiction-specific legal advice on wagering/gambling, money transmission, age limits, KYC/AML, tax, disputes, and refunds.
- Obtain App Store review guidance for the exact model.
- Use a regulated payment provider and double-entry ledger; never bolt a `balance` column onto the current schema.
- Separate payment authorization from fitness scoring so a score correction cannot mutate financial history invisibly.

Recommended launch posture: users must be 18+ for any money-referenced Fight; bragging-rights Fights can be the first public real-data mode while legal work proceeds.

## 16. Website and links

### Next.js website scope

Build with the current stable Next.js App Router when implementation starts. Initial routes:

```text
/                         marketing
/how-it-works
/privacy
/terms
/support
/download
/auth/callback
/invite/{token}           invitation fallback and acceptance
/.well-known/apple-app-site-association
/api/v1/...               native commands, private data, integrations, workers
```

The website does not reproduce Fights, friends, standings, connections, or other native product screens. Next.js still hosts the non-visual `/api/v1` backend. Authentication pages use per-request Supabase SSR auth and must not enter public CDN caches; the website cannot read Apple Health.

### Deep links are Universal Links

Use HTTPS URLs such as:

```text
https://<fitfight-domain>/invite/<opaque-token>
https://<fitfight-domain>/fights/<uuid>
https://<fitfight-domain>/requests/<uuid>
```

Configure the domain's `apple-app-site-association` file and the app's Associated Domains entitlement. Apple Universal Links open the app at the matching route when installed and the website in Safari otherwise; one secure URL handles both cases ([Apple Universal Links](https://developer.apple.com/library/archive/documentation/General/Conceptual/AppSearch/UniversalLinks.html)).

Use one route parser in iOS that maps links to typed destinations. If the User must sign in first, store the intended destination securely and continue after authentication.

### App Store and deferred invitation behavior

Universal Links do not magically preserve arbitrary link state through an App Store installation. Design the fallback so this is not fragile:

1. Invitation link opens the Next.js page when the app is absent.
2. Recipient signs in on the web and the server attaches the pending Invite to their User, or they install and reopen the same link.
3. The App Store button installs FitFight.
4. After native sign-in with the same identity, the pending Invite appears from the backend without clipboard tricks or device fingerprinting.

Invitation tokens are random, opaque, hashed in the database, expiring, revocable, and scoped to one Fight. Do not put email, User ID, Fight rules, or health data in the URL.

## 17. Notifications

Use direct APNs initially, with a server notification outbox. Apple describes the server as responsible for choosing messages and sending device-token-addressed requests to APNs ([Apple remote notification server](https://developer.apple.com/documentation/usernotifications/setting-up-a-remote-notification-server)).

### Flow

1. iOS requests notification permission in context, not at first launch.
2. App registers its APNs token as a `device_installation` tied to the signed-in User and environment.
3. Domain transactions insert notification intents into an outbox in the same transaction.
4. Worker applies preferences, quiet hours, Fight/category mutes, and deduplication.
5. Worker sends through APNs and records accepted/rejected response.
6. Invalid device tokens are revoked.
7. Notification tap carries a non-sensitive Universal Link route.

### Categories

- Fight invitation
- Invite accepted/declined
- Fight started
- Rank change/overtaken (rate-limited)
- Daily summary
- Fight ending soon
- Open to complete final HealthKit sync
- Final result
- Product/support response

Default lock-screen copy should not expose health numbers, money, or sensitive Fight details. For example, “Your Fight changed. Open FitFight for the latest standings.” Allow a User to mute one Fight or category without disabling all notifications. Never use a silent push as the only timer or finalization mechanism.

## 18. Security, privacy, and retention

Fitness data is sensitive. The system should be safe even if a future UI accidentally requests too much.

### Security controls

- TLS everywhere; provider terms may additionally require encryption at rest.
- Encrypt provider access/refresh tokens with an application-layer key held outside the database; token rows are private and inaccessible to human support tools.
- Verify OAuth `state` and use PKCE where supported. Callback URLs are exact allow-listed HTTPS URLs.
- Verify webhook signatures against the raw body, reject stale timestamps, and deduplicate provider event IDs.
- Apply per-IP, per-User, and per-resource rate limits to public and authenticated commands.
- No raw health payloads, routes, tokens, invite tokens, or APNs tokens in logs, analytics, crash reports, or support screens.
- Audit consent, disconnection, staff access, finalization, correction, export, and deletion.
- Use dependency scanning and secret scanning in CI.
- Keep provider kill switches so one compromised or non-compliant integration can be stopped without an app release.

The admin dashboard is the only sanctioned path from a staging deployment to production data. The preview server reads production aggregates through a read-only database user (`PRODUCTION_ANALYTICS_DATABASE_URL`, Vercel Preview on branch `preview` only), and only for an Apple or Google account that is the FitFight admin in both projects; see [backend](backend.md#admin-dashboard-prepared-29-sep-2026). The only other path copies the founder's own Apple Health syncs: staging's `POST /api/v1/healthkit/activity` forwards Marc's batches to production's `POST /api/internal/founder-activity` with the shared `CRON_SECRET`, and production stores them through its own pipeline under his production account. The staging web app's admin Production switch is the other exception: Marc's local `next dev` (`PRODUCTION_SUPABASE_SECRET_KEY` in `web/.env.local` only, never in Vercel) mints a one-time production login for Marc's production account, matched by fixed account IDs, and the browser then calls production's own API through a same-origin rewrite, so production code checks that login and reads its own database; see [status](status.md#web-app-staging--production-switch-prepared-18-oct-2026). No other staging code reads or writes production.

### Data minimization

FitFight launches as a US product hosted in US East; EU launch/compliance work is not part of v1. US scope still requires clear consent and deletion support. Apple prohibits using HealthKit-derived data for advertising/marketing/data mining, requires disclosure of collected health data, and requires in-app account deletion when accounts can be created. US state health/privacy rules may also apply, including Washington's My Health My Data Act ([Apple App Review Guidelines §5.1](https://developer.apple.com/app-store/review/guidelines/), [Washington Attorney General](https://www.atg.wa.gov/protecting-washingtonians-personal-health-data-and-privacy)).

Therefore:

- Do not send health or Fight performance data to advertising systems.
- Keep product analytics separate and pseudonymous; event names should describe UI actions, not metric values.
- Avoid third-party session replay on authenticated health screens.
- During connection, request only the supported data types FitFight actually uses. A later Fight reuses that collected Metric without another OS/provider prompt.
- Never collect precise routes or heart-rate streams for the current Metrics. The approved Strava raw pull (20 Oct 2026) is the one exception for streams: heart rate, power and cadence streams of recent and in-Fight activities stay private to their owner and never score. Its GPS is scrubbed before storage.
- Share only derived Fight totals and relevant daily chart totals with named Fight members.
- Make export, disconnection, and User deletion available in the app.

### Retention classes

Canonical product history does **not** expire on a timer. A `purge_at` column exists only on temporary transport/cache data that is not the User's product history.

**Never delete data (Marc's rule, 29 Sep 2026).** FitFight keeps every row it collects, including diagnostic and analytics rows. Do not add retention windows, TTLs, cleanup or pruning jobs, or rollups that replace raw rows. The only deletion is a user deleting their own account, which keeps its current behavior unless Marc changes it. For FitFight-owned data this overrides the 30-day, 7-day, and 12-month defaults below; a provider's terms that legally require deletion still apply if that integration is ever built. Strava rows are kept like everything else: Marc chose this for the direct Strava connection on 21 Oct 2026 ("not deleting pls"), and the Strava review text tells Strava. A disconnect clears the tokens and stops reading; an activity deleted on Strava is marked removed. If Strava ends FitFight's access, any deletion its agreement requires waits for Marc's decision. The Health sync report, profile-measurement and username-lookup cleanups were removed on 29 Sep, and the AI HTTP log and finished unpaid AI request cleanups on 30 Sep: no automatic cleanup is left in the code. A server keeps deleting until it runs that code. Still erased, pending Marc's decision: a post, comment, like, vote or friendship that its own user removes, and an empty duplicate Google sign-in account merged into the real one. Recalculated step metrics replace their derived rows; the raw Health records behind them are kept.

| Class                  | Default                             | Notes                                                                                          |
| ---------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| OAuth/provider token   | Until disconnect/revoke             | Delete immediately on disconnect                                                               |
| Webhook envelope       | 30 days                             | Payload hash/IDs may outlive body for dedupe if terms allow                                    |
| Raw provider cache     | Provider-specific, shortest allowed | Strava rows kept like everything else (Marc, 21 Oct 2026); WHOOP cache headers/terms apply     |
| Canonical observation  | Account lifetime by default         | No automatic age-based deletion; keep only supported fields and retract provider edits/deletes |
| Personal aggregate     | Account lifetime by default         | Private; used for trends and Goal recommendations                                              |
| Fight aggregate/result | Account/Fight history by default    | No automatic age-based deletion                                                                |
| Audit/security event   | 12 months recommended               | Must exclude health values and tokens                                                          |
| APNs device token      | Until invalid/logout/device removal | Encrypt and revoke on APNs error                                                               |

User-requested account deletion and stricter provider terms override the default. Disconnecting a source stops future collection and deletes credentials, but does not silently erase canonical history unless the User requests deletion or the provider contract requires it. Account deletion removes the User from Fights owned by someone else and permanently deletes every Fight the User created, including its shared history for other participants. It also deletes private fitness history, credentials, profile, relationships, invitations, memberships, and scores.

Before public launch, complete a real US privacy policy, state-law applicability review, subprocessor list, App Store privacy labels, User export/deletion flow, and legal review for health data and Stakes. Architecture supports compliance; it does not replace counsel.

## 19. Reliability and observability

### User-visible health

Every Provider connection has one explicit state: `healthy`, `syncing`, `action_required`, `provider_delayed`, or `disconnected`. Every source and Fight score exposes:

- Connected / action required / revoked / provider outage
- Last successful sync
- Complete-through event time
- Last error category in user-safe language
- Selected Data source
- Whether final sync is required

Never replace a stale score with zero. Keep the last verified value and mark it delayed/incomplete. The source owner sees the exact remediation, such as “Reconnect Garmin”; other Fight members see only “Maya's source needs attention” plus last-sync time. They may send a rate-limited nudge. Recovery resumes processing without losing the earlier score; if it remains incomplete after final-sync grace, finalize from verified data with the incomplete label.

### Internal observability

Track:

- Webhook receipt, verification failure, and lag
- Queue depth, oldest message age, attempts, dead letters
- Token-refresh failures and provider 401/429/5xx rates
- Time from provider event to score projection
- Fights stuck in state transitions or finalization
- Push acceptance/failure and invalid-token rate
- RLS authorization failures and suspicious access
- User-deletion and temporary-cache cleanup completion

Use structured correlation IDs from webhook or aggregate sync through score revision. Sentry or another error system may receive stack traces and pseudonymous IDs only; scrub health values and credentials before transmission.

The Steps implementation records permission, HealthKit-query, context, upload, and final refresh durations with a monotonic phone clock. One completed report carries the stage timings to the private diagnostics endpoint after product requests finish; context/upload/refresh responses provide correlated server authentication/database/maintenance timings. Keep every attempt for the life of the account; only account deletion removes them. No health values or free-form errors enter these timing records. Delivery is best effort; see `docs/backend.md` for timing boundaries and rollout order.

### Initial service targets

- Direct Supabase and private Next.js reads: 99.9% monthly availability target.
- User command response: p95 under 750 ms excluding external OAuth pages.
- Direct-provider update to projection: p95 under 5 minutes when provider webhooks and APIs are healthy.
- HealthKit aggregate request to projection: p95 under 1 minute after FitFight successfully runs and synchronizes; no promise about when iOS will wake the app.
- Fight state transition: within 2 minutes of scheduled time.
- Privacy deletion jobs: complete within internal 24-hour target and always inside the provider/legal deadline.

These are targets to measure, not marketing promises.

## 20. Testing and delivery

Every backend change should include:

- Migration up/down or forward-repair strategy
- Database constraints and indexes
- pgTAP tests for RLS and grants
- Unit tests for pure metric/scoring functions
- Golden fixture tests for each provider payload version
- Idempotency tests for duplicate/out-of-order webhooks
- Deletion/edit/revocation tests
- Time-zone and DST boundary tests
- Contract tests against iOS and TypeScript models
- A local seed that reproduces the current fixture Fights

CI should run independently by path but block merge when a shared API contract breaks. Test supported live and candidate app contracts against backend changes. Internal database cleanup follows running-backend compatibility and existing authorization; API retirement follows app availability and enforcement. For the initial backend-only rollout, test both retained client grants and the separate permission cutoff on disposable cloud Supabase, then deploy the additive role migration and backend before the native build.

Provider integrations require sandbox fixtures and a replay harness. Never make deterministic CI depend on a live User's WHOOP, Strava, or HealthKit connection.

## 21. Failure cases to design before the happy path

| Failure                                     | Required behavior                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| Duplicate or out-of-order webhook           | Idempotent upsert by provider ID/revision; recompute only newest state               |
| Provider record edited/deleted              | Retract prior Observation and recalculate affected Fight/day                         |
| Refresh token rotates concurrently          | Per-connection lock and atomic newest-token write                                    |
| User revokes provider                       | Stop jobs, delete tokens, apply provider deletion policy, mark source unavailable    |
| HealthKit read returns nothing              | Say no accessible data; do not assert denial                                         |
| Companion app has not synced                | Show old `completeThrough` and tell User which app may need opening                  |
| Multiple copies of same workout             | One selected source and provenance-based dedupe                                      |
| User changes time zone or travels           | Fight continues in immutable Fight time zone                                         |
| Device is offline at Fight end              | Await grace, send nudge, finalize by disclosed incomplete rule                       |
| APNs push is dropped                        | Server state still transitions/finalizes; UI catches up on open                      |
| Provider API is down/rate-limited           | Backoff, reconcile later, show delayed freshness, never zero the score               |
| Old app sends old schema                    | Contract version/minimum-client response; no corrupt write                           |
| Fight creator changes their mind            | Rules remain locked; cancel/recreate according to state                              |
| Late member lacks full history              | Count accessible verified data from `starts_at` and mark the member incomplete       |
| Invitee attempts to inspect standings first | Do not grant Fight-detail/score access until acceptance                              |
| New invitation attempted while live         | Reject; only invitations created before start may accept late                        |
| Staging binary points at production         | Compile-time environment assertion and visible non-production marker; fail CI        |
| Public read policy is too broad             | Required owner/member/stranger/anonymous pgTAP cases block merge                     |
| Tie or zero activity                        | Deterministic rule stored with Fight                                                 |
| User deletion during a live Fight           | Stop collection, remove private personal data as required, and mark member withdrawn |
| Strava/WHOOP terms change                   | Provider kill switch (Strava `friendDisplay`), policy review; any purge needs Marc   |

## 22. Build sequence

### Phase 0: decisions and legal/provider checks

- Approve this architecture and glossary.
- Choose the production web domain.
- Add Apache-2.0, contribution/security documents, and a FitFight trademark notice.
- Keep money as informational; begin legal review separately.
- Ask WHOOP for written approval of the precise shared-score UX before WHOOP-based Fights. For Strava, Marc chose on 20 Oct 2026 to build first, test with 10 athletes, then submit the exact UX to Strava's review.

### Phase 1: shared foundation

- Add the local Supabase stack, US East production project, persistent staging branch, GitHub integration, and required migration checks.
- Implement the two schemas and seven initial product tables; Apple, Google, and email OTP Auth; backend read policies; migrations; and API contract tests.
- Build the Next.js Node.js marketing/legal/auth/invite shell plus `/api/v1` command, HealthKit, webhook, and worker Route Handlers.
- Configure Universal Links and typed route handling.
- Replace fixture people with authenticated profiles and invitations.

### Phase 2: real bragging-rights Fights

- Implement immediate/scheduled starts, pre-start invitations that can accept during `live`, full-window late-member scoring, Personal target locking, commands, and direct public read models.
- Implement Apple Health permission and per-type background observation, exact Fight-window Steps queries, merged daily activity history, and workout summary sync.
- Implement versioned Fight scoring and freshness UI from exact-window Apple Health aggregates. Keep personal history private and correctable; do not add contributing-source labels or Goal recommendations without product approval.
- Launch without FitFight custody of money.

### Phase 3: reliability

- APNs, notification preferences, final-sync nudge, and finalization.
- Queue retries, reconciliation, dead letters, dashboards, deletion/export.
- Provider outage and incomplete-data UX.

### Phase 4: direct providers

- Add only approved adapters, beginning with the provider that gives the largest freshness/metric benefit.
- WHOOP shipped first as a raw pull (18 Oct 2026). Strava followed (built 21 Oct 2026) with Fights for 10 testers; production turns it on only after Strava's review approves the social display.
- Add Health Connect only when an Android app exists.

### Phase 5: payments and social

- Decide regulated payment/ledger design after legal review.
- Add Fight posts/media only with report, block, mute, rate limit, and moderation tools in the same release.

## 23. Decision record and deferred specifications

### Recorded in this review

- Supabase production is in US East; staging is a persistent isolated branch connected to GitHub; local uses the CLI. Temporary preview branches are optional.
- Authentication includes native Apple, Google, and email magic link/OTP, with one identity system for native and web.
- Swift uses Supabase directly only for Auth. Next.js Node.js Route Handlers own every application database read/write and maintain explicit API contracts. The restricted backend read role preserves RLS independently of client grants. Supabase Edge Functions are not used.
- The same Next.js project hosts only marketing/legal/auth/invite pages visually; native Fights and friendships have no web equivalent.
- The approved Apple Health collector synchronizes exact active/ending Fight windows and accessible merged daily Steps history.
- There is no granular per-Fight health grant; acceptance selects the source and agrees to derived Fight sharing.
- The selected provider identity is visible in standings. More detailed source provenance appears only in a future integration that deliberately collects and supports it.
- Steps is the only production scoring Metric. Apple's merged Fight-window aggregate and saved cumulative checkpoints supply scores and charts. `private.activity_raw` and `private.activity_metrics` retain the approved activity summaries; legacy daily Steps tables remain for older clients. Contributing-source labels are not collected.
- Fight rules compose one versioned Measure, Score rule, and Result rule. A Measure or Score operation is implemented once, clients do not submit formulas, and the server allows only reviewed combinations.
- The creator's current IANA time zone is captured automatically for the Fight.
- A Fight may start immediately without waiting or be scheduled. Invitations created before start remain joinable during `live`; late members receive the common full window from accessible history, and their acceptance recomputes lineup-dependent ranks, Proportional shares, and informational stakes. New invitations cannot be created after start.
- Personal targets lock when an accepted membership or Fight locks; a late member selects and locks theirs at acceptance. Another person never sets a member's final target.
- Result rules are Highest, Last loses, Ranking zones, Proportional, and Reach. Production still ships only Highest. The current Steps-only API represents Highest as `highest_total` and Hit Your Goal as `hit_your_goal` for backward compatibility. Last loses, ranking zones, and optional `highest.count` stay in [`fight-rules.md`](fight-rules.md) until product moves them up.
- Final-sync grace is a per-fight 24-hour setting (on by default for the Everybody fight, Suggested Fights and founder rounds, off for fights people make and friend rounds), with immediate/end reminders, early completion when no missing sync can change a rank, and verified-data-plus-incomplete fallback.
- Health/activity history lives in `private`; shared Fight products live in RLS-protected `public`. Canonical history has no automatic age-based deletion.
- The monorepo uses Apache-2.0, with FitFight identity protected separately by trademark.
- One bundle ID is used; TestFlight always targets staging, while the App Store flow targets production.

### Deferred specifications, not architecture blockers

1. Exact Steps interval, manual-entry, correction, and time-boundary rules.
2. Exact Easy/Steady/Hard lookback and formulas.
3. Stakes/age/payment rules after legal review; v1 never holds funds.
4. Direct-provider priority and approved sharing/retention terms after Apple Health v1.
5. Product approval and exact definitions for each future Measure, Score operation, and allowed combination, especially Active Minutes and workout-based rules.

The deferred Active Minutes Measure and workout rules are intentionally not blockers for the Steps release.

## 24. Primary references

- [Apple: Authorizing access to health data](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data)
- [Apple: Executing HealthKit observer queries](https://developer.apple.com/documentation/healthkit/executing-observer-queries)
- [Apple: Separate HealthKit statistics by source](https://developer.apple.com/documentation/healthkit/hkstatisticsoptions/separatebysource)
- [Apple: HealthKit statistics sources](https://developer.apple.com/documentation/healthkit/hkstatistics/sources)
- [Apple: HealthKit source revisions](https://developer.apple.com/documentation/healthkit/hksourcerevision)
- [Apple: HealthKit devices](https://developer.apple.com/documentation/healthkit/hkdevice)
- [Apple: Universal Links](https://developer.apple.com/library/archive/documentation/General/Conceptual/AppSearch/UniversalLinks.html)
- [Apple: Background notifications](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app)
- [Apple: Remote notification server](https://developer.apple.com/documentation/usernotifications/setting-up-a-remote-notification-server)
- [Apple: App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [WHOOP: OAuth](https://developer.whoop.com/docs/developing/oauth)
- [WHOOP: API scopes](https://developer.whoop.com/api/)
- [WHOOP: Webhooks](https://developer.whoop.com/docs/developing/webhooks/)
- [WHOOP: API Terms of Use](https://developer.whoop.com/api-terms-of-use/)
- [Strava: Authentication](https://developers.strava.com/docs/authentication/)
- [Strava: Webhooks](https://developers.strava.com/docs/webhooks/)
- [Strava: Rate limits](https://developers.strava.com/docs/rate-limits/)
- [Strava: 2026 API Policy](https://www.strava.com/legal/api_policy)
- [Supabase: Auth](https://supabase.com/docs/guides/auth)
- [Supabase: local development](https://supabase.com/docs/guides/local-development)
- [Supabase: managing environments](https://supabase.com/docs/guides/deployment/managing-environments)
- [Supabase: branching](https://supabase.com/docs/guides/deployment/branching)
- [Supabase: branch configuration](https://supabase.com/docs/guides/deployment/branching/configuration)
- [Supabase: GitHub branching integration](https://supabase.com/docs/guides/deployment/branching/github-integration)
- [Supabase: branch usage](https://supabase.com/docs/guides/platform/manage-your-usage/branching)
- [Supabase: server-side Auth](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- [Supabase: JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)
- [Supabase: API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Supabase: Data API](https://supabase.com/docs/guides/database/data-api)
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase: Queues](https://supabase.com/docs/guides/queues)
- [Supabase: Cron](https://supabase.com/docs/guides/cron)
- [Supabase: Regions](https://supabase.com/docs/guides/platform/regions)
- [Android: Health Connect synchronization](https://developer.android.com/health-and-fitness/health-connect/sync-data)
- [Next.js: Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
- [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- [Washington Attorney General: My Health My Data](https://www.atg.wa.gov/protecting-washingtonians-personal-health-data-and-privacy)
