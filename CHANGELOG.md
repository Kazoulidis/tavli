# Changelog

Versions follow `MAJOR.MINOR.PATCH`. The server image is tagged with the same number on
`ghcr.io/kazoulidis/tavli` (`:1.10.0`, `:1.10`, `:latest`), and the Android app's `versionName` matches it.
The APK is attached to each GitHub release.

## 1.10.0 — 2027-01-02

Server and Android app (1.10.0, versionCode 24). Update the server first: an older server ignores **Play the games in turn** from a newer app.
Older apps keep working with the new server. The database gains one column; it is added on start, after the usual backup.

- **Play the games in turn.** Portes, Plakoto, Fevga and round again, by itself. Set it on New Match or on the board;
  the next match remembers it and a rematch keeps it. Website, app and API (`inTurn`).
- **Table mode.** For a phone lying next to the board: each player has half of the screen and taps it to score.
  Upright the far half is turned around, sideways they are next to each other. **Rematch** carries on there. Website and app.
- **Share result.** A picture of a finished match, with the score, every round and the rating change, for any app that
  takes pictures. Website and app.
- App: a **Live match widget** for the Home Screen, with the score and clock, or a button that starts a match.
- App: a long press on the app's icon offers **New Match** and the live match.
- Website: added to an iPhone's Home Screen, it has its own icon and opens full screen. The Account page says how.

## 1.9.4 — 2027-01-02

Server and Android app (1.9.4, versionCode 23). The fixes are in the server; the app follows them. They can be updated in any order, and
the database does not change.

- **Changed approval settings count at once, also in a match being played.** A match used to keep the settings from
  when it started. Switching one off also accepts a point or final score that was waiting for you. Your opponent's
  questions stay with them.
- The same for a match that is resumed, extended, re-opened or undone after it ended, and for one whose player is merged
  into someone else.
- A match no longer waits for an answer from someone who lost their account or became a guest.
- Invite and password-reset links stop working when whoever made them may no longer make them.
- A match a phone kept playing without signal also comes back when one of its players was merged meanwhile.

## 1.9.3 — 2026-12-30

Server and Android app (1.9.3, versionCode 22). They can be updated in any order; the database does not change.

- **Head-to-Head of one player.** Pick just one of the two players to see only their pairings; pick both to compare
  them as before. Website and app.
- **The player search in the last places without it:** merging two players (website and app) and adding a rivalry to the
  match notifications (app). When merging, each person shows their matches and whether they have an account.
- App: merging two players asks first, naming who is deleted and who stays. It used to happen at once.
  If the merge is refused, the reason stands by the button.
- Website: two players with the same name are told apart by their username when merging.
- App: **Top rivalries** on Home has its own All time / This year / This month, as on the website.
- App: Match History and Head-to-Head keep the players you picked when you open a match or pairing and come back.

## 1.9.2 — 2026-12-30

Server and Android app (1.9.2, versionCode 21). Update them together: until both are updated they show different
per-game ratings. Ratings are worked out again from the matches, so nothing is converted.

- **Calmer ratings per game.** The Portes, Plakoto and Fevga ratings move a third less with each round, as lucky runs
  weighed too much. Everyone's per-game ratings change a little.
- **A win never costs rating.** When a big favourite only just wins, neither player's rating moves. The Elo rating is
  otherwise the same.
- **New players are marked on the leaderboard:** a rating from fewer than 10 matches has a question mark, as in "1520?".
- Website: **Top rivalries** shows as many pairs as fit beside the leaderboard and ends level with it. It has
  its own All time / This year / This month.
- **The same player search everywhere.** Match History, Players and Head-to-Head find people as New Match does: by first
  and last name or by username, with the ones you played last and play most at the top.
  Website and app.
- The sign-in page no longer has a name as an example in the username field.
- The sign-in, sync, approvals, API and admin tests now run on GitHub too, before a server image is published.
  `npm run test:server` runs them on your own build.

## 1.9.1 — 2026-12-30

Server and Android app (1.9.1, versionCode 20). They can be updated in any order; the database does not change.

- **Usernames are shown with a capital first letter:** `Antonis#00001`. Nobody's sign-in changes, and capitals do not
  matter when signing in or searching for a player.
- **A reminder before a final score counts by itself.** Whoever was asked about it and has not answered gets one more
  notification in the app, about 3 hours before the 24 hours are over.
- **The app starts in light mode and in English**, like the website, instead of following the phone. *Like the phone*
  is still there in the settings, and phones that already have the app keep what they use now.
- **The app tells admins when the server can be updated**, in the Admin Panel. The server itself contacts nobody.
- **API:** players have a `username`, as two of them may share a name, and a match says what was `refused` and by whom.
  Before, a match somebody refused to join looked like a live one.
