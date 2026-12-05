import Link from "next/link";
import type { MatchRow } from "@/lib/stats";
import { formatDate, formatDuration, plural } from "@/lib/format";
import { Empty, StatusBadge } from "./ui";

/** Responsive match history: a table on wide screens, cards on phones. */
export function MatchList({ matches, empty = "No matches yet." }: { matches: MatchRow[]; empty?: string }) {
  if (matches.length === 0) return <Empty>{empty}</Empty>;

  const winnerName = (m: MatchRow) =>
    m.status === "active" ? null : m.winnerId === m.player1Id ? m.player1Name : m.winnerId === m.player2Id ? m.player2Name : "Draw";

  return (
    <>
      <div className="card hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="th">Date</th>
              <th className="th">Match</th>
              <th className="th">Winner</th>
              <th className="th text-center">Score</th>
              <th className="th text-center">Diff</th>
              <th className="th text-center">Rounds</th>
              <th className="th text-right">Duration</th>
            </tr>
          </thead>
          <tbody>
            {matches.map((m) => (
              <tr key={m.id} className="group relative hover:bg-surface-2/60">
                <td className="td whitespace-nowrap text-muted">{formatDate(m.startedAt)}</td>
                <td className="td">
                  <Link href={`/matches/${m.id}`} className="after:absolute after:inset-0 group-hover:text-felt">
                    <Name m={m} id={m.player1Id} name={m.player1Name} /> <span className="font-normal text-muted">vs</span>{" "}
                    <Name m={m} id={m.player2Id} name={m.player2Name} />
                  </Link>
                </td>
                <td className="td">
                  {m.status === "active" ? <StatusBadge status="active" paused={!!m.pausedAt} /> : <span className={m.winnerId ? "font-bold" : "text-muted"}>{winnerName(m)}</span>}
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
                <span>{formatDate(m.startedAt)}</span>
                {m.status === "active" ? <StatusBadge status="active" paused={!!m.pausedAt} /> : <span>{formatDuration(m.durationSeconds)}</span>}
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
                {plural(m.roundsPlayed, "round")}{m.targetScore ? ` · first to ${m.targetScore}` : ""}
                {m.status === "completed" &&
                  ` · ${winnerName(m) === "Draw" ? "Draw" : `${winnerName(m)} won by ${Math.abs(m.player1Score - m.player2Score)}`}`}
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
