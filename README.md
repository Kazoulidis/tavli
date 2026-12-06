# Tavli Score

A score tracker for backgammon (τάβλι) matches: Portes, Plakoto and Fevga, in English and Greek.

- **On one phone:** the Android app works fully offline, with no account and no server.
- **For a group:** run the server (one Docker container, one SQLite file) and everyone scores and follows
  matches from the website or the app, which keeps working with no signal and syncs later.

Jump to: [Screenshots](#screenshots) · [Running a server](#running-a-server) · [Android app](#android-app) ·
[Development](#development) · [Licence](#licence)

## Screenshots

The Android app (the website has the same pages). These are drawn by the screenshot tests from made-up
sample data, so they always match the current code.

<table>
<tr>
<td align="center"><img src="android/app/src/test/screenshots/light/1-home.png" width="200" alt="Home and leaderboard"><br><sub>Home and leaderboard</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/2-match.png" width="200" alt="Live match"><br><sub>Live match</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/3-player.png" width="200" alt="Player"><br><sub>Player</sub></td>
</tr>
<tr>
<td align="center"><img src="android/app/src/test/screenshots/light/4-head-to-head.png" width="200" alt="Head-to-Head"><br><sub>Head-to-Head</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/5-history.png" width="200" alt="Match history"><br><sub>Match history</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/6-settings.png" width="200" alt="Settings"><br><sub>Settings</sub></td>
</tr>
<tr>
<td align="center"><img src="android/app/src/test/screenshots/dark/2-match.png" width="200" alt="Dark theme"><br><sub>Dark theme</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/greek/1-home.png" width="200" alt="In Greek"><br><sub>In Greek</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/dark/3-player.png" width="200" alt="Player, dark"><br><sub>Player, dark</sub></td>
</tr>
</table>

## Features

- **Live match tracker**, built for a phone held upright or sideways: one tap on **+1** (normal win),
  **+2** (gammon) or **+3** (backgammon) logs the round, with table sounds (mute button on the board) and an **Undo** for
  mis-taps. Each round defaults to Portes, with a picker to switch to Plakoto or Fevga. There is a match clock, a round
  clock and Pause/Resume. Each round starts the instant the previous one was logged, and paused time is
  excluded from both clocks. New matches are open-ended by default. An optional "first to N points" target finishes the match by
  itself, and for 15 minutes afterwards its players can extend it to a higher target and keep playing; otherwise
  **Finish match** ends it, and a level score is a draw. Players can edit or delete rounds while the match is
  still going. A round that runs for over an hour (pauses excluded) is treated as abandoned: it is dropped
  and the match finishes at the score from before it. The same happens to a match left paused for over 12
  hours. A match abandoned before its first round is deleted. **Finish match** and round deletes happen on
  one tap; for 2 minutes after a match ends, **Resume match** and **Undo last round** take it back.
- **Match History**: full history with winner, score, score difference, rounds and playing time, plus a
  per-round breakdown. Pairings always read alphabetically ("Antonis vs Vasilis"), whichever player was
  entered first. With admin tools on, **+ Add past match** records a match played without the app: players,
  start (and optionally end) time, target, and each round in order with winner, points, game and duration;
  the playing time is the sum of the round durations. **Add a missed round** on a match page can insert the
  round at any position, moving the later rounds up.
- **Calendar**: a month view of every match; tap a day to list its matches. Each player profile and each
  Head-to-Head page has its own calendar, with days coloured by who won more matches that day.
- **Players**: win/loss record (win % counts decided matches only, so draws neither help nor hurt it), rounds won, gammons, the share of won rounds that were gammons, longest
  and current point streak (points scored in a row, from consecutive won rounds), points for/against with a
  point win %, round win %, time played, a per-game breakdown, and a profile photo
  (any player can set one; it is cropped and shrunk on the phone before upload).
- **Elo rating**: every player has a chess-style rating, which ranks the leaderboard (ties go to most match
  wins). It also appears on player cards and
  profiles (with a chart of the rating after each match), each finished match (how many points it moved each
  player) and Head-to-Head pages (each side's expected score). Everyone starts at 1500. A match's score is
  **half the result, half the point score**: a win counts 1 and a loss 0, averaged with the share of the
  points won, where a gammon counts 2 points and a backgammon 3. So a 5–0 scores 1, a 5–4 win 0.78 and a 4–5
  loss 0.22, and doubles push a win higher. The rating moves by how far that beats or falls short of what the
  rating gap predicted: beating a stronger player gains a lot, beating a weaker one little, and only a big
  favourite (about 250 ahead) who barely scrapes through can lose rating for a win. Longer matches count more, since short ones are mostly dice: each match is weighted by
  √(points played ÷ 5), so a 5-point match counts normally, a 1–0 about 45%, and a long open-ended match up
  to twice as much (from 20 points played). A match nobody scored in changes nothing. Ratings move faster for a player's first 10 matches (K 40, shown as "provisional") and then settle
  (K 20). They are replayed from all finished matches in the order they ended, so fixing or deleting an old match
  recalculates everyone (`src/lib/elo.ts`; the Android app has an exact port, checked against
  `tests/fixtures/elo-cases.json`).
  Each player also has a rating **per game** (Portes, Plakoto, Fevga), shown in the "By game" section of
  their profile. A match mixes all three games, so these are replayed round by round: each round is one game,
  a gammon moves the ratings twice as far and a backgammon three times (K 24 for a player's first 20 rounds of
  that game, then 12).
- **Seasons**: the leaderboard, the Players tab and each profile switch between **All time**, **This year**
  and **This month** (the server's timezone). A period counts only the matches that finished in it, and Elo
  becomes a season rating: everyone restarts at 1500 and only that period's matches are replayed.
- **Head-to-Head**: every pairing ranked by matches played, with match, round, point, gammon and backgammon totals, the share of each player's round wins that were gammons or backgammons,
  and each player's best point streak in that matchup. You can also compare any two players.
- **Roles**
  - **Admin**: everything, including user management and the admin tools on match pages: edit, add or
    delete rounds of finished matches, fix times, target or duration, re-open or delete a match. These tools
    stay hidden until switched on under **Admin Panel → Admin tools**, per device.
    The Admin Panel can also merge a duplicate player into another, moving all their matches and stats,
    and download or restore a full backup (one JSON file, see below).
    **Recent admin changes** lists every correction (deleted or edited matches and rounds of finished
    matches, past matches added, people added, edited, deleted or merged), from the website or the app, with
    **Undo**. Undo puts those matches or people back exactly as they were, with the same ids, so phones get
    them back too. It works only while nothing has changed them since: if a newer correction touched the same
    match, undo that one first. The last 200 changes are kept; a full restore clears the list.
  - **Player**: starts matches, logs rounds, and can add new opponents while starting a match.
  - **Referee**: starts and scores matches like a player, but never plays, so (like guests) referees do
    not appear in the Players tab or the player pickers.
  - **Guest**: read-only.

Everyone has a **display name**, shown everywhere and unique (ignoring case). People who sign in also have a
**username**: lowercase, used only to sign in, and never shown to others. Each person changes their own display
name under **Account**; admins can change anyone's. A new account with no display name gets the username with a
capital first letter (`antonis` → Antonis).

Only finished matches count towards stats, so a match in progress never skews them.

## Light and dark, sounds

Light is the default theme.

- Each device picks light or dark mode with the **sun/moon** button in the header (guests too), or under
  **Account → Appearance**.
- **Table sounds** are synthesised in the browser (`src/lib/sounds.ts`, no audio files):
  - A round is scored with checkers borne off (more for a gammon), then dice rolling for the next round.
  - The winning point instead shuts the wooden box with a brass latch.
  - **Undo** slides a checker back, and picking a game clacks one checker.
  - A new match sets up the board, then rolls the opening dice.
  - Mute on the board or under **Account**, per device.

## Stack

Next.js 16 (App Router, server actions) · React 19 · Tailwind CSS 4 · SQLite via better-sqlite3 + Drizzle ORM ·
JWT session cookie (jose) with bcrypt passwords. One container, one SQLite file, no other services.

Auth is a small built-in session layer rather than Auth.js. Username/password with three roles needs no
OAuth providers, and keeping it in-house removes a dependency. The role is re-read from the database on
every request, so demoting or deleting a user takes effect immediately. Sessions and the Android app's tokens are also tied to
the password they were signed in with: changing a password, removing a login or restoring a backup signs
that account out everywhere (your own browser stays signed in when you change your own password).

## Data model

| Table | Purpose |
| --- | --- |
| `users` | Everyone: `name`, optional `username` + `password_hash` (no username = plays but can't sign in), `role` |
| `matches` | Two players, `status` (`active`/`completed`), optional `target_score`, winner, cached totals (`player{1,2}_score`, `player{1,2}_rounds`, `rounds_played`), times (`started_at`, `ended_at`, `duration_seconds`), live timer state (`paused_at`, `paused_ms`, `round_started_at`, `round_paused_ms`, `next_game_type`) |
| `rounds` | `round_number`, `game_type`, `winner_id`, `points` (1, 2 or 3), `started_at`, `ended_at`, `duration_seconds` |
| `avatars` | One photo per user (JPEG bytes), kept out of `users` so normal queries never load images; `users.avatar_version` busts the browser cache |
| `change_log` | Filled by SQLite triggers: one row per change to a player, match, round or photo, so the Android app can fetch only what changed since its last sync |
| `applied_commands`, `sync_aliases` | Sync bookkeeping: each action an app uploaded and its result (so a retried upload never applies twice), and players created offline that turned out to exist already |
| `opponent_stats` | Head-to-head cache per unordered pair (`player_a_id < player_b_id`): matches, wins, rounds, scores, gammons, backgammons, best point streaks, current match streak, time played |

Match totals and `opponent_stats` are derived data. They are recalculated after every change and rebuilt
in full on each start (or from **Admin Panel → Rebuild stats**), so they cannot drift from the rounds.

## Running a server

You need a machine with Docker (a Linux VPS, a Raspberry Pi, a NAS, a PC). The image
`ghcr.io/kazoulidis/tavli` is public and built for **amd64** and **arm64**.

1. Make a folder for the stack, and a `data` folder in it owned by the container's user (uid 1000):
   ```bash
   mkdir -p tavli/data && cd tavli && sudo chown 1000:1000 data
   ```
2. Save [`docker-compose.example.yml`](docker-compose.example.yml) there as `docker-compose.yml` and
   adjust it (see the settings below).
3. Start it: `docker compose up -d`. The site is on port **8787**.
4. Open it in a browser. The first visit shows **Set up Tavli Score**: choose the admin's username and
   password. That page is gone once an admin exists.
5. For use outside your home network, put it behind a reverse proxy with HTTPS (Nginx Proxy Manager,
   Caddy, Traefik…). Session cookies are marked `Secure` when the proxy sends `X-Forwarded-Proto: https`.
   The Android app only connects over HTTPS.

Then add people under **Admin Panel**: players without a login (they only appear in matches), or
**Invite people** to send a link (or QR code) that lets someone create their own account with the role
you picked. With `ALLOW_SIGNUPS=true` anyone who can reach the site can create a player account.

### Settings

Set these under `environment:` in `docker-compose.yml`. All are optional.

| Variable | Default | Meaning |
| --- | --- | --- |
| `TZ` | `UTC` | Timezone for displayed times, seasons and daily backups, e.g. `Europe/Athens` |
| `ALLOW_SIGNUPS` | `false` | `true` shows **Create an account** on the sign-in page; new accounts are players |
| `PUBLIC_READ` | `false` | `true` lets visitors browse read-only without signing in |
| `AUTH_SECRET` | made on first start | Signs sessions. Without it the server keeps a random one in `data/auth-secret`. Changing it signs everyone out |
| `TAVLI_AUTO_BACKUPS` | `14` | How many daily backups to keep in `data/backups/`; `0` turns them off |
| `DATABASE_PATH` | `/app/data/tavli.db` | The SQLite file. Keep it inside the mounted `data` folder |

Wrong passwords are limited: 5 for one account, or 30 in total, from one address in 15 minutes.

### Updating

```bash
docker compose pull && docker compose up -d
```

The data folder is untouched; database changes run on start. `:latest` follows the newest release;
pin a version such as `:1.3` (that minor line) or `:1.3.0` to update on your own schedule.
[CHANGELOG.md](CHANGELOG.md) lists what changed. Uptime checks can use `GET /api/health`
(`{"status":"ok","version":"1.3.0"}`, or HTTP 503 when the database cannot be read).

### Backups

- **Daily backups:** once a day the server saves a full backup as `data/backups/auto-<date>.json`, keeping
  the newest `TAVLI_AUTO_BACKUPS`. It checks at start and hourly, so a restart never skips a day.
  **Admin Panel → Saved backups** lists them, with **Back up now** and a download link for each.
  They sit on the same disk as the database: copy them elsewhere with the backup tool you already use.
- **Download and restore:** **Admin Panel → Backup & restore** downloads one JSON file with every player
  (with password hashes, so logins keep working), photo, match and round. Treat it as private. Restoring
  replaces everything, signs everyone out, and first saves the current data to
  `data/backups/before-restore-<time>.json`. Files from older versions are upgraded on restore; a file from
  a newer version is refused with "update Tavli first". Behind a proxy, large restores may need a bigger
  upload limit (Nginx: `client_max_body_size 50m;`).
- **Merge a backup:** adds a file's matches to the server instead of replacing everything. Players are
  matched by id, then by name; matches already there are skipped. This is how matches recorded offline
  in the Android app reach the server.
- **Files:** the whole state is the `data` folder (`tavli.db` with its `-wal`/`-shm` files, and
  `auth-secret`). Copy it while the container is stopped.

The privacy policy is served at `/privacy-policy.html` without a login (for the Google Play listing).

## Android app

A native app (Kotlin, Jetpack Compose) in `android/`, with the same tabs, live tracker and stats as the
website. One app, `app.tavliscore`:

- **Offline (the default):** no server, no sign-in, no roles. Everything stays on the phone and you can
  do everything an admin can, including the admin tools, renaming, deleting and merging players.
  Settings exports and imports a backup file (the website's format); **Recent changes** lists corrections
  with **Undo**.
- **Own server** (**Settings → Advanced**): sign in to a Tavli Score server with your website account;
  your role applies as on the website. **Scan QR code** reads the code from the website's **Account →
  Connect the Android app** card, which fills in the address and username (opening that code with the phone's
  camera does the same). The app keeps a full copy of the data, so it keeps working with no signal: each
  action is saved on the phone at once and uploaded, with its original time, when there is a connection.
  The badge next to each page title shows how many are waiting. The server checks every upload, so an
  action that no longer fits (a round for a match someone else already finished) is refused and shown.
  Admins unlock a hidden **Admin Panel** (a shield at the top) by tapping **Home** 7 times quickly.
  **Switch to offline** goes back; each mode keeps its own data.

Moving offline matches to a server: once connected, an admin can use the app's Admin Panel → **Copy N
offline matches to this server**, or export a backup offline and use **Merge a backup** on the website.

**Build:** `build-apk.bat` (Windows) writes `dist\tavli-android.apk` (install on a phone) and
`dist\tavli.aab` (for Google Play). `build-apk.bat upload` also attaches the APK to the GitHub release of
the version in `package.json` (needs [GitHub CLI](https://cli.github.com), signed in). It needs JDK 21 and the Android SDK; it looks in `E:\Android`
(`jdk21`, `sdk`) unless `TAVLI_ANDROID` points elsewhere. The first build creates a signing key,
`android\tavli-release.jks` with `android\keystore.properties`. **Back both up**: Android only installs an
update signed with the same key. Raise `versionCode` in `android/app/build.gradle.kts` for every upload to
Google Play.

**Tests:** in `android/`, `gradlew test` runs the rules, backup, translation and screenshot tests on the PC.
The app's rules are a port of `src/lib/match-ops.ts` and the tests check both give the same results. With
`TAVLI_TEST_SERVER`, `TAVLI_TEST_USER` and `TAVLI_TEST_PASS` set (an admin on a **test** server) they also
sync against that server. `ScreenshotTest` draws the main screens with Robolectric (light, dark, Greek,
narrow phone with large text); `gradlew recordRoborazziDebug` saves them in
`android/app/src/test/screenshots/`, `gradlew verifyRoborazziDebug` fails when a screen changes.

## Languages

The website and the app are in English (the default) and Greek. On the website: **Account → Language**,
or the switch on the sign-in page; in the app: **Settings → Language**. English is written in the code and
wrapped in `t("…")`. The Greek is in `src/lib/greek.ts` (website) and
`android/app/src/main/java/app/tavliscore/domain/Greek.kt` (app): match = αγώνας, round = παρτίδα,
gammon = διπλό, backgammon = τριπλό. Tests fail when a text has no Greek version.

## Development

Install [Node.js](https://nodejs.org) 22 or newer, then:

```bash
npm install
npm run dev        # http://localhost:3000, database in data/
```

On Windows, `start-tavli.bat` does the same with one double-click: it installs dependencies, creates
`.env.local` and runs the production build (`start-tavli.bat dev` for the dev server). `TAVLI_HOST=0.0.0.0`
lets phones on your Wi-Fi reach it. A new database opens `/setup` first.

`npm test` runs the unit tests, `npm run lint` the linter, `npm run db:generate` makes a migration after
editing `src/db/schema.ts` (migrations in `drizzle/` run on start). `scripts/build-image.mjs` builds the
image without Docker (`build-image.bat` on Windows); the `Dockerfile` does the same on a machine with Docker.
Every push to `main` builds the image on GitHub (`.github/workflows/release.yml`); a `v*` tag publishes a
release.

The server side of the app is `src/app/api/` (sign-in token, sync, photos, admin) and `src/lib/sync.ts`.
The website and the app run the same actions (`src/lib/match-ops.ts`), so both apply the same rules.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). You may use, change and share Tavli Score for any noncommercial
purpose: personal use, your club, your friends' server. Selling it, or using it to make money, needs the
author's permission. Copies must keep the licence and the `Required Notice` line.
