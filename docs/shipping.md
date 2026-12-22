# Shipping

```
Marc (phone) → agent → PR into develop, only when Marc asks for one
  → merge develop → preview when you want a TestFlight
  → merge preview → main when it should be production
  → App Store flow only when Marc asks
```

Agents work in a cloud session or in a Conductor workspace on Marc's Mac. Release builds come only from GitHub Actions, never from a Mac.

## Workflows

| Workflow             | File                                         | When                                                                                                                                             | Runner          |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| Simulator            | `.github/workflows/ios-build.yml`            | app PR + app push to `main`, `develop`, or `preview`. `Design tokens` and `iPhone checks` in this file run on every PR.                          | `macos-26`      |
| iPhone tests         | `.github/workflows/ios-tests.yml`            | called by Simulator, TestFlight, and App Store candidate. Both uploads wait for it to pass.                                                      | `macos-26`      |
| Screenshots          | `.github/workflows/ios-screenshots.yml`      | PR + push to `main`, `develop`, or `preview`                                                                                                     | `macos-26`      |
| TestFlight           | `.github/workflows/ios-testflight.yml`       | push to `preview` (app/fastlane paths), plus optional `workflow_dispatch` on that branch. No cron. Feature branches and `develop` do not upload. | `macos-26`      |
| App Store candidate  | `.github/workflows/ios-app-store.yml`        | app push to `main`; uploads only and never submits for review                                                                                    | `macos-26`      |
| Database             | `.github/workflows/database.yml`             | every PR + push to `main`, `develop`, or `preview`                                                                                               | `ubuntu-latest` |
| Web API              | `.github/workflows/web.yml`                  | every PR + web push to `main`, `develop`, or `preview`                                                                                           | `ubuntu-latest` |
| Delete merged branch | `.github/workflows/delete-merged-branch.yml` | PR merged                                                                                                                                        | `ubuntu-latest` |

`scripts/check.sh` is the one list of local checks, and CI runs the same script: `web` in Web API, `static` in `Design tokens`, `static ios` in the iPhone tests. The four required checks (`Migrations and RLS`, `Typecheck and tests`, `Design tokens`, `iPhone checks`) run on every PR. Do not give them a path filter: GitHub waits forever for a required check that never starts.

`iPhone checks` stands for the two Mac jobs, `Simulator` and `tests / iPhone tests`. It passes when both passed, or when the PR changes no app file and both were skipped. A cancelled or failed Mac job turns it red. The app files are the `push` paths in `ios-build.yml`: add a path there when a Mac job starts to read a new file.

The iOS workflows **must** stay GitHub-hosted. Never `self-hosted`. Apple requires **Xcode 26 / iOS 26 SDK** to upload (Xcode 16.4 / iOS 18.5 is rejected).

Fastlane: `fastlane/Fastfile` lane `beta` uploads staging TestFlight builds. Lane `app_store_candidate` is CI- and `main`-only, archives Release with production configuration, and uploads the binary to App Store Connect without selecting it or submitting it for review. Both use automatic signing + App Store Connect API key (`-allowProvisioningUpdates`) and share one non-cancelling concurrency group so signing and build-number allocation cannot race. The production lane does not revoke team certificates; it fails safely if automatic signing cannot create one. Do **not** also set `export_xcargs` to the same `-authenticationKeyPath` flags — gym passes `xcargs` into export and duplicates the flag.

Dependency versions are pinned in git: Swift packages in `FitFight.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`, Fastlane in `Gemfile.lock`. Every build uses those exact versions until someone updates the file. When you change a package requirement in `project.pbxproj`, update `Package.resolved` in the same PR. Run `xcodebuild -resolvePackageDependencies` on a Mac, or edit the pin with the tag's commit from `git ls-remote`. Bump Fastlane with `bundle lock --update fastlane` under Ruby 3.3, so `BUNDLED WITH` stays on Bundler 2 like CI.

The Simulator and Screenshots jobs cache `build/` (Xcode DerivedData without the built `.app`), keyed by Xcode build and `Package.resolved`. Checkout gives every app file a new timestamp, so the app always recompiles; the cache only skips recompiling the Swift packages. Only pushes save the cache, so PRs reuse the `develop`, `preview`, or `main` copy. TestFlight and App Store builds cache only package downloads and gems, so release archives always compile from scratch.

