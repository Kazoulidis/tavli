"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireAction } from "@/lib/auth";
import { attempt, int, optionalInt, str, UserError, type ActionResult } from "@/lib/action-result";
import { rebuildAllStats } from "@/lib/match-service";
import { auditMatch, auditPastMatch, auditRound } from "@/lib/admin-history";
import {
  assertPlayer,
  findOrCreatePlayer,
  opAddPastMatch,
  opAddRound,
  opCreateMatch,
  opDeleteMatch,
  opDeleteRound,
  opExtendMatch,
  opFinishMatch,
  opLogRound,
  opRematch,
  opReopenMatch,
  opResumeMatch,
  opSetNextGame,
  opSetPaused,
  opUndoLastRound,
  opUpdateMatch,
  opUpdateRound,
  type Tx,
} from "@/lib/match-ops";

// Thin wrappers: permission check, form parsing and page refresh. The rules
// themselves live in lib/match-ops.ts, shared with the Android app's sync.

function refresh(matchId?: number) {
  revalidatePath("/", "layout");
  if (matchId) revalidatePath(`/matches/${matchId}`);
}

/** Resolves a player picker value: an existing id, or "new" plus a name. */
function resolvePlayer(tx: Tx, idValue: string, newName: string) {
  if (idValue === "new") return findOrCreatePlayer(tx, newName);
  return assertPlayer(tx, int(idValue, "Player"));
}

function parseLocal(value: FormDataEntryValue | null, label: string) {
  const s = str(value);
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new UserError(`${label} is not a valid date.`);
  return d;
}

// ---------------------------------------------------------------- live match

export async function createMatch(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  let matchId = 0;
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    const targetScore = optionalInt(formData.get("targetScore"), "Target score");
    matchId = getDb().transaction((tx) =>
      opCreateMatch(
        tx,
        viewer,
        {
          player1Id: resolvePlayer(tx, str(formData.get("player1Id")), str(formData.get("player1Name"))),
          player2Id: resolvePlayer(tx, str(formData.get("player2Id")), str(formData.get("player2Name"))),
          targetScore,
          gameType: formData.get("gameType"),
        },
        Date.now(),
      ),
    );
  });
  if (result.error) return result;
  refresh();
  redirect(`/matches/${matchId}`);
}

/** Starts the same match again and opens it. */
export async function rematch(matchId: number): Promise<ActionResult> {
  let next = 0;
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    next = getDb().transaction((tx) => opRematch(tx, viewer, matchId, Date.now()));
  });
  if (result.error) return result;
  refresh();
  redirect(`/matches/${next}`);
}

export async function logRound(input: {
  matchId: number;
  winnerId: number;
  points: number;
  gameType: string;
  /** Rounds the client saw; guards against double taps and two scorekeepers. */
  expectedRounds: number;
}): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("player");
    getDb().transaction((tx) => opLogRound(tx, input, Date.now()));
  });
  refresh(input.matchId);
  return result;
}

export async function setPaused(matchId: number, paused: boolean): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("player");
    getDb().transaction((tx) => opSetPaused(tx, matchId, paused, Date.now()));
  });
  refresh(matchId);
  return result;
}

export async function setNextGame(matchId: number, game: string): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("player");
    opSetNextGame(getDb(), matchId, game);
  });
  refresh(matchId);
  return result;
}

export async function finishMatch(matchId: number): Promise<ActionResult> {
  let discarded = false;
  const result = await attempt(async () => {
    await requireAction("player");
    discarded = getDb().transaction((tx) => opFinishMatch(tx, matchId, Date.now()));
  });
  if (result.error) return result;
  refresh(matchId);
  if (discarded) redirect("/matches");
  return result;
}

export async function undoLastRound(matchId: number, expectedRounds: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    getDb().transaction((tx) => opUndoLastRound(tx, viewer, matchId, expectedRounds, Date.now()));
  });
  refresh(matchId);
  return result;
}

export async function resumeMatch(matchId: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    getDb().transaction((tx) => opResumeMatch(tx, viewer, matchId, Date.now()));
  });
  refresh(matchId);
  return result;
}

export async function extendMatch(matchId: number, newTarget: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    getDb().transaction((tx) => opExtendMatch(tx, viewer, matchId, newTarget, Date.now()));
  });
  refresh(matchId);
  return result;
}

// ---------------------------------------------------------------- round corrections

export async function updateRound(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  let matchId = 0;
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    // Durations are an admin-only correction; players' forms do not send them.
    const hasDuration = formData.has("minutes");
    const minutes = optionalInt(formData.get("minutes"), "Minutes") ?? 0;
    const seconds = optionalInt(formData.get("seconds"), "Seconds") ?? 0;
    if (hasDuration && (minutes < 0 || seconds < 0 || seconds > 59)) throw new UserError("Check the round duration.");
    const roundId = int(formData.get("roundId"), "Round");
    matchId = getDb().transaction((tx) =>
      auditRound(tx, viewer, roundId, "Edited round", () =>
        opUpdateRound(tx, viewer, {
          roundId,
          winnerId: int(formData.get("winnerId"), "Winner"),
          points: formData.get("points"),
          gameType: formData.get("gameType"),
          durationSeconds: hasDuration ? minutes * 60 + seconds : null,
        }),
      ),
    );
  });
  refresh(matchId);
  return result;
}

