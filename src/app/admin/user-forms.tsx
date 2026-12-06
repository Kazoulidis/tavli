"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { adminCreateUser, adminDeleteUser, adminMergePlayers, adminUpdateUser, setAdminTools } from "@/app/actions/users";
import { adminRebuildStats } from "@/app/actions/matches";
import type { ActionResult } from "@/lib/action-result";
import { ROLE_NAME, ROLES, type Role } from "@/lib/constants";
import { useT } from "@/components/i18n";
import { ClaimInvite } from "./invites";
import { N_ } from "@/lib/n";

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

function Fields({ defaults }: { defaults?: { name: string; username: string | null; role: Role; hasPassword: boolean } }) {
  const t = useT();
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <label>
        <span className="label">{t("Display name")}</span>
        <input name="name" className="input" defaultValue={defaults?.name} maxLength={40} />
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
        <span className="label">{t("Username (empty = no login)")}</span>
        <input name="username" className="input" defaultValue={defaults?.username ?? ""} autoCapitalize="none" />
      </label>
      <label>
        <span className="label">{defaults?.hasPassword ? t("New password (empty keeps it)") : t("Password")}</span>
        <input
          name="password"
          type="password"
          className="input"
          autoComplete="new-password"
        />
      </label>
    </div>
  );
}

export function CreateUserForm() {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminCreateUser, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <Fields />
      <p className="text-xs text-muted">
        {t("Everyone is shown by their display name. A username and password let the person sign in; leave them empty for someone who only appears in matches. With a username, an empty display name becomes the username with a capital first letter. Players can also add opponents when starting a match.")}
      </p>
      <Msg state={state} okText={N_("Added.")} />
      <button className="btn-primary" disabled={pending}>{pending ? t("Adding…") : t("Add person")}</button>
    </form>
  );
}

export function UserRow({
  user,
  matches,
  isSelf,
}: {
  user: { id: number; name: string; username: string | null; role: Role; hasPassword: boolean };
  matches: number;
  isSelf: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminUpdateUser, null);
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold">
            {user.name} {isSelf && <span className="text-xs font-normal text-muted">{t("(you)")}</span>}
          </div>
          <div className="text-xs text-muted">
            {t(ROLE_NAME[user.role])} ·{" "}
            {user.username ? t("signs in as {0}", user.username) : t("no login")} · {t.plural(matches, "match", "matches")}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary px-3 py-1.5" onClick={() => setOpen((o) => !o)}>
            {open ? t("Close") : t("Edit")}
          </button>
          {!isSelf && (
            <button
              className="btn-danger px-3 py-1.5"
              disabled={deleting || matches > 0}
              title={matches > 0 ? t("Has match history") : undefined}
              onClick={() => {
                if (confirm(t("Delete {0}?", user.name))) {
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
      {!user.hasPassword && user.role === "player" && <ClaimInvite id={user.id} />}
      {open && (
        <form action={action} className="mt-4 space-y-3 border-t border-line pt-4">
          <input type="hidden" name="id" value={user.id} />
          <Fields defaults={user} />
          <Msg state={state} okText={N_("Saved.")} />
          <button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</button>
        </form>
      )}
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

type Person = { id: number; name: string; matches: number; login: string | null };

/** Merge a duplicate profile into the person who stays; their stats follow. */
export function MergePlayersForm({ people, selfId }: { people: Person[]; selfId: number }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminMergePlayers, null);
  const [fromId, setFromId] = useState("");
  const [intoId, setIntoId] = useState("");
  const from = people.find((p) => String(p.id) === fromId);
  const into = people.find((p) => String(p.id) === intoId);
  const label = (p: Person) => `${p.name} · ${t.plural(p.matches, "match", "matches")}${p.login ? ` · ${t("login {0}", p.login)}` : ""}`;

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(t("Merge {0} into {1}? {0} will be deleted. This cannot be undone.", from?.name, into?.name))) {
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
          {!into.login && from.login && ` ${t("{0} also takes over the login \"{1}\".", into.name, from.login)}`}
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
