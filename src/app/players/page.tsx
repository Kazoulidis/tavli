import type { Metadata } from "next";
import Link from "next/link";
import { requirePage } from "@/lib/auth";
import { getAllPlayerStats } from "@/lib/stats";
import { formatDate, pct } from "@/lib/format";
import { eloText } from "@/lib/elo";
import { parseRange, rangeStart, RANGE_LABEL } from "@/lib/ranges";
import { RangeTabs } from "@/components/range-tabs";
import { Avatar, Empty, PageHeader, ResultPill } from "@/components/ui";

export const metadata: Metadata = { title: "Players" };

export default async function PlayersPage({ searchParams }: PageProps<"/players">) {
  await requirePage("guest");
  const range = parseRange((await searchParams).range);
  const players = [...getAllPlayerStats(rangeStart(range)).values()].sort(
    (a, b) => b.matchesPlayed - a.matchesPlayed || a.name.localeCompare(b.name),
  );

  return (
    <>
      <PageHeader
        title="Players"
        subtitle={`${players.length} players${range === "all" ? "" : ` · stats and Elo for ${RANGE_LABEL[range].toLowerCase()}`}`}
        actions={<RangeTabs path="/players" value={range} />}
      />
      {players.length === 0 ? (
        <Empty>No players yet.</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((p) => (
            <Link key={p.id} href={`/players/${p.id}`} className="card block p-4 transition hover:border-felt">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar id={p.id} name={p.name} version={p.avatarVersion} />
                  <div className="min-w-0">
                    <div className="truncate font-bold">{p.name}</div>
                    <div className="text-xs text-muted">
                      <span className="font-semibold text-ink tabular-nums">Elo {eloText(p.elo.rating)}</span>
                      {" · "}
                      {p.matchesPlayed ? `Last played ${formatDate(p.lastPlayedAt)}` : range === "all" ? "No finished matches" : `No matches ${RANGE_LABEL[range].toLowerCase()}`}
                    </div>
                  </div>
                </div>
                {p.activeMatches > 0 && (
                  <span className="shrink-0 rounded-full bg-felt-soft px-2 py-0.5 text-xs font-semibold text-felt">Playing</span>
                )}
              </div>
              {/* Each count with its percentage underneath in small grey, like the leaderboard. */}
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <Mini label="Matches" value={p.matchesPlayed} sub={`${p.roundsPlayed} rounds`} />
                <Mini label="W–L" value={`${p.matchesWon}–${p.matchesLost}`} sub={pct(p.matchesWon, p.matchesWon + p.matchesLost)} />
                <Mini label="Points" value={`${p.pointsFor}–${p.pointsAgainst}`} sub={pct(p.pointsFor, p.pointsFor + p.pointsAgainst)} />
                <Mini label="Rounds won" value={p.roundsWon} sub={pct(p.roundsWon, p.roundsPlayed)} />
                <Mini label="Gammons" value={p.gammonsWon} sub={pct(p.gammonsWon, p.roundsWon)} />
                <Mini label="Streak" value={p.bestPointStreak} sub="points in a row" />
              </div>
              {p.form.length > 0 && (
                // Ten equal slots across the card (the last 10 results, newest first), lined up from the left.
                <div className="mt-3 grid grid-cols-10 gap-1">{p.form.map((r, i) => <ResultPill key={i} result={r} className="w-full" />)}</div>
              )}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function Mini({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg bg-surface-2 px-1 py-2">
      <div className="text-base font-bold leading-tight tabular-nums">{value}</div>
      {sub && <div className="text-xs leading-tight text-muted tabular-nums">{sub}</div>}
      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</div>
    </div>
  );
}
