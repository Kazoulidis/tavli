// End-to-end check of the Android sync API against a running Tavli server.
//   node tests/sync-e2e.mjs http://127.0.0.1:3300 <admin-username> <admin-password>
// Uses only fresh, randomly named players, so it can run against a test copy.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const [base, username, password] = process.argv.slice(2);
if (!base || !username || !password) {
  console.error("usage: node tests/sync-e2e.mjs <base-url> <admin-username> <admin-password>");
  process.exit(2);
}

const call = async (path, { token, method = "GET", body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const step = (name) => console.log(`✔ ${name}`);

// --- auth
assert.equal((await call("/api/sync")).status, 401);
assert.equal((await call("/api/auth/token", { method: "POST", body: { username, password: "wrong" } })).status, 401);
const login = await call("/api/auth/token", { method: "POST", body: { username, password } });
assert.equal(login.status, 200, JSON.stringify(login.body));
const token = login.body.token;
step("token sign-in, and requests without a token are refused");

// --- full pull
const first = await call("/api/sync?since=0", { token });
assert.equal(first.status, 200);
assert.equal(first.body.full, true);
assert.ok(first.body.users.some((u) => u.uid === login.body.user.uid));
assert.ok(first.body.users.every((u) => !("passwordHash" in u)), "no secrets in pull");
assert.ok(first.body.users.every((u) => typeof u.number === "number" && (u.lastName === null || u.lastName === undefined || u.uid === login.body.user.uid || u.lastNamePublic !== false)), "private last names stay on the server");
let cursor = first.body.cursor;
step(`full pull: ${first.body.users.length} people, ${first.body.matches.length} matches, cursor ${cursor}`);

// --- push a whole offline session: two new players, a match played to 3, with a pause
// Letters only: it is used as a last name.
const tag = Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
const p1 = randomUUID(), p2 = randomUUID(), m = randomUUID();
const t0 = Date.now() - 20 * 60_000; // "played" 20 minutes ago on the phone
const cmd = (type, extra) => ({ id: randomUUID(), type, ...extra });
const r1 = randomUUID(), r2 = randomUUID(), r3 = randomUUID();
const batch = [
  cmd("createPlayer", { playerUid: p1, name: `Alpha ${tag}` }),
  cmd("createPlayer", { playerUid: p2, name: `Beta ${tag}` }),
  cmd("createMatch", { matchUid: m, player1Uid: p1, player2Uid: p2, targetScore: 3, gameType: "portes", at: t0 }),
  cmd("logRound", { matchUid: m, roundUid: r1, winnerUid: p1, points: 1, gameType: "portes", expectedRounds: 0, at: t0 + 5 * 60_000 }),
  cmd("setPaused", { matchUid: m, paused: true, at: t0 + 6 * 60_000 }),
  cmd("setPaused", { matchUid: m, paused: false, at: t0 + 9 * 60_000 }),
  cmd("logRound", { matchUid: m, roundUid: r2, winnerUid: p2, points: 1, gameType: "plakoto", expectedRounds: 1, at: t0 + 12 * 60_000 }),
  cmd("logRound", { matchUid: m, roundUid: r3, winnerUid: p1, points: 2, gameType: "fevga", expectedRounds: 2, at: t0 + 15 * 60_000 }),
];
const pushed = await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands: batch } });
assert.equal(pushed.status, 200, JSON.stringify(pushed.body));
assert.ok(pushed.body.results.every((r) => r.ok), JSON.stringify(pushed.body.results));
step("pushed an offline session: 2 players, a match, 3 rounds and a pause");