Build number is not committed; CI sets `CURRENT_PROJECT_VERSION` at archive time from TestFlight (`latest + 1`). The TestFlight marketing version is **1.6.0**. Production runs 1.5.0 (242). See `status.md` for uploaded builds. Do not upload 1.5.0 or earlier.

## Selective Cursor Bugbot reviews

On 14 Dec 2026, Cursor confirmed that Bugbot was off for FitFight. Marc asked to
keep it off. GitHub now also disables the review workflow. The routing variable
is false and the release ruleset is disabled. Normal checks and branch protections
still apply.

The prepared policy runs Bugbot for ready PRs targeting `preview` or `main`,
PRs labeled `origin:cursor`, and same-repository branches beginning `cursor/`.
Other development PRs leave Bugbot optional. Cursor cloud agents add the label
when opening an authorized PR, including when using Grok. The workflow also adds
it to detected Cursor branches. The label identifies the workflow that produced
the work, not a model inferred from the diff or GitHub author.

`.github/workflows/bugbot-review.yml` uses `pull_request_target` and reads code
only from the trusted default-branch SHA. It never checks out or executes PR
code. GitHub runs this event from `main`, so merging only into `develop` does
not activate it. Its repository variable `BUGBOT_ROUTING_ENABLED` must be
`true`; otherwise it makes no review requests.

The workflow fetches current PR metadata, skips drafts and closed PRs, and
serializes requests per PR. A marker records the head commit and base branch
and commit in the trigger comment. Repeated events for that diff do not post
again. A new commit or changed destination can request another review. Only
markers posted by the configured trigger account count as previous requests.
This deduplicates requests, not successful reviews; a failed Bugbot run can be
retried with a manual `cursor review` comment by an authorized user.

Activation order for an agent with the required access:

1. Store a dedicated GitHub user token as the `BUGBOT_GITHUB_TOKEN` repository
   secret. Limit it to FitFight with Pull requests read/write access. The user
   must have access to Bugbot for this repository. Do not reuse an interactive
   agent's GitHub credential. The normal Actions token is used only to read
   unselected PRs when this secret is absent; selected reviews fail without it.
2. Land the workflow and its script on `main` through separately authorized
   PRs and merges. Marc's authorization is still required for every merge.
3. Set Bugbot to manual-only while keeping the repository enabled. For a team,
   the documented admin setting is `manualTriggerOnly: true`. For a personal
   account, verify that "Run only when mentioned" covers the actual PR authors.
4. Set `BUGBOT_ROUTING_ENABLED=true`. Verify a Conductor development PR receives
   no automatic review, a Cursor PR receives one, both release targets receive
   one, and a new commit requests a fresh review without duplicate comments.
5. Activate the prepared `Bugbot before release merges` ruleset only after
   verifying live trigger delivery. Its payload is
   `.github/bugbot-release-ruleset.json`; it starts disabled and targets only
   `preview` and `main`. The expected check is `Cursor Bugbot` from Cursor's
   GitHub App, ID `1210556`, verified on an existing FitFight check run.

The ruleset requires a PR, the Bugbot check, and resolved review threads.
Bugbot normally reports findings as `neutral`, which GitHub accepts for required
checks. Enable Cursor's fail-on-unresolved-issues setting if available and verify
it before claiming findings block a release. Thread resolution is not proof
that a finding was fixed, and an internal Bugbot error may also be neutral.

If activation fails, restore Cursor's automatic reviews before disabling
`BUGBOT_ROUTING_ENABLED`. Do not disable Bugbot for the repository, since that
also removes the ability to request manual reviews.