- **Security.** A photo inside a restored or merged backup is only ever served as a picture; a doctored file could
  have carried a web page that ran as whoever opened it. Sign-in and registration refuse oversized requests, other
  websites cannot show these pages inside their own, and an app's sign-in no longer works as a browser's.
- Newer versions of the app's libraries and of the tools that build and check the project.

## 1.9.0 — 2026-12-30

Server and Android app (1.9.0, versionCode 19). Update both together: the 1.8 app still works with the new server, but
does not show that a match is waiting for an answer. The database is converted at the first start, after a full backup.

- **Approvals.** Four new choices per person, on the Account page and in the app's settings, all off at first:
  - *Ask me before I'm added to a match.* It starts once they agree; a request lapses after 15 minutes.
  - *Ask me to approve the final score.* Until then the match does not count. A no lets play go on, and without an
    answer the score counts after 24 hours.
  - *Ask me to approve each point against me*, and each of their own points that is taken back or changed.
  - *Use my opponent's approval settings when they are stricter*, for points and the final score.
- The question pops up on the website and in the app, and comes as a notification with Approve and Refuse while the app
  is closed. Whoever entered it sees who is being waited for, can cancel it, and is told about a no.
- A match keeps the rules it started with. Entering a point against yourself is your approval, the last point and
  the final score are one question, and an admin can decide for someone who does not answer.
- **The last name can be optional.** Admin Panel → Registration & invites has a new switch, *Last name is required*, on
  as before. With it off, only the first name is needed, and people without a last name are shown as "Antonis". Switched
  back on, the Admin Panel marks those who still need one; they can sign in as before.
- A red asterisk marks the fields that must be filled in when making an account, on the website and in the app.
- Android app: **Check now** in the settings looks for a new version right away, and the icons at the top no longer sit
  lower on Head-to-Head and in the Admin Panel.
- API: a match has `waiting` while something needs an answer, and `cancel` takes it back.

## 1.8.1 — 2026-12-30

Server and Android app (1.8.1, versionCode 18). If 1.8.0 could not be installed on the server, go straight to this one;
the notes for 1.8.0 below still apply.

- **The server image can be pulled again.** Docker refused the 1.8.0 image ("duplicates of file paths not supported"),
  because one file was in it twice. Images are now started once before they are published.
- A player marked as not needing an account keeps only one line about it on their profile, instead of the whole box.
- Android app: every page change is now the same quick fade. Before, going back sometimes slid the page away and
  sometimes faded, and pages took longer to appear.

## 1.8.0 — 2026-12-30

Server and Android app (1.8.0, versionCode 17). Update both together: the older app still syncs and signs in by username, but knows nothing
of first and last names or invites, and its Admin Panel can no longer add or edit people. The new app needs the new
server for these too. Before converting the database, the server saves a full backup as `data/backups/before-update-<time>.json`.

- **First and last names.** Everyone has both, and is shown as "Antonis K.". A last name is shown whole only on
  the profile of someone who switched that on in their account settings.
- **Numbers and usernames.** Everyone gets a number, and the username is always the first name: `antonis#00001`.
- **Signing in** with first and last name, or with the username. The number is asked for only when two people
  would fit.
- **People already here** keep their name and username until an admin fills in their first and last name. The
  Admin Panel marks who still needs it, with a red dot on its button, and they are told their new username once.
- **Invites from everyone.** Players make invite links and QR codes in their settings, which work once and for 15
  minutes. Older links stop working. Admins see who invited whom and can limit invites per player.
- **Register page**, when an admin opens registration in the Admin Panel. `ALLOW_SIGNUPS` is now only its starting
  value.
- **Players added while starting a match** get a red "!" that only whoever added them and the admins see, and can
  be invited from their profile, keeping their matches.
- **Choosing a player** for a match shows the last 4 opponents, then the 4 played most, then a search by name or
  username and a button for a new player.
- **Password reset links**, made by an admin, for 15 minutes.
- Admins can clear **Recent admin changes** and delete a saved backup.

Android app:

- The first time it opens, the app asks whether to use it only on this phone or with a server.
- It can register and use invites itself, by scanning the code or opening the link.

## 1.7.0 — 2026-12-25

Android app (1.7.0, versionCode 16):

- **New version notice**: the app looks on GitHub about once a day, and Settings shows when there is a newer version,
  with a download button and what changed. A red dot on the Settings button points to it. Can be switched off.
- Switches can be tapped anywhere on their row, not only on the switch itself.

Server:

- Library updates: Next.js 16.5.3 and jose 6.3.1.

## 1.6.1 — 2026-12-25

Android app (1.6.1, versionCode 15; the server is unchanged):

