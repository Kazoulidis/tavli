import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canPlay, requirePage } from "@/lib/auth";
import { PhotoPicker } from "./photo-picker";
import { calendarMatches, eloChangesFor, getAllPlayerStats, listMatches, listPairs } from "@/lib/stats";
import { ELO_PROVISIONAL, ELO_START, eloDelta, eloText, ROUND_PROVISIONAL } from "@/lib/elo";
import { RatingChart } from "@/components/rating-chart";
import { parseRange, rangeStart, RANGE_LABEL } from "@/lib/ranges";
import { RangeTabs } from "@/components/range-tabs";
import { MatchCalendar } from "@/components/match-calendar";
import { serverNow } from "@/lib/timer";
import { GAME_TYPES } from "@/lib/constants";
import { dayKey, formatDate, formatDuration, GAME_GREEK, GAME_LABELS, pct, plural } from "@/lib/format";
import { MatchList } from "@/components/match-list";
import { Avatar, Empty, GameBadge, ResultPill, Section, Stat } from "@/components/ui";

const BAR = { portes: "bg-portes", plakoto: "bg-plakoto", fevga: "bg-fevga" } as const;

export async function generateMetadata({ params }: PageProps<"/players/[id]">): Promise<Metadata> {
  const p = getAllPlayerStats().get(Number((await params).id));
  return { title: p?.name ?? "Player" };
}

