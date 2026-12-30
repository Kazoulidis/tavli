"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { setTheme, updateNames, updatePassword } from "@/app/actions/users";
import type { ActionResult } from "@/lib/action-result";
import { playDice, setSoundEnabled, soundEnabled, subscribeSound } from "@/lib/sounds";
import { useT } from "@/components/i18n";
import { NameFields } from "@/components/new-login-form";
import { usernameFrom } from "@/lib/names";

function Result({ state, ok }: { state: ActionResult | null; ok: string }) {
  const t = useT();
  if (!state) return null;
  return state.error ? (
    <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>
  ) : (
    <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{ok}</p>
  );
}

export function NameForm({ first, last, lastPublic, tag, username }: { first: string; last: string; lastPublic: boolean; tag: string; username: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateNames, null);
  const [typed, setTyped] = useState(first);
  const becomes = typed.trim() ? usernameFrom(typed) : username;
  return (
    <form action={action} className="space-y-3" key={`${first}|${last}|${lastPublic}`} onChange={(e) => {
      const el = e.target as unknown as HTMLInputElement;
      if (el.name === "firstName") setTyped(el.value);
    }}>
      <NameFields first={first} last={last} />
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 text-sm">
        <input type="checkbox" name="lastNamePublic" defaultChecked={lastPublic} className="mt-0.5 h-5 w-5 accent-felt" />
        <span>
          <span className="block font-semibold">{t("Show my last name on my profile")}</span>
          <span className="text-muted">{t("Everywhere else others still see only its first letter.")}</span>
        </span>
      </label>
      <p className="text-sm text-muted">
        {t("Username")}: <b className="text-ink">{tag}</b>
        {becomes !== username && <> · {t("becomes {0} when you save", becomes)}</>}
      </p>
      <Result state={state} ok={t("Saved.")} />
      <button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</button>
    </form>
  );
}

export function PasswordForm() {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updatePassword, null);
  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="label">{t("Current password")}</span>
        <input name="current" type="password" className="input" autoComplete="current-password" required />
      </label>
      <label className="block">
        <span className="label">{t("New password")}</span>
        <input name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </label>
      <label className="block">
        <span className="label">{t("Repeat new password")}</span>
        <input name="confirm" type="password" className="input" autoComplete="new-password" minLength={8} required />
      </label>
      <Result state={state} ok={t("Password changed. Your other devices were signed out.")} />
      <button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Change password")}</button>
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