References: [Cursor Bugbot configuration and check behavior](https://cursor.com/docs/bugbot),
[GitHub's default-branch execution for pull_request_target](https://github.blog/changelog/2025-11-07-actions-pull_request_target-and-environment-branch-protections-changes/).
Current activation evidence is recorded in [status](status.md#selective-bugbot-reviews-prepared-17-sep-2026).

## Versions vs builds (why friends wait)

External TestFlight builds must be submitted for beta review and distributed to their tester groups. Apple fully reviews the first submitted build; later builds of the same marketing version may receive a shorter review, but approval is not guaranteed or immediate. Stay on **1.6.0** for follow-up builds. See [Apple's external testing rules](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers).

We used to bump 0.4.1, 0.4.2, 0.5.0 on every feature, so friends waited every time. Stay on **1.6.0** until Marc asks or Apple closes that train. A new App Store version raises the second number and resets the third (1.6.0 → 1.7.0), as Marc asked on 15 Oct 2026, unless he names a number.

To change the version, set `MARKETING_VERSION` in `project.pbxproj` (four places), `FITFIGHT_RELEASE_VERSION` in `ios-testflight.yml`, `ios-app-store.yml` and `app-store-release-tools.yml`, add a `ReleaseNote`, and update this file. The beta lane asks App Store Connect first and stops before the archive if Apple already closed that version.

| What                        | Who sets it                              | When it changes                                               |
| --------------------------- | ---------------------------------------- | ------------------------------------------------------------- |
| Marketing version (`1.6.0`) | `MARKETING_VERSION` in `project.pbxproj` | App Store ship, Apple closed the train, or Marc asked         |
| Build number (`105`)        | CI / Fastlane at archive time            | Every distribution upload                                     |
| Versions list               | `FitFight/Changelog.swift`               | Every user-facing change; reuse the current marketing version |

The next version label is `1.6.0 · build N · staging`. Testers tap Update after upload and availability; ordinary follow-up builds keep `1.6.0` and only increment the build number.

### Everyone: Internal, External, Friends Beta

The beta lane waits for build processing, then assigns **every** TestFlight group: Internal testers (automatic after processing; Apple rejects assigning them by hand), every External group, and **Friends Beta** (`https://testflight.apple.com/join/wcZKdwVZ`). Missing Internal testers, missing Friends Beta, or missing all External groups fails CI. Uploaded builds are registered separately from the latest _installable_ (external) release. The advertised public release advances only after a build is `IN_BETA_TESTING` on every external group. TestFlight update prompts are optional in the prepared 1.1.1 app, so Friends can keep using their installed build.

Marc must be on **Internal Testing** in App Store Connect (Users and Access) to see new preview uploads. External testers and Friends wait for Apple beta review on the first 1.6.0 build, then later 1.6.0 builds of the same version.

Apple allows only one build per version in beta review at a time and up to six beta review submissions in 24 hours. Upload limits are separate: the 5 Sep runs failed with `Upload limit reached` after build **153** uploaded successfully. Creating more builds does not release one already waiting for external review.

For the 5 Sep invitation report, build **114** (`d1a3534`, uploaded 2 Sep) still writes directly to `fight_members` when accepting or declining a username invitation. The server-owned-writes migration now denies those operations. Build **153** (`bc3795a`, uploaded 4 Sep) uses the authenticated backend commands. Historical unblock for friends was TestFlight → Friends Beta, Submit Review or Start Testing, Automatically notify testers. Friends then open TestFlight → FitFight → Update. Apple approval and each phone's installation timing remain outside CI's control.

Before a future migration removes an operation used by installed apps, verify that a compatible build is actually available to the external group. An uploaded internal-only build is insufficient. Preserve compatibility during rollout; do not reopen direct membership or score writes to support an old binary.

Run the release regression checks with `bundle exec ruby fastlane/testflight_test.rb`. They execute the beta lane with Apple and signing actions replaced by test doubles; they do not upload a build or verify a tester's live Apple account.

## Seeing the UI without a build

Every PR renders each screen in the simulator and uploads them as the `screens` artifact,
including `design-<name>.png` for each of the eleven design directions.
`FitFight/ScreenshotExport.swift` runs when the app is launched with `FF_SHOOT=1`, renders
each screen with `ImageRenderer` (scroll views stay blank in that renderer, so `FFScreen`
switches to a plain stack via `\.ffStaticRender`) and writes PNGs the workflow copies out
of the simulator container.

An agent can pull them and measure them against the design:

```bash
gh run list --branch <branch> --workflow Screenshots --limit 1
gh run download <run-id> -n screens -D /tmp/shots
```

The same workflow captures the App Store set: six screens per language (Fights, a live
fight, New, an invitation, Profile and Feed) from the running app on an iPhone 17 Pro Max
simulator in Companion preview, as 1320 x 2868 JPEGs in the `app-store-screenshots` and
`app-store-screenshots-fr` artifacts. Companion preview uses the website's sample people and
fights, so change `FitFight/CompanionPreview.swift` and
`web/components/landing/landing-copy.ts` together.

That is the fidelity loop: measure `docs/design/source/screenshots/app/*.png`, change the
SwiftUI, push, download `screens`, compare the same numbers. Don't ask Marc to eyeball it.

The simulator build also exports `FitFight-Simulator`. Xcode uses the ad-hoc identity
(`CODE_SIGN_IDENTITY=-`) with signing enabled so it embeds iOS entitlements in the
simulator executable. `scripts/package_simulator_app.py` verifies these Mach-O sections
and the signature before archiving. Do not add iOS entitlements to the host Mac code
signature afterward; that can prevent Simulator from launching the app.
A raw `CODE_SIGNING_ALLOWED=NO` build lacks the embedded capabilities and can fail
Google sign-in when the SDK saves credentials. The screenshot workflow checks this
on a disposable hosted simulator: the probe without embedded capabilities must return
`-34018`, and add/read/delete must succeed with Xcode's generated simulator entitlements.
This checks secure storage; a real Google consent and Supabase session exchange still
need interactive testing. Before that exchange, the app asks the staging or production
API to attach Google to an existing account with the same verified email, including
an Apple identity email. Hide My Email addresses do not match a Google inbox. The
artifact installs only in Simulator, not on an iPhone or through TestFlight.

To run the real app on this Mac, use `scripts/run-simulator.sh`. Each workspace gets its own
Simulator ("FitFight <workspace>"), because workspaces install their own builds:

- `scripts/run-simulator.sh`: this workspace's `npm run dev` in `web/` (port 3000) on the staging database.
- `scripts/run-simulator.sh staging`: staging.fitfight.app.
- `scripts/run-simulator.sh local-db [reset|stop]`: this workspace's own Supabase in Docker, with every
  migration on the branch applied, its own Next.js server, and fake accounts @alex, @leo, @nina and
  @sam in two fights (`scripts/local-db-seed.py`). The app signs in as @alex. Use this to test a
  schema change before it reaches staging. `reset` wipes that database and replays every migration;
  `stop` stops it and its server (the data stays). Ports come from `$CONDUCTOR_PORT` + 5 to 8. That
  server leaves Notion, Cursor and push keys blank but keeps Blend, so AI requests spend real credits.
  `GET /api/v1/environment` answers 503 there, as the integration tests expect.

The script builds with the same ad-hoc signing and sets the URLs in that Simulator until it reboots.
`scripts/run-companion-preview.sh` uses fixtures and never calls a server.

## GitHub secrets (already set)

Names only. Never print values. Never ask Marc to paste the `.p8` into chat.

| Secret                        | What it is                                     |
| ----------------------------- | ---------------------------------------------- |
| `APP_STORE_CONNECT_KEY_ID`    | Key ID for key named `FitFight GitHub` (Admin) |
| `APP_STORE_CONNECT_ISSUER_ID` | Issuer ID on Users and Access → Integrations   |
| `APP_STORE_CONNECT_API_KEY`   | Full `.p8` contents                            |
| `APPLE_TEAM_ID`               | `C92DPD8ME2`                                   |

There is a separate Expo EAS key in App Store Connect. Do not reuse it.

### Still needed for crash reports

Names only. Never print values. Never paste the PostHog project token in chat.

| Secret                    | Used when                                     | What it is                                                   |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| `POSTHOG_PROJECT_API_KEY` | TestFlight (`preview`) and App Store archives | PostHog **project** API key (`phc_...`). Crashes, product analytics and session replay. |
| `POSTHOG_CLI_API_KEY`     | TestFlight (`preview`) and App Store archives | PostHog **personal** API key, scopes `error tracking write` and `organization read`. Uploads dSYMs so crash stack traces are readable. Missing or failed upload warns and never blocks the build. |

Optional Actions **variable** `POSTHOG_HOST`: `https://us.i.posthog.com` (default) or `https://eu.i.posthog.com` if the PostHog project is EU Cloud. PostHog lives in the FitFight org, project `FitFight iOS` (ID `658541`, also set as `POSTHOG_CLI_PROJECT_ID` in the workflows). Replay, error tracking and surveys are on there. Events carry `environment` (`staging` or `prod`); persons carry `username`.

App errors are also kept in our database. Two PostHog HTTP Webhook destinations send each `$exception` to `POST /api/internal/app-errors`: `environment = prod` to `https://fitfight.app`, `environment = staging` to `https://staging.fitfight.app`. Each sends the secret header `Authorization: Bearer <POSTHOG_APP_ERRORS_SECRET>`, and the backend saves the event in `private.app_error_logs`, once per PostHog event ID. Vercel holds `POSTHOG_APP_ERRORS_SECRET` (sensitive) in Production and Preview, added 15 Oct 2026. Never put the value in git or chat.

Do **not** add a Supabase `service_role` or `sb_secret_...` key to GitHub. Deploys use GitHub Integration. See [`backend.md`](backend.md).

## GitHub variables (TestFlight environment)

Names only. Never print values. Settings → Secrets and variables → Actions → Variables.

| Variable                           | Used when                          | What it is                                                                                            |
| ---------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `SUPABASE_STAGING_URL`             | every TestFlight                   | Persistent `develop` Supabase project URL                                                             |
| `SUPABASE_STAGING_PUBLISHABLE_KEY` | every TestFlight                   | Publishable key for that project (`sb_publishable_...`)                                               |
| `FITFIGHT_API_URL`                 | every TestFlight                   | `https://staging.fitfight.app`                                                                        |
| `POSTHOG_HOST`                     | TestFlight and App Store, optional | PostHog ingest host. Default `https://us.i.posthog.com`. Use `https://eu.i.posthog.com` for EU Cloud. |

Every TestFlight ships `https://zstzbfocunthczzubggz.supabase.co` (GitHub `SUPABASE_STAGING_*` variables override if set). The staging publishable key must be that project’s key, not production’s. Persistent `develop` must stay persistent so merging to `main` does not delete it. TestFlight CI builds the `preview` commit that triggered it, and only after the iPhone tests (`ios-tests.yml`) pass. The You version label always shows `staging`. `main` never uploads to TestFlight.

## App Store production candidate

An app change merged to `main` starts `.github/workflows/ios-app-store.yml`. It first runs the iPhone tests (`ios-tests.yml`) and uploads nothing if one fails. Then it waits until all four production routes are live and valid:

- `https://fitfight.app/api/health`
- `https://fitfight.app/api/app-release`
- `https://fitfight.app/privacy`
- `https://fitfight.app/support`

The workflow injects the production Supabase project, its iOS publishable key, and `https://fitfight.app` into `BuildEnv.swift`. Before upload it verifies the production Supabase URL/key, confirms its Apple provider is enabled, and requires the API health check to prove the production database, newest migration, server key, and Apple server credentials are ready. Right after the push, the previous release's server still answers, so the job also waits until `/api/health` reports a `commit` with the same `web/` as the pushed commit (Vercel skips builds that leave `web/` unchanged) and a `migration` at least as new as the newest file in `supabase/migrations`. It then checks the signed IPA for HealthKit background delivery, a valid privacy manifest, and the production configuration, and rejects any generated staging configuration. The public defaults match the values already compiled in the app; optional repository variables `SUPABASE_PRODUCTION_URL` and `SUPABASE_PRODUCTION_PUBLISHABLE_KEY` can rotate them, but the URL must remain the documented production project and the key must validate against it.

Fastlane increments only the build number. The workflow requires the project marketing version to equal `FITFIGHT_RELEASE_VERSION` (`1.6.0`) and requires a matching `1.6.0` release note. The reviewed App Store release PR into `develop` carries that version and launch note. Marc then merges `develop` → `preview` when he wants a TestFlight, and `preview` → `main` when he approves the production ship. The workflow does not change `MARKETING_VERSION`, upload metadata or screenshots, submit the build for review, or release it. After it succeeds, the candidate waits in App Store Connect for the separate metadata, review-information, build-selection, and submission steps.

**Automatic publication is the standing default**, requested by Marc on 17 Sep
2026. For every App Store version, select **Automatically release this version**
and verify it before submitting. Apple publishes the approved version without a
manual Release action. See [Apple's release options](https://developer.apple.com/help/app-store-connect/manage-your-apps-availability/select-an-app-store-version-release-option).

`scripts/app-store-release-audit.rb` reads the target version from
`FITFIGHT_RELEASE_VERSION`. Its authorized `configure`, `prepare`, and `submit`
modes set `releaseType: AFTER_APPROVAL`; `configure` stops after saving that
setting. Submission still requires an explicit registered
production build and a healthy production backend. The script verifies automatic
publication after submission. The push-triggered release-tools workflow remains
an audit. Existing PR, merge, and submission authorization rules still apply.

Vercel needs `CRON_SECRET` in Production and Preview. Once `web/vercel.json` reaches `main`, Production Vercel Cron calls `/api/internal/close-fights` every **15 minutes** with `Authorization: Bearer <secret>`; this interval requires Pro or Enterprise. Vercel Cron runs only on Production, so staging Preview needs the separate **hosted Supabase Cron** job in `supabase/deferred-migrations/20260911153000_supabase_cron_15m.sql`, with Vault `cron_secret` matching the Preview value. The protected route closes due fights and drains notification intents for ending reminders, a conditional final-sync request, and evening social summaries. Verify both schedules before the [notification rollout](notifications.md). Cron delivery is best effort; the next scheduled run is the normal target, not an exact-second guarantee. Opening the app also closes due fights and drains the notification outbox. Never put either secret in git or chat.

Vercel Preview + Production also need the FitFight APNs secrets from [`docs/research/apns-remote-push-plan.md`](research/apns-remote-push-plan.md): `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`, `APNS_TOPIC`, and `APNS_TOKEN_ENCRYPTION_KEY` (separate from Sign in with Apple). Without them the outbox enqueues intents but send stays a no-op.

## What Marc still does

- Be listed under App Store Connect **Internal Testing** so new `preview` uploads appear in TestFlight (no beta review).
- TestFlight → Update when a new _internal_ build is ready (~10–20 min after a `preview` push). Friends Beta is submitted in the same upload; Apple beta review may still delay the public join link.
- Friends: TestFlight → Update, or https://testflight.apple.com/join/wcZKdwVZ after Apple approves. Friends can enable Automatic Updates inside TestFlight.
- Apple account / legal / new secrets if they rotate.
- Say when a production candidate goes to App Review. An agent then fills in the metadata and review information, checks App Store Connect → App Privacy against [privacy compliance](app-store/privacy-compliance.md#app-privacy), selects the build and submits it.

He should **not** operate certificates day to day, open Xcode, or use a Mac for builds.

## Feature branches

After a feature PR merges, CI deletes that branch. `main`, `develop`, `preview`, and `testflight-latest` stay — we ship by merging `preview` into `main`, so GitHub’s “Automatically delete head branches” toggle must stay **off** (it would delete `develop`). `testflight-latest` stores public release metadata (`releases.json`), the builds that contain the update gate (`builds.json`), and `latest.json` for older TestFlight notices; it is not app code.

## Agent limits on GitHub

- On Marc's Mac, `gh` can open and merge PRs, start workflows and push workflow files. In a Cursor cloud session it is read-only for Actions, and PRs go through the PR tool.
- Do not start a workflow or set a secret unless Marc asks. One exception: an agent may run a PR check again when its job never got a Mac. GitHub cancels such a job after 15 minutes or more, with no steps, and does not try again. That happened in 14 of 52 `ios-build.yml` runs from 1 to 22 Dec 2026. A TestFlight or App Store upload still needs Marc.

  ```bash
  gh run list --branch <branch> --workflow ios-build.yml --limit 3   # shows the event, push or pull_request
  gh run view <run id> --json jobs --jq '.jobs[] | "\(.name): \(.conclusion), \(.steps | length) steps"'
  gh run rerun <run id> --failed   # only the jobs that did not pass; repeat if there is still no Mac
  ```

  A release PR (`develop` into `preview`, or `preview` into `main`) can have two `iPhone checks` on one commit: one from the `push` run and one from the `pull_request` run. GitHub marks both as required, so run both again.
- Don’t merge unless Marc asks. Feature PRs go onto `develop`. TestFlight is merging `develop` → `preview`. Production is merging `preview` into `main`.

## After you push app changes

A push to `preview` that touches the app or Fastlane starts TestFlight. Feature-branch and `develop` pushes do not. Tell Marc only after that upload: wait for the TestFlight notification, then **Update**. Tester gets it after processing. Friends wait for Apple beta review on a new marketing version. Check the workflow result before promising a build. Do not ask him to Run workflow.

Both staging and production binaries check `/api/app-release` at launch, on foregrounding, and every minute while active. Every install only offers its channel's newer public `latest`, never an internal/review-only update. While the installed build stays behind, the optional toast ("Ready in TestFlight." or "Ready in the App Store.") appears at most once every three days, including after Close or the 10-second timeout. A newer public release does not restart that interval. Installing another build starts a fresh interval for that installed build. Failed checks clear the toast, and saved locks from older binaries are ignored. No build locks the app. The version line remains on Profile only.

## API compatibility for every change

The app explicitly calls `/api/v1` through `FitFightAPI`. Its marketing version and
build travel separately in `X-FitFight-Version` and `X-FitFight-Build` for
diagnostics; no build is rejected for its version. Database migrations version storage independently. There is currently
no `/api/v2` or automatic selection of an API version from the build number.

Use `/api/v1` for ordinary releases. Decide whether a change is compatible by checking
the requests, decoded responses, and behavior of supported installed apps:

| Change                                                                                  | Required treatment                                                                                                          |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| UI change, new endpoint, or compatible bug fix                                          | Keep the API version.                                                                                                       |
| New optional request field                                                              | Keep the existing behavior when older apps omit it.                                                                         |
| New response field                                                                      | Verify older decoders ignore it; extra fields alone must not expose unsupported behavior.                                   |
| Rename/remove an API field, change its type/nullability/meaning, or make input required | Preserve the existing contract, or introduce an incompatible version for the affected endpoint while retaining the old one. |
| New enum value                                                                          | Check old decoders and behavior; a new value can break an old app even though the field is unchanged.                       |
| Internal column rename/type change, new constraint, or permission change                | Stage the database/backend transition; preserve supported API behavior, old writers, and running backend versions.          |

For a future `/api/v2/fights`, keep `/api/v1/fights` as the old contract while it is
supported. Both handlers may call shared business logic and the same database;
rebuild neither the database nor unrelated routes. Explicitly update the native
request path for that endpoint when needed. Do not add a version router or duplicate
all routes in anticipation of a future change.

For each affected contract, agents must:

1. Read the affected environment's live `/api/app-release` and identify the public,
   internal, and review builds it admits. Preserve legacy behavior too: backend
   enforcement is off on every channel. Inspect the relevant released client code/contracts; the
   manifest identifies builds but does not prove their compatibility. Staging changes
   reach Friends Beta's database on `develop`, before any new TestFlight upload.
2. Describe how old requests and responses remain valid. For storage changes, add
   support first, deploy compatible backend code, backfill and maintain concurrent
   writes consistently, then switch storage usage. Keep the public API shape stable
   when the change is internal. Do not put a later incompatible cutoff in the same
   automatically applied migration batch.
3. Preserve representative requests/responses for affected supported clients. Test
   old requests against the new handlers and new responses against the old decoding
   expectations, alongside the new contract. Schema changes also need those database
   paths checked against the migrated disposable cloud database. Do not overwrite
   the previous contract fixtures to bless a breaking change.
4. Use the [rollout sequence below](#optional-updates-and-database-rollout). Upload,
   approval, and actual installability are separate. Admit the review candidate
   before Apple tests it. Updates are optional, so an installable replacement never
   retires a client by itself: remove behavior needed by older clients only after a
   separately approved compatibility cutoff, and include admitted candidates and
   running backend versions in that decision. A purely internal cleanup can happen
   sooner when all supported contracts remain intact.

Existing CI checks the native database boundary, release selection, update toasts,
shared profile/Fight fixtures, backend tests, and disposable database migrations/RLS.
It does **not** automatically compare every released binary against every new schema
or detect every semantic API break. The SQL guard catches selected destructive SQL,
not all incompatible constraints, renames, or grants. Add regression coverage for the
actual affected contract; follow [AGENTS.md](../AGENTS.md#installed-apps-keep-working).

## Optional updates and database rollout

**Updates are optional on every channel.** TestFlight became optional on 15 Sep 2026; Marc asked on 27 Sep 2026 that App Store installs never be forced to update either. Both backends always serve `enforced: false` and never return `426` for version/build mismatches, even if the publisher still records enforcement in its raw manifest. Authentication and account checks still apply. Build numbers distinguish follow-up releases of the same version. No channel has a minimum supported build.

`fastlane refresh_app_releases` reads Apple availability. A staging build must be valid, unexpired, in `IN_BETA_TESTING`, and assigned to every external group to become `latest` (Friends Beta / public join). The newest registered VALID staging build that is newer than that public latest is `internal` and is also copied into `review` so existing binaries stop prompting Internal testers who already installed it. Production uses only `READY_FOR_DISTRIBUTION` App Store versions and their exact build; `PROCESSING_FOR_DISTRIBUTION` is not installable yet. A registered staging build waiting for or in beta review is separately admitted. For production, the registered build selected in App Store Connect is admitted for review; uploading or submitting it never replaces the public release. The public registry contains the channel, version, build and supported scoring rule. It contains no Apple credentials.

For Apple device scoring, Fastlane registers `source_steps: true` only for builds that
include the `apple_device_v1` reader. The publisher marks `latest` only on an exact match.
After serving that public release, `GET /api/app-release` records the build and
database time once in `private.step_scoring_release`. An internal or review
build alone cannot start the rule. Verify `source_steps_from` in the authenticated
upload context after release. Later releases must leave that timestamp intact.
Old apps can still sync earlier rounds. They need the update to score in rounds
starting at or after that time. Keep the existing native update reminder as
the only update prompt. An internal build can support the rule before the
first compatible public build. See [Fight Steps](backend.md#apple-device-steps-and-history).

Upload workflows still register binaries and the publisher still records an `enforced` flag, but both backends override it, so no upload can restore an API lock. Older binaries ignore `enforced` in their own lock logic: App Store builds up to 1.1.2 (210) still lock themselves once a newer `latest` appears, and deploying the backend cannot clear a lock they already saved. They need to install a build with the toast once.

`.github/workflows/app-releases.yml` refreshes availability every 15 minutes on GitHub-hosted Linux, using the existing App Store Connect secrets. Upload jobs also refresh it. All publishers share `ios-distribution` concurrency and preserve the pointer branch history. GitHub schedules only run once the workflow exists on the default branch; include it in the normal production promotion before relying on updates after Apple review. Scheduling and Apple's availability propagation can delay the toast; the app does not pretend that upload success means installation is possible.

Deployment order:

1. Publish `releases.json` from the cloud workflow before deploying the new version checks. It initially records the existing installable release with enforcement off if that binary predates the gate. The server selects staging or production from the existing `NEXT_PUBLIC_SUPABASE_URL`; client headers cannot choose another release channel. Deploy `/api/app-release` and the compatible backend before distributing the new native build. GET `/api/app-release` still returns `503` when this environment's channel cannot be read. Authenticated commands never read the release metadata. Pad two-part App Store versions (`1.0` → `1.0.0`) so a production row cannot invalidate the staging policy. Never advertise a build that is not actually installable.
2. Database changes must preserve supported API contracts and running backend versions. Internal column renames, constraints, and cleanup do not automatically wait for Apple; stage backend/database changes as needed. During review, preserve the API behavior and information required by both the live app and its candidate. New response fields must be ignored by old decoders; new request fields must not become required for supported clients.
3. After a production build is selected for submission, verify that `/api/app-release` identifies it as `review` before Apple tests it. The live public app keeps working. This check does not submit or release anything.
4. When Apple makes the update installable for Friends Beta (every external group), the publisher makes that exact version/build the advertised `latest` automatically. Production's `latest` is the `READY_FOR_DISTRIBUTION` App Store version. Every install shows an optional update toast only when its channel's `latest` is newer than the installed app. Internal/review builds remain recorded for older clients but are never offered. No channel returns `426 update_required`.
5. Retire API behavior needed by an older app only after a separately approved compatibility cutoff. Optional updates do not establish that cutoff on either channel: preserve installed clients' contracts and do not apply deferred permission removals based on the published `latest`. Older builds keep calling the API until people install a newer one. Internal database cleanup can happen sooner if supported APIs and running backends remain compatible. The release policy does not secure direct table access or replace RLS. Follow existing migration/merge authorization rules.

For the initial profile migration: apply `20260909132922_backend_profile_reads.sql`, deploy
`GET/PATCH /api/v1/me` and the backend using `fitfight_backend_reader`, verify readiness,
then distribute the native build. Preserve old client grants during this stage. Only
later promote the cutoff from [`supabase/deferred-migrations`](../supabase/deferred-migrations/README.md),
after installability, an approved compatibility cutoff, review-candidate compatibility, staging checks, and
old-backend drainage are verified. CI tests both permission states on disposable Supabase.

Verification: Ruby release tests cover review, group availability, expiry, the first gated rollout, internal-only TestFlight latest, and production candidates. Backend tests cover optional metadata on both channels and older builds reaching authentication without a release check. The GitHub-hosted macOS simulator workflow runs `tests/AppUpdateCheckerTests.swift` for TestFlight and App Store toasts, the three-day reminder across relaunches, Close during a check, saved locks from older binaries, stale metadata, and public-only offers. Check both English and French, Close, launch/resume, and the store link on real staging and production builds before shipping. Deploy the compatible backend before distributing a native change.
