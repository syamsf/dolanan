import type { GameView } from '../game.ts';
import type { NextHit } from './person/swingTrack.ts';

export type { NextHit } from './person/swingTrack.ts';
export const TEAM_COLORS = ['#ff6a2b', '#2f86ff'] as const;
/** The shirts of two against two, by slot: partners wear the same colour, one of them a lighter one. */
export const TEAM_KITS = [TEAM_COLORS[0], '#ff9a55', TEAM_COLORS[1], '#64aaff'] as const;
/** Each player's own in a sport without teams, by slot. */
export const PLAYER_COLORS = [TEAM_COLORS[0], '#8a4fd8', TEAM_COLORS[1], '#12a594'] as const;

/** How a player takes the end of a point. */
export type Mood = 'cheer' | 'droop';

/** `winner`: who won the point just played; null once the next serve is due. */
export const moodAfter = (slot: number, winner: 0 | 1 | null): Mood | null =>
  winner === null ? null : (slot < 2 ? 0 : 1) === winner ? 'cheer' : 'droop';

/** The hit `slot` is about to make, if any. `serve`: how this game's serve starts, from the hand or with a toss. */
export function nextHit(view: GameView, slot: number, serve: 'hand' | 'toss'): NextHit | null {
  const c = view.contact;
  if (c?.slot === slot) {
    if (c.planned) return { ...c.planned, sure: true, ...(c.fooled ? { waiting: true } : {}) };
    return c.swung ? null : { inSec: c.inSec, pos: c.pos, sure: false };
  }
  const p = view.players.find((q) => q.slot === slot);
  return p && serve === 'hand' && view.serveWaitSlot === slot ? { inSec: Infinity, pos: p.pos, sure: false, serve: true } : null;
}
