import type { Rng } from '../../core/rng.ts';

export type ShellKind = 'live' | 'blank';
/** Those of the normal match: the first five are there from round 2, all from round 3. And twelve more in a run. */
export const ITEMS = [
  'magnifier', 'tea', 'matches', 'saw', 'cuffs', 'coin', 'card', 'glove', 'remedy',
  'mirror', 'cracker', 'driver', 'shaker', 'spare', 'oil', 'dice', 'bag', 'carbon', 'chili', 'doll', 'chalk',
] as const;
/** The bell is only among three or four: with two it would change nothing. */
export type ItemKind = (typeof ITEMS)[number] | 'bell';
export const NINE: readonly ItemKind[] = ITEMS.slice(0, 9);
export const TEN: readonly ItemKind[] = [...NINE, 'bell'];
export type TrapKind = 'mirror' | 'cracker';
/** Carbon paper does what one of these did. */
export type Copied = Exclude<ItemKind, 'carbon'>;
/** So many things lie before each at most, at a table of three or four. */
const FULL_OF_SEVERAL = 12;
export interface Thing { id: number; kind: ItemKind }
/** What is special about a shell in a run. Gold is one of the load, the others are the player's own. */
export type Sort = 'gold' | 'salt' | 'honey' | 'echo';
export type Special = Exclude<Sort, 'gold'>;
/** What they count as: for the turn, the chance and the points. */
export const COUNTS: Record<Sort, ShellKind> = { gold: 'live', salt: 'live', honey: 'blank', echo: 'blank' };
/** `kind`: what it is now; `turned`: that is not what it was loaded as; `spare`: who added it to the load; `sort`: what it was loaded as besides. */
export interface Shell { id: number; kind: ShellKind; turned: boolean; spare: number | null; sort: Sort | null }
/** `tied`: misses the next turn; `freed`: has just missed one. `dark`: the last lamp is out, nothing lights one again, and the next live shell ends it. `umbrella`: the next lamp they would lose stays lit; `lighter`: their matches light two. `trap`: under a cloth, a secret of theirs; `doll`: it waits; `blind`: chili, nothing is known until the next load. */
export interface Seat { slot: number; lamps: number; max: number; items: Thing[]; tied: 'tied' | 'freed' | null; dark: boolean; umbrella: boolean; lighter: boolean; trap: TrapKind | null; doll: boolean; blind: boolean }
/** What the first seat has in a round besides what the round says; fewer lamps too. */
export interface More { lamps?: number; things?: readonly ItemKind[]; umbrella?: boolean; lighter?: boolean }
export type Round = 1 | 2 | 3;
export interface Told { live: number; blank: number }
/** A mask that Dalang puts on is one rule for a round. Fog: only how many shells there are is told. Wind: no lamp can be lit. Fingers: he takes one of the player's things at each load. Haste: a turn has a clock. Thunder: the first live shell of a load takes one lamp more. Word: he begins every load. Quiet: one thing a turn. */
export const MASKS = ['fog', 'wind', 'fingers', 'haste', 'thunder', 'word', 'quiet'] as const;
export type MaskId = (typeof MASKS)[number];
/** `given`: things at each load, of these `kinds`. `loads`: the first ones; all others are by chance. `dark`: after the last lamp comes one more hit. `keep`: what lies there stays from the round before. `gold`: one live shell of each load is. `masks`: whose rules hold. `wants`: one of the second seat's things at each load is that. */
export interface RoundRules { lamps: number; given: number; kinds: readonly ItemKind[]; loads: readonly Told[]; dark: boolean; masks: readonly MaskId[]; wants: ItemKind | null; keep: boolean; gold: boolean }
/** `shells`: the next one first. A secret: only match.ts may hold it. `told`: how many went in. `made`: how many things and shells there were, for their ids. `loads`: of this round. `first`: the seat that begins it. `way`: turns go to the next seat, or with the bell to the one before. `full`: so many things lie before each at most. `thunder`: the next live shell takes one lamp more. `used`: things in this turn, `paid`: those that did something for whoever used them. `own`: the player's shell that goes into the next load; `echo`: the next shell that is fired counts twice. `chalk`: what somebody wrote the next shell to be. `last`: the last thing anyone used in this round; `taken`: what a glove took, until it is used. */
export interface Table { seats: Seat[]; shells: Shell[]; spent: Shell[]; told: Told; sawn: boolean; thunder: boolean; used: number; paid: number; own: Special | null; echo: boolean; first: number; way: 1 | -1; full: number; made: number; rules: RoundRules; loads: number; chalk: { by: number; kind: ShellKind } | null; last: Copied | null; taken: number | null }
/** `saved`: by the umbrella. `sort`: what was special about it now; `echoed`: it counted twice. `items`: what salt took, `lit`: lamps by honey. */
export interface Shot { kind: ShellKind; sort: Sort | null; echoed: boolean; items: Thing[]; lit: number; lost: number; again: boolean; out: boolean; saved: boolean }

