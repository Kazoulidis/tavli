"use client";

import { useState, useTransition } from "react";
import { cancelInvite, createInvite, setNoAccount } from "@/app/actions/users";
import { OneTimeLink } from "./one-time-link";
import { useT } from "./i18n";

/** The red mark next to a player without an account, seen by whoever added them and by admins. */
export function NoAccountMark() {
  const t = useT();
  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-danger text-[11px] font-black leading-none text-white"
      title={t("No account yet")}
      aria-label={t("No account yet")}
      role="img"
    >
      !
    </span>
  );
}

/** On the profile of a player without an account: invite them, or say they do not need one, which leaves one quiet line. */
export function InvitePlayer({ id, name, marked }: { id: number; name: string; marked: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const set = (on: boolean) =>
    start(async () => {
      const res = await setNoAccount(id, on);
      setError(res.error ?? null);
      if (!res.error) setOpen(false);
    });
  if (!marked && !open) {
    return (
      <p className="mb-6 text-sm text-muted">
        {t("{0} has no account yet", name)} ·{" "}
        <button type="button" className="font-semibold hover:text-ink hover:underline" onClick={() => setOpen(true)}>{t("Options")}</button>
      </p>
    );
  }
  return (
    <div className={`card mb-6 p-4 ${marked ? "border-danger/40" : ""}`}>
      <div className="mb-1 flex items-center gap-2 font-bold">
        {marked && <NoAccountMark />}
        {t("{0} has no account yet", name)}
      </div>
      <p className="mb-3 text-sm text-muted">
        {t("Invite them to make one: the matches played so far stay on this profile. Only you and the admins see this.")}
      </p>
      <div className="space-y-2">
        <OneTimeLink label={t("Invite {0}", name)} path="/join?invite=" make={(replaces) => createInvite({ forId: id, replaces })} />
        <button type="button" className="text-sm font-semibold text-muted hover:text-ink hover:underline" disabled={pending} onClick={() => set(marked)}>
          {marked ? t("They don't need an account") : t("Show the red mark again")}
        </button>
        {error && <p className="text-sm text-danger">{t(error)}</p>}
      </div>
    </div>
  );
}

export type OpenInvite = { id: number; until: string; forName: string | null };
export type InviteUse = { total: number | null; week: number | null; usedTotal: number; usedWeek: number } | null;

/** Account page: invite someone new, with what is left of the limits and the links that are still open. */
export function InviteSomeone({ open, use, roles }: { open: OpenInvite[]; use: InviteUse; roles: boolean }) {
  const t = useT();
  const [role, setRole] = useState("player");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t("Make a link for someone who wants to join. It works once and expires after 15 minutes, so make it when they are ready.")}</p>
      {roles && (
        <label className="block">
          <span className="label">{t("They join as")}</span>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="player">{t("Player")}</option>
            <option value="referee">{t("Referee")}</option>
            <option value="guest">{t("Guest")}</option>
          </select>
        </label>
      )}
      <OneTimeLink label={t("Make invite link")} path="/join?invite=" make={(replaces) => createInvite({ role, replaces })} />
      {use && (
        <p className="text-xs text-muted">
          {[
            use.week !== null && t("{0} of {1} invites used in the last 7 days", Math.min(use.usedWeek, use.week), use.week),
            use.total !== null && t("{0} of {1} used in total", Math.min(use.usedTotal, use.total), use.total),
          ].filter(Boolean).join(" · ")}
        </p>
      )}
      {open.length > 0 && (
        <div>
          <div className="label">{t("Links that still work")}</div>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {open.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 truncate">{l.forName ? t("For {0}", l.forName) : t("For someone new")} · {t("until {0}", l.until)}</span>
                <button type="button" className="shrink-0 font-semibold text-danger hover:underline" disabled={pending} onClick={() => start(async () => void (await cancelInvite(l.id)))}>
                  {t("Cancel")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