export async function deleteRound(roundId: number): Promise<ActionResult> {
  let matchId = 0;
  const result = await attempt(async () => {
    const viewer = await requireAction("player");
    matchId = getDb().transaction((tx) => auditRound(tx, viewer, roundId, "Deleted round", () => opDeleteRound(tx, viewer, roundId)));
  });
  refresh(matchId);
  return result;
}

// ---------------------------------------------------------------- admin overrides

export async function adminAddRound(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  let matchId = 0;
  const result = await attempt(async () => {
    matchId = int(formData.get("matchId"), "Match");
    const viewer = await requireAction("admin");
    const minutes = optionalInt(formData.get("minutes"), "Minutes") ?? 0;
    const seconds = optionalInt(formData.get("seconds"), "Seconds") ?? 0;
    getDb().transaction((tx) =>
      auditMatch(tx, viewer, matchId, "Added a missed round", () => opAddRound(
        tx,
        {
          matchId,
          position: optionalInt(formData.get("position"), "Round number"),
          winnerId: int(formData.get("winnerId"), "Winner"),
          points: formData.get("points"),
          gameType: formData.get("gameType"),
          durationSeconds: minutes * 60 + seconds,
        },
        Date.now(),
      )),
    );
  });
  refresh(matchId);
  return result;
}

export async function adminUpdateMatch(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  let matchId = 0;
  const result = await attempt(async () => {
    matchId = int(formData.get("matchId"), "Match");
    const viewer = await requireAction("admin");
    const startedAt = parseLocal(formData.get("startedAt"), "Start time");
    if (!startedAt) throw new UserError("Start time is required.");
    const hours = optionalInt(formData.get("hours"), "Hours") ?? 0;
    const minutes = optionalInt(formData.get("minutes"), "Minutes") ?? 0;
    const seconds = optionalInt(formData.get("seconds"), "Seconds") ?? 0;
    const endedAt = parseLocal(formData.get("endedAt"), "End time");
    const targetScore = optionalInt(formData.get("targetScore"), "Target score");
    getDb().transaction((tx) =>
      auditMatch(tx, viewer, matchId, "Changed match details", () =>
        opUpdateMatch(tx, { matchId, startedAt, endedAt, durationSeconds: hours * 3600 + minutes * 60 + seconds, targetScore }),
      ),
    );
  });
  refresh(matchId);
  return result;
}

export async function adminDeleteMatch(matchId: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    getDb().transaction((tx) => auditMatch(tx, viewer, matchId, "Deleted match", () => opDeleteMatch(tx, matchId)));
  });
  if (result.error) return result;
  refresh();
  redirect("/matches");
}

export async function adminReopenMatch(matchId: number): Promise<ActionResult> {
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    getDb().transaction((tx) => auditMatch(tx, viewer, matchId, "Re-opened match", () => opReopenMatch(tx, matchId, Date.now())));
  });
  refresh(matchId);
  return result;
}

export async function adminRebuildStats(): Promise<ActionResult> {
  const result = await attempt(async () => {
    await requireAction("admin");
    rebuildAllStats();
  });
  refresh();
  return result;
}

// ---------------------------------------------------------------- past matches

export type PastMatchInput = {
  player1Id: string;
  player1Name: string;
  player2Id: string;
  player2Name: string;
  targetScore: number | null;
  /** datetime-local value, read in the server's timezone. */
  startedAt: string;
  /** Optional; defaults to the start plus the summed round durations. */
  endedAt: string;
  rounds: { winner: 1 | 2; points: number; gameType: string; durationSeconds: number }[];
};

export async function adminAddPastMatch(input: PastMatchInput): Promise<ActionResult> {
  let matchId = 0;
  const result = await attempt(async () => {
    const viewer = await requireAction("admin");
    const startedAt = parseLocal(input.startedAt, "Start time");
    if (!startedAt) throw new UserError("Start time is required.");
    const endedAt = parseLocal(input.endedAt, "End time");
    matchId = getDb().transaction((tx) =>
      auditPastMatch(tx, viewer, () =>
        opAddPastMatch(
          tx,
          viewer,
          {
            player1Id: resolvePlayer(tx, input.player1Id, input.player1Name.trim()),
            player2Id: resolvePlayer(tx, input.player2Id, input.player2Name.trim()),
            targetScore: input.targetScore,
            startedAt,
            endedAt,
            rounds: input.rounds,
          },
          Date.now(),
        ),
      ),
    );
  });
  if (result.error) return result;
  refresh(matchId);
  redirect(`/matches/${matchId}`);
}