- The screen could stay on in the whole app, on any page, after leaving the app during a live match and coming back.
  It now sleeps as usual once you leave the match or pause it.

## 1.6.0 — 2026-12-23

Server and Android app (1.6.0, versionCode 14):

- **Rematch**: for an hour after a match ends, its page has a button that starts another with the same players,
  target and first game.
- **The screen stays on** while a live match is open and not paused. The app has a switch for it in Settings; on the
  website it needs HTTPS and a browser that supports it.

Android app:

- Settings now says that going back from offline mode to your server needs your password again.

## 1.5.1 — 2026-12-22

Server and Android app (1.5.1, versionCode 13): a round of fixes.

Server:

- Head-to-head pages and Match History only looked at the newest 500 matches. Head-to-head now counts every
  match, and Match History shows the real total, 100 matches at a time.
- Statistics are worked out once after each change instead of on every page view.
- A match recorded offline for a player who was meanwhile merged into another is no longer refused.
- Many password guesses sent at the same moment now count towards the sign-in limit.
- API: web pages on other sites can send a key.
- Two people taking the same username at the same moment get a clear message.
- Names sort without regard to capitals and accents.
- Restoring a backup also clears the list of abandoned matches, which referred to the replaced data.

Android app:

- An answer from something other than a Tavli server (such as a Wi-Fi sign-in page) could crash the app; it now
  shows a message.
- Changing a photo during a sync could lose an action waiting to be sent.
- Switching accounts while photos were downloading could mix the two accounts' photos.
- The app no longer syncs every 15 seconds while it is in the background.
- Notifications list the two players in alphabetical order, like the rest of the app.
- Names sort without regard to accents, and head-to-head pages load faster with many matches.

## 1.5.0 — 2026-12-17

Server. The Android app (1.5.0, versionCode 12) only changes its version number.

- **API for your own programs and devices**, such as a scoreboard or an app for another phone: players,
  matches, live scores, and starting and scoring matches, under `/api/v1`. Admins make keys on the Account
  page, view-only or also able to score; a key works only while its admin stays one. Without a key the API
  answers only where `PUBLIC_READ` already opens the website to everyone, and only for reading. `/api/v1/wait` answers as soon
  as anything changes, so a device need not ask over and over. See [docs/api.md](docs/api.md).
- API keys are not in backups; a restore removes them.

## 1.4.2 — 2026-12-11

Android app (1.4.2, versionCode 11); the server only changes its version number.

- The back swipe: the page follows the finger off the screen. Before, it shrank over the previous page and the
  text of the two mixed.

## 1.4.1 — 2026-12-11

Android app (1.4.1, versionCode 10); on the server only the privacy policy changes.

- The "Waiting for matches" notification is gone. To hear about a match as soon as it starts while the app is
  closed, the app now asks for unrestricted battery use instead. Without it, the app looks about every 15
  minutes.

## 1.4.0 — 2026-12-10

Server and Android app (1.4.0, versionCode 9). Update both: with an older server, the app's notifications are up to half a minute
behind while the app is closed.

- **Live match notifications** in the Android app, off until switched on under **Settings → Notifications**.
  While a match is on, a notification shows the score, a running match clock (stopped while paused), the
  round and game, the target, the last round and the head-to-head record. It follows every change and ends
  with the result; tapping it opens the match. On Android 16 it asks to be shown as a Live Update.
- Choose **every match**, or any mix of **your own matches**, **people** and **rivalries**. The bell on a
  player's or a Head-to-Head page does the same.
- Connected to a server, a small background service hears about matches other people score, also with the
  app closed. Android requires a "Waiting for matches" notification for it; a button leads to the switch
  that hides it. The server adds `GET /api/sync/wait`, which answers as soon as something changes.
- Text in the app sits closer together: small text had the line spacing of large text, and with large text
  the W/L boxes cut their letters off.
- A sync still running while you sign in to another account no longer mixes the two accounts' data.
- Greek: the rename dialog's title is translated.

## 1.3.4 — 2026-12-07

Website fixes; the Android app (1.3.4, versionCode 8) only changes its version number.

- The Elo charts (player profile and Head-to-Head) fill their card from the first paint. Before, they were
  drawn 600 pixels wide until the page's script had measured the card, so a slow phone, or a page still
  loading, showed a half-width chart.
- Greek: the charts' "N matches" label, the Head-to-Head "share of round wins" notes and the winning-run
  line are translated. The winning-run line no longer puts "Ο" before every name, and a one-match run
  reads as "won the last match".

## 1.3.3 — 2026-12-07

Server and Android app (1.3.3, versionCode 7). The server adds the `expired_matches` table on start; no other
action needed. Update the app too: the app-side fixes (per-account data, uploaded rounds staying on
screen, Greek-aware names) are in the new APK.

