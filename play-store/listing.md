# Google Play listing: Tavli Score (`app.tavliscore`)

What to fill in on the Play Console for `dist\tavli.aab`. Since 1.3 there is one app: offline by
default, with an optional **Settings → Advanced → Own server** that signs in to a Tavli Score server the
user runs (or their group runs). So the app now has the INTERNET permission, used only for that.

Replacing the old self-host app: `app.tavliscore.selfhost` (Tavli Self-hosted) was never on Play. Its users
install this app, sign in again under Own server, and uninstall the old one.

## Privacy policy

URL: `https://<your Tavli server>/privacy-policy.html`

The Tavli server serves `public/privacy-policy.html` without a login (it is left out of the sign-in
check in `src/proxy.ts`). `play-store/privacy-policy.html` is the master copy; after you change it,
copy it to `public/` and rebuild the image. Replace both `CONTACT_EMAIL` placeholders with the address
you want on the listing before you publish.

## Data safety

Nothing reaches the developer: no ads, analytics, crash reporters or developer servers. Offline, all
data stays on the phone. But a user who connects to a server sends their username, password (at sign-in),
players' names and photos, and matches to **that** server, which Google may count as collection even though
the developer never sees it. The safe choice is to declare it:

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes**: the app allows HTTPS only (Android blocks cleartext by default and the app does not opt out) |
| Do you provide a way for users to request that their data is deleted? | **Yes**: the server's admin deletes people and matches; offline data is deleted by uninstalling |
| Data types | **Personal info → Name** (player names, usernames); **Photos** (player photos); **App activity → Other user-generated content** (matches and rounds) |
| For each: collected or shared? | **Collected**, not shared |
| Processed ephemerally? | No |
| Required or optional? | **Optional**: only when the user connects to a server |
| Why collected? | **App functionality** |

Backup files are written only where the user chooses with the system file picker. Update
`privacy-policy.html` to match (it should say that data goes only to the server the user chooses to
connect to, run by them or their group, not by the developer).

## App content (other declarations)

| Section | Answer |
|---|---|
| Ads | No, the app has no ads |
| App access | All functions are available without special access (no login). Own server is optional and needs the user's own server |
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

Everything stays on your phone, with no account and no ads. Running your own Tavli Score server? Connect to it under Settings → Advanced to share matches across phones and the website.

## Screenshots

`android/app/src/test/screenshots/light/` holds six phone screenshots (1179 × 2340, within Play's 2:1
limit): home, live match, player, head-to-head, match history, settings. The `greek/` set can go on a
Greek translation of the listing. Make them again after a UI change with:

```
cd android
gradlew recordRoborazziPlayDebug
```

Play also asks for a 512 × 512 icon and a 1024 × 500 feature graphic; neither is made yet.
