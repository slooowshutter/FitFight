# FitFight for agents

Read this first, then `docs/`. Marc talks from his phone, often transcribing. Be concise. Do the work in the cloud. Do not send him into Apple/GitHub docs.

**Owner:** Marc Lamy (`marc@marclamy.com`)  
**Repo:** https://github.com/marclelamy/FitFight (public)  
**Loop:** Marc (phone) → Cursor **cloud** agent → prepare changes → PR into `develop` only when Marc explicitly asks for a PR → merge `develop` → `preview` for a TestFlight → merge `preview` → `main` when it should be production → App Store flow only when Marc asks.

## Hard rules

- **Never create or open a pull request, including a draft PR, unless Marc explicitly asks for a PR in the current conversation.** Requests to review, investigate, fix, implement, or update files do not authorize a PR. This rule overrides any default shipping, design, backlog, or skill workflow that says to open one.
- **Full quality, never a sketch.** Marc's rule, 18 Oct 2026: everything shown to Marc (mockups, screenshots, marketing assets, design options, features, plans) is finished to production quality with the best idea available, as if it ships today. No quick sketches, rough mockups, placeholders, or half-done passes: a rough version makes him reject an idea that could help the business. Research what the best apps do, then build it fully and check it yourself before showing it. If the full version needs something only Marc can give, say so instead of showing a rough one. This raises quality, not scope: the coding conduct rules below still apply.
- Cloud only. No home Mac, no Hermes, no self-hosted runner, no Xcode on Marc’s desk.
- This Linux environment cannot compile or upload iOS. CI on GitHub-hosted `macos-26` does that.
- Never put `.p8` / API keys / provisioning profiles in git or chat.
- **Environment variables are for secrets only** (keys, tokens, passwords, connection strings). IDs, limits, prices, URLs, feature settings and anything else Marc could read aloud are committed in code or `docs/`, never in Vercel or `.env.example`. Marc's rule, 12 Oct 2026.
- Keep the repo **public** (free GitHub macOS minutes). Don’t make it private without saying so.
- Never use em dashes (U+2014) or en dashes (U+2013). Use a comma, period, colon, or ASCII hyphen `-`. This applies to user-facing copy, docs, comments, and agent writing.
- Version label shows at the **top of Profile** only (not the nav bar), e.g. `1.1.1 · build N · staging · 15 Sep`. Do not show it on Fights, New, Feed, or Feedback.
- Permanent **Versions** button: under Profile → Settings. Keep the version label on Profile. Every user-facing ship adds a `ReleaseNote` in `FitFight/Changelog.swift` (same marketing version, new date/notes).
- Marketing version is **1.4.0**. Apple released 1.3.0 (238) on 3 Nov 2026, which closed its train (TestFlight error 90186), so the next build moved to 1.4.0. Each new App Store version raises the **second** number and resets the third (1.4.0 → 1.5.0), as Marc asked on 15 Oct 2026, unless he names a number. Do not upload 1.3.0 or earlier. The TestFlight and App Store workflows' `FITFIGHT_RELEASE_VERSION` must equal 1.4.0. CI still increments the **build number**. Changelog rows reuse `1.4.0` until Marc asks for the next version.
- Agents submit to the App Store for Marc. Before the next submission, update App Store Connect → App Privacy for PostHog analytics and session replay: see [privacy compliance](docs/app-store/privacy-compliance.md#app-privacy).
- Every App Store version must **automatically release after Apple approves it** (`AFTER_APPROVAL`), as requested by Marc on 17 Sep 2026. Save that setting when preparing the version and verify it when submitting for review. Existing authorization requirements for PRs, merges, and review submission still apply.
- **Never put a background behind a character.** Every character picture (stock animals, Specials, custom characters) is already a transparent PNG, so the app draws it straight on the screen: no circle, ring, disc, fill, border or tile in SwiftUI, the web app or the mirror. Custom characters included: they are art, not a profile photo. Only a real photo or initials fallback sits in the `FFAvatar` circle. Marc's rule, 18 Oct 2026, after asking many times.
- **The admin dashboard is built on both the iPhone app and the web app, always.** Every admin dashboard change (tabs, cards, charts, tables, controls, data) ships in the iPhone dashboard (`FitFight/AdminDashboardView.swift`, plus the mirror) and in the web admin page (`web/app/app/admin/page.tsx`) in the same branch. Never build it on one only, and never call it "web only" or "iPhone only". Marc's rule, 19 Oct 2026.
- Design tokens live in `docs/design/source/tokens.json` and are copied byte-for-byte into `FitFight/DesignSystem/tokens.json` for the app bundle. Don’t hardcode colours. The current system is **Night/Day with fixed semantic families**: Moss is you/winning, Ember is urgency/losing, and Gold is progress only. There is no accent picker.
- Talk to Marc only for things only he can do: Apple login, GitHub secrets, TestFlight testers, legal, the hosted Supabase dashboard. Agents cannot `workflow_dispatch`. Staging TestFlight uploads only on push/merge to `preview` (plus optional manual `workflow_dispatch` on that branch). Feature-branch, `develop`, and cron do not upload. `main` never uploads to TestFlight. After a `preview` merge, tell Marc a staging build is coming; he opens TestFlight → Update. Do not ask him to Run workflow.
- Never nuke the hosted database. No `supabase db reset` / `db push` against production or `develop`, no `DROP TABLE` / `TRUNCATE` / `DROP SCHEMA` / `DROP DATABASE` unless Marc asked in that chat and the migration starts with `-- allow-destructive`. Never put `sb_secret_...`, `service_role`, or the database password in git, chat, or iOS. Never merge to `main` unless Marc asked to ship to production. Never merge to `develop` or `preview` unless Marc asked. Production migrations apply only after `preview` is merged to `main`.
- **Never delete data.** Marc's rule (29 Sep 2026): FitFight keeps every row it collects. Do not add retention windows, TTLs, cleanup or pruning jobs, or rollups that replace raw rows. The only deletion is a user deleting their own account, which keeps its current behavior; do not change it without Marc. No automatic cleanup is left in the code (30 Sep 2026); a server stops deleting only once it runs that code. See [retention](docs/system-design.md#retention-classes) and [status](docs/status.md).
- Do not create or call app-facing Postgres RPCs (`.rpc(...)`). Server-owned business logic belongs in the TypeScript backend. Small internal Postgres functions used only by RLS policies or triggers, such as signup plumbing, are allowed.
- Every FitFight-owned table in `public` or `private` has a unique, non-null `id` and non-null `created_at` / `updated_at` timestamps. New tables use `id` as their primary key, default timestamps on insert, and maintain `updated_at` on updates. Keep relationship columns such as `user_id` and domain timestamps. Existing compound keys and compatibility aliases remain until a separate safe migration; preserve supported API contracts. See [row conventions](docs/backend.md#standard-row-columns).
- **Agents never read Strava data.** Strava's API Agreement bans putting Strava data, or data derived from it, into AI tools, including a context window (§5.3). So: never select from `private.strava_*`; never read `fight_members`, `fight_score_snapshots` or `fight_participation_records` values of Fights with `metric_source = 'strava'`; never read `server_error_logs` rows from Strava routes. Checks against a live database run scripts that print only booleans, counts, status codes or key names. Never call strava.com with a real token, and open only the developers.strava.com docs and Strava's brand asset downloads; Marc does everything on strava.com. Fixtures are synthetic: never copy a live Strava response into this public repo. Strava data never reaches PostHog events or session replay, the AI daily status, notifications with numbers, the feedback auto-fix agent, or admin charts other than the "Strava spots used, of 10" card. See [Strava connection](docs/backend.md#strava).

## Mobile API and database compatibility: every agent

Before changing an API, native API model, or database schema, read [API compatibility](docs/shipping.md#api-compatibility-for-every-change) and the live rollout evidence in [status.md](docs/status.md#api-and-update-rollout-verified-13-sep-2026).

- **API version, app version/build, and database migration are independent.** Keep `/api/v1` across ordinary app builds. Never put the build number in route URLs or bump the API version on a schedule.
- **Preserve every supported client's contract.** Classify changes by whether an older app can still send its requests, decode responses, and behave correctly. Removing/renaming required API fields, changing types/meaning, or requiring previously optional input breaks compatibility. Additions are safe only when old clients handle them.
- **The backend owns the translation.** Native application data uses `FitFightAPI`; Supabase Auth stays direct. A database rename does not require an app update when the API contract stays intact. If an incompatible API is necessary, add only the affected versioned endpoints, retain the old contract during overlap, and share domain/query logic.
- **Staging also has installed users.** Internal TestFlight and Friends Beta share its database. Before deployment, check `/api/app-release` for each affected environment and preserve `latest`, `review`, and `internal` contracts, plus legacy clients while enforcement is off. A build uploaded for Marc is not necessarily installable by friends.
- **Prepare first; remove later.** Add schema support, deploy compatible backend code, then distribute the app. Keep data consistent through backfills and concurrent writes. Retire required API behavior or client permissions only in a separate rollout after the replacement is installable and required, admitted candidates are compatible, and old backend instances have drained. The update gate does not protect direct table access. Existing deployment/destructive-SQL authorization rules still apply.
- **Prove compatibility for the change.** Preserve regression requests/responses for affected supported clients; test them against the changed backend and, for schema changes, the migrated disposable cloud database. Do not replace old fixtures just to make a breaking change pass. A green typecheck or SQL lint alone is insufficient.
- **Report code, cloud checks, and live deployment separately.** Include the affected contract, supported builds checked, deployment order, and remaining verification. Record current evidence in `docs/status.md`; never infer production readiness from a staging result.

## What exists (2026-08-30)

Current map: [`docs/status.md`](docs/status.md). Sign-in, username, direct-username Steps challenges, Apple Health aggregate sync, invitations, and standings work on staging.

- Native SwiftUI iOS app, scheme `FitFight`, bundle ID `com.fitfight.mvp`.
- First TestFlight upload **succeeded** (build `0.1.0 (1)`). Next prepared release/TestFlight marketing version: **1.4.0**. See `docs/status.md` for uploaded builds and availability.
- Staging TestFlight only on push/merge to `preview` (optional manual `workflow_dispatch` on that branch). No daily cron. Feature branches and `develop` do not upload. `main` never uploads to TestFlight.
- Simulator compile on every PR.
- Approved design source remains in `docs/design/source/`. The app uses Night/Day and one fixed semantic palette.
- Four tabs: **Fights, New, Profile, Feedback**. Requests, persistent friends, money, unsupported Metrics, and dead settings are gone.
- A Fight is Steps, Apple Health distance, or (testers) a Strava metric. Add exact usernames, choose 3 days / 1 week / 2 weeks / 1 month, and optionally name the fight and type the action the loser will do.
- Public privacy, terms and support pages are implemented at `fitfight.app/privacy`, `fitfight.app/terms` and `fitfight.app/support` and linked under Profile → Settings. Deploy them before App Store submission. The Terms page (21 Oct 2026, for Strava) is a draft until Marc approves its wording.

**What works vs fake vs next:** [`docs/status.md`](docs/status.md). Read that before building.

Details: [docs/status.md](docs/status.md) · [docs/product.md](docs/product.md) · [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) · [docs/system-design.md](docs/system-design.md) · [docs/backend.md](docs/backend.md) · [docs/shipping.md](docs/shipping.md) · [docs/history.md](docs/history.md) · [docs/design/source/README.md](docs/design/source/README.md)

[`docs/system-design.md`](docs/system-design.md) is the golden guide for production. Follow it so new work fits. Do **not** implement that document. Do **not** build Apple Health Active Minutes or Workout Count, payments other than the approved Specials purchases, notifications, social, or a broader website until the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) says so. The WHOOP connection (a raw pull of all WHOOP API data) was approved on 18 Oct 2026; WHOOP-based Fights and other WHOOP UI wait for the backlog. The direct Strava connection (raw pull of the connected athlete's Strava data, Fights that count Strava including moving time and activity count, per-Fight sharing behind a code switch, 10 testers, then Strava's review) was approved on 20 Oct 2026 and built on 21 Oct 2026, with Apple Health distance Fights for everyone. FitFight keeps Strava rows like every other row (Marc, 21 Oct 2026). Status and Marc's steps: [Strava connection](docs/status.md#strava-connection-prepared-21-oct-2026). The approved web surfaces are the home, privacy, terms, support, invite and referral pages, plus the signed-in web app at `/app` (the iPhone app in the browser, shadcn UI, same `/api/v1`), which Marc asked for on 15 Oct 2026.

Right now the product is the minimum private Steps challenge, plus Apple Health distance Fights and, for Strava testers, invite-only Strava Fights. Do not restore old mock or experimental surfaces merely because historical design files or database columns still contain them.

Product ideas go in the [Notion Product Backlog](https://app.notion.com/p/3d38907c7ecf816facdff36cb59f463e) (FitFight rows only). Marc says “put X on the backlog”; add a FitFight row there. Do not open GitHub Issues.

## The app mirror: every UI change starts here

[`docs/design/source/kit/app.html`](docs/design/source/kit/app.html) is the whole iOS app in one HTML page: every tab, pushed screen, sheet, drawer, alert, dialog, menu and state, and every button working on fake data. The phone is on the left; the map on the right links straight to any screen or dialog. It must always match the native app on `develop`. How it works: [docs/design/app-mirror.md](docs/design/app-mirror.md).

- **New UI feature or design options:** build them **in `app.html`**, on top of what is there, on the feature branch. Never a new separate HTML page, never AI-generated images: Marc wants to tap the real app on his phone.
- Options go through `variant(...)`: they appear in the map's **In progress** box, each with one line on when it is the right choice and links that open every screen, sheet or dialog the feature touches. Every option uses the same fake data. The first option is **Today** (the app as it is); each other option is today's screen plus one change. See [proposing a feature](docs/design/app-mirror.md#proposing-a-feature).
- Touch **no** `.swift` file and nothing under `FitFight.xcodeproj/` while proposing. That keeps TestFlight quiet until he picks one.
- **When Marc gives the go:** delete the losing options and the `variant(...)` entry so the winner is plain mirror code, then port it to Swift. Open a PR only when Marc explicitly asks for one.
- **Every native UI change updates `app.html` in the same branch**, including fixes and copy changes, and bumps `MIRROR.matches`. When the two disagree, Swift is the truth: fix the mirror. A change with nothing visible (API, sync, models) leaves it alone.
- Check the match with `scripts/app-mirror-check.sh`: it renders the real app in the Simulator and the mirror with the same fake people, side by side. The fake people and fights are `FitFight/CompanionPreview.swift`'s; change both together.
- The phone is an iPhone 17 (402×874 pt, the Simulator's device), with the version line on Profile only and the Fights / New / Feed / Feedback / Profile tab bar.
- When Marc explicitly asks for a PR, give him a clickable link that opens the exact screen (the part after `#` is any route from the map):
  `https://htmlpreview.github.io/?https://raw.githubusercontent.com/slooowshutter/FitFight/<branch>/docs/design/source/kit/app.html#fights/fight?id=duel`
- The other pages in `kit/` are older one-off proposals, kept for history. The design system reference is still `kit/FitFight Design System.dc.html`.

## Cursor Bugbot reviews

- When Marc explicitly asks for a PR, Cursor cloud agents, including Grok, add the `origin:cursor` label. Preserve that label when another agent takes over the work. Conductor/Astra PRs do not get the label just for using AI.
- The selective review workflow requests Bugbot for ready PRs into `preview` or `main`, PRs labeled `origin:cursor`, and same-repository `cursor/*` branches. It retains the label on detected Cursor branches so a later rename does not lose the review policy.
- Once selective routing is activated, Conductor/Astra PRs into `develop` do not need to wait for an optional Bugbot run. Cursor-origin PRs and release PRs need their review completed and findings handled before merging. Existing test and merge authorization rules still apply.
- Activation state, credentials, and release protection are documented in [shipping](docs/shipping.md#selective-cursor-bugbot-reviews). A prepared workflow is not evidence that live routing has been enabled.

## When you change the native iOS app

1. Branch off `develop`. Only when Marc explicitly asks for a PR, open it **into `develop`**. Do not PR into `preview` or `main` unless Marc is cutting that release.
2. Add new `.swift` files to `FitFight.xcodeproj/project.pbxproj` (explicit file list, not a synchronized group). JSON in `DesignSystem/` must also be in the Resources build phase.
3. If users will see it: update [the app mirror](docs/design/source/kit/app.html) to match, and append a `ReleaseNote` in `Changelog.swift` using the current `MARKETING_VERSION` (`1.4.0`). Do **not** change `MARKETING_VERSION` in `project.pbxproj` unless Marc asks or Apple closed the train. CI bumps the build number.
4. Don’t ask Marc to open Xcode or his Mac. Feature-branch and `develop` pushes do not upload TestFlight. A staging build uploads when the change lands on `preview`. Then he opens TestFlight → Update. Do not ask him to Run workflow.
5. Shipping to production is Marc merging `preview` → `main`. Agents do not do that unless he said so in that chat.
6. Merged feature branches are deleted by CI. `main`, `develop`, `preview`, and `testflight-latest` stay. Do not enable GitHub’s “Automatically delete head branches.”

## Coding conduct: all languages

These rules apply to Swift, TypeScript, SQL, scripts, and documentation. The detailed TypeScript rules in the next section do **not** apply to Swift or SwiftUI.

- Do exactly the requested task. Do not add features, options, abstractions, fallbacks, retries, refactors, or cleanup that the request does not require.
- Keep the diff surgical. Every changed line must trace to the request. Match the style of the file being changed.
- Use **four spaces per indentation level**, never two spaces or tabs. Follow the repository `.editorconfig` and `.prettierrc.json` settings when editing or formatting code.
- Remove imports, variables, functions, and files that **your change** makes unused. Do not remove pre-existing dead code unless asked.
- State material assumptions. Ask before coding only when different answers would produce meaningfully different work and the answer cannot be found in the repo.
- For multi-step work, define verifiable success criteria, implement to those criteria, and run the smallest relevant checks.
- When blocked by missing credentials, information, or a product decision, stop and ask. Do not fake, stub, or guess past the gap.
- Report what was completed and verified, what was skipped and why, and what is still needed.

## TypeScript and Next.js: `web/` only, never Swift

Everything in this section applies only to JavaScript, TypeScript, and TSX under `web/`. It does **not** apply to `.swift` files, SwiftUI views, native models, HealthKit code, or Xcode project structure. Do not translate these rules into Swift conventions. Zod is a TypeScript runtime validator; it is not a requirement for native code.

The product scope rules above still win. The existence of this section does not authorize building the website or any deferred backend feature. Use these standards only when the task already calls for work under `web/`.

### Project structure and Supabase queries

- Name JavaScript, TypeScript, and TSX source files under `web/` in lowercase kebab-case: `fight-card.tsx`, not `FightCard.tsx` or `fightCard.tsx`. Keep framework-required filenames such as `page.tsx`, `layout.tsx`, and `route.ts` exactly as required.
- Never create a `web/src/` folder. Follow the root layout used in BlendAI: routes in `web/app/`, reusable UI in `web/components/`, React hooks in `web/hooks/`, and shared or server code in `web/lib/`. Add other root folders only for a real concern such as `sql/` or `supabase/`.
- Keep Supabase client setup in `web/lib/supabase/`.
- Put every function that directly queries the Supabase database in `web/lib/supabase/queries/`. This includes Supabase `.from()` and `.rpc()` calls and raw SQL issued against Supabase.
- Split queries across domain-focused files such as `fights-supabase-query.ts`, `profiles-supabase-query.ts`, and `healthkit-supabase-query.ts`. Write the queries directly in those files.
- Route handlers, components, hooks, and non-data-access domain modules import query functions from `@/lib/supabase/queries/...`; they do not construct Supabase queries inline.
- Database migrations remain in the repository-level `supabase/migrations/` folder. Generated Supabase database types are generated artifacts and must never be hand-edited.

### Tooling and framework

- Run web commands from `web/`.
- Use `npm`, not `pnpm` or `yarn`; `web/package-lock.json` and CI use npm.
- Keep TypeScript strict. Do not weaken `web/tsconfig.json`, add `any`, or use assertions merely to silence a type error.
- `web/package.json` is the source of truth for the installed Next.js, React, TypeScript, and Zod versions. APIs and conventions may differ from training data.
- Before using an unfamiliar Next.js API, read the matching installed guide in `web/node_modules/next/dist/docs/` when dependencies are present. If it is absent, check documentation for the version declared in `web/package.json`; do not install dependencies only to read docs.
- This project uses the App Router and Route Handlers. Follow `docs/system-design.md`; server routes use the Node.js runtime, not Edge, unless the architecture changes explicitly.
- After TypeScript changes, normally run `npm run typecheck` and the relevant tests from `web/`. Run the full `npm test` when the change can affect shared backend behavior.

### Code shape: fewest functions that do the job

Write few, deep functions. One function that reads from top to bottom is often better than many small functions that make the reader jump between them. Do not split a job into pieces only to make each piece look tidy.

Do not extract a function when:

- It has one call site and does not name a meaningful domain concept.
- Its body is one return, object literal, ternary, template string, comparison, `find`, or `map`.
- It only renames, reshapes, unwraps, or forwards a value already held by the caller.
- It exists only to make the calling function look shorter.
- It is speculative and no second caller exists.

Names such as `get*`, `is*`, `has*`, `resolve*`, `normalize*`, `describe*`, `format*`, `build*`, `make*`, `to*`, `compute*`, `with*`, `ensure*`, `prepare*`, `derive*`, and `extract*` often reveal unnecessary single-use helpers. Use one when it has at least two real call sites, hides substantial complexity, or gives a real domain operation a name.

- A normal feature should add roughly 1-3 functions. If a plan needs more than five, simplify before coding.
- Inline single-use short logic as a loop, callback, or local expression.
- Extract when logic has two or more callers, is substantial pure logic worth testing, hides a complex boundary, or names a domain operation readers need.
- Keep a helper file-private until a second module needs it.
- Do not add a new file for a one-line utility.
- Before finishing, count the functions added and inline short single-use helpers.

```ts
// WRONG: three single-use helpers make one flow harder to read
function normalizeFightID(id: string) {
    return id.trim().toLowerCase();
}
function isFinalFight(fight: Fight) {
    return fight.state === "final";
}
function getFightLabel(fight: Fight) {
    return `${fight.name} (${fight.state})`;
}
export function summarizeFight(id: string, fights: Fight[]) {
    const fight = fights.find((item) => item.id === normalizeFightID(id));
    if (!fight) return null;
    return { label: getFightLabel(fight), final: isFinalFight(fight) };
}

// RIGHT: one function keeps the operation visible
export function summarizeFight(id: string, fights: Fight[]) {
    const fight = fights.find((item) => item.id === id.trim().toLowerCase());
    if (!fight) return null;
    return {
        label: `${fight.name} (${fight.state})`,
        final: fight.state === "final",
    };
}
```

### Defensive code: validate boundaries, trust types internally

Validate untrusted data at trust boundaries: HTTP bodies, path and query parameters, database rows without generated types, provider and third-party responses, `process.env`, files, webhooks, local storage, and values typed `unknown` or `any`. Parse once, then use the parsed value internally without repeating the same checks.

Do not add:

- `??` or `||` fallbacks for values whose types say they are present.
- Null checks on parameters typed as non-nullable.
- `typeof`, `Array.isArray`, or property-existence checks on already validated typed values.
- Optional chaining on required fields.
- `try`/`catch` around ordinary internal calls.
- A catch that logs an error and continues with a default value.
- A retry, fallback, or default for a failure that has not been observed or specified.

Business validation is not excessive defensive code. Authentication, authorization, Fight state transitions, scoring invariants, idempotency, and source compatibility are real domain rules. Keep them.

Use the established `apiRoute`, `readJson`, `ApiError`, and `errorResponse` boundary in `web/lib/http.ts` where it fits. Let unexpected internal failures reach that boundary. Catch locally only when the code can recover meaningfully or must translate a known external failure into a stable domain/API error.

### Types and Zod schemas

Default to Zod when a value is persisted or parsed from a runtime boundary. Use plain `type` or `interface` only for compile-time-only structures such as internal UI state, algorithm inputs after validation, and calculated results that never cross a boundary.

#### Placement

- Every new named type, interface, literal-value set, and Zod schema lives in `web/lib/types/<domain>/` and is imported through `@/lib/types/...`.
- This includes API request and response contracts, database boundary schemas, provider payloads, webhooks, environment/config objects, forms, and persisted data.
- Existing files may predate this rule. Do not copy their placement for new declarations. Move an old declaration only when the requested change materially edits or reuses it; do not perform a repo-wide migration as drive-by cleanup.
- A component's own props may stay inline in the component signature. Do not create a standalone `FooProps` or `FooParams` for props used once.
- Small callback parameter types should be inferred. Do not create named types solely to annotate one local callback.
- Generated Supabase database types are generated artifacts. Never hand-edit them.

#### Naming

```ts
export const fightStateValues = ["draft", "live", "final"] as const;
export const fightStateSchema = z.enum(fightStateValues);

export const fightSummarySchema = z.object({
    id: z.string().uuid(),
    state: fightStateSchema,
});

export type FightState = z.infer<typeof fightStateSchema>;
export type FightSummary = z.infer<typeof fightSummarySchema>;
```

- Schemas use `camelCase` plus the `Schema` suffix: `fightSummarySchema`.
- Inferred types use `PascalCase` with no suffix: `FightSummary`, never `FightSummarySchema`.
- Runtime literal sets use a descriptive `Values` suffix and `as const`; derive both the Zod enum and TypeScript union from that one source.
- Do not add TypeScript `enum` or `export enum`. Use a const value array plus `z.enum`.
- Form schemas use `xxxFormValuesSchema`; the inferred type is `XxxFormValues`.

#### Schema rules

1. Export both the schema and its inferred type when data crosses a parse boundary.
2. Define schemas before inferred types. In files with three or more schemas, keep related schemas together and group their `z.infer` exports below them.
3. Derive types from schemas. Do not manually duplicate a Zod shape as a separate interface.
4. Prefer `Omit<z.infer<typeof baseSchema>, "field"> & { field: StrongerType }` over copying a whole shape when an internal type strengthens one field.
5. Use `z.input<typeof schema>` only for the value before coercion or transformation. Use `z.infer<typeof schema>` or `z.output<typeof schema>` after parsing.
6. Use `safeParse` when the caller must branch on validation and return a specific response. Use `parse` only when the established API boundary should convert the resulting `ZodError`.
7. Do not parse data again after a trusted framework, generated client, or earlier boundary has already validated the same value against the same contract.
8. Do not use `as SomeType` as a substitute for parsing untrusted data.

Canonical route-boundary shape:

```ts
const body = await readJson(request);
const parsed = createFightRequestSchema.safeParse(body);

if (!parsed.success) {
    throw parsed.error;
}

const input = parsed.data;
// input is trusted from here; do not repeat shape or typeof checks
```

### TypeScript comments

Default to zero comments. A comment must add information that names and types cannot express.

- Explain why, a domain invariant, a framework footgun, an ordering dependency, or a non-obvious tradeoff. Never narrate obvious code.
- Keep a comment on the exact code it explains. Do not stack multiple comments that say the same thing or leave comments that drift from the implementation.
- Add JSDoc to exported functions and types only when it adds a contract, invariant, unit, trust boundary, or behavior not already clear from the signature.
- Do not add `@param` or `@returns` when TypeScript already expresses the information.
- Use numbered step comments only for routes, runners, and handlers with at least three distinct phases.
- Use large `═══ SECTION ═══` dividers only in files of roughly 300+ lines that mix distinct concerns.
- Use `// NOTE:` immediately before a real footgun. Use uppercase `// TODO:` on its own line for unfinished work.
- When editing code, correct or delete comments made false by the change. Do not add comments merely because nearby code has none.

### TypeScript completion check

Before finishing work under `web/`:

1. Re-read the request and remove unrequested code.
2. Check that runtime inputs are validated once at their boundary and trusted afterward.
3. Check that new shared declarations and Zod schemas are in `web/lib/types/<domain>/` with schema-derived types.
4. Check that every Supabase database query is in `web/lib/supabase/queries/`.
5. Check that short single-use helpers were not added without a real reason.
6. Run the relevant typecheck and tests, then report exactly what passed or why a check could not run.

## Writing style: 80% ASD-STE100

Write about 80% of the way to ASD-STE100 Simplified Technical English (STE). Follow the STE writing rules below. Use the plainest common word, but do not limit your words to the STE dictionary.

Use this style for everything you write to me: answers, explanations, summaries, plans, reviews, and PR descriptions. Do not use it for code, code comments, commit messages, quoted text, or user-facing copy such as app UI text, release notes, App Store text, and fitfight.app pages. User-facing copy keeps its own voice.

### Words

- Choose the short, common word. Write "use", "start", and "because", not "utilize", "initiate", and "due to the fact that".
- Use one word for one meaning. Use the same word for the same thing every time. For example, do not call a build a version.
- Use a one-word verb for an action. Write "check" and "find", not "perform a check" and "figure out".
- Do not use idioms or slang, such as "good to go", "under the hood", or "low-hanging fruit".
- Do not use contractions. Write "do not" and "it is", not "don't" and "it's".
- Be specific. Write "3 tests fail", not "some tests have issues".
- Use technical names exactly, such as `preview`, `FitFightAPI`, and TestFlight. Put code, file names, and commands in backticks.

### Sentences

- Write short sentences. Use a maximum of 25 words in each sentence.
- Write one idea in each sentence. Use "because", "so", "but", and "then" to connect related sentences.
- Use the active voice. Say who or what does the action: "CI uploads the build", not "The build is uploaded".
- Use simple verb forms: the simple present, the simple past, the future with "will", and commands. Write "I fixed the test", not "I have been fixing the test".
- Do not use "-ing" forms when a simpler form works. Write "before you merge", not "before merging".
- Do not remove "the", "a", or "is" to make a sentence shorter. Write "The fix is on staging", not "Fix on staging".
- Do not put more than three nouns in a row. Write "a regression fixture for the API contract", not "API contract regression fixture".
- Do not use semicolons. Write two sentences.

### Instructions

- Write each instruction as a command, with a maximum of 20 words. Write "Tap Update in TestFlight", not "You will want to update the app".
- Write one instruction in each sentence, unless the actions occur at the same time.
- Put a condition before the command, with a comma after it: "If TestFlight shows no update, wait 10 minutes."
- Put a warning before the step it applies to. Give the command first, then the risk: "Warning: Do not run `supabase db reset` against production. It deletes all the data."

### Paragraphs and lists

- Start with the most important information: the result, the answer, or the decision. Then give the details.
- Write one topic in each paragraph. Use a maximum of six sentences in each paragraph.
- Use a vertical list for steps, options, or other complex text. Number the items when the order is important.

### Examples

- Wrong: "I've gone ahead and fixed the standings bug and it's looking good on staging, but since the response shape changed a bit we'll probably want to double-check older builds before this goes to prod."
- Right: "I fixed the standings bug. It works on staging. The response shape changed, so older builds can fail. Before the production release, I will test the supported builds against the new API."
- Wrong: "Once the build's done processing, you'll want to hop into TestFlight and grab the update."
- Right: "When the build is ready, open TestFlight. Tap Update."
