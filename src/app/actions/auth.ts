"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { endSession, startSession } from "@/lib/auth";
import { clientAddress, loginLocked, loginResult } from "@/lib/rate-limit";
import { attempt, UserError, type ActionResult } from "@/lib/action-result";
import { createLogin, readInvite, signupsOpen } from "@/lib/accounts";
import { markSetUp, needsSetup } from "@/lib/setup";
import { N_ } from "@/lib/n";
import { sameSitePath } from "@/lib/safe-path";

export type LoginState = { error?: string };

let DUMMY_HASH: string | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/");
  const address = clientAddress(await headers());
  const locked = loginLocked(address, username);
  if (locked) return { error: locked };

  const user = username
    ? getDb().select().from(schema.users).where(eq(schema.users.username, username)).get()
    : undefined;
  // Compare against a dummy hash for unknown users so timing does not leak which names exist.
  const hash = user?.passwordHash ?? (DUMMY_HASH ??= bcrypt.hashSync("no-such-user", 10));
  const valid = await bcrypt.compare(password, hash);
  loginResult(address, username, !!user?.passwordHash && valid);
  if (!user || !user.passwordHash || !valid) {
    return { error: N_("Wrong username or password.") };
  }

  await startSession(user);
  redirect(sameSitePath(next));
}

export async function logout() {
  await endSession();
  redirect("/login");
}

const newLogin = (formData: FormData) => ({
  name: String(formData.get("name") ?? ""),
  username: String(formData.get("username") ?? ""),
  password: String(formData.get("password") ?? ""),
  confirm: String(formData.get("confirm") ?? ""),
});

/** /setup: the first admin of a new server. Only works while there is none. */
export async function setupAdmin(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const notSetUp = () => {
      if (!needsSetup()) throw new UserError("This server is already set up. Sign in instead.");
    };
    notSetUp();
    // Checked again right before the admin is written, in case two people sent the form at once.
    const user = await createLogin(newLogin(formData), "admin", null, notSetUp);
    markSetUp();
    await startSession(user);
  });
  if (result.ok) redirect("/");
  return result;
}

/** /join: open sign-up (ALLOW_SIGNUPS) or an invite link from an admin. */
export async function join(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    if (needsSetup()) throw new UserError("This server is not set up yet.");
    const token = String(formData.get("invite") ?? "");
    const invite = token ? await readInvite(token) : null;
    if (token && !invite) throw new UserError("This invite link has expired or was already used. Ask for a new one.");
    if (!invite && !signupsOpen()) throw new UserError("Sign-up is closed on this server. Ask an admin for an invite link.");
    const user = await createLogin(newLogin(formData), invite?.role ?? "player", invite?.claim?.id ?? null);
    await startSession(user);
  });
  if (result.ok) redirect("/");
  return result;
}
