"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { setTheme, updateApprovals, updateNames, updatePassword } from "@/app/actions/users";
import type { ActionResult } from "@/lib/action-result";
import { playDice, setSoundEnabled, soundEnabled, subscribeSound } from "@/lib/sounds";
import { useT } from "@/components/i18n";
import { NameFields } from "@/components/new-login-form";
import { shownUsername, usernameFrom } from "@/lib/names";
import type { ApprovalChoices } from "@/lib/approvals";

function Result({ state, ok }: { state: ActionResult | null; ok: string }) {
  const t = useT();
  if (!state) return null;
  return state.error ? (
    <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(state.error)}</p>
  ) : (
    <p className="rounded-lg bg-felt-soft px-3 py-2 text-sm text-felt">{ok}</p>
  );
}

export function NameForm({ first, last, lastRequired, lastPublic, tag, username }: { first: string; last: string; lastRequired: boolean; lastPublic: boolean; tag: string; username: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(updateNames, null);
  const [typed, setTyped] = useState(first);
  const becomes = typed.trim() ? usernameFrom(typed) : username;
  return (
    <form action={action} className="space-y-3" key={`${first}|${last}|${lastPublic}`} onChange={(e) => {
      const el = e.target as unknown as HTMLInputElement;
      if (el.name === "firstName") setTyped(el.value);
    }}>
      <NameFields first={first} last={last} lastRequired={lastRequired} />
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 text-sm">
        <input type="checkbox" name="lastNamePublic" defaultChecked={lastPublic} className="mt-0.5 h-5 w-5 accent-felt" />
        <span>
          <span className="block font-semibold">{t("Show my last name on my profile")}</span>
          <span className="text-muted">{t("Everywhere else others still see only its first letter.")}</span>
        </span>
      </label>
      <p className="text-sm text-muted">
        {t("Username")}: <b className="text-ink">{tag}</b>
        {becomes !== username && <> · {t("becomes {0} when you save", shownUsername(becomes))}</>}
      </p>
      <Result state={state} ok={t("Saved.")} />
      <button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Save")}</button>
    </form>
  );
}

/** Each choice is saved as soon as it is ticked. */
export function ApprovalsForm({ choices }: { choices: ApprovalChoices }) {
  const t = useT();
  const [value, setValue] = useState(choices);
  const [state, setState] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const set = (key: keyof ApprovalChoices, on: boolean) => {
    const next = { ...value, [key]: on };
    setValue(next);
    start(async () => {
      const res = await updateApprovals(next);
      setState(res);
      if (res.error) setValue(value);
    });
  };
  const choice = (key: keyof ApprovalChoices, label: string, note: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 text-sm">
      <input type="checkbox" checked={value[key]} disabled={pending} onChange={(e) => set(key, e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-felt" />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="text-muted">{note}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-2">
      {choice("askJoin", t("Ask me before I'm added to a match"), t("The match starts once you agree. A request lapses after 15 minutes."))}
      {choice("askFinal", t("Ask me to approve the final score"), t("Until then the match does not count. After 24 hours without an answer it does."))}
      {choice("askPoints", t("Ask me to approve each point against me"), t("Also when one of my own points is taken back."))}
      {choice("askMatch", t("Use my opponent's approval settings when they are stricter"), t("For points and the final score, so both of you play by the same rules."))}
      <Result state={state} ok={t("Saved.")} />
    </div>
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
