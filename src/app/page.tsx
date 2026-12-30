import type { ReactNode } from "react";
import Link from "next/link";
import { canPlay, getT, requirePage } from "@/lib/auth";
import { getLeaderboard, listMatches, listPairs } from "@/lib/stats";
import { formatDuration, pct } from "@/lib/format";
import { eloDelta, eloText } from "@/lib/elo";
import { parseRange, rangeStart, RANGE_LABEL } from "@/lib/ranges";
import { RangeTabs } from "@/components/range-tabs";
import { openWaiting } from "@/lib/approvals";
import { NoAccountMark } from "@/components/invite";
import { needAccountFor } from "@/lib/links";
import { MatchList } from "@/components/match-list";
import { Avatar, Empty, PageHeader, PlayerLink, ResultPill, Section, StatusBadge } from "@/components/ui";

export default async function Home({ searchParams }: PageProps<"/">) {
  const viewer = await requirePage("guest");
  const range = parseRange((await searchParams).range);
  const live = listMatches({ status: "active" });
  // Matches that start once everyone in them agrees: shown to those people and to whoever asked.
  const joining = viewer.id
    ? listMatches({ joining: true }).filter((m) => openWaiting(m) && [m.player1Id, m.player2Id, m.createdById].includes(viewer.id!))
    : [];
  const recent = listMatches({ status: "completed", limit: 6 });
  const board = getLeaderboard(rangeStart(range)).filter((p) => p.matchesPlayed > 0);
  const rivalries = listPairs().slice(0, 4);
  const marked = needAccountFor(viewer);
  const t = await getT();

  return (
    <>
      <PageHeader
        title="Tavli Score"
        subtitle={t("Portes · Plakoto · Fevga")}
        actions={canPlay(viewer) && <Link href="/matches/new" className="btn-primary">{t("+ New Match")}</Link>}
      />

      {live.length === 0 && recent.length === 0 && (
        <Empty>
          {t("No matches yet.")}
          {canPlay(viewer) && (
            <>
              {" "}
              <Link href="/matches/new" className="font-semibold text-felt hover:underline">{t("Start the first one →")}</Link>
            </>
          )}
        </Empty>
      )}

      {joining.length > 0 && (
        <Section title={t("Waiting to start")}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {joining.map((m) => (
              <Link key={m.id} href={`/matches/${m.id}`} className="card flex items-center justify-between gap-2 p-4 transition hover:border-felt">
                <span className="min-w-0 truncate font-semibold">{t("{0} vs {1}", m.player1Name, m.player2Name)}</span>
                <StatusBadge status="active" waiting />
              </Link>
            ))}
          </div>
        </Section>
      )}

      {live.length > 0 && (
        <Section title={t("Being played now")}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((m) => (
              <Link key={m.id} href={`/matches/${m.id}`} className="card block p-4 transition hover:border-felt">
                <div className="mb-2 flex items-center justify-between text-xs text-muted">
                  <StatusBadge status="active" paused={!!m.pausedAt} waiting={!!openWaiting(m)} />
                  <span>{t("Round {0}", m.roundsPlayed + 1)}{m.targetScore ? ` · ${t("to {0}", m.targetScore)}` : ""}</span>
                </div>
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="truncate">{m.player1Name}</span>
                  <span className="text-2xl font-black tabular-nums">{m.player1Score}</span>
                </div>
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="truncate">{m.player2Name}</span>
                  <span className="text-2xl font-black tabular-nums">{m.player2Score}</span>
                </div>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {recent.length > 0 && (
      <>
      <div className="grid gap-x-8 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <Section title={t("Leaderboard")} action={<Link href="/players" className="text-sm font-semibold text-felt hover:underline">{t("All players →")}</Link>}>
            <div className="mb-3">
              <RangeTabs path="/" value={range} />
            </div>
            {board.length === 0 ? (
              <Empty>{range === "all" ? t("Finish a match to start the leaderboard.") : t("No finished matches: {0}.", t(RANGE_LABEL[range]).toLowerCase())}</Empty>
            ) : (
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="whitespace-nowrap">
                      <th className="th w-8 px-2">#</th>
                      <th className="th px-2">{t("Player")}</th>
                      <th className="th px-2 text-center">Elo</th>
                      <th className="th px-2 text-center">{t("W–L")}</th>
                      <th className="th px-2 text-center">{t("Points")}</th>
                      <th className="th hidden px-2 text-center sm:table-cell">{t("Gammons")}</th>
                      <th className="th hidden sm:table-cell">{t("Form")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.map((p, i) => (
                      <tr key={p.id}>
                        <td className="td px-2 font-bold text-muted">{i + 1}</td>
                        <td className="td px-2">
                          <span className="flex items-center gap-2">
                            <span className="hidden sm:inline-flex">
                              <Avatar id={p.id} name={p.name} version={p.avatarVersion} size="sm" />
                            </span>
                            <PlayerLink id={p.id} name={p.name} />
                            {marked.has(p.id) && <NoAccountMark />}
                          </span>
                        </td>
                        <td className="td whitespace-nowrap px-2 text-center font-semibold leading-tight tabular-nums">
                          {eloText(p.elo.rating)}
                          {p.eloLast && <Sub>{eloDelta(p.eloLast)}</Sub>}
                        </td>
                        {/* Counts with their percentage underneath, in small grey type. */}
                        <td className="td whitespace-nowrap px-2 text-center font-semibold leading-tight tabular-nums">
                          {p.matchesWon}–{p.matchesLost}
                          <Sub>{pct(p.matchesWon, p.matchesWon + p.matchesLost)}</Sub>
                        </td>
                        <td className="td whitespace-nowrap px-2 text-center font-semibold leading-tight tabular-nums">
                          {p.pointsFor}–{p.pointsAgainst}
                          <Sub>{pct(p.pointsFor, p.pointsFor + p.pointsAgainst)}</Sub>
                        </td>
                        <td className="td hidden whitespace-nowrap px-2 text-center font-semibold leading-tight tabular-nums sm:table-cell">
                          {p.gammonsWon}
                          <Sub>{pct(p.gammonsWon, p.roundsWon)}</Sub>
                        </td>
                        <td className="td hidden sm:table-cell">
                          <div className="flex gap-1">{p.form.slice(0, 5).map((r, j) => <ResultPill key={j} result={r} />)}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Section title={t("Top rivalries")} action={<Link href="/opponents" className="text-sm font-semibold text-felt hover:underline">{t("Head-to-head →")}</Link>}>
            {rivalries.length === 0 ? (
              <Empty>{t("No rivalries yet.")}</Empty>
            ) : (
              <ul className="space-y-2">
                {rivalries.map((r) => (
                  <li key={r.id}>
                    <Link href={`/opponents/${r.playerAId}/${r.playerBId}`} className="card block p-3 hover:border-felt">
                      {/* Equal side columns keep the score centred, however long either name is. */}
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm font-semibold">
                        <span className="truncate">{r.playerAName}</span>
                        <span className="text-lg font-black tabular-nums">
                          {r.playerAMatchWins}<span className="mx-1 text-muted">–</span>{r.playerBMatchWins}
                        </span>
                        <span className="truncate text-right">{r.playerBName}</span>
                      </div>
                      <div className="mt-0.5 text-center text-xs text-muted">{t.plural(r.matchesPlayed, "match", "matches")} · {t("{0} played", formatDuration(r.totalDurationSeconds))}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <Section title={t("Recent matches")}>
        <MatchList matches={recent} empty={t("No finished matches yet.")} />
        <Link href="/matches?status=completed" className="btn-secondary mt-3 w-full">
          {t("Show more matches")}
        </Link>
      </Section>
      </>
      )}
    </>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return <div className="text-xs font-normal leading-none text-muted">{children}</div>;
}
