import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminToolsOn, canPlay, getT, requirePage } from "@/lib/auth";
import { eloChangesFor, getMatch } from "@/lib/stats";
import { eloDelta, eloText } from "@/lib/elo";
import { serverNow } from "@/lib/timer";
import { formatDuration, GAME_GREEK, GAME_LABELS, toLocalInput } from "@/lib/format";
import { Avatar, GameBadge, PointsBadge, StatusBadge } from "@/components/ui";
import { LiveTracker } from "./live-tracker";
import { liveMatchOf } from "./live-match";
import { ShareResult } from "./share-result";
import { AdminMatchPanel, RoundControls } from "./admin-controls";
import { UndoFinish } from "./undo-finish";
import { ExtendMatch } from "./extend-match";
import { Rematch } from "./rematch";
import { WaitingCard } from "@/components/approvals";
import { openWaiting } from "@/lib/approvals";
import { questionOf } from "@/lib/questions";
import { EXTEND_WINDOW_MS, GAME_TYPES, REMATCH_WINDOW_MS, UNDO_WINDOW_MS } from "@/lib/constants";


export async function generateMetadata({ params }: PageProps<"/matches/[id]">): Promise<Metadata> {
  const data = getMatch(Number((await params).id));
  const t = await getT();
  return { title: data ? `${data.match.player1Name} ${t("vs")} ${data.match.player2Name}` : t("Match") };
}

