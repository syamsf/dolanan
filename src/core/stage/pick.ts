import type { PlayerInput } from '../game.ts';
import type { Flick } from './hand.ts';

/** How long there is to choose, s; and no move counts before `from`: it was still for what came before. */
export const PICKING = { sec: 20, from: 0.4 } as const;
/** What the phone says meanwhile. */
export const PICK_HOW = ['Swing left or right to choose, then swing down to take it.', 'Ayun ke kiri atau kanan untuk memilih, lalu ayun ke bawah untuk mengambil.'] as const;

/** One of a row of cards is chosen: sideways to another one, down (or a push, or Space) takes it. Whether it is taken. */
export function picks(at: number[], slot: number, many: number, f: Flick | null, since: number): 'moved' | 'taken' | null {
  if (since > PICKING.sec) return 'taken';
  if (!f || since < PICKING.from) return null;
  if (f.push || f.way === 'down') return 'taken';
  if (f.way === 'up') return null;
  at[slot] = Math.min(many - 1, Math.max(0, at[slot]! + (f.way === 'right' ? 1 : -1)));
  return 'moved';
}
/** Which card was clicked on, if this is that. */
export function clicked(i: PlayerInput, many: number): number | null {
  const n = i.kind === 'choose' ? /^card:(\d+)$/.exec(i.what)?.[1] : undefined;
  return n !== undefined && Number(n) < many ? Number(n) : null;
}
