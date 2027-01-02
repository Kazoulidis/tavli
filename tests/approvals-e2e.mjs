// End-to-end check of match approvals against a running Tavli server.
//   node tests/approvals-e2e.mjs http://127.0.0.1:3300 <admin-username> <admin-password> [database-file]
// With the server's own database file (a throwaway copy!) it also checks the time limits, by moving questions back in time.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";

const [base, username, password, dbFile] = process.argv.slice(2);
if (!base || !username || !password) {
  console.error("usage: node tests/approvals-e2e.mjs <base-url> <admin-username> <admin-password> [database-file]");
  process.exit(2);
}
const step = (name) => console.log(`✔ ${name}`);
const call = async (path, token, body) => {
  const res = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const signIn = async (body) => {
  const r = await call("/api/auth/token", null, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { token: r.body.token, uid: r.body.user.uid };
};
const admin = await signIn({ username, password });
const tag = Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
const person = async (firstName, role = "player") => {
  const secret = randomUUID();
  const made = await call("/api/admin", admin.token, { action: "createUser", firstName, lastName: tag, password: secret, role });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  return signIn({ firstName, lastName: tag, password: secret });
};
const ann = await person("Ann"), ben = await person("Ben"), ref = await person("Ref", "referee");

const choose = async (who, choices) => {
  const approvals = { askJoin: false, askFinal: false, askPoints: false, askMatch: false, ...choices };
  const r = await call("/api/account", who.token, { approvals });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const [k, v] of Object.entries(approvals)) assert.equal(r.body.user[k], v);
};
/** One action as someone's phone sends it; returns { ok, error }. */
const act = async (who, type, extra = {}) => {
  const id = randomUUID();
  const r = await call("/api/sync", who.token, { version: 1, clientNow: Date.now(), commands: [{ id, type, at: Date.now(), ...extra }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...r.body.results[0], id };
};
const ok = async (...a) => {
  const r = await act(...a);
  assert.ok(r.ok, `${a[1]}: ${r.error}`);
  return r;
};
const refused = async (pattern, ...a) => {
  const r = await act(...a);
  assert.ok(!r.ok, `${a[1]} should have been refused`);
  assert.match(r.error, pattern);
};
const all = async (who = ann) => (await call("/api/sync?since=0", who.token)).body;
const get = async (uid) => (await all()).matches.find((m) => m.uid === uid);
const start = async (who, target = null, a = ann, b = ben) => {
  const matchUid = randomUUID();
  await ok(who, "createMatch", { matchUid, player1Uid: a.uid, player2Uid: b.uid, targetScore: target, gameType: "portes" });
  return matchUid;
};
const point = async (who, matchUid, winner, points = 1, how = ok) => {
  const m = await get(matchUid);
  return how(who, "logRound", { matchUid, roundUid: randomUUID(), winnerUid: winner.uid, points, gameType: "portes", expectedRounds: m.roundsPlayed });
};
const answer = async (who, matchUid, approve, extra = {}) => {
  const m = await get(matchUid);
  return ok(who, "answerWaiting", { matchUid, waitingId: m.waiting.id, approve, ...extra });
};
const score = (m) => `${m.player1Score}-${m.player2Score}`;
const eloMatches = async (who) => (await call("/api/v1/players", admin.token)).body.players.find((p) => p.id === who.uid).matches.played;

// --- all off: nothing changes
{
  const m = await start(ann, 2);
  await point(ann, m, ann, 2);
  const done = await get(m);
  assert.equal(done.status, "completed");
  assert.equal(done.waiting, null);
}
step("with everything off, a match runs as before");

// --- joining
await choose(ben, { askJoin: true });
{
  const m = await start(ann, 3);
  let x = await get(m);
  assert.deepEqual([x.waiting.kind, x.waiting.byUid, x.waiting.askUids], ["join", ann.uid, [ben.uid]]);
  assert.equal(x.status, "active", "phones with an older app only know active and completed");
  assert.ok(x.pausedAt, "the clock does not run yet");
  await point(ann, m, ann, 1, (...a) => refused(/waiting for an answer/, ...a));
  await refused(/waiting for an answer/, ann, "setPaused", { matchUid: m, paused: false });
  await refused(/someone else/, ann, "answerWaiting", { matchUid: m, waitingId: x.waiting.id, approve: true });
  await refused(/answered already/, ben, "answerWaiting", { matchUid: m, waitingId: randomUUID(), approve: true });
  const listed = (await call("/api/v1/matches?status=live", admin.token)).body.matches;
  assert.ok(!listed.some((l) => l.id === m), "not in the lists before it starts");
  await answer(ben, m, true);
  x = await get(m);
  assert.equal(x.waiting, null);
  assert.equal(x.pausedAt, null);
  assert.ok(Date.now() - x.startedAt < 30_000);
  await point(ann, m, ann);
  assert.equal(score(await get(m)), "1-0");
  // Starting it yourself is your agreement.
  assert.equal((await get(await start(ben))).waiting, null);
}
step("a player who wants to be asked joins only after saying yes, and the clock starts then");
{
  const m = await start(ann);
  await answer(ben, m, false);
  const x = await get(m);
  assert.equal(x.waiting.refusedByUid, ben.uid);
  assert.ok(x.waiting.closedAt);
  await point(ann, m, ann, 1, (...a) => refused(/did not start/, ...a));
  await refused(/Only whoever/, ben, "cancelWaiting", { matchUid: m, waitingId: x.waiting.id });
  await ok(ann, "cancelWaiting", { matchUid: m, waitingId: x.waiting.id });
  assert.equal(await get(m), undefined, "read and gone");
  const n = await start(ann);
  await ok(ann, "cancelWaiting", { matchUid: n, waitingId: (await get(n)).waiting.id });
  assert.equal(await get(n), undefined, "taken back before an answer");
}
step("a refusal is told to whoever asked, and a request can be taken back");

// --- points
await choose(ben, { askPoints: true });
{
  const m = await start(ann);
  await point(ann, m, ann, 2);
  let x = await get(m);
  assert.equal(score(x), "0-0");
  assert.deepEqual([x.waiting.kind, x.waiting.points, x.waiting.winnerUid, x.waiting.ends], ["round", 2, ann.uid, false]);
  assert.equal(x.pausedAt, null, "the clock keeps running");
  await point(ann, m, ann, 1, (...a) => refused(/waiting for an answer/, ...a));
  // A pause while it waits belongs to the next round, not to the one that waits.
  await ok(ann, "setPaused", { matchUid: m, paused: true });
  await answer(ben, m, true);
  x = await get(m);
  assert.equal(score(x), "2-0");
  assert.ok(x.pausedAt, "still paused");
  await ok(ann, "setPaused", { matchUid: m, paused: false });
  await point(ben, m, ann);
  assert.equal(score(await get(m)), "3-0", "entered by the one who loses the point: agreed already");
  await point(ann, m, ben);
  assert.equal(score(await get(m)), "3-1", "a point for the one who asks needs no question");
  // Taking back Ben's point is asked too; taking back Ann's own is not.
  await ok(ann, "undoLastRound", { matchUid: m, expectedRounds: 3 });
  x = await get(m);
  assert.equal(x.waiting.kind, "undo");
  assert.equal(score(x), "3-1");
  await answer(ben, m, false);
  x = await get(m);
  assert.equal(score(x), "3-1");
  assert.equal(x.waiting.refusedByUid, ben.uid);
  await ok(ann, "undoLastRound", { matchUid: m, expectedRounds: 3 });
  await answer(ben, m, true);
  assert.equal(score(await get(m)), "3-0");
  await ok(ann, "undoLastRound", { matchUid: m, expectedRounds: 2 });
  assert.equal(score(await get(m)), "2-0");
  // Changing or deleting a round is no way around it.
  const r = (await all()).rounds.find((y) => y.matchUid === m);
  await ok(ann, "updateRound", { roundUid: r.uid, winnerUid: ann.uid, points: 3, gameType: "fevga" });
  assert.equal((await get(m)).waiting.kind, "edit");
  await answer(ben, m, true);
  assert.equal(score(await get(m)), "3-0");
  await ok(ben, "updateRound", { roundUid: r.uid, winnerUid: ann.uid, points: 1, gameType: "fevga" });
  assert.equal(score(await get(m)), "1-0", "Ann did not want to be asked, and Ben knows his own entry");
}
step("points against someone who wants to be asked wait for them, and so do undos and edits");

// --- the final score
await choose(ben, { askFinal: true });
{
  const played = await eloMatches(ben);
  const m = await start(ann);
  await point(ann, m, ann, 2);
  assert.equal(score(await get(m)), "2-0", "points themselves are not asked about");
  await ok(ann, "finishMatch", { matchUid: m });
  let x = await get(m);
  assert.deepEqual([x.status, x.waiting.kind, x.endedAt], ["active", "finish", null]);
  assert.equal(await eloMatches(ben), played, "does not count yet");
  await refused(/waiting for an answer/, ann, "setPaused", { matchUid: m, paused: false });
  await answer(ben, m, false);
  x = await get(m);
  assert.equal(x.pausedAt, null, "play goes on");
  assert.equal(x.waiting.refusedByUid, ben.uid);
  await point(ann, m, ben);
  assert.equal((await get(m)).waiting, null, "the next point clears the old answer");
  await ok(ann, "finishMatch", { matchUid: m });
  await answer(ben, m, true);
  x = await get(m);
  assert.deepEqual([x.status, score(x), x.winnerUid], ["completed", "2-1", ann.uid]);
  assert.equal(await eloMatches(ben), played + 1);
}
step("a final score counts only once approved, and a refusal lets the match go on");
{
  // The last point: one question for the point and the final score, and the score waits with it.
  const m = await start(ann, 2);
  await point(ann, m, ann, 2);
  let x = await get(m);
  assert.deepEqual([x.waiting.kind, x.waiting.ends, score(x), x.status], ["round", true, "0-0", "active"]);
  assert.ok(x.pausedAt);
  await answer(ben, m, false);
  x = await get(m);
  assert.deepEqual([score(x), x.pausedAt, x.roundsPlayed], ["0-0", null, 0]);
  await point(ann, m, ann, 2);
  await answer(ben, m, true);
  x = await get(m);
  assert.deepEqual([x.status, score(x), x.winnerUid], ["completed", "2-0", ann.uid]);
  // Entered by Ben himself: done at once.
  const n = await start(ann, 1);
  await point(ben, n, ann);
  assert.equal((await get(n)).status, "completed");
}
step("the last point and the final score are one question");

// --- the same rules for both, a referee, and an admin
await choose(ben, { askPoints: true, askFinal: true });
await choose(ann, { askMatch: true });
{
  const m = await start(ref, 1);
  await point(ref, m, ann);
  let x = await get(m);
  assert.deepEqual(x.waiting.askUids.sort(), [ann.uid, ben.uid].sort());
  await answer(ann, m, true);
  x = await get(m);
  assert.deepEqual(x.waiting.askUids, [ben.uid]);
  await refused(/someone else/, ann, "answerWaiting", { matchUid: m, waitingId: x.waiting.id, approve: true, asAdmin: true });
  await answer(admin, m, true, { asAdmin: true });
  assert.equal((await get(m)).status, "completed");
  await choose(ben, {});
  const n = await start(ref, 1);
  await point(ref, n, ann);
  assert.equal((await get(n)).status, "completed", "Ben asks for nothing any more, so neither does Ann");
}
step("the opponent's stricter settings apply to both, and an admin may decide");

// --- settings changed during a match
await choose(ann, {});
await choose(ben, { askPoints: true });
{
  const m = await start(ann);
  await point(ann, m, ann, 2);
  // Another setting changes nothing about the point that waits.
  await choose(ben, { askPoints: true, askFinal: true });
  let x = await get(m);
  assert.deepEqual([x.waiting.kind, x.player2AskFinal], ["round", true]);
  const { cursor } = await all();
  await choose(ben, {});
  x = await get(m);
  assert.deepEqual([x.waiting, score(x), x.player2AskPoints, x.player2AskFinal], [null, "2-0", false, false]);
  const news = (await call(`/api/sync?since=${cursor}`, ann.token)).body;
  assert.ok(news.matches.some((y) => y.uid === m && !y.player2AskPoints), "phones hear about it");
  await point(ann, m, ann);
  assert.equal(score(await get(m)), "3-0", "no longer asked");
  await choose(ben, { askPoints: true });
  await point(ann, m, ann);
  assert.equal((await get(m)).waiting.kind, "round", "switched on, it counts from the next point");
  await choose(ben, {});
  await point(ann, m, ben);
  await choose(ben, { askPoints: true });
  await ok(ann, "undoLastRound", { matchUid: m, expectedRounds: 4 });
  assert.equal((await get(m)).waiting.kind, "undo");
  await choose(ben, {});
  x = await get(m);
  assert.deepEqual([x.waiting, score(x), x.roundsPlayed], [null, "4-0", 3]);
  const r = (await all()).rounds.find((y) => y.matchUid === m && y.points === 1);
  await choose(ben, { askPoints: true });
  await ok(ann, "updateRound", { roundUid: r.uid, winnerUid: ann.uid, points: 3, gameType: "fevga" });
  assert.equal((await get(m)).waiting.kind, "edit");
  await choose(ben, {});
  assert.equal(score(await get(m)), "6-0");
  await choose(ben, { askFinal: true });
  await ok(ann, "finishMatch", { matchUid: m });
  assert.equal((await get(m)).waiting.kind, "finish");
  await choose(ben, {});
  x = await get(m);
  assert.deepEqual([x.status, x.waiting, x.winnerUid], ["completed", null, ann.uid]);
}
step("settings changed during a match count at once, and switching off accepts what was waiting");
await choose(ann, { askMatch: true });
await choose(ben, { askPoints: true, askFinal: true });
{
  // Ann plays by Ben's rules: he cannot enter a point and switch them off to get it past her.
  const m = await start(ben);
  await point(ben, m, ben, 3);
  await choose(ben, {});
  let x = await get(m);
  assert.deepEqual([x.waiting.askUids, score(x), x.player1AskPoints], [[ann.uid], "0-0", false]);
  await answer(ann, m, false);
  await point(ben, m, ben);
  assert.equal(score(await get(m)), "0-1");
  await ok(ben, "finishMatch", { matchUid: m });
  // Both are asked about the last point; one of them stops asking.
  await choose(ben, { askPoints: true, askFinal: true });
  const n = await start(ref, 1);
  await point(ref, n, ann);
  await choose(ben, {});
  assert.deepEqual((await get(n)).waiting.askUids, [ann.uid]);
  await answer(ann, n, true);
  assert.equal((await get(n)).status, "completed");
  // A request to join is not a live match: it still needs an answer.
  await choose(ben, { askJoin: true, askPoints: true });
  const j = await start(ann);
  await choose(ben, {});
  x = await get(j);
  assert.deepEqual([x.waiting.kind, x.player2AskPoints], ["join", false]);
  await answer(ben, j, false);
}
step("switching off leaves the opponent's questions and requests to join alone");

// --- other things that change during a match
const panel = async (action, fields = {}) => {
  const r = await call("/api/admin", admin.token, { action, ...fields });
  assert.equal(r.status, 200, `${action}: ${JSON.stringify(r.body)}`);
};
const edit = (who, first, fields) => panel("updateUser", { uid: who.uid, firstName: first, lastName: tag, password: "", role: "player", ...fields });
const undoLast = async () => panel("revertChange", { id: (await call("/api/admin", admin.token)).body.changes.find((c) => !c.revertedAt).id });
await choose(ann, {});
await choose(ben, {});
{
  // Both a wish of his own and the opponent's: dropping his own is enough when Ann asks for nothing.
  await choose(ben, { askPoints: true, askMatch: true });
  const m = await start(ann);
  await point(ann, m, ann);
  await choose(ben, { askMatch: true });
  assert.deepEqual([(await get(m)).waiting, score(await get(m))], [null, "1-0"]);
  // A question by Ann's rules stays when Ben changes something else.
  await choose(ann, { askPoints: true });
  await point(ann, m, ann);
  await choose(ben, { askMatch: true, askJoin: true });
  assert.equal((await get(m)).waiting.kind, "round");
  await choose(ben, {});
  assert.equal(score(await get(m)), "2-0");
  await choose(ann, {});

  // Finished, changed, then taken up again.
  await ok(ann, "finishMatch", { matchUid: m });
  await choose(ben, { askPoints: true });
  assert.equal((await get(m)).player2AskPoints, false, "a finished match stays as it is");
  await ok(ann, "resumeMatch", { matchUid: m });
  await point(ann, m, ann);
  assert.equal((await get(m)).waiting.kind, "round");
  await choose(ben, {});
  await ok(ann, "finishMatch", { matchUid: m });
  const n = await start(ann, 1);
  await point(ann, n, ben);
  await choose(ben, { askPoints: true });
  await ok(ann, "undoLastRound", { matchUid: n, expectedRounds: 1 });
  assert.equal((await get(n)).waiting.kind, "undo", "also for an undo of a match that just ended");
  await choose(ben, {});
  await ok(ann, "finishMatch", { matchUid: n });
}
step("a match that is taken up again goes by today's settings");
{
  // Cara loses her account, gets it back by an undo, and becomes a guest: a match never waits for someone who cannot answer.
  const cara = await person("Cara");
  await choose(cara, { askPoints: true });
  const m = await start(ann, null, ann, cara);
  await point(ann, m, ann);
  assert.deepEqual((await get(m)).waiting.askUids, [cara.uid]);
  await edit(cara, "Cara", {});
  assert.ok((await get(m)).waiting, "another name changes nothing");
  await edit(cara, "Cara", { removeLogin: true });
  let x = await get(m);
  assert.deepEqual([x.waiting, score(x), x.player2AskPoints], [null, "1-0", false]);
  await undoLast();
  assert.equal((await get(m)).player2AskPoints, true, "her account is back, and so are her settings");
  await point(ann, m, ann);
  assert.equal((await get(m)).waiting.kind, "round");
  await edit(cara, "Cara", { role: "guest" });
  x = await get(m);
  assert.deepEqual([x.waiting, score(x), x.player2AskPoints], [null, "2-0", false]);
  await ok(ann, "finishMatch", { matchUid: m });
  assert.equal((await get(m)).status, "completed");
}
step("a match never waits for someone who lost their account or became a guest");
{
  // A duplicate's live match goes by the kept person's settings, and changing those does not block the undo of the merge.
  const dana = await person("Dana");
  await choose(dana, { askPoints: true });
  const made = randomUUID();
  await ok(ann, "createPlayer", { playerUid: made, firstName: "Danadouble", lastName: tag, name: `Danadouble ${tag}` });
  const m = await start(ann, null, ann, { uid: made });
  await panel("mergePlayers", { fromUid: made, intoUid: dana.uid });
  let x = await get(m);
  assert.deepEqual([x.player2Uid, x.player2AskPoints], [dana.uid, true]);
  await choose(ben, { askPoints: true });
  await undoLast();
  x = await get(m);
  assert.deepEqual([x.player2Uid, x.player2AskPoints], [made, false]);
  // An admin's correction of a live match can be undone after a player changed their settings, which then still count.
  const n = await start(ann);
  await ok(admin, "updateMatch", { matchUid: n, startedAt: Date.now() - 60_000, endedAt: null, durationSeconds: 0, targetScore: 7 });
  await choose(ben, {});
  await undoLast();
  x = await get(n);
  assert.deepEqual([x.targetScore, x.player2AskPoints], [null, false]);
}
step("merging, and undoing an admin's change, keep a live match on the players' settings");

// --- undo just after the end
await choose(ann, {});
await choose(ben, { askPoints: true });
{
  const m = await start(ann, 1);
  await point(ann, m, ben);
  await ok(ann, "undoLastRound", { matchUid: m, expectedRounds: 1 });
  let x = await get(m);
  assert.deepEqual([x.status, x.waiting.kind], ["completed", "undo"]);
  await refused(/waiting for an answer/, ann, "resumeMatch", { matchUid: m });
  await answer(ben, m, true);
  x = await get(m);
  assert.deepEqual([x.status, score(x), x.roundsPlayed], ["active", "0-0", 0]);
}
step("an undo that reopens a finished match waits too");

// --- the device API
{
  const v1 = (path, body, who = ann) => call(`/api/v1${path}`, who.token, body);
  const made = await v1("/matches", { player1: ann.uid, player2: ben.uid, target: 5 });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.match.id;
  const scored = await v1(`/matches/${id}/rounds`, { winner: ann.uid, points: 2, expect: 0 });
  assert.equal(scored.status, 200, JSON.stringify(scored.body));
  assert.deepEqual(scored.body.match.waiting, { for: [ben.uid], what: "round", winner: ann.uid, points: 2, game: "portes", last: false });
  assert.equal(scored.body.match.roundsPlayed, 0);
  assert.equal((await v1(`/matches/${id}/rounds`, { winner: ann.uid })).status, 400);
  assert.equal((await v1(`/matches/${id}/cancel`, {}, ben)).status, 400, "Ben answers it in the app or on the website");
  const cancelled = await v1(`/matches/${id}/cancel`, {});
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.ok(!("waiting" in cancelled.body.match));
  // Refused: said so, until whoever entered it has read it.
  await v1(`/matches/${id}/rounds`, { winner: ann.uid, points: 3 });
  await answer(ben, id, false);
  const no = (await v1(`/matches/${id}`)).body.match;
  assert.ok(!("waiting" in no) && no.refused.at > 0);
  assert.deepEqual({ ...no.refused, at: 0 }, { by: ben.uid, at: 0, what: "round", winner: ann.uid, points: 3, game: "portes", last: false });
  assert.ok(!("refused" in (await v1(`/matches/${id}/cancel`, {})).body.match));
  await v1(`/matches/${id}/finish`, {});
  // A match nobody joined never started, which must not look like a live one.
  await choose(ben, { askJoin: true });
  const asked = (await v1("/matches", { player1: ann.uid, player2: ben.uid })).body.match;
  assert.deepEqual(asked.waiting, { for: [ben.uid], what: "join" });
  await answer(ben, asked.id, false);
  const never = (await v1(`/matches/${asked.id}`)).body.match;
  assert.deepEqual({ ...never.refused, at: 0 }, { by: ben.uid, at: 0, what: "join" });
  assert.equal(never.clock.running, false);
  assert.deepEqual((await v1(`/matches/${asked.id}/cancel`, {})).body, { match: null, removed: true });
}
step("the device API says what is waiting and what was refused, and can clear both");

// --- time limits, with the question moved back in time
if (dbFile) {
  const db = new Database(dbFile);
  const hours = 3_600_000;
  const back = (uid, ms) => {
    const { waiting } = db.prepare("select waiting from matches where uid = ?").get(uid);
    const w = JSON.parse(waiting);
    db.prepare("update matches set waiting = ? where uid = ?").run(JSON.stringify({ ...w, asked: w.asked - ms, ...(w.closedAt ? { closedAt: w.closedAt - ms } : {}) }), uid);
  };
  await choose(ben, { askJoin: true, askFinal: true, askPoints: true });
  const join = await start(ann);
  back(join, 14 * 60_000);
  assert.ok(!(await get(join)).waiting.closedAt, "still open after 14 minutes");
  back(join, 2 * 60_000);
  let x = await get(join);
  assert.ok(x.waiting.closedAt && x.waiting.refusedByUid === null, "nobody answered");
  back(join, 16 * 60_000);
  assert.equal(await get(join), undefined);
  step("a request to join lapses after 15 minutes, and is gone 15 minutes later");

  const fin = await start(ben);
  await point(ben, fin, ann);
  await ok(ann, "finishMatch", { matchUid: fin });
  const ended = (await get(fin)).waiting.at;
  back(fin, 23 * hours);
  assert.equal((await get(fin)).status, "active", "after 23 hours it still waits");
  back(fin, 2 * hours);
  x = await get(fin);
  assert.deepEqual([x.status, score(x), x.endedAt, x.waiting], ["completed", "1-0", ended, null]);
  step("a final score nobody answers counts after 24 hours, with the time the match really ended");

  // Left open with a point still waiting: after an hour the same question covers the final score, and no point is lost.
  const left = await start(ben);
  await point(ann, left, ann, 2);
  const age = (uid, ms) => {
    const m = db.prepare("select waiting from matches where uid = ?").get(uid);
    const w = m.waiting && JSON.parse(m.waiting);
    db.prepare("update matches set started_at = started_at - ?, round_started_at = round_started_at - ?, waiting = ? where uid = ?").run(ms, ms, w && JSON.stringify({ ...w, at: w.at - ms }), uid);
  };
  age(left, 59 * 60_000);
  assert.equal((await get(left)).waiting.ends, false);
  age(left, 2 * 60_000);
  x = await get(left);
  assert.deepEqual([x.status, x.waiting.ends, score(x)], ["active", true, "0-0"]);
  await answer(ben, left, true);
  x = await get(left);
  assert.deepEqual([x.status, score(x), x.winnerUid], ["completed", "2-0", ann.uid]);
  assert.ok(x.durationSeconds < 60, `the abandoned hour is not playing time (${x.durationSeconds} s)`);

  const alone = await start(ben);
  await point(ben, alone, ann);
  age(alone, 61 * 60_000);
  x = await get(alone);
  assert.deepEqual([x.status, x.waiting.kind, x.waiting.byUid, x.waiting.askUids], ["active", "finish", null, [ben.uid]]);
  await answer(ben, alone, true);
  assert.equal((await get(alone)).status, "completed");
  step("a match left open for an hour asks about its final score, also when a point was still waiting");

  // A phone that kept playing without signal brings the match back, also from that question.
  const revive = await start(ben);
  await point(ben, revive, ann);
  age(revive, 61 * 60_000);
  assert.equal((await get(revive)).waiting.kind, "finish");
  const r = await call("/api/sync", ben.token, { version: 1, clientNow: Date.now(), commands: [{ id: randomUUID(), type: "logRound", at: Date.now() - 30 * 60_000, matchUid: revive, roundUid: randomUUID(), winnerUid: ann.uid, points: 1, gameType: "portes", expectedRounds: 1 }] });
  assert.ok(r.body.results[0].ok, r.body.results[0].error);
  x = await get(revive);
  assert.deepEqual([x.status, score(x), x.waiting], ["active", "2-0", null]);
  step("a phone that played on without signal still brings its match back");

  // The same when a player was merged into someone else meanwhile, or deleted.
  for (const gone of ["merged", "deleted"]) {
    const double = randomUUID();
    await ok(ann, "createPlayer", { playerUid: double, firstName: `Gone${gone}`, lastName: tag, name: `Gone${gone} ${tag}` });
    const m = await start(ann, null, ann, { uid: double });
    age(m, 61 * 60_000);
    assert.equal(await get(m), undefined, "left without a round: removed");
    if (gone === "merged") await panel("mergePlayers", { fromUid: double, intoUid: ben.uid });
    else await panel("deleteUser", { uid: double });
    const played = { type: "logRound", at: Date.now() - 30 * 60_000, matchUid: m, roundUid: randomUUID(), winnerUid: ann.uid, points: 1, gameType: "portes", expectedRounds: 0 };
    const res = (await call("/api/sync", ann.token, { version: 1, clientNow: Date.now(), commands: [{ id: randomUUID(), ...played }] })).body.results[0];
    if (gone === "merged") {
      assert.ok(res.ok, res.error);
      assert.equal((await get(m)).player2Uid, ben.uid);
    } else assert.match(res.error, /Match not found|not found/i);
  }
  step("a match that comes back knows who was merged, and is refused clearly when a player is gone");
  db.close();
}

// --- merging people moves their questions along
{
  await choose(ben, { askPoints: true });
  const m = await start(ann, null, ann, ben);
  await point(ann, m, ann);
  const made = await call("/api/admin", admin.token, { action: "createUser", firstName: "Benny", lastName: tag, password: "", role: "player" });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const into = (await all(admin)).users.find((u) => u.name.startsWith("Benny"));
  const merged = await call("/api/admin", admin.token, { action: "mergePlayers", fromUid: ben.uid, intoUid: into.uid });
  assert.equal(merged.status, 200, JSON.stringify(merged.body));
  const x = await get(m);
  assert.deepEqual(x.waiting.askUids, [into.uid]);
  assert.ok((await all()).users.find((u) => u.uid === into.uid).askPoints, "their choices move with their account");
}
step("merging two people keeps their questions and choices");
console.log("all good");
