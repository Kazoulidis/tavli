"use client";

import Link from "next/link";
import type { MatchRow } from "@/lib/stats";
import { formatDuration } from "@/lib/format";
import { Empty, StatusBadge } from "./ui";
import { useT } from "./i18n";
import { openWaiting } from "@/lib/approvals";

/** Responsive match history: a table on wide screens, cards on phones. */
export function MatchList({ matches, empty = "No matches yet." }: { matches: MatchRow[]; empty?: string }) {
  const t = useT();
  if (matches.length === 0) return <Empty>{t(empty)}</Empty>;

  const winnerName = (m: MatchRow) =>
    m.status === "active" ? null : m.winnerId === m.player1Id ? m.player1Name : m.winnerId === m.player2Id ? m.player2Name : t("Draw");

  return (
    <>
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="th">{t("Date")}</th>
              <th className="th">{t("Match")}</th>
              <th className="th">{t("Winner")}</th>
              <th className="th text-center">{t("Score")}</th>
              <th className="th text-center">{t("Diff")}</th>
              <th className="th text-center">{t("Rounds")}</th>
              <th className="th text-right">{t("Duration")}</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => (
              <tr key={m.id} className="group relative hover:bg-surface-2/60">
                <td className="td whitespace-nowrap text-muted">{t.date(m.startedAt)}</td>
                <td className="td">
                  <Link href={`/matches/${m.id}`} className="after:absolute after:inset-0 group-hover:text-felt">
                    <Name m={m} id={m.player1Id} name={m.player1Name} /> <span className="font-normal text-muted">{t("vs")}</span>{" "}
                    <Name m={m} id={m.player2Id} name={m.player2Name} />
                  </Link>
                </td>
                <td className="td">
                  {m.status === "active" ? <StatusBadge status="active" paused={!!m.pausedAt} waiting={!!openWaiting(m)} /> : <span className={m.winnerId ? "font-bold" : "text-muted"}>{winnerName(m)}</span>}
                </td>
                <td className="td text-center font-bold tabular-nums">
                  {m.player1Score} – {m.player2Score}
                  {m.targetScore && <span className="ml-1 text-xs font-normal text-muted">/{m.targetScore}</span>}
                </td>
                <td className="td text-center font-semibold tabular-nums">{Math.abs(m.player1Score - m.player2Score)}</td>
                <td className="td text-center tabular-nums">{m.roundsPlayed}</td>
                <td className="td text-right tabular-nums">{m.status === "active" ? "…" : formatDuration(m.durationSeconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-2 md:hidden">
        {matches.map((m) => (
          <li key={m.id}>
            <Link href={`/matches/${m.id}`} className="card block p-4 active:bg-surface-2">
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span>{t.date(m.startedAt)}</span>
                {m.status === "active" ? <StatusBadge status="active" paused={!!m.pausedAt} waiting={!!openWaiting(m)} /> : <span>{formatDuration(m.durationSeconds)}</span>}
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate"><Name m={m} id={m.player1Id} name={m.player1Name} /></div>
                  <div className="truncate"><Name m={m} id={m.player2Id} name={m.player2Name} /></div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-bold">{m.player1Score}</div>
                  <div className="font-bold">{m.player2Score}</div>
                </div>
              </div>
              <div className="mt-2 text-xs text-muted">
                {t.plural(m.roundsPlayed, "round")}{m.targetScore ? ` · ${t("first to {0}", m.targetScore)}` : ""}
                {m.status === "completed" &&
                  ` · ${m.winnerId ? t("{0} won by {1}", winnerName(m), Math.abs(m.player1Score - m.player2Score)) : t("Draw")}`}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function Name({ m, id, name }: { m: MatchRow; id: number; name: string }) {
  const won = m.status === "completed" && m.winnerId === id;
  return <span className={won ? "font-bold text-ink" : "font-normal"}>{name}</span>;
}
