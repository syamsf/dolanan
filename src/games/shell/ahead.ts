import type { Act, Sight } from './dealer.ts';
import { unseen } from './mind.ts';
import { ruled, takes, type ItemKind, type Seat, type ShellKind } from './rules.ts';

/** In lamps: a thing that is kept, a third shell that is known, being in the dark, that the other one begins the next load, and a round. Fitted to win. */
const WORTH = { thing: 0.36, known: 0.6, dark: 0.45, begins: 0.2, round: 10 };
/** Further ahead a shot is worth so much of what its odds say. */
const FAR = 0.88;
/** So many things he thinks through before a shot. */
const DEEP = 2;

/** The table as he imagines it. `live`, `all`: of the shells he has not seen. `next`: what he has seen, by place. `quiet`: one thing a turn, `mute`: and that was it. */
interface Dream {
  mine: number; his: number; most: number; canDark: boolean;
  live: number; all: number; left: number; next: readonly (ShellKind | undefined)[]; turned: boolean;
  sawn: boolean; thunder: boolean; tied: boolean; free: boolean; begins: boolean; quiet: boolean; mute: boolean;
  things: readonly ItemKind[]; takes: readonly ItemKind[];
}

const lit = (s: Pick<Seat, 'dark' | 'lamps'>): number => (s.dark ? WORTH.dark : s.lamps);
const worth = (d: Dream): number => (d.his <= 0 ? WORTH.round : d.mine <= 0 ? -WORTH.round : 0) + d.mine - d.his + WORTH.thing * d.things.length;
const chanceOf = (d: Dream): number => {
  if (d.next[0]) return d.next[0] === 'live' ? 1 : 0;
  const p = d.all > 0 ? Math.min(1, Math.max(0, d.live / d.all)) : 0.5;
  return d.turned ? 1 - p : p;
};
/** The lamps after `n` went out. */
const less = (d: Dream, lamps: number, n: number): number => (lamps <= WORTH.dark ? 0 : lamps - n > 0 ? lamps - n : d.canDark ? WORTH.dark : 0);

/** The shell in the chamber was of this kind, and is out. */
function out(d: Dream, kind: ShellKind): Dream {
  const seen = d.next[0] !== undefined;
  const loaded = d.turned ? (kind === 'live' ? 'blank' : 'live') : kind;
  return { ...d, live: d.live - (!seen && loaded === 'live' ? 1 : 0), all: d.all - (seen ? 0 : 1), left: d.left - 1, next: d.next.slice(1), turned: false };
}
/** The average over both kinds the shell in the chamber may be. */
function either(d: Dream, then: (kind: ShellKind) => number): number {
  const p = chanceOf(d);
  return (p > 0 ? p * then('live') : 0) + (p < 1 ? (1 - p) * then('blank') : 0);
}

/** A new load comes, and someone begins it. */
const empty = (d: Dream): number => worth(d) + (d.begins ? WORTH.begins : -WORTH.begins);

/** His turn is over: what the other one's next shot takes from him. */
function passed(d: Dream, deep: number): number {
  if (d.mine <= 0 || d.his <= 0) return worth(d);
  if (d.left === 0) return empty(d);
  if (d.tied) return best({ ...d, tied: false, free: false, mute: false }, deep - 1).worth;
  const p = chanceOf(d);
  return p * worth({ ...d, mine: less(d, d.mine, takes({ ...d, sawn: false })) }) + (1 - p) * worth(d);
}

function shoot(d: Dream, self: boolean, deep: number): number {
  return either(d, (kind) => {
    const after = { ...out(d, kind), sawn: false, thunder: d.thunder && kind === 'blank' };
    if (kind === 'blank') return self && after.left > 0 ? best(after, deep - 1).worth : passed(after, deep);
    const n = takes(d);
    return passed(self ? { ...after, mine: less(d, d.mine, n) } : { ...after, his: less(d, d.his, n) }, deep);
  });
}