export default async function MatchPage({ params }: PageProps<"/matches/[id]">) {
  const viewer = await requirePage("guest");
  const id = Number((await params).id);
  const data = Number.isInteger(id) ? getMatch(id) : null;
  if (!data) notFound();
  const { match: m, rounds } = data;
  const tools = await adminToolsOn(viewer);
  const t = await getT();
  const player = canPlay(viewer);
  const active = m.status === "active";
  const question = questionOf(m, rounds);
  const waiting = openWaiting(m);
  // Asked for, but someone has yet to agree (or did not): there is no board.
  const joining = question?.kind === "join";
  const now = serverNow();
  const names: Record<number, string> = { [m.player1Id]: m.player1Name, [m.player2Id]: m.player2Name };
  const players = [
    { id: m.player1Id, name: m.player1Name },
    { id: m.player2Id, name: m.player2Name },
  ];
  // Players fix rounds while the match is live; afterwards only admins, with their tools on.
  const editable = ((active && player) || tools) && !waiting && !joining;
  const justFinished =
    !active && !waiting && player && rounds.length > 0 && m.endedAt && now - m.endedAt.getTime() < UNDO_WINDOW_MS;
  const elo = active ? null : eloChangesFor(m.uid);
  const canRematch = !active && player && !!m.endedAt && now - m.endedAt.getTime() < REMATCH_WINDOW_MS;
  const canExtend =
    !active && player && !!m.targetScore && !!m.endedAt && (tools || now - m.endedAt.getTime() < EXTEND_WINDOW_MS);

  return (
    <div className="mx-auto max-w-5xl">
      <div className={`mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${active ? "short:hidden" : ""}`}>
        <h1 className="flex min-w-0 items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl">
          <Link href={`/players/${m.player1Id}`} className="truncate hover:text-felt">{m.player1Name}</Link>
          <span className="font-normal text-muted">{t("vs")}</span>
          <Link href={`/players/${m.player2Id}`} className="truncate hover:text-felt">{m.player2Name}</Link>
        </h1>
        <div className="flex items-center gap-2 text-xs text-muted">
          <StatusBadge status={m.status} paused={!!m.pausedAt} waiting={joining || (active && !!waiting)} />
          <span>{t.date(m.startedAt)}</span>
          {m.targetScore && <span>· {t("to {0}", m.targetScore)}</span>}
        </div>
      </div>

      {question && (
        <div className="mb-3">
          <WaitingCard q={question} viewerId={viewer.id} tools={tools} canPlay={player} />
        </div>
      )}

      {joining ? (
        question.closed && question.byId !== viewer.id && <div className="card px-6 py-6 text-center text-sm text-muted">{t("This match did not start.")}</div>
      ) : active ? (
        <LiveTracker
          canPlay={player}
          serverNow={now}
          match={liveMatchOf(m, rounds)}
        />
      ) : (
        <>
          <div className="card p-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
              {[
                { id: m.player1Id, name: m.player1Name, avatar: m.player1Avatar, score: m.player1Score, rounds: m.player1Rounds },
                null,
                { id: m.player2Id, name: m.player2Name, avatar: m.player2Avatar, score: m.player2Score, rounds: m.player2Rounds },
              ].map((p, i) =>
                p ? (
                  <div key={i} className="flex min-w-0 flex-col items-center gap-1">
                    <Avatar id={p.id} name={p.name} version={p.avatar} size="md" />
                    <span className={`max-w-full truncate ${m.winnerId === p.id ? "font-black" : "font-normal text-muted"}`}>
                      {p.name}
                    </span>
                    <span className={`text-4xl tabular-nums ${m.winnerId === p.id ? "font-black" : "font-semibold text-muted"}`}>
                      {p.score}
                    </span>
                    <span className="text-xs text-muted">{t.plural(p.rounds, "round")}</span>
                    {elo?.get(p.id) && (
                      <span className="text-xs text-muted tabular-nums">
                        Elo {eloText(elo.get(p.id)!.after)} <b className="text-ink">({eloDelta(elo.get(p.id)!)})</b>
                      </span>
                    )}
                  </div>
                ) : (
                  <span key={i} className="text-2xl text-muted">–</span>
                ),
              )}
            </div>
            <p className="mt-3 border-t border-line pt-3 text-center text-xs text-muted">
              <b className="text-ink">{m.winnerId ? t("{0} won", names[m.winnerId]) : t("Draw")}</b> · {t.plural(m.roundsPlayed, "round")} ·{" "}
              {formatDuration(m.durationSeconds)} · {t("finished {0}", t.date(m.endedAt))}
            </p>
          </div>
          {canRematch && <Rematch matchId={m.id} target={m.targetScore} firstGame={rounds[0]?.gameType ?? "portes"} inTurn={m.inTurn} />}
          {canExtend && (
            <ExtendMatch matchId={m.id} target={m.targetScore!} leading={Math.max(m.player1Score, m.player2Score)} />
          )}
          {justFinished && <UndoFinish matchId={m.id} rounds={m.roundsPlayed} />}
          {rounds.length > 0 && !waiting && (
            <ShareResult
              fileName={`tavli-${toLocalInput(m.endedAt).slice(0, 10)}.png`}
              card={{
                players: [
                  { id: m.player1Id, name: m.player1Name, avatar: m.player1Avatar, score: m.player1Score },
                  { id: m.player2Id, name: m.player2Name, avatar: m.player2Avatar, score: m.player2Score },
                ].map((p) => ({
                  name: p.name,
                  score: p.score,
                  won: m.winnerId === p.id,
                  photo: p.avatar ? `/avatars/${p.id}?v=${p.avatar}` : null,
                  rating: elo?.get(p.id) ? `Elo ${eloText(elo.get(p.id)!.after)} (${eloDelta(elo.get(p.id)!)})` : null,
                })),
                rounds: rounds.map((r) => ({ side: r.winnerId === m.player1Id ? 0 : 1, points: r.points })),
                lines: [
                  [t.plural(m.roundsPlayed, "round"), formatDuration(m.durationSeconds), m.targetScore ? t("to {0}", m.targetScore) : null].filter(Boolean).join(" · "),
                  GAME_TYPES.map((g) => [g, rounds.filter((r) => r.gameType === g).length] as const)
                    .filter(([, n]) => n > 0)
                    .map(([g, n]) => `${(t.lang === "el" ? GAME_GREEK : GAME_LABELS)[g]} ${n}`)
                    .join(" · "),
                ],
                date: t.dateWith(m.endedAt ?? m.startedAt, { day: "numeric", month: "long", year: "numeric" }),
                winner: t("Winner"),
              }}
            />
          )}
        </>
      )}

      {!joining && <section className="mt-6">
        <h2 className="mb-2 text-lg font-bold">{t("Rounds")}</h2>
        {rounds.length === 0 ? (
          <div className="card px-6 py-6 text-center text-sm text-muted">{t("No rounds yet.")}</div>
        ) : (
          <ol className="card divide-y divide-line">
            {(() => {
              let s1 = 0, s2 = 0;
              return rounds
                .map((r) => {
                  if (r.winnerId === m.player1Id) s1 += r.points;
                  else s2 += r.points;
                  return { r, running: `${s1}–${s2}` };
                })
                .reverse()
                .map(({ r, running }) => (
                  <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted">{r.roundNumber}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate font-semibold">{names[r.winnerId]}</span>
                        <PointsBadge points={r.points} />
                        <GameBadge game={r.gameType} />
                      </div>
                      <div className="mt-0.5 text-xs text-muted">
                        {formatDuration(r.durationSeconds)} · {t("score {0}", running)}
                      </div>
                    </div>
                    {editable && (
                      <RoundControls
                        round={{
                          id: r.id,
                          roundNumber: r.roundNumber,
                          winnerId: r.winnerId,
                          points: r.points,
                          gameType: r.gameType,
                          durationSeconds: r.durationSeconds,
                        }}
                        players={players}
                        showDuration={tools}
                      />
                    )}
                  </li>
                ));
            })()}
          </ol>
        )}
        {rounds.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {(["portes", "plakoto", "fevga"] as const)
              .map((g) => `${t.lang === "el" ? GAME_GREEK[g] : GAME_LABELS[g]} ${rounds.filter((r) => r.gameType === g).length}`)
              .join(" · ")}
            {" · "}{t("Gammons")} {rounds.filter((r) => r.points === 2).length}
            {" · "}{t("Backgammons")} {rounds.filter((r) => r.points === 3).length}
          </p>
        )}
      </section>}

      {tools && (
        <AdminMatchPanel
          match={{
            id: m.id,
            status: m.status,
            targetScore: m.targetScore,
            startedAt: toLocalInput(m.startedAt),
            endedAt: toLocalInput(m.endedAt),
            durationSeconds: m.durationSeconds,
            roundsPlayed: m.roundsPlayed,
          }}
          players={players}
        />
      )}
    </div>
  );
}
