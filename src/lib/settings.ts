import "server-only";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { UserError } from "./action-result";

/** Choices an admin makes in the Admin Panel, kept in the database. */

const { settings, users, changeLog } = schema;

function read<T>(key: string): T | undefined {
  const row = getDb().select().from(settings).where(eq(settings.key, key)).get();
  return row ? (JSON.parse(row.value) as T) : undefined;
}

function write(key: string, value: unknown) {
  const text = JSON.stringify(value);
  getDb().insert(settings).values({ key, value: text }).onConflictDoUpdate({ target: settings.key, set: { value: text } }).run();
}

/** Whether anyone may register without an invite. ALLOW_SIGNUPS decides until an admin uses the switch. */
export function registrationOpen() {
  return read<boolean>("registrationOpen") ?? ["1", "true", "yes"].includes((process.env.ALLOW_SIGNUPS ?? "").toLowerCase());
}

export const setRegistrationOpen = (open: boolean) => write("registrationOpen", open);

/** Whether everyone needs a last name, when registering and wherever else names are typed. Yes until an admin says otherwise. */
export const lastNameRequired = () => read<boolean>("lastNameRequired") ?? true;

export function setLastNameRequired(on: boolean) {
  if (on === lastNameRequired()) return;
  write("lastNameRequired", on);
  // People without one gain or lose the "needs a name" mark, so phones have to fetch them again.
  const db = getDb();
  const people = db.select({ uid: users.uid }).from(users).where(and(isNotNull(users.firstName), isNull(users.lastName), isNotNull(users.uid))).all();
  if (people.length) db.insert(changeLog).values(people.map((p) => ({ tbl: "users", uid: p.uid!, op: "upsert" as const, at: Date.now() }))).run();
}

/** How many people one player may bring in: ever, and in any 7 days. Null = no limit. Admins have none. */
export type InviteLimits = { on: boolean; total: number | null; week: number | null };

export const inviteLimits = (): InviteLimits => read<InviteLimits>("inviteLimits") ?? { on: false, total: null, week: null };

export function setInviteLimits(input: { on: unknown; total: unknown; week: unknown }) {
  const number = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 9999) throw new UserError("Invite limits are whole numbers from 0 to 9999.");
    return n;
  };
  const next: InviteLimits = { on: input.on === true, total: number(input.total), week: number(input.week) };
  if (next.on && next.total === null && next.week === null) throw new UserError("Fill in at least one invite limit, or switch the limits off.");
  write("inviteLimits", next);
}
