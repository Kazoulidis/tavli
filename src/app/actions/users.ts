"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb, schema } from "@/db";
import { assertUnique, cleanName, cleanUsername, createUser, deleteUser, mergePlayers, updateUser, USERNAME_RULE, type UserInput } from "@/lib/user-ops";
import { ADMIN_TOOLS_COOKIE, THEME_COOKIE, requireAction, setPreferenceCookie, startSession } from "@/lib/auth";
import { attempt, int, str, UserError, type ActionResult } from "@/lib/action-result";
import { LANG_COOKIE, parseLang } from "@/lib/i18n";
import { JOIN_ROLES, makeInvite, type JoinRole } from "@/lib/accounts";

const { users, avatars } = schema;

function userInput(formData: FormData): UserInput {
  return {
    name: str(formData.get("name")),
    username: str(formData.get("username")) || null,
    password: String(formData.get("password") ?? ""),
    role: formData.get("role"),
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

/** Signed-in users change the name everyone sees. */
export async function updateDisplayName(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("guest");
    const db = getDb();
    const me = db.select().from(users).where(eq(users.id, viewer.id)).get();
    if (!me) throw new UserError("User not found.");
    const name = cleanName(str(formData.get("name")), me.username);
    assertUnique(name, null, me.id);
    db.update(users).set({ name }).where(eq(users.id, me.id)).run();
  });
  revalidatePath("/", "layout");
  return result;
}

/** Signed-in users change their own username and/or password. */
export async function updateAccount(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("guest");
    const currentPw = String(formData.get("current") ?? "");
    const username = cleanUsername(str(formData.get("username")));
    const next = String(formData.get("password") ?? "");
    const confirm = String(formData.get("confirm") ?? "");

    const db = getDb();
    const me = db.select().from(users).where(eq(users.id, viewer.id)).get();
    if (!me?.passwordHash || !(await bcrypt.compare(currentPw, me.passwordHash))) {
      throw new UserError("Your current password is wrong.");
    }
    if (!username) throw new UserError(USERNAME_RULE);
    assertUnique(me.name, username, me.id);
    if (next) {
      if (next.length < 8) throw new UserError("Passwords need at least 8 characters.");
      if (next !== confirm) throw new UserError("The two new passwords do not match.");
      if (next === "admin") throw new UserError("Pick something other than the default password.");
    } else if (me.passwordIsDefault) {
      throw new UserError("Set a new password; the default one is not safe to keep.");
    }

    db.update(users)
      .set({
        username,
        ...(next ? { passwordHash: await bcrypt.hash(next, 10), passwordIsDefault: false } : {}),
      })
      .where(eq(users.id, viewer.id))
      .run();
    if (next) await renewSession(viewer.id);
  });
  revalidatePath("/", "layout");
  return result;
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

/** An invite link's token: a new person with `role`, or a login for the existing profile `claimId`. */
export async function adminCreateInvite(role: string, claimId: number | null): Promise<ActionResult & { token?: string }> {
  let token: string | undefined;
  const result = await attempt(async () => {
    await requireAction("admin");
    const r = (JOIN_ROLES as readonly string[]).includes(role) ? (role as JoinRole) : null;
    if (!r) throw new UserError("Unknown role.");
    token = await makeInvite(r, claimId);
  });
  return { ...result, token } as ActionResult & { token?: string };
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
