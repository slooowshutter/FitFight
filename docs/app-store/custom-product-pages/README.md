# Custom product pages

[Open the gallery](index.html). Prepared 18 Oct 2026, not uploaded.

A custom product page is another version of FitFight's App Store page: its own screenshots and promotional text, its own link, and, once approved, its own search keywords. The app and the download are the same. Apple allows 70 per app.

## The pages

| Folder | Page name in App Store Connect | Who sees it | Keywords to assign |
| --- | --- | --- | --- |
| `invite` | Invited | People who tap an invite link (`/j/<code>`, `/r/<code>`) on fitfight.app | None |
| `pet` | Step pet | Searches like "step pet" and "walking pet" | US: `pet`. FR: `animal`, `virtuel` |
| `walking` | Walking challenge | Searches like "walking challenge with friends" | US: `walking`, `walk`, `competition`. FR: `marche`, `challenge` |
| `team` | Group step challenge | Searches like "team step challenge", "group step challenge" | US: `team`, `group`, `race`. FR: `groupe`, `équipe` |
| `default` | Not a custom page | A/B test of the main page (Product Page Optimization) against today's screenshots | Not possible on a test |

Why these searches: on 18 Oct 2026 FitFight was #8 for "step challenges" but not in the top 180 for "pedometer" or "step counter", whose top apps average about 186,000 ratings. "step pet", "walking challenge" and "team step challenge" are searched (Apple autocomplete) and led by apps with few ratings, so a small app can rank. "dare", "bet", "office" and "coworkers" searches return party games, betting and office apps, so they are not used.

Each page has six screenshots (team has five) in English (U.S.) and French (France), at 1206 × 2622 (`1206/`, the size Apple requires for iPhone) and 1320 × 2868 (`1320/`, the 6.9-inch size). No prices, no "free", no Apple device drawings. Paid items carry an "In-app purchase" / "Achat intégré" label.

## Promotional text

| Page | English (U.S.) | French (France) |
| --- | --- | --- |
| Invited | A friend challenged you to a step fight. Join in one tap: Apple Health counts your steps and live standings show who really walks the most. | Un ami vous a lancé un défi de pas. Rejoignez-le en un geste : l’app Santé compte vos pas et le classement en direct montre qui marche le plus. |
| Step pet | Your companion walks with you: it changes pose as your steps add up and stands in for you in every fight. Pick an animal or describe your own. | Votre compagnon marche avec vous : il change de pose au fil de vos pas et vous représente dans chaque défi. Choisissez un animal ou inventez le vôtre. |
| Walking challenge | Start a walking challenge with friends in seconds. Pick 3 days to a month, agree on the loser’s dare, and Apple Health counts every step. | Lancez un défi de marche entre amis en quelques secondes, de 3 jours à 1 mois, avec un gage pour le perdant. L’app Santé compte les pas, à vous de marcher. |
| Group step challenge | Run a step challenge for your office, family or group chat. One code to join, live standings for everyone, and rounds that start again on their own. | Organisez un défi de pas au bureau, en famille ou entre amis. Un seul code pour rejoindre, un classement en direct et des manches qui s’enchaînent. |

## Order of operations

1. **Ship 1.2.0 with the new keyword fields** in [metadata](../metadata.md#keywords). Apple only lets a custom page use keywords from the latest approved version, and the screenshots show 1.2.0 features (fight pictures, Friends, History).
2. **After 1.2.0 is approved**, create the four pages, upload each page's screenshots and promotional text for both languages, assign the keywords above, and submit them. Custom pages are reviewed separately from app versions, usually within a day or two.
3. **When the Invited page is approved**, copy its page ID into the production App Store link for the invite and referral pages in `web/lib/releases/app-download.ts` (append `?ppid=<id>`; staging keeps the TestFlight link). Apple then reports installs from invites separately.
4. **Start the A/B test** of the `default` set against today's screenshots in Product Page Optimization. It runs up to 90 days and needs enough daily visitors to reach Apple's 90% confidence.

## Regenerating

`scripts/app-store-pages/make.sh` rebuilds every screenshot in about a minute. The app screens come from the [app mirror](../../design/source/kit/app.html) with the Companion preview sample people: `build-mirror.py` makes an English and a French copy (the French copy applies the app's own `Localizable.xcstrings` plus `fr-extra*.json` for sample data), `hooks.js` adds an eight-person "Office steps" fight for the group page, `capture.sh` renders each screen at 402 × 874 × 3 in Chrome, and `compose.py` lays out the captions from `pages.json`. Captions use `[...]` for the green part and `|` for a line break. Check `.context/app-store-pages/fr-missing.txt` for French text that was not translated. Keep the mirror equal to the app first: the screenshots are only as true as the mirror.

## App issues seen while preparing these

- The fight review step says "The loser will Plans our next Sunday walk." when the action starts with a capital or a third-person verb (`fight.loser-will`).
- The French app mixes "tu" and "vous" on the same screen (for example "Sam t’a invité" then "Rejoignez maintenant") and still shows "Fight" in a few strings ("dans ce Fight").
- The standings row shows a "-" before every score, which can read as a minus sign next to the orange losing totals.
