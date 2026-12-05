# Tavli Score

A self-hosted score tracker for backgammon (τάβλι) matches: Portes, Plakoto and Fevga.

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

People who sign in are shown by their username with a capital first letter (`antonis` → Antonis). Players
without a login are shown by the name they were given.

Only finished matches count towards stats, so a match in progress never skews them.

## Light and dark, sounds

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

## Running it on Windows without Docker

Install [Node.js](https://nodejs.org) 22 or newer (LTS), then double-click **`start-tavli.bat`**.

- The first run installs dependencies and creates `.env.local` with a random session secret.
- A new database starts with one account: username `admin`, password `admin`. The app keeps showing a
  warning until you change both under **Account** (tap the person icon top right).
- By default it builds and runs the production server, the same code the Docker image runs. Each start
  rebuilds, which takes about half a minute. `start-tavli.bat dev` starts the hot-reloading dev server instead.
- The database is the file named by `DATABASE_PATH` in `.env.local` (under `data\`). Delete it to start
  over with a fresh admin / admin.
- Optional variables, set before running: `PORT` (default 3000), `TAVLI_HOST=0.0.0.0` so phones on your
  Wi-Fi can reach `http://<pc-ip>:3000`, and `TAVLI_NO_BROWSER=1`.

Other scripts: `npm test` (timer unit tests), `npm run lint`, `npm run db:generate` (new migration after
editing `src/db/schema.ts`). Migrations in `drizzle/` run automatically when the app starts.

## Deploying (image built by GitHub)

The code lives in the private repository `github.com/kazoulidis/tavli`. Every push to `main` runs
`.github/workflows/release.yml`: it runs `npm test`, builds the **linux/arm64** image with
`scripts/build-image.mjs` and publishes it as `ghcr.io/kazoulidis/tavli:latest` plus a dated tag such as
`:2026-12-06-cf63338` for rolling back. Pushes that only change `android/`, `play-store/` or the README
build nothing. Nothing is built on the VPS.

**The stack:** `docker-compose.yml` holds the real `AUTH_SECRET`, so git ignores it; the committed copy is
`docker-compose.example.yml` with a placeholder. The stack publishes host port **8787**, and NPM forwards
to `10.0.0.11:8787`. It keeps the `watchtower.enable=false` label, so updates happen only when you pull.
The file follows the VPS house style: inline values and a bind mount under `/home/debian/docker/appdata/tavli/`.

First deployment:

1. On the VPS, create the data folder once, owned by the container's `node` user (uid 1000):
   ```bash
   mkdir -p /home/debian/docker/appdata/tavli/data && sudo chown 1000:1000 /home/debian/docker/appdata/tavli/data
   ```
2. The package is private like the repository, so the VPS signs in to ghcr.io once with a GitHub token
   that has only the `read:packages` scope (GitHub → Settings → Developer settings → Personal access
   tokens → Tokens (classic)):
   ```bash
   docker login ghcr.io -u kazoulidis
   ```
   (Or make just the package public under the package's settings on GitHub: the image holds no secrets,
   and then no login is needed.)
3. Put `docker-compose.yml` in `/home/debian/docker/tavli/` (or paste it as a Portainer stack named `tavli`)
   and start it: `docker compose up -d`.
4. In NPM (port 81), add a proxy host for your domain: scheme `http`, forward to `10.0.0.11` port `8787`.
   On the SSL tab, request a Let's Encrypt certificate and enable Force SSL.

Updating: `git push`, wait for the Actions run to finish, then on the VPS:
`docker compose pull tavli && docker compose up -d tavli` (in Portainer: **Update the stack** with
**Re-pull image** on). The data folder is untouched. To roll back, set `image:` to a dated tag.

**Without GitHub:** `build-image.bat` runs the same script on this PC and writes
**`dist	avli-image-arm64.tar`** (about 90 MB, `build-image.bat amd64` for Intel/AMD), tagged `tavli:latest`.
Import it in Portainer (**Images → Import**; if Portainer sits behind NPM, its proxy host needs
`client_max_body_size 200m;`), set `image: tavli:latest` with `pull_policy: never` in the stack, and
deploy. The `Dockerfile` is a third route, for a machine that has Docker.

**Privacy policy:** `public/privacy-policy.html` is served without a login at `/privacy-policy.html`, for
the Google Play listing (see `play-store/listing.md`).

The first start creates the account `admin` / `admin`. Sign in and change both under **Account** before
sharing the address. Session cookies are marked `Secure` whenever the
request arrived over HTTPS (NPM sends `X-Forwarded-Proto`).

| Variable | Meaning |
| --- | --- |
| `AUTH_SECRET` | Signs session cookies. Required in production; changing it signs everyone out |
| `PUBLIC_READ` | `true` lets visitors browse read-only without signing in |
| `TZ` | Timezone for displayed times and the admin date fields |
| `DATABASE_PATH` | SQLite file (default `/app/data/tavli.db` in the image) |
| `TAVLI_AUTO_BACKUPS` | How many daily backups to keep in `data/backups/` (default 14; `0` turns them off) |
**Daily backups:** the app saves a full backup (the same file as the download below) once a day as
`data/backups/auto-<date>.json`, next to the database, so it lives in the bind-mounted data folder. The app checks
at start and then hourly, so a restart never skips a day and no cron or extra container is involved. Only the
newest `TAVLI_AUTO_BACKUPS` files are kept. **Admin Panel → Saved backups** lists them, with **Back up now** and
a download link for each (also in the Android app's Admin Panel). They sit on the same disk as the database, so
copy one off the server now and then.

**Backup & restore from the app:** Admin Panel → Backup & restore downloads one JSON file with every
player (including password hashes, so logins keep working), photo, match and round. Treat it as private.
Restoring a file replaces everything, signs you out, and first writes the current data to
`data/backups/before-restore-<time>.json` on the server. Backups are meant to work across updates:
each file records its format version and the app version that made it; older files are upgraded on
restore and fields they lack get defaults; a file from a newer Tavli is refused with "update Tavli first"
instead of being half-read. `npm test` keeps a saved sample backup (`tests/fixtures/`) restoring and
fails if a new database column is missing from the backup format (`src/lib/backup-format.ts`). If NPM sits in front, large restores need its
proxy host to allow the upload size (Advanced tab: `client_max_body_size 50m;`).

**Merge a backup:** Admin Panel → **Merge a backup** adds a file's matches to the server instead of replacing
everything. Players are matched by id and then by name, and unknown names become new players without a login.
Matches already on the server are skipped, so merging the same file twice adds nothing. This is how
matches recorded in the Android app's offline mode reach the server.

**File-level backups:** the whole state is `appdata/tavli/data/` (`tavli.db` plus its `-wal`/`-shm` files). Copy the
folder while the container is stopped, or use `sqlite3 tavli.db ".backup out.db"` from a container.

## Android app

A native app (Kotlin, Jetpack Compose) in `android/`. It has the same tabs, live tracker and stats as the
website. It comes in two versions, built from the same code (product flavors in `android/app/build.gradle.kts`):

| Version | App id | Name on the phone | For |
| --- | --- | --- | --- |
| **play** | `app.tavliscore` | Tavli Score | Google Play. **Offline only**: no server option and no internet permission, so nothing leaves the phone. |
| **selfhost** | `app.tavliscore.selfhost` | Tavli Self-hosted | People running their own Tavli server. Both modes below. Handed out as an APK. |

The two can be installed side by side; each keeps its own data. The self-host version works in one of two
modes, chosen on first start and switchable under Settings (the Play version is always offline):

- **Offline**: no server, no sign-in and no roles. All data stays on the phone, and you can do everything
  an admin can, including the admin tools, renaming, deleting and merging players. Settings can export
  and import a backup file (the website's format), and **Recent changes** lists those corrections with
  **Undo**, under the same rule as the website's (`domain/History.kt`).
- **Connected**: sign in to your Tavli server with your website account; your role applies as it does on the
  website. The app keeps a full copy of the data, so it keeps working with no signal. Every action is
  saved on the phone at once and uploaded when there is a connection, with each action's original time,
  so a session played offline gets the right round times and durations. The badge next to each page title shows
  how many actions are waiting. The server checks every upload against the current data, so an action that
  no longer fits (say, a round for a match someone else already finished) is refused and shown, and the
  phone falls back to the server's version. It syncs every 15 seconds while open and in the background
  when the network returns. Admins can unlock a hidden **Admin Panel** button (a shield next to Settings at the top)
  by tapping **Home** 7 times quickly; the panel can hide it again (per phone). It is the website's Admin Panel: the admin tools switch,
  adding, editing and deleting people and logins, merging duplicates, recent admin changes with Undo, the
  server's saved daily backups (Back up now, download), downloading a full backup, merging a backup file
  and rebuilding stats. These run on the server straight away, so they need a
  connection (`src/app/api/admin`). Restoring a backup is done on the website only.

Moving offline matches to the server: in connected mode, an admin can use Settings → **Copy N offline
matches to this server**, or export a backup in offline mode and use **Merge a backup** on the website.
Players are matched by name.

**Build:** double-click **`build-apk.bat`**. It writes:

- **`dist\tavli-android-selfhost.apk`**: the self-host version.
- **`dist\tavli-android-play.apk`**: the Play version as an APK, to try on a phone before uploading.
- **`dist\tavli-play.aab`**: the Play version as the bundle Google Play takes.

It expects JDK 21 and the Android SDK in `E:\Android` (`jdk21`, `sdk`); set `TAVLI_ANDROID` to use another
folder. Copy an APK to the phone and open it to install it. Android asks you to allow installs from the app
you opened it with. To update the app, install a newer APK over the old one; the data stays. Raise
`versionCode` in `android/app/build.gradle.kts` for every upload to Google Play.

> **Keep the signing key.** The first build creates `android\tavli-release.jks` and
> `android\keystore.properties`. Back up both files somewhere safe. Android only installs an update when it is
> signed with the same key; with a new key you would have to uninstall the app, losing its data, unless
> you export a backup first. For Google Play, this key is the **upload key**: with Play App Signing, Google
> signs the app it delivers with its own key. So the Play-installed app cannot update a copy of
> `app.tavliscore` installed from an APK (or the other way round); uninstall one first, after exporting a backup.

Tests: `cd android` then `gradlew test` runs the rules and backup tests on the PC. The app's rules are a
port of `src/lib/match-ops.ts`, and the tests check both give the same results. With
`TAVLI_TEST_SERVER`, `TAVLI_TEST_USER` and `TAVLI_TEST_PASS` set (an admin on a **test** server), they also
sync a session and merge a backup against that server and compare the results. `node tests/sync-e2e.mjs
<url> <user> <pass>` checks the server's sync API on its own.

**Languages.** The app is in English and Greek: **Settings → Language** (Like the phone / English /
Ελληνικά). English is written in the code and wrapped in `t("…")`; the Greek is in
`android/app/src/main/java/app/tavliscore/domain/Greek.kt` (match = αγώνας, round = παρτίδα, gammon = διπλό,
backgammon = τριπλό). `GreekTest` fails if a text has no Greek version or a translation drops a `{0}`.
Messages from the server stay in English.

**Screenshot tests.** `ScreenshotTest` draws the main screens on the PC with Robolectric (no emulator):
home, live match, player, head-to-head, match history and settings, each in light, dark, Greek, and on a
narrow 360 dp phone with text at 130 %, from made-up sample data. `gradlew recordRoborazziPlayDebug` saves
them in `android/app/src/test/screenshots/`; `gradlew verifyRoborazziPlayDebug` fails when a screen
changes and writes the difference next to it. Look through the `narrow-large-text` sets after a layout change.

**Trying it on the emulator** (no phone needed). A virtual phone `tavli` is set up in `E:\Android\avd`
(Pixel 5 size, Android 16, 1 GB of memory). The emulator needs about 2.5 GB of free memory, so close big
programs (a browser with many tabs) first, or it stops with "Insufficient RAM free". In PowerShell:

```powershell
$env:ANDROID_AVD_HOME = "E:\Android\avd"
& E:\Android\sdk\emulator\emulator.exe -avd tavli -no-snapshot -no-audio -gpu swiftshader_indirect
```

Add `-no-window` to run it without a window. It takes about two minutes to start. Then install a build and
open it:

```powershell
& E:\Android\sdk\platform-tools\adb.exe install -r dist\tavli-android-play.apk
```

For sample data, copy a backup to the phone (`adb push backup.json /sdcard/Download/`) and use Settings →
**Import backup**. To see a narrow phone (360dp wide), run `adb shell wm density 480`; `adb shell wm density
reset` undoes it. `adb emu kill` shuts the emulator down. To set the phone up again from scratch:
`sdkmanager "emulator" "system-images;android-36;default;x86_64"`, then `avdmanager create avd -n tavli -k
"system-images;android-36;default;x86_64" -d pixel_5`, and set `hw.ramSize = 1024M` in
`E:\Android\avd\tavli.avd\config.ini`.

The server side is `src/app/api/` (sign-in token, sync, photos) and `src/lib/sync.ts`. The website and
the app run the same actions (`src/lib/match-ops.ts`), so both apply the same rules. Server versions
from before the Android app don't have the sync API; rebuild and redeploy the image before connecting the app.
