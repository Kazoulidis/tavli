"use client";

import { useActionState, useSyncExternalStore, useTransition } from "react";
import { setTheme, updateAccount, updateDisplayName } from "@/app/actions/users";
import type { ActionResult } from "@/lib/action-result";
import { playDice, setSoundEnabled, soundEnabled, subscribeSound } from "@/lib/sounds";
import { useT } from "@/components/i18n";

export function NameForm({ name }: { name: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateDisplayName, null);
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input name="name" className="input min-w-0 flex-1" defaultValue={name} maxLength={40} required aria-label={t("Display name")} />
      <button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</button>
      {state?.error && <p className="w-full rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      {state?.ok && <p className="w-full rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{t("Saved.")}</p>}
    </form>
  );
}

export function AccountForm({ username, mustChange }: { username: string; mustChange: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateAccount, null);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">{t("Username")}</span>
        <input name="username" className="input" defaultValue={username} autoComplete="username" autoCapitalize="none" required />
        <span className="mt-1 block text-xs text-muted">{t("Only for signing in. Lowercase; others see your display name.")}</span>
      </label>
      <label className="block">
        <span className="label">{mustChange ? t("New password") : t("New password (leave empty to keep)")}</span>
        <input name="password" type="password" className="input" autoComplete="new-password" minLength={8} required={mustChange} />
      </label>
      <label className="block">
        <span className="label">{t("Repeat new password")}</span>
        <input name="confirm" type="password" className="input" autoComplete="new-password" />
      </label>
      <label className="block">
        <span className="label">{t("Current password")}</span>
        <input name="current" type="password" className="input" autoComplete="current-password" required />
      </label>
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      {state?.ok && <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{t("Saved.")}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={pending}>
        {pending ? t("Saving…") : t("Save")}
      </button>
    </form>
  );
}

export function ThemePicker({ theme }: { theme: "light" | "dark" }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <div className="grid grid-cols-2 gap-2">
      {(["light", "dark"] as const).map((x) => (
        <button
          key={x}
          disabled={pending}
          onClick={() => start(() => setTheme(x))}
          className={`btn border ${theme === x ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`}
        >
          {x === "light" ? t("Light") : t("Dark")}
        </button>
      ))}
    </div>
  );
}

export function SoundPicker() {
  const t = useT();
  const on = useSyncExternalStore(subscribeSound, soundEnabled, () => true);
  return (
    <div className="grid grid-cols-2 gap-2">
      {[true, false].map((v) => (
        <button
          key={String(v)}
          onClick={() => {
            setSoundEnabled(v);
            if (v) playDice(2);
          }}
          className={`btn border ${on === v ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`}
        >
          {v ? t("On") : t("Off")}
        </button>
      ))}
    </div>
  );
}
