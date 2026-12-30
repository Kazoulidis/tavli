import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { mayInviteFor } from "@/lib/links";
import { tagOf } from "@/lib/names";
import { InvitePlayer, NoAccountMark } from "@/components/invite";
import { canPlay, getT, requirePage } from "@/lib/auth";
import { PhotoPicker } from "./photo-picker";
import { calendarMatches, eloChangesFor, getAllPlayerStats, listMatches, listPairs } from "@/lib/stats";
import { ELO_PROVISIONAL, ELO_START, eloDelta, eloText, ROUND_PROVISIONAL } from "@/lib/elo";
import { RatingChart } from "@/components/rating-chart";
import { parseRange, rangeStart, RANGE_LABEL } from "@/lib/ranges";
import { RangeTabs } from "@/components/range-tabs";
import { MatchCalendar } from "@/components/match-calendar";
import { serverNow } from "@/lib/timer";
import { GAME_TYPES } from "@/lib/constants";
import { dayKey, formatDuration, GAME_GREEK, GAME_LABELS, pct } from "@/lib/format";
import { MatchList } from "@/components/match-list";
import { Avatar, Empty, GameBadge, ResultPill, Section, Stat } from "@/components/ui";

const BAR = { portes: "bg-portes", plakoto: "bg-plakoto", fevga: "bg-fevga" } as const;

export async function generateMetadata({ params }: PageProps<"/players/[id]">): Promise<Metadata> {
  const p = getAllPlayerStats().get(Number((await params).id));
  return { title: p?.name ?? (await getT())("Player") };
}

