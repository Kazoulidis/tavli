import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getApiActor, json } from "@/lib/api-auth";
import { UserError } from "@/lib/action-result";
import { rebuildAllStats } from "@/lib/match-service";
import { createUser, deleteUser, listPeople, mergePlayers, updateUser, type UserInput } from "@/lib/user-ops";
import { clearAdminChanges, listAdminChanges, revertAdminChange } from "@/lib/admin-history";
import { deleteBackupFile, keepCount, listBackupFiles, runAutoBackup } from "@/lib/auto-backup";
import { linkForApp } from "@/lib/link-for-app";
import { makeReset } from "@/lib/links";
import { inviteLimits, lastNameRequired, registrationOpen, setInviteLimits, setLastNameRequired, setRegistrationOpen } from "@/lib/settings";

/**
 * The Android app's Admin Panel: people and logins, merging duplicates,
 * rebuilding stats, undoing admin changes and the server's saved backups. Admins only. Unlike scoring, these run straight away on the
 * server (they need passwords and the full user list), so the app does them
 * only while connected and then syncs to pick up the result.
 */

async function admin(req: Request) {
  const actor = await getApiActor(req);
  return actor?.role === "admin" ? actor : null;
}

export async function GET(req: Request) {
  if (!(await admin(req))) return json({ error: "Only an admin can open the Admin Panel." }, 403);
  return json({
    people: listPeople().map(({ id, hasPassword, ...p }) => ({ ...p, number: id, hasLogin: hasPassword })),
    settings: { registrationOpen: registrationOpen(), lastNameRequired: lastNameRequired(), inviteLimits: inviteLimits() },
    changes: listAdminChanges(),
    backups: { keep: keepCount(), files: listBackupFiles() },
  });
}

type Body = {
  action?: unknown;
  uid?: unknown;
  fromUid?: unknown;
  intoUid?: unknown;
  id?: unknown;
  name?: unknown;
  firstName?: unknown;
  lastName?: unknown;
  removeLogin?: unknown;
  password?: unknown;
  role?: unknown;
  on?: unknown;
  base?: unknown;
  total?: unknown;
  week?: unknown;
};

function idOf(uid: unknown) {
  const row =
    typeof uid === "string"
      ? getDb().select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.uid, uid)).get()
      : undefined;
  if (!row) throw new UserError("Person not found.");
  return row.id;
}

function input(b: Body): UserInput {
  // An app older than 1.8 sends one name and a username, which no longer say enough.
  if (b.firstName === undefined) throw new UserError("Update the Tavli Score app to add or edit people on this server.");
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return { firstName: text(b.firstName), lastName: text(b.lastName), password: text(b.password), role: b.role, removeLogin: b.removeLogin === true };
}

export async function POST(req: Request) {
  const actor = await admin(req);
  if (!actor) return json({ error: "Only an admin can do that." }, 403);
  let b: Body;
  try {
    b = await req.json();
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  try {
    switch (b.action) {
      case "createUser":
        await createUser(actor.id, input(b));
        break;
      case "updateUser":
        await updateUser(actor.id, idOf(b.uid), input(b));
        break;
      case "deleteUser":
        deleteUser(actor.id, idOf(b.uid));
        break;
      case "mergePlayers":
        mergePlayers(actor.id, idOf(b.fromUid), idOf(b.intoUid));
        break;
      case "rebuildStats":
        rebuildAllStats();
        break;
      case "revertChange":
        revertAdminChange(Number(b.id), actor.id);
        break;
      case "backupNow":
        if (!runAutoBackup(true)) throw new UserError("Automatic backups are switched off (TAVLI_AUTO_BACKUPS=0).");
        break;
      case "resetLink":
        return json({ ok: true, now: Date.now(), link: linkForApp(makeReset(actor, idOf(b.uid)), "/reset?token=", b.base, req) });
      case "clearHistory":
        clearAdminChanges();
        break;
      case "deleteBackup":
        deleteBackupFile(String(b.name ?? ""));
        break;
      case "setRegistration":
        setRegistrationOpen(b.on === true);
        break;
      case "setLastNameRequired":
        setLastNameRequired(b.on === true);
        break;
      case "setInviteLimits":
        setInviteLimits({ on: b.on, total: b.total, week: b.week });
        break;
      default:
        return json({ error: "Unknown action." }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    throw e;
  }
}
