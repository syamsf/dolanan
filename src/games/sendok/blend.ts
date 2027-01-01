import { mix } from '../../core/online/blend.ts';
import type { ManView, SendokView } from './match.ts';

const man = (a: ManView, b: ManView, k: number): ManView => (a.does !== b.does || b.t < a.t ? a : {
  ...a, t: mix(a.t, b.t, k), z: mix(a.z, b.z, k), v: mix(a.v, b.v, k), mx: mix(a.mx, b.mx, k), my: mix(a.my, b.my, k), h: mix(a.h, b.h, k), hung: mix(a.hung, b.hung, k), tx: mix(a.tx, b.tx, k), ty: mix(a.ty, b.ty, k),
});
/** Whoever carries a marble at this screen sees it as late as it is known: it has to be caught in time. */
export function blendSendok(a: SendokView, b: SendokView, k: number, newest: SendokView, here?: readonly number[]): SendokView {
  if (a.phase !== b.phase || a.heat !== b.heat || b.since < a.since) return a;
  const own = newest.phase === a.phase && newest.heat === a.heat;
  return { ...a, since: mix(a.since, b.since, k), men: a.men.map((m, i) => { const n = newest.men[i]!; return own && n.does === m.does && m.hand !== null && here?.includes(m.hand) ? n : man(m, b.men[i]!, k); }) };
}
