import type { Desk } from '../../core/audio.ts';
import type { GameEvent, SoundCue } from '../../core/game.ts';
import { FALLS, IN, pushes, TIMES, UNDER, type ShellView } from './match.ts';
import type { Job } from './moves.ts';
import { DAWN } from './run.ts';
import type { ItemKind, ShellKind, Sort } from './rules.ts';

const own = (play: (d: Desk) => void): SoundCue => ({ own: play });

/** Five notes to the octave, near a slendro, from this one up, Hz. */
const SCALE = [1, 1.149, 1.32, 1.516, 1.741] as const;
const LOWEST = 294;
/** Note `n` of the scale, struck like a bronze key. */
function note(d: Desk, n: number, loud = 0.22, late = 0, long = 1.1): void {
  const f = LOWEST * SCALE[((n % 5) + 5) % 5]! * 2 ** Math.floor(n / 5);
  d.tone(f, f * 0.998, long, loud, late);
  d.tone(f * 2.76, f * 2.75, long * 0.35, loud * 0.35, late);
  d.tone(f * 5.4, f * 5.4, long * 0.12, loud * 0.2, late);
}
function gong(d: Desk, loud: number): void {
  for (const [m, k] of [[1, 1], [1.51, 0.5], [2.02, 0.55], [2.74, 0.25]] as const) d.tone(78 * m, 76 * m, 3.4, loud * k);
}
function bang(d: Desk, heavy: boolean): void {
  d.noise(1.4, 210, heavy ? 2.6 : 2, 0.4, 0, 70);
  d.noise(0.16, 2800, 1, 0.5);
  d.tone(130, 28, 0.8, 1.1);
  d.noise(2.2, 500, 0.12, 0.3, 0.2, 180); // it rolls away
  d.tone(3300, 3250, 2.4, 0.018, 0.1); // ears ring
}
function click(d: Desk): void {
  d.noise(0.05, 3400, 0.9, 3);
  d.tone(950, 480, 0.05, 0.16);
}
function slide(d: Desk, open: boolean): void {
  d.noise(0.1, open ? 1300 : 900, 0.9, 1.8);
  d.noise(0.05, open ? 2600 : 1900, 0.5, 3, 0.06);
}
function heart(d: Desk): void {
  d.tone(62, 40, 0.16, 0.7);
  d.tone(56, 38, 0.18, 0.5, 0.22);
}
/** A shell against the table, a cup or another one, at `hard` m/s. */
function knock(d: Desk, hard: number): void {
  const loud = Math.min(0.16, hard * 0.045);
  d.tone(2300 + Math.random() * 900, 2000, 0.06, loud);
  d.noise(0.03, 1800, loud * 1.4, 2);
}
export const clack = (hard: number): SoundCue => own((d) => knock(d, hard));

