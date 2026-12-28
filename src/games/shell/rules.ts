import type { Rng } from '../../core/rng.ts';

export type ShellKind = 'live' | 'blank';
export interface Thing { id: number; kind: 'saw' }
export interface Seat { slot: number; lamps: number; max: number; items: Thing[] }
/** `shells`: the next one first. A secret: only match.ts may hold it. `made`: how many things were given out, for their ids. */
export interface Table { seats: Seat[]; shells: ShellKind[]; spent: ShellKind[]; sawn: boolean; made: number }
export interface Shot { kind: ShellKind; lost: number; again: boolean; out: boolean }

export const LAMPS = 3;
export const SHELLS = 5;

export function newTable(slots: readonly number[]): Table {
  return { seats: slots.map((slot) => ({ slot, lamps: LAMPS, max: LAMPS, items: [] })), shells: [], spent: [], sawn: false, made: 0 };
}

export function shuffle<T>(all: readonly T[], rng: Rng): T[] {
  const out = [...all];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** New shells, none spent, and a saw for the player who has none. */
export function loadGun(t: Table, rng: Rng): void {
  const live = rng() < 0.5 ? 2 : 3;
  t.shells = shuffle(Array.from({ length: SHELLS }, (_, i): ShellKind => (i < live ? 'live' : 'blank')), rng);
  t.spent = [];
  t.sawn = false;
  const own = t.seats.find((s) => s.slot === 0);
  if (own && !own.items.some((i) => i.kind === 'saw')) own.items.push({ id: ++t.made, kind: 'saw' });
}

const seatOf = (t: Table, slot: number): Seat => {
  const s = t.seats.find((x) => x.slot === slot);
  if (!s) throw new Error(`nobody sits at ${slot}`);
  return s;
};

/** False, and nothing done, when it is not theirs or the barrel is short already. */
export function sawOff(t: Table, slot: number, id: number): boolean {
  const { items } = seatOf(t, slot);
  const at = items.findIndex((i) => i.id === id && i.kind === 'saw');
  if (at < 0 || t.sawn) return false;
  items.splice(at, 1);
  t.sawn = true;
  return true;
}

/** The shell stays in the gun until eject(). */
export function shoot(t: Table, by: number, at: number): Shot {
  const kind = t.shells[0];
  if (!kind) throw new Error('the gun is empty');
  const hit = seatOf(t, at);
  const lost = kind === 'live' ? Math.min(hit.lamps, t.sawn ? 2 : 1) : 0;
  hit.lamps -= lost;
  return { kind, lost, again: kind === 'blank' && by === at, out: hit.lamps === 0 };
}

/** The shell in the chamber goes to `spent`; the barrel is whole again. */
export function eject(t: Table): ShellKind {
  const kind = t.shells.shift();
  if (!kind) throw new Error('the gun is empty');
  t.spent.push(kind);
  t.sawn = false;
  return kind;
}

/** The chance that the next one is live, for whoever has counted. */
export function chanceLive(t: Table): number {
  return t.shells.length ? t.shells.filter((s) => s === 'live').length / t.shells.length : 0;
}
