/** What the tests of the larger table have in common. */
import type { Object3D, Vector3 } from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import { FULL_VIEW, type View } from '../../../src/core/follow.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TEN, type ItemKind } from '../../../src/games/shell/rules.ts';
import { v3 } from './film.ts';
import { table, type Setup } from './pair.ts';
import { see } from './play.ts';

export const people = (): Promise<void> => loadPeople('bowler', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));

export type N = 3 | 4;
export const TV = FULL_VIEW[0]!;
export const eyesOf = (slot: number): View => ({ side: slot < 2 ? 0 : 1, camera: 'solo', slot });
export const from = (view: View): ShellScene => { const s = new ShellScene(); s.from(view); return s; };
export const free = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.taking && !v.asking;
export const headOf = (s: { root: Object3D }): Vector3 => s.root.getObjectByName('head')!.getWorldPosition(v3(0, 0, 0)).add(v3(0, 0.2, 0));
export const named = (scene: ShellScene, of: RegExp): Object3D[] => { const l: Object3D[] = []; scene.root.traverseVisible((o) => { if (of.test(o.name)) l.push(o); }); return l; };
export const at = (o: Object3D): Vector3 => o.getWorldPosition(v3(0, 0, 0));
export const flat = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
export const many = (n: number): ItemKind[] => Array.from({ length: n }, (_, i) => TEN[i % TEN.length]!);
/** A match in which `slot` begins. */
export function begins(n: 2 | N, slot: number, o: Setup): ShellMatch {
  for (let seed = 1; ; seed++) { const m = table(n, { ...o, seed }); if (see(m).up === slot) return m; }
}
export const slots = (n: number): number[] => [0, 1, 2, 3].slice(0, n);
export const VIEWS = ([3, 4] as const).flatMap((n) => [['from the side', n, TV] as const, ...slots(n).map((s) => [`from slot ${s}`, n, eyesOf(s)] as const)]);

/** The slots in the order in which they are drawn. */
export function order(view: View, n: number): number[] { const s = view.slot ?? 0; return slots(n).map((i) => (i + s) % n); }