// --- the server replays it at the phone's times
const after = await call(`/api/sync?since=${cursor}`, { token });
// A cursor of 0 (nothing logged yet) always means a full copy; otherwise only the changes come back.
assert.equal(after.body.full, cursor === 0);
const match = after.body.matches.find((x) => x.uid === m);
assert.ok(match, "match came back in the incremental pull");
assert.equal(match.status, "completed", "first to 3 finished by itself");
assert.equal(match.winnerUid, p1);
assert.deepEqual([match.player1Score, match.player2Score], [3, 1]);
// 15 minutes of play minus a 3-minute pause.
assert.equal(match.durationSeconds, 12 * 60, `duration ${match.durationSeconds}`);
const rs = after.body.rounds.filter((r) => r.matchUid === m).sort((a, b) => a.roundNumber - b.roundNumber);
assert.deepEqual(rs.map((r) => r.uid), [r1, r2, r3]);
assert.deepEqual(rs.map((r) => r.durationSeconds), [300, 4 * 60, 180], "round 2 excludes the pause");
const alpha = after.body.users.find((u) => u.uid === p1);
assert.equal(alpha.name, `Alpha ${tag[0].toUpperCase()}.`, "one name from an older app becomes a first and a last name");
assert.equal(alpha.username, "alpha");
assert.ok(!alpha.lastName, "and the last name is not sent to phones");
cursor = after.body.cursor;
step("server replayed it at the phone's times: 3-1 win, 12 min playing time, pause excluded");

// --- games in turn: played offline by a new app; an older app's commands leave the turns alone
{
  const g = randomUUID(), at = Date.now() - 5 * 60_000;
  const send = async (...commands) => {
    const r = await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands } });
    assert.ok(r.body.results.every((x) => x.ok), JSON.stringify(r.body.results));
    const pulled = await call(`/api/sync?since=${cursor}`, { token });
    cursor = pulled.body.cursor;
    return pulled.body.matches.find((x) => x.uid === g);
  };
  assert.equal(match.inTurn, false, "off unless asked for");
  const round = (i, gameType) => cmd("logRound", { matchUid: g, roundUid: randomUUID(), winnerUid: p1, points: 1, gameType, expectedRounds: i, at: at + (i + 1) * 60_000 });
  let x = await send(cmd("createMatch", { matchUid: g, player1Uid: p1, player2Uid: p2, targetScore: null, gameType: "portes", at, inTurn: true }), round(0, "portes"), round(1, "plakoto"));
  assert.deepEqual([x.inTurn, x.nextGameType], [true, "fevga"]);
  x = await send(cmd("setNextGame", { matchUid: g, gameType: "portes" }));
  assert.deepEqual([x.inTurn, x.nextGameType], [true, "portes"]);
  x = await send(cmd("setNextGame", { matchUid: g, gameType: "portes", inTurn: false }));
  assert.equal(x.inTurn, false, "the change alone reaches the other phones");
  await send(cmd("deleteMatch", { matchUid: g }));
  step("games in turn, chosen and changed from a phone");
}

// --- retrying the same upload is harmless
const again = await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands: batch } });
assert.ok(again.body.results.every((r) => r.ok));
const quiet = await call(`/api/sync?since=${cursor}`, { token });
assert.equal(quiet.body.matches.length + quiet.body.rounds.length + quiet.body.users.length, 0, "retry changed nothing");
step("retrying the same upload applies nothing twice");

// --- conflicts are rejected, not merged
const stale = cmd("logRound", { matchUid: m, roundUid: randomUUID(), winnerUid: p2, points: 1, gameType: "portes", expectedRounds: 0, at: Date.now() });
const conflict = await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands: [stale] } });
assert.equal(conflict.body.results[0].ok, false);
step(`a stale action is rejected: "${conflict.body.results[0].error}"`);

// --- deletes travel too (admin deletes the test match)
const del = await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands: [cmd("deleteMatch", { matchUid: m })] } });
assert.ok(del.body.results[0].ok, JSON.stringify(del.body.results));
const gone = await call(`/api/sync?since=${cursor}`, { token });
assert.ok(gone.body.deleted.some((d) => d.tbl === "matches" && d.uid === m));
assert.ok([r1, r2, r3].every((uid) => gone.body.deleted.some((d) => d.tbl === "rounds" && d.uid === uid)), "rounds deleted with their match");
step("deleting a match reaches other phones as deletions, rounds included");

// --- long names from older app versions are shortened, not refused (and the match after them still lands)
const send = (commands) => call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands } });
const longUid = randomUUID(), shortUid = randomUUID(), lm = randomUUID();
const longName = `Long ${tag} ` + "x".repeat(90);
const longPush = await send([
  cmd("createPlayer", { playerUid: longUid, name: longName }),
  cmd("createPlayer", { playerUid: shortUid, name: `Short ${tag}` }),
  cmd("createMatch", { matchUid: lm, player1Uid: longUid, player2Uid: shortUid, targetScore: null, gameType: "portes" }),
  cmd("finishMatch", { matchUid: lm }),
]);
assert.ok(longPush.body.results.every((r) => r.ok), JSON.stringify(longPush.body.results));
const longPull = await call("/api/sync?since=0", { token });
const longPlayer = longPull.body.users.find((u) => u.uid === longUid);
assert.equal(longPlayer.name, `Long ${tag} X.`);
step(`a ${longName.length}-character name from an older app is taken (as "${longPlayer.name}"), and its match still arrives`);