- The unused "default admin password" warning and its database column are gone (the admin/admin seed was
  removed in 1.3.0). The column is dropped on start; backups no longer carry `passwordIsDefault`.
- Players added on **New match** (and from the app's sync) follow the same name rules as the Admin Panel:
  extra spaces are collapsed and names are at most 40 characters. The Android app applies the same rules
  to new and renamed players. A longer name sent by an older app is shortened to 40 characters instead
  of being refused, so the match recorded with it still arrives.
- Names are compared without case or accents, Greek included: "ΜΑΡΙΑ" is the same person as Μαρία
  (before, only A–Z were matched ignoring case).
- Offline play: when the server ends a live match as abandoned while a phone is still playing it
  without signal, the phone's rounds now bring the match back instead of being refused. (New table
  `expired_matches`, created on start.)
- Sync: an action the server cannot apply is refused on its own instead of failing the whole upload,
  which kept the phone from ever syncing again.
- Android app: each server account has its own data, so signing in to another server no longer mixes
  the two or sends one account's waiting actions to the other. Rounds just uploaded stay on screen when
  the connection drops before the download that follows.
- Sign-in safety: the wrong-password limit uses the address the reverse proxy saw (`X-Real-IP`, else the
  last `X-Forwarded-For` entry), so a made-up header no longer gets around it. Two people using the
  same claim invite (or the setup page) at the same moment can no longer both succeed. The page to
  return to after signing in must be on this site, whatever characters the link hides.
- Changing a match's details checks the target (1–99) and the playing time.
- "Wrong username or password." is translated into Greek.
- The privacy policy has a contact address.
- Tests: texts that reach the translator through a variable are marked with `N_("…")` and checked for Greek.

## 1.3.2 — 2026-12-06

Android app (1.3.2, versionCode 6); the server only changes its version number.

- **Fixed:** the app crashed when you pressed **Scan QR code**. Code shrinking removed parts of the scanner
  that it creates at run time; they are kept now. If the scanner cannot start at all, the app says so instead
  of closing.

## 1.3.1 — 2026-12-06

Server and Android app (1.3.1, versionCode 5).

- **Display names and usernames are separate.** Everyone has a display name, shown everywhere. People who sign
  in also have a username, lowercase and used only to sign in. You change your own display name under
  **Account** (no password needed); admins can change anyone's. Sign-up, setup and invite pages ask for both;
  an empty display name becomes the username with a capital first letter. Merging people keeps the kept
  person's display name. Existing accounts keep the names they have.
- The role descriptions in the Admin Panel are translated into Greek.

## 1.3.0 — 2026-12-06

First release meant for people other than its author.

### Server and website
- **First-run setup.** A new database no longer starts with `admin` / `admin`: the first visit opens
  `/setup`, where you choose the admin's username and password.
- **Sign-up and invite links.** Admins can make invite links (and a QR code) for a new player, referee or
  guest, or to give an existing player without a login their own account. Set `ALLOW_SIGNUPS=true` to let
  anyone create a player account from the sign-in page.
- **Wrong-password limit.** After 5 wrong passwords for one account (or 30 from one address) in
  15 minutes, sign-in from that address waits. Applies to the website and the Android app.
- **`AUTH_SECRET` is optional.** Without it the server makes a random one on first start and keeps it in
  the data folder (`auth-secret`).
- **English and Greek.** The website has a language switch (Account page and sign-in page). English and
  the light theme are the defaults.
- **Connect the Android app** card on the Account page: a QR code that fills in the server address and
  username in the app.
- **`/api/health`** returns `{"status":"ok","version":"…"}` for uptime checks; the Docker health check
  uses it.
- **Images for arm64 and amd64.** `ghcr.io/kazoulidis/tavli` is one multi-arch tag, so it runs on a
  Raspberry Pi, an ARM VPS or a normal PC server.
- **Licence:** PolyForm Noncommercial 1.0.0. Free to use, change and share for any noncommercial purpose.

### Android app (1.3, versionCode 4)
- **One app for everyone.** The separate "Tavli Self-hosted" app is gone. Tavli Score starts offline as
  before; connecting to your own server is under **Settings → Advanced → Own server**.
  If you used Tavli Self-hosted (`app.tavliscore.selfhost`), install Tavli Score and sign in again there
  (export a backup first if you kept offline matches in it), then uninstall the old app.
- **Scan QR code** on the Own server page, or open the website's QR code with the phone camera: the address
  and username are filled in.
- The app now asks for the internet permission (used only when you connect to a server).

## 1.2 — Android (versionCode 3)
- Greek translation of the Android app.

## Earlier
- Website, server image and Android app, used by one group of friends.
