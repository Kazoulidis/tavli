"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { createUser, deleteUser, mergePlayers, updateOwnApprovals, updateOwnNames, updateUser, type UserInput } from "@/lib/user-ops";
import { ADMIN_TOOLS_COOKIE, THEME_COOKIE, requireAction, setPreferenceCookie, startSession } from "@/lib/auth";
import { attempt, int, str, UserError, type ActionResult } from "@/lib/action-result";
import { LANG_COOKIE, parseLang } from "@/lib/i18n";
import { checkPassword } from "@/lib/accounts";
import type { ApprovalChoices } from "@/lib/approvals";
import { cancelLink, makeInvite, makeReset, mayInviteFor } from "@/lib/links";
import { setInviteLimits, setLastNameRequired, setRegistrationOpen } from "@/lib/settings";

const { users, avatars } = schema;

function userInput(formData: FormData): UserInput {
  return {
    firstName: str(formData.get("firstName")),
    lastName: str(formData.get("lastName")),
    password: String(formData.get("password") ?? ""),
    role: formData.get("role"),
    removeLogin: formData.get("removeLogin") === "on",
  };
}

export async function adminCreateUser(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    await createUser(viewer.id, userInput(formData));
  });
  revalidatePath("/", "layout");
  return result;
}

export async function adminUpdateUser(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    const id = int(formData.get("id"), "User");
    await updateUser(viewer.id, id, userInput(formData));
    // A new password signs out every session of the account, this one included; keep it signed in.
    if (id === viewer.id) await renewSession(viewer.id);
  });
  revalidatePath("/", "layout");
  return result;
}

export async function adminDeleteUser(id: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    deleteUser(viewer.id, id);
  });
  revalidatePath("/", "layout");
  return result;
}

/** What the signed-in person wants to be asked in their matches. */
export async function updateApprovals(c: ApprovalChoices): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    updateOwnApprovals(viewer.id, { askJoin: c.askJoin === true, askFinal: c.askFinal === true, askPoints: c.askPoints === true, askMatch: c.askMatch === true });
  });
  revalidatePath("/", "layout");
  return result;
}

/** Signed-in users change their names, and whether their profile shows the last one. */
export async function updateNames(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("guest");
    updateOwnNames(viewer.id, {
      firstName: str(formData.get("firstName")),
      lastName: str(formData.get("lastName")),
      lastNamePublic: formData.get("lastNamePublic") === "on",
    });
  });
  revalidatePath("/", "layout");
  return result;
}

/** Signed-in users change their own password. */
export async function updatePassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("guest");
    const db = getDb();
    const me = db.select().from(users).where(eq(users.id, viewer.id)).get();
    if (!me?.passwordHash || !(await bcrypt.compare(String(formData.get("current") ?? ""), me.passwordHash))) {
      throw new UserError("Your current password is wrong.");
    }
    const next = String(formData.get("password") ?? "");
    checkPassword(next, String(formData.get("confirm") ?? ""));
    db.update(users).set({ passwordHash: await bcrypt.hash(next, 10) }).where(eq(users.id, viewer.id)).run();
    await renewSession(viewer.id);
  });
  revalidatePath("/", "layout");
  return result;
}

/** The "your username is now …" message was read. */
export async function dismissUsernameNotice() {
  const viewer = await requireAction("guest");
  getDb().update(users).set({ usernameNotice: false }).where(eq(users.id, viewer.id)).run();
  revalidatePath("/", "layout");
}

/** Re-issues this browser's session after its account's password changed (which ends all sessions). */
async function renewSession(userId: number) {
  const me = getDb().select().from(users).where(eq(users.id, userId)).get();
  if (me?.passwordHash) await startSession(me);
}

// ---------------------------------------------------------------- preferences

