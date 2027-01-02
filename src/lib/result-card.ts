import type { GameType } from "./constants.ts";

/**
 * The picture of a finished match that people send each other. Drawn in the browser, so it has the phone's own
 * Greek letters and the server needs no picture library. The Android app draws the same one (ui/ResultCard.kt).
 */

export type ResultCard = {
  players: { name: string; score: number; won: boolean; photo: string | null; rating: string | null }[];
  /** Who won each round (0 or 1), for how many points. */
  rounds: { side: 0 | 1; points: number }[];
  /** Small text under the rounds, one line each. */
  lines: string[];
  date: string;
  winner: string;
};

export type GameCount = Record<GameType, number>;

const SIZE = 1080;
const C = { bg: "#f5f0e6", card: "#fffdf8", ink: "#2a2118", muted: "#74685a", line: "#e2d7c3", felt: "#1f6b4f", wood: "#8a5a2b", cream: "#f3e3cf" };
const SIDE = [C.felt, C.wood];

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** A photo that is missing or does not load is drawn as initials. */
const load = (src: string | null) =>
  new Promise<HTMLImageElement | null>((done) => {
    if (!src) return done(null);
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });

/** How the rounds are laid out: at most 12 in a row, in rows of equal length. */
export function roundRows(n: number) {
  const rows = Math.ceil(n / 12);
  return { rows, perRow: rows ? Math.ceil(n / rows) : 0 };
}

export async function drawResult(card: ResultCard, font: string): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d");
  if (!g) return null;
  const photos = await Promise.all(card.players.map((p) => load(p.photo)));

  const text = (s: string, x: number, y: number, size: number, color: string, weight = 400, width = 460, align: CanvasTextAlign = "center") => {
    // Long names shrink to fit rather than run into each other.
    let px = size;
    do g.font = `${weight} ${px}px ${font}`;
    while (g.measureText(s).width > width && (px -= 2) > 14);
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(s, x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  };

  g.fillStyle = C.bg;
  g.fillRect(0, 0, SIZE, SIZE);
  g.fillStyle = C.felt;
  g.fillRect(0, 0, SIZE, 130);
  // Board points over two checkers, as in the logo.
  g.strokeStyle = C.cream;
  g.lineWidth = 5;
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  for (const x of [48, 76, 104]) {
    g.moveTo(x, 34);
    g.lineTo(x + 11, 66);
    g.lineTo(x + 22, 34);
  }
  g.stroke();
  for (const [x, color] of [[67, "#ffffff"], [107, C.ink]] as const) {
    g.beginPath();
    g.arc(x, 89, 11, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 3;
    g.stroke();
  }
  text("Tavli Score", 150, 80, 44, "#ffffff", 700, 400, "left");
  text(card.date, SIZE - 48, 78, 32, C.cream, 400, 460, "right");

  box(40, 170, SIZE - 80, 560, 36, C.card);
  card.players.forEach((p, i) => {
    const x = i === 0 ? 290 : 790, y = 300, r = 82;
    g.beginPath();
    g.arc(x, y, r + 10, 0, Math.PI * 2);
    g.fillStyle = SIDE[i];
    g.fill();
    g.save();
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.clip();
    const photo = photos[i];
    if (photo) {
      const side = Math.min(photo.naturalWidth, photo.naturalHeight);
      g.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, x - r, y - r, r * 2, r * 2);
    }
    g.restore();
    if (!photo) text(initials(p.name), x, y + 24, 68, "#ffffff", 700, 140);
    text(p.name, x, 448, 46, C.ink, p.won ? 800 : 500, 430);
    text(String(p.score), x, 620, 190, p.won ? C.ink : C.muted, 800);
    if (p.rating) text(p.rating, x, 680, 32, C.muted, 400, 430);
    if (p.won) {
      g.font = `700 28px ${font}`;
      const w = g.measureText(card.winner).width + 44;
      box(x - w / 2 - 5, 345, w + 10, 52, 26, C.card);
      box(x - w / 2, 350, w, 42, 21, SIDE[i]);
      text(card.winner, x, 381, 28, "#ffffff", 700);
    }
  });
  text("–", SIZE / 2, 600, 110, C.muted, 400);

  // Every round in order, in its winner's colour.
  const { rows, perRow } = roundRows(card.rounds.length);
  const gap = 10, rowH = Math.min(70, (190 - gap * (rows - 1)) / Math.max(1, rows));
  const cell = Math.min(110, (SIZE - 80 - gap * (perRow - 1)) / Math.max(1, perRow));
  const top = 765 + (190 - rows * rowH - (rows - 1) * gap) / 2;
  card.rounds.forEach((r, i) => {
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, card.rounds.length - row * perRow);
    const x = (SIZE - inRow * cell - (inRow - 1) * gap) / 2 + (i % perRow) * (cell + gap), y = top + row * (rowH + gap);
    box(x, y, cell, rowH, Math.min(16, rowH / 3), SIDE[r.side]);
    if (rowH >= 16) text(`+${r.points}`, x + cell / 2, y + rowH / 2 + Math.min(34, rowH * 0.6) * 0.36, Math.min(34, rowH * 0.6), "#ffffff", 700, cell);
  });

  card.lines.forEach((line, i) => text(line, SIZE / 2, 1000 + i * 46, i === 0 ? 34 : 30, i === 0 ? C.ink : C.muted, i === 0 ? 600 : 400, SIZE - 80));
  return new Promise((done) => canvas.toBlob(done, "image/png"));
}
