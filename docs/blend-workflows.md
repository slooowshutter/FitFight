# Blend workflow requests

**Since 20 Oct 2026 the workflows run in FitFight, not Blend: see [AI workflows](ai-workflows.md).**
Blend only finishes runs started before. The app contract, credits, paid and free characters,
admission, recovery and reconciliation below still apply to every request.

Backend and native generation updated 19 Sep 2026. Disabled by default, not
deployed. Marc's follow-up also authorizes the generation screen, phone recovery,
image saving and companion assignment. Marc confirmed that Blend owns permanent image storage. Cloud results for each implementation are recorded in status.md. Deployment, configuration and a real staging generation are still
required before this is described as usable on staging.
Existing OpenRouter recap behavior is unchanged.

Blend owns execution, models, prompts, monetary costs and detailed workflow traces.
FitFight owns authenticated admission, generation credits, safe request history and
reconciliation. The three adapters are Avatar, Five Fitness Levels and Group Photo.
They call `https://www.tryblend.ai/api/v1`; the local Blend development endpoint is
never a FitFight deployment setting. Styles and reference images stay inside Blend.

## App contract

| Endpoint | Contract |
| --- | --- |
| `POST /api/v1/ai/runs` | Start or recover an owned Avatar, Fitness or Group Photo action using a UUID `Idempotency-Key` |
| `GET /api/v1/ai/runs/{request_id}` | Read an owned action; shared leases coalesce status checks |
| `GET /api/v1/ai/allowance` | Read `available`, `reserved`, `avatar_price`, and nullable `fitness_price`/`group_photo_price` |
| `GET /api/v1/ai/library` | Read complete saved image sets owned by the account, using original Blend URLs |
| `PATCH /api/v1/me` with `companion_image` | Select an owned Avatar or Fitness result by `request_id` and `stage` |

All require the normal Bearer token and app headers. Unknown and other users'
request IDs return the same 404. New routes preserve `/api/v1`; existing endpoints,
legacy fixtures and shared error fields keep their contracts.

```json
{
    "workflow": "avatar",
    "parameters": { "description": "A fox wearing glasses" }
}
```

```json
{
    "request_id": "22222222-2222-4222-8222-222222222222",
    "workflow": "avatar",
    "status": "pending",
    "poll_after_seconds": 3
}
```

For `workflow: "fitness"`, parameters are `avatar_request_id` and `identity_details`.
For `workflow: "group_photo"`, parameters are `scene` and an ordered `characters`
array of `{ avatar_request_id, identity_details }` objects. The array requires two
to five distinct characters. The backend resolves saved Avatar library entries owned by the caller, and builds the numbered `cast_roster` in the same order as their
images. Raw URLs, Blend file IDs and other users' generations are not accepted.
Source authorization happens before credit reservation and provider submission.
An already-admitted action remains recoverable after source request cleanup.

This source policy excludes arbitrary profile media IDs and cross-user group
assembly. Group sizes above five and the 20-30-character grid remain outside the
verified scope. Unlinked terminal requests retain their seven-day window. Paid
character requests stay linked to the purchase until account deletion. Saved
library entries retain their original Blend URLs and survive request pruning until
account deletion. Derivative workflows use those same URLs.

`pending` and `running` include the minimum polling delay. `completed` carries
`data.image_url` for Avatar and Group Photo, or five named URLs in `data.resting`,
`data.soft`, `data.average`, `data.fit` and `data.strong` for Fitness. `failed`, `cancelled` and `start_unconfirmed` carry `code` and
`error`, including when HTTP status is 200. Results require one completed image on
an allowed HTTPS Blend host for each expected output. Fitness requires all five
images to validate before consuming its stored price; an incomplete bundle releases
the entire hold. Group Photo accepts one image from `output.group_photo`. Validation
proves the provider envelope and allowed URL, not visual quality or PNG transparency.
Validated completed outputs are saved automatically with credit settlement. Selecting one as a companion is a separate profile update.

The Swift bridge supports `startAvatarGeneration`, `startFitnessGeneration`,
`startGroupPhotoGeneration`, `aiRequest`, `aiAllowance` and `aiLibrary`.
AI calls send an individual trace ID. `FitFightAIError` preserves the request ID and
retry delay and supplies English/French descriptions. App receipt/display telemetry
is outside this scope.

## Native generation and durable images