/** The ratchet of handcuffs, and then the lock. */
function cuff(d: Desk): void {
  for (let i = 0; i < 5; i++) {
    d.noise(0.022, 3200 + i * 260, 0.6, 5, i * 0.026);
    d.tone(2100 + i * 130, 1900, 0.03, 0.05, i * 0.026);
  }
  d.noise(0.07, 2200, 0.9, 3, 0.15);
  d.tone(1500, 700, 0.09, 0.16, 0.15);
  d.tone(3900, 3860, 0.5, 0.03, 0.15);
}
/** A lamp takes fire. */
const flare = (d: Desk, late = 0): void => d.noise(0.4, 900, 0.3, 0.8, late, 2400);
/** A rag doll is squeezed. */
function squeak(d: Desk, late = 0, loud = 0.1): void {
  d.tone(900, 1350, 0.12, loud, late);
  d.tone(1350, 800, 0.14, loud * 0.8, late + 0.12);
}
/** A cloth is pulled over something. */
const rustle = (d: Desk): void => d.noise(0.3, 700, 0.3, 0.8, 0, 400);
/** What each thing sounds like when it does what it does. */
const USED: Partial<Record<ShellKind | ItemKind, (d: Desk, e: Data) => void>> = {
  magnifier: (d) => note(d, 6, 0.1),
  card: (d) => [3, 6].forEach((n, i) => note(d, n, 0.1, i * 0.12)),
  coin: (d) => {
    d.tone(2500, 2400, 0.5, 0.06);
    d.tone(5200, 5150, 0.35, 0.025);
  },
  cuffs: cuff,
  matches: (d, { lamps }) => (lamps > 0 ? flare(d) : d.noise(0.2, 2600, 0.12, 0.9, 0, 900)),
  remedy: (d, { lamps }) => {
    if (lamps < 0) return note(d, -6, 0.2);
    for (let i = 0; i < lamps; i++) flare(d, i * 0.18);
    note(d, 5, 0.12);
  },
  tea: (d) => d.tone(1900, 1850, 0.25, 0.06), // the glass is put down
  bell: (d) => {
    ding(d);
    ding(d, 0.22);
  },
  mirror: rustle,
  cracker: rustle,
  doll: (d) => squeak(d),
  // The gun opens, a shell goes round, and in again.
  driver: (d) => {
    slide(d, true);
    d.noise(0.03, 1800, 0.12, 2, 0.2);
    d.noise(0.05, 3400, 0.9, 3, 0.85);
    d.tone(950, 480, 0.05, 0.16, 0.85);
    d.noise(0.1, 900, 0.7, 1.8, 1.1);
  },
  shaker: (d) => {
    d.noise(0.1, 500, 0.5, 1.2, 0.4);
    d.tone(1900, 1850, 0.25, 0.06, 0.4);
  },
  spare: (d) => slide(d, false),
  oil: (d) => {
    d.noise(0.5, 1800, 0.35, 0.8, 0, 500);
    [3, 5, 6].forEach((n, i) => note(d, n, 0.16, 0.45 + i * 0.1));
  },
  // It rolls (the table knocks by itself), and then it lies.
  dice: (d, { n }) => note(d, n, 0.22, 1.35),
  bag: (d) => d.noise(0.3, 3200, 0.45, 0.8, 0, 1600),
  carbon: (d) => {
    d.noise(0.3, 1500, 0.2, 0.9, 0, 3000);
    [2, 4, 7].forEach((n, i) => note(d, n, 0.12, 0.1 + i * 0.16));
  },
  chili: (d) => d.noise(0.5, 2400, 0.7, 0.6, 0, 700),
  chalk: (d) => note(d, 2, 0.15),
};

/** What is heard while it is done: how far it is climbs with it. */
/** A small bell of brass, once. */
function ding(d: Desk, late = 0): void {
  for (const [f, sec, loud] of [[1480, 1.1, 0.16], [2960, 0.7, 0.07], [4180, 0.4, 0.05]] as const) d.tone(f, f * 0.995, sec, loud, late);
}
const STROKES: Partial<Record<Job, (d: Desk, e: Data) => void>> = {
  bell: (d) => ding(d),
  saw: (d, { k, speed }) => d.noise(0.13, 900 + 1500 * k, Math.min(0.55, 0.18 + speed * 0.04), 3.5, 0, 1300 + 2100 * k),
  tea: (d, { k }) => d.tone(380 + 260 * k, 300, 0.09, 0.14), // a gulp
  // It fizzes more each time; at last the cork comes off, and down it goes.
  remedy: (d, { k }) => {
    d.noise(0.22 + 0.25 * k, 3200 + 2600 * k, 0.1 + 0.16 * k, 0.8, 0, 5200);
    if (k < 1) return d.noise(0.06, 700, 0.22, 1.6);
    d.tone(420, 1100, 0.07, 0.35);
    for (let i = 0; i < 3; i++) d.tone(330 - i * 25, 240, 0.09, 0.15, 0.36 + i * 0.16);
  },
  driver: (d, { k }) => {
    for (let i = 0; i < 3; i++) d.noise(0.025, 2500 + 900 * k, 0.4, 5, i * 0.045);
  },
  shaker: (d) => {
    for (let i = 0; i < 3; i++) d.tone(2300 + Math.random() * 900, 2000, 0.06, 0.08 + Math.random() * 0.06, i * 0.03);
    d.noise(0.05, 1800, 0.2, 2);
  },
  oil: (d, { k }) => d.tone(300 + 330 * k, 260, 0.1, 0.13),
  bag: (d) => d.noise(0.16, 3800, 0.35, 0.9, 0, 2400),
  carbon: (d) => d.noise(0.09, 1500, 0.3, 2.2, 0, 2100),
  chalk: (d) => d.noise(0.09, 3400, 0.3, 2.2, 0, 4200),
  doll: (d) => squeak(d),
};

