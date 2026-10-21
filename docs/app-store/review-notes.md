# App Review Notes

Updated 18 Oct 2026 for 1.2.0, submitted unchanged as 1.2.1 on 19 Oct: Connectors, Friends, Fight Marc and the required fight title, built on the approved 1.1.3 (226) notes. Only Steps leave the phone, AI daily status is off in production, and the text fits Apple's 4,000-character limit. `scripts/app-store-release-audit.rb draft` saves this block in App Store Connect. Test these instructions on the selected production candidate before pasting. This uses the normal two-person product flow, with no reviewer-only mode, bot, hidden username, or shared Apple credentials.

## Paste into App Review Notes

> FitFight is free Steps competition with friends. No ads, tracking, entry fees, money wagers, payouts, prizes, or medical diagnosis. Optional in-app purchases unlock companion animals. Push permission is optional.
>
> SIGN-IN AND TEST SETUP
>
> Sign in with Apple is the only login. Use two reviewer devices and Apple accounts, choosing a different FitFight username on each. FitFight never receives Apple passwords or verification codes.
>
> Onboarding offers read-only Apple Health and optional notifications. Fights work without accessible Steps, but scores may be zero. Sync under Profile → Settings → Connectors → Apple Health. An optional Fight Marc screen offers a 30-day Steps fight against the founder's account; Not now skips it.
>
> TWO-PERSON REVIEW PATH
>
> 1. On device A, open Profile and note its FitFight username.
> 2. On B, open New → Create and keep Steps. Type a Title (required). Choose Custom, set Start a few minutes ahead and End one hour later. Add A's exact username and an action such as “Loser chooses the next walk.” Finish with Slide to schedule. Preset durations use Slide to start.
> 3. On device A, open Fights and pull down to refresh. Open the invitation and join the Fight. A Fight code or shared invite link also lets the second account join.
> 4. On both devices, sync under Profile → Settings → Connectors → Apple Health, then open the Fight. Once it starts, its Stats tab shows participants, totals, the daily chart and rank.
> 5. After the end time, sync both devices again. The result freezes once final Steps arrive; activity after the end time does not count.
> 6. Open the Fight's Feed tab, post a note or photo/video, and react or reply from the other account. Its menu offers reporting and hiding an author. The app Feed lists posts across your Fights. Feedback has Bugs, Top, and Report, with optional attachments.
> 7. Friends, at the top of Fights, lets the accounts add each other; each friendship gets a monthly Steps fight. Tap a name for that person's Player card.
>
> IN-APP PURCHASES
>
> Both products are consumables and work with a Sandbox account on the production server.
>
> - Special companion (com.fitfight.mvp.special): open Profile, tap your animal, open the Specials tab, pick any Special and tap Buy for (price). The chosen Special unlocks for good on that FitFight account.
> - Custom character (com.fitfight.mvp.custom_character): open Profile, tap your animal, open the Yours tab and tap Create your own. Describe an animal. One purchase draws three portraits; pick one, then five fitness poses are generated.
>
> FitFight's server records each purchase, so Restore purchases re-syncs it.
>
> Optional notifications include Fight reminders, posts, comments, replies, and reactions. Manage them under Profile → Settings → Notifications.
>
> APPLE HEALTH AND SHARING
>
> FitFight requests read access to Step Count and other movement data. Steps alone score Fights, and only Steps leave the phone: Apple's merged Steps total and chart checkpoints for each exact Fight window, and daily Steps totals. Other activity, GPS routes, and heart rate stay on the phone. Under Connectors, an optional WHOOP link (needs a WHOOP membership) lets the server read that WHOOP account's sleep, recovery, strain and workouts; it never affects scores.
>
> Fight participants see each other's username, companion, Fight and daily Steps totals, rank, duration, agreed action, and posts shared with their Fight. Posts reach only the Fights and friends the author chooses.
>
> ACCOUNT DELETION
>
> Profile → Settings → Delete account removes the profile, username, uploaded Health data, media, posts, feedback, invitations, memberships, scores and Fights the account created, leaves other Fights, clears local sync state, revokes Sign in with Apple and signs out. Copies already sent to support or crash tools are not deleted automatically; the Privacy Policy explains this.
>
> Privacy Policy: https://fitfight.app/privacy
>
> Support: https://fitfight.app/support
>
> Review contact email: marc@marclamy.com

## Before submission

- Verify the entire path on the exact production candidate. These code-based notes do not prove the production deployment works.
- Apple may request a non-expiring demo account or another immediate-access method. Do not submit credentials for a personal Apple Account.
- Resolve the AI-sharing disclosure/consent and downstream processor-retention questions in [privacy-compliance.md](privacy-compliance.md). Do not claim those gaps are solved by this draft.

