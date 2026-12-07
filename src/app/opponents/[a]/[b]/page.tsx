import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getT, requirePage } from "@/lib/auth";
import { calendarMatches, eloChangesFor, eloOf, getPair } from "@/lib/stats";
import { PairRatingChart } from "@/components/pair-rating-chart";
import { eloText, expectedScore } from "@/lib/elo";
import { MatchCalendar } from "@/components/match-calendar";
import { serverNow } from "@/lib/timer";
import { GAME_TYPES } from "@/lib/constants";
import { dayKey, formatDuration, pct } from "@/lib/format";
import { MatchList } from "@/components/match-list";
import { Avatar, GameBadge, Section } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/opponents/[a]/[b]">): Promise<Metadata> {
  const { a, b } = await params;
  const pair = getPair(Number(a), Number(b));
  const t = await getT();
  return { title: pair ? `${pair.playerA.name} ${t("vs")} ${pair.playerB.name}` : t("Head-to-Head") };
}

export default async function PairPage({ params }: PageProps<"/opponents/[a]/[b]">) {
  await requirePage("guest");
  const { a, b } = await params;
  const x = Number(a), y = Number(b);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x === y) notFound();
  if (x > y) redirect(`/opponents/${y}/${x}`);
  const pair = getPair(x, y);
  if (!pair) notFound();
  const { playerA: A, playerB: B, stats: s, history, byGame } = pair;
  const t = await getT();

  // Percentages are out of decided outcomes: draws, rounds or points the other player took.
  const share = (n: number, other: number) => pct(n, n + other);
  // `aSub` / `bSub` sit under the value in small grey type (e.g. a gammon count's share of round wins).
  const rows: {
    label: string;
    a: string | number;
    b: string | number;
    aSub?: string;
    bSub?: string;
    note?: string;
  }[] = s
    ? [
        {
          label: t("Matches won"),
          a: s.playerAMatchWins,
          b: s.playerBMatchWins,
          aSub: share(s.playerAMatchWins, s.playerBMatchWins),
          bSub: share(s.playerBMatchWins, s.playerAMatchWins),
          note: t("{0} total · win %", s.matchesPlayed),
        },
        {
          label: t("Points scored"),
          a: s.playerAScore,
          b: s.playerBScore,
          aSub: share(s.playerAScore, s.playerBScore),
          bSub: share(s.playerBScore, s.playerAScore),
          note: t("{0} total · win %", s.playerAScore + s.playerBScore),
        },
        {
          label: t("Rounds won"),
          a: s.playerARoundsWon,
          b: s.playerBRoundsWon,
          aSub: share(s.playerARoundsWon, s.playerBRoundsWon),
          bSub: share(s.playerBRoundsWon, s.playerARoundsWon),
          note: t("{0} total · win %", s.roundsPlayed),
        },
        {
          label: t("Gammons"),
          a: s.playerAGammons,
          b: s.playerBGammons,
          aSub: pct(s.playerAGammons, s.playerARoundsWon),
          bSub: pct(s.playerBGammons, s.playerBRoundsWon),
          note: t("share of round wins"),
        },
        {
          label: t("Backgammons"),
          a: s.playerABackgammons,
          b: s.playerBBackgammons,
          aSub: pct(s.playerABackgammons, s.playerARoundsWon),
          bSub: pct(s.playerBBackgammons, s.playerBRoundsWon),
          note: t("share of round wins"),
        },
        {
          label: t("Best streak"),
          a: s.playerALongestStreak,
          b: s.playerBLongestStreak,
          note: t("points in a row"),
        },
      ]
    : [];
  const eloA = eloOf(A.id).rating, eloB = eloOf(B.id).rating;
  // Both players' overall Elo after each of their matches together, in the order the ratings were replayed.
  const together = history
    .filter((m) => m.status === "completed")
    .sort((p, q) => (p.endedAt?.getTime() ?? 0) - (q.endedAt?.getTime() ?? 0) || (p.uid! < q.uid! ? -1 : 1))
    .flatMap((m) => {
      const c = eloChangesFor(m.uid);
      const ca = c?.get(A.id), cb = c?.get(B.id);
      if (!ca || !cb) return [];
      const aScore = m.player1Id === A.id ? m.player1Score : m.player2Score;
      const bScore = m.player1Id === A.id ? m.player2Score : m.player1Score;
      return [{ before: { a: ca.before, b: cb.before }, point: { a: ca.after, b: cb.after, score: `${aScore}–${bScore}`, date: t.date(m.endedAt) } }];
    });
  const chanceA = expectedScore(eloA, eloB);
  const holder = s?.currentStreakPlayerId === A.id ? A.name : s?.currentStreakPlayerId === B.id ? B.name : null;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-1 text-sm">
        <Link href="/opponents" className="text-muted hover:text-felt">{t("← Head-to-Head")}</Link>
      </div>
      <div className="card mb-6 p-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <Link href={`/players/${A.id}`} className="flex min-w-0 flex-col items-center gap-1 hover:text-felt">
            <Avatar id={A.id} name={A.name} version={A.avatarVersion} size="lg" />
            <span className="max-w-full truncate text-lg font-bold">{A.name}</span>
            <span className="text-xs text-muted tabular-nums">Elo {eloText(eloA)}</span>
          </Link>
          <div className="text-center text-4xl font-black tabular-nums sm:text-5xl">
            {s?.playerAMatchWins ?? 0}<span className="mx-2 text-muted">–</span>{s?.playerBMatchWins ?? 0}
          </div>
          <Link href={`/players/${B.id}`} className="flex min-w-0 flex-col items-center gap-1 hover:text-felt">
            <Avatar id={B.id} name={B.name} version={B.avatarVersion} size="lg" />
            <span className="max-w-full truncate text-lg font-bold">{B.name}</span>
            <span className="text-xs text-muted tabular-nums">Elo {eloText(eloB)}</span>
          </Link>
        </div>
        <p className="mt-3 text-center text-sm text-muted">
          {s
            ? `${t.plural(s.matchesPlayed, "match", "matches")} · ${t.plural(s.roundsPlayed, "round")} · ${t("{0} together", formatDuration(s.totalDurationSeconds))} · ${t("last {0}", t.date(s.lastPlayedAt))}`
            : t("These two have not finished a match against each other yet.")}
        </p>
        <p className="mt-1 text-center text-sm text-muted">
          {t("Expected score by Elo:")} <b className="text-ink tabular-nums">{Math.round(chanceA * 100)}%</b> – <b className="text-ink tabular-nums">{100 - Math.round(chanceA * 100)}%</b>
        </p>
        {holder && s && (
          <p className="mt-1 text-center text-sm font-semibold text-felt">
            {s.currentStreak === 1
              ? t("{0} won the last match in this matchup", holder)
              : t("{0} is on a {1}-match winning run in this matchup", holder, s.currentStreak)}
          </p>
        )}
      </div>

      {s && (
        <div>
          <Section title={t("Tale of the tape")}>
            <div className="card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="th text-right">{A.name}</th>
                    <th className="th text-center"></th>
                    <th className="th">{B.name}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <td className={`td whitespace-nowrap text-right text-base font-bold tabular-nums sm:text-lg ${r.aSub ? "leading-tight sm:leading-tight" : ""}`}>
                        {r.a}
                        {/* Tight lines keep this row as tall as its two-line neighbours. */}
                        {r.aSub && <div className="text-xs font-normal leading-none text-muted">{r.aSub}</div>}
                      </td>
                      <td className="td text-center text-xs font-semibold uppercase tracking-wide text-muted">
                        {r.label}
                        {r.note && <div className="font-normal normal-case">{r.note}</div>}
                      </td>
                      <td className={`td whitespace-nowrap text-base font-bold tabular-nums sm:text-lg ${r.bSub ? "leading-tight sm:leading-tight" : ""}`}>
                        {r.b}
                        {r.bSub && <div className="text-xs font-normal leading-none text-muted">{r.bSub}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {together.length > 0 && (
            <Section title={t("Elo over their matches")}>
              <div className="card overflow-hidden p-3 sm:p-4">
                <PairRatingChart
                  nameA={A.name}
                  nameB={B.name}
                  startA={together[0].before.a}
                  startB={together[0].before.b}
                  points={together.map((x) => x.point)}
                />
                <p className="mt-2 text-xs text-muted">
                  {t("Each player's overall rating (all their matches count) before their first meeting and after each match between them.")}
                </p>
              </div>
            </Section>
          )}

          <Section title={t("By game")}>
            <div className="card divide-y divide-line">
              {GAME_TYPES.map((g) => {
                const played = byGame.a[g].played;
                return (
                  <div key={g} className="flex items-center justify-between gap-3 p-4">
                    <div className="w-20 shrink-0 whitespace-nowrap text-right">
                      <div className="text-lg font-bold tabular-nums">{byGame.a[g].won}</div>
                      <div className="text-xs text-muted">{t.plural(byGame.a[g].gammons, "gammon")}</div>
                    </div>
                    <div className="text-center">
                      <GameBadge game={g} />
                      <div className="mt-1 text-xs text-muted">{t.plural(played, "round")}</div>
                    </div>
                    <div className="w-20 shrink-0 whitespace-nowrap">
                      <div className="text-lg font-bold tabular-nums">{byGame.b[g].won}</div>
                      <div className="text-xs text-muted">{t.plural(byGame.b[g].gammons, "gammon")}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        </div>
      )}

      <Section title={t("Calendar")}>
        <MatchCalendar
          matches={calendarMatches({ pair: [A.id, B.id] })}
          perspective={{ kind: "pair", a: { id: A.id, name: A.name }, b: { id: B.id, name: B.name } }}
          today={dayKey(serverNow())}
        />
      </Section>

      <Section title={t("Match history")}>
        <MatchList matches={history} empty={t("No matches between these two.")} />
      </Section>
    </div>
  );
}
