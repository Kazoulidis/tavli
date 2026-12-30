"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { adminCreateReset, adminCreateUser, adminDeleteUser, adminMergePlayers, adminUpdateUser, createInvite, setAdminTools } from "@/app/actions/users";
import { adminRebuildStats } from "@/app/actions/matches";
import type { ActionResult } from "@/lib/action-result";
import { ROLE_NAME, ROLES, type Role } from "@/lib/constants";
import { useT } from "@/components/i18n";
import { NoAccountMark } from "@/components/invite";
import { OneTimeLink } from "@/components/one-time-link";
import { N_ } from "@/lib/n";
import { NAME_PART_MAX, splitName, tagOf } from "@/lib/names";
import type { PersonRow } from "@/lib/user-ops";

// The same texts as the Android app's (AdminScreen.kt), so both share their Greek.
const ROLE_HELP: Record<Role, string> = {
  admin: N_("Everything, including this panel."),
  player: N_("Plays, starts matches and logs rounds."),
  referee: N_("Scores matches but never plays."),
  guest: N_("Read-only."),
};

function Msg({ state, okText }: { state: ActionResult | null; okText: string }) {
  const t = useT();
  if (!state) return null;
  return state.error ? (
    <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>
  ) : (
    <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{t(okText)}</p>
  );
}

function Fields({ defaults, lastRequired }: { defaults?: PersonRow; lastRequired: boolean }) {
  const t = useT();
  // An account from before 1.8: start from the name it has.
  const guess = defaults ? splitName(defaults.name) : { first: "", last: "" };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label>
        <span className="label">{t("First name")}</span>
        <input name="firstName" className="input" defaultValue={defaults?.firstName ?? guess.first} maxLength={NAME_PART_MAX} required />
      </label>
      <label>
        <span className="label">{t("Last name")}</span>
        <input name="lastName" className="input" defaultValue={defaults?.lastName ?? (defaults?.firstName ? "" : guess.last)} maxLength={NAME_PART_MAX} required={lastRequired} />
      </label>
      <label>
        <span className="label">{t("Role")}</span>
        <select name="role" className="input" defaultValue={defaults?.role ?? "player"}>
          {ROLES.map((r) => (
            <option key={r} value={r}>{t(ROLE_NAME[r])} · {t(ROLE_HELP[r])}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">{defaults?.hasPassword ? t("New password (empty keeps it)") : t("Password (empty = no account)")}</span>
        <input name="password" type="password" className="input" autoComplete="new-password" />
      </label>
    </div>
  );
}

export function CreateUserForm({ lastRequired }: { lastRequired: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminCreateUser, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <Fields lastRequired={lastRequired} />
      <p className="text-xs text-muted">
        {t("With a password the person can sign in straight away. Without one they only appear in matches, and can be invited later to make their own account.")}
      </p>
      <Msg state={state} okText={N_("Added.")} />
      <button className="btn-primary" disabled={pending}>{pending ? t("Adding…") : t("Add person")}</button>
    </form>
  );
}

/** Everyone, those who still need names first, with a way to see only those. */
export function PeopleList({ people, selfId, lastRequired }: { people: PersonRow[]; selfId: number; lastRequired: boolean }) {
  const t = useT();
  const [only, setOnly] = useState(false);
  const toName = people.filter((p) => p.needsNames);
  const list = only && toName.length ? toName : [...toName, ...people.filter((p) => !p.needsNames)];
  return (
    <div className="space-y-2">
      {toName.length > 0 && (
        <div className="flex gap-2 pb-1">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" aria-pressed={only === v} onClick={() => setOnly(v)} className={`btn border px-3 py-1.5 ${only === v ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`}>
              {v ? t("Names missing ({0})", toName.length) : t("Everyone")}
            </button>
          ))}
        </div>
      )}
      {list.map((p) => <UserRow key={p.id} user={p} isSelf={p.id === selfId} lastRequired={lastRequired} />)}
    </div>
  );
}

