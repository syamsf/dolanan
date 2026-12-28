import type { Rng } from '../../core/rng.ts';

export type ShellKind = 'live' | 'blank';
/** The first five are there from round 2, all from round 3. */
export const ITEMS = ['magnifier', 'tea', 'matches', 'saw', 'cuffs', 'coin', 'card', 'glove', 'remedy'] as const;
export type ItemKind = (typeof ITEMS)[number];
export interface Thing { id: number; kind: ItemKind }
/** `kind`: what it is now; `turned`: that is not what it was loaded as. */
export interface Shell { id: number; kind: ShellKind; turned: boolean }
/** `tied`: misses the next turn; `freed`: has just missed one. `dark`: the last lamp is out, nothing lights one again, and the next live shell ends it. `umbrella`: the next lamp they would lose stays lit; `lighter`: their matches light two. */
export interface Seat { slot: number; lamps: number; max: number; items: Thing[]; tied: 'tied' | 'freed' | null; dark: boolean; umbrella: boolean; lighter: boolean }
/** What the first seat has in a round besides what the round says. */
export interface More { lamps?: number; things?: readonly ItemKind[]; umbrella?: boolean; lighter?: boolean }
export type Round = 1 | 2 | 3;
export interface Told { live: number; blank: number }
/** A mask that Dalang puts on is one rule for a round. Fog: only how many shells there are is told. Wind: no lamp can be lit. Fingers: he takes one of the player's things at each load. Haste: a turn has a clock. Thunder: the first live shell of a load takes one lamp more. Word: he begins every load. Quiet: one thing a turn. */
export const MASKS = ['fog', 'wind', 'fingers', 'haste', 'thunder', 'word', 'quiet'] as const;
export type MaskId = (typeof MASKS)[number];
/** `given`: things at each load, of these `kinds`. `loads`: the first ones; all others are by chance. `dark`: after the last lamp comes one more hit. `keep`: what lies there stays from the round before. */
export interface RoundRules { lamps: number; given: number; kinds: readonly ItemKind[]; loads: readonly Told[]; dark: boolean; mask: MaskId | null; keep: boolean }
/** `shells`: the next one first. A secret: only match.ts may hold it. `told`: how many went in. `made`: how many things and shells there were, for their ids. `loads`: of this round. `thunder`: the next live shell takes one lamp more. `used`: things in this turn. */
export interface Table { seats: Seat[]; shells: Shell[]; spent: Shell[]; told: Told; sawn: boolean; thunder: boolean; used: number; made: number; rules: RoundRules; loads: number }
/** `saved`: by the umbrella. */
export interface Shot { kind: ShellKind; lost: number; again: boolean; out: boolean; saved: boolean }

/** So many things lie before one player at most. */
export const FULL = 20;
/** The three rounds of the normal match. */
export const NORMAL: Record<Round, RoundRules> = {
  1: { lamps: 2, given: 0, kinds: [], loads: [{ live: 1, blank: 2 }, { live: 3, blank: 2 }], dark: false, mask: null, keep: false },
  2: { lamps: 4, given: 2, kinds: ITEMS.slice(0, 5), loads: [{ live: 1, blank: 1 }], dark: false, mask: null, keep: false },
  3: { lamps: 4, given: 4, kinds: ITEMS, loads: [], dark: true, mask: null, keep: false },
};
/** Of a kind in one hand-out. */
const ALIKE = 2;
/** Shells in a load by chance. */
const FEWEST = 2;
const MOST = 8;

const other = (kind: ShellKind): ShellKind => (kind === 'live' ? 'blank' : 'live');
/** What it was loaded as. */
export const loadedAs = ({ kind, turned }: Pick<Shell, 'kind' | 'turned'>): ShellKind => (turned ? other(kind) : kind);
export const alive = (s: Pick<Seat, 'lamps' | 'dark'>): boolean => s.lamps > 0 || s.dark;

