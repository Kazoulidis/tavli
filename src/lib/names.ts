/**
 * Display-name rules, shared by every way a person is created or renamed: the Admin Panel,
 * sign-up and invites (user-ops cleanName), and quick-adding a player on New match or
 * from a phone's sync (match-ops findOrCreatePlayer).
 */

export const NAME_MAX = 40;

/** Trims a display name and collapses runs of spaces, tabs or newlines into one space. */
export function tidyName(value: string | null | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ");
}