/** So many things lie before one player at most. */
export const FULL = 20;
/** So many shells the gun holds at most. */
export const HOLDS = 9;
/** The three rounds of the normal match. */
export const NORMAL: Record<Round, RoundRules> = {
  1: { lamps: 2, given: 0, kinds: [], loads: [{ live: 1, blank: 2 }, { live: 3, blank: 2 }], dark: false, masks: [], wants: null, keep: false, gold: false },
  2: { lamps: 4, given: 2, kinds: ITEMS.slice(0, 5), loads: [{ live: 1, blank: 1 }], dark: false, masks: [], wants: null, keep: false, gold: false },
  3: { lamps: 4, given: 4, kinds: NINE, loads: [], dark: true, masks: [], wants: null, keep: false, gold: false },
};
/** Of a kind in one hand-out. */
const ALIKE = 2;
/** Shells in a load by chance. */
const FEWEST = 2;
const MOST = 8;

const other = (kind: ShellKind): ShellKind => (kind === 'live' ? 'blank' : 'live');
/** What it was loaded as. */
export const loadedAs = ({ kind, turned }: Pick<Shell, 'kind' | 'turned'>): ShellKind => (turned ? other(kind) : kind);
/** What is special about it now: nothing while it is turned. */
export const sortOf = ({ sort, turned }: Pick<Shell, 'sort' | 'turned'>): Sort | null => (turned ? null : sort);
/** What a shell can be seen to be: live, blank, or what is special about it. */
export type Look = ShellKind | Sort;
export const lookOf = (s: Pick<Shell, 'kind' | 'sort' | 'turned'>): Look => sortOf(s) ?? s.kind;
export const countsAs = (l: Look): ShellKind => (l === 'live' || l === 'blank' ? l : COUNTS[l]);
export const alive = (s: Pick<Seat, 'lamps' | 'dark'>): boolean => s.lamps > 0 || s.dark;

export function newTable(slots: readonly number[], rules: RoundRules = NORMAL[1]): Table {
  const t: Table = { seats: slots.map((slot) => ({ slot, lamps: 0, max: 0, items: [], tied: null, dark: false, umbrella: false, lighter: false, trap: null, doll: false, blind: false })), shells: [], spent: [], told: { live: 0, blank: 0 }, sawn: false, thunder: false, used: 0, paid: 0, own: null, echo: false, first: 0, way: 1, full: slots.length > 2 ? FULL_OF_SEVERAL : FULL, made: 0, rules, loads: 0, chalk: null, last: null, taken: null };
  startRound(t, rules);
  return t;
}

/** All lamps lit, and nothing on the table but what may stay. `more`: what the first seat has besides, or each of them; `first`: the seat that begins; `plays`: the seats that play it, else all: whoever does not has nothing before them. */
export function startRound(t: Table, rules: RoundRules, more: More | readonly More[] = {}, first = 0, plays?: readonly number[]): void {
  const all: readonly More[] = Array.isArray(more) ? more : [more];
  t.seats.forEach((s, i) => {
    const own = all[i] ?? {};
    const lamps = plays && !plays.includes(i) ? 0 : Math.max(1, rules.lamps + (own.lamps ?? 0));
    Object.assign(s, { lamps, max: lamps, items: rules.keep ? s.items : [], tied: null, dark: false, umbrella: own.umbrella ?? false, lighter: own.lighter ?? false, trap: null, doll: false, blind: false } satisfies Omit<Seat, 'slot'>);
  });
  t.seats.forEach(({ items }, i) => { for (const kind of (all[i]?.things ?? []).slice(0, t.full - items.length)) items.push({ id: ++t.made, kind }); });
  Object.assign(t, { shells: [], spent: [], told: { live: 0, blank: 0 }, sawn: false, thunder: false, used: 0, paid: 0, own: null, echo: false, first, way: 1, rules, loads: 0, chalk: null, last: null, taken: null });
}

