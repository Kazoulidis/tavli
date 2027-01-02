# How Tavli Score works

The details behind the short feature list in the [README](../README.md).

- [Live match tracker](#live-match-tracker)
- [Approvals](#approvals)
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
- Each round is Portes unless you pick Plakoto or Fevga. With **Play the games in turn**, set on New Match or on the
  board, the next round is the game after the one just played: Portes, Plakoto, Fevga, Portes. You can still pick
  another. New Match remembers the choice from your latest match, and a rematch keeps it.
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

### Table mode

For a phone lying next to the board. Upright, each player has the half in front of them, and the far one is turned
around; sideways, the halves are next to each other.

- Tap your half for +1, or **+2** and **+3** under the score. A second tap within about a second is ignored.
- The strip in the middle has the clock, the game of the round (tap it to change), swap sides, pause and undo.
- When a match ends, **Rematch** starts the next one right there, with both players in the same places.
- It hides the phone's bars where the browser allows it. iPhones do so only when the site is on the Home Screen.

### Sharing a result

**Share result** on a finished match makes a picture with the score, every round in its winner's colour, the
games played and the rating change. It is drawn on your own device (`src/lib/result-card.ts`, `ui/ResultCard.kt`)
and goes only where you send it. People appear under the name everyone sees, with their photo if they have one.

## Approvals

Four settings per person, on the Account page and in the app's settings, all off at first:

- **Ask me before I'm added to a match.** It starts once they agree. Without an answer the request lapses after 15 minutes.
- **Ask me to approve each point against me**, and each of their own points that is taken back or changed.
- **Ask me to approve the final score.** After a no, play goes on. Without an answer the score counts after 24 hours;
  about 3 hours before that, the app sends one reminder.
- **Use my opponent's settings when they are stricter**, for points and the final score.

Changes count at once, also in a match being played. Switching a setting off accepts a point or final score that
was waiting for you, but not one that is waiting for your opponent. The question comes up on the website, in the app, and as a notification
while the app is closed. Admins can answer for someone. Corrections of finished matches by an admin ask nobody.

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

## Home Screen

The Android app's **Live match** widget shows your own live match, or else the one that started last. Without one it
offers **New Match**.

- Matches scored on that phone show at once, and the clock is Android's own.
- Matches scored elsewhere show when the app hears of them: while it is open, with live match notifications on, or
  with Android's own refresh of widgets about every half hour.
- A long press on the app's icon offers **New Match** and the live match.

On an iPhone the website can be added to the Home Screen from Safari's Share menu (`src/app/manifest.ts`). Tell
people with an iPhone to sign in again there: it keeps its own sign-in.

## Match history and calendar

- **Match History** shows every match: winner, score, difference, rounds and playing time. Open one for
  its rounds.
- Pairings always read alphabetically ("Eleni vs Nikos"), whoever was entered first.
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
  backgammon totals and each player's best point streak. Pick one player to see only their pairings, or
  two to compare them.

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
ahead) who barely wins does worse than predicted, and a win never costs rating: then neither rating moves.

**Longer matches count more**, since short ones are mostly dice. Each match is weighted by
√(points played ÷ 5):

| Match | Weight |
| --- | --- |
| 1–0 | about 45% |
| 5 points played | 100% |
| 20 or more points played | 200% (the cap) |

A match nobody scored in changes nothing.

**New players move faster:** K 40 for a player's first 10 matches, then K 20. Until then the rating is
provisional, and the leaderboard shows it with a question mark: "1520?".

**Ratings are replayed** from all finished matches in the order they ended. Fixing or deleting an old match
recalculates everyone. The code is `src/lib/elo.ts`. The Android app has an exact port, checked against
`tests/fixtures/elo-cases.json`.

**Per-game ratings.** Each player also has a rating for Portes, Plakoto and Fevga, in the "By game" part of
the profile. These are replayed round by round:

- Each round is one game.
- A gammon moves the ratings twice as far, a backgammon three times.
- K is 16 for a player's first 20 rounds of that game, then 8.

## Roles and names

| Role | Can |
| --- | --- |
| **Admin** | Everything, including people and the admin tools |
| **Player** | Start matches, log rounds, add new opponents while starting a match |
| **Referee** | Start and score matches, but never plays, so is not listed among players |
| **Guest** | Read only |

**Names.** Everyone has a first and a last name, and is shown as "Maria K." everywhere. An admin can make the
last name optional; someone without one is shown as "Maria".

- The whole last name is shown only on someone's own profile page, and only if they switch that on under
  **Account**. Admins see whole names in the Admin Panel.
- Everyone has a **number** that never changes and is never reused, written with five digits: `#00001`.
- The **username** is always the first name in plain letters (Μαρία → `Maria`). Several people can have the
  same one; together with the number it is unique: `Maria#00001`. Capitals do not matter when signing in.
- Each person changes their own names under **Account**; admins can change anyone's.
- Two people may have the same name. Adding a player whose name is already here asks "Is it the same person?".

**People from before version 1.8** keep their name and username until an admin fills in their first and last
name. The Admin Panel marks them, with a red dot on its button. Their username then becomes their first name,
which they are told once.

**Signing in** is by first and last name, or by username, with a password. Each device remembers which.
If the name and password fit more than one person, the number is asked for too.

**Registering.** With an invite, or without one where **Admin Panel → Registration & invites** lets anyone
register (at most 5 new accounts an hour from one address).

- Any player can make an invite under **Account** (in the app, **Settings**), as a link and a QR code. It
  works once and expires after 15 minutes; someone who opens it in time gets another 15 to fill in the form.
- Players' invites make players. Admins can also invite referees and guests.
- Admins can limit how many people each player brings in, in total and in any 7 days. Off by default. People
  who joined and links that are still open both count.
- The Admin Panel shows who invited whom.
- A red asterisk marks what must be filled in. **Last name is required**, in the same place in the Admin Panel, decides
  whether that includes the last name, here and wherever else a name is typed. On by default. People who left it out sign
  in with the last name empty, or by username. If it is switched on again, the Admin Panel marks them until they have one.

**People without an account** appear in matches but cannot sign in. Whoever added one, and the admins, see a
red "!" next to them and can invite them from their profile; the account keeps the matches so far. "They don't
need an account" removes the mark.

**Forgotten passwords.** An admin makes a reset link (**Edit** on a person), which also works once, for 15 minutes.

**Sign-in safety.**

- Wrong passwords are limited: 5 per account, or 30 in total, from one address in 15 minutes.
- That counts on the reverse proxy to say who is asking. Keep port 8787 closed to the internet, so that everyone comes
  through the proxy; Docker opens published ports past firewalls such as `ufw`.
- Your role is re-read on every request, so a demotion or deletion takes effect at once.
- Changing a password, removing an account or restoring a backup signs that account out everywhere. Your own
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

- add people, fill in names, change roles, and make password reset links;
- open or close registration, decide whether a last name is required, and limit invites;
- merge a duplicate player into another, moving all their matches;
- back up, restore and merge backups;
- **Rebuild stats**;
- in the app, see when the server can be updated. The app looks for new versions, the server never does.

**Recent admin changes** lists every correction made on the website or in the app, with **Undo**.

- Undo puts the matches or people back exactly as they were, with the same ids, so phones get them back too.
- It works only while nothing has changed them since. If a newer correction touched the same match, undo
  that one first.
- The last 200 changes are kept. **Clear history** empties the list, and so does a full restore; the changes
  themselves stay.

## Backups

- **Daily backups.**
  - Once a day the server saves a full backup as `data/backups/auto-<date>.json`, keeping the newest
    `TAVLI_AUTO_BACKUPS` (default 14).
  - It checks at start and every hour, so a restart never skips a day.
  - **Admin Panel → Saved backups** lists them, with **Back up now**, and **Download** and **Delete** for each.
  - They sit on the same disk as the database, so copy them elsewhere too.
- **Download and restore.** **Admin Panel → Backup & restore** downloads one JSON file with every person
  (including password hashes, so logins keep working), photo, match and round. Treat it as private.
  - Restoring replaces everything and signs everyone out.
  - Before a restore, the current data is saved to `data/backups/before-restore-<time>.json`.
  - A file from a newer version is refused with "update Tavli first".
  - Behind a proxy, large restores may need a bigger upload limit (Nginx: `client_max_body_size 50m;`).
- **Before an update** that changes the database, everything is saved as `data/backups/before-update-<time>.json`.
- **Merge a backup.** Adds a file's matches without replacing anything.
  - Players are matched by id, then by name; matches already there are skipped.
  - This is how matches recorded offline in the Android app reach a server.
- **The files themselves.** The whole state is the `data` folder: `tavli.db` with its `-wal`/`-shm` files,
  and `auth-secret`. Copy it while the container is stopped.

## Look and sound

- Light by default. Each device picks light or dark with the sun/moon button or under **Account →
  Appearance**; in the app, **Settings → Theme**, which can also follow the phone.
- **Table sounds** are made in the browser (`src/lib/sounds.ts`), with no audio files:
  - a round: checkers borne off, then dice for the next round;
  - the winning point: the wooden box shuts with a brass latch;
  - **Undo**: a checker slides back;
  - a new match: the board is set up and the opening dice roll.
- Mute on the board or under **Account**, per device.

## Languages

English (the default) and Greek. Switch under **Account → Language** or on the sign-in page; in the app,
**Settings → Language**, which can also follow the phone.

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

Sign-in is a small built-in layer rather than Auth.js. Names and passwords with a few roles need no
OAuth, and this keeps out a dependency.

| Table | Holds |
| --- | --- |
| `users` | Everyone: `name` as shown, `first_name`, `last_name`, `username`, optional `password_hash`, `role`. The id is the number |
| `matches` | Two players, status, optional target, winner, cached totals, times and live timer state |
| `rounds` | Round number, game, winner, points (1, 2 or 3), times |
| `avatars` | One JPEG per person, kept out of `users` so normal queries never load images |
| `change_log` | Filled by SQLite triggers, so the Android app fetches only what changed since its last sync |
| `applied_commands`, `sync_aliases` | Sync bookkeeping: uploads already applied, and players created offline that already existed |
| `opponent_stats` | Head-to-Head cache per pair of players |

Match totals and `opponent_stats` are derived. They are recalculated after every change and rebuilt in full
on each start (or with **Rebuild stats**), so they cannot drift from the rounds.
