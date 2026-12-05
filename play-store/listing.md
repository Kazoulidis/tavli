# Google Play listing: Tavli Score (`app.tavliscore`)

What to fill in on the Play Console for the **play** flavor (`dist\tavli-play.aab`). This version is
offline only: the manifest removes the INTERNET permission, so the app cannot send anything anywhere.

## Privacy policy

URL: `https://<your Tavli server>/privacy-policy.html`

The Tavli server serves `public/privacy-policy.html` without a login (it is left out of the sign-in
check in `src/proxy.ts`). `play-store/privacy-policy.html` is the master copy; after you change it,
copy it to `public/` and rebuild the image. Replace both `CONTACT_EMAIL` placeholders with the address
you want on the listing before you publish.

## Data safety

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **No** |
| Is all of the user data collected by your app encrypted in transit? | Not asked once you answer No above |
| Do you provide a way for users to request that their data is deleted? | Not asked once you answer No above |

Why "No" is right: Google counts data as *collected* only when it leaves the device. Everything stays
on the phone: names, matches, rounds, player photos (picked with the system photo picker) and
settings. Backup files are written only where the user chooses with the system file picker, and the
app never sends them anywhere. There are no ads, analytics, crash reporters or accounts.

## App content (other declarations)

| Section | Answer |
|---|---|
| Ads | No, the app has no ads |
| App access | All functions are available without special access (no login) |
| Content rating | Questionnaire category "Reference, news or educational"/"Utility"; answer No to everything (no violence, no gambling: it only records scores of games played on a real board, nothing is bet) |
| Target audience | Your choice; 13+ or 18+ keeps it out of the Families policy |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None |
| Data safety | As above |

## Store listing text

**App name:** Tavli Score

**Short description (max 80):**
Score tavli matches: Portes, Plakoto, Fevga. Leaderboard, Elo, head-to-head.

**Full description:**

Keep score of your tavli nights without pen and paper.

• Start a match between two players, to a target score or open-ended
• Log each round in one tap: who won, single, gammon (2) or backgammon (3), and which game (Portes, Plakoto or Fevga)
• Match and round clocks, pause, undo the last round
• Leaderboard with Elo ratings, by all time, this year or this month
• Player pages: win rate, points, gammons, best streaks, time at the board, rating chart
• Head-to-head between any two players, with a calendar of every match
• Add past matches, fix mistakes, merge duplicate players
• Back up everything to one file and restore it on a new phone
• English and Greek, light and dark theme

Everything stays on your phone. No account, no internet permission, no ads.

## Screenshots

`android/app/src/test/screenshots/light/` holds six phone screenshots (1179 × 2340, within Play's 2:1
limit): home, live match, player, head-to-head, match history, settings. The `greek/` set can go on a
Greek translation of the listing. Make them again after a UI change with:

```
cd android
gradlew recordRoborazziPlayDebug
```

Play also asks for a 512 × 512 icon and a 1024 × 500 feature graphic; neither is made yet.
