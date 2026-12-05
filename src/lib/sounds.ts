// The table's sounds, synthesised with Web Audio: no sound files to ship or
// license. Dice rattle on the board, checkers clack as they are borne off,
// one slides back on an undo, and the wooden box shuts when a match ends.
// Every player takes an optional delay in seconds, so sounds can follow on.

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  // Phones start the context suspended until a tap; we are always called from one.
  if (ctx.state === "suspended") void ctx.resume();
  if (!noise) {
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function hit(ac: AudioContext, out: AudioNode, at: number, level: number) {
  // Clatter: noise through a band-pass filter.
  const src = ac.createBufferSource();
  src.buffer = noise;
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = rand(1800, 4200);
  band.Q.value = rand(1.2, 2.5);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + rand(0.025, 0.045));
  src.connect(band).connect(g).connect(out);
  src.start(at);
  src.stop(at + 0.06);

  // Knock: a quickly fading low tone, the board answering.
  const osc = ac.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(rand(550, 1100), at);
  osc.frequency.exponentialRampToValueAtTime(rand(250, 400), at + 0.03);
  const k = ac.createGain();
  k.gain.setValueAtTime(level * 0.6, at);
  k.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
  osc.connect(k).connect(out);
  osc.start(at);
  osc.stop(at + 0.05);
}

function output(ac: AudioContext, volume: number) {
  const master = ac.createGain();
  master.gain.value = volume;
  master.connect(ac.destination);
  return master;
}

// ---------------------------------------------------------------- dice

/** Rolls `dice` dice. Each die is a run of bounces that get quicker and quieter. */
export function playDice(dice = 2, delay = 0) {
  if (!soundEnabled()) return;
  const ac = audio();
  if (!ac) return;
  const master = output(ac, 0.55);

  const start = ac.currentTime + 0.01 + delay;
  for (let d = 0; d < dice; d++) {
    let t = start + rand(0, 0.05);
    let gap = rand(0.07, 0.11);
    let level = rand(0.7, 1);
    const bounces = Math.round(rand(5, 8));
    for (let b = 0; b < bounces; b++) {
      hit(ac, master, t, level);
      t += gap;
      gap *= rand(0.62, 0.8);
      level *= rand(0.6, 0.78);
    }
  }
}

// ---------------------------------------------------------------- checkers

/** One checker landing on another: a hard click with a short ringing body. */
function clack(ac: AudioContext, out: AudioNode, at: number, level: number) {
  const src = ac.createBufferSource();
  src.buffer = noise;
  const high = ac.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = rand(2200, 3200);
  const g = ac.createGain();
  g.gain.setValueAtTime(level, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.012);
  src.connect(high).connect(g).connect(out);
  src.start(at);
  src.stop(at + 0.03);

  // The disc's ring: two partials a little apart, gone within a tenth of a second.
  const base = rand(1500, 1900);
  for (const [ratio, gain, length] of [[1, 0.35, 0.07], [2.27, 0.18, 0.04]] as const) {
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.value = base * ratio;
    const r = ac.createGain();
    r.gain.setValueAtTime(level * gain, at);
    r.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(r).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.01);
  }

  // The board under it.
  const body = ac.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(rand(320, 420), at);
  body.frequency.exponentialRampToValueAtTime(180, at + 0.04);
  const b = ac.createGain();
  b.gain.setValueAtTime(level * 0.5, at);
  b.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  body.connect(b).connect(out);
  body.start(at);
  body.stop(at + 0.06);
}

/** `count` checkers stacked one after another, as when bearing off. */
export function playCheckers(count = 1, delay = 0) {
  if (!soundEnabled()) return;
  const ac = audio();
  if (!ac) return;
  const master = output(ac, 0.5);
  let t = ac.currentTime + 0.01 + delay;
  for (let i = 0; i < count; i++) {
    clack(ac, master, t, rand(0.75, 1));
    t += rand(0.085, 0.13);
  }
}

/** How long `count` checkers take, so a following sound can wait for them. */
export const checkersLength = (count: number) => count * 0.11;

/** A checker pushed back across the felt, then set down: for undo. */
export function playSlide(delay = 0) {
  if (!soundEnabled()) return;
  const ac = audio();
  if (!ac) return;
  const master = output(ac, 0.5);
  const at = ac.currentTime + 0.01 + delay;
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 0.9;
  band.frequency.setValueAtTime(700, at);
  band.frequency.linearRampToValueAtTime(1300, at + 0.2);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(0.35, at + 0.06);
  g.gain.linearRampToValueAtTime(0.0001, at + 0.22);
  src.connect(band).connect(g).connect(master);
  src.start(at);
  src.stop(at + 0.25);
  clack(ac, master, at + 0.24, 0.6);
}

// ---------------------------------------------------------------- the box

/** The two wooden halves of the board shutting, then the latch: a match is over. */
export function playBoxClose(delay = 0) {
  if (!soundEnabled()) return;
  const ac = audio();
  if (!ac) return;
  const master = output(ac, 0.7);
  const at = ac.currentTime + 0.01 + delay;

  const thump = ac.createOscillator();
  thump.type = "sine";
  thump.frequency.setValueAtTime(110, at);
  thump.frequency.exponentialRampToValueAtTime(48, at + 0.25);
  const tg = ac.createGain();
  tg.gain.setValueAtTime(0.0001, at);
  tg.gain.linearRampToValueAtTime(1, at + 0.006);
  tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
  thump.connect(tg).connect(master);
  thump.start(at);
  thump.stop(at + 0.35);

  const src = ac.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const low = ac.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 900;
  const ng = ac.createGain();
  ng.gain.setValueAtTime(0.6, at);
  ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
  src.connect(low).connect(ng).connect(master);
  src.start(at);
  src.stop(at + 0.15);

  // The checkers inside settle, then the brass latch.
  for (let i = 0; i < 4; i++) clack(ac, master, at + 0.05 + rand(0, 0.12), rand(0.15, 0.3));
  clack(ac, master, at + 0.32, 0.45);
  clack(ac, master, at + 0.36, 0.3);
}

// ---------------------------------------------------------------- on/off preference

const KEY = "tavli-sound";
const listeners = new Set<() => void>();

export function soundEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Private mode: the toggle just won't stick.
  }
  listeners.forEach((l) => l());
}

export function subscribeSound(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