/** The rule of that mask holds. */
export const ruled = ({ masks }: Pick<RoundRules, 'masks'>, id: MaskId): boolean => masks.includes(id);

/** Who has the first turn of a load. */
export const beginner = (t: Table): number => t.seats[ruled(t.rules, 'word') ? 1 : t.first]!.slot;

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
  return t.seats.map((s, i) => {
    const { slot, items } = s;
    if (!alive(s)) return { slot, got: [], lost: 0 };
    const all: Thing[] = [];
    while (all.length < t.rules.given + (more[i] ?? 0)) {
      const kind = i === 1 && all.length === 0 && t.rules.wants ? t.rules.wants : pick(t.rules.kinds.filter((k) => all.filter((x) => x.kind === k).length < ALIKE), rng);
      all.push({ id: ++t.made, kind });
    }
    const got = all.slice(0, t.full - items.length);
    items.push(...got);
    return { slot, got, lost: all.length - got.length };
  });
}

/** Long fingers: one of the first seat's things goes to the other one. `kept`: there was room for it. */
export function steal(t: Table, rng: Rng): { thing: Thing; kept: boolean } | null {
  const [mine, his] = [t.seats[0]!.items, t.seats[1]!.items];
  if (mine.length === 0) return null;
  const [thing] = mine.splice(Math.floor(rng() * mine.length), 1) as [Thing];
  const kept = his.length < t.full;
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

/** New shells, none spent, a whole barrel and no handcuffs. The player's own one is on top of those that are told. */
export function loadGun(t: Table, rng: Rng): void {
  const told = t.rules.loads[t.loads] ?? byChance(rng);
  const kinds = [...Array<ShellKind>(told.live).fill('live'), ...Array<ShellKind>(told.blank).fill('blank')];
  const all: Omit<Shell, 'id'>[] = kinds.map((kind, i) => ({ kind, turned: false, spare: null, sort: t.rules.gold && i === 0 && kind === 'live' ? 'gold' : null }));
  if (t.own) all.push({ kind: COUNTS[t.own], turned: false, spare: null, sort: t.own });
  t.shells = shuffle(all, rng).map((s) => ({ id: ++t.made, ...s }));
  t.told = { ...told };
  t.spent = [];
  t.sawn = false;
  t.thunder = ruled(t.rules, 'thunder');
  t.used = t.paid = 0;
  t.loads++;
  t.chalk = null;
  for (const s of t.seats) Object.assign(s, { tied: null, blind: false });
}

export const seatOf = (t: Table, slot: number): Seat => {
  const s = t.seats.find((x) => x.slot === slot);
  if (!s) throw new Error(`nobody sits at ${slot}`);
  return s;
};
/** Those who are still in. */
export const left = (t: Table): Seat[] => t.seats.filter(alive);
/** All others, as their turns come after `slot`: round the table, the way it goes now. */
const after = (t: Table, slot: number): Seat[] => {
  const [n, from] = [t.seats.length, t.seats.findIndex((x) => x.slot === slot)];
  return Array.from({ length: n - 1 }, (_, i) => t.seats[(from + t.way * (i + 1) + n * n) % n]!);
};
/** The others who are still in, in that order. */
export const others = (t: Table, slot: number): Seat[] => after(t, slot).filter(alive);
/** The other one; of several the one whose turn comes next. */
export const foeOf = (t: Table, slot: number): Seat => others(t, slot)[0] ?? after(t, slot)[0]!;
/** Whom one may put handcuffs on now. */
export const cuffable = (t: Table, slot: number): Seat[] => others(t, slot).filter((s) => s.tied === null);

/** Whose eyes one may throw chili into now. */
const chiliable = (t: Table, slot: number): Seat[] => others(t, slot).filter((s) => !s.blind);
/** Whom that thing could be for now, if it is for somebody. */
export const targets = (t: Table, slot: number, kind: ItemKind): Seat[] => (kind === 'cuffs' ? cuffable(t, slot) : kind === 'chili' ? chiliable(t, slot) : []);

/** Why a thing cannot be used now; each is a key of the words. */
export type No = 'no_bell' | 'sawn_already' | 'no_tied' | 'no_freed' | 'no_last' | 'no_known' | 'no_dark' | 'no_steal' | 'no_wind' | 'no_quiet' | 'no_trap' | 'no_doll' | 'no_tube' | 'no_oil' | 'no_other' | 'no_chili' | 'no_chalk' | 'no_copy';
/** `seen`: the ids of the shells that player has seen. */
export function whyNot(t: Table, slot: number, kind: ItemKind, seen: ReadonlySet<number>): No | null {
  if (ruled(t.rules, 'quiet') && t.used > 0) return 'no_quiet';
  const me = seatOf(t, slot);
  switch (kind) {
    case 'saw': return t.sawn ? 'sawn_already' : null;
    case 'cuffs': return cuffable(t, slot).length > 0 ? null : others(t, slot).some((s) => s.tied === 'tied') ? 'no_tied' : 'no_freed';
    case 'bell': return others(t, slot).length < 2 ? 'no_bell' : null;
    case 'card': return t.shells.length < 2 ? 'no_last' : t.shells.slice(1).every((s) => seen.has(s.id)) ? 'no_known' : null;
    case 'matches': case 'remedy': return windy(t) ? 'no_wind' : me.dark ? 'no_dark' : null;
    case 'glove': return takeable(t, slot, seen).length === 0 ? 'no_steal' : null;
    case 'mirror': case 'cracker': return me.trap ? 'no_trap' : null;
    case 'driver': case 'shaker': return t.shells.length < 2 ? 'no_last' : null;
    case 'spare': return t.shells.length >= HOLDS ? 'no_tube' : null;
    case 'oil': return me.lamps < 2 ? 'no_oil' : null;
    case 'bag': return me.items.length < 2 ? 'no_other' : null;
    case 'chili': return chiliable(t, slot).length > 0 ? null : 'no_chili';
    case 'doll': return me.doll ? 'no_doll' : null;
    case 'chalk': return t.chalk ? 'no_chalk' : null;
    case 'carbon': return t.last === null ? 'no_copy' : whyNot(t, slot, t.last, seen);
    case 'magnifier': case 'tea': case 'coin': case 'dice': return null;
  }
}

/** What a thing has to be told before it is used: live or blank, which of one's own things goes, or which of the other one's comes. Carbon asks what the thing it copies asks. `several`: there is more than one whom handcuffs or chili could be for. */
export function asks(kind: ItemKind, last: Table['last'], several = false): 'kind' | 'thing' | 'theirs' | 'whom' | null {
  if (kind === 'carbon') return last && asks(last, null, several);
  if ((kind === 'cuffs' || kind === 'chili') && several) return 'whom';
  return kind === 'spare' || kind === 'chalk' ? 'kind' : kind === 'bag' ? 'thing' : kind === 'glove' ? 'theirs' : null;
}
/** `gives`: the thing that goes into the bag; `at`: whom it is for. */
export interface Answer { kind?: ShellKind; gives?: number; at?: number }

/** What a glove may take: the others' things that this player could use now, never a glove, nor carbon that would copy one. */
export const takeable = (t: Table, slot: number, seen: ReadonlySet<number>): Thing[] =>
  others(t, slot).flatMap((s) => s.items).filter(({ kind }) => kind !== 'glove' && !(kind === 'carbon' && t.last === 'glove') && whyNot(t, slot, kind, seen) === null);

/** The glove, or the carbon that copies one, is used up, and what it took is theirs. Null, and nothing done, if it may not. */
export function take(t: Table, slot: number, glove: number, id: number, seen: ReadonlySet<number>): Thing | null {
  const { items } = seatOf(t, slot);
  const at = items.findIndex((x) => x.id === glove && (x.kind === 'glove' || (x.kind === 'carbon' && t.last === 'glove')));
  const thing = takeable(t, slot, seen).find((x) => x.id === id);
  if (at < 0 || !thing) return null;
  const from = others(t, slot).find((s) => s.items.includes(thing))!.items;
  from.splice(from.indexOf(thing), 1);
  items.splice(at, 1, thing);
  t.taken = thing.id;
  return thing;
}

/** What a thing did. `place`: from 1, the chamber. `lit`, `lamps`: how many lamps more. `saved`: by the umbrella. `by`: who sees the shell the dice point at. `gone`: null when a doll did it, for nothing. `copy`: carbon did it. */
export type Used = Did & { copy?: true };
type Did =
  | { kind: 'magnifier'; shell: Shell }
  | { kind: 'card'; shell: Shell; place: number }
  | { kind: 'matches'; lit: number }
  | { kind: 'remedy'; lamps: number; out: boolean; saved: boolean }
  | { kind: 'cuffs' | 'chili'; at: number }
  | { kind: 'bell'; way: 1 | -1 }
  | { kind: 'spare'; shell: Shell; place: number }
  | { kind: 'oil'; shells: readonly Shell[] }
  | { kind: 'dice'; n: number; shell: Shell; place: number; by: number }
  | { kind: 'bag'; gone: Thing | null; got: Thing[] }
  | { kind: 'chalk'; says: ShellKind }
  | { kind: 'tea' | 'saw' | 'coin' | 'mirror' | 'cracker' | 'driver' | 'shaker' | 'doll' };

/** Uses it up. Null, and nothing done, when it is not theirs or cannot be used now. Nor without the answer it asks for. The shell that iced tea tips out comes with eject(); a glove is used with take(). `known`: the shells that either side has seen, so that they keep their places. */
export function use(t: Table, slot: number, id: number, seen: ReadonlySet<number>, rng: Rng, answer: Answer = {}, known: ReadonlySet<number> = seen): Used | null {
  const me = seatOf(t, slot);
  const at = me.items.findIndex((x) => x.id === id);
  const own = me.items[at]?.kind;
  if (!own || whyNot(t, slot, own, seen)) return null;
  const kind = own === 'carbon' ? t.last! : own;
  const asked = asks(kind, null);
  const gone = me.items.find((x) => x.id === answer.gives && x.id !== id);
  const may = targets(t, slot, kind);
  const for_ = answer.at === undefined && may.length === 1 ? may[0]!.slot : answer.at;
  if ((kind === 'cuffs' || kind === 'chili') && !may.some((s) => s.slot === for_)) return null;
  if (kind === 'glove' || (asked === 'kind' && !answer.kind) || (asked === 'thing' && !gone)) return null;
  me.items.splice(at, 1);
  t.used++;
  t.paid++;
  if (own !== 'carbon') t.last = t.taken === id ? 'glove' : kind; // what a glove takes is a part of its use
  t.taken = null;
  const did = act(t, me, kind, seen, rng, { kind: answer.kind, gone, at: for_ }, known);
  return own === 'carbon' ? { ...did, copy: true } : did;
}

/** What `kind` does for `me`. */
export function act(t: Table, me: Seat, kind: Exclude<Copied, 'glove'>, seen: ReadonlySet<number>, rng: Rng, answer: { kind?: ShellKind; gone?: Thing; at?: number }, known: ReadonlySet<number>): Used {
  const { slot } = me;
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
      const foe = answer.at === undefined ? foeOf(t, slot) : seatOf(t, answer.at);
      foe.tied = 'tied';
      return { kind, at: foe.slot };
    }
    case 'bell':
      t.way = t.way === 1 ? -1 : 1;
      return { kind, way: t.way };
    case 'saw':
      t.sawn = true;
      return { kind };
    case 'coin': {
      const shell = chamber(t);
      Object.assign(shell, { kind: other(shell.kind), turned: !shell.turned });
      return { kind };
    }
    case 'mirror': case 'cracker':
      me.trap = kind;
      return { kind };
    case 'driver':
      t.shells.push(t.shells.shift()!);
      return { kind };
    case 'shaker':
      t.shells = shuffle(t.shells, rng);
      return { kind };
    case 'spare': {
      const shell: Shell = { id: ++t.made, kind: answer.kind!, turned: false, spare: slot, sort: null };
      const from = t.shells.reduce((n, s, i) => (known.has(s.id) ? i + 1 : n), 0);
      const place = from + Math.floor(rng() * (t.shells.length - from + 1));
      t.shells.splice(place, 0, shell);
      return { kind, shell, place: place + 1 };
    }
    case 'oil': // a price, and no hit: no umbrella keeps this one
      me.lamps--;
      return { kind, shells: t.shells };
    case 'dice': {
      const n = 1 + Math.floor(rng() * 6);
      const there = t.shells[n - 1];
      return there ? { kind, n, shell: there, place: n, by: slot } : { kind, n, shell: chamber(t), place: 1, by: foeOf(t, slot).slot };
    }
    case 'bag': {
      const gone = answer.gone!;
      me.items.splice(me.items.indexOf(gone), 1);
      return { kind, gone, got: gets(t, me, rng, 2, ['bag']).got };
    }
    case 'chili': {
      const foe = answer.at === undefined ? foeOf(t, slot) : seatOf(t, answer.at);
      foe.blind = true;
      return { kind, at: foe.slot };
    }
    case 'doll':
      me.doll = true;
      return { kind };
    case 'chalk':
      t.chalk = { by: slot, kind: answer.kind! };
      return { kind, says: answer.kind! };
    case 'tea': return { kind };
  }
}

