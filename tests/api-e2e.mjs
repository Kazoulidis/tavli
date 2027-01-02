// End-to-end check of the API for other programs (docs/api.md) against a running TEST server.
//   node tests/api-e2e.mjs <url> <key that may score> <key that may only read>
// Make both keys on the test server's Account page. It starts and finishes matches between the first two
// players on the leaderboard, so never point it at a server with real data.

const [url, scoreKey, readKey] = process.argv.slice(2);
if (!url || !scoreKey || !readKey) {
  console.error("usage: node tests/api-e2e.mjs <url> <score key> <read key>");
  process.exit(2);
}

let failed = 0;
function check(ok, label, extra = "") {
  console.log(`${ok ? "✔" : "✘"} ${label}${ok ? "" : " " + extra}`);
  if (!ok) failed++;
}

async function call(method, path, key, body) {
  const headers = {};
  if (key) headers.Authorization = `Bearer ${key}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}
const get = (path, key = readKey) => call("GET", path, key);
const post = (path, body = {}, key = scoreKey) => call("POST", path, key, body);

// ---- keys
check((await get("/api/v1", null)).status === 401, "no key: 401");
check((await get("/api/v1", "tvl_not-a-real-key")).status === 401, "unknown key: 401");
const info = await get("/api/v1");
check(info.status === 200 && info.json.api === 1 && info.json.me?.scope === "read", "read key: who am I", JSON.stringify(info.json));
check((await get("/api/v1", scoreKey)).json?.me?.scope === "score", "score key: scope score");

// ---- a web page on another site asks first whether it may send the key
const preflight = await fetch(url + "/api/v1/players", {
  method: "OPTIONS",
  headers: { Origin: "https://example.com", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
});
check(preflight.ok && /authorization/i.test(preflight.headers.get("access-control-allow-headers") ?? ""), "browsers may send the key", String(preflight.status));
check((await fetch(url + "/api/v1/players", { headers: { Authorization: `Bearer ${readKey}` } })).headers.get("access-control-allow-origin") === "*", "browsers may read the answer");

// ---- players
const players = (await get("/api/v1/players")).json?.players ?? [];
check(players.length >= 2 && players[0].rank === 1 && typeof players[0].elo === "number", "players in leaderboard order", JSON.stringify(players[0]));
check(players.every((p) => /#\d{5,}$/.test(p.username)) && new Set(players.map((p) => p.username)).size === players.length, "every player has a different username", JSON.stringify(players[0]));
const [a, b] = players;
check((await get("/api/v1/players?season=month")).status === 200, "players this month");

// ---- start
check((await post("/api/v1/matches", { player1: a.id, player2: b.id }, readKey)).status === 403, "read key cannot start a match");
check((await post("/api/v1/matches", { player1: a.id, player2: "nobody" })).status === 404, "unknown player: 404");
check((await post("/api/v1/matches", { player1: a.id, player2: a.id })).status === 400, "same player twice: 400");
const started = await post("/api/v1/matches", { player1: b.id, player2: a.id, target: 3, game: "fevga" });
let m = started.json?.match;
check(started.status === 200 && m?.status === "live" && m.round === 1 && m.game === "fevga" && m.target === 3, "match started", JSON.stringify(started.json));
const names = m.players.map((p) => p.name);
check(names.join() === [...names].sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" })).join(), "players listed alphabetically", names.join());
check(m.clock.running === true && m.clock.matchSeconds >= 0, "clock running");

// ---- wait answers when something changes
const first = (await get("/api/v1/wait?since=0")).json?.cursor;
check(typeof first === "number" && first > 0, "wait: cursor at once", String(first));
const t0 = Date.now();
const waiting = get(`/api/v1/wait?since=${first}`);
await new Promise((r) => setTimeout(r, 1500));
let r = await post(`/api/v1/matches/${m.id}/rounds`, { winner: 1, points: 2, expect: 0 });
const woke = await waiting;
check(woke.json?.cursor > first && Date.now() - t0 < 6000, "wait: answers within seconds of a round", `${woke.json?.cursor} after ${Date.now() - t0} ms`);
const quiet = Date.now();
const same = await get(`/api/v1/wait?since=${woke.json.cursor}&seconds=2`);
check(same.json?.cursor === woke.json.cursor && Date.now() - quiet >= 1900, "wait: same cursor after ?seconds=2");

// ---- scoring
m = r.json?.match;
check(r.status === 200 && m.players[0].points === 2 && m.players[0].rounds === 1 && m.roundsPlayed === 1 && m.game === "portes", "round: player 1 scores a gammon", JSON.stringify(r.json));
r = await post(`/api/v1/matches/${m.id}/rounds`, { winner: 1, expect: 0 });
check(r.status === 409, "round with an old expect: 409", JSON.stringify(r));
check((await post(`/api/v1/matches/${m.id}/rounds`, { winner: 1, points: 4 })).status === 400, "4 points: 400");
check((await post(`/api/v1/matches/${m.id}/rounds`, { winner: 1 }, readKey)).status === 403, "read key cannot score");
r = await post(`/api/v1/matches/${m.id}/game`, { game: "plakoto" });
check(r.json?.match?.game === "plakoto", "game set to plakoto");
r = await post(`/api/v1/matches/${m.id}/pause`);
check(r.json?.match?.paused === true && r.json.match.clock.running === false, "paused");
r = await post(`/api/v1/matches/${m.id}/continue`);
check(r.json?.match?.paused === false && r.json.match.clock.running === true, "continued");
r = await post(`/api/v1/matches/${m.id}/undo`, { expect: 1 });
// Undo puts the board back as it was, including the game of the round it takes back.
check(r.json?.match?.roundsPlayed === 0 && r.json.match.players[0].points === 0 && r.json.match.game === "fevga", "undo", JSON.stringify(r.json));
const second = m.players[1];
r = await post(`/api/v1/matches/${m.id}/rounds`, { winner: second.id, points: 3 });
m = r.json?.match;
check(m?.status === "finished" && m.winner === second.id && m.players[1].points === 3, "backgammon by id reaches the target and finishes", JSON.stringify(r.json));
check((await post(`/api/v1/matches/${m.id}/finish`)).status === 400, "finishing a finished match: 400");
check((await post(`/api/v1/matches/${m.id}/explode`)).status === 404, "unknown action: 404");

// ---- reading matches
const one = (await get(`/api/v1/matches/${m.id}`)).json?.match;
check(one?.roundList?.length === 1 && one.roundList[0].points === 3 && one.roundList[0].game === "fevga" && one.paused === undefined, "match with its rounds", JSON.stringify(one));
check((await get(`/api/v1/matches/${m.id}?rounds=0`)).json?.match?.roundList === undefined, "?rounds=0 leaves them out");
check((await get("/api/v1/matches/nope")).status === 404, "unknown match: 404");
const finished = (await get(`/api/v1/matches?status=finished&player=${a.id}&limit=1`)).json?.matches ?? [];
check(finished.length === 1 && finished[0].id === m.id, "newest finished match of a player", JSON.stringify(finished[0]?.id));

// ---- games in turn
let t = (await post("/api/v1/matches", { player1: a.id, player2: b.id, inTurn: true })).json?.match;
check(t?.inTurn === true && t.game === "portes" && one.inTurn === undefined, "a match with the games in turn", JSON.stringify(t));
const played = [];
for (let i = 0; i < 4; i++) {
  played.push(t.game);
  t = (await post(`/api/v1/matches/${t.id}/rounds`, { winner: 1, expect: i })).json?.match;
}
check(played.join() === "portes,plakoto,fevga,portes" && t.game === "plakoto", "they take turns", `${played.join()}, then ${t?.game}`);
check((await post(`/api/v1/matches/${t.id}/game`, { inTurn: "yes" })).status === 400, "inTurn that is not true or false: 400");
check((await post(`/api/v1/matches/${t.id}/game`, {})).status === 400, "neither a game nor inTurn: 400");
t = (await post(`/api/v1/matches/${t.id}/game`, { inTurn: false })).json?.match;
check(t?.inTurn === false && t.game === "plakoto", "turns off, the game stays", JSON.stringify(t));
t = (await post(`/api/v1/matches/${t.id}/rounds`, { winner: 2 })).json?.match;
check(t?.game === "portes", "off: the next round starts as Portes", t?.game);
t = (await post(`/api/v1/matches/${t.id}/game`, { game: "fevga", inTurn: true })).json?.match;
t = (await post(`/api/v1/matches/${t.id}/undo`, { expect: 5 })).json?.match;
check(t?.inTurn === true && t.game === "plakoto", "undo keeps the turns", JSON.stringify(t));
check((await post(`/api/v1/matches/${t.id}/finish`)).json?.match?.status === "finished", "finished");

// ---- an empty match is removed when finished
const empty = (await post("/api/v1/matches", { player1: a.id, player2: b.id })).json?.match;
check((await get("/api/v1/matches?status=live")).json?.matches?.some((x) => x.id === empty.id), "live list has the new match");
r = await post(`/api/v1/matches/${empty.id}/finish`);
check(r.json?.removed === true && r.json.match === null, "finishing with no rounds removes it");
check((await get(`/api/v1/matches/${empty.id}`)).status === 404, "removed match: 404");

console.log(failed ? `\n${failed} API check(s) failed.` : "\nAll API checks passed.");
process.exit(failed ? 1 : 0);
