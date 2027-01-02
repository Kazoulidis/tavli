# Tavli Score API

A small JSON API for your own programs and devices: a scoreboard on the wall, an app for a phone the
Android app does not run on, a script. It reads players and matches, and can start and score live
matches. Answers are short, so a microcontroller (ESP32, ESP8266) or an old phone can read them.

Everything is under `https://<your server>/api/v1`. Version 1 will only gain fields, never lose or rename them.

## Keys

Only admins make keys, on the website: **Account → API keys → Make a key**. Give it a name (the device
it is for) and choose what it may do:

- **Read scores and players**: only the `GET` requests below.
- **Also start and score matches**: also the `POST` requests.

A key that may score can do what anyone may do on a live match, and no more: no editing finished matches,
no deleting. It is shown once; copy it into your program then. Delete a key on the same page when a device
is lost or retired. A key stops working when its admin is made a player or guest, or deleted, and restoring
a backup on the server removes all keys.

Send it with every request:

```
Authorization: Bearer tvl_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Without a key the API answers 401, except on a server that lets anyone read its website without signing in
(`PUBLIC_READ=true`): there the `GET` requests work without a key too. Scoring always needs one.

## Answers

Always JSON with `Content-Type: application/json`. A failure has a status other than 200 and a message:

```json
{ "error": "This key may only read. Make one that may score." }
```

| Status | Meaning |
| --- | --- |
| 400 | The request breaks a rule (the message says which), e.g. points must be 1, 2 or 3 |
| 401 | No key, or a key that no longer exists |
| 403 | The key may only read |
| 404 | No such match, player or action |
| 409 | The match changed since you last read it (see `expect`) |

Ids are text (`"3f1c…"`), the same in every request. Times are milliseconds since 1970 (UTC), durations
are whole seconds.

## Reading

### `GET /api/v1`

Which server this is and whose key it is. A cheap first request to test a key.

```json
{ "api": 1, "server": "1.10.0", "me": { "id": "a1…", "name": "Eleni K.", "role": "admin", "scope": "score" } }
```

`me` is `null` when a server that lets anyone read is asked without a key.

### `GET /api/v1/players`

Every player, in leaderboard order (Elo). `?season=year` or `?season=month` counts only this year or month.

```json
{ "players": [
  { "id": "a1…", "name": "Eleni K.", "username": "Eleni#00001", "rank": 1, "elo": 1531,
    "matches": { "played": 14, "won": 9, "lost": 5, "drawn": 0 },
    "rounds": { "played": 105, "won": 58 }, "points": { "for": 58, "against": 47 }, "live": 0 }
] }
```

`name` is what everyone sees: the first name and the first letter of the last name, if there is one. Two people
can have the same; `username` (since 1.9.1) is always different, and is `#00012` for someone without a first name
on record.

### `GET /api/v1/matches`

Newest first. `?status=live` (only matches being played) or `?status=finished`; `?player=<id>`;
`?limit=` 1 to 100, default 20.

```json
{ "matches": [ { …a match… } ] }
```

### `GET /api/v1/matches/<id>`

One match, with its rounds. `?rounds=0` leaves the rounds out.

```json
{ "match": {
  "id": "9c2…",
  "status": "live",
  "players": [
    { "id": "a1…", "name": "Eleni K.", "points": 3, "rounds": 2 },
    { "id": "b7…", "name": "Maria P.", "points": 1, "rounds": 1 }
  ],
  "target": 5,
  "roundsPlayed": 3,
  "winner": null,
  "startedAt": 1765900000000,
  "endedAt": null,
  "clock": { "matchSeconds": 1260, "roundSeconds": 95, "running": true },
  "now": 1765901260000,
  "paused": false,
  "round": 4,
  "game": "portes",
  "inTurn": false,
  "roundList": [ { "n": 1, "winner": "a1…", "points": 2, "game": "portes", "seconds": 410 } ]
} }
```

- `players` are in alphabetical order, as on the website and in the app. That order decides what
  `winner: 1` and `winner: 2` mean when scoring.
- `status` is `live` or `finished`. `paused`, `round` (the one being played) and `game` (what it is played
  as: `portes`, `plakoto` or `fevga`) are only there while it is live.
- `inTurn` (since 1.10.0) is `true` when the games take turns: after each round `game` moves on to the next of Portes,
  Plakoto and Fevga. Otherwise every round starts as Portes. Only there while the match is live.
- `winner` is a player's id, or `null` for a draw or a match still on.
- `waiting` is only there while a player still has to approve something, as people can ask for in their settings:

  ```json
  "waiting": { "for": ["b7…"], "what": "round", "winner": "a1…", "points": 2, "game": "portes", "last": false }
  ```

  `for` lists who has yet to agree. `what` is `join` (the match starts once they do), `round`, `undo`, `edit` (a
  round changed on a phone or the website) or `finish` (the final score). `winner`, `points` and `game` are there for
  `round` and `edit`; `last` says that the round also ends the match. The score does not include any of it yet.
  Until it is answered, scoring is refused with 400; `cancel` takes it back. They answer in the app or on the website.
- `refused` (since 1.9.1) is there after a no, or when nobody answered in time:

  ```json
  "refused": { "by": "b7…", "at": 1765901200000, "what": "round", "winner": "a1…", "points": 2, "game": "portes", "last": false }
  ```

  `by` is who said no, or `null` when nobody answered; the rest is as in `waiting`. The score stays as it was and play
  goes on. It stays until the key's owner has read it in the app or on the website, `cancel` clears it, or something
  else needs an answer. **With `what: "join"` the match never started**, although its `status` still says `live`.
