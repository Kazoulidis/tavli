// End-to-end check of admin undo and the server's saved backups, against a running Tavli server.
//   node tests/admin-e2e.mjs http://127.0.0.1:3300 <admin-username> <admin-password>
// Uses only fresh, randomly named players, so it can run against a test copy.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const [base, username, password] = process.argv.slice(2);
if (!base || !username || !password) {
  console.error("usage: node tests/admin-e2e.mjs <base-url> <admin-username> <admin-password>");
  process.exit(2);
}

const call = async (path, { token, method = "GET", body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const step = (name) => console.log(`✔ ${name}`);

const login = await call("/api/auth/token", { method: "POST", body: { username, password } });
assert.equal(login.status, 200, JSON.stringify(login.body));
const token = login.body.token;

const cmd = (type, extra) => ({ id: randomUUID(), type, ...extra });
const push = async (...commands) => {
  const res = await call("/api/sync", { token, method: "POST", body: { version: 1, clientNow: Date.now(), commands } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.results;
};
const admin = (action, fields = {}) => call("/api/admin", { token, method: "POST", body: { action, ...fields } });
const panel = async () => (await call("/api/admin", { token })).body;
const state = async () => (await call("/api/sync?since=0", { token })).body;
const latestChange = async () => (await panel()).changes[0];

// A finished match between two fresh players.
// Letters only: it is used as a last name.
const tag = Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
const person = async (first) => (await panel()).people.find((p) => p.fullName === `${first} ${tag}`);
const shown = (first) => `${first} ${tag[0].toUpperCase()}.`;
const a = randomUUID(), b = randomUUID(), m = randomUUID();
const r = [randomUUID(), randomUUID(), randomUUID()];
const t0 = Date.now() - 30 * 60_000;
const ok = (results) => assert.ok(results.every((x) => x.ok), JSON.stringify(results));
ok(await push(
  cmd("createPlayer", { playerUid: a, name: `Undo A ${tag}` }),
  cmd("createPlayer", { playerUid: b, name: `Undo B ${tag}` }),
  cmd("createMatch", { matchUid: m, player1Uid: a, player2Uid: b, targetScore: 3, gameType: "portes", at: t0 }),
  cmd("logRound", { matchUid: m, roundUid: r[0], winnerUid: a, points: 1, gameType: "portes", expectedRounds: 0, at: t0 + 60_000 }),
  cmd("logRound", { matchUid: m, roundUid: r[1], winnerUid: b, points: 1, gameType: "plakoto", expectedRounds: 1, at: t0 + 120_000 }),
  cmd("logRound", { matchUid: m, roundUid: r[2], winnerUid: a, points: 2, gameType: "fevga", expectedRounds: 2, at: t0 + 180_000 }),
));
const original = (await state()).matches.find((x) => x.uid === m);
assert.equal(original.status, "completed");
step("set up a finished 3–1 match between two fresh players");

// --- delete, then undo
ok(await push(cmd("deleteMatch", { matchUid: m })));
assert.ok(!(await state()).matches.some((x) => x.uid === m));
let change = await latestChange();
assert.match(change.summary, /^Deleted match: Undo A .* vs Undo B .*, 3–1/);
assert.equal((await admin("revertChange", { id: change.id })).status, 200);
let back = await state();
const restored = back.matches.find((x) => x.uid === m);
assert.deepEqual({ ...restored }, { ...original }, "the match is back exactly as it was");
assert.deepEqual(back.rounds.filter((x) => x.matchUid === m).map((x) => x.uid).sort(), [...r].sort());
const twice = await admin("revertChange", { id: change.id });
assert.equal(twice.status, 400);
assert.match(twice.body.error, /already undone/);
step("a deleted match comes back with the same ids, rounds and scores; undoing twice is refused");

// --- an older change cannot be undone over a newer one
ok(await push(cmd("updateRound", { roundUid: r[1], winnerUid: a, points: 1, gameType: "plakoto", durationSeconds: null })));
const edit = await latestChange();
assert.match(edit.summary, /^Edited round 2: /);
ok(await push(cmd("deleteRound", { roundUid: r[2] })));
const del = await latestChange();
const blocked = await admin("revertChange", { id: edit.id });
assert.equal(blocked.status, 400);
assert.match(blocked.body.error, /changed since/);
assert.equal((await admin("revertChange", { id: del.id })).status, 200);
assert.equal((await admin("revertChange", { id: edit.id })).status, 200);
back = await state();
assert.deepEqual({ ...back.matches.find((x) => x.uid === m) }, { ...original }, "both edits undone, newest first");
step("undo refuses an older edit while a newer one stands, then works newest first");

// --- merge two players, then undo
assert.equal((await admin("mergePlayers", { fromUid: b, intoUid: a })).status, 400, "they played each other");
ok(await push(cmd("createPlayer", { playerUid: randomUUID(), name: `Undo C ${tag}` })));
const c = (await person("Undo C")).uid;
const m2 = randomUUID();
ok(await push(
  cmd("createMatch", { matchUid: m2, player1Uid: c, player2Uid: b, targetScore: 1, gameType: "portes", at: t0 + 600_000 }),
  cmd("logRound", { matchUid: m2, roundUid: randomUUID(), winnerUid: c, points: 1, gameType: "portes", expectedRounds: 0, at: t0 + 660_000 }),
));
assert.equal((await admin("mergePlayers", { fromUid: c, intoUid: a })).status, 200);
let s = await state();
assert.ok(!s.users.some((u) => u.uid === c));
assert.equal(s.matches.find((x) => x.uid === m2).player1Uid, a);
change = await latestChange();
assert.match(change.summary, /^Merged Undo C .* into Undo A /);
// A phone that was offline still knows the duplicate: its matches must land on the kept player.
assert.equal((await admin("createUser", { firstName: "Undo D", lastName: tag, role: "player" })).status, 200);
const dUid = (await person("Undo D")).uid;
const offline = randomUUID();
ok(await push(
  cmd("createMatch", { matchUid: offline, player1Uid: c, player2Uid: dUid, targetScore: 1, gameType: "portes", at: t0 + 700_000 }),
  cmd("logRound", { matchUid: offline, roundUid: randomUUID(), winnerUid: c, points: 1, gameType: "portes", expectedRounds: 0, at: t0 + 760_000 }),
));
s = await state();
assert.equal(s.matches.find((x) => x.uid === offline).winnerUid, a, "the offline match belongs to the kept player");
ok(await push(cmd("deleteMatch", { matchUid: offline })));
assert.equal((await admin("deleteUser", { uid: dUid })).status, 200);
step("a match recorded offline for a merged-away player lands on the kept one");
assert.equal((await admin("revertChange", { id: change.id })).status, 200);
s = await state();
assert.ok(s.users.some((u) => u.uid === c && u.name === shown("Undo C")), "the merged-away player is back");
assert.equal(s.matches.find((x) => x.uid === m2).player1Uid, c, "and owns their match again");
step("merging players can be undone: the duplicate and its matches come back");

// --- a merge where the kept player takes over the duplicate's account, then undo
// The account is created first, so it has the lower id and is put back before the kept player.
const signIn = (lastName, password) => call("/api/auth/token", { method: "POST", body: { firstName: "Login", lastName, password } });
assert.equal((await admin("createUser", { firstName: "Login", lastName: tag, password: "undo-pass-1", role: "player" })).status, 200);
assert.equal((await admin("createUser", { firstName: "Undo F", lastName: tag, role: "player" })).status, 200);
const withLogin = await person("Login");
const f = await person("Undo F");
assert.equal(withLogin.hasLogin, true);
assert.equal((await admin("mergePlayers", { fromUid: withLogin.uid, intoUid: f.uid })).status, 200);
const merged = (await panel()).people.find((p) => p.uid === f.uid);
assert.equal(merged.hasLogin, true, "the kept player took the account");
change = await latestChange();
const undoMerge = await admin("revertChange", { id: change.id });
assert.equal(undoMerge.status, 200, JSON.stringify(undoMerge.body ?? undoMerge.text.slice(0, 200)));
const people = (await panel()).people;
assert.deepEqual([people.find((p) => p.uid === f.uid).fullName, people.find((p) => p.uid === f.uid).hasLogin], [`Undo F ${tag}`, false]);
assert.equal(people.find((p) => p.uid === withLogin.uid)?.hasLogin, true, "the account is back on its own player");
assert.equal((await signIn(tag, "undo-pass-1")).body.user.uid, withLogin.uid);
for (const uid of [withLogin.uid, f.uid]) assert.equal((await admin("deleteUser", { uid })).status, 200);
step("undoing a merge that moved a login puts both people back");

// --- undo is refused, not an error, when the data moved on in ways it cannot reverse
assert.equal((await admin("createUser", { firstName: "Undo E", lastName: tag, role: "player" })).status, 200);
const addE = await latestChange();
const e = (await person("Undo E")).uid;
const m3 = randomUUID();
ok(await push(cmd("createMatch", { matchUid: m3, player1Uid: e, player2Uid: a, targetScore: null, gameType: "portes", at: Date.now() - 60_000 })));
const blockedAdd = await admin("revertChange", { id: addE.id });
assert.equal(blockedAdd.status, 400, blockedAdd.text.slice(0, 200));
assert.match(blockedAdd.body.error, /has played/);
ok(await push(cmd("finishMatch", { matchUid: m3 }))); // no rounds: the match is discarded
assert.equal((await admin("revertChange", { id: addE.id })).status, 200);
step("undoing an added person who has played since is refused with a clear message");

// --- a new password, or a removed login, signs out the account's apps
const gNames = { firstName: "Login", lastName: `${tag}g` };
assert.equal((await admin("createUser", { ...gNames, password: "first-pass-1", role: "player" })).status, 200);
const g = (await panel()).people.find((p) => p.fullName === `Login ${tag}g`);
const gToken = (await signIn(`${tag}g`, "first-pass-1")).body.token;
assert.equal((await call("/api/sync?since=0", { token: gToken })).status, 200);
assert.equal((await admin("updateUser", { uid: g.uid, ...gNames, password: "second-pass-2", role: "player" })).status, 200);
assert.equal((await call("/api/sync?since=0", { token: gToken })).status, 401, "old token refused after a password change");
const gToken2 = (await signIn(`${tag}g`, "second-pass-2")).body.token;
assert.equal((await call("/api/sync?since=0", { token: gToken2 })).status, 200);
assert.equal((await admin("updateUser", { uid: g.uid, ...gNames, removeLogin: true, role: "player" })).status, 200);
assert.equal((await call("/api/sync?since=0", { token: gToken2 })).status, 401, "and after the login is removed");
assert.equal((await call("/api/sync?since=0", { token })).status, 200, "other accounts stay signed in");
assert.equal((await admin("deleteUser", { uid: g.uid })).status, 200);
step("a password change or a removed login signs that account's app out, and only that one");

// --- adding a person, then undo
assert.equal((await admin("createUser", { firstName: "Undo D", lastName: tag, role: "player" })).status, 200);
const d = await person("Undo D");
assert.ok(d);
assert.equal((await admin("revertChange", { id: (await latestChange()).id })).status, 200);
assert.equal(await person("Undo D"), undefined);
step("adding a person can be undone");

// --- saved backups
assert.equal((await admin("backupNow")).status, 200);
const files = (await panel()).backups.files;
const today = files.find((f) => f.auto);
assert.ok(today, JSON.stringify(files));
const file = await call(`/backup/files/${today.name}`, { token });
assert.equal(file.status, 200);
assert.equal(file.body.format, "tavli-backup");
assert.ok(file.body.matches.some((x) => x.uid === m), "the backup has the test match");
assert.equal((await call(`/backup/files/${today.name}`)).status, 403, "not without a login");
assert.equal((await call("/backup/files/..%2F..%2Ftavli.db", { token })).status, 404, "only backup files");
step(`saved a backup now (${today.name}) and downloaded it with the app's token`);

// --- a doctored backup: its "photo" is a web page, which must never be shown as one
{
  const uid = crypto.randomUUID();
  const page = Buffer.from("<script>alert(1)</script>").toString("base64");
  const doc = {
    ...file.body, matches: [], rounds: [],
    users: [{ id: 1, uid, name: `Photo ${uid.slice(0, 6)}`, passwordHash: "x", role: "admin", createdAt: Date.now() }],
    avatars: [{ userId: 1, mime: "text/html", data: page, updatedAt: Date.now() }],
  };
  const form = new FormData();
  form.append("file", new Blob([JSON.stringify(doc)], { type: "application/json" }), "tavli.json");
  const res = await fetch(`${base}/backup/merge`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  assert.equal(res.status, 200, await res.clone().text());
  const made = (await panel()).people.find((p) => p.uid === uid);
  assert.deepEqual([made.role, made.hasLogin], ["player", false], "a merged file makes no accounts");
  const photo = await fetch(`${base}/api/avatars/${uid}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get("content-type"), "application/octet-stream");
  assert.equal(photo.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await admin("deleteUser", { uid })).status, 200);
}
step("a merged backup makes no accounts, and its photos are only ever served as pictures");

// --- tidy up
ok(await push(cmd("deleteMatch", { matchUid: m }), cmd("deleteMatch", { matchUid: m2 })));
for (const uid of [a, b, c]) assert.equal((await admin("deleteUser", { uid })).status, 200);

// --- the app's token is not a browser session, and strangers cannot send endless requests
{
  const asCookie = await fetch(`${base}/backup/export`, { headers: { Cookie: `tavli_session=${token}` } });
  assert.equal(asCookie.status, 403, "an app token does not work as the website's cookie");
  assert.equal((await fetch(`${base}/login`)).headers.get("x-frame-options"), "SAMEORIGIN");
  // Last of all: the server hangs up on these.
  const huge = JSON.stringify({ username: "x".repeat(200_000), password: "y" });
  for (const path of ["/api/auth/token", "/api/join"]) {
    const res = await fetch(base + path, { method: "POST", body: huge });
    assert.equal(res.status, 400, path);
  }
}
step("app tokens are no browser sessions, and oversized sign-ins are refused");
console.log("\nAll admin checks passed.");