Profile -> Make it yours -> Create character opens the paid portrait plus fitness
journey and the account's completed character library. One verified EUR 2.99
Apple consumable funds one character, not unlimited starts. The backend saves a
portrait action key and, after that image is validated, a fitness action key.
Closing the app does not interrupt settlement or the background start of the
second workflow. Failed stages can be retried on the same purchase, and a failed
or cancelled portrait can take a new description; an unconfirmed provider start
is held for operator evidence. The old credit routes remain compatible for
existing clients, and Group Photo is not part of the paid character purchase.
These controls do not send HealthKit data to Blend.

For existing credit clients, the native app persists the exact action inputs and UUID key before submission,
then persists the request ID under the account's local key. Closing the screen stops local polling; reopening resumes the same
action. Unknown/network outcomes retain the action. Definite pre-admission
rejections or terminal results let the user start a new deliberate action. A
corrupt local action disables starts instead of risking another paid request.
Account checks prevent delayed responses from updating a different signed-in user.

Blend owns the image files and their durable URLs. FitFight never downloads and
re-uploads them. The backend records each validated URL, owner, request, workflow,
description and stage in `private.ai_library_images`, in the same transaction as
successful credit settlement. This also runs during background reconciliation, so
closing the app does not prevent saving. The request description is private stored
product data; it is not written to HTTP logs. The app only reads the library and
displays the original images through its normal image loader.

`PATCH /api/v1/me` accepts `companion_image: { request_id, stage }`. The backend
looks up an owned Avatar or Fitness result and records its URL and description on
the profile. It rejects arbitrary URLs, someone else's result and Group Photo
selection. A new optional `companion_image_url` response field supports current
native profile, Fight and Feed displays; existing uploaded `avatar` fields retain
their shape and content. Shared identities retain their existing `avatar_url` shape.
Older profile edits preserve the selection when omitted. Choosing a stock/text
companion or uploading another profile photo clears the generated selection.

Avatar and individual Fitness images can be chosen as the custom companion with
one existing profile update. The chosen image appears on existing avatar surfaces.
When a Fitness image is selected, the app finds its saved five-image set and shows
resting, soft, average, fit or strong on Fights, New and You at today's Step bands
below 2,000, 2,000-3,999, 4,000-5,999, 6,000-7,999 and 8,000 or more. It falls
back to the selected static image while the library is unavailable. Group photos
stay in the private library; fight assignment and
cross-user casts need their own product contract. Stock selection and saved text
descriptions remain available. A 1.1.2 release note and English/French copy were added.

## Free characters

Marc's rule (12 Oct 2026): no credits for characters. An account has a number of
free characters. Since 14 Oct 2026 they come only from referrals and admin gifts:
when a referred friend's first Apple Health steps arrive, the referrer gets a
`referral` grant and the friend a `referred` grant, both keyed by the friend's id.
New accounts get no `signup` grant, and every unused free character given before
14 Oct was taken back by one negative `taken_back` grant per account. The admin
gives more (`gift`) from Profile → Dashboard → Admin → Free characters, to one
username or to every account. `private.free_character_grants` keeps every grant.
Remaining = sum of grants minus free characters and free Specials used.

A free character either creates your own animal or unlocks any Special
(`POST /api/v1/me/specials/free`, a `special_purchases` row with `free_claim_key`
and no Apple fields). A free own character is a
`custom_character_purchases` row with `free_claim_key` and no Apple fields, so it
follows the paid flow exactly: three portraits, the owner's choice, five poses,
reconciliation and the two pushes. Neither can be refunded. A free claim saves the
description and portrait rows in one transaction; a replayed key returns the same
character. Each free character costs the Blend runs of a paid one.

The create screen and onboarding show five ideas: one short, funny line and the
portrait the Animal Avatars workflow (published `c405d12d`, version `2b22887c`) drew
from exactly those words on 15 Oct 2026. Marc asked for short lines that are easy to
read, starting from his 70s hippie orangutan: orangutan (`00bc5ac3`), pirate parrot
(`08d77108`), flamingo (`8f3c4bf8`), cowboy pig (`126dfd1c`) and chihuahua (`feb47d58`).
The workflow always draws animals standing on both feet, so lines should not ask for a pose.
The app bundles them as `CharacterIdea-*` on the 352 by 400 companion canvas.

## Credits and balance events

