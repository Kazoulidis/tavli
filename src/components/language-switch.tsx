"use client";

import { useTransition } from "react";
import { setLanguage } from "@/app/actions/users";
import type { Lang } from "@/lib/i18n";

const NAMES: Record<Lang, string> = { en: "English", el: "Ελληνικά" };

/** English / Ελληνικά, saved in a cookie for this browser. */
export function LanguageSwitch({ lang, wide = false }: { lang: Lang; wide?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className={wide ? "grid grid-cols-2 gap-2" : "flex gap-1 text-sm"}>
      {(["en", "el"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          disabled={pending}
          onClick={() => start(() => setLanguage(l))}
          className={
            wide
              ? `btn border ${lang === l ? "border-felt bg-felt-soft text-felt" : "border-line hover:bg-surface-2"}`
              : `rounded-full px-3 py-1 ${lang === l ? "bg-felt-soft font-semibold text-felt" : "text-muted hover:text-felt"}`
          }
        >
          {NAMES[l]}
        </button>
      ))}
    </div>
  );
}
