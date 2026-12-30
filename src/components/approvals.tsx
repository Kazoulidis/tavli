"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { answerWaiting, cancelWaiting } from "@/app/actions/matches";
import { GAME_GREEK, GAME_LABELS } from "@/lib/format";
import type { T } from "@/lib/i18n";
import type { Question } from "@/lib/questions";
import { useT } from "./i18n";

const POLL_MS = 5_000;

/** The change itself, in a few words: "+2 for Maria P.". */
function changeOf(t: T, q: Question) {
  switch (q.kind) {
    case "join":
      return t("{0} vs {1}", ...q.players);
    case "finish":
      return t("Final score {0}–{1}", ...q.score);
    case "round":
      return t("+{0} for {1}", q.points, q.winner);
    case "undo":
      return t("take back +{0} from {1}", q.points, q.winner);
    case "edit":
      return t("round {0}: +{1} for {2}", q.round, q.points, q.winner);
  }
}

/** What someone is asked, as a question. */
function titleOf(t: T, q: Question) {
  switch (q.kind) {
    case "join":
      return t("{0} wants to add you to a match", q.by ?? "?");
    case "finish":
      return t("Is this the final score?");
    case "round":
      return t("+{0} for {1}?", q.points, q.winner);
    case "undo":
      return t("Take back +{0} from {1}?", q.points, q.winner);
    case "edit":
      return t("Change round {0} to +{1} for {2}?", q.round, q.points, q.winner);
  }
}

/** The score as it is, or as it would become, between the two names. */
function Score({ q }: { q: Question }) {
  const [a, b] = q.after ?? q.score;
  return (
    <div className="my-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-center">
      <span className="truncate font-semibold">{q.players[0]}</span>
      <span className="text-2xl font-black tabular-nums">{a}–{b}</span>
      <span className="truncate font-semibold">{q.players[1]}</span>
    </div>
  );
}

function Details({ q }: { q: Question }) {
  const t = useT();
  const game = q.game && (t.lang === "el" ? GAME_GREEK : GAME_LABELS)[q.game];
  const lines = [
    q.kind === "join" ? (q.target ? t("First to {0} wins.", q.target) : t("Open match.")) : null,
    q.kind === "round" ? `${t("Round {0}", q.round)} · ${game}` : null,
    q.was ? t("Now: +{0} for {1}", q.was.points, q.was.winner) : null,
    q.kind === "round" && q.final ? t("This is the last point: it also settles the final score.") : null,
    q.kind === "finish" && !q.by ? t("The match was left open for an hour, so it ended by itself.") : null,
    q.by && q.kind !== "join" ? t("Entered by {0}", q.by) : null,
  ].filter(Boolean);
  return (
    <>
      {q.kind === "join" ? <p className="my-2 font-semibold">{t("{0} vs {1}", ...q.players)}</p> : <Score q={q} />}
      <div className="space-y-0.5 text-sm text-muted">
        {lines.map((line) => <p key={line}>{line}</p>)}
      </div>
    </>
  );
}

/** Runs an answer, then shows what it changed. */
function useAnswer(q: Question, done?: () => void) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string; removed?: boolean }>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.error) setError(res.error);
      else done?.();
      // A match nobody joined is gone, and so is its page.
      if (res.removed && window.location.pathname === `/matches/${q.matchId}`) router.push("/");
      else router.refresh();
    });
  return {
    pending,
    error,
    answer: (approve: boolean, asAdmin = false) => run(() => answerWaiting({ matchId: q.matchId, waitingId: q.id, approve, asAdmin })),
    cancel: () => run(() => cancelWaiting(q.matchId, q.id)),
  };
}

const ErrorLine = ({ text }: { text: string | null }) => {
  const t = useT();
  return text ? <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{t(text)}</p> : null;
};

function closedText(t: T, q: Question) {
  return q.refusedBy ? t("{0} did not approve: {1}", q.refusedBy, changeOf(t, q)) : t("Nobody answered in time: {0}", changeOf(t, q));
}

