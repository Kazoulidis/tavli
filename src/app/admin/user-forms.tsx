"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { adminCreateUser, adminDeleteUser, adminMergePlayers, adminUpdateUser, setAdminTools } from "@/app/actions/users";
import { adminRebuildStats } from "@/app/actions/matches";
import type { ActionResult } from "@/lib/action-result";
import { ROLES, type Role } from "@/lib/constants";

const ROLE_HELP: Record<Role, string> = {
  admin: "Everything, including editing finished matches",
  player: "Starts matches and logs rounds",
  referee: "Starts and scores matches but does not play; hidden from player lists",
  guest: "Read-only",
};

function Msg({ state, okText }: { state: ActionResult | null; okText: string }) {
  if (!state) return null;
  return state.error ? (
    <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>
  ) : (
    <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{okText}</p>
  );
}

function Fields({ defaults }: { defaults?: { name: string; username: string | null; role: Role; hasPassword: boolean } }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <label>
        <span className="label">Name (only if no username)</span>
        <input name="name" className="input" defaultValue={defaults?.username ? "" : defaults?.name} maxLength={40} />
      </label>
      <label>
        <span className="label">Role</span>
        <select name="role" className="input" defaultValue={defaults?.role ?? "player"}>
          {ROLES.map((r) => (
            <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)} · {ROLE_HELP[r]}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">Username</span>
        <input name="username" className="input" defaultValue={defaults?.username ?? ""} autoCapitalize="none" />
      </label>
      <label>
        <span className="label">{defaults?.hasPassword ? "New password (empty keeps it)" : "Password"}</span>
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
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminCreateUser, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <Fields />
      <p className="text-xs text-muted">
        People with a username are shown by it (first letter capitalised). Leave the username empty for someone
        who only appears in matches; then the name is used. Players can also add opponents when starting a match.
      </p>
      <Msg state={state} okText="Added." />
      <button className="btn-primary" disabled={pending}>{pending ? "Adding…" : "Add person"}</button>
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
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminUpdateUser, null);
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold">
            {user.name} {isSelf && <span className="text-xs font-normal text-muted">(you)</span>}
          </div>
          <div className="text-xs text-muted">
            <span className="capitalize">{user.role}</span> ·{" "}
            {user.username ? `signs in as ${user.username}` : "no login"} · {matches} matches
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary px-3 py-1.5" onClick={() => setOpen((o) => !o)}>
            {open ? "Close" : "Edit"}
          </button>
          {!isSelf && (
            <button
              className="btn-danger px-3 py-1.5"
              disabled={deleting || matches > 0}
              title={matches > 0 ? "Has match history" : undefined}
              onClick={() => {
                if (confirm(`Delete ${user.name}?`)) {
                  startDelete(async () => {
                    const res = await adminDeleteUser(user.id);
                    setDeleteError(res.error ?? null);
                  });
                }
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
      {deleteError && <p className="mt-2 text-sm text-danger">{deleteError}</p>}
      {open && (
        <form action={action} className="mt-4 space-y-3 border-t border-line pt-4">
          <input type="hidden" name="id" value={user.id} />
          <Fields defaults={user} />
          <Msg state={state} okText="Saved." />
          <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        </form>
      )}
    </div>
  );
}

export function RebuildStatsButton() {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      {done && <span className="text-sm text-felt">{done}</span>}
      <button
        className="btn-secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await adminRebuildStats();
            setDone(res.error ?? "Rebuilt.");
          })
        }
      >
        {pending ? "Rebuilding…" : "Rebuild stats"}
      </button>
    </div>
  );
}

/** Per-device switch: admin overrides stay out of sight on match pages until turned on. */
export function AdminToolsToggle({ on }: { on: boolean }) {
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
      <span className="sr-only">Show admin tools on match pages</span>
    </button>
  );
}

type Person = { id: number; name: string; matches: number; login: string | null };

/** Merge a duplicate profile into the person who stays; their stats follow. */
export function MergePlayersForm({ people, selfId }: { people: Person[]; selfId: number }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminMergePlayers, null);
  const [fromId, setFromId] = useState("");
  const [intoId, setIntoId] = useState("");
  const from = people.find((p) => String(p.id) === fromId);
  const into = people.find((p) => String(p.id) === intoId);
  const label = (p: Person) => `${p.name} · ${p.matches} matches${p.login ? ` · login ${p.login}` : ""}`;

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Merge ${from?.name} into ${into?.name}? ${from?.name} will be deleted. This cannot be undone.`)) {
          e.preventDefault();
        }
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="label">Duplicate (will be removed)</span>
          <select name="fromId" className="input" value={fromId} onChange={(e) => setFromId(e.target.value)} required>
            <option value="" disabled>Choose…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id} disabled={p.id === selfId || String(p.id) === intoId}>
                {label(p)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Keep</span>
          <select name="intoId" className="input" value={intoId} onChange={(e) => setIntoId(e.target.value)} required>
            <option value="" disabled>Choose…</option>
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
          {into.name} gets all {from.matches} of {from.name}&apos;s matches and rounds, and {from.name} is deleted.
          {!into.login && from.login && ` ${into.name} also takes over the login "${from.login}".`}
        </p>
      )}
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">Merged. Stats have been rebuilt.</p>}
      <button className="btn-danger" disabled={pending || !from || !into}>
        {pending ? "Merging…" : "Merge"}
      </button>
    </form>
  );
}