export default async function PlayerPage({ params, searchParams }: PageProps<"/players/[id]">) {
  const viewer = await requirePage("guest");
  const id = Number((await params).id);
  const range = parseRange((await searchParams).range);
  const since = rangeStart(range);
  const s = getAllPlayerStats(since).get(id);
  if (!s) notFound();
  const t = await getT();
  const person = getDb().select().from(schema.users).where(eq(schema.users.id, id)).get()!;
  // The only page that shows a last name, and only when its owner wants that.
  const title = person.lastNamePublic && person.firstName && person.lastName ? `${person.firstName} ${person.lastName}` : s.name;
  const mayInvite = viewer.id !== null && mayInviteFor({ id: viewer.id, role: viewer.role }, person);
  const period = t(RANGE_LABEL[range]).toLowerCase();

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
  const byUid = new Map(listMatches({ playerId: id, status: "completed" }).map((m) => [m.uid, m]));
  const ratingPoints = s.elo.history.flatMap((h) => {
    const m = byUid.get(h.matchUid);
    const change = eloChangesFor(h.matchUid, since)?.get(id);
    if (!m || !change) return [];
    return [{
      rating: h.rating,
      delta: eloDelta(change),
      opponent: m.player1Id === id ? m.player2Name : m.player1Name,
      result: m.winnerId === null ? "D" as const : m.winnerId === id ? "W" as const : "L" as const,
      date: t.date(m.endedAt),
    }];
  });

  return (
    <>
      <div className="mb-1 text-sm">
        <Link href="/players" className="text-muted hover:text-felt">{t("← All players")}</Link>
      </div>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar id={s.id} name={s.name} version={s.avatarVersion} size="xl" />
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            <span className="min-w-0 break-words">{title}</span>
            {mayInvite && !person.noAccount && <NoAccountMark />}
          </h1>
          <p className="text-sm font-semibold text-muted">{tagOf(person.username, person.id)}</p>
          <p className="text-sm text-muted">
            {s.matchesPlayed
              ? `${t.plural(s.matchesPlayed, "match", "matches")} · ${t("last played {0}", t.date(s.lastPlayedAt))}`
              : t("No finished matches yet")}
            {s.activeMatches > 0 && ` · ${t("playing now")}`}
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
            <div className="label">{t("Last {0}", s.form.length)}</div>
            <div className="flex gap-1">{s.form.map((r, i) => <ResultPill key={i} result={r} />)}</div>
          </div>
        )}
      </div>

      {mayInvite && <InvitePlayer id={id} name={person.firstName ?? s.name} marked={!person.noAccount} />}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <RangeTabs path={`/players/${id}`} value={range} />
        {range !== "all" && (
          <span className="text-xs text-muted">{t("Matches that finished: {0}. Elo restarts at {1} for the period.", period, ELO_START)}</span>
        )}
      </div>

      <Section title={t("Elo rating")}>
        <div className="grid grid-cols-3 gap-3">
          <Stat
            label={t("Rating")}
            value={eloText(s.elo.rating)}
            tone="felt"
            hint={s.elo.played < ELO_PROVISIONAL ? t("Provisional · {0} of {1} matches", s.elo.played, ELO_PROVISIONAL) : t("{0} rated matches", s.elo.played)}
          />
          <Stat label={t("Peak")} value={eloText(s.elo.peak)} />
          <Stat label={t("Last match")} value={s.eloLast ? eloDelta(s.eloLast) : "–"} hint={s.eloLast ? t("from {0}", eloText(s.eloLast.before)) : t("No finished matches")} />
        </div>
        {ratingPoints.length > 1 && (
          <div className="card mt-3 overflow-hidden p-3">
            <RatingChart points={ratingPoints} start={ELO_START} />
          </div>
        )}
      </Section>

      <Section title={t("Matches")}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat
            label={t("Win rate")}
            value={pct(s.matchesWon, s.matchesWon + s.matchesLost)}
            tone="felt"
            hint={s.matchesDrawn ? t("{0} played, draws not counted", s.matchesPlayed) : t("{0} played", s.matchesPlayed)}
          />
          <Stat label={t("Won")} value={s.matchesWon} />
          <Stat
            label={t("Lost")}
            value={s.matchesLost}
            hint={s.matchesDrawn ? t("{0} drawn", s.matchesDrawn) : undefined}
          />
          <Stat
            label={t("Best streak")}
            value={t.plural(s.bestPointStreak, "point")}
            tone="wood"
            hint={t("Points in a row · now {0}", s.currentPointStreak)}
          />
        </div>
      </Section>

      <Section title={t("Rounds & points")}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Stat label={t("Round win %")} value={pct(s.roundsWon, s.roundsPlayed)} tone="felt" hint={t("{0} of {1} rounds", s.roundsWon, s.roundsPlayed)} />
          <Stat
            label={t("Point win %")}
            value={pct(s.pointsFor, s.pointsFor + s.pointsAgainst)}
            tone="felt"
            hint={t("{0} of {1} points", s.pointsFor, s.pointsFor + s.pointsAgainst)}
          />
          <Stat
            label={t("Points")}
            value={`${s.pointsFor}–${s.pointsAgainst}`}
            hint={t("Difference {0}", `${s.pointsFor - s.pointsAgainst >= 0 ? "+" : ""}${s.pointsFor - s.pointsAgainst}`)}
          />
          <Stat label={t("Rounds won")} value={s.roundsWon} hint={t("{0} lost", s.roundsPlayed - s.roundsWon)} />
          <Stat
            label={t("Gammons won")}
            value={s.gammonsWon}
            tone="wood"
            hint={t("{0} of won rounds · {1} conceded", pct(s.gammonsWon, s.roundsWon), s.gammonsConceded)}
          />
          <Stat
            label={t("Backgammons won")}
            value={s.backgammonsWon}
            tone="wood"
            hint={t("{0} of won rounds · {1} conceded", pct(s.backgammonsWon, s.roundsWon), s.backgammonsConceded)}
          />
        </div>
      </Section>

      <Section title={t("Time at the board")}>
        <div className="grid grid-cols-3 gap-3">
          <Stat label={t("Total")} value={formatDuration(s.totalPlaySeconds)} compact />
          <Stat label={t("Avg match")} value={formatDuration(s.avgMatchSeconds)} compact />
          <Stat label={t("Avg round")} value={formatDuration(s.avgRoundSeconds)} compact />
        </div>
      </Section>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title={t("By game")}>
          <div className="card divide-y divide-line">
            {GAME_TYPES.map((g) => {
              const b = s.byGame[g];
              const rate = b.played ? (b.won / b.played) * 100 : 0;
              return (
                <div key={g} className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GameBadge game={g} />
                      {t.lang === "en" && <span className="text-xs text-muted">{GAME_GREEK[g]}</span>}
                    </div>
                    <span className="text-sm font-bold tabular-nums">{pct(b.won, b.played)}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
                    <div className={`h-full rounded-full ${BAR[g]}`} style={{ width: `${rate}%` }} />
                  </div>
                  <div className="mt-1.5 text-xs text-muted">
                    {t("{0} of {1} {2} rounds won", b.won, b.played, t.lang === "el" ? GAME_GREEK[g] : GAME_LABELS[g])} · {t.plural(b.gammons, "gammon")}
                    {b.backgammons > 0 && <> · {t.plural(b.backgammons, "backgammon")}</>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    <b className="text-ink tabular-nums">Elo {eloText(s.gameElo[g].rating)}</b>
                    {s.gameElo[g].played < ROUND_PROVISIONAL && s.gameElo[g].played > 0 && ` · ${t("provisional")}`}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>

        <Section title={t("Head-to-Head")}>
          {pairs.length === 0 ? (
            <Empty>{t("No finished matches against anyone yet.")}</Empty>
          ) : (
            <ul className="card divide-y divide-line">
              {pairs.map((p) => (
                <li key={p.key}>
                  <Link href={p.href} className="flex items-center justify-between gap-3 p-4 hover:bg-surface-2/60">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{t("vs")} {p.opponent}</div>
                      <div className="text-xs text-muted">{t.plural(p.played, "match", "matches")} · {t("points {0}", `${p.pointsFor}–${p.pointsAgainst}`)}</div>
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

      <Section title={t("Calendar")}>
        <div className="mx-auto max-w-2xl">
          <MatchCalendar matches={calendarMatches({ playerId: id })} perspective={{ kind: "player", id }} today={dayKey(serverNow())} />
        </div>
      </Section>

      <Section
        title={t("Recent matches")}
        action={<Link href={`/matches?player=${id}`} className="text-sm font-semibold text-felt hover:underline">{t("All →")}</Link>}
      >
        <MatchList matches={recent} />
      </Section>
    </>
  );
}
