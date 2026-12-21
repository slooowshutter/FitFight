# App Review Notes

Prepared 21 Dec 2026 for 1.6.0. `scripts/app-store-release-audit.rb draft` saves this block in App Store Connect. Test the steps on the production candidate before submission.

## Paste into App Review Notes

> FitFight is free Steps competition with friends. No ads, tracking, entry fees, money wagers, payouts, prizes, or medical diagnosis. Optional in-app purchases unlock companion animals. Push permission is optional.
>
> SIGN-IN AND TEST SETUP
>
> Sign in with Apple or Google on two devices. Use a separate account and FitFight username on each.
>
> Apple Health read access and notifications are optional. Sync under Profile → Settings → Connectors → Apple Health. Scores may be zero without access. Tap Not now to skip Fight Marc.
>
> TWO-PERSON REVIEW PATH
>
> 1. On device A, open Profile and note its FitFight username.
> 2. On B, open New → Create and keep Steps. Type a Title (required). Choose Custom, set Start a few minutes ahead and End one hour later. Add A's exact username and an action such as “Loser chooses the next walk.” Finish with Slide to schedule. Preset durations use Slide to start.
> 3. On A, pull down to refresh Fights. Open the invitation and join.
> 4. Sync both devices, then open the Fight. Stats shows steps and ranks. When the group photo appears, tap it to see who is in it.
> 5. After the Fight ends, sync both devices. Only steps during the Fight count. The winner can tap the medal on Profile to see the result on the Wall of Honor.
> 6. Open the Fight's Feed tab, post a note or photo/video, and react or reply from the other account. Its menu offers reporting and hiding an author. The app Feed lists posts across your Fights. Feedback has Bugs, Top, and Report, with optional attachments.
> 7. Tap Friends at the top of Fights to add each other and start a monthly Steps fight.
> 8. Open the other player's profile and tap Block to see the confirmation. Cancel to keep testing together.
>
> IN-APP PURCHASES
>
> Both products are consumables and work with a Sandbox account on the production server.
>
> - Special companion (com.fitfight.mvp.special): open Profile, tap your animal, open the Specials tab, pick any Special and tap Buy for (price). The chosen Special unlocks for good on that FitFight account.
> - Custom character (com.fitfight.mvp.custom_character): open Profile, tap your animal, open the Yours tab and tap Create your own. Describe an animal. Before checkout, accounts without free credits can tap Refer a friend to share a link. One purchase draws three portraits. Pick one for five fitness poses.
>
> FitFight's server records each purchase, so Restore purchases re-syncs it.
>
> Optional notifications include Fight reminders, posts, comments, replies, and reactions. Manage them under Profile → Settings → Notifications.
>
> APPLE HEALTH AND SHARING
>
> Read-only HealthKit access covers steps and other movement data. FitFight uploads step totals, chart checkpoints and private step history. This includes combined iPhone and Apple Watch totals every 15 minutes, plus counts and times for imported and manual entries. Recent steps sync first. Other HealthKit activity stays on the phone.
>
> After public release, new Fights count only steps recorded by iPhone or Apple Watch. Earlier Fights keep their original Apple Health totals, including during review. Private entries never appear in standings. The optional WHOOP connection imports sleep, recovery, strain and workouts separately. It never scores Fights.
>
> Fight participants see each other's username, companion, Fight and daily Steps totals, rank, duration, agreed action, and posts shared with their Fight. Posts reach only the Fights and friends the author chooses.
>
> ACCOUNT DELETION
>
> Profile → Settings → Delete account removes the account, uploaded data, posts and created Fights. It clears local sync progress and signs the user out. The privacy policy describes copies held by support and crash tools.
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
