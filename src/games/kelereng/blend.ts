import { mix } from '../../core/online/blend.ts';
import type { KelerengView, MarbleView } from './match.ts';

const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const roll = (p: MarbleView, q: MarbleView, k: number): MarbleView => (p.gone || q.gone ? p : { ...p, x: mix(p.x, q.x, k), y: mix(p.y, q.y, k), z: mix(p.z, q.z, k) });

/** Whoever aims at this screen sees their aim as late as it is known. */
export function blendKelereng(a: KelerengView, b: KelerengView, k: number, newest: KelerengView, here?: readonly number[]): KelerengView {
  const men = a.men.map((m, i) => ({ ...m, x: mix(m.x, b.men[i]!.x, k), z: mix(m.z, b.men[i]!.z, k) }));
  if (a.phase !== b.phase || a.turn !== b.turn || a.round !== b.round || b.since < a.since) return { ...a, men };
  const own = a.phase === 'aim' && newest.phase === 'aim' && newest.turn === a.turn && newest.round === a.round && newest.since >= a.since && here?.includes(a.turn);
  const now = own ? newest : null;
  return {
    ...a, men, since: mix(a.since, b.since, k), drawn: mix(a.drawn, b.drawn, k), aim: now?.aim ?? turn(a.aim, b.aim, k), power: now ? now.power : a.power === null || b.power === null ? a.power : mix(a.power, b.power, k),
    stand: { x: mix(a.stand.x, b.stand.x, k), z: mix(a.stand.z, b.stand.z, k), turn: turn(a.stand.turn, b.stand.turn, k) }, from: { x: mix(a.from.x, b.from.x, k), z: mix(a.from.z, b.from.z, k) },
    row: a.row.map((m, i) => roll(m, b.row[i]!, k)), own: a.own.map((m, i) => roll(m, b.own[i]!, k)),
  };
}
