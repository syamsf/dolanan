import type { Rng } from '../../core/rng.ts';

export type ShellKind = 'live' | 'blank';
/** The first five are there from round 2, all from round 3. */
export const ITEMS = ['magnifier', 'tea', 'matches', 'saw', 'cuffs', 'coin', 'card', 'glove', 'remedy'] as const;
export type ItemKind = (typeof ITEMS)[number];
export interface Thing { id: number; kind: ItemKind }
/** `kind`: what it is now; `turned`: that is not what it was loaded as. */
export interface Shell { id: number; kind: ShellKind; turned: boolean }
/** `tied`: misses the next turn; `freed`: has just missed one. `dark`: the last lamp is out, nothing lights one again, and the next live shell ends it. */
export interface Seat { slot: number; lamps: number; max: number; items: Thing[]; tied: 'tied' | 'freed' | null; dark: boolean }
export type Round = 1 | 2 | 3;
export interface Told { live: number; blank: number }
/** `shells`: the next one first. A secret: only match.ts may hold it. `told`: how many went in. `made`: how many things and shells there were, for their ids. `loads`: of this round. */
export interface Table { seats: Seat[]; shells: Shell[]; spent: Shell[]; told: Told; sawn: boolean; made: number; round: Round; loads: number }
export interface Shot { kind: ShellKind; lost: number; again: boolean; out: boolean }

/** So many things lie before one player at most. */
export const FULL = 20;
const LAMPS: Record<Round, number> = { 1: 2, 2: 4, 3: 4 };
const GIVEN: Record<Round, number> = { 1: 0, 2: 2, 3: 4 };
const KINDS: Record<Round, readonly ItemKind[]> = { 1: [], 2: ITEMS.slice(0, 5), 3: ITEMS };
/** Of a kind in one hand-out. */
const ALIKE = 2;
/** The first loads of a round; all others are by chance, of so many shells. */
const LOADS: Record<Round, readonly Told[]> = { 1: [{ live: 1, blank: 2 }, { live: 3, blank: 2 }], 2: [{ live: 1, blank: 1 }], 3: [] };
const FEWEST = 2;
const MOST = 8;

const other = (kind: ShellKind): ShellKind => (kind === 'live' ? 'blank' : 'live');
/** What it was loaded as. */
export const loadedAs = ({ kind, turned }: Pick<Shell, 'kind' | 'turned'>): ShellKind => (turned ? other(kind) : kind);
export const alive = (s: Pick<Seat, 'lamps' | 'dark'>): boolean => s.lamps > 0 || s.dark;

export function newTable(slots: readonly number[], round: Round = 1): Table {
  const t: Table = { seats: slots.map((slot) => ({ slot, lamps: 0, max: 0, items: [], tied: null, dark: false })), shells: [], spent: [], told: { live: 0, blank: 0 }, sawn: false, made: 0, round, loads: 0 };
  startRound(t, round);
  return t;
}

/** All lamps lit, and nothing on the table. */
export function startRound(t: Table, round: Round): void {
  const lamps = LAMPS[round];
  for (const s of t.seats) Object.assign(s, { lamps, max: lamps, items: [], tied: null, dark: false });
  Object.assign(t, { shells: [], spent: [], told: { live: 0, blank: 0 }, sawn: false, round, loads: 0 });
}

