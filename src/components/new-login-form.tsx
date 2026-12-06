"use client";

import { useActionState } from "react";
import type { ActionResult } from "@/lib/action-result";
import { useT } from "./i18n";

/** Display name, username, password and repeat: the first admin on /setup, and new people on /join. */
export function NewLoginForm({
  action,
  submit,
  hidden,
  name = "",
  username = "",
}: {
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  submit: string;
  hidden?: Record<string, string>;
  name?: string;
  username?: string;
}) {
  const t = useT();
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action, null);
  return (
    <form action={formAction} className="space-y-4">
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label className="block">
        <span className="label">{t("Display name")}</span>
        <input name="name" className="input" defaultValue={name} maxLength={40} autoComplete="nickname" autoFocus={!name} />
        <span className="mt-1 block text-xs text-muted">{t("How everyone sees you. Empty: your username with a capital first letter.")}</span>
      </label>
      <label className="block">
        <span className="label">{t("Username")}</span>
        <input
          name="username"
          className="input"
          defaultValue={username}
          autoComplete="username"
          autoCapitalize="none"
          pattern="[A-Za-z0-9._\-]{2,32}"
          title={t("Usernames are 2–32 characters: lowercase letters, digits, dot, dash, underscore.")}
          required
          autoFocus={!!name}
        />
        <span className="mt-1 block text-xs text-muted">{t("Only for signing in. Lowercase; capitals are turned into lowercase.")}</span>
      </label>
      <label className="block">
        <span className="label">{t("Password")}</span>
        <input name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </label>
      <label className="block">
        <span className="label">{t("Repeat password")}</span>
        <input name="confirm" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </label>
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? t("Saving…") : submit}
      </button>
    </form>
  );
}