export default async function PlayerPage({ params, searchParams }: PageProps<"/players/[id]">) {
  const viewer = await requirePage("guest");
  const id = Number((await params).id);
  const range = parseRange((await searchParams).range);
  const since = rangeStart(range);
  const s = getAllPlayerStats(since).get(id);
  if (!s) notFound();

  const pairs = listPairs(id).map((r) => {
    const meA = r.playerAId === id;
    return {
      key: r.id,
      href: `/opponents/${r.playerAId}/${r.playerBId}`,
      opponent: meA ? r.playerBName : r.playerAName,
      played: r.matchesPlayed,
      won: meA ? r.playerAMatchWins : r.playerBMatchWins,
      lost: meA ? r.playerBMatchWins : r.playerAMatchWins,
      pointsFor: meA ? r.playerAScore : r.playerBScore,
      pointsAgainst: meA ? r.playerBScore : r.playerAScore,
    };
  });
  const recent = listMatches({ playerId: id, limit: 10 });
  const byUid = new Map(listMatches({ playerId: id, status: "completed", limit: 100_000 }).map((m) => [m.uid, m]));
  const ratingPoints = s.elo.history.flatMap((h) => {
    const m = byUid.get(h.matchUid);
    const change = eloChangesFor(h.matchUid, since)?.get(id);
    if (!m || !change) return [];
    return [{
      rating: h.rating,
      delta: eloDelta(change),
      opponent: m.player1Id === id ? m.player2Name : m.player1Name,
      result: m.winnerId === null ? "D" as const : m.winnerId === id ? "W" as const : "L" as const,
      date: formatDate(m.endedAt),
    }];
  });

  return (
    <>
      <div className="mb-1 text-sm">
        <Link href="/players" className="text-muted hover:text-felt">← All players</Link>
      </div>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar id={s.id} name={s.name} version={s.avatarVersion} size="xl" />
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{s.name}</h1>
          <p className="text-sm text-muted">
            {s.matchesPlayed
              ? `${plural(s.matchesPlayed, "match", "matches")} · last played ${formatDate(s.lastPlayedAt)}`
              : "No finished matches yet"}
            {s.activeMatches > 0 && " · playing now"}
          </p>
          {canPlay(viewer) && (
            <div className="mt-2">
              <PhotoPicker userId={s.id} hasPhoto={!!s.avatarVersion} />
            </div>
          )}
        </div>
        {s.form.length > 0 && (
          // On a phone the form drops under the name instead of squeezing it.
          <div className="w-full sm:w-auto">
            <div className="label">Last {s.form.length}</div>
            <div className="flex gap-1">{s.form.map((r, i) => <ResultPill key={i} result={r} />)}</div>
          </div>
        )}
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <RangeTabs path={`/players/${id}`} value={range} />
        {range !== "all" && (
          <span className="text-xs text-muted">Matches that finished {RANGE_LABEL[range].toLowerCase()}; Elo restarts at {ELO_START} for the period.</span>
        )}
      </div>

      <Section title="Elo rating">
        <div className="grid grid-cols-3 gap-3">
          <Stat
            label="Rating"
            value={eloText(s.elo.rating)}
            tone="felt"
            hint={s.elo.played < ELO_PROVISIONAL ? `Provisional · ${s.elo.played} of ${ELO_PROVISIONAL} matches` : `${s.elo.played} rated matches`}
          />
          <Stat label="Peak" value={eloText(s.elo.peak)} />
          <Stat label="Last match" value={s.eloLast ? eloDelta(s.eloLast) : "–"} hint={s.eloLast ? `from ${eloText(s.eloLast.before)}` : "No finished matches"} />
        </div>
        {ratingPoints.length > 1 && (
          <div className="card mt-3 overflow-hidden p-3">
            <RatingChart points={ratingPoints} start={ELO_START} />
          </div>
        )}
      </Section>

      <Section title="Matches">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat
            label="Win rate"
            value={pct(s.matchesWon, s.matchesWon + s.matchesLost)}
            tone="felt"
            hint={`${s.matchesPlayed} played${s.matchesDrawn ? ", draws not counted" : ""}`}
          />
          <Stat label="Won" value={s.matchesWon} />
          <Stat
            label="Lost"
            value={s.matchesLost}
            hint={s.matchesDrawn ? `${s.matchesDrawn} drawn` : undefined}
          />
          <Stat
            label="Best streak"
            value={plural(s.bestPointStreak, "point")}
            tone="wood"
            hint={`Points in a row · now ${s.currentPointStreak}`}
          />
        </div>
      </Section>

      <Section title="Rounds & points">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Stat label="Round win %" value={pct(s.roundsWon, s.roundsPlayed)} tone="felt" hint={`${s.roundsWon} of ${s.roundsPlayed} rounds`} />
          <Stat
            label="Point win %"
            value={pct(s.pointsFor, s.pointsFor + s.pointsAgainst)}
            tone="felt"
            hint={`${s.pointsFor} of ${s.pointsFor + s.pointsAgainst} points`}
          />
          <Stat
            label="Points"
            value={`${s.pointsFor}–${s.pointsAgainst}`}
            hint={`Difference ${s.pointsFor - s.pointsAgainst >= 0 ? "+" : ""}${s.pointsFor - s.pointsAgainst}`}
          />
          <Stat label="Rounds won" value={s.roundsWon} hint={`${s.roundsPlayed - s.roundsWon} lost`} />
          <Stat
            label="Gammons won"
            value={s.gammonsWon}
            tone="wood"
            hint={`${pct(s.gammonsWon, s.roundsWon)} of won rounds · ${s.gammonsConceded} conceded`}
          />
          <Stat
            label="Backgammons won"
            value={s.backgammonsWon}
            tone="wood"
            hint={`${pct(s.backgammonsWon, s.roundsWon)} of won rounds · ${s.backgammonsConceded} conceded`}
          />
        </div>
      </Section>

      <Section title="Time at the board">
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Total" value={formatDuration(s.totalPlaySeconds)} compact />
          <Stat label="Avg match" value={formatDuration(s.avgMatchSeconds)} compact />
          <Stat label="Avg round" value={formatDuration(s.avgRoundSeconds)} compact />
        </div>
      </Section>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title="By game">
          <div className="card divide-y divide-line">
            {GAME_TYPES.map((g) => {
              const b = s.byGame[g];
              const rate = b.played ? (b.won / b.played) * 100 : 0;
              return (
                <div key={g} className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GameBadge game={g} />
                      <span className="text-xs text-muted">{GAME_GREEK[g]}</span>
                    </div>
                    <span className="text-sm font-bold tabular-nums">{pct(b.won, b.played)}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
                    <div className={`h-full rounded-full ${BAR[g]}`} style={{ width: `${rate}%` }} />
                  </div>
                  <div className="mt-1.5 text-xs text-muted">
                    {b.won} of {b.played} {GAME_LABELS[g]} rounds won · {plural(b.gammons, "gammon")}
                    {b.backgammons > 0 && <> · {plural(b.backgammons, "backgammon")}</>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    <b className="text-ink tabular-nums">Elo {eloText(s.gameElo[g].rating)}</b>
                    {s.gameElo[g].played < ROUND_PROVISIONAL && s.gameElo[g].played > 0 && " · provisional"}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>

        <Section title="Head-to-Head">
          {pairs.length === 0 ? (
            <Empty>No finished matches against anyone yet.</Empty>
          ) : (
            <ul className="card divide-y divide-line">
              {pairs.map((p) => (
                <li key={p.key}>
                  <Link href={p.href} className="flex items-center justify-between gap-3 p-4 hover:bg-surface-2/60">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">vs {p.opponent}</div>
                      <div className="text-xs text-muted">{plural(p.played, "match", "matches")} · points {p.pointsFor}–{p.pointsAgainst}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-black tabular-nums">{p.won}–{p.lost}</div>
                      <div className="text-xs text-muted">{pct(p.won, p.won + p.lost)}</div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Calendar">
        <div className="mx-auto max-w-2xl">
          <MatchCalendar matches={calendarMatches({ playerId: id })} perspective={{ kind: "player", id }} today={dayKey(serverNow())} />
        </div>
      </Section>

      <Section
        title="Recent matches"
        action={<Link href={`/matches?player=${id}`} className="text-sm font-semibold text-felt hover:underline">All →</Link>}
      >
        <MatchList matches={recent} />
      </Section>
    </>
  );
}
