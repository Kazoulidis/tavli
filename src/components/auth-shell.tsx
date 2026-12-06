import type { ReactNode } from "react";
import { getLang, getT } from "@/lib/auth";
import { LanguageSwitch } from "./language-switch";

/** The frame of the sign-in, setup and join pages: logo, title, a card and the language switch. */
export async function AuthShell({ subtitle, children, below }: { subtitle?: string; children: ReactNode; below?: ReactNode }) {
  const t = await getT();
  return (
    <div className="mx-auto mt-10 max-w-sm sm:mt-20">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-felt text-2xl text-on-felt">
          ⚀
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Tavli Score</h1>
        <p className="mt-1 text-sm text-muted">{subtitle ?? t("Portes · Plakoto · Fevga")}</p>
      </div>
      <div className="card p-6">{children}</div>
      {below}
      <div className="mt-6 flex justify-center">
        <LanguageSwitch lang={await getLang()} />
      </div>
    </div>
  );
}
