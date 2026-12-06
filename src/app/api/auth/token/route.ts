import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { json, signApiToken } from "@/lib/api-auth";
import { clientAddress, loginLocked, loginResult } from "@/lib/rate-limit";

let DUMMY_HASH: string | undefined;

/** The Android app signs in here and keeps the returned token. */
export async function POST(req: Request) {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send JSON with username and password." }, 400);
  }
  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const address = clientAddress(req.headers);
  const locked = loginLocked(address, username);
  if (locked) return json({ error: locked }, 429);
  const user = username
    ? getDb().select().from(schema.users).where(eq(schema.users.username, username)).get()
    : undefined;
  // Compare against a dummy hash for unknown users so timing does not leak which names exist.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? (DUMMY_HASH ??= bcrypt.hashSync("no-such-user", 10)));
  loginResult(address, username, !!user?.passwordHash && ok);
  if (!user?.passwordHash || !ok) return json({ error: "Wrong username or password." }, 401);
  return json({
    token: await signApiToken(user.id, user.passwordHash),
    user: { uid: user.uid, name: user.name, role: user.role, passwordIsDefault: user.passwordIsDefault },
  });
}
