import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gt, gte, isNull } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import { getDb, schema } from "@/db";
import type { Role, User } from "@/db/schema";
import { UserError } from "./action-result";
import { authSecret } from "./auth-secret";
import { isPlayerRole } from "./constants";
import type { Tx } from "./match-ops";
import { splitName } from "./names";
import { inviteLimits } from "./settings";

/**
 * Invite links (players and admins make them) and password-reset links (admins only). Both work once and
 * for 15 minutes. Whoever opens one in time gets a "ticket" with the page: a signed note that lets them
 * send the form for another 15 minutes, so a link never runs out while someone is typing.
 */

const { links, users } = schema;

export const LINK_MINUTES = 15;
const LINK_MS = LINK_MINUTES * 60_000;
const WEEK_MS = 7 * 24 * 60 * 60_000;
const TICKET = "tavli-link-ticket";

/** Roles an invite may give. Admins are only made by another admin. */
export const JOIN_ROLES = ["player", "referee", "guest"] as const satisfies readonly Role[];
export type JoinRole = (typeof JOIN_ROLES)[number];

export const INVITE_DEAD = "This invite link has expired or was already used. Ask for a new one.";
export const RESET_DEAD = "This link has expired or was already used. Ask an admin for a new one.";

export type Actor = { id: number; role: Role };
type Link = typeof links.$inferSelect;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
/** Unused, not cancelled and not expired. */
const stillOpen = (now: number) => and(isNull(links.usedAt), isNull(links.cancelledAt), gt(links.expiresAt, now));

/** May this person invite that player (who has no account), or say they need none? Whoever added them, and admins. */
export const mayInviteFor = (actor: Actor, person: Pick<User, "passwordHash" | "role" | "addedById">) =>
  !person.passwordHash && person.role === "player" && (actor.role === "admin" || (isPlayerRole(actor.role) && person.addedById === actor.id));

/** Players without an account that this viewer added (admins: everyone's), for the red mark next to them. */
export function needAccountFor(viewer: { id: number | null; role: Role }): ReadonlySet<number> {
  if (viewer.id === null || !isPlayerRole(viewer.role)) return new Set();
  const list = getDb()
    .select({ id: users.id })
    .from(users)
    .where(and(isNull(users.passwordHash), eq(users.role, "player"), eq(users.noAccount, false), viewer.role === "admin" ? undefined : eq(users.addedById, viewer.id)))
    .all();
  return new Set(list.map((u) => u.id));
}

// ---------------------------------------------------------------- limits

/** How much of the invite limits a player has used, open links included; null when nothing limits them. */
export function inviteUse(actor: Actor, now = Date.now()) {
  const limits = inviteLimits();
  if (!limits.on || actor.role === "admin") return null;
  const db = getDb();
  const joined = (since?: number) =>
    db.select({ n: count() }).from(users)
      .where(and(eq(users.invitedById, actor.id), since === undefined ? undefined : gte(users.joinedAt, new Date(since))))
      .get()!.n;
  const open = db.select({ n: count() }).from(links).where(and(eq(links.createdById, actor.id), eq(links.kind, "invite"), stillOpen(now))).get()!.n;
  return { total: limits.total, week: limits.week, usedTotal: joined() + open, usedWeek: joined(now - WEEK_MS) + open };
}

// ---------------------------------------------------------------- making and cancelling

function make(tx: Tx, values: Pick<Link, "kind" | "createdById" | "role" | "forId">, now: number) {
  const token = randomBytes(24).toString("base64url");
  const row = tx.insert(links).values({ ...values, hash: hashOf(token), createdAt: now, expiresAt: now + LINK_MS }).returning().get();
  return { id: row.id, token, expiresAt: row.expiresAt };
}

/** A new invite. `forId` invites an existing player without an account; `replaces` cancels an earlier link of yours. */
export function makeInvite(actor: Actor, input: { role?: unknown; forId?: number | null; replaces?: number | null }, now = Date.now()) {
  if (!isPlayerRole(actor.role)) throw new UserError("Only players can invite others.");
  const role = input.role ?? "player";
  if (!(JOIN_ROLES as readonly unknown[]).includes(role)) throw new UserError("Unknown role.");
  if (role !== "player" && actor.role !== "admin") throw new UserError("Only an admin can invite referees and guests.");
  return getDb().transaction((tx) => {
    if (input.replaces) cancelLink(actor, input.replaces, now);
    const forId = input.forId ?? null;
    if (forId !== null) {
      const person = tx.select().from(users).where(eq(users.id, forId)).get();
      if (!person) throw new UserError("Person not found.");
      if (person.passwordHash) throw new UserError("This person can already sign in.");
      if (!mayInviteFor(actor, person)) throw new UserError("Only the person who added this player, or an admin, can invite them.");
      // One open link per player: a new one replaces the last.
      tx.update(links).set({ cancelledAt: now }).where(and(eq(links.kind, "invite"), eq(links.forId, forId), stillOpen(now))).run();
    }
    const use = inviteUse(actor, now);
    if (use && use.total !== null && use.usedTotal >= use.total) {
      throw new UserError("You have used all your invites. Links that are still open count too.");
    }
    if (use && use.week !== null && use.usedWeek >= use.week) {
      throw new UserError("You have used your invites for this week. Links that are still open count too.");
    }
    return make(tx, { kind: "invite", createdById: actor.id, role: forId === null ? (role as JoinRole) : "player", forId }, now);
  });
}