/** A few coins, one after the other. */
function coins(d: Desk, n: number): void {
  for (let i = 0; i < n; i++) {
    d.tone(2500 + (i % 3) * 420, 2400, 0.12, 0.05, i * 0.055);
    d.tone(5200 + (i % 2) * 500, 5150, 0.09, 0.02, i * 0.055);
    d.noise(0.02, 4200, 0.18, 4, i * 0.055);
  }
}

/** From so large a sum on a gong is struck for it. */
const GREAT = 0.45;

interface Data { by: number; n: number; kind: ShellKind | ItemKind; heavy: boolean; job: Job; k: number; speed: number; size: number; lamps: number; slot: number; last: boolean; open: boolean; price: number; left: number; right: boolean; sort: Sort | null; echoed: boolean; ids: number[]; taken: boolean; dalang: boolean }
const SOUNDS: Record<string, (d: Desk, e: Data) => void> = {
  // Each shell goes in with a click, a little higher than the one before.
  in: (d, { n }) => {
    click(d);
    d.tone(300 + (n - 1) * 45, 240, 0.07, 0.2);
  },
  deal: (d, { n }) => {
    for (let i = 0; i < n; i++) d.noise(0.09, 700 + i * 90, 0.3, 1.4, 0.3 + i * 0.25);
  },
  heart,
  // After an echo it is heard once more.
  shot: (d, { kind, heavy, sort, echoed }) => {
    if (kind === 'live') bang(d, heavy);
    else click(d);
    if (sort === 'gold') [5, 7, 9].forEach((n, i) => note(d, n, 0.14, 0.25 + i * 0.09));
    if (echoed) d.noise(0.9, 420, kind === 'live' ? 0.7 : 0.15, 0.5, 0.42, 120);
  },
  // Something goes across the table.
  salted: (d, { ids }) => d.noise(0.3, 900, ids.length > 0 ? 0.3 : 0.08, 1, 0.5, 400),
  honeyed: (d) => [3, 5, 7].forEach((n, i) => note(d, n, 0.2, i * 0.12)),
  echo: (d) => { for (let i = 0; i < 4; i++) d.tone(420, 415, 0.9, 0.16 / (i + 1), i * 0.2); },
  leech: (d) => note(d, 4, 0.2),
  well: (d) => {
    d.tone(520, 180, 0.35, 0.12);
    note(d, -2, 0.2, 0.3);
  },
  dared: (d) => note(d, -3, 0.25),
  dare: (d, { taken }) => (taken ? note(d, 3, 0.2) : d.noise(0.12, 900, 0.15, 1.2)),
  backed: (d) => d.noise(0.3, 900, 0.3, 1, 0, 400),
  // Two low notes, and the lamp of the puppets hums.
  tale: (d) => {
    note(d, -5, 0.22, 0, 2);
    note(d, -2, 0.12, 0.5, 2);
  },
  line: (d, { n }) => note(d, [-5, -4, -2, -3][n % 4]!, 0.12, 0, 2),
  // It flies back, and lands.
  piece: (d, { n }) => {
    d.noise(0.7, 500, 0.2, 0.8, 0.25, 1900);
    note(d, n, 0.2, 0.95);
    note(d, n + 2, 0.16, 1.1);
  },
  // Quick feet on the cloth, further and further away.
  freed: (d) => {
    d.noise(0.5, 1500, 0.4, 0.8, 0, 300);
    for (let i = 0; i < 9; i++) d.noise(0.05, 700 + (i % 2) * 260, 0.32 * 0.84 ** i, 2, 0.7 + i * 0.13);
    [2, 4, 7].forEach((n, i) => note(d, n, 0.13, 1.2 + i * 0.16));
  },
  // Birds, and a cock somewhere.
  dawn: (d) => {
    for (const [at, f] of [[0.1, 3100], [0.32, 3500], [0.5, 3300], [1.3, 2900], [1.5, 3400]] as const) d.tone(f, f * 1.18, 0.09, 0.05, at);
    d.tone(620, 880, 0.18, 0.05, 2);
    d.tone(880, 990, 0.3, 0.06, 2.2);
    d.tone(990, 560, 0.5, 0.05, 2.5);
  },
  seat: (d) => {
    knock(d, 3);
    d.noise(0.4, 420, 0.3, 0.9, 0.15, 180);
    gong(d, 0.4);
  },
  offers: (d) => {
    note(d, -5, 0.3, 0, 2);
    note(d, -3, 0.2, 0.3, 2);
  },
  bargain: (d, { taken }) => {
    d.noise(taken ? 0.6 : 0.25, taken ? 1500 : 700, taken ? 0.4 : 0.15, 0.8, 0, 300);
    if (taken) gong(d, 0.45);
  },
  // A flame that is blown out.
  lamp: (d) => d.noise(0.35, 2600, 0.16, 0.9, 0.35, 700),
  pick: (d) => d.noise(0.08, 1200, 0.25, 1.5),
  back: (d) => {
    d.noise(0.08, 800, 0.25, 1.5);
    knock(d, 2);
  },
  // It climbs as the cut gets deeper.
  stroke: (d, e) => (STROKES[e.job] ?? ((x: Desk) => x.noise(0.12, 700, 0.35, 1.5)))(d, e),
  light: (d) => {
    d.noise(0.12, 3200, 0.5, 1.2);
    d.noise(0.5, 1200, 0.25, 0.7, 0.05, 2600);
  },
  blown: (d) => d.noise(0.3, 2600, 0.16, 0.9, 0, 700),
  snap: (d) => d.noise(0.06, 2400, 0.5, 2.5),
  turned: (d) => d.noise(0.12, 2000, 0.2, 1.2, 0, 3200),
  take: (d) => d.noise(0.16, 700, 0.5, 1.2, 0, 1600),
  use: (d, e) => (USED[e.kind] ?? ((x: Desk) => x.noise(0.05, 900, 0.15, 1.5)))(d, e),
  wasted: (d) => d.noise(0.4, 500, 0.25, 0.9, 0, 200),
  skip: (d) => d.noise(0.12, 2600, 0.3, 4),
  dark: (d) => {
    d.tone(90, 45, 2.6, 0.4);
    d.noise(1.8, 300, 0.2, 0.6, 0, 90);
  },
  // Somebody is out of the round, and the others go on.
  out: (d) => {
    d.tone(330, 82, 0.9, 0.16, 0.25);
    d.tone(90, 45, 2.2, 0.3, 0.3);
  },
  won: (d, { dalang, last }) => {
    gong(d, last ? 0.6 : 0.45);
    if (!dalang) (last ? [0, 2, 4, 5, 7, 9, 10] : [0, 2, 4, 5, 7]).forEach((n, i) => note(d, n, 0.2, i * 0.1));
  },
  sawn: (d) => {
    d.noise(0.1, 2400, 0.6, 2.5);
    d.tone(1750, 1100, 0.22, 0.12);
    d.tone(3100, 3060, 0.6, 0.04, 0.03);
  },
  // The blind goes up, and three notes; or it goes down.
  stall: (d, { open }) => {
    if (!open) return d.noise(0.4, 700, 0.25, 0.8, 0, 300);
    d.noise(0.5, 900, 0.2, 0.8, 0.1, 1800);
    [0, 2, 5].forEach((n, i) => note(d, n, 0.16, 0.25 + i * 0.15));
  },
  look: (d) => note(d, 2, 0.08, 0, 0.3),
  refuse: (d) => d.tone(190, 150, 0.16, 0.2),
  bought: (d, { price }) => {
    if (price > 0) coins(d, Math.min(9, 3 + Math.floor(price / 80)));
    d.noise(0.35, 700, 0.25, 0.8, 0.05, 2200);
    note(d, 4, 0.25, 0.3);
    note(d, 6, 0.2, 0.4);
  },
  fresh: (d) => {
    coins(d, 3);
    d.noise(0.45, 500, 0.35, 0.7, 0, 1900);
  },
  sold: (d) => coins(d, 4),
  moved: (d) => knock(d, 3),
  mask: (d) => {
    gong(d, 0.45);
    d.noise(0.3, 500, 0.3, 0.9, 0, 250);
  },
  steal: (d) => {
    d.noise(0.25, 600, 0.4, 1.2, 0, 1900);
    note(d, -4, 0.12, 0.15);
  },
  clock: (d, { left }) => {
    const f = 1500 - left * 110;
    d.tone(f, f * 0.96, 0.05, 0.16);
    d.noise(0.02, 3000, 0.2, 4);
  },
  // It flies off with a hiss, and then all of it goes off.
  burst: (d) => {
    d.noise(0.6, 5200, 0.3, 1.2, 0, 7000);
    for (let i = 0; i < 7; i++) {
      d.noise(0.09, 1500 + Math.random() * 900, 1.1, 0.7, 0.55 + i * 0.062);
      d.tone(210, 70, 0.1, 0.4, 0.55 + i * 0.062);
    }
  },
  // It rises; and then the shot comes back, and it breaks.
  mirror: (d) => {
    d.noise(0.3, 1500, 0.3, 1, 0, 2600);
    note(d, 8, 0.2, 0.3);
  },
  flash: (d) => {
    d.tone(3200, 900, 0.4, 0.12);
    bang(d, false);
    for (let i = 0; i < 6; i++) d.tone(2600 + Math.random() * 2600, 2300, 0.2, 0.05, 0.43 + i * 0.03);
  },
  doll: (d) => {
    for (let i = 0; i < 3; i++) squeak(d, i * 0.36);
  },
  chalk: (d, { right }) => (right ? [2, 4, 6] : [-1, -4]).forEach((n, i) => note(d, n, 0.2, i * 0.14)),
  // Rain on an umbrella.
  saved: (d) => {
    d.noise(0.5, 2600, 0.2, 0.8, 0.3, 1400);
    note(d, 5, 0.14, 0.35);
  },
  open: (d) => slide(d, true),
  shut: (d) => slide(d, false),
  step: (d, { n }) => note(d, n + 1, 0.2 + n * 0.02),
  total: (d, { n, size }) => {
    note(d, n + 3, 0.3);
    note(d, n + 5, 0.25, 0.05);
    if (size > GREAT) gong(d, 0.2 + size * 0.35);
  },
};

