import { test } from "node:test";
import assert from "node:assert/strict";
import { FailureLimiter, clientAddress } from "./rate-limit.ts";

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
  assert.equal(clientAddress(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.2" })), "203.0.113.7");
  assert.equal(clientAddress(new Headers({ "x-real-ip": "198.51.100.4" })), "198.51.100.4");
  assert.equal(clientAddress(new Headers()), "unknown");
});
