import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { canPlay, getT, requirePage } from "@/lib/auth";
import { questionOf } from "@/lib/questions";
import { getMatch } from "@/lib/stats";
import { matchElapsedMs, serverNow } from "@/lib/timer";
import { REMATCH_WINDOW_MS, UNDO_WINDOW_MS } from "@/lib/constants";
import { liveMatchOf } from "../live-match";
import { TableMode } from "./table-mode";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Table mode") };
}

/** The match for a phone lying next to the board: one big half for each player. */
export default async function TablePage({ params }: PageProps<"/matches/[id]/table">) {
  const viewer = await requirePage("guest");
  const id = Number((await params).id);
  const data = Number.isInteger(id) ? getMatch(id) : null;
  if (!data) notFound();
  const { match: m, rounds } = data;
  const question = questionOf(m, rounds);
  if (question?.kind === "join") redirect(`/matches/${m.id}`);
  const now = serverNow();
  const over = m.status !== "active";
  const match = liveMatchOf(m, rounds);
  const since = m.endedAt ? now - m.endedAt.getTime() : Infinity;
  return (
    <TableMode
      match={match}
      serverNow={now}
      canPlay={canPlay(viewer)}
      viewerId={viewer.id}
      waitingFor={question && !question.closed ? question.ask.map((p) => p.name).join(", ") : null}
      over={over ? { winnerId: m.winnerId, ms: matchElapsedMs(match.timer, now), undo: since < UNDO_WINDOW_MS, rematch: since < REMATCH_WINDOW_MS } : null}
    />
  );
}