export function soundOf(e: GameEvent): SoundCue | null {
  const play = e.type === 'fx' && Object.hasOwn(SOUNDS, e.name) ? SOUNDS[e.name]! : null;
  return play && e.type === 'fx' ? own((d) => play(d, e.data as Data)) : null;
}

/** Everything is silent so long before the shot, s. */
const HUSH = 0.4;
/** Two shells against the cup, so often while it is shaken, s; and when it is put down, s into `put`. */
const RATTLE = 0.137;
const PUT = 0.42;
/** Low notes, one after the other. The time between them, s, and how much of it is left with each lamp that is out. */
const PULSE = { notes: [-10, -7, -10, -8], sec: 2.4, less: 0.84, loud: 0.09 } as const;
/** The sum flies off to the others so long before the end of a count, s. */
export const FLIES = 0.28;

/** What is to be heard without an event: a hum, a slow gamelan, and what the hands do between two shots. */
export class Undertone {
  private level: number | null = null;
  private due = 0;
  private beat = 0;
  private was: { name: string; t: number } | null = null;
  /** Of the shaker in somebody's hand: how many shells there were, and how far it was. */
  private glass: { many: number; age: number; over: number } | null = null;

  reset(): void {
    this.level = this.was = this.glass = null;
    this.due = this.beat = 0;
  }

