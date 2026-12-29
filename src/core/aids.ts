import { sideOf, type Side } from './follow.ts';
import type { GameView } from './game.ts';
import type { Vec3 } from './vec.ts';

const RING = {
  /** Shown from this long before the contact ... */
  lead: 1.0,
  /** ... to this long after it, s. */
  linger: 0.1,
  /** The outer ring starts this many inner-ring sizes bigger. */
  spread: 3.6,
  /** A swing this close to the contact is still a good one, s. */
  near: 0.15,
} as const;

/** What to show the human players: when to swing, where the shot lands, and who is about to smash. */
export interface Aids {
  /** `scale`: the outer ring's size relative to the inner one, 1 at the ideal moment. */
  ring: { pos: Vec3; scale: number; tone: 'far' | 'near' | 'now' } | null;
  landing: Vec3 | null;
  /** Slot of the AI player to mark. */
  warn: number | null;
}

/** The aids for the people on `side`, or on both when they share one picture: someone may join on either during a match. */
export function aidsFor(view: GameView, isHuman: (slot: number) => boolean, side: Side | 'both'): Aids {
  const aids: Aids = { ring: null, landing: null, warn: null };
  if (view.paused) return aids;
  const helps = (team: Side): boolean => (side === 'both' || side === team) && view.players.some((p) => p.team === team && isHuman(p.slot));

  const c = view.contact;
  if (c && !c.swung && !c.hidden && helps(sideOf(c.slot)) && isHuman(c.slot) && c.inSec <= RING.lead && c.inSec >= -RING.linger) {
    const off = Math.abs(c.inSec);
    aids.ring = {
      pos: c.pos,
      scale: 1 + RING.spread * Math.max(0, c.inSec / RING.lead),
      tone: off <= c.perfectSec ? 'now' : off <= RING.near ? 'near' : 'far',
    };
  }
  if (view.landing && helps(view.landing.team)) aids.landing = view.landing.pos;
  const from = view.players.find((p) => p.slot === view.threat?.slot);
  if (from && !isHuman(from.slot) && helps(from.team === 0 ? 1 : 0)) aids.warn = from.slot;
  return aids;
}
