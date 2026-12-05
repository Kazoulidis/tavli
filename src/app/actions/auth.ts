"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { endSession, startSession } from "@/lib/auth";

export type LoginState = { error?: string };

let DUMMY_HASH: string | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/");

  const user = username
    ? getDb().select().from(schema.users).where(eq(schema.users.username, username)).get()
    : undefined;
  // Compare against a dummy hash for unknown users so timing does not leak which names exist.
  const hash = user?.passwordHash ?? (DUMMY_HASH ??= bcrypt.hashSync("no-such-user", 10));
  const valid = await bcrypt.compare(password, hash);
  if (!user || !user.passwordHash || !valid) {
    return { error: "Wrong username or password." };
  }

  await startSession(user);
  // Only paths on this site: "//host" and "/\host" would leave it.
  redirect(/^\/(?![/\\])/.test(next) ? next : "/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}
