import "server-only";
import { AuthError } from "./auth";

/** A new player's name is already here: the form asks whether it is one of these people. */
export type SameName = { side: 1 | 2; people: { id: number; name: string; tag: string }[] };

export type ActionResult = { ok: true; error?: undefined; same?: undefined } | { ok?: false; error: string; same?: SameName };

export class UserError extends Error {
  same?: SameName;
}

/** Runs an action body, turning expected failures into a message for the form. */
export async function attempt(fn: () => Promise<void> | void): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message, same: e.same };
    if (e instanceof AuthError) return { error: e.message };
    // Next's redirect()/notFound() work by throwing; let them through.
    throw e;
  }
}

export function int(value: FormDataEntryValue | null | undefined, label: string) {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isInteger(n)) {
    throw new UserError(`${label} is missing or invalid.`);
  }
  return n;
}

export function optionalInt(value: FormDataEntryValue | null | undefined, label: string) {
  if (value === null || value === undefined || value === "") return null;
  return int(value, label);
}

export function str(value: FormDataEntryValue | null | undefined) {
  return typeof value === "string" ? value.trim() : "";
}
