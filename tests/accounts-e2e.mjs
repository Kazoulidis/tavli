// End-to-end check of accounts: registering, invites and their limits, signing in with namesakes, reset links,
// and the Admin Panel's settings, against a running Tavli server.
//   node tests/accounts-e2e.mjs http://127.0.0.1:3300 <admin-username> <admin-password>
// Uses only fresh, randomly named people and puts the server's settings back, so it can run against a test copy.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const [base, username, password] = process.argv.slice(2);
if (!base || !username || !password) {
  console.error("usage: node tests/accounts-e2e.mjs <base-url> <admin-username> <admin-password>");
  process.exit(2);
}

// Its own address for the server's limits, so running this often does not lock the next run out.
const address = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}`;
const call = async (path, { token, method = "GET", body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", "X-Forwarded-For": address, "X-Real-IP": address, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const post = (path, body, token) => call(path, { token, method: "POST", body });
const step = (name) => console.log(`✔ ${name}`);
const letters = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
const cap = (s) => s[0].toUpperCase() + s.slice(1);

const login = await post("/api/auth/token", { username, password });
assert.equal(login.status, 200, JSON.stringify(login.body));
const token = login.body.token;
const admin = (action, fields = {}) => post("/api/admin", { action, ...fields }, token);
const panel = async () => (await call("/api/admin", { token })).body;
const person = async (uid) => (await panel()).people.find((p) => p.uid === uid);
const cmd = (type, extra) => ({ id: randomUUID(), type, ...extra });
const push = async (who, ...commands) => (await post("/api/sync", { version: 1, clientNow: Date.now(), commands }, who)).body.results;

const before = (await panel()).settings;
const made = [];
const PASS = "e2e-pass-1", OTHER = "e2e-pass-2";
const names = (firstName, lastName, pass = PASS) => ({ firstName, lastName, password: pass, confirm: pass });
const join = async (body) => {
  const res = await post("/api/join", { action: "join", ...body });
  if (res.status === 200) made.push(res.body.user.uid);
  return res;
};
const look = (t) => post("/api/join", { action: "look", token: t });
const invite = (who, extra = {}) => post("/api/invites", { action: "make", ...extra }, who);

try {
  // --- registration closed, then open
  assert.equal((await admin("setRegistration", { on: false })).status, 200);
  const closed = await look();
  assert.equal(closed.status, 403);
  assert.match(closed.body.error, /ask someone who already plays here for an invite link/);
  const first = cap(letters(7)), last = cap(letters(7));
  assert.equal((await join(names(first, last))).status, 400, "no account without an invite");
  assert.equal((await admin("setRegistration", { on: true })).status, 200);
  assert.equal((await look()).status, 200);
  assert.equal((await join({ ...names(first, ""), lastName: "" })).status, 400, "the last name is mandatory");
  const ada = await join(names(first, last));
  assert.equal(ada.status, 200, JSON.stringify(ada.body));
  assert.deepEqual(
    [ada.body.user.name, ada.body.user.username, ada.body.user.role],
    [`${first} ${last[0]}.`, first.toLowerCase(), "player"],
  );
  assert.ok(Number.isInteger(ada.body.user.number));
  step("registering works only while it is switched on, and gives a short name, a username and a number");

  // --- signing in: names, username, username#number
  const signIn = (body) => post("/api/auth/token", body);
  const adaTag = `${first.toLowerCase()}#${String(ada.body.user.number).padStart(5, "0")}`;
  for (const who of [{ firstName: first.toUpperCase(), lastName: last }, { username: first }, { username: first.toUpperCase() }, { username: adaTag }, { username: adaTag.toUpperCase() }]) {
    assert.equal((await signIn({ ...who, password: PASS })).status, 200, JSON.stringify(who));
  }
  assert.equal((await signIn({ firstName: first, lastName: last, password: "wrong-pass" })).status, 401);
  assert.equal((await signIn({ firstName: first, lastName: last })).status, 401);
  step("signing in works by first and last name, by username, and by username with number, in capitals or not");

  // --- two people with the same full name
  const twin = await join(names(first, last, OTHER));
  assert.equal(twin.status, 200, JSON.stringify(twin.body));
  assert.notEqual(twin.body.user.number, ada.body.user.number);
  const byPass = await signIn({ firstName: first, lastName: last, password: OTHER });
  assert.equal(byPass.body.user.uid, twin.body.user.uid, "the password decides between namesakes");
  const same = await join(names(first, last));
  assert.equal(same.status, 200);
  const unclear = await signIn({ firstName: first, lastName: last, password: PASS });
  assert.equal(unclear.status, 409);
  assert.equal(unclear.body.needNumber, true);
  assert.equal(unclear.body.token, undefined);
  const exact = await signIn({ firstName: first, lastName: last, number: String(same.body.user.number), password: PASS });
  assert.equal(exact.body.user.uid, same.body.user.uid);
  assert.equal((await signIn({ username: first, number: String(twin.body.user.number), password: PASS })).status, 401, "the number does not replace the password");
  step("namesakes: the password decides, and only when it fits both is the number asked for");

  // --- the last name may be left out, when an admin allows it
  const lastField = async (path) => /<label[^>]*>(?:(?!<\/label>).)*name="lastName"(?:(?!<\/label>).)*<\/label>/s.exec((await call(path)).text)[0];
  await admin("setLastNameRequired", { on: true });
  assert.equal((await look()).body.lastNameRequired, true);
  assert.match(await lastField("/join"), / \*<\/span>.*required=""/s, "marked and required");
  assert.equal((await admin("createUser", { firstName: first, lastName: "", role: "player" })).status, 400);
  assert.equal((await post("/api/admin", { action: "setLastNameRequired", on: false }, ada.body.token)).status, 403, "only admins decide");
  assert.equal((await admin("setLastNameRequired", { on: false })).status, 200);
  assert.equal((await panel()).settings.lastNameRequired, false);
  assert.equal((await look()).body.lastNameRequired, false);
  assert.doesNotMatch(await lastField("/join"), /\*<|required=""/, "neither marked nor required");
  const soloName = cap(letters(8));
  assert.equal((await join(names("", "Only"))).status, 400, "the first name stays mandatory");
  const solo = await join(names(soloName, " "));
  assert.equal(solo.status, 200, JSON.stringify(solo.body));
  assert.deepEqual([solo.body.user.name, solo.body.user.lastName, solo.body.user.username], [soloName, null, soloName.toLowerCase()]);
  assert.equal((await signIn({ firstName: soloName, lastName: "", password: PASS })).body.user?.uid, solo.body.user.uid);
  assert.equal((await signIn({ username: soloName, password: PASS })).status, 200);
  assert.equal((await signIn({ firstName: soloName, lastName: "Guess", password: PASS })).status, 401);
  assert.equal((await signIn({ firstName: first, lastName: "", password: OTHER })).status, 401, "leaving it out does not find people who have one");
  assert.equal((await person(solo.body.user.uid)).needsNames, false);
  // A phone's quick-add: the same first name alone is the same person, a full name is somebody else.
  const soloAgain = randomUUID(), soloFull = randomUUID();
  await push(ada.body.token, cmd("createPlayer", { playerUid: soloAgain, firstName: soloName, name: soloName }), cmd("createPlayer", { playerUid: soloFull, firstName: soloName, lastName: "Full", name: `${soloName} Full` }));
  made.push(soloFull);
  assert.equal((await panel()).people.filter((p) => p.firstName === soloName).length, 2);
  // Required again: they are marked, phones hear of it, they can still sign in, and a phone's match is not lost.
  const seen = (await call("/api/sync?since=0", { token })).body;
  assert.equal(seen.lastNameRequired, false);
  assert.equal((await admin("setLastNameRequired", { on: true })).status, 200);
  const news = (await call(`/api/sync?since=${seen.cursor}`, { token })).body;
  assert.equal(news.lastNameRequired, true);
  assert.equal(news.users.find((u) => u.uid === solo.body.user.uid)?.needsNames, true);
  assert.equal((await person(solo.body.user.uid)).needsNames, true);
  assert.equal((await signIn({ firstName: soloName, lastName: "", password: PASS })).status, 200);
  assert.doesNotMatch(await lastField("/login"), /required=""/, "so the sign-in form lets them leave it out");
  assert.equal((await post("/api/account", { firstName: soloName, lastName: "" }, solo.body.token)).status, 400);
  const late = randomUUID();
  assert.ok((await push(ada.body.token, cmd("createPlayer", { playerUid: late, firstName: cap(letters(9)) })))[0].ok);
  made.push(late);
  // Merging keeps the more complete name.
  assert.equal((await admin("mergePlayers", { fromUid: soloFull, intoUid: solo.body.user.uid })).status, 200);
  const whole = await person(solo.body.user.uid);
  assert.deepEqual([whole.fullName, whole.name, whole.needsNames], [`${soloName} Full`, `${soloName} F.`, false]);
  step("an admin can make the last name optional; people without one sign in, sync, merge and are marked once it is required again");

  // --- an invite for someone new: tracked, once only
  await admin("setRegistration", { on: false });
  const adaToken = ada.body.token;
  assert.equal((await call("/api/invites")).status, 401);
  const link = (await invite(adaToken)).body.link;
  assert.ok(Math.abs(link.expiresAt - Date.now() - 15 * 60_000) < 60_000, "15 minutes");
  const opened = await look(link.token);
  assert.equal(opened.status, 200);
  const bob = await join({ ...names(cap(letters(6)), cap(letters(6))), token: link.token, ticket: opened.body.ticket });
  assert.equal(bob.status, 200, JSON.stringify(bob.body));
  assert.equal((await look(link.token)).status, 410, "used");
  assert.equal((await join({ ...names("Eve", "Late"), token: link.token, ticket: opened.body.ticket })).status, 400, "the ticket does not reuse it");
  assert.equal((await person(bob.body.user.uid)).invitedBy, `${first} ${last}`);
  assert.equal((await person(ada.body.user.uid)).invited.length, 1);
  assert.equal((await invite(adaToken, { role: "guest" })).status, 400, "players only invite players");
  const cancelled = (await invite(adaToken)).body.link;
  assert.equal((await post("/api/invites", { action: "cancel", id: cancelled.id }, bob.body.token)).status, 200);
  assert.equal((await look(cancelled.token)).status, 200, "nobody else can cancel it");
  await post("/api/invites", { action: "cancel", id: cancelled.id }, adaToken);
  assert.equal((await look(cancelled.token)).status, 410);
  const guestLink = (await invite(token, { role: "guest" })).body.link;
  assert.equal((await look(guestLink.token)).body.role, "guest");
  await post("/api/invites", { action: "cancel", id: guestLink.id }, token);
  step("an invite works once, can be cancelled by its maker, and the admin sees who invited whom");

  // --- limits
  assert.equal((await admin("setInviteLimits", { on: true, total: "", week: "" })).status, 400, "limits need a number");
  assert.equal((await admin("setInviteLimits", { on: true, total: 3, week: 2 })).status, 200);
  const one = await invite(adaToken); // one joined + this one
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.equal(one.body.use.usedWeek, 2);
  const over = await invite(adaToken);
  assert.equal(over.status, 400);
  assert.match(over.body.error, /this week/);
  assert.equal((await invite(adaToken, { replaces: one.body.link.id })).status, 200, "replacing the open one is fine");
  assert.equal((await admin("setInviteLimits", { on: true, total: 2, week: "" })).status, 200);
  assert.match((await invite(adaToken)).body.error, /all your invites/);
  assert.equal((await invite(token)).body.use, null, "admins have no limit");
  assert.equal((await admin("setInviteLimits", { on: false, total: 2, week: "" })).status, 200);
  assert.equal((await invite(adaToken)).status, 200);
  assert.equal((await post("/api/admin", { action: "setInviteLimits", on: false }, adaToken)).status, 403, "only admins set them");
  for (const who of [token, adaToken]) for (const l of (await call("/api/invites", { token: who })).body.open) await post("/api/invites", { action: "cancel", id: l.id }, who);
  step("invite limits count people who joined and open links, and spare admins");

  // --- a quick-added player: marked for whoever added them, claimed with an invite
  const uid = randomUUID(), qFirst = cap(letters(6));
  const added = await push(adaToken, cmd("createPlayer", { playerUid: uid, firstName: qFirst, lastName: "Quick" }));
  assert.ok(added[0].ok, JSON.stringify(added));
  made.push(uid);
  const seenBy = async (t) => (await call("/api/sync?since=0", { token: t })).body.users.find((u) => u.uid === uid);
  assert.equal((await seenBy(adaToken)).needsAccount, true);
  assert.equal((await seenBy(token)).needsAccount, true, "admins see the mark too");
  assert.ok(!(await seenBy(bob.body.token)).needsAccount, "others do not");
  assert.equal((await invite(bob.body.token, { forUid: uid })).status, 400);
  assert.equal((await post("/api/invites", { action: "noAccount", uid, on: true }, bob.body.token)).status, 400);
  assert.equal((await post("/api/invites", { action: "noAccount", uid, on: true }, adaToken)).status, 200);
  assert.ok(!(await seenBy(adaToken)).needsAccount);
  const claim = (await invite(adaToken, { forUid: uid })).body.link;
  const form = (await look(claim.token)).body;
  assert.deepEqual([form.firstName, form.lastName, form.forPlayer], [qFirst, "Quick", true], "names filled in");
  const claimed = await join({ ...names(qFirst, "Changed"), token: claim.token, ticket: form.ticket });
  assert.equal(claimed.body.user.uid, uid, "the same player, so their matches stay");
  assert.equal(claimed.body.user.name, `${qFirst} C.`);
  step("a quick-added player is marked for the right people and keeps their profile when they register");

  // --- quick-adding a name that exists
  const again = await push(adaToken, cmd("createPlayer", { playerUid: randomUUID(), firstName: qFirst, lastName: "Changed" }));
  assert.ok(again[0].ok);
  assert.equal((await panel()).people.filter((p) => p.firstName === qFirst).length, 1, "taken as the same person");
  const other = randomUUID();
  assert.ok((await push(adaToken, cmd("createPlayer", { playerUid: other, firstName: qFirst, lastName: "Changed", isNew: true })))[0].ok);
  made.push(other);
  assert.equal((await panel()).people.filter((p) => p.firstName === qFirst).length, 2, "unless they said it is someone new");
  step("a quick-added namesake is the same person unless the player says otherwise");

  // --- own names, and the public last name
  const renamed = await post("/api/account", { firstName: first, lastName: `${last}`, lastNamePublic: true }, adaToken);
  assert.equal(renamed.body.user.lastNamePublic, true);
  const pub = (await call("/api/sync?since=0", { token: bob.body.token })).body.users;
  assert.equal(pub.find((u) => u.uid === ada.body.user.uid).lastName, last);
  assert.ok(!pub.find((u) => u.uid === twin.body.user.uid).lastName);
  assert.equal(pub.find((u) => u.uid === ada.body.user.uid).name, `${first} ${last[0]}.`, "still short everywhere else");
  step("a last name is only sent to others when its owner made it public");

  // --- password reset
  const reset = (await admin("resetLink", { uid: twin.body.user.uid })).body.link;
  assert.equal((await post("/api/admin", { action: "resetLink", uid: twin.body.user.uid }, adaToken)).status, 403);
  assert.equal((await look(reset.token)).status, 410, "a reset link is not an invite");
  const page = await call(`/reset?token=${encodeURIComponent(reset.token)}`);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('name="confirm"'), "the page asks for a new password");
  assert.ok(!(await call("/reset?token=nonsense")).text.includes('name="confirm"'));
  const second = (await admin("resetLink", { uid: twin.body.user.uid })).body.link;
  assert.ok(!(await call(`/reset?token=${encodeURIComponent(reset.token)}`)).text.includes('name="confirm"'), "a newer link replaces it");
  assert.ok(second.token);
  step("an admin's reset link opens the new-password page, and only the newest one works");

  // --- a link is worth nothing once its maker may no longer make it
  const makerFirst = cap(letters(8)), makerLast = cap(letters(8));
  const maker = await join({ ...names(makerFirst, makerLast), token: (await invite(token)).body.link.token });
  assert.equal(maker.status, 200, JSON.stringify(maker.body));
  const make = (role) => admin("updateUser", { uid: maker.body.user.uid, firstName: makerFirst, lastName: makerLast, role });
  assert.equal((await make("admin")).status, 200);
  const plain = (await invite(maker.body.token)).body.link.token;
  const forReferee = (await invite(maker.body.token, { role: "referee" })).body.link.token;
  const resetBy = (await post("/api/admin", { action: "resetLink", uid: twin.body.user.uid }, maker.body.token)).body.link.token;
  const resetPage = async () => (await call(`/reset?token=${encodeURIComponent(resetBy)}`)).text.includes('name="confirm"');
  assert.deepEqual([(await look(plain)).status, (await look(forReferee)).status, await resetPage()], [200, 200, true]);
  assert.equal((await make("player")).status, 200);
  assert.deepEqual([(await look(plain)).status, (await look(forReferee)).status, await resetPage()], [200, 410, false], "no admin any more: only the plain invite is left");
  assert.equal((await make("guest")).status, 200);
  assert.equal((await look(plain)).status, 410);
  assert.equal((await join({ ...names(cap(letters(7)), cap(letters(7))), token: plain })).status, 400);
  step("links stop working when whoever made them may no longer make them");

  // --- an account from before names: the admin is told, fills them in, and the username follows
  const editedUid = bob.body.user.uid;
  const newFirst = cap(letters(8));
  assert.equal((await admin("updateUser", { uid: editedUid, name: "Old App", username: "old", role: "player" })).status, 400, "an old app cannot edit people");
  assert.equal((await admin("updateUser", { uid: editedUid, firstName: newFirst, lastName: "Renamed", role: "player" })).status, 200);
  const edited = await person(editedUid);
  assert.deepEqual([edited.username, edited.number, edited.needsNames], [newFirst.toLowerCase(), bob.body.user.number, false]);
  step("changing a first name changes the username and keeps the number");

  // --- history and backups
  assert.ok((await panel()).changes.length > 0);
  assert.equal((await post("/api/admin", { action: "clearHistory" }, adaToken)).status, 403);
  assert.equal((await admin("clearHistory")).status, 200);
  assert.equal((await panel()).changes.length, 0);
  const had = new Set((await panel()).backups.files.map((f) => f.name));
  assert.equal((await admin("deleteBackup", { name: "../fresh-test.db" })).status, 400, "only backup files");
  await admin("backupNow");
  const fresh = (await panel()).backups.files.find((f) => !had.has(f.name));
  if (fresh) {
    assert.equal((await admin("deleteBackup", { name: fresh.name })).status, 200);
    assert.ok(!(await panel()).backups.files.some((f) => f.name === fresh.name));
  }
  step(`the history can be cleared${fresh ? ", and a saved backup deleted" : " (backup deletion not tried: today's backup was here before this test)"}`);
} finally {
  await admin("setRegistration", { on: before.registrationOpen });
  await admin("setLastNameRequired", { on: before.lastNameRequired });
  await admin("setInviteLimits", before.inviteLimits);
  for (const uid of made) await admin("deleteUser", { uid });
}
console.log("\nAll account checks passed.");