/** `n` things by chance for one of them, none of the kinds in `not`; `lost`: so many did not fit. */
export function gets(t: Table, s: Seat, rng: Rng, n: number, not: readonly ItemKind[] = []): { got: Thing[]; lost: number } {
  const kinds = t.rules.kinds.filter((k) => !not.includes(k));
  const all = Array.from({ length: n }, (): Thing => ({ id: ++t.made, kind: pick(kinds, rng) }));
  const got = all.slice(0, t.full - s.items.length);
  s.items.push(...got);
  return { got, lost: n - got.length };
}

/** With that mask no lamp can be lit, by anything. */
export const windy = (t: Pick<Table, 'rules'>): boolean => ruled(t.rules, 'wind');
export function light(s: Seat, n: number): number {
  const lit = Math.min(n, s.max - s.lamps);
  s.lamps += lit;
  return lit;
}

/** Where it goes dark after the last lamp, it is not over yet. */
export function putOut(t: Table, s: Seat, n: number): { lost: number; out: boolean; saved: boolean } {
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
export const takes = (t: Pick<Table, 'sawn' | 'thunder'> & Partial<Pick<Table, 'echo'>>, shell: Pick<Shell, 'sort' | 'turned'> | null = null): number =>
  (1 + (shell && sortOf(shell) === 'gold' ? 1 : 0) + (t.sawn ? 1 : 0) + (t.thunder ? 1 : 0)) * (t.echo ? 2 : 1);

/** Who fires after a blank of `by` at `at`. */
const nextIs = (t: Table, by: number, at: number): number => (by === at || foeOf(t, by).tied === 'tied' ? by : foeOf(t, by).slot);

/** The shell stays in the gun until eject(). An echo waits only for the first seat: with the other one it is gone. `rng`: what salt takes. */
export function shoot(t: Table, by: number, at: number, rng: Rng): Shot {
  const shell = chamber(t);
  const { kind } = shell;
  const sort = sortOf(shell);
  const echoed = t.echo;
  const n = takes(t, shell);
  const twice = echoed ? 2 : 1;
  t.echo = sort === 'echo' && nextIs(t, by, at) === t.seats[0]!.slot;
  const hit = seatOf(t, at);
  const shot: Shot = { kind, sort, echoed, items: [], lit: 0, lost: 0, out: false, saved: false, again: kind === 'blank' && by === at };
  if (sort === 'salt') return { ...shot, items: loses(t, hit, twice, rng) };
  if (sort === 'honey') return { ...shot, lit: windy(t) ? 0 : light(hit, twice) };
  if (kind === 'blank') return shot;
  t.thunder = false;
  return { ...shot, ...putOut(t, hit, n) };
}
/** So many things by chance go to the other side, as far as there is room. */
function loses(t: Table, hit: Seat, n: number, rng: Rng): Thing[] {
  const to = foeOf(t, hit.slot).items;
  const all = Array.from({ length: Math.min(n, hit.items.length) }, () => hit.items.splice(Math.floor(rng() * hit.items.length), 1)[0]!);
  to.push(...all.slice(0, t.full - to.length));
  return all;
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
  t.used = t.paid = 0;
  // Whoever is out cannot go on, also when all others are cuffed: then the first of those has the turn after all.
  for (let round = 0; round < (alive(seatOf(t, by)) ? 1 : 2); round++) for (const s of others(t, by)) {
    if (s.tied !== 'tied') {
      s.tied = null;
      return s.slot;
    }
    s.tied = 'freed';
  }
  return by;
}