- `clock` is worked out at `now`. While `running`, add the seconds since you asked to keep it ticking.

### `GET /api/v1/wait?since=<cursor>`

Waits for news. Start with `since=0`: the answer comes at once with `{ "cursor": 1234 }`. Then ask again
with that cursor: the answer comes as soon as anything changes (a round, a new match, a pause), or after
45 seconds with the same cursor. When the cursor changes, read what you show again. `?seconds=` waits
less, for clients whose connections time out sooner.

This is how a scoreboard stays current without asking every second.

## Scoring

These need a key that may score. Each answers with the match as it is afterwards (`{ "match": … }`), so
there is no need to read it again.

### `POST /api/v1/matches`

```json
{ "player1": "a1…", "player2": "b7…", "target": 5, "game": "portes" }
```

Starts a live match. `target` (first to that many points, 1 to 99) and `game` (the first round's game) may
be left out: no target, Portes. `"inTurn": true` (since 1.10.0) plays the games in turn.

If one of the players wants to be asked first, the match comes back with `waiting`, and is in no list until they
agree. It comes back with `refused` after a no, or after 15 minutes without an answer, and is gone 15 minutes later.

### `POST /api/v1/matches/<id>/rounds`

```json
{ "winner": 1, "points": 2, "expect": 3 }
```

Scores a round.

- `winner`: a player's id, or `1` or `2` for the first or second player in `players`.
- `points`: `1` (default), `2` for a gammon (διπλό), `3` for a backgammon (τριπλό).
- `game`: what the round was played as; by default the match's `game`.
- `expect`, optional but worth sending: the `roundsPlayed` you last saw. If the match has changed since
  (a second press of the same button, or someone scoring on a phone), the round is refused with 409 rather
  than counted twice.

Reaching the target finishes the match.

### `POST /api/v1/matches/<id>/<action>`

| Action | Body | Does |
| --- | --- | --- |
| `pause` | | Stops the clocks |
| `continue` | | Starts them again |
| `game` | `{ "game": "plakoto" }` | Sets what the next round is played as. With `"inTurn": true` or `false`, alone or together with it, the games take turns or stop doing so (since 1.10.0) |
| `undo` | `{ "expect": 4 }` (optional) | Takes back the last round, also within 2 minutes of the match ending |
| `finish` | | Ends the match now; level points are a draw. A match with no rounds is removed: `{ "match": null, "removed": true }` |
| `cancel` | | Takes back what waits for an answer (see `waiting`), if the key's owner entered it, or clears `refused`. A match that has not started is removed, as above |

## Examples

### curl

```sh
KEY=tvl_xxxxxxxx
curl -H "Authorization: Bearer $KEY" "https://tavli.example.com/api/v1/matches?status=live&limit=1"
curl -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"winner":1,"points":1}' "https://tavli.example.com/api/v1/matches/9c2…/rounds"
```

### ESP32 scoreboard (Arduino)

Shows the live match, and waits for changes in between. Two buttons could score with
`POST …/rounds` and `{"winner":1}` or `{"winner":2}`.

```cpp
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>

const char* SERVER = "https://tavli.example.com";
const char* KEY = "tvl_xxxxxxxx";
long cursor = 0;

String get(const String& path, int timeoutMs) {
  WiFiClientSecure tls;
  tls.setInsecure();  // or tls.setCACert(...) with your server's root certificate
  HTTPClient http;
  http.setTimeout(timeoutMs);
  http.begin(tls, String(SERVER) + path);
  http.addHeader("Authorization", String("Bearer ") + KEY);
  int code = http.GET();
  String body = code == 200 ? http.getString() : "";
  http.end();
  return body;
}

void showLiveMatch() {
  JsonDocument doc;
  if (deserializeJson(doc, get("/api/v1/matches?status=live&limit=1", 10000))) return;
  JsonObject m = doc["matches"][0];
  if (m.isNull()) { /* draw "no match" */ return; }
  const char* a = m["players"][0]["name"]; int pa = m["players"][0]["points"];
  const char* b = m["players"][1]["name"]; int pb = m["players"][1]["points"];
  // draw a, pa, pb, b; m["clock"]["matchSeconds"] counts on while m["clock"]["running"]
}

void loop() {
  JsonDocument doc;
  // Returns within 45 s, at once when something changed.
  if (!deserializeJson(doc, get("/api/v1/wait?since=" + String(cursor), 50000))) {
    long next = doc["cursor"];
    if (next != cursor) { cursor = next; showLiveMatch(); }
  } else {
    delay(5000);  // no network: try again shortly
  }
}
```

### Java ME (Symbian, other old phones)

```java
HttpConnection c = (HttpConnection) Connector.open(SERVER + "/api/v1/matches?status=live&limit=1");
c.setRequestProperty("Authorization", "Bearer " + KEY);
if (c.getResponseCode() == HttpConnection.HTTP_OK) {
    InputStream in = c.openInputStream();
    // read it all and parse the JSON (a small parser such as org.json.me is enough)
}
c.close();
```

Old phones often cannot open modern HTTPS: their TLS versions and root certificates are long out of date.
Reach the server over plain HTTP inside your own network, or through a proxy that speaks the phone's older
TLS. Keep keys off plain HTTP across the internet: anyone on the way could read them.
