"use client";

import { useActionState, useState, useTransition } from "react";
import { makeApiKey, removeApiKey } from "@/app/actions/api-keys";
import type { ActionResult } from "@/lib/action-result";
import { useT } from "@/components/i18n";

export type KeyRow = { id: number; name: string; scope: "read" | "score"; prefix: string; createdAt: number; lastUsedAt: number | null };

/** Keys for other programs: a scoreboard, an app for another phone. Admins only; each acts as this account. */
export function ApiKeys({ keys }: { keys: KeyRow[] }) {
  const t = useT();
  const [state, action, pending] = useActionState<(ActionResult & { key?: string }) | null, FormData>(makeApiKey, null);
  const [removing, start] = useTransition();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        {t("For your own programs and devices, such as a scoreboard. Only admins can make keys. A key acts as you; treat it like a password.")}{" "}
        <a className="font-semibold text-felt hover:underline" href="https://github.com/Kazoulidis/tavli/blob/main/docs/api.md" target="_blank" rel="noreferrer">
          {t("How to use the API")}
        </a>
      </p>
      {keys.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{k.name}</div>
                <div className="text-xs text-muted">
                  <span className="font-mono">{k.prefix}…</span> · {k.scope === "score" ? t("Reads and scores") : t("Reads only")} ·{" "}
                  {k.lastUsedAt ? t("last used {0}", t.date(k.lastUsedAt)) : t("never used")}
                </div>
              </div>
              <button className="text-sm font-semibold text-danger hover:underline disabled:opacity-50" disabled={removing} onClick={() => start(() => removeApiKey(k.id).then(() => {}))}>
                {t("Delete")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {state?.key && (
        <div className="space-y-2 rounded-lg bg-felt-soft p-3">
          <p className="font-semibold text-felt">{t("Your new key. Copy it now: it will not be shown again.")}</p>
          <div className="flex gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-surface px-2 py-1 font-mono text-xs">{state.key}</code>
            <button
              type="button"
              className="btn-secondary shrink-0"
              onClick={() => navigator.clipboard?.writeText(state.key!).then(() => setCopied(true))}
            >
              {copied ? t("Copied") : t("Copy")}
            </button>
          </div>
        </div>
      )}
      <form action={(f) => { setCopied(false); action(f); }} className="space-y-2">
        <input name="name" className="input" maxLength={40} required placeholder={t("Name, e.g. Living room scoreboard")} aria-label={t("Key name")} />
        <select name="scope" className="input" defaultValue="read" aria-label={t("What the key may do")}>
          <option value="read">{t("Read scores and players")}</option>
          <option value="score">{t("Also start and score matches")}</option>
        </select>
        {state?.error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-danger">{t(state.error)}</p>}
        <button className="btn-primary w-full sm:w-auto" disabled={pending}>{pending ? t("Making…") : t("Make a key")}</button>
      </form>
    </div>
  );
}
