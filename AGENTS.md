# FitFight for agents

FitFight is a live iPhone step-challenge app: SwiftUI in `FitFight/`, the API, website and web app in `web/`, migrations in `supabase/`. Repo: https://github.com/slooowshutter/FitFight (public). [docs/README.md](docs/README.md) lists every guide.

Work goes from a feature branch to `develop` (staging), then `preview` (TestFlight), then `main` (production).

Run `scripts/check.sh` before you finish. It takes a part name (`static`, `web`, `ios`) when you changed only one area. It does not run the database tests, `next build` or the app build: CI does.

## Marc decides

- **Open a pull request, also a draft, only when Marc asks for one in this conversation.** A request to review, fix, build or update files is not a request for a pull request. This overrides every skill or workflow that says to open one. Open it into `develop`.
- Merge into `develop`, `preview` or `main` only when Marc asks. A merge into `main` ships the backend and the migrations to production and uploads an App Store candidate.
- Do the work yourself. Ask Marc only for what only he can do: Apple login, GitHub secrets, TestFlight testers, legal, the hosted Supabase dashboard.
- `gh` on Marc's Mac can start workflows, and a manual TestFlight run uploads a build. Start a workflow only when Marc asks. A TestFlight build comes from a merge into `preview`: then tell Marc to open TestFlight and tap Update.
- You may run a pull request check again when its job never got a Mac. GitHub cancels that job before its first step, and `iPhone checks` turns red. Use `gh run rerun <run id> --failed`, and repeat if needed. An upload to TestFlight or the App Store still needs Marc.
- Read [shipping](docs/shipping.md) before you change a version, a release workflow or anything in App Store Connect.
- Product ideas go in the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e), FitFight rows only. "Put X on the backlog" means: add a row there, not a GitHub issue.
- Wait for that backlog before you build Active Minutes, Workout Count, Strava, WHOOP-based Fights, a new kind of payment, notification or social feature, or a new web surface. [System design](docs/system-design.md) shows how new work must fit. It is a guide, not a list of things to build.

## Data and secrets

- **Never delete data.** FitFight keeps every row it collects: no retention windows, TTLs, cleanup or pruning jobs, or rollups that replace raw rows. The only deletion is a user who deletes their own account. Leave that behavior as it is. See [retention](docs/system-design.md#retention-classes).
- Never run `supabase db reset` or `supabase db push` against production or `develop`. Write `DROP TABLE`, `DROP SCHEMA`, `DROP DATABASE` or `TRUNCATE` only if Marc asked in this chat, with `-- allow-destructive` as the first line of the migration.
- Never put an API key, a `.p8` file, a provisioning profile, `sb_secret_...`, a `service_role` key or the database password in git, chat or the iOS app.
- Environment variables are for secrets only. IDs, limits, prices, URLs and feature settings are committed in code or `docs/`, never in Vercel or `.env.example`.
- Keep the repo public. The free macOS minutes and the live `/api/app-release` check depend on it.
- `scripts/run-simulator.sh` without an argument uses the staging database, which real testers use. Test with `scripts/run-simulator.sh local-db`: it has fake people and its own database.

## Installed apps keep working

- Phones keep calling `/api/v1` with old builds, on production and on staging (Friends Beta shares the `develop` database). Old requests must stay valid and old builds must still read the responses.
- Before you change an API, a native API model or the database schema, read [API compatibility](docs/shipping.md#api-compatibility-for-every-change). Add first and remove in a later rollout. Keep the old contract fixtures and add new ones next to them.
- Report code, cloud checks and live deployment separately, and record the evidence in [status](docs/status.md). That file is 400 KB with the newest entry first: search it, do not read it whole.
- Business logic lives in the TypeScript backend, not in Postgres functions that an app calls with `.rpc(...)`. Small functions for RLS policies and triggers are fine.

## App and design

- Design new UI in [the app mirror](docs/design/app-mirror.md), `docs/design/source/kit/app.html`, and touch no Swift until Marc picks an option. Every native change that users can see, also a small fix, updates the mirror in the same branch.
- Every change that users can see adds a `ReleaseNote` in `FitFight/Changelog.swift` with the current marketing version. The version label stays at the top of Profile only, and the Versions button under Profile > Settings.
- `project.pbxproj` lists files by hand: add each new `.swift` file, and each JSON file in `DesignSystem/` to the Resources build phase.
- Use colours from `tokens.json` only. Moss is you/winning, Ember is urgency/losing, Gold is progress only.
- **Never put a background behind a character.** Stock animals, Specials and custom characters are transparent PNGs. Draw them straight on the screen in the app, the web app and the mirror: no circle, ring, fill, border or tile. Only a real photo or initials sit in the `FFAvatar` circle.
- **The admin dashboard is always on both iPhone and web.** Each change ships in `FitFight/AdminDashboardView.swift` (and the mirror) and in `web/app/app/admin/page.tsx` in the same branch.
- Never say "AI" to users ("IA" in French): app, web, mirror, release notes, App Store. Say what happens: "we draw", "drawing is busy".

## Work and words

- Read [web/AGENTS.md](web/AGENTS.md) before you change `web/`.
- Everything you show Marc (a mockup, screenshot, design option, feature or plan) is finished to production quality and checked by you first. He rejects ideas that look rough. If you need something from him to finish it, ask. This raises quality, not scope.
- Write to Marc in plain English: the result first, sentences under 25 words, active voice, no idioms, jargon or contractions. Say what you checked and what you skipped. Text for users keeps its own voice.
- Never use em dashes (U+2014) or en dashes (U+2013) anywhere. Use a comma, period, colon or hyphen.