/** On the match page: what it waits for, and the buttons for whoever may do something about it. */
export function WaitingCard({ q, viewerId, tools, canPlay }: { q: Question; viewerId: number | null; tools: boolean; canPlay: boolean }) {
  const t = useT();
  const router = useRouter();
  const { pending, error, answer, cancel } = useAnswer(q);
  const mine = viewerId !== null && q.byId === viewerId;
  const asked = q.ask.some((p) => p.id === viewerId);
  const open = !q.closed;

  // Whoever waits wants to see the answer soon after it is given.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 3_000);
    return () => clearInterval(timer);
  }, [open, router]);

  if (q.closed) {
    if (!mine) return null;
    return (
      <div className="card border-danger/40 bg-danger-soft p-3 text-sm">
        <div className="flex items-center justify-between gap-3">
          <b className="min-w-0">{closedText(t, q)}</b>
          <button className="btn-secondary shrink-0" disabled={pending} onClick={cancel}>{t("OK")}</button>
        </div>
        <ErrorLine text={error} />
      </div>
    );
  }
  return (
    <div className="card border-wood/50 bg-wood-soft p-3 text-sm">
      {asked ? (
        <>
          <b className="text-base">{titleOf(t, q)}</b>
          <Details q={q} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn-secondary" disabled={pending} onClick={() => answer(false)}>{t("Refuse")}</button>
            <button className="btn-primary" disabled={pending} onClick={() => answer(true)}>{t("Approve")}</button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <b className="text-wood">{t("Waiting for {0}", q.ask.map((p) => p.name).join(", "))}</b>
            <div>{changeOf(t, q)}</div>
          </div>
          {mine && canPlay && (
            <button className="btn-secondary shrink-0" disabled={pending} onClick={cancel}>{t("Cancel")}</button>
          )}
        </div>
      )}
      {tools && !asked && (
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-wood/30 pt-3">
          <button className="btn-secondary" disabled={pending} onClick={() => answer(false, true)}>{t("Refuse for them")}</button>
          <button className="btn-secondary" disabled={pending} onClick={() => answer(true, true)}>{t("Approve for them")}</button>
        </div>
      )}
      <ErrorLine text={error} />
    </div>
  );
}

/** On every page: asks the signed-in person, wherever they are on the website. */
export function ApprovalPopup() {
  const [list, setList] = useState<Question[]>([]);
  // "Later", or just answered; the match page still shows it.
  const [seen, setSeen] = useState<string[]>([]);
  useEffect(() => {
    let over = false;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/waiting");
        if (res.ok && !over) setList(((await res.json()) as { questions: Question[] }).questions);
      } catch {} // no connection: again in a moment
    };
    look();
    const timer = setInterval(look, POLL_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      over = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  const key = (q: Question) => `${q.id}:${q.closed}`;
  const q = list.find((x) => !seen.includes(key(x)));
  return q ? <Popup key={key(q)} q={q} done={() => setSeen((s) => [...s, key(q)])} /> : null;
}

function Popup({ q, done }: { q: Question; done: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const here = usePathname() === `/matches/${q.matchId}`;
  const { pending, error, answer, cancel } = useAnswer(q, done);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={done}
      aria-labelledby="approval-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/50"
    >
      {q.closed ? (
        <>
          <h2 id="approval-title" className="text-lg font-bold">{t("Not approved")}</h2>
          <p className="mt-2">{closedText(t, q)}</p>
          <button className="btn-primary mt-4 w-full" disabled={pending} onClick={cancel}>{t("OK")}</button>
        </>
      ) : (
        <>
          <h2 id="approval-title" className="text-lg font-bold">{titleOf(t, q)}</h2>
          <Details q={q} />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="btn-secondary min-h-12" disabled={pending} onClick={() => answer(false)}>{t("Refuse")}</button>
            <button className="btn-primary min-h-12" disabled={pending} onClick={() => answer(true)}>{t("Approve")}</button>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm">
            {here ? <span /> : <Link href={`/matches/${q.matchId}`} className="font-semibold text-felt hover:underline" onClick={done}>{t("Open the match")}</Link>}
            <button className="min-h-10 px-2 font-semibold text-muted hover:text-ink" onClick={done}>{t("Later")}</button>
          </div>
        </>
      )}
      <ErrorLine text={error} />
    </dialog>
  );
}
