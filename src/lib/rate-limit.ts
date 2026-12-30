/**
 * Slows down password guessing. Each key (an address, or an address plus a
 * username) may fail `limit` times within `windowMs`; after that it is locked
 * until the oldest failure in the window has aged out. A successful sign-in
 * clears the key. Kept in memory: one server process, and a restart forgiving
 * everyone is fine.
 */
export class FailureLimiter {
  private failures = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  // Plain fields rather than parameter properties: the tests run on Node's type stripping.
  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  private recent(key: string) {
    const cutoff = this.now() - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  /** Milliseconds until the key may try again, or 0 when it may try now. */
  retryAfter(key: string) {
    const list = this.recent(key);
    return list.length < this.limit ? 0 : list[list.length - this.limit] + this.windowMs - this.now();
  }

  fail(key: string) {
    this.failures.set(key, [...this.recent(key), this.now()]);
    // Drop forgotten keys now and then so the map cannot grow without end.
    if (this.failures.size > 10_000) for (const k of [...this.failures.keys()]) this.recent(k);
  }

  clear(key: string) {
    this.failures.delete(key);
  }

  /** Takes back the latest failure. */
  forgive(key: string) {
    const list = this.recent(key).slice(0, -1);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
  }
}

/**
 * The visitor's address as the reverse proxy saw it. X-Real-IP first: proxies such as
 * Nginx Proxy Manager set it to the connecting address, replacing whatever the visitor
 * sent. Otherwise the LAST X-Forwarded-For entry, the one the proxy appended: earlier
 * entries come from the visitor and could be made up to dodge the sign-in limits.
 */
export function clientAddress(headers: Headers) {
  return (
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "unknown"
  );
}

const globalLimits = globalThis as unknown as { __tavliLogin?: { perAccount: FailureLimiter; perAddress: FailureLimiter } };

/**
 * Sign-in limits shared by the website and the Android app's token endpoint:
 * 5 wrong passwords per account per address in 15 minutes, and 30 from one
 * address in total (someone trying many usernames).
 */
export function loginLimits() {
  globalLimits.__tavliLogin ??= {
    perAccount: new FailureLimiter(5, 15 * 60_000),
    perAddress: new FailureLimiter(30, 15 * 60_000),
  };
  return globalLimits.__tavliLogin;
}

/**
 * Asks to try a sign-in: returns a message when locked, else null. The attempt counts as failed until
 * loginSucceeded says otherwise. Counting it only after the password check would let many guesses sent at the
 * same moment all pass the limit.
 *
 * `accounts` names everyone the typed name could mean, since the password is tried on each of them. It counts
 * against every one, so switching between full name, username and number buys no extra guesses.
 */
export function loginAttempt(address: string, accounts: string[]) {
  const { perAccount, perAddress } = loginLimits();
  const wait = Math.max(...accounts.map((a) => perAccount.retryAfter(`${address}|${a}`)), perAddress.retryAfter(address));
  if (!wait) {
    for (const a of accounts) perAccount.fail(`${address}|${a}`);
    perAddress.fail(address);
    return null;
  }
  const minutes = Math.ceil(wait / 60_000);
  return minutes === 1
    ? "Too many wrong passwords. Try again in 1 minute."
    : `Too many wrong passwords. Try again in ${minutes} minutes.`;
}

/** The password was right for `account`. The others it was tried on only get this one attempt back, not a clean slate. */
export function loginSucceeded(address: string, accounts: string[], account: string | null) {
  const { perAccount, perAddress } = loginLimits();
  for (const a of accounts) {
    if (a === account) perAccount.clear(`${address}|${a}`);
    else perAccount.forgive(`${address}|${a}`);
  }
  perAddress.forgive(address);
}

const globalJoins = globalThis as unknown as { __tavliJoins?: FailureLimiter };

/** New accounts made without an invite: 5 an hour from one address, so a script cannot fill the server. */
export function joinLimit() {
  globalJoins.__tavliJoins ??= new FailureLimiter(5, 60 * 60_000);
  return globalJoins.__tavliJoins;
}