export function shuffle<T>(all: readonly T[], rng: Rng): T[] {
  const out = [...all];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
const pick = <T>(of: readonly T[], rng: Rng): T => of[Math.floor(rng() * of.length)]!;

/** New things for everyone, as the round says. `lost`: how many did not fit. */
export function deal(t: Table, rng: Rng): { slot: number; got: Thing[]; lost: number }[] {
  return t.seats.map(({ slot, items }) => {
    const all: Thing[] = [];
    while (all.length < GIVEN[t.round]) {
      const kind = pick(KINDS[t.round].filter((k) => all.filter((x) => x.kind === k).length < ALIKE), rng);
      all.push({ id: ++t.made, kind });
    }
    const got = all.slice(0, FULL - items.length);
    items.push(...got);
    return { slot, got, lost: all.length - got.length };
  });
}

function byChance(rng: Rng): Told {
  const n = FEWEST + Math.floor(rng() * (MOST - FEWEST + 1));
  const live = Math.floor(n / 2) + (n % 2 === 1 && rng() < 0.5 ? 1 : 0);
  return { live, blank: n - live };
}

/** New shells, none spent, a whole barrel and no handcuffs. */
export function loadGun(t: Table, rng: Rng): void {
  const told = LOADS[t.round][t.loads] ?? byChance(rng);
  const kinds = [...Array<ShellKind>(told.live).fill('live'), ...Array<ShellKind>(told.blank).fill('blank')];
  t.shells = shuffle(kinds, rng).map((kind) => ({ id: ++t.made, kind, turned: false }));
  t.told = { ...told };
  t.spent = [];
  t.sawn = false;
  t.loads++;
  for (const s of t.seats) s.tied = null;
}

const seatOf = (t: Table, slot: number): Seat => {
  const s = t.seats.find((x) => x.slot === slot);
  if (!s) throw new Error(`nobody sits at ${slot}`);
  return s;
};
const foeOf = (t: Table, slot: number): Seat => t.seats.find((x) => x.slot !== slot && alive(x)) ?? t.seats.find((x) => x.slot !== slot)!;

/** Why a thing cannot be used now; each is a key of the words. */
export type No = 'sawn_already' | 'no_tied' | 'no_freed' | 'no_last' | 'no_known' | 'no_dark' | 'no_steal';
/** `seen`: the ids of the shells that player has seen. */
export function whyNot(t: Table, slot: number, kind: ItemKind, seen: ReadonlySet<number>): No | null {
  switch (kind) {
    case 'saw': return t.sawn ? 'sawn_already' : null;
    case 'cuffs': {
      const { tied } = foeOf(t, slot);
      return tied === 'tied' ? 'no_tied' : tied === 'freed' ? 'no_freed' : null;
    }
    case 'card': return t.shells.length < 2 ? 'no_last' : t.shells.slice(1).every((s) => seen.has(s.id)) ? 'no_known' : null;
    case 'matches': case 'remedy': return seatOf(t, slot).dark ? 'no_dark' : null;
    case 'glove': return takeable(t, slot, seen).length === 0 ? 'no_steal' : null;
    case 'magnifier': case 'tea': case 'coin': return null;
  }
}

/** What a glove may take: the other one's things that this player could use now, never a glove. */
export const takeable = (t: Table, slot: number, seen: ReadonlySet<number>): Thing[] =>
  foeOf(t, slot).items.filter(({ kind }) => kind !== 'glove' && whyNot(t, slot, kind, seen) === null);

/** The glove is used up, and what it took is theirs. Null, and nothing done, if it may not. */
export function take(t: Table, slot: number, glove: number, id: number, seen: ReadonlySet<number>): Thing | null {
  const { items } = seatOf(t, slot);
  const at = items.findIndex((x) => x.id === glove && x.kind === 'glove');
  const thing = takeable(t, slot, seen).find((x) => x.id === id);
  if (at < 0 || !thing) return null;
  const from = foeOf(t, slot).items;
  from.splice(from.indexOf(thing), 1);
  items.splice(at, 1, thing);
  return thing;
}

/** What a thing did. `place`: from 1, the chamber. `lit`, `lamps`: how many lamps more. */
export type Used =
  | { kind: 'magnifier'; shell: Shell }
  | { kind: 'card'; shell: Shell; place: number }
  | { kind: 'matches'; lit: number }
  | { kind: 'remedy'; lamps: number; out: boolean }
  | { kind: 'cuffs'; at: number }
  | { kind: 'tea' | 'saw' | 'coin' };

/** Uses it up. Null, and nothing done, when it is not theirs or cannot be used now. The shell that iced tea tips out comes with eject(); a glove is used with take(). */
export function use(t: Table, slot: number, id: number, seen: ReadonlySet<number>, rng: Rng): Used | null {
  const me = seatOf(t, slot);
  const at = me.items.findIndex((x) => x.id === id);
  const kind = me.items[at]?.kind;
  if (!kind || kind === 'glove' || whyNot(t, slot, kind, seen)) return null;
  me.items.splice(at, 1);
  switch (kind) {
    case 'magnifier': return { kind, shell: chamber(t) };
    case 'card': {
      const shell = pick(t.shells.slice(1).filter((s) => !seen.has(s.id)), rng);
      return { kind, shell, place: t.shells.indexOf(shell) + 1 };
    }
    case 'matches': return { kind, lit: light(me, 1) };
    case 'remedy': return rng() < 0.5 ? { kind, lamps: light(me, 2), out: false } : { kind, lamps: -1, out: putOut(t, me, 1).out };
    case 'cuffs': {
      const foe = foeOf(t, slot);
      foe.tied = 'tied';
      return { kind, at: foe.slot };
    }
    case 'saw':
      t.sawn = true;
      return { kind };
    case 'coin': {
      const shell = chamber(t);
      Object.assign(shell, { kind: other(shell.kind), turned: !shell.turned });
      return { kind };
    }
    case 'tea': return { kind };
  }
}

function light(s: Seat, n: number): number {
  const lit = Math.min(n, s.max - s.lamps);
  s.lamps += lit;
  return lit;
}

/** In round 3 it is dark after the last lamp, and only then over. */
function putOut(t: Table, s: Seat, n: number): { lost: number; out: boolean } {
  const lost = Math.min(s.lamps, n);
  s.lamps -= lost;
  s.dark = lost > 0 && s.lamps === 0 && t.round === 3;
  return { lost, out: !alive(s) };
}

function chamber(t: Table): Shell {
  const s = t.shells[0];
  if (!s) throw new Error('the gun is empty');
  return s;
}

/** The shell stays in the gun until eject(). */
export function shoot(t: Table, by: number, at: number): Shot {
  const { kind } = chamber(t);
  const hit = kind === 'live' ? putOut(t, seatOf(t, at), t.sawn ? 2 : 1) : { lost: 0, out: false };
  return { kind, ...hit, again: kind === 'blank' && by === at };
}

/** The shell in the chamber goes to `spent`. `fired`: the barrel is whole again, which it is not when the shell was only tipped out. */
export function eject(t: Table, fired: boolean): Shell {
  const shell = chamber(t);
  t.shells.shift();
  t.spent.push(shell);
  if (fired) t.sawn = false;
  return shell;
}

/** Whose turn comes after `by`, who may not go on. Whoever has handcuffs is passed over, once. */
export function nextUp(t: Table, by: number): number {
  const n = t.seats.length;
  const from = t.seats.indexOf(seatOf(t, by));
  for (let i = 1; i < n; i++) {
    const s = t.seats[(from + i) % n]!;
    if (!alive(s)) continue;
    if (s.tied !== 'tied') {
      s.tied = null;
      return s.slot;
    }
    s.tied = 'freed';
  }
  return by;
}
