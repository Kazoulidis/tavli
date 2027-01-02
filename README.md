# Tavli Score

Keep score of backgammon (τάβλι) matches: Portes, Plakoto and Fevga, in English and Greek.

- **Just you?** Install the Android app. It works offline, with no account and no server.
- **A group or club?** Run the server (one Docker container). Everyone follows and scores matches on the
  website or in the app, which keeps working with no signal and syncs later.

[Screenshots](#screenshots) · [Features](#features) · [Run a server](#run-a-server) ·
[Android app](#android-app) · [Development](#development) · [How it works](docs/how-it-works.md) · [API](docs/api.md)

## Screenshots

**Website**

<table>
<tr>
<td colspan="2" align="center"><img src="docs/screenshots/website-home.png" alt="Home and leaderboard"><br><sub>Home and leaderboard</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/website-player.png" alt="Player profile"><br><sub>Player profile with Elo chart</sub></td>
<td align="center"><img src="docs/screenshots/website-head-to-head.png" alt="Head-to-Head"><br><sub>Head-to-Head</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/website-history.png" alt="Match history"><br><sub>Match history</sub></td>
<td align="center">
<img src="docs/screenshots/website-phone-home.png" width="180" alt="Home on a phone">
<img src="docs/screenshots/website-phone-live.png" width="180" alt="Live match on a phone"><br>
<sub>On a phone: home and a live match</sub></td>
</tr>
</table>

**Android app**

<table>
<tr>
<td align="center"><img src="android/app/src/test/screenshots/light/1-home.png" width="200" alt="Home and leaderboard"><br><sub>Home</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/2-match.png" width="200" alt="Live match"><br><sub>Live match</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/3-player.png" width="200" alt="Player"><br><sub>Player</sub></td>
</tr>
<tr>
<td align="center"><img src="android/app/src/test/screenshots/light/4-head-to-head.png" width="200" alt="Head-to-Head"><br><sub>Head-to-Head</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/dark/2-match.png" width="200" alt="Dark theme"><br><sub>Dark theme</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/greek/1-home.png" width="200" alt="In Greek"><br><sub>In Greek</sub></td>
</tr>
<tr>
<td align="center"><img src="android/app/src/test/screenshots/light/22-table.png" width="200" alt="Table mode"><br><sub>Table mode, the phone lying by the board</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/24-result-picture.png" width="200" alt="Result picture"><br><sub>A result to share</sub></td>
<td align="center"><img src="android/app/src/test/screenshots/light/25-widget.png" width="200" alt="Home Screen widget"><br><sub>Home Screen widget, with and without a match</sub></td>
</tr>
</table>

All screenshots show made-up players.

## Features

- **Live scoring.** Tap **+1**, **+2** (gammon) or **+3** (backgammon) after each round. There is a match
  clock, pause, undo, and an optional "first to N points" target. The screen stays on while a match is live,
  and **Rematch** starts the same match again.
- **Table mode.** Lay the phone next to the board: each player has half of the screen and taps it to score.
- **Games in turn.** Portes, Plakoto, Fevga and round again, without choosing each time.
- **Share a result** as a picture, with the score, the rounds and the rating change.
- **Approvals, for those who want them.** Four settings, all off at first: ask me before I'm added to a match,
  before a point against me counts, or before a final score counts, and use my opponent's settings when they are
  stricter. The question comes up on the website, in the app and as a notification.
- **Leaderboard and Elo.** Every player has a rating that weighs both the result and the point score.
  Longer matches count more.
- **Stats.** Per player, per game and per pairing (Head-to-Head), for all time, this year or this month.
- **History and calendar.** Every match with its rounds, and a calendar per player and per pairing.
- **Invites.** Anyone who plays can invite someone with a link or QR code that works once, for 15 minutes.
  Admins see who invited whom, can set limits, and can open registration to everyone.
- **Private last names.** People appear as "Maria K."; a whole last name shows only on the profile of
  someone who wants that. Admins can make last names optional.
- **Roles.** Admins, players, referees and read-only guests.
- **Corrections.** Admins can fix or add past matches, and undo any correction.
- **Backups.** Automatic daily backups, plus one-file download, restore and merge.
- **Light and dark themes, table sounds, English and Greek.**
- **API for your own devices.** A scoreboard or another app can read and score matches with a key made on
  the Account page. See the [API](docs/api.md).

The details, including the Elo maths, are in [How it works](docs/how-it-works.md).

## Run a server

You need a machine with Docker: a Linux VPS, a Raspberry Pi, a NAS or a PC. The image
`ghcr.io/kazoulidis/tavli` is built for amd64 and arm64.

1. Make a folder with a `data` folder in it, owned by the container's user (uid 1000):
   ```bash
   mkdir -p tavli/data && cd tavli && sudo chown 1000:1000 data
   ```
2. Save [`docker-compose.example.yml`](docker-compose.example.yml) there as `docker-compose.yml`.
3. Start it with `docker compose up -d`. The site is on port **8787**.
4. Open the site. It asks for the admin's first and last name and a password.
5. To use it outside your home network, put it behind a reverse proxy with HTTPS (Nginx Proxy Manager,
   Caddy, Traefik…). The Android app only connects over HTTPS. Then keep port 8787 itself closed to the internet.

Then bring in the others: **Account → Invite someone** makes a link or QR code with which one person creates
their own account. Opponents without an account can be added while starting a match, and invited later from
their profile. **Admin Panel → Registration & invites** can let anyone register.

### Settings

All optional. Set them under `environment:` in `docker-compose.yml`.

| Setting | Default | What it does |
| --- | --- | --- |
| `TZ` | `UTC` | Timezone for times, seasons and daily backups, e.g. `Europe/Athens` |
| `ALLOW_SIGNUPS` | `false` | `true` lets anyone create a player account. Only the starting value: the Admin Panel's switch decides once it was used |
| `PUBLIC_READ` | `false` | `true` lets visitors look around without signing in |
| `AUTH_SECRET` | made on first start | Signs sessions. Changing it signs everyone out |
| `TAVLI_AUTO_BACKUPS` | `14` | Daily backups to keep in `data/backups/`; `0` turns them off |
| `DATABASE_PATH` | `/app/data/tavli.db` | The database file. Keep it in the `data` folder |

### Updating

```bash
docker compose pull && docker compose up -d
```

Your data is kept, and database changes run on start, after a full backup of the data as it was. `:latest` follows the newest release. To update on
your own schedule, pin a version such as `:1.3`. [CHANGELOG.md](CHANGELOG.md) lists what changed.

### Backups

The server saves a backup every day to `data/backups/`. These sit on the same disk, so copy them elsewhere
too. **Admin Panel → Backup & restore** downloads or restores everything as one file. See
[Backups](docs/how-it-works.md#backups) for the details.

Uptime checks can use `GET /api/health`.

### On an iPhone

Open the site in Safari, tap **Share**, then **Add to Home Screen**. It gets its own icon and opens full screen, like
an app. It needs a connection; only the Android app works without one.

## Android app

Download `tavli-android.apk` from the [latest release](https://github.com/Kazoulidis/tavli/releases/latest)
and open it on the phone. It has the same pages and live scoring as the website. The first time, it asks how
you want to use it; **Settings** can change that later:

- **Only on this phone.** Everything stays on the phone, with no sign-in. You can do everything an admin
  can. **Settings** exports and imports backups.
- **Connect to a server.** Sign in, use an invite, or register where the server allows it. To skip typing the
  address, scan the QR code under **Account → Connect the Android app** on the website, or the invite's. The app keeps a copy of the data, saves every action at once, and uploads it
  when there is a connection.

**New versions.** About once a day the app asks GitHub whether there is a newer release, and **Settings** then
offers the download. No names or matches are sent, and **Settings → Tell me about new versions** switches it off.

**Live match notifications** (Settings → Notifications) show the score and a running clock while a match is
on: every match, or only the people and rivalries you choose.

**On the Home Screen.** The **Live match** widget shows the score and clock of the match being played, or a button
that starts one. A long press on the app's icon offers **New Match** and the live match.

To move offline matches to a server, connect and use **Admin Panel → Copy offline matches to this server**.
Or export a backup and use **Merge a backup** on the website.

Admins on a server open the app's **Admin Panel** (a shield at the top) by tapping **Home** 7 times quickly.

### Building the app

Run `build-apk.bat` (Windows). It writes `dist\tavli-android.apk` and `dist\tavli.aab`.

- It needs JDK 21 and the Android SDK, looked for in `E:\Android` (`jdk21`, `sdk`) unless `TAVLI_ANDROID`
  points elsewhere.
- `build-apk.bat upload` also attaches the APK to the GitHub release of the current version. This needs
  [GitHub CLI](https://cli.github.com), signed in.
- The first build creates a signing key: `android\tavli-release.jks` and `android\keystore.properties`.
  **Back both up.** A phone only installs an update signed with the same key.

In `android/`, `gradlew test` runs the app's tests, including screenshot tests that draw the main screens.
`gradlew recordRoborazziDebug` saves those screenshots. With `TAVLI_TEST_SERVER`, `TAVLI_TEST_USER` and
`TAVLI_TEST_PASS` set to an admin on a **test** server, the tests also sync with it.

## Development

Install [Node.js](https://nodejs.org) 22 or newer, then:

```bash
npm install
npm run dev        # http://localhost:3000
```

On Windows, double-click `start-tavli.bat` instead. It installs everything and runs the site
(`start-tavli.bat dev` for the dev server). Set `TAVLI_HOST=0.0.0.0` to reach it from phones on your Wi-Fi.

| Command | Does |
| --- | --- |
| `npm test` | Unit tests |
| `npm run test:server` | Sign-in, sync, approvals, API and admin tests on a finished build, with throwaway databases |
| `npm run lint` | Linter |
| `npm run db:generate` | A migration after editing `src/db/schema.ts` |
| `build-image.bat` | The Docker image without Docker (`scripts/build-image.mjs`) |

Every push to `main` builds the image on GitHub. A `v*` tag publishes a release.

**Where things are:**

- `src/lib/match-ops.ts`: the match rules. The website, the sync API and the Android app's port all follow
  them.
- `src/lib/approvals.ts`: who has to agree to what in a match.
- `src/app/api/` and `src/lib/sync.ts`: what the Android app talks to.
- `android/`: the Android app (Kotlin, Jetpack Compose).

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). Use, change and share Tavli Score for any noncommercial purpose:
yourself, your club, your friends' server. Selling it or making money with it needs the author's
permission. Copies must keep the licence and its `Required Notice` line.
