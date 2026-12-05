import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getApiActor, json } from "@/lib/api-auth";
import { UserError } from "@/lib/action-result";
import { rebuildAllStats } from "@/lib/match-service";
import { createUser, deleteUser, listPeople, mergePlayers, updateUser, type UserInput } from "@/lib/user-ops";
import { listAdminChanges, revertAdminChange } from "@/lib/admin-history";
import { keepCount, listBackupFiles, runAutoBackup } from "@/lib/auto-backup";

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
    people: listPeople().map((p) => ({
      uid: p.uid,
      name: p.name,
      username: p.username,
      role: p.role,
      hasLogin: !!p.username && p.hasPassword,
      matches: p.matches,
    })),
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
  username?: unknown;
  password?: unknown;
  role?: unknown;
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
  return {
    name: typeof b.name === "string" ? b.name : "",
    username: typeof b.username === "string" ? b.username : null,
    password: typeof b.password === "string" ? b.password : "",
    role: b.role,
  };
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
      default:
        return json({ error: "Unknown action." }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    throw e;
  }
}
