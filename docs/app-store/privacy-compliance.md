# App Store privacy and compliance answers

Technical record updated 23 Sep 2026. Marc authorized the production rollout and App Store submission. The 12 App Privacy categories below are published in App Store Connect, with App Functionality, linked to the user, and no tracking. Steps is the only scoring metric, but the current app also collects private activity/workout summaries, posts, media, and notification data. This record describes technical behavior and submitted answers; it does not establish legal compliance.

## Activity pipeline, prepared 23 Sep 2026

The branch imports accessible Apple-merged daily history, individual supported
quantity/category samples, and workout summaries, including explicit deletion
IDs. Limited source and device metadata accompanies samples. GPS routes and local
anchors stay on the phone. Existing
Health App Privacy answers already include Health linked to the user for App
Functionality, but the revised collection scope and public English/French privacy
policy must be reviewed against the final candidate before App Review submission.
No submission or live policy deployment happened with this branch.

## Google sign-in, prepared 19 Sep 2026

The native Google integration adds Google account identifiers, email, name, and
provider profile-image metadata to the existing account data. These fit the
already-declared User ID, Email Address, Name, and Photos or Videos categories,
with App Functionality, linked to the user, and no tracking. The updated privacy
page is prepared in this branch and must deploy before the app is distributed.
This is a code disclosure update, not a new App Store Connect submission.

## Paid Specials, prepared 21 Sep 2026

The new purchase flow adds **Purchase History**, linked to the user for App
Functionality, without tracking. It stores Apple transaction identifiers, a
random purchase account token, the selected Special, purchase timestamps,
price/currency when supplied, and ownership/refund state. Apple handles payment
credentials; FitFight does not collect card or bank details. Purchase records
remain after deletion with their profile link removed, for reconciliation,
recovery and disputes. The English/French privacy pages and native privacy
manifest include this behavior. Before production submission, add Purchase
History to the published App Privacy answers and review purchase-record
retention with the Account Holder. That App Store update is not yet submitted.

## Strava connection, prepared 21 Oct 2026

