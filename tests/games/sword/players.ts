import type { BladeInput, Difficulty, PlayerInput } from '../../../src/core/game.ts';
import { createRng, gaussian, type Rng } from '../../../src/core/rng.ts';
import { coverFor, type Skill } from '../../../src/games/sword/ai.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { facing } from '../../../src/games/sword/rules.ts';

/** Someone in slot 0 who sees the match and does something, once every 1/60 s. */
export type Pretend = (v: SwordView, dt: number) => PlayerInput[];

const ray = (line: number): { x: number; y: number } => ({ x: Math.cos((line * Math.PI) / 180), y: Math.sin((line * Math.PI) / 180) });
const hold = (line: number | null): PlayerInput => ({ kind: 'hold', ...(line === null ? { x: 0, y: 0 } : ray(line)) });

/** A phone, 0.04 s late: held still along a line, or going along one. */
export const phone = (line: number, sweeps = false): BladeInput => ({
  kind: 'blade', way: sweeps ? { x: 0, y: 0, z: -1 } : { ...ray(line), z: 0 }, spin: { x: 0, y: 0, z: 0 }, speed: sweeps ? 400 : 20, sweep: sweeps ? ray(line) : null, aimed: true, ageSec: 0.04,
});
/** How long a swing goes on once it counts, s. */
const SWEEP = 0.12;

/** What was true `late` s ago. */
function seenLate<T>(first: T): (now: T, late: number, dt: number) => T {
  let [shown, next, age] = [first, first, 0];
  return (now, late, dt) => {
    if (now !== next) [next, age] = [now, 0];
    else if ((age += dt) >= late) shown = next;
    return shown;
  };
}

/**
 * Plays as the user did in the recordings of 2026-12-25: 0.35 to 0.7 s between the swings of a combo and a pause after it, some
 * along the green line and most others level, strength 0.2 to 1 (as their later swings are, too, since full strength takes 900 deg/s), a sword at rest nearly upright. It sees a line after about 0.4 s and
 * tries 2 times in 5 to hold the sword as the yellow one says, about 30 degrees off. After a cut or a hit it takes a moment to
 * swing again. It stabs mostly into openings. In 8 matches of that day, of 30 cuts at someone not stunned 7 were blocked and 7 glanced off or were met, and of 169 swings that met no other one 59 hit and 41 were blocked.
 */
export function likeTheUser(rng: Rng, level: Difficulty): Pretend {
  const [open, cover, free] = [seenLate<number | null>(null), seenLate<number | null>(null), seenLate(false)];
  let [wait, left, tries, was, rest] = [1, 2, true, null as number | null, 90];
  let [late, off] = [0.4, 0];
  let going = { line: 0, left: 0 };
  return (v, dt) => {
    if (v.phase !== 'fight') return [];
    const foe = v.fighters[1];
    if (v.fighters[0].hurt > 0) wait = Math.max(wait, 0.3);
    // Without the lines it takes longer to read the sword itself.
    const slower = level === 'hard' ? 0.1 : 0;
    const green = open(foe.guard === null ? null : facing(foe.guard), late + slower, dt);
    const yellow = cover(v.help?.cover ?? null, late, dt);
    const gap = free(foe.guard === null && v.help?.cover == null && foe.stun === 0, 0.3, dt);
    if (yellow !== was) {
      was = yellow;
      late = Math.max(0.25, 0.4 + gaussian(rng) * 0.08);
      tries = rng() < 0.4;
      if (yellow === null) wait = Math.max(wait, 0.3);
      off = gaussian(rng) * 30;
      rest = 90 + gaussian(rng) * 12;
    }
    going.left -= dt;
    const held = going.left > 0 ? phone(going.line, true) : phone(yellow !== null && tries ? yellow + off : rest);
    if (yellow !== null && tries) return [held];
    wait -= dt;
    if (wait > 0 || v.fighters[0].stun > 0) return [held];
    wait = --left > 0 ? 0.35 + rng() * 0.35 : 0.5 + rng() * 1.1;
    if (left <= 0) left = 1 + Math.floor(rng() * 3);
    const strength = 0.2 + rng() * 0.8;
    if (rng() < (gap ? 0.5 : 0.08)) return [held, { kind: 'stab', strength }];
    const line = green !== null && rng() < 0.35 ? green : rng() < 0.75 ? 0 : 45 * Math.floor(rng() * 4);
    going = { line: line + gaussian(rng) * 12, left: SWEEP };
    return [held, { kind: 'cut', ...ray(going.line), strength, ageSec: 0.04 }];
  };
}

/**
 * Someone who has learned the game: they guard 4 cuts in 5 about 15 degrees off, half of the times only at the last moment, swing along the
 * green line without haste, and at once at someone stunned.
 */
