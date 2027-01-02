"use client";

import Link from "next/link";
import { Icon } from "@/components/nav-links";
import { useT } from "@/components/i18n";

/** Opens table mode, over the whole screen where the browser allows it (iPhones do not). */
export function TableLink({ matchId, small = false }: { matchId: number; small?: boolean }) {
  const t = useT();
  return (
    <Link
      href={`/matches/${matchId}/table`}
      className={small ? "btn-secondary hidden w-11 px-0 short:inline-flex" : "btn-secondary w-full short:hidden"}
      onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}
      aria-label={small ? t("Table mode") : undefined}
      title={small ? t("Table mode") : undefined}
    >
      <Icon name="table" className="h-5 w-5" />
      {!small && t("Table mode")}
    </Link>
  );
}
