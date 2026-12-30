"use client";

import { useActionState, useState } from "react";
import { login, type LoginState } from "@/app/actions/auth";
import { NameFields } from "@/components/new-login-form";
import { useT } from "@/components/i18n";

/** Signing in by first and last name (the default) or by username. The number is only asked for when it is needed. */
export function LoginForm({ next, by: first, oldAccounts, lastRequired }: { next: string; by: "name" | "username"; oldAccounts: boolean; lastRequired: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const [by, setBy] = useState(first);
  // React empties a form after its action; these keep what was typed. The password only stays when just the number is missing.
  const [typed, setTyped] = useState({ first: "", last: "", username: "", password: "" });
  const keep = (formData: FormData) => {
    setTyped({ first: String(formData.get("firstName") ?? typed.first), last: String(formData.get("lastName") ?? typed.last), username: String(formData.get("username") ?? typed.username), password: String(formData.get("password") ?? "") });
    action(formData);
  };
  return (
    <form action={keep} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="by" value={by} />
      {by === "name" ? (
        <NameFields key={`${typed.first}|${typed.last}`} first={typed.first} last={typed.last} autoFocus={!typed.first} lastRequired={lastRequired} />
      ) : (
        <label className="block" key={typed.username}>
          <span className="label">{t("Username")}</span>
          <input name="username" className="input" defaultValue={typed.username} autoComplete="username" autoCapitalize="none" placeholder="antonis" required autoFocus={!typed.username} />
        </label>
      )}
      {state.needNumber && (
        <label className="block rounded-lg bg-wood-soft p-3">
          <span className="label">{t("Enter your number too")}</span>
          <input name="number" className="input" inputMode="numeric" autoComplete="off" placeholder="00001" maxLength={10} required autoFocus />
          <span className="mt-1 block text-xs text-muted">{t("The number after the # in your username. It is on your profile.")}</span>
        </label>
      )}
      <label className="block" key={state.needNumber ? "kept" : "empty"}>
        <span className="label">{t("Password")}</span>
        <input name="password" type="password" className="input" autoComplete="current-password" defaultValue={state.needNumber ? typed.password : ""} required />
      </label>
      {state.error && !state.needNumber && <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? t("Signing in…") : t("Sign in")}
      </button>
      <button type="button" className="block w-full text-center text-sm font-semibold text-felt hover:underline" onClick={() => setBy(by === "name" ? "username" : "name")}>
        {by === "name" ? t("Use your username instead") : t("Use your first and last name instead")}
      </button>
      {oldAccounts && by === "name" && (
        <p className="text-center text-xs text-muted">{t("Account from before names were added? Use your username until an admin has filled in your name.")}</p>
      )}
    </form>
  );
}