export function whoLearned(rng: Rng, level: Difficulty): Pretend {
  const [open, cover, stunned] = [seenLate<number | null>(null), seenLate<number | null>(null), seenLate(false)];
  let [wait, tries, waits, was, off] = [1, true, false, null as number | null, 0];
  let going = { line: 0, left: 0 };
  return (v, dt) => {
    if (v.phase !== 'fight') return [];
    const foe = v.fighters[1];
    const reads = level === 'hard' || v.help === null;
    const slower = reads ? 0.1 : 0;
    const green = open(foe.guard === null ? null : facing(foe.guard), 0.35 + slower, dt);
    // Without a yellow line the sword itself tells it: it is drawn back over the shoulder that the cut comes from.
    const drawn = reads && foe.guard === null && foe.stun === 0 && foe.way.z > 0.4 ? coverFor({ x: -foe.way.x, y: 0.35 - foe.way.y }) : null;
    const yellow = cover(v.help?.cover ?? drawn, 0.33 + slower, dt);
    const free = stunned(foe.stun > 0, 0.25, dt);
    if (yellow !== was) [was, tries, waits, off] = [yellow, rng() < 0.8, rng() < 0.5, gaussian(rng) * 15];
    going.left -= dt;
    const guards = yellow !== null && tries && !(waits && v.help !== null && v.help.t < 0.75);
    const held = going.left > 0 ? phone(going.line, true) : phone(guards ? yellow + off : 90);
    wait -= dt;
    if ((yellow !== null && !free) || wait > 0 || v.fighters[0].stun > 0 || (green === null && !free)) return [held];
    wait = free ? 0.45 : 0.6 + rng() * 0.8;
    going = { line: (free ? 0 : green!) + gaussian(rng) * 12, left: SWEEP };
    return [held, { kind: 'cut', ...ray(going.line), strength: 0.3 + rng() * 0.7, ageSec: 0.04 }];
  };
}

/** Tricks that must not win. */
export const TRICKS: Record<string, (rng: Rng) => Pretend> = {
  'only stabs': (rng) => { let wait = 0; return (_, dt) => ((wait -= dt) > 0 ? [hold(90)] : (wait = 0.8 + rng() * 0.2, [hold(90), { kind: 'stab', strength: 0.4 + rng() * 0.6 }])); },
  'only guards': () => () => [hold(90)],
  'swings from side to side': (rng) => { let wait = 0; return (_, dt) => ((wait -= dt) > 0 ? [hold(0)] : (wait = 0.36 + rng() * 0.1, [hold(0), { kind: 'cut', x: rng() < 0.5 ? -1 : 1, y: 0, strength: 0.3 + rng() * 0.7 }])); },
  'waves a phone level all the time': (rng) => {
    let wait = 0;
    return (_, dt) => ((wait -= dt) > 0 ? [phone(0, true)] : (wait = 0.36 + rng() * 0.1, [phone(0, true), { kind: 'cut', x: rng() < 0.5 ? -1 : 1, y: 0, strength: 0.3 + rng() * 0.7, ageSec: 0.04 }]));
  },
  'waves a phone round and round': (rng) => {
    let [wait, line] = [0, 0];
    return (_, dt) => {
      line += 300 * dt;
      return (wait -= dt) > 0 ? [phone(line, true)] : (wait = 0.36 + rng() * 0.1, [phone(line, true), { kind: 'cut', ...ray(line), strength: 0.3 + rng() * 0.7, ageSec: 0.04 }]);
    };
  },
  'hammers Space': () => () => [hold(null), { kind: 'cut', x: 0, y: -1, strength: 0.55 }],
};

export interface Played { won: boolean; rounds: number; sec: number; words: Record<string, number> }

/** A whole match against the computer. */
export function play(make: (rng: Rng) => Pretend, level: Difficulty, seed: number, most = 900, skill?: Partial<Skill>): Played {
  const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: level, seed });
  if (skill) Object.assign(m, { skill: { ...(m as unknown as { skill: Skill }).skill, ...skill } });
  const who = make(createRng(seed + 5000));
  const words: Record<string, number> = {};
  let sec = 0;
  for (; sec < most && m.view.winner === null; sec += 1 / 60) {
    for (const p of who(m.view.scene as SwordView, 1 / 60)) m.input(0, p);
    for (const e of m.step(1 / 60)) if (e.type === 'toast') words[`${e.text}${e.team ?? ''}`] = (words[`${e.text}${e.team ?? ''}`] ?? 0) + 1;
  }
  return { won: m.view.winner === 0, rounds: (m.view.scene as SwordView).round, sec, words };
}

export interface Climbed { beaten: number; sec: number; /** the rounds against each opponent, and how many of them the player won */ rounds: number[]; won: number[] }

/** A whole challenge. */
export function climb(make: (rng: Rng) => Pretend, level: Difficulty, seed: number, most = 1500): Climbed {
  const m = new SwordMatch({ mode: 'singles', length: 6, controllers: { 0: 'human', 2: 'ai' }, difficulty: level, seed, special: true });
  const who = make(createRng(seed + 5000));
  const [rounds, won] = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
  let sec = 0;
  for (; sec < most && m.view.winner === null; sec += 1 / 60) {
    const v = m.view.scene as SwordView;
    for (const p of who(v, 1 / 60)) m.input(0, p);
    for (const e of m.step(1 / 60)) {
      if (e.type !== 'point') continue;
      rounds[v.ladder!.no - 1]!++;
      if (e.team === 0) won[v.ladder!.no - 1]!++;
    }
  }
  return { beaten: m.view.progress!.done, sec, rounds, won };
}
