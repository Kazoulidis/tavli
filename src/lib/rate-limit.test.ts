import { test } from "node:test";
import assert from "node:assert/strict";
import { FailureLimiter, clientAddress, loginAttempt, loginSucceeded } from "./rate-limit.ts";

test("locks after the limit and unlocks when the oldest failure ages out", () => {
  let now = 0;
  const limiter = new FailureLimiter(3, 1000, () => now);
  for (const t of [0, 100, 200]) {
    now = t;
    assert.equal(limiter.retryAfter("k"), 0);
    limiter.fail("k");
  }
  now = 300;
  assert.equal(limiter.retryAfter("k"), 700); // the failure at 0 expires at 1000
  now = 1000;
  assert.equal(limiter.retryAfter("k"), 0);
  assert.equal(limiter.retryAfter("other"), 0);
});

test("a success clears the key", () => {
  const now = 0;
  const limiter = new FailureLimiter(2, 1000, () => now);
  limiter.fail("k");
  limiter.fail("k");
  assert.ok(limiter.retryAfter("k") > 0);
  limiter.clear("k");
  assert.equal(limiter.retryAfter("k"), 0);
});

test("the client address comes from the reverse proxy's headers", () => {
  // The visitor can send any X-Forwarded-For; the proxy appends the real address last.
  assert.equal(clientAddress(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.7" })), "203.0.113.7");
  assert.equal(clientAddress(new Headers({ "x-real-ip": "198.51.100.4" })), "198.51.100.4");
  assert.equal(
    clientAddress(new Headers({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "1.2.3.4, 198.51.100.4" })),
    "198.51.100.4",
  );
  assert.equal(clientAddress(new Headers()), "unknown");
});

test("guesses sent at the same moment count before their answers are known", () => {
  // Five may run at once; the sixth is refused although none of the five has been answered yet.
  for (let i = 0; i < 5; i++) assert.equal(loginAttempt("192.0.2.1", ["maria"]), null);
  assert.match(loginAttempt("192.0.2.1", ["maria"])!, /^Too many wrong passwords/);
});

test("signing in many times never locks the address", () => {
  for (let i = 0; i < 50; i++) {
    assert.equal(loginAttempt("192.0.2.2", ["nikos"]), null);
    loginSucceeded("192.0.2.2", ["nikos"], "nikos");
  }
});

test("signing in to your own account does not reset the count on a namesake's", () => {
  // Two people called Maria: 7 guesses their own password, which was tried on 8 as well.
  for (let i = 0; i < 4; i++) assert.equal(loginAttempt("192.0.2.3", ["7", "8"]), null);
  assert.equal(loginAttempt("192.0.2.3", ["7", "8"]), null);
  loginSucceeded("192.0.2.3", ["7", "8"], "7");
  assert.equal(loginAttempt("192.0.2.3", ["8"]), null, "the fifth guess on 8");
  assert.match(loginAttempt("192.0.2.3", ["8"])!, /^Too many wrong passwords/);
  assert.equal(loginAttempt("192.0.2.3", ["7"]), null);
});
