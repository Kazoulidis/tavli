import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Kept free of server-only/DB imports so proxy.ts (Node.js runtime) can use it too.

let cached: Uint8Array | undefined;

/** Where the generated secret is kept: next to the database, so it lives in the same volume. */
export function secretFile() {
  const db = path.resolve(/*turbopackIgnore: true*/ process.env.DATABASE_PATH ?? "./data/tavli.db");
  return path.join(path.dirname(db), "auth-secret");
}

/**
 * The key that signs browser sessions and app tokens. AUTH_SECRET wins when it
 * is set. Otherwise the first start writes a random one to data/auth-secret and
 * every later start reads it back, so a plain `docker compose up` needs no
 * secret of its own. Deleting the file signs everyone out.
 */
export function authSecret(): Uint8Array {
  if (cached) return cached;
  let value = process.env.AUTH_SECRET?.trim();
  if (!value) {
    const file = secretFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      // "wx": only the first writer wins, so two processes starting together agree on one secret.
      fs.writeFileSync(file, randomBytes(48).toString("base64url") + "\n", { flag: "wx", mode: 0o600 });
      console.log(`[tavli] Generated a sign-in secret in ${file}. Keep it with the database.`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    value = fs.readFileSync(file, "utf8").trim();
    if (value.length < 32) throw new Error(`${file} is too short to be a secret; delete it to make a new one.`);
  }
  cached = new TextEncoder().encode(value);
  return cached;
}
