/**
 * Display-name rules, shared by every way a person is created or renamed: the Admin Panel,
 * sign-up and invites (user-ops cleanName), and quick-adding a player on New match or
 * from a phone's sync (match-ops findOrCreatePlayer). The Android app has the same rules
 * in domain/Ops.kt (tidyName, foldName).
 */

export const NAME_MAX = 40;

/** Trims a display name and collapses runs of spaces, tabs or newlines into one space. */
export function tidyName(value: string | null | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

/**
 * The form two names are compared in: lowercase, accents removed. So "ΜΑΡΙΑ", "Μαρία"
 * and "μαρια" are the same person (Greek capitals are usually written without accents),
 * as are "Jose" and "José". SQLite's own lower() only folds A–Z, so the database calls
 * this as fold_name() (registered in src/db/index.ts).
 */
export function foldName(value: string) {
  return value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}
