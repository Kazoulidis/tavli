"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "./i18n";

export function PlayerFilter({ players }: { players: { id: number; name: string }[] }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <select
      className="input w-auto py-1.5"
      aria-label={t("Filter by player")}
      value={params.get("player") ?? ""}
      onChange={(e) => {
        const next = new URLSearchParams(params);
        if (e.target.value) next.set("player", e.target.value);
        else next.delete("player");
        const q = next.toString();
        router.push(q ? `${pathname}?${q}` : pathname);
      }}
    >
      <option value="">{t("All players")}</option>
      {players.map((p) => (
        <option key={p.id} value={p.id}>{p.name}</option>
      ))}
    </select>
  );
}