function UserRow({ user, isSelf, lastRequired }: { user: PersonRow; isSelf: boolean; lastRequired: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminUpdateUser, null);
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div className={`card p-4 ${user.needsNames ? "border-danger/50" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
            <span className="min-w-0 break-words">{user.fullName}</span>
            {isSelf && <span className="text-xs font-normal text-muted">{t("(you)")}</span>}
            {user.needsNames && <span className="rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">{user.firstName ? t("Needs a last name") : t("Needs first and last name")}</span>}
            {user.needsAccount && <NoAccountMark />}
          </div>
          <div className="text-xs text-muted">
            {tagOf(user.username, user.id)} · {t(ROLE_NAME[user.role])} · {user.hasPassword ? t("can sign in") : t("no account")} · {t.plural(user.matches, "match", "matches")}
          </div>
          {user.invitedBy && <div className="text-xs text-muted">{t("Invited by {0}", user.invitedBy)}</div>}
          {user.invited.length > 0 && <div className="text-xs text-muted">{t("Invited: {0}", user.invited.join(", "))}</div>}
        </div>
        <div className="flex gap-2">
          <button className={`${user.needsNames ? "btn-primary" : "btn-secondary"} px-3 py-1.5`} onClick={() => setOpen((o) => !o)}>
            {open ? t("Close") : t("Edit")}
          </button>
          {!isSelf && (
            <button
              className="btn-danger px-3 py-1.5"
              disabled={deleting || user.matches > 0}
              title={user.matches > 0 ? t("Has match history") : undefined}
              onClick={() => {
                if (confirm(t("Delete {0}?", user.fullName))) {
                  startDelete(async () => {
                    const res = await adminDeleteUser(user.id);
                    setDeleteError(res.error ?? null);
                  });
                }
              }}
            >
              {t("Delete")}
            </button>
          )}
        </div>
      </div>
      {deleteError && <p className="mt-2 text-sm text-danger">{t(deleteError)}</p>}
      {open && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          <form action={action} className="space-y-3" key={`${user.fullName}|${user.role}|${user.hasPassword}`}>
            <input type="hidden" name="id" value={user.id} />
            <Fields defaults={user} lastRequired={lastRequired} />
            {user.hasPassword && !isSelf && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="removeLogin" className="h-5 w-5 accent-danger" />
                {t("Remove the account: they stay as a player, but can no longer sign in")}
              </label>
            )}
            <p className="text-xs text-muted">{t("The username is always the first name, and the number never changes. They are told once when their username changes.")}</p>
            <button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</button>
          </form>
          {!isSelf && (
            <div className="border-t border-line pt-4">
              {user.hasPassword ? (
                <>
                  <p className="mb-2 text-sm text-muted">{t("Forgot their password? This link lets them choose a new one. It works once and expires after 15 minutes.")}</p>
                  <OneTimeLink secondary label={t("Make a password reset link")} path="/reset?token=" make={() => adminCreateReset(user.id)} />
                </>
              ) : (
                user.role === "player" && (
                  <>
                    <p className="mb-2 text-sm text-muted">{t("Lets this player make an account and keep their matches. It works once and expires after 15 minutes.")}</p>
                    <OneTimeLink secondary label={t("Make invite link")} path="/join?invite=" make={(replaces) => createInvite({ forId: user.id, replaces })} />
                  </>
                )
              )}
            </div>
          )}
        </div>
      )}
      {state && <div className="mt-3"><Msg state={state} okText={N_("Saved.")} /></div>}
    </div>
  );
}

export function RebuildStatsButton() {
  const t = useT();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      {done && <span className="text-sm text-felt">{t(done)}</span>}
      <button
        className="btn-secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await adminRebuildStats();
            setDone(res.error ?? N_("Rebuilt."));
          })
        }
      >
        {pending ? t("Rebuilding…") : t("Rebuild stats")}
      </button>
    </div>
  );
}

/** Per-device switch: admin overrides stay out of sight on match pages until turned on. */
export function AdminToolsToggle({ on }: { on: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <button
      role="switch"
      aria-checked={on}
      disabled={pending}
      onClick={() => start(async () => void (await setAdminTools(!on)))}
      className={`relative h-8 w-14 shrink-0 rounded-full transition ${on ? "bg-felt" : "bg-line"}`}
    >
      <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-7" : "left-1"}`} />
      <span className="sr-only">{t("Show admin tools on match pages")}</span>
    </button>
  );
}

type Person = { id: number; name: string; tag: string; matches: number; account: boolean };

/** Merge a duplicate profile into the person who stays; their stats follow. */
export function MergePlayersForm({ people, selfId }: { people: Person[]; selfId: number }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminMergePlayers, null);
  const [fromId, setFromId] = useState("");
  const [intoId, setIntoId] = useState("");
  const from = people.find((p) => String(p.id) === fromId);
  const into = people.find((p) => String(p.id) === intoId);
  const label = (p: Person) => `${p.name} · ${p.tag} · ${t.plural(p.matches, "match", "matches")}${p.account ? ` · ${t("has an account")}` : ""}`;

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(t("Merge {0} into {1}? {0} will be deleted. You can undo it under Recent admin changes.", from?.name, into?.name))) {
          e.preventDefault();
        }
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="label">{t("Duplicate (will be removed)")}</span>
          <select name="fromId" className="input" value={fromId} onChange={(e) => setFromId(e.target.value)} required>
            <option value="" disabled>{t("Choose…")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id} disabled={p.id === selfId || String(p.id) === intoId}>
                {label(p)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">{t("Keep")}</span>
          <select name="intoId" className="input" value={intoId} onChange={(e) => setIntoId(e.target.value)} required>
            <option value="" disabled>{t("Choose…")}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id} disabled={String(p.id) === fromId}>
                {label(p)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {from && into && (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
          {t("{0} gets all {1} of {2}'s matches and rounds, and {2} is deleted.", into.name, from.matches, from.name)}
          {!into.account && from.account && ` ${t("{0} also takes over the account.", into.name)}`}
        </p>
      )}
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      {state?.ok && <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{t("Merged. Stats have been rebuilt.")}</p>}
      <button className="btn-danger" disabled={pending || !from || !into}>
        {pending ? t("Merging…") : t("Merge")}
      </button>
    </form>
  );
}