The direct Strava connection is code only ([status](../status.md#strava-connection-prepared-21-oct-2026)).
While production keeps `connect: "off"`, the App Store app collects no Strava data: the
production server hides the Strava row and refuses every connection, so the App Privacy
answers above stay correct for that version. Up to 10 TestFlight testers connect Strava on
the staging server; the [Friends Beta notes](review-notes.md#testflight-friends-beta-notes-for-the-strava-test)
say so.

In the App Store version that turns Strava on in production, before it is submitted:

- **App Privacy:** add **Fitness**, linked to the user, for **App Functionality only**, no
  tracking. It covers what FitFight's server copies from Strava: activities with their
  distance, times, elevation, calories, best efforts, laps, zones and heart rate, power and
  cadence streams, plus the athlete's profile, stats, zones, clubs, gear, and the route and
  starred-segment lists. Do not add Analytics as a purpose: Strava data never reaches
  PostHog, session replay or the admin charts. Add no location type: GPS, maps, polylines and
  home location are scrubbed before storage.
- **`FitFight/PrivacyInfo.xcprivacy`:** add `NSPrivacyCollectedDataTypeFitness`, linked, not
  tracking, purpose App Functionality, in the same version.
- **Health:** the existing Health answer already covers the Apple Health daily distance
  totals that distance Fights upload (1.3.0).
- **Privacy Policy:** the Strava section (`fitfight.app/privacy#strava`, English and French)
  must be live on production first. It must keep matching the code: Disconnect stops
  reading, what FitFight copied stays until the account is deleted, and account deletion
  deletes it.
- **Third-party content (Guideline 5.2.2):** record Strava's written approval and its date
  here. Apple may ask for it.
- **Fight content:** other members see a Strava member's Fight total, daily progress and
  place only after that member taps Share. This fits the existing Gameplay Content answer.

## App Privacy

Select **No** for tracking. No data type is used for third-party advertising, developer advertising, data brokerage, or tracking across other companies' apps or websites.

Declare these collected data types:

| App Privacy type      | What FitFight collects                                                                                             | Linked to the user | Purpose           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ | -----------------: | ----------------- |
| Health                | Apple Health Fight Steps, merged daily activity, individual samples, workout summaries, and deletion IDs        |                Yes | App Functionality, Analytics |
| Name                  | Name supplied by Sign in with Apple, when available                                                                |                Yes | App Functionality |
| Email Address         | Apple email, Apple private-relay email, or Google email                                                            |                Yes | App Functionality |
| User ID               | Apple subject, Supabase account ID, FitFight username, referral relationships, and crash-report account identifier |                Yes | App Functionality, Analytics |
| Device ID             | Encrypted APNs device token and its fingerprint for notification delivery                                          |                Yes | App Functionality |
| Photos or Videos      | Profile photo, Fight post photos/videos, and feedback attachments                                                  |                Yes | App Functionality |
| Gameplay Content      | Fights, invitations, membership state, standings, scores, and results                                              |                Yes | App Functionality, Analytics |
| Other User Content    | Fight titles/actions, posts, comments, reactions, companion descriptions, companion names and lines (friends see them on the profile), and uploaded feedback files |                Yes | App Functionality |
| Customer Support      | Support emails, in-app bug/feature reports, comments, and report device metadata                                   |                Yes | App Functionality |
| Other Data Types      | Time zone and limited request metadata such as IP address                                                          |                Yes | App Functionality, Analytics |
| Other Diagnostic Data | Limited server errors, Health sync timing/failure reports, app version and request sizes                           |                Yes | App Functionality, Analytics |
| Product Interaction   | App opens from sync reports, plus PostHog app lifecycle, screen views, taps, key Fight/purchase events and masked session replay |                Yes | Analytics         |
| Crash Data            | Stack traces and related crash diagnostics sent to PostHog                                                         |                Yes | App Functionality |

**Before the next App Store submission (11 Oct 2026, agent task, not Marc):** PostHog now records product analytics and masked session replay (lifecycle, screen views, taps without text, Fight and purchase events, replay with all text and images hidden), linked to the account UUID and username. The submitting agent must update App Store Connect → App Privacy before submitting: Product Interaction linked to the user with Analytics, User ID with Analytics, Crash Data unchanged, no tracking. Verify the answers match `FitFight/PrivacyInfo.xcprivacy` and the published privacy pages, then record it in `docs/status.md`.

Analytics (29 Sep 2026): Marc's admin dashboard shows internal aggregate statistics, such as app opens, signups, Fight activity and average daily Steps. Only Marc sees it. Sync reports are no longer deleted after seven days. Marc must add these Analytics purposes and Product Interaction in App Store Connect before the next App Store submission; the manifest already lists them.

The app does not read the address book, GPS routes, or heart rate, and has no advertising identifiers. PostHog product analytics is first-party and is not tracking. Review uploaded files/video audio, stored referral relationships, and diagnostic timing against Apple's exact categories rather than copying older “no photos/videos” answers.

The app privacy manifest now includes Photos or Videos and Device ID alongside the existing categories, no tracking, and the `CA92.1` UserDefaults reason. Apple spells the photo/video value `NSPrivacyCollectedDataTypePhotosorVideos`. Verify the final archive report, SDK manifests, App Store answers, and both published privacy translations agree. Sources: [Apple privacy-manifest data types](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatype) and [App Privacy details](https://developer.apple.com/app-store/app-privacy-details/).

## Processor behavior and retention responsibilities

- Supabase stores account/application data and uploaded files; Vercel runs the backend. Confirm their live retention settings.
- PostHog receives crash reports, lifecycle events, screen views, taps, key events and session replay linked to the FitFight account UUID when configured. Replay masks all text and images (SDK defaults), so Health values are not recorded. Deleting the app account does not delete existing PostHog records.
- Configured Notion integration copies feedback text, author handle and attachment links to the backlog. An administrator can send reports, comments, device metadata and attachment links to Cursor. These copies have no automatic account-deletion integration.
- OpenRouter generation has no separate AI-sharing consent flow. Its production API key was removed before the 1.1.1 production deployment, disabling AI-generated daily statuses and recaps for this release. The App Review notes state that these features are disabled. Re-enabling generation requires a separate consent and disclosure review.
- Custom characters (20 Oct 2026): the character description, the chosen portrait and names now go from the backend to OpenRouter and the model providers it routes to (Anthropic, Google, OpenAI, Z.ai), under the separate secret `AI_WORKFLOWS_OPENROUTER_API_KEY`, and the drawing prompts and portraits to Microsoft Azure OpenAI (Blend's Sweden, Poland, US and UAE regions). Before, they went to Blend, which used the same kinds of providers. Each call's prompt and answer are kept in `private.ai_steps`. Review the disclosure of AI processors before the next submission, as for Blend.
- Establish how processor-held copies and routine backups are retained and removed. The draft public policy describes the actual deletion limitation; it is not proof that retention obligations are met.

## Age rating

Use these questionnaire answers:

| Question                                                                               | Answer                                                                      |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| User-Generated Content                                                                 | Yes: usernames, Fight titles/actions, posts, media, comments, and feedback  |
| Contests                                                                               | Recurring fitness rankings and winners; confirm the questionnaire frequency |
| Gambling                                                                               | No                                                                          |
| Simulated Gambling                                                                     | No                                                                          |
| Messaging and Chat                                                                     | Yes: Fight posts and threaded replies                                       |
| Social Media                                                                           | Yes: profiles, posts, reactions, and threaded replies                        |
| Health or Wellness Topics                                                              | Yes: Steps challenges and private activity summaries                        |
| Unrestricted Web Access                                                                | No                                                                          |
| Medical or Treatment Information                                                       | No                                                                          |
| Advertising                                                                            | No                                                                          |
| Violence, sexual content, profanity, drugs, alcohol, tobacco, horror, or mature themes | None                                                                        |
| Made for Kids                                                                          | No                                                                          |

The editable 1.1.1 questionnaire now declares Health or Wellness Topics, Messaging and Chat, and Social Media. Existing answers retain User-Generated Content and frequent contests. App Store Connect displays 13+ in 171 countries or regions, with regional exceptions, and 12+ for operating systems earlier than version 26.

## Other compliance fields

| Field                                                      | Answer                                                                                                                                |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Regulated medical device                                   | No: FitFight does not diagnose, prevent, monitor, or treat disease                                                                    |
| HealthKit                                                  | Read-only supported movement history, including individual samples; no Health writes                                          |
| In-app purchases                                           | Paid Specials use non-consumable StoreKit purchases; production sale is disabled.                                                                                                                                  |
| Gambling, entry fees, money settlement, payouts, or prizes | None                                                                                                                                  |
| Advertising / IDFA                                         | None; the app does not request tracking permission                                                                                    |
| Non-exempt encryption                                      | No; `ITSAppUsesNonExemptEncryption` is `NO` and the app uses ordinary platform HTTPS/TLS. Recheck the final archive.                  |
| Third-party content rights                                 | No streamed third-party content. Nunito is bundled under the SIL Open Font License; SF Symbols are used under Apple's platform terms. |
| Sign-in                                                    | Sign in with Apple only                                                                                                               |
| Account deletion                                           | Available in the app under Profile → Settings → Delete account                                                                            |
| Privacy URL                                                | `https://fitfight.app/privacy`                                                                                                        |
| Support URL                                                | `https://fitfight.app/support`                                                                                                        |

Existing account and availability settings were preserved. App Store Connect shows non-trader status, 173 available territories and 2 that cannot sell, standard Apple licensing, the app declared not to be a regulated medical device, and Mac/Apple Vision Pro availability off. The review contact fields are complete. The following remain owner-maintained legal/account facts; this rollout does not change them:

- Individual versus Organization seller enrollment and the correct legal entity.
- DSA trader or non-trader status and any required verified public contact details.
- First-launch countries and regions. A United States-only first release is the smallest compliance surface, but this is a business decision.
- The international App Review contact phone number.
- Whether export documentation is needed for every selected territory, including France.

Do not submit until the production Privacy and Support URLs return `200`, the production backend is live, and every statement above matches the selected binary.