export function newTable(slots: readonly number[], rules: RoundRules = NORMAL[1]): Table {
  const t: Table = { seats: slots.map((slot) => ({ slot, lamps: 0, max: 0, items: [], tied: null, dark: false, umbrella: false, lighter: false })), shells: [], spent: [], told: { live: 0, blank: 0 }, sawn: false, thunder: false, used: 0, made: 0, rules, loads: 0 };
  startRound(t, rules);
  return t;
}

/** All lamps lit, and nothing on the table but what may stay. `more`: what the first seat has besides. */
export function startRound(t: Table, rules: RoundRules, more: More = {}): void {
  t.seats.forEach((s, i) => {
    const own = i === 0 ? more : {};
    const lamps = rules.lamps + (own.lamps ?? 0);
    Object.assign(s, { lamps, max: lamps, items: rules.keep ? s.items : [], tied: null, dark: false, umbrella: own.umbrella ?? false, lighter: own.lighter ?? false } satisfies Omit<Seat, 'slot'>);
  });
  const { items } = t.seats[0]!;
  for (const kind of (more.things ?? []).slice(0, FULL - items.length)) items.push({ id: ++t.made, kind });
  Object.assign(t, { shells: [], spent: [], told: { live: 0, blank: 0 }, sawn: false, thunder: false, used: 0, rules, loads: 0 });
}

/** Who has the first turn of a load. */
export const beginner = (t: Table): number => t.seats[t.rules.mask === 'word' ? 1 : 0]!.slot;