  /** `dt`: since the last time, s; 0 while the match is paused. */
  hear(v: ShellView, dt: number): SoundCue[] {
    const all: SoundCue[] = [];
    const { name, t, sec } = v.phase;
    const dawn = v.night === DAWN && !v.seat; // birds, and no hum
    const level = dt === 0 || dawn || name === 'shot' || (name === 'aim' && t >= TIMES.aim - HUSH) ? 0 : 1;
    if (level !== this.level) {
      this.level = level;
      all.push(own((d) => d.hum(level)));
    }
    if (dt === 0) return all;

    this.due -= dt;
    if (level === 1 && this.due <= 0) {
      const out = v.seats.reduce((n, s) => n + s.max - s.lamps, 0);
      this.due = PULSE.sec * PULSE.less ** out;
      const n = PULSE.notes[this.beat++ % PULSE.notes.length]!;
      all.push(own((d) => note(d, n, PULSE.loud, 0, 1.8)));
    }

    const before = this.was?.name === name && this.was.t <= t ? this.was.t : -1;
    const now = (at: number): boolean => before < at && t >= at;
    if (this.was?.name === 'count' && name !== 'count') all.push(own((d) => note(d, 7, 0.15))); // the points have got it
    this.was = { name, t };
    if (name === 'shake' && Math.floor(t / RATTLE) > Math.floor(before / RATTLE)) all.push(clack(2 + Math.random()), clack(2 + Math.random()));
    if (name === 'put' && now(PUT)) all.push(clack(3));
    if (name === 'fill') {
      const last = pushes(v.shown.length).at(-1);
      if (last && now(last.from + last.sec)) all.push(own((d) => slide(d, false)));
    }
    all.push(...this.shaker(v));
    if (name === 'aim' && now(0)) all.push(own((d) => d.noise(0.5, 400, 0.25, 0.8, 0, 700))); // the gun swings round
    if (name === 'count') {
      if (now(0)) all.push(own((d) => note(d, 0)));
      if (now(sec - FLIES)) all.push(own((d) => d.tone(500, 1200, 0.25, 0.08)));
    }
    return all;
  }

  /** The shells fall out of the gun into a glass, a lid goes on it; and when the last one is in again the gun shuts. */
  private shaker({ move, inGun }: ShellView): SoundCue[] {
    if (move?.part !== 'shaker') {
      this.glass = null;
      return [];
    }
    const { age, over } = move;
    const g = this.glass ??= { many: inGun, age: 0, over: 0 };
    const all: SoundCue[] = [];
    const now = (at: number): boolean => g.age < at && age >= at;
    if (now(UNDER)) all.push(own((d) => slide(d, true)));
    for (let n = 0; n < g.many; n++) if (now(UNDER + n * FALLS + 0.2)) all.push(clack(1.8 + n * 0.12));
    if (now(UNDER + g.many * FALLS + 0.4)) all.push(own((d) => d.noise(0.12, 2600, 0.3, 1.2)));
    const last = pushes(g.many).at(-1);
    if (last && g.over < last.from + last.sec * IN + 0.2 && over >= last.from + last.sec * IN + 0.2) all.push(own((d) => slide(d, false)));
    Object.assign(g, { age, over });
    return all;
  }
}
