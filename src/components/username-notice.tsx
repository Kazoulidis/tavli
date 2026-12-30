"use client";

import { useTransition } from "react";
import { dismissUsernameNotice } from "@/app/actions/users";
import { useT } from "./i18n";

/** Told once, after an admin filled in or changed someone's names: how they sign in from now on. */
export function UsernameNotice({ tag }: { tag: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <div className="card mb-5 flex flex-wrap items-center justify-between gap-3 border-wood/40 bg-wood-soft p-4 text-sm">
      <p className="min-w-0 flex-1 basis-60">
        <b>{t("Your username is now {0}.", tag)}</b> {t("Sign in with it, or with your first and last name. Your password is the same.")}
      </p>
      <button className="btn-secondary" disabled={pending} onClick={() => start(() => dismissUsernameNotice())}>{t("Got it")}</button>
    </div>
  );
}