export function shuffle<T>(all: readonly T[], rng: Rng): T[] {
  const out = [...all];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
const pick = <T>(of: readonly T[], rng: Rng): T => of[Math.floor(rng() * of.length)]!;

/** New things for everyone, as the round says. `more`: so many besides, by seat. `lost`: how many did not fit. */
export function deal(t: Table, rng: Rng, more: readonly number[] = []): { slot: number; got: Thing[]; lost: number }[] {
  return t.seats.map(({ slot, items }, i) => {
    const all: Thing[] = [];
    while (all.length < t.rules.given + (more[i] ?? 0)) {
      const kind = pick(t.rules.kinds.filter((k) => all.filter((x) => x.kind === k).length < ALIKE), rng);
      all.push({ id: ++t.made, kind });
    }
    const got = all.slice(0, FULL - items.length);
    items.push(...got);
    return { slot, got, lost: all.length - got.length };
  });
}

/** Long fingers: one of the first seat's things goes to the other one. `kept`: there was room for it. */
export function steal(t: Table, rng: Rng): { thing: Thing; kept: boolean } | null {
  const [mine, his] = [t.seats[0]!.items, t.seats[1]!.items];
  if (mine.length === 0) return null;
  const [thing] = mine.splice(Math.floor(rng() * mine.length), 1) as [Thing];
  const kept = his.length < FULL;
  if (kept) his.push(thing);
  return { thing, kept };
}

/** How many of a load by chance may be live, each as likely as the other: half of them, and of an odd number half or one more. */
export const halves = (n: number): number[] => (n % 2 === 0 ? [n / 2] : [(n - 1) / 2, (n + 1) / 2]);
function byChance(rng: Rng): Told {
  const n = FEWEST + Math.floor(rng() * (MOST - FEWEST + 1));
  const may = halves(n);
  const live = may.length > 1 && rng() < 0.5 ? may[1]! : may[0]!;
  return { live, blank: n - live };
}

/** New shells, none spent, a whole barrel and no handcuffs. */
export function loadGun(t: Table, rng: Rng): void {
  const told = t.rules.loads[t.loads] ?? byChance(rng);
  const kinds = [...Array<ShellKind>(told.live).fill('live'), ...Array<ShellKind>(told.blank).fill('blank')];
  t.shells = shuffle(kinds, rng).map((kind) => ({ id: ++t.made, kind, turned: false }));
  t.told = { ...told };
  t.spent = [];
  t.sawn = false;
  t.thunder = t.rules.mask === 'thunder';
  t.used = 0;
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
export type No = 'sawn_already' | 'no_tied' | 'no_freed' | 'no_last' | 'no_known' | 'no_dark' | 'no_steal' | 'no_wind' | 'no_quiet';
/** `seen`: the ids of the shells that player has seen. */
export function whyNot(t: Table, slot: number, kind: ItemKind, seen: ReadonlySet<number>): No | null {
  if (t.rules.mask === 'quiet' && t.used > 0) return 'no_quiet';
  switch (kind) {
    case 'saw': return t.sawn ? 'sawn_already' : null;
    case 'cuffs': {
      const { tied } = foeOf(t, slot);
      return tied === 'tied' ? 'no_tied' : tied === 'freed' ? 'no_freed' : null;
    }
    case 'card': return t.shells.length < 2 ? 'no_last' : t.shells.slice(1).every((s) => seen.has(s.id)) ? 'no_known' : null;
    case 'matches': case 'remedy': return t.rules.mask === 'wind' ? 'no_wind' : seatOf(t, slot).dark ? 'no_dark' : null;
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

/** What a thing did. `place`: from 1, the chamber. `lit`, `lamps`: how many lamps more. `saved`: by the umbrella. */
export type Used =
  | { kind: 'magnifier'; shell: Shell }
  | { kind: 'card'; shell: Shell; place: number }
  | { kind: 'matches'; lit: number }
  | { kind: 'remedy'; lamps: number; out: boolean; saved: boolean }
  | { kind: 'cuffs'; at: number }
  | { kind: 'tea' | 'saw' | 'coin' };

/** Uses it up. Null, and nothing done, when it is not theirs or cannot be used now. The shell that iced tea tips out comes with eject(); a glove is used with take(). */
export function use(t: Table, slot: number, id: number, seen: ReadonlySet<number>, rng: Rng): Used | null {
  const me = seatOf(t, slot);
  const at = me.items.findIndex((x) => x.id === id);
  const kind = me.items[at]?.kind;
  if (!kind || kind === 'glove' || whyNot(t, slot, kind, seen)) return null;
  me.items.splice(at, 1);
  t.used++;
  switch (kind) {
    case 'magnifier': return { kind, shell: chamber(t) };
    case 'card': {
      const shell = pick(t.shells.slice(1).filter((s) => !seen.has(s.id)), rng);
      return { kind, shell, place: t.shells.indexOf(shell) + 1 };
    }
    case 'matches': return { kind, lit: light(me, me.lighter ? 2 : 1) };
    case 'remedy': {
      if (rng() < 0.5) return { kind, lamps: light(me, 2), out: false, saved: false };
      const { lost, out, saved } = putOut(t, me, 1);
      return { kind, lamps: 0 - lost, out, saved };
    }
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

/** Where it goes dark after the last lamp, it is not over yet. */
function putOut(t: Table, s: Seat, n: number): { lost: number; out: boolean; saved: boolean } {
  const saved = s.umbrella && s.lamps > 0;
  if (saved) s.umbrella = false;
  const lost = Math.min(s.lamps, n) - (saved ? 1 : 0); // one of them stays lit, also the last one
  s.lamps -= lost;
  s.dark = lost > 0 && s.lamps === 0 && t.rules.dark;
  return { lost, out: !alive(s), saved };
}

function chamber(t: Table): Shell {
  const s = t.shells[0];
  if (!s) throw new Error('the gun is empty');
  return s;
}

/** So many lamps go out with a live shell now. */
export const takes = (t: Pick<Table, 'sawn' | 'thunder'>): number => 1 + (t.sawn ? 1 : 0) + (t.thunder ? 1 : 0);

/** The shell stays in the gun until eject(). */
export function shoot(t: Table, by: number, at: number): Shot {
  const { kind } = chamber(t);
  const hit = kind === 'live' ? putOut(t, seatOf(t, at), takes(t)) : { lost: 0, out: false, saved: false };
  if (kind === 'live') t.thunder = false;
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
  t.used = 0;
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
