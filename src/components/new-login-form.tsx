"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/lib/action-result";
import { NAME_PART_MAX } from "@/lib/names";
import { useT } from "./i18n";

/** The red asterisk of a field that must be filled in; the field's own `required` tells screen readers. */
const Mark = () => <span aria-hidden className="text-danger"> *</span>;

/** First and last name, side by side. `marked` puts an asterisk on what must be filled in. */
export function NameFields({ first = "", last = "", autoFocus = false, lastRequired, marked = false }: {
  first?: string;
  last?: string;
  autoFocus?: boolean;
  /** An admin decides (lastNameRequired in lib/settings). */
  lastRequired: boolean;
  marked?: boolean;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className="label">{t("First name")}{marked && <Mark />}</span>
        <input name="firstName" className="input" defaultValue={first} maxLength={NAME_PART_MAX} autoComplete="given-name" required autoFocus={autoFocus} />
      </label>
      <label className="block">
        <span className="label">{t("Last name")}{marked && lastRequired && <Mark />}</span>
        <input name="lastName" className="input" defaultValue={last} maxLength={NAME_PART_MAX} autoComplete="family-name" required={lastRequired} />
      </label>
    </div>
  );
}

function PasswordFields({ autoFocus = false, marked = false }: { autoFocus?: boolean; marked?: boolean }) {
  const t = useT();
  return (
    <>
      <label className="block">
        <span className="label">{t("Password")}{marked && <Mark />}</span>
        <input name="password" type="password" className="input" autoComplete="new-password" minLength={8} required autoFocus={autoFocus} />
        <span className="mt-1 block text-xs text-muted">{t("At least 8 characters.")}</span>
      </label>
      <label className="block">
        <span className="label">{t("Repeat password")}{marked && <Mark />}</span>
        <input name="confirm" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </label>
    </>
  );
}

/** Makes an account (/setup, /join) or, without the names, sets a new password (/reset). */
export function NewLoginForm({
  action,
  submit,
  hidden,
  names,
  lastRequired = true,
}: {
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  submit: string;
  hidden?: Record<string, string>;
  /** Names to start with; false leaves them out. */
  names?: { first: string; last: string } | false;
  lastRequired?: boolean;
}) {
  const t = useT();
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action, null);
  return (
    <form action={formAction} className="space-y-4">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {names !== false && (
        <div>
          <NameFields first={names?.first} last={names?.last} autoFocus={!names?.first} lastRequired={lastRequired} marked />
          <p className="mt-1 text-xs text-muted">{t("Other players see your first name and the first letter of your last name.")}</p>
        </div>
      )}
      <PasswordFields autoFocus={names === false} marked={names !== false} />
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? t("Saving…") : submit}
      </button>
    </form>
  );
}