/** A link with which someone who forgot their password sets a new one. Admins only (checked by the caller). */
export function makeReset(admin: Actor, personId: number, now = Date.now()) {
  return getDb().transaction((tx) => {
    const person = tx.select().from(users).where(eq(users.id, personId)).get();
    if (!person) throw new UserError("Person not found.");
    if (!person.passwordHash) throw new UserError("This person has no account yet. Send them an invite link instead.");
    tx.update(links).set({ cancelledAt: now }).where(and(eq(links.kind, "reset"), eq(links.forId, personId), stillOpen(now))).run();
    return make(tx, { kind: "reset", createdById: admin.id, role: person.role, forId: personId }, now);
  });
}

export function cancelLink(actor: Actor, id: number, now = Date.now()) {
  getDb().update(links).set({ cancelledAt: now })
    .where(and(eq(links.id, id), stillOpen(now), actor.role === "admin" ? undefined : eq(links.createdById, actor.id)))
    .run();
}

/** Someone's invite links that still work, newest first. */
export function openInvites(actor: Actor, now = Date.now()) {
  return getDb()
    .select({ id: links.id, expiresAt: links.expiresAt, role: links.role, forId: links.forId, forName: users.name })
    .from(links)
    .leftJoin(users, eq(users.id, links.forId))
    .where(and(eq(links.createdById, actor.id), eq(links.kind, "invite"), stillOpen(now)))
    .orderBy(desc(links.id))
    .all();
}

// ---------------------------------------------------------------- opening and using

export type OpenLink = {
  id: number;
  createdById: number;
  role: Role;
  expiresAt: number;
  /** The player or account the link is for, with the names to start the form with. */
  person: { id: number; name: string; firstName: string; lastName: string } | null;
};

/** The link behind a token while it can be used, else null. `ticket` is what the page got when it was opened in time. */
export async function readLink(kind: Link["kind"], token: string | null | undefined, ticket?: string | null, now = Date.now()): Promise<OpenLink | null> {
  if (!token) return null;
  const db = getDb();
  const link = db.select().from(links).where(and(eq(links.hash, hashOf(token)), eq(links.kind, kind))).get();
  if (!link || link.usedAt || link.cancelledAt) return null;
  if (link.expiresAt <= now && !(await ticketFits(ticket, link.id))) return null;
  // Whoever made it may have lost that right since: a link is never worth more than its maker.
  const maker = db.select({ role: users.role, hash: users.passwordHash }).from(users).where(eq(users.id, link.createdById)).get();
  const mayStill = !!maker?.hash && (kind === "reset" || link.role !== "player" ? maker.role === "admin" : isPlayerRole(maker.role));
  if (!mayStill) return null;
  let person: OpenLink["person"] = null;
  if (link.forId !== null) {
    const p = db.select().from(users).where(eq(users.id, link.forId)).get();
    if (!p || (kind === "invite") === !!p.passwordHash) return null;
    const guess = splitName(p.name);
    person = { id: p.id, name: p.name, firstName: p.firstName ?? guess.first, lastName: p.lastName ?? (p.firstName ? "" : guess.last) };
  }
  return { id: link.id, createdById: link.createdById, role: link.role, expiresAt: link.expiresAt, person };
}

export const signTicket = (link: OpenLink) =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(String(link.id)).setAudience(TICKET).setExpirationTime(`${LINK_MINUTES}m`).sign(authSecret());

async function ticketFits(ticket: string | null | undefined, linkId: number) {
  if (!ticket) return false;
  try {
    const { payload } = await jwtVerify(ticket, authSecret(), { algorithms: ["HS256"], audience: TICKET });
    return payload.sub === String(linkId);
  } catch {
    return false;
  }
}

/** Marks a link used, inside the transaction that acts on it; false when someone else was first. */
export function spendLink(tx: Tx, id: number, now = Date.now()) {
  return tx.update(links).set({ usedAt: now }).where(and(eq(links.id, id), isNull(links.usedAt), isNull(links.cancelledAt))).run().changes === 1;
}