Avatar admission stores a fixed price of **one credit**. Fitness and Group Photo
require an explicit positive `creditPrice` in `blendConfiguration` before new
admission. Neither gets an invented default. The selected workflow price is stored once at admission and is
consumed only for a complete validated result. This is per-workflow settlement,
not a partial charge for each image. New accounts have zero
credits until an explicit grant. There is no starter grant, replenishment or
subscription for this separate credit allowance. Paid characters use an Apple
transaction and zero credit price on each linked run, so the user cannot spend
the character purchase on Group Photo or another AI request. Attempt limits
remain independent of credits. Returning a user credit does not reverse a
provider charge.

| Transition | Available change | Reserved change | When it happens |
| --- | --- | --- | --- |
| Grant | +quantity | 0 | Authorized operator action |
| Reserve | -stored price | +stored price | In the same transaction as admission |
| Consume | 0 | -stored price | Validated image is recorded as completed |
| Release | +stored price | -stored price | Confirmed rejection, failure, cancellation or invalid terminal output |
| Adjustment | Signed quantity | 0 | Authorized compensation referencing an original event |

A hold moves allowance into reserve. It is not charged again at completion. A lost
acknowledgement or uncertain status keeps the hold. Duplicate submissions, status
reads and reopening results create no extra accounting event. The original action,
workflow version and stored price win across retries and configuration changes.

`private.ai_credit_balances` stores current available/reserved amounts and a
per-user sequence. `private.ai_balance_events` records every change with:

- Event ID, user, sequence and database timestamp.
- Kind, bounded reason code, server process or authenticated operator ID.
- Unique operation key, request ID and admission action key where applicable.
- Quantity, plus before/change/after for both available and reserved amounts.
- Original event ID for compensating adjustments.

Transactions lock the balance and commit the event, balance and request transition
together. Constraints enforce nonnegative balances, event arithmetic and unique
reservation/settlement operations. Private integrity triggers reject history
updates/deletes and verify the zero origin, sequence chain and current balance at
commit. These triggers enforce storage invariants only; admission and accounting
policy remain TypeScript. No app-facing Postgres RPC is used.

Credit history lasts for the account's lifetime, following the existing canonical
history policy in `system-design.md`. Seven-day terminal request pruning never
deletes its balance events. Retained action keys also prevent replay of pruned
paid actions: the old key returns `ai_request_expired`. An intentionally new action
needs a new key. Account deletion removes requests, caller windows, balance,
events and user-linked HTTP logs through the existing profile cascade. Shared
provider spending counters remain. There is no separate monetary ledger or new
account-retention exception.

## Admission and recovery

Per user: three starts per rolling minute, twenty per UTC day, one unresolved
request and sixty start/status calls per fixed minute. Explicit shared daily,
concurrent and HTTP-request limits also apply. Starts and reads both count toward
the shared Blend request cap and honor observed remaining/reset/cooldown headers.
Attempt counters are conservative and are not refunded after provider failure.
They cap attempts, not monetary spending.

The backend looks up the action before checking whether new starts are
configured. Recovery still works with removed start configuration. New reservations and provider submissions remain blocked. Reusing a
key with changed input is a conflict. A different action while one is unresolved
returns `ai_in_progress` with the owned request ID.

Requests use a thirty-second start lease and fifteen-second poll leases. Only the
current lease can record a result. Submission intent is recorded immediately
before the paid POST, without holding a database transaction open during HTTP.
Lease expiry never authorizes another POST. A late acknowledgement can attach its
run ID while the original lease token remains. Unknown starts keep both their
credit hold and unresolved-capacity slot until reconciled.

## Durable timing and bounded diagnostics

Requests store creation, admission, submission intent, acknowledgement, terminal
observation and credit settlement timestamps. `provider_completed_at` separately
records Blend's optional `completed_at`; it is never filled from server observation
time. Requests retain workflow/version, Blend run identity, normalized state,
safe failure code, source request IDs, selected price and credit state. Legacy rows admitted before
this migration retain price zero/state `none` and unknown milestone values rather
than fabricated history.

Each AI HTTP call uses `X-FitFight-Trace-ID`, returned with `Server-Timing`.
`private.ai_http_logs` links app, backend/operator/reconciler and Blend calls using
trace/request/run IDs. It records actual HTTP status where available, elapsed
milliseconds, safe upstream status/code, prepared response state and whether an
action was submitted, recovered, observed or rejected. Terminal HTTP 200 failures
are recorded too. No credentials, raw descriptions, request/response bodies, image
URLs or model traces have log fields.

