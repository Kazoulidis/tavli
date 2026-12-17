# How Tavli Score works

The details behind the short feature list in the [README](../README.md).

- [Live match tracker](#live-match-tracker)
- [Live match notifications](#live-match-notifications)
- [Match history and calendar](#match-history-and-calendar)
- [Player stats](#player-stats)
- [Elo rating](#elo-rating)
- [Roles and names](#roles-and-names)
- [Admin tools](#admin-tools)
- [Backups](#backups)
- [Look and sound](#look-and-sound)
- [Languages](#languages)
- [Stack and data model](#stack-and-data-model)

## Live match tracker

- One tap logs a round: **+1** a normal win, **+2** a gammon, **+3** a backgammon. **Undo** takes back a
  mis-tap.
- Each round is Portes unless you pick Plakoto or Fevga.
- A match clock and a round clock run, with **Pause/Resume**. Paused time is not counted.
- **Targets.** A match is open-ended unless you set "first to N points".
  - With a target, the match finishes on its own. For 15 minutes after, its players can raise the target
    and keep playing.
  - Without one, **Finish match** ends it. A level score is a draw.
- **Mistakes.** Players can edit or delete rounds while the match is on. For 2 minutes after a match ends,
  **Resume match** and **Undo last round** take it back.
- **Abandoned games.**
  - A round that runs over an hour (pauses excluded) is dropped, and the match finishes at the score
    before it.
  - The same happens to a match left paused for over 12 hours.
  - A match abandoned before its first round is deleted.
- Only finished matches count in stats, so a match in progress never skews them.

## Live match notifications

The Android app can show a notification for each live match: score, match clock, round, target and
head-to-head record. Switch it on under **Settings → Notifications**, for every match or for chosen people
and rivalries.

- The clock is Android's own, so it ticks without the app. The rest changes with the data.
- Offline, the notifications follow matches scored on that phone.
- Connected, a background service keeps one request to `GET /api/sync/wait` open. The server answers as soon
  as something changes, or after 45 seconds, and the phone then syncs and asks again. There is no push
  service in between. It needs no notification of its own, but the app must be allowed unrestricted battery
  use; it asks when notifications are switched on.
- Without that, or if Android stops the service, a check about every 15 minutes looks for matches.

## Match history and calendar

- **Match History** shows every match: winner, score, difference, rounds and playing time. Open one for
  its rounds.
- Pairings always read alphabetically ("Antonis vs Vasilis"), whoever was entered first.
- **Calendar** shows a month of matches; tap a day to list them.
- Each player and each Head-to-Head page has its own calendar. Days are coloured by who won more that day.

## Player stats

- **Record:** wins, losses and win %. Win % counts decided matches only, so draws neither help nor hurt.
- **Rounds:** rounds won, gammons, and the share of won rounds that were gammons.
- **Points:** points for and against, point win %, and the longest and current point streak.
- **Also:** round win %, time played, a breakdown per game, and a profile photo. Anyone can set a photo; the
  phone crops and shrinks it before upload.
- **Seasons:** the leaderboard, Players tab and profiles switch between **All time**, **This year** and
  **This month** (in the server's timezone). A season counts only matches that finished in it, and Elo
  restarts at 1500 for it.
- **Head-to-Head** ranks every pairing by matches played. It shows match, round, point, gammon and
  backgammon totals and each player's best point streak. You can also compare any two players.

## Elo rating

Every player has a chess-style rating, which ranks the leaderboard (ties go to most match wins).
Everyone starts at 1500.

**A match's score is half the result, half the points.** A win counts 1 and a loss 0. That is averaged
with the share of points won, where a gammon is 2 points and a backgammon 3.

| Result | Score |
| --- | --- |
| 5–0 win | 1.00 |
| 5–4 win | 0.78 |
| 4–5 loss | 0.22 |

**The rating moves by how far that score beats, or falls short of, what the rating gap predicted.**
Beating a stronger player gains a lot; beating a weaker one gains little. Only a big favourite (about 250
ahead) who barely wins can lose rating for a win.

**Longer matches count more**, since short ones are mostly dice. Each match is weighted by
√(points played ÷ 5):

| Match | Weight |
| --- | --- |
| 1–0 | about 45% |
| 5 points played | 100% |
| 20 or more points played | 200% (the cap) |

A match nobody scored in changes nothing.

**New players move faster:** K 40 for a player's first 10 matches (shown as "provisional"), then K 20.

**Ratings are replayed** from all finished matches in the order they ended. Fixing or deleting an old match
recalculates everyone. The code is `src/lib/elo.ts`. The Android app has an exact port, checked against
`tests/fixtures/elo-cases.json`.

**Per-game ratings.** Each player also has a rating for Portes, Plakoto and Fevga, in the "By game" part of
the profile. These are replayed round by round:

- Each round is one game.
- A gammon moves the ratings twice as far, a backgammon three times.
- K is 24 for a player's first 20 rounds of that game, then 12.

## Roles and names

| Role | Can |
| --- | --- |
| **Admin** | Everything, including people and the admin tools |
| **Player** | Start matches, log rounds, add new opponents while starting a match |
| **Referee** | Start and score matches, but never plays, so is not listed among players |
| **Guest** | Read only |

**Names.** Everyone has a **display name**: shown everywhere, unique ignoring case.

- People who sign in also have a **username**: lowercase, used only to sign in, never shown to others.
- Each person changes their own display name under **Account**; admins can change anyone's.
- A new account with no display name gets the username with a capital first letter (`antonis` → Antonis).

**People without a login** (no username) appear in matches but cannot sign in.

**Sign-in safety.**

- Wrong passwords are limited: 5 per account, or 30 in total, from one address in 15 minutes.
- Your role is re-read on every request, so a demotion or deletion takes effect at once.
- Changing a password, removing a login or restoring a backup signs that account out everywhere. Your own
  browser stays signed in when you change your own password.

## Admin tools

Hidden until switched on under **Admin Panel → Admin tools** (per device).

**On match pages:**

- edit, add or delete rounds of finished matches;
- fix times, target or duration;
- re-open or delete a match;
- **Add a missed round** at any position, moving later rounds up.

**On Match History,** **+ Add past match** records a match played without the app: players, start (and
optionally end) time, target, and each round with winner, points, game and duration.

**In the Admin Panel:**

- add people, invite people, and change roles;
- merge a duplicate player into another, moving all their matches;
- back up, restore and merge backups;
- **Rebuild stats**.

**Recent admin changes** lists every correction made on the website or in the app, with **Undo**.

- Undo puts the matches or people back exactly as they were, with the same ids, so phones get them back too.
- It works only while nothing has changed them since. If a newer correction touched the same match, undo
  that one first.
- The last 200 changes are kept. A full restore clears the list.

## Backups

- **Daily backups.**
  - Once a day the server saves a full backup as `data/backups/auto-<date>.json`, keeping the newest
    `TAVLI_AUTO_BACKUPS` (default 14).
  - It checks at start and every hour, so a restart never skips a day.
  - **Admin Panel → Saved backups** lists them, with **Back up now** and a download link for each.
  - They sit on the same disk as the database, so copy them elsewhere too.
- **Download and restore.** **Admin Panel → Backup & restore** downloads one JSON file with every person
  (including password hashes, so logins keep working), photo, match and round. Treat it as private.
  - Restoring replaces everything and signs everyone out.
  - Before a restore, the current data is saved to `data/backups/before-restore-<time>.json`.
  - A file from a newer version is refused with "update Tavli first".
  - Behind a proxy, large restores may need a bigger upload limit (Nginx: `client_max_body_size 50m;`).
- **Merge a backup.** Adds a file's matches without replacing anything.
  - Players are matched by id, then by name; matches already there are skipped.
  - This is how matches recorded offline in the Android app reach a server.
- **The files themselves.** The whole state is the `data` folder: `tavli.db` with its `-wal`/`-shm` files,
  and `auth-secret`. Copy it while the container is stopped.

## Look and sound

- Light by default. Each device picks light or dark with the sun/moon button or under **Account →
  Appearance**.
- **Table sounds** are made in the browser (`src/lib/sounds.ts`), with no audio files:
  - a round: checkers borne off, then dice for the next round;
  - the winning point: the wooden box shuts with a brass latch;
  - **Undo**: a checker slides back;
  - a new match: the board is set up and the opening dice roll.
- Mute on the board or under **Account**, per device.

## Languages

English (the default) and Greek. Switch under **Account → Language** or on the sign-in page; in the app,
**Settings → Language**.

- English is written in the code, wrapped in `t("…")`. Texts that reach `t()` through a variable are
  marked with `N_("…")`.
- The Greek is in `src/lib/greek.ts` (website) and `android/app/src/main/java/app/tavliscore/domain/Greek.kt`
  (app).
- Terms: match = αγώνας, round = παρτίδα, gammon = διπλό, backgammon = τριπλό.
- Tests fail when a text has no Greek.

## API

Other programs read and score through `/api/v1` with a key an admin makes on the Account page; see
[API](api.md). A key is view-only or also able to run live matches, never more, and works only while its
owner is an admin. Without a key, only reading, and only where `PUBLIC_READ` opens the website to all. Only a
SHA-256 of each key is stored, and keys are left out of backups.

## Stack and data model

Next.js 16 (App Router, server actions) · React 19 · Tailwind CSS 4 · SQLite via better-sqlite3 and Drizzle
ORM · a JWT session cookie (jose) with bcrypt passwords.

Sign-in is a small built-in layer rather than Auth.js. Usernames and passwords with a few roles need no
OAuth, and this keeps out a dependency.

| Table | Holds |
| --- | --- |
| `users` | Everyone: `name`, optional `username` and `password_hash`, `role` |
| `matches` | Two players, status, optional target, winner, cached totals, times and live timer state |
| `rounds` | Round number, game, winner, points (1, 2 or 3), times |
| `avatars` | One JPEG per person, kept out of `users` so normal queries never load images |
| `change_log` | Filled by SQLite triggers, so the Android app fetches only what changed since its last sync |
| `applied_commands`, `sync_aliases` | Sync bookkeeping: uploads already applied, and players created offline that already existed |
| `opponent_stats` | Head-to-Head cache per pair of players |

Match totals and `opponent_stats` are derived. They are recalculated after every change and rebuilt in full
on each start (or with **Rebuild stats**), so they cannot drift from the rounds.
