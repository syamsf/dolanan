import type { Desk } from '../../../core/audio.ts';
import type { GameEvent, SoundCue } from '../../../core/game.ts';
import { clamp } from '../../../core/render/ease.ts';

const own = (play: (d: Desk) => void): SoundCue => ({ own: play });

/** A tap is short, high and quiet; a hard one is low, long and loud, with a slap of leather on top. Small speakers play nothing below some 200 Hz, so the weight of it is heard above that too. */
function blow(d: Desk, k: number): void {
  const loud = 0.12 + 2.1 * k ** 1.6;
  d.tone(190 - 70 * k, 90 - 48 * k, 0.09 + 0.22 * k, loud);
  d.tone(430 - 130 * k, 170 - 70 * k, 0.06 + 0.1 * k, loud * 0.7, 0, 'triangle');
  d.noise(0.05 + 0.05 * k, 620 + 300 * k, loud * 1.3, 0.8);
  if (k > 0.5) { d.noise(0.03, 2100, 1.5 * k, 0.9); d.noise(0.1 + 0.16 * k, 330, 1.7 * k, 0.6, 0.01); }
}
/** Glove on glove: dull, whatever is behind it. */
function pad(d: Desk, k: number): void {
  d.tone(300, 150, 0.08, 0.16 + 0.5 * k, 0, 'triangle');
  d.noise(0.08, 480, 0.4 + 1.1 * k, 0.9);
}
/** The air round a glove; and boxers breathe out sharply as they hit hard. */
function swing(d: Desk, k: number): void {
  d.noise(0.16 + 0.05 * k, 600, 0.16 + 0.5 * k, 1.1, 0, 1500 + 1100 * k, 0.05);
  if (k > 0.45) d.noise(0.13, 3400, 0.28 * k, 1.4, 0.01, 2500, 0.02);
}
/** A ring's bell: a clear stroke, whose high notes die first. */
function bell(d: Desk, strokes: number): void {
  for (let i = 0; i < strokes; i++) {
    const late = i * 0.34;
    for (const [m, long, loud] of [[1, 1.7, 0.15], [2.01, 1.1, 0.1], [2.83, 0.7, 0.07], [4.1, 0.3, 0.05]] as const) d.tone(830 * m, 829 * m, long, loud, late);
    d.noise(0.02, 4200, 0.25, 1, late);
  }
}
/** The ropes give, hum low, and the turnbuckles rattle. */
function rope(d: Desk, k: number): void {
  for (const [f, late] of [[98, 0], [147, 0.012], [220, 0.02]] as const) d.tone(f * 1.12, f, 0.5, 0.1 + 0.14 * k, late, 'triangle');
  d.noise(0.12, 420, 0.4 + 0.5 * k, 1.2, 0, 260);
  for (const late of [0.05, 0.11, 0.2]) d.tone(1900 - late * 1500, 1880 - late * 1500, 0.06, 0.05 + 0.05 * k, late, 'triangle');
}
/** A body comes down on the boards, `fast` m/s. */
function fall(d: Desk, fast: number): void {
  const k = clamp(fast / 4, 0.2, 1);
  d.tone(125, 42, 0.24 + 0.12 * k, 1.7 * k);
  d.noise(0.22, 240, 2.4 * k, 0.6);
  d.noise(0.1, 560, 1.2 * k, 0.8);
}
/** A boot on the canvas. */
const step = (d: Desk, k: number): void => { d.noise(0.07, 340, 0.9 + 0.8 * k, 0.9); d.noise(0.05, 1900, 0.14 + 0.2 * k, 3, 0.008); };

/** Many people at once: they draw in their breath and say "ooh". */
function ooh(d: Desk, k: number): void {
  const sec = 0.7 + 0.5 * k;
  d.noise(sec, 620, 0.55 * k, 1.3, 0.06, 430, 0.14);
  d.noise(sec * 0.8, 1050, 0.2 * k, 1.8, 0.06, 800, 0.14);
  for (const [f, late] of [[196, 0.1], [233, 0.14], [262, 0.12], [311, 0.16]] as const) d.tone(f, f * 0.8, sec, 0.02 * k, late, 'triangle');
}
/** ... and they all shout. */
function roar(d: Desk, sec: number, k: number): void {
  d.noise(sec, 820, 1.1 * k, 0.5, 0, 1150, 0.25);
  d.noise(sec * 0.85, 1900, 0.45 * k, 0.8, 0.08, 1500, 0.35);
  d.noise(sec * 0.7, 480, 0.7 * k, 0.9, 0.12, 620, 0.4);
}
/** Hands, each at its own moment: never the same twice, and nothing in the match hangs on it. */
function claps(d: Desk, n: number, sec: number, k: number): void {
  for (let i = 0; i < n; i++) d.noise(0.03 + Math.random() * 0.02, 1100 + Math.random() * 1100, (0.12 + Math.random() * 0.22) * k, 1.6, 0.08 + Math.random() * sec);
}
/** What is heard at each number of the count: a knock on the boards, a heart, and people who clap along, more of them each time. */
function count(d: Desk, n: number): void {
  const k = clamp(n / 8, 0, 1);
  d.tone(520, 430, 0.08, 0.28, 0, 'triangle');
  d.noise(0.05, 900, 0.7, 1.5);
  d.tone(88, 50, 0.16, 0.16 + 0.24 * k, 0.05);
  d.tone(80, 46, 0.18, 0.12 + 0.2 * k, 0.26);
  claps(d, 4 + 2 * n, 0.07, 0.4 + 0.5 * k);
}
/** Their head spins. */
function dizzy(d: Desk): void {
  for (let i = 0; i < 4; i++) d.tone(i % 2 ? 540 : 720, i % 2 ? 720 : 540, 0.17, 0.1, i * 0.15);
  ooh(d, 0.8);
}

interface Heard { power?: number; counter?: boolean; hard?: number; n?: number }
const SOUNDS: Readonly<Record<string, (d: Desk, e: Heard, k: number) => void>> = {
  blow: (d, { counter }, k) => { blow(d, k); if (k > 0.6 || counter) { ooh(d, k); claps(d, 14, 0.5, k); } },
  pad: (d, _, k) => pad(d, k),
  swish: (d, _, k) => swing(d, k),
  past: (d) => { d.noise(0.24, 700, 0.6, 1.1, 0, 2300, 0.07); ooh(d, 0.5); },
  warn: (d) => { for (const late of [0, 0.12]) d.tone(740, 700, 0.07, 0.12, late, 'triangle'); },
  rope: (d, { hard = 0.5 }) => rope(d, hard),
  dizzy,
  bell: (d, { n = 1 }) => bell(d, n),
  tick: (d, { n = 1 }) => count(d, n),
  down: (d) => { roar(d, 2.6, 0.9); },
  up: (d) => { roar(d, 1.3, 0.55); claps(d, 30, 1.1, 1); },
  won: (d) => { roar(d, 3.4, 1); claps(d, 70, 2.8, 1.1); },
};
export function soundOf(e: GameEvent): SoundCue | null {
  if (e.type !== 'fx') return null;
  const play = SOUNDS[e.name], data = (e.data ?? {}) as Heard;
  return play ? own((d) => play(d, data, clamp(data.power ?? 0.5, 0, 1))) : null;
}
/** What only the picture knows: when a body meets the floor, and a boot the canvas. */
export const thud = (fast: number): SoundCue => own((d) => fall(d, fast));
export const boot = (k: number): SoundCue => own((d) => step(d, k));