## Next App Store version (1.3.0): distance Fights and the Strava code

Prepared 21 Oct 2026. The block above is what Apple reviewed for 1.2.1. The 1.3.0 binary adds Apple Health distance Fights for everyone and the Strava code, which production keeps off (`connect: "off"`, `friendDisplay: false`). Before an agent runs `scripts/app-store-release-audit.rb draft` for 1.3.0, make these four changes in the block above. Together they give 3,998 characters; the script refuses more than 4,000, so shorten something else before you add anything.

1. First line: replace "FitFight is free Steps competition with friends." with "FitFight is free Steps and distance competition with friends."
2. Delete the paragraph "Optional notifications include Fight reminders, posts, comments, replies, and reactions. Manage them under Profile → Settings → Notifications." The first line already says push permission is optional.
3. Replace the first APPLE HEALTH AND SHARING paragraph with:

    "FitFight reads Step Count, distance and other movement data. Steps or distance score Fights, and only these leave the phone: Apple's merged Steps total and chart checkpoints for each exact Fight window, and daily Steps and distance totals. Other activity, GPS routes, and heart rate stay on the phone. An optional WHOOP link under Connectors (needs a WHOOP membership) lets the server read that account's sleep, recovery, strain and workouts; it never affects scores. A Strava connection in this build stays off on production until Strava reviews it; up to 10 TestFlight testers try it first."

4. In the next paragraph, replace "Fight and daily Steps totals" with "Fight and daily Steps or distance totals".

The Strava sentence is there so the code is not a hidden feature (App Review Guideline 2.3.1). Check each sentence against the selected binary and the production server before pasting.

## When production turns Strava on

Only after Strava approves (see [status](../status.md#strava-connection-prepared-21-oct-2026)), and only in an App Store version whose App Privacy declares Fitness ([privacy compliance](privacy-compliance.md#strava-connection-prepared-21-oct-2026)). Replace the Strava sentence above with a STRAVA paragraph that says, in fewer than about 600 characters and cutting elsewhere to stay under 4,000:

- Strava is optional, under Profile → Settings → Connectors → Strava, and needs a Strava account.
- What FitFight copies (activities, profile, totals, zones, clubs, gear, route and starred-segment lists), and that it stores no GPS, maps or home location.
- A Fight that counts Strava is joined by username only, and each member's total reaches the Fight's joined members only after they tap Share and join.
- How a reviewer tests it: two devices, each connected to its own Strava account with at least one public activity.
- Strava's written approval is on file (Guideline 5.2.2), with its date.

Also before that submission: put "Compatible with Strava" in the listing as [metadata](metadata.md#strava-wording-rule) allows, and verify `AFTER_APPROVAL`.

## TestFlight Friends Beta notes for the Strava test

Prepared 21 Oct 2026. Friends Beta testers use the staging server, where `connect` is `testers`. Before the first 1.3.0 build with Strava goes to Friends Beta, an agent saves these in App Store Connect → TestFlight → Test Information. Apple's beta review reads the Review Notes; testers read What to Test. Both describe the test honestly.

**Beta App Review Information → Review Notes:**

> FitFight 1.3.0 adds Fights on distance from Apple Health (rides, runs and walks, swims), for everyone. Members who joined a distance Fight see each other's distance total and daily progress, as in Steps Fights today. The Health permission text says so.
>
> This build also contains a closed test of a Strava connection. Only a list of up to 10 tester usernames on our test server can connect Strava, which is Strava's limit for apps it has not reviewed. Other accounts, including reviewer accounts, see "Strava is in a small test right now" under Profile → Settings → Connectors → Strava and cannot create or join Strava Fights. A tester's Strava Fight is joined only by username invitation, with no code, link or public listing. Each member's Fight total is shown to the other members who joined only after that member taps "Share and join" under a sentence that says exactly what is shown. "Stop sharing" withdraws it at any time. Strava has not reviewed this sharing yet: the test prepares FitFight's submission to Strava's Developer Program review, and a server switch shows each tester only their own Strava numbers if Strava declines. FitFight stores no GPS, maps or home location from Strava. The App Store version keeps Strava off until Strava approves.

**What to Test:**

> New in 1.3.0: Fights on distance. In New, What counts? offers Steps, or distance from Apple Health: rides, runs and walks, or swims.
>
> Strava test: if you are on the Strava test list, connect Strava in Profile → Settings → Connectors → Strava. Then start a Fight that counts Strava and invite other testers by username. Your total shows to the Fight's members only after you tap Share and start or Share and join. Tell us in Feedback when something looks wrong.
