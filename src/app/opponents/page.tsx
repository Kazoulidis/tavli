import type { Metadata } from "next";
import Link from "next/link";
import { getT, requirePage } from "@/lib/auth";
import type { T } from "@/lib/i18n";
import { listPairs, type PairRow, playersToPick } from "@/lib/stats";
import { formatDuration, pct } from "@/lib/format";
import { Avatar, Empty, PageHeader } from "@/components/ui";
import { ComparePicker } from "./compare-picker";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Head-to-Head") };
}

export default async function OpponentsPage({ searchParams }: PageProps<"/opponents">) {
  const viewer = await requirePage("guest");
  const sp = await searchParams;
  const players = playersToPick(viewer.id);
  const picked = [sp.a, sp.b].map((v) => players.find((p) => String(p.id) === v)?.id ?? null) as [number | null, number | null];
  if (picked[0] === picked[1]) picked[1] = null;
  const [one, other] = picked[0] ? picked : [picked[1], null];
  const pairs = listPairs(one ?? undefined).filter((p) => !other || p.playerAId === other || p.playerBId === other);
  const t = await getT();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("Head-to-Head")} subtitle={t("Every pairing that has finished a match, most played first.")} />
      <div className="card mb-6 p-4">
        <ComparePicker players={players} picked={picked} />
      </div>
      {pairs.length === 0 ? (
        <Empty>{t("No finished matches yet.")}</Empty>
      ) : (
        <div className="grid gap-3">
          {pairs.map((p) => <PairCard key={p.id} pair={p} t={t} />)}
        </div>
      )}
    </div>
  );
}

function PairCard({ pair: p, t }: { pair: PairRow; t: T }) {
  const total = p.playerAMatchWins + p.playerBMatchWins || 1;
  const holder =
    p.currentStreakPlayerId === p.playerAId ? p.playerAName : p.currentStreakPlayerId === p.playerBId ? p.playerBName : null;
  return (
    <Link href={`/opponents/${p.playerAId}/${p.playerBId}`} className="card block p-4 transition hover:border-felt">
      {/* Equal side columns keep the score centred, however long either name is. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <Avatar id={p.playerAId} name={p.playerAName} version={p.playerAAvatar} size="sm" />
          <span className="truncate font-bold">{p.playerAName}</span>
        </span>
        <span className="shrink-0 text-2xl font-black tabular-nums">
          {p.playerAMatchWins}<span className="mx-1 text-muted">–</span>{p.playerBMatchWins}
        </span>
        <span className="flex min-w-0 items-center justify-end gap-2">
          <span className="truncate font-bold">{p.playerBName}</span>
          <Avatar id={p.playerBId} name={p.playerBName} version={p.playerBAvatar} size="sm" />
        </span>
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-2">
        <div className="bg-felt" style={{ width: `${(p.playerAMatchWins / total) * 100}%` }} />
        <div className="bg-wood" style={{ width: `${(p.playerBMatchWins / total) * 100}%` }} />
      </div>
      {/* Counts with their shares underneath; percentages get spaced dashes so they read apart. */}
      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
        <Cell label={t("Matches")} value={p.matchesPlayed} sub={t.plural(p.roundsPlayed, "round")} />
        <Cell
          label={t("Points")}
          value={`${p.playerAScore}–${p.playerBScore}`}
          sub={`${pct(p.playerAScore, p.playerAScore + p.playerBScore)} – ${pct(p.playerBScore, p.playerAScore + p.playerBScore)}`}
        />
        {/* Rounds won are left to the pair's own page; next to points they read as a second score. */}
        <Cell
          label={t("Gammons")}
          value={`${p.playerAGammons}–${p.playerBGammons}`}
          sub={`${pct(p.playerAGammons, p.playerARoundsWon)} – ${pct(p.playerBGammons, p.playerBRoundsWon)}`}
        />
        <Cell label={t("Best streak")} value={`${p.playerALongestStreak}–${p.playerBLongestStreak}`} sub={t("points in a row")} />
      </div>
      <div className="mt-3 text-xs text-muted">
        {holder ? t("{0} has won the last {1}", holder, p.currentStreak) : t("Last match drawn")} · {t("{0} played", formatDuration(p.totalDurationSeconds))} · {t("last {0}", t.date(p.lastPlayedAt))}
      </div>
    </Link>
  );
}

function Cell({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg bg-surface-2 px-1 py-2">
      <div className="text-sm font-bold leading-tight tabular-nums">{value}</div>
      {sub && <div className="whitespace-nowrap leading-tight text-muted tabular-nums">{sub}</div>}
      <div className="mt-0.5 font-semibold uppercase tracking-wide text-muted">{label}</div>
    </div>
  );
}