function using(d: Dream, kind: ItemKind, deep: number): number {
  const at = d.things.indexOf(kind);
  const had = { ...d, mute: d.quiet, things: d.things.filter((_, i) => i !== at) };
  const then = (next: Dream): number => best(next, deep - 1).worth;
  switch (kind) {
    case 'magnifier': return either(d, (k) => then({ ...look(had, k), next: [k, ...had.next.slice(1)] }));
    case 'tea': return either(d, (k) => {
      const next = out(had, k);
      return next.left > 0 ? then(next) : empty(next);
    });
    case 'matches': return then({ ...had, mine: Math.min(d.most, d.mine + 1) });
    case 'remedy': return 0.5 * then({ ...had, mine: Math.min(d.most, d.mine + 2) }) + 0.5 * (less(d, d.mine, 1) > 0 ? then({ ...had, mine: less(d, d.mine, 1) }) : -WORTH.round);
    case 'saw': return then({ ...had, sawn: true });
    case 'cuffs': return then({ ...had, tied: true, free: false });
    case 'coin': return then({ ...had, turned: !d.turned, next: d.next[0] ? [d.next[0] === 'live' ? 'blank' : 'live', ...d.next.slice(1)] : d.next });
    case 'card': return then(had) + (d.left >= 3 ? WORTH.known : 0); // that he then knows more is worth something later
    case 'glove': return Math.max(...[...new Set(d.takes)].map((k) => using({ ...had, things: [...had.things, k], takes: d.takes.filter((x) => x !== k) }, k, deep)));
    default: return -Infinity; // the twelve of a run: there he goes by what is clear
  }
}
/** Seen now, it is no longer one of the unseen. */
function look(d: Dream, kind: ShellKind): Dream {
  if (d.next[0]) return d;
  const loaded = d.turned ? (kind === 'live' ? 'blank' : 'live') : kind;
  return { ...d, live: d.live - (loaded === 'live' ? 1 : 0), all: d.all - 1 };
}

function may(d: Dream, kind: ItemKind): boolean {
  switch (kind) {
    case 'saw': return !d.sawn;
    case 'cuffs': return d.free;
    case 'card': return d.left > 1;
    case 'matches': case 'remedy': return d.mine > WORTH.dark && d.mine < d.most;
    case 'magnifier': return !d.next[0];
    case 'glove': return d.takes.length > 0;
    case 'tea': case 'coin': return true;
    default: return false;
  }
}

type Choice = ItemKind | 'other' | 'self';
function best(d: Dream, deep: number): { what: Choice; worth: number } {
  if (d.mine <= 0 || d.his <= 0 || d.left <= 0) return { what: 'other', worth: worth(d) };
  if (deep < 0) { // no further: just the odds
    const p = chanceOf(d);
    return { what: 'other', worth: worth(d) + Math.max(p, 0.5 * (1 - p)) * FAR };
  }
  let top: { what: Choice; worth: number } = { what: 'other', worth: shoot(d, false, deep) };
  const self = shoot(d, true, deep);
  if (self > top.worth) top = { what: 'self', worth: self };
  if (deep > 0 && !d.mute) for (const kind of new Set(d.things)) {
    if (!may(d, kind)) continue;
    const w = using(d, kind, deep);
    if (w > top.worth + 1e-9) top = { what: kind, worth: w };
  }
  return top;
}

/** What the next moves may bring, weighed for everything he can do now. `even`: the shot he takes when both are worth the same. */
export function ahead(s: Sight, even: Act): Act {
  const { mine, other, mind } = s;
  const seen = [...mind.seen];
  const d: Dream = {
    mine: lit(mine), his: lit(other), most: mine.max, canDark: s.rules.dark, ...unseen(mind),
    left: mind.left, next: Array.from({ length: Math.max(0, ...seen.map(([at]) => at + 1)) }, (_, at) => mind.seen.get(at)), turned: mind.turned.has(0),
    sawn: s.sawn, thunder: s.thunder, begins: s.begins, quiet: ruled(s.rules, 'quiet'), mute: false, tied: other.tied === 'tied', free: s.cuffs !== null,
    things: s.can.map((x) => x.kind), takes: s.takes.map((x) => x.kind),
  };
  const { what } = best(d, DEEP);
  if (what === 'other' || what === 'self') return Math.abs(shoot(d, false, DEEP) - shoot(d, true, DEEP)) < 1e-9 ? even : { do: 'shoot', at: what === 'self' ? mine.slot : other.slot };
  const thing = s.can.find((x) => x.kind === what)!;
  const whom = (kind: ItemKind): { answer?: { at: number } } => {
    const at = kind === 'cuffs' ? s.cuffs : kind === 'chili' ? s.chili : null;
    return at === null ? {} : { answer: { at } };
  };
  if (what !== 'glove') return { do: 'use', id: thing.id, ...whom(what) };
  const worths = [...new Set(d.takes)].map((k) => ({ k, w: using({ ...d, things: [...d.things.filter((x, i) => i !== d.things.indexOf('glove')), k], takes: d.takes.filter((x) => x !== k) }, k, DEEP) }));
  const { k } = worths.reduce((a, b) => (b.w > a.w ? b : a));
  return { do: 'use', id: thing.id, take: s.takes.find((x) => x.kind === k)!.id, ...whom(k) };
}