export async function setLanguage(lang: string) {
  await setPreferenceCookie(LANG_COOKIE, parseLang(lang) === "el" ? "el" : null);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------- invites

export type LinkResult = ActionResult & { link?: { id: number; token: string; expiresAt: number } };

/** A new invite link: for anyone, or (`forId`) for a player who is already here without an account. */
export async function createInvite(input: { role?: string; forId?: number | null; replaces?: number | null }): Promise<LinkResult> {
  let link: LinkResult["link"];
  const result = await attempt(async () => {
    link = makeInvite(await requireAction("player"), input);
  });
  revalidatePath("/account");
  return { ...result, link } as LinkResult;
}

export async function cancelInvite(id: number): Promise<ActionResult> {
  const result = await attempt(async () => cancelLink(await requireAction("player"), id));
  revalidatePath("/account");
  return result;
}

/** Takes away (or brings back) the "no account yet" mark of a player who will never sign in. */
export async function setNoAccount(id: number, noAccount: boolean): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    const person = getDb().select().from(users).where(eq(users.id, id)).get();
    if (!person || !mayInviteFor(viewer, person)) throw new UserError("Only the person who added this player, or an admin, can do that.");
    getDb().update(users).set({ noAccount }).where(eq(users.id, id)).run();
  });
  revalidatePath("/", "layout");
  return result;
}

/** A link with which someone who forgot their password sets a new one. */
export async function adminCreateReset(id: number): Promise<LinkResult> {
  let link: LinkResult["link"];
  const result = await attempt(async () => {
    link = makeReset(await requireAction("admin"), id);
  });
  return { ...result, link } as LinkResult;
}

export async function adminSetRegistration(open: boolean): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("admin");
    setRegistrationOpen(open);
  });
  revalidatePath("/", "layout");
  return result;
}

export async function adminSetLastNameRequired(on: boolean): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("admin");
    setLastNameRequired(on);
  });
  revalidatePath("/", "layout");
  return result;
}

export async function adminSetInviteLimits(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("admin");
    setInviteLimits({ on: formData.get("on") === "on", total: formData.get("total"), week: formData.get("week") });
  });
  revalidatePath("/", "layout");
  return result;
}

export async function setTheme(theme: "light" | "dark") {
  await setPreferenceCookie(THEME_COOKIE, theme === "dark" ? "dark" : null);
  revalidatePath("/", "layout");
}

export async function setAdminTools(on: boolean): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("admin");
    await setPreferenceCookie(ADMIN_TOOLS_COOKIE, on ? "1" : null);
  });
  revalidatePath("/", "layout");
  return result;
}

// ---------------------------------------------------------------- profile photos

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 600 * 1024;

/** Players can set a photo on any player profile; the browser shrinks it before upload. */
export async function uploadAvatar(formData: FormData): Promise<ActionResult> {
  const userId = int(formData.get("userId"), "Player");
  const result = await attempt(async () => {
    await requireAction("player");
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a picture first.");
    if (!PHOTO_TYPES.includes(file.type)) throw new UserError("Use a JPEG, PNG or WebP picture.");
    if (file.size > MAX_PHOTO_BYTES) throw new UserError("That picture is too large.");
    const data = Buffer.from(await file.arrayBuffer());

    const db = getDb();
    db.transaction((tx) => {
      const u = tx.select({ id: users.id, v: users.avatarVersion }).from(users).where(eq(users.id, userId)).get();
      if (!u) throw new UserError("Player not found.");
      const now = new Date();
      tx.insert(avatars)
        .values({ userId, mime: file.type, data, updatedAt: now })
        .onConflictDoUpdate({ target: avatars.userId, set: { mime: file.type, data, updatedAt: now } })
        .run();
      tx.update(users).set({ avatarVersion: (u.v ?? 0) + 1 }).where(eq(users.id, userId)).run();
    });
  });
  revalidatePath("/", "layout");
  return result;
}

export async function removeAvatar(userId: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("player");
    const db = getDb();
    db.transaction((tx) => {
      tx.delete(avatars).where(eq(avatars.userId, userId)).run();
      tx.update(users).set({ avatarVersion: null }).where(eq(users.id, userId)).run();
    });
  });
  revalidatePath("/", "layout");
  return result;
}

// ---------------------------------------------------------------- merging duplicates

export async function adminMergePlayers(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    mergePlayers(viewer.id, int(formData.get("fromId"), "Duplicate"), int(formData.get("intoId"), "Person to keep"));
  });
  revalidatePath("/", "layout");
  return result;
}
