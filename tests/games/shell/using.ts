import { existsSync, readFileSync } from 'node:fs';
import { SkinnedMesh, Vector3, type BufferAttribute, type Object3D } from 'three';
import { BONES } from '../../../src/core/render/person/bones.ts';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { Player } from '../../../src/games/shell/render/seats.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import type { ItemKind, Seat, ShellKind } from '../../../src/games/shell/rules.ts';
import { choose, see, turnOf, whole } from './play.ts';

/** The surface of the figures, as the build has it: how a hand holds something is measured on what is drawn. */
export const figures = async (): Promise<void> => {
  await loadPeople('bowler', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));
};
export const SEATS = [0, 1] as const satisfies readonly Player[];
export const NAMES = ['the player', 'Dalang'] as const;
const LOAD: ShellKind[] = ['live', 'blank', 'live', 'blank'];

/** Dalang uses what he has when the test wants it: the scene is told the match with the seats changed over. */
const swapped = (v: ShellView, w: Player): ShellView => {
  if (w === 0) return v;
  const other = (slot: number): number => (slot === 0 ? 2 : 0);
  const [a, b] = v.seats as [ShellView['seats'][0], ShellView['seats'][0]];
  return {
    ...v, up: other(v.up), seats: [{ ...b, slot: 0 }, { ...a, slot: 2 }], dealt: v.dealt.map((d) => ({ ...d, slot: other(d.slot) })),
    aim: v.aim && { by: other(v.aim.by), at: other(v.aim.at) }, move: v.move && { ...v.move, by: other(v.move.by), at: v.move.at === null ? null : other(v.move.at), says: v.move.job === 'spare' ? 'hidden' : v.move.says, ...(v.move.job === 'mirror' || v.move.job === 'cracker' ? { job: 'mirror' as const, part: 'mirror' as const, secret: true, id: null } : {}) }, mine: null, chalk: v.chalk && { ...v.chalk, by: other(v.chalk.by) }, used: v.used && { ...v.used, by: other(v.used.by) },
  };
};
export interface Film { scene: ShellScene; m: ShellMatch; id: number; w: Player; thing(): Object3D | undefined; go(sec: number, along?: (t: number) => number, each?: () => void): void }
export function begin(kind: ItemKind, w: Player, o: { load?: ShellKind[]; lamps?: number; extra?: ItemKind[]; theirs?: ItemKind[]; seed?: number; seats?: Partial<Seat>[] } = {}): Film {
  const scene = new ShellScene();
  const m = whole({ round: 2, ...(o.seed ? { seed: o.seed } : {}), ...(o.seats ? { seats: o.seats } : {}), load: [o.load ?? LOAD], things: [[[kind, ...(o.extra ?? [])], o.theirs ?? []]] });
  const go: Film['go'] = (sec, along, each) => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      if (along) m.input(0, { kind: 'reach', along: along((i + 1) / 60) });
      const events = m.step(1 / 60);
      const v = swapped(see(m), w);
      scene.update(v, 1 / 60);
      for (const e of events) { // after the picture, as in the app
        const d = e.type === 'fx' ? e.data as { by?: number; at?: number; slot?: number } : null;
        const to = (n: number): number => (w ? (n === 0 ? 2 : 0) : n);
        scene.onEvent(d && e.type === 'fx' ? { ...e, data: { ...d, ...(d.by === undefined ? {} : { by: to(d.by) }), ...(d.at === undefined ? {} : { at: to(d.at) }), ...(d.slot === undefined ? {} : { slot: to(d.slot) }) } } : e);
      }
      scene.root.updateMatrixWorld(true);
      scene.camera(v);
      each?.();
    }
  };
  while (!turnOf(0)(see(m))) go(1 / 60);
  go(1.5);
  const { id } = see(m).seats[0]!.items[0]!;
  return { scene, m, id, w, go, thing: () => scene.root.getObjectByName(`item ${id}`) };
}
export const use = (f: Film): void => {
  choose(f.m, `item:${f.id}`);
  choose(f.m, 'use');
  const { asking } = see(f.m);
  if (asking) choose(f.m, asking.what === 'kind' ? 'live' : `gives:${see(f.m).seats[0]!.items.find((x) => x.id !== asking.id)!.id}`);
};
/** The whole movement by itself, until the hand is free. */
export function through(f: Film, each: () => void = () => {}, sec = 5): void {
  let [t, part] = [0, ''];
  f.go(sec, undefined, () => {
    const { move } = see(f.m);
    if (move && move.job !== 'pump') {
      if (move.part !== part) [part, t] = [move.part, -0.5];
      f.m.input(0, { kind: 'reach', along: byItself(move.part, Math.max(0, (t += 1 / 60))) });
    }
    each();
  });
}

/** How deep points of the hands are in something solid, m: `solid` says how far a point of the thing's own space is outside. */
export function depth(scene: ShellScene, w: Player, o: Object3D, solid: (p: Vector3) => number): number {
  let worst = 0;
  const scale = o.getWorldScale(new Vector3()).x;
  scene.sitters[w].root.traverse((x) => {
    if (!(x instanceof SkinnedMesh) || !x.visible) return;
    const [bone, weight] = [x.geometry.getAttribute('skinIndex'), x.geometry.getAttribute('skinWeight')] as [BufferAttribute, BufferAttribute];
    for (let i = 0; i < bone.count; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
      if (!/^(hand|f1|f2|thumb)/.test(BONES[bone.getComponent(i, best)]!)) continue;
      const p = x.localToWorld(x.getVertexPosition(i, new Vector3()));
      worst = Math.max(worst, -solid(o.worldToLocal(p)) * scale);
    }
  });
  return worst;
}
export const cylinder = (p: Vector3, r: number, low: number, high: number): number => Math.max(Math.hypot(p.x, p.z) - r, low - p.y, p.y - high);
export const box = (p: Vector3, at: Vector3, size: Vector3): number => Math.max(Math.abs(p.x - at.x) - size.x / 2, Math.abs(p.y - at.y) - size.y / 2, Math.abs(p.z - at.z) - size.z / 2);
