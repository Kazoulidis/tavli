"use client";

import { createContext, use, useMemo, type ReactNode } from "react";
import { translator, type Lang } from "@/lib/i18n";

const LangContext = createContext<Lang>("en");

/** Set once in the root layout from the language cookie. */
export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext value={lang}>{children}</LangContext>;
}

/** The translator for client components; server components use getT() from lib/auth. */
export function useT() {
  const lang = use(LangContext);
  return useMemo(() => translator(lang), [lang]);
}
