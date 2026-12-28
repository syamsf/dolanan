import type { Rng } from '../../core/rng.ts';
import { act, foeOf, gets, light, others, putOut, seatOf, whyNot, windy, type Copied, type Seat, type Shell, type Shot, type Table, type Thing, type Used, targets } from './rules.ts';

/** What the twelve things of a run do to each other, and to a shot. */

/** Whose firecracker waits for what `slot` picks up: of several the one whose turn comes next. */
export const crackerOf = (t: Table, slot: number): Seat | null => others(t, slot).find((s) => s.trap === 'cracker') ?? null;

/** The other one's firecracker goes off under the thing that was just picked up: it is gone, unused, and that was the thing of this turn, for which nothing is paid. Null: there is none. */
export function burst(t: Table, slot: number, id: number): Thing | null {
  const foe = crackerOf(t, slot);
  const { items } = seatOf(t, slot);
  const at = items.findIndex((x) => x.id === id);
  if (!foe || at < 0) return null;
  foe.trap = null;
  t.used++;
  t.taken = null;
  return items.splice(at, 1)[0]!;
}

/** The mirror of whoever was hit takes one lamp from the shooter, whatever the shot took. Null: there is none, or whoever it belongs to has no lamp left. */
export function throwsBack(t: Table, shot: Shot, by: number, at: number): { lost: number; out: boolean; saved: boolean } | null {
  return mirrors(t, shot, by, at) ? returns(t, by) : null;
}
/** The mirror under the cloth of whoever was hit rises: it is used up. It does not answer salt, which takes no lamp. */
export function mirrors(t: Table, shot: Shot, by: number, at: number): boolean {
  const hit = seatOf(t, at);
  if (shot.kind !== 'live' || shot.sort === 'salt' || by === at || hit.trap !== 'mirror' || hit.lamps < 1) return false;
  hit.trap = null;
  return true;
}
/** What it threw back is there: a lamp of the one who fired. */
export const returns = (t: Table, by: number): { lost: number; out: boolean; saved: boolean } => putOut(t, seatOf(t, by), 1);

/** The leech lights so many, and until there are so many, also more than there were at the start. */
const DRINKS = { lamps: 2, most: 5 } as const;
/** How many lamps the black leech of whoever fired would light: it drinks from a live shot at the other one. */
export const thirsty = (t: Table, shot: Pick<Shot, 'kind'>, by: number, at: number): number => (shot.kind === 'live' && by !== at && !windy(t) ? Math.max(0, Math.min(DRINKS.lamps, DRINKS.most - seatOf(t, by).lamps)) : 0);
/** It lights them. How many. */
export function leeches(t: Table, shot: Pick<Shot, 'kind'>, by: number, at: number): number {
  const s = seatOf(t, by);
  const n = thirsty(t, shot, by, at);
  s.max = Math.max(s.max, s.lamps + n);
  return light(s, n);
}

/** What a doll can do after somebody. The old remedy is not among them: it might kill whoever the doll belongs to, unasked. */
export const COPIES = ['magnifier', 'matches', 'cuffs', 'oil', 'bag', 'chili', 'card', 'mirror', 'cracker'] as const satisfies readonly Copied[];
type Doable = (typeof COPIES)[number];
const copied = (kind: Used['kind']): kind is Doable => (COPIES as readonly string[]).includes(kind);

/**
 * `by` has used something, and the doll of the other one does the same for its owner. Null: there is none, or it goes on waiting. Oil costs it no lamp, and the bag nothing that goes in.
 * `seen`: the shells its owner has seen.
 */
export function copies(t: Table, { kind }: Pick<Used, 'kind'>, by: number, rng: Rng, seen: ReadonlySet<number>, owner = foeOf(t, by)): Used | null {
  if (!owner.doll || !copied(kind) || t.shells.length === 0) return null;
  // Oil and the bag cost nothing here, so what they ask for does not stand in the way; nor does a mask that allows one thing a turn.
  const free = kind === 'oil' || kind === 'bag';
  if (!free && whyNot({ ...t, used: 0 }, owner.slot, kind, seen) !== null) return null;
  if ((kind === 'cuffs' || kind === 'chili') && !targets(t, owner.slot, kind).some((s) => s.slot === by)) return null; // it does that to whoever did it, and they have it already
  if (kind === 'matches' && owner.lamps === owner.max) return null;
  if (owner.blind && (kind === 'magnifier' || kind === 'card' || kind === 'oil')) return null; // chili in the eyes: they would see nothing
  owner.doll = false;
  if (kind === 'oil') return { kind, shells: t.shells, copy: true };
  if (kind === 'bag') return { kind, gone: null, got: gets(t, owner, rng, 2, ['bag']).got, copy: true };
  return { ...act(t, owner, kind, seen, rng, { at: by }, seen), copy: true };
}
/** Of several dolls only one does it: that of the one whose turn comes next, if it can. */
export function doll(t: Table, used: Pick<Used, 'kind'> & { at?: number }, by: number, rng: Rng, seen: (slot: number) => ReadonlySet<number>): { owner: number; did: Used } | null {
  for (const s of others(t, by)) {
    const did = s.doll ? copies(t, used, by, rng, seen(s.slot), s) : null;
    if (did) return { owner: s.slot, did };
  }
  return null;
}

/** `out` is out of the gun: was it what somebody wrote there? Whoever was right gets two things. Null: nothing was written. */
export function readsChalk(t: Table, out: Pick<Shell, 'kind'>, rng: Rng): { by: number; right: boolean; got: Thing[]; lost: number } | null {
  if (!t.chalk) return null;
  const { by, kind } = t.chalk;
  t.chalk = null;
  const right = kind === out.kind;
  return { by, right, ...(right ? gets(t, seatOf(t, by), rng, 2) : { got: [], lost: 0 }) };
}