Logs are limited to nine summaries per invocation and kept for the life of the
account (never-delete rule): nothing prunes them. Logging
failure emits only an operation/trace marker and does not change an already saved
result. Existing shared 5xx diagnostics retain their existing behavior, now with
safe AI identifiers. Platform console retention is separate from the private HTTP
log retention. A prepared response does not prove that the phone received it.

## Reconciliation and operator procedure

Background progress runs on [Vercel Workflow](https://vercel.com/docs/workflows) (`web/lib/workflows/ai.ts`), not a
per-minute cron. Each confirmed run, FitFight or Blend, gets its own watcher run (`aiRequestWorkflow`, started by `startAiRun`)
that sleeps until the row's next poll time, then reads it with the same status decoder, shared provider limits,
leases and atomic settlement as phone polling. It bypasses only the user's caller counter, polls no tighter than
every 20 s (15 s for suggestion batches), and is admitted only while the shared minute window is under half its
limit, so the phone's own polling keeps priority. When a paid character's run settles, that character advances in
the same workflow; a deferred start retries in its own `characterWorkflow` with backoff. Claims, portrait choice
and a deferred `/advance` also start `characterWorkflow`. A fixed hook token per row lets only one run own it, so
starting one twice is harmless. Concurrent workflow/phone reads cannot settle twice.

`GET /api/internal/ai/reconcile` is now an hourly safety net (minute 17), authenticated with `CRON_SECRET` (or the
existing `FITFIGHT_CRON_SECRET` alias). It does no Blend work itself: it starts a workflow for every unresolved
request and every purchase that still needs a stage or a push (each exits at once if one already owns the row),
and advances up to ten older characters' first suggestion batch.
[Vercel cron targets production deployments](https://vercel.com/docs/cron-jobs) only, so
`.github/workflows/ai-reconcile.yml` calls staging hourly (and production as a backup) with the one repository
secret `CRON_SECRET`, the same value as every Vercel environment. Without it both targets are skipped.

New-start disabling does not disable reconciliation. Keep the key and shared
provider limits present while known work remains. Status reads use the saved
workflow/version and price, so removing a current publication/price setting does
not strand admitted work. Expired starts
are marked unconfirmed, never inferred to have failed. Recovery never uses time
alone as evidence for a credit return or paid replay.

The operator endpoints use a verified user Bearer token whose Auth UUID matches
`FITFIGHT_ADMIN_USER_ID`. They do not trust editable user metadata, client actors,
cron credentials or service-role client access. There is no operator UI.

To grant credits, call `POST /api/internal/ai/credits` with:

```json
{
    "kind": "grant",
    "user_id": "11111111-1111-4111-8111-111111111111",
    "operation_key": "33333333-3333-4333-8333-333333333333",
    "quantity": 3,
    "reason": "explicit_grant"
}
```

This is an example operator action, not an automatic allowance. Reuse its operation
key after a lost response. The response identifies the original event and sequence.
For a correction, use `kind: "adjustment"`, a nonzero signed `change`,
`compensates_event_id`, reason and a new operation key. Reserved credits are changed
only through the associated request lifecycle. Never edit historical events.

For an unknown start:

1. Locate its request, submission time, workflow/version and correlated HTTP logs.
   Check Blend run history or provider support evidence, including any late run ID
   in the acknowledgement-persistence failure diagnostics. Ensure the original
   server invocation has ended before deciding that no execution was accepted.
2. If a run is found, verify it belongs to this request and exact saved publication.
   Call `POST /api/internal/ai/requests/{request_id}/recover` with
   `action: "attach_run"`, `run_id`, a UUID `operation_key` and an `evidence`
   reference such as `blend-history:run-42`. This retains the hold and queues a
   normal bounded status read; it does not submit work or accept an unvalidated
   output. One run cannot be attached to multiple retained requests.
3. Only with reliable evidence that nothing was accepted, use the same endpoint
   with `action: "confirm_not_accepted"`, a UUID operation key and a provider
   evidence reference such as `blend-support:case-42`. It records a failed request
   and releases the hold atomically. Elapsed time, a timeout or an ambiguous 404 is
   not that evidence. If uncertain, leave the hold untouched and investigate.
4. Retry an operator decision with the exact original key/body. Conflicting
   decisions are rejected. Stale server leases cannot overwrite the decision.

Evidence values are bounded identifiers, not copied prompts, provider bodies or
support conversations. Do not put tokens in shell history or documentation.

## Configuration and rollout

Apply the Blend migrations through the authorized pipeline:

1. `20260917003356_blend_workflow_requests.sql`
2. `20260918142724_blend_credit_history.sql`
3. `20260918154236_ai_companion_library.sql`
4. `20260923141441_standardize_ai_row_columns.sql`, after the existing
   `20260919131732_standard_row_columns.sql` migration
5. `20260924004156_paid_custom_characters.sql` for one purchased character per
   verified Apple consumable

Then deploy compatible backend code with starts disabled, configure and verify the
scheduler, perform the required cloud checks, authorize explicit grants and verify
one staging generation before activation. This foundation has never been deployed;
if an earlier request-only backend exists in an environment, keep it disabled and
drain old instances before allowing any credit-bearing request. That older writer
cannot settle the new credit constraint. Distribute the native UI only after the staging backend and image library are ready.

Environment variables hold secrets only. Every other Blend setting is committed
in `blendConfiguration` (`web/lib/types/ai/workflow.ts`) and is the same on
every environment. Changing one is a code change that ships with a deploy.

| Setting | Value |
| --- | --- |
| `limits.globalDailyStarts` | 500 shared starts per UTC day; description checks do not count |
| `limits.globalDailyChecks` | 150 free description checks per UTC day for everyone together |
| `limits.globalConcurrentRuns` | 20 unresolved runs |
| `limits.providerRequestsPerMinute` | 600 shared start/read calls (60 while every run was on Blend) |
| `workflows.avatar` | ID below, latest published version, price 1 |
| `workflows.fitness` | ID below, latest published version, price unset |
| `workflows.group_photo` | ID below, latest published version, price unset |
| `workflows.companion_lines` | ID below, latest published version, price unset (free character work) |
| `workflows.prompt_check` | ID below, latest published version, always free (checked before buying) |

Omit `versionId` to run the latest published version. Omit `creditPrice` to keep
credit-funded starts for that workflow closed; paid characters never use it.

| Variable | Requirement |
| --- | --- |
| `BLEND_API_KEY` | Deployment-only key; verify access and provider limits |
| `APPLE_IAP_ENVIRONMENT` | `Sandbox` on staging, `Production` on production; App Review accounts retain their configured Sandbox shelf |
| `FITFIGHT_ADMIN_USER_ID` | Existing environment-owned operator Auth UUID |
| `CRON_SECRET` | Authenticates the hosted reconciler |

The three limits have no invented defaults. They were taken from the values set on
Vercel for Development and Preview on 12 Oct 2026. Choose them from the actual
deployment key's limits and allowed spending. A start cap is not a guaranteed
monetary budget without a verified maximum workflow cost or provider-enforced
spending cap. Initial grants and provider spending policy still require an
explicit decision before use.

Read-only publication inspection on 24 Sep confirmed zero validation errors and
these current versions. The workflow IDs are in `blendConfiguration`;
both credit prices remain unset. On an authorized `develop` merge, the hosted
`custom-character-iap.yml` job prepares the one consumable at EUR 2.99 in the
French base territory. The Paid Apps Agreement, banking and W-9 remain pending;
product creation is not proof of a usable TestFlight checkout. Keep both flags
off until the database, backend, Apple product and Sandbox purchase path are
verified. Existing completed consumables restore from the FitFight account;
StoreKit's unfinished transaction stream recovers undelivered purchases.

| Workflow | Published ID | Pinned version | Provider input labels | Output labels |
| --- | --- | --- | --- | --- |
| Avatar | `c405d12d-fa25-4e67-8d4d-8336e741cbbc` | `56ebf8a4-7a91-47d9-a041-438c6dec4118` | `describe_your_animal` | `avatar` |
| Five Fitness Levels | `fa770c5b-25ba-46cc-a758-a08aeebc1c92` | `cf9177c3-9ba5-4a53-87df-e8e304490f43` | `character_portrait`, `identity_details` | `resting`, `soft`, `average`, `fit`, `strong` |
| Group Photo | `f740d71e-06fe-41d4-a92d-a85c90abd3f9` | `2d6e0596-14c5-4ba2-948f-642bae407815` | `character_portraits`, `scene`, `cast_roster` | `group_photo` |
| FitFight Companion Lines | `8df8fe50-aefb-4855-b421-7bfc89f7e825` | `2358f106-e3c6-47c6-9920-fccd5c6fd409` | `character_portrait`, `description`, `language`, `avoid` | `options` |
| FitFight Prompt Check | `6d906477-6606-436e-95aa-b627d7fafbde` | `47eadd2b-2441-4666-a5d1-a4b8c3d703a2` | `description`, `language` | `check` |

Companion Lines (15 Oct 2026) is published from source workflow
`009abf71-601e-444c-a8d0-1dc3fb601597` and runs
`openrouter:anthropic/claude-opus-5.5` with low reasoning. One run costs about
$0.02 and takes 40 to 55 seconds. `options` holds a JSON part, or text with
that JSON, of exactly four `{ name, line }` pairs; anything else fails the run as
`ai_invalid_result`. See [backend](backend.md#companion-names-and-lines-prepared-15-oct-2026).

Prompt Check (16 Oct 2026) is published from source workflow
`7698d31a-3b2f-4577-a198-d192ad7fa617` and runs `openrouter:anthropic/claude-haiku-5.5`
with no reasoning. Version 2 tells it never to mention AI and to speak as FitFight ("we"); the app never says "AI". One run costs about $0.0006. Five test runs took 44 s, 46 s, 62 s,
1 min 50 s and 2 min 52 s; the slow ones ran at the same time as others. `check` holds a
JSON part, or text with that JSON, of `{ note, variations }` with exactly three
variations. See [backend](backend.md#character-prompt-check-prepared-16-oct-2026).

The older Avatar version `bbf425cb-1c8a-4dfa-9f0d-637f22e8f4e1` retains its original
`variable:prompt:user_request` input mapping. Saved requests always use their own
version, never a newly configured pin. Both Avatar versions have the same validated
output shape. Any future shape change needs a saved-version-compatible decoder.

Existing completed runs confirmed one Avatar image, all five Fitness images and
one Group Photo image, all on `supabase.tryblend.ai`. The inspected Fitness run was
a draft run without a published-version ID. Marc reports that the successful image
runs were performed on the Blend local branch and that production authentication
and polling work. Neither those observations nor this inspection verify new
production generations with the latest published versions, the FitFight deployment
key or the enabled FitFight pipeline. No paid run was started in this task.
Provider references: [Start a response](https://docs.tryblend.ai/endpoint/start-a-response)
and [Get a run](https://docs.tryblend.ai/endpoint/get-a-run).

## Errors and verification

Existing `{ "error": "...", "code": "..." }` responses remain valid. AI failures
may add `request_id` and `retry_after_seconds`; a known delay also sets `Retry-After`.

| Code | Client behavior |
| --- | --- |
| `ai_insufficient_credits` | Explain that no available allowance remains |
| `ai_request_expired` | Old action cannot be replayed; a deliberate new action needs a new key |
| `ai_rate_limited`, `ai_daily_limit` | Respect the user limit and retry delay |
| `ai_in_progress` | Resume the existing request |
| `ai_request_conflict` | Keep the original key/input association |
| `ai_busy`, `ai_unavailable` | Respect service availability and any delay |
| `ai_status_unavailable` | Read the same request again |
| `ai_start_unconfirmed` | Preserve the action; never automatically submit again |
| `ai_failed`, `ai_cancelled`, `ai_invalid_result` | Display the terminal failure |

Unit tests cover real HTTP transport with fake responses, domain recovery,
validation, operator authorization, safe correlation and bounded reconciliation.
The cloud database suite covers concurrent last-credit requests, duplicate grants,
reservations and settlements, compensation, rollback integrity, every event chain
and stored balance, zero allowance, ownership, disabled recovery, unknown holds,
abandoned-run completion, cleanup and deletion. pgTAP checks private privileges and
RLS. The removed upload/attachment tests have been replaced by a database scenario
that asserts exact Blend URLs, no image download or Storage call, complete automatic
saving, ownership, profile selection and survival after pruning. Five overlapping
mock tests were removed where the real database or HTTP transport already checks
the same rule. Core accounting, duplicate-start, recovery and old-client assertions
remain. Expectations should change only when the intended behavior changes; explain
that change in the diff. Refactoring alone is not a reason to change them.
Shared unchanged AI fixtures plus the new allowance fixture feed backend and
hosted Swift contract tests. Additional Fitness and Group Photo fixtures cover the
new results without replacing the old Avatar fixtures.

See `docs/status.md` for executed checks and remaining cloud/live proof. Release promotion still follows AGENTS.md: a PR requires Marc to explicitly ask
for one, and release branches require separate merge authorization. Production needs its own authorized rollout and release
manifest check; a staging result is not production readiness.