// --- one action the server cannot apply is refused, and the ones after it still go through
const okAfter = randomUUID();
const poison = await send([
  cmd("addPastMatch", { matchUid: randomUUID(), player1Uid: p1, player2Uid: p2, startedAt: "not a time", rounds: [{ winner: 1, points: 1, gameType: "portes", durationSeconds: 60 }] }),
  cmd("createPlayer", { playerUid: okAfter, name: `After ${tag}` }),
]);
assert.equal(poison.status, 200, JSON.stringify(poison.body));
assert.equal(poison.body.results[0].ok, false);
assert.equal(poison.body.results[1].ok, true, JSON.stringify(poison.body.results));
step(`a broken action is refused ("${poison.body.results[0].error}") without blocking the rest`);

// --- a match the server gave up on comes back when a phone that kept playing offline uploads its rounds
async function playedOffline(withFirstRound) {
  const em = randomUUID(), start = Date.now() - 3 * 60 * 60_000;
  const first = [cmd("createMatch", { matchUid: em, player1Uid: p1, player2Uid: p2, targetScore: null, gameType: "portes", at: start })];
  if (withFirstRound) {
    first.push(cmd("logRound", { matchUid: em, roundUid: randomUUID(), winnerUid: p1, points: 1, gameType: "portes", expectedRounds: 0, at: start + 10 * 60_000 }));
  }
  assert.ok((await send(first)).body.results.every((r) => r.ok));
  // The server's abandoned-match rule has run by now (it runs after every upload and download).
  const expired = await call("/api/sync?since=0", { token });
  const was = expired.body.matches.find((x) => x.uid === em);
  if (withFirstRound) assert.equal(was?.status, "completed", "finished as abandoned");
  else assert.equal(was, undefined, "deleted as abandoned");
  // The phone, offline all along, logged another round 40 minutes after the last one.
  const n = withFirstRound ? 1 : 0;
  const late = await send([
    cmd("logRound", { matchUid: em, roundUid: randomUUID(), winnerUid: p2, points: 2, gameType: "plakoto", expectedRounds: n, at: start + (n ? 50 : 40) * 60_000 }),
  ]);
  assert.ok(late.body.results[0].ok, JSON.stringify(late.body.results));
  const back = (await call("/api/sync?since=0", { token })).body.matches.find((x) => x.uid === em);
  assert.equal(back.roundsPlayed, n + 1, "the offline round counts");
  // Hours later it is still abandoned, so it ends again, now with every round.
  assert.equal(back.status, "completed");
  await send([cmd("deleteMatch", { matchUid: em })]);
}
await playedOffline(true);
await playedOffline(false);
step("a match the server expired while a phone played offline takes the phone's rounds (with and without earlier rounds)");

// --- waiting for changes
assert.equal((await call("/api/sync/wait?since=0")).status, 401);
const here = (await call("/api/sync?since=0", { token })).body.cursor;
assert.equal((await call(`/api/sync/wait?since=${here - 1}`, { token })).body.cursor, here, "answers at once when there is news");
const started = Date.now();
const waiting = call(`/api/sync/wait?since=${here}`, { token });
await new Promise((r) => setTimeout(r, 1500));
await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands: [cmd("createPlayer", { playerUid: randomUUID(), name: `Wait ${tag}` })] } });
assert.ok((await waiting).body.cursor > here);
assert.ok(Date.now() - started < 10_000, "answers soon after a change");
step("a waiting phone hears of a change at once");

// --- old app versions are told to update
const old = await call("/api/sync", { token, method: "POST", body: { version: 0, clientNow: Date.now(), commands: [] } });
assert.equal(old.status, 409);
step("an app speaking an older sync version is told to update");

console.log("\nAll sync checks passed.");
