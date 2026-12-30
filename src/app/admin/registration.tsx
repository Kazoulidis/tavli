"use client";

import { useActionState, useState, useTransition } from "react";
import { adminSetInviteLimits, adminSetLastNameRequired, adminSetRegistration } from "@/app/actions/users";
import type { ActionResult } from "@/lib/action-result";
import { useT } from "@/components/i18n";

/** A checkbox drawn as a switch, like the one for the admin tools. */
const SWITCH =
  "relative h-8 w-14 shrink-0 cursor-pointer appearance-none rounded-full bg-line transition checked:bg-felt disabled:opacity-50 " +
  "before:absolute before:left-1 before:top-1 before:h-6 before:w-6 before:rounded-full before:bg-white before:shadow before:transition checked:before:translate-x-6";

/** Whether anyone may register, or only people with an invite link. */
export function RegistrationSwitch({ open }: { open: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="text-sm">
        <span className="block font-semibold">{t("Anyone can register")}</span>
        <span className="text-muted">
          {open ? t("Everyone who opens this site can make a player account.") : t("Only people with an invite link can make an account.")}
        </span>
      </span>
      <input type="checkbox" role="switch" checked={open} disabled={pending} onChange={() => start(async () => void (await adminSetRegistration(!open)))} className={SWITCH} />
    </label>
  );
}

/** Whether a last name must be given, when registering and wherever else a name is typed. */
export function LastNameSwitch({ required }: { required: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="text-sm">
        <span className="block font-semibold">{t("Last name is required")}</span>
        <span className="text-muted">
          {required ? t("Everyone gives a first and a last name.") : t("People can leave their last name out, and are then shown by their first name only.")}
        </span>
      </span>
      <input type="checkbox" role="switch" checked={required} disabled={pending} onChange={() => start(async () => void (await adminSetLastNameRequired(!required)))} className={SWITCH} />
    </label>
  );
}

/** How many people one player may bring in. Off by default; admins are never limited. */
export function InviteLimitsForm({ limits }: { limits: { on: boolean; total: number | null; week: number | null } }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(adminSetInviteLimits, null);
  const [on, setOn] = useState(limits.on);
  return (
    <form action={action} className="space-y-3" key={`${limits.on}|${limits.total}|${limits.week}`}>
      <label className="flex cursor-pointer items-center justify-between gap-4">
        <span className="text-sm">
          <span className="block font-semibold">{t("Limit invites")}</span>
          <span className="text-muted">{t("How many people each player can bring in. People who joined count, and so do links that are still open. Admins have no limit.")}</span>
        </span>
        <input type="checkbox" role="switch" name="on" checked={on} onChange={(e) => setOn(e.target.checked)} className={SWITCH} />
      </label>
      {on && (
        <div className="grid grid-cols-2 gap-3">
          <label>
            <span className="label">{t("In any 7 days")}</span>
            <input name="week" type="number" min={0} max={9999} inputMode="numeric" className="input" defaultValue={limits.week ?? ""} placeholder={t("No limit")} />
          </label>
          <label>
            <span className="label">{t("In total")}</span>
            <input name="total" type="number" min={0} max={9999} inputMode="numeric" className="input" defaultValue={limits.total ?? ""} placeholder={t("No limit")} />
          </label>
        </div>
      )}
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      {(on || limits.on) && <button className="btn-secondary" disabled={pending}>{pending ? t("Saving…") : t("Save limits")}</button>}
    </form>
  );
}
