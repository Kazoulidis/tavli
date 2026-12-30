"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { endSession, isHttps, startSession } from "@/lib/auth";
import { attempt, UserError, type ActionResult } from "@/lib/action-result";
import { createFirstAdmin, register, resetPassword, signIn } from "@/lib/accounts";
import { clientAddress } from "@/lib/rate-limit";
import { markSetUp, needsSetup } from "@/lib/setup";
import { sameSitePath } from "@/lib/safe-path";
import { SIGN_IN_COOKIE } from "@/lib/sign-in-cookie";

export type LoginState = { error?: string; needNumber?: boolean };

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "");

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const byUsername = text(formData, "by") === "username";
  const result = await signIn(
    {
      ...(byUsername ? { username: text(formData, "username") } : { firstName: text(formData, "firstName"), lastName: text(formData, "lastName") }),
      number: text(formData, "number"),
      password: text(formData, "password"),
    },
    clientAddress(await headers()),
  );
  if ("error" in result) return { error: result.error, needNumber: result.needNumber };

  await startSession(result.user);
  // This device opens the sign-in page the same way next time.
  (await cookies()).set(SIGN_IN_COOKIE, byUsername ? "username" : "name", { sameSite: "lax", secure: await isHttps(), path: "/login", maxAge: 60 * 60 * 24 * 365 });
  redirect(sameSitePath(text(formData, "next") || "/"));
}

export async function logout() {
  await endSession();
  redirect("/login");
}

const newAccount = (formData: FormData) => ({
  firstName: text(formData, "firstName"),
  lastName: text(formData, "lastName"),
  password: text(formData, "password"),
  confirm: text(formData, "confirm"),
});
const link = (formData: FormData) => ({ token: text(formData, "token"), ticket: text(formData, "ticket") });

/** /setup: the first admin of a new server. Only works while there is none. */
export async function setupAdmin(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const notSetUp = () => {
      if (!needsSetup()) throw new UserError("This server is already set up. Sign in instead.");
    };
    notSetUp();
    const user = await createFirstAdmin(newAccount(formData), notSetUp);
    markSetUp();
    await startSession(user);
  });
  if (result.ok) redirect("/welcome");
  return result;
}

/** /join: registering, with an invite link or (when an admin has it switched on) without. */
export async function join(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    await startSession(await register(newAccount(formData), link(formData), clientAddress(await headers())));
  });
  if (result.ok) redirect("/welcome");
  return result;
}

/** /reset: a new password, with a link from an admin. */
export async function setNewPassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    await startSession(await resetPassword(text(formData, "password"), text(formData, "confirm"), link(formData)));
  });
  if (result.ok) redirect("/");
  return result;
}
