"use client";

import { useActionState, useSyncExternalStore, useTransition } from "react";
import { setTheme, updateAccount } from "@/app/actions/users";
import type { ActionResult } from "@/lib/action-result";
import { playDice, setSoundEnabled, soundEnabled, subscribeSound } from "@/lib/sounds";

export function AccountForm({ username, mustChange }: { username: string; mustChange: boolean }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateAccount, null);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">Username</span>
        <input name="username" className="input" defaultValue={username} autoComplete="username" autoCapitalize="none" required />
      </label>
      <label className="block">
        <span className="label">New password{mustChange ? "" : " (leave empty to keep)"}</span>
        <input name="password" type="password" className="input" autoComplete="new-password" minLength={8} required={mustChange} />
      </label>
      <label className="block">
        <span className="label">Repeat new password</span>
        <input name="confirm" type="password" className="input" autoComplete="new-password" />
      </label>
      <label className="block">
        <span className="label">Current password</span>
        <input name="current" type="password" className="input" autoComplete="current-password" required />
      </label>
      {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">Saved.</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

export function ThemePicker({ theme }: { theme: "light" | "dark" }) {
  const [pending, start] = useTransition();
  return (
    <div className="grid grid-cols-2 gap-2">
      {(["light", "dark"] as const).map((t) => (
        <button
          key={t}
          disabled={pending}
          onClick={() => start(() => setTheme(t))}
          className={`btn border ${theme === t ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`}
        >
          {t === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}

export function SoundPicker() {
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
          {v ? "On" : "Off"}
        </button>
      ))}
    </div>
  );
}
