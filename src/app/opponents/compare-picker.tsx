"use client";

import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { TwoPlayers, type PickablePlayer, type TwoIds } from "@/components/player-search";

/** One player picked leaves only their pairings on the page (?a= or ?b=); two can be compared. */
export function ComparePicker({ players, picked }: { players: PickablePlayer[]; picked: TwoIds }) {
  const t = useT();
  const router = useRouter();
  const [a, b] = picked;
  const show = ([x, y]: TwoIds) => {
    const set = new URLSearchParams();
    if (x) set.set("a", String(x));
    if (y) set.set("b", String(y));
    router.replace(set.size ? `/opponents?${set}` : "/opponents", { scroll: false });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (a && b) router.push(`/opponents/${a}/${b}`);
      }}
    >
      <div className="label">{t("Compare two players")}</div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <TwoPlayers players={players} value={picked} onChange={show} labels={[t("Player"), t("Opponent")]} between={t("vs")} clearable />
        <button className="btn-primary" disabled={!a || !b}>{t("Show")}</button>
      </div>
      {!a && !b && <p className="mt-2 text-xs text-muted">{t("Pick just one to see only their pairings.")}</p>}
    </form>
  );
}
