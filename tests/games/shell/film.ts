import { Box3, Mesh, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { expect } from 'vitest';
import type { CameraPose, GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { GUN } from '../../../src/games/shell/render/gun.ts';
import type { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import { choose, see, turnOf } from './play.ts';

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export const place = (o: Object3D, at = v3(0, 0, 0)): Vector3 => {
  o.updateWorldMatrix(true, false);
  return o.localToWorld(at.clone());
};

/** One picture, and then what happened until then: in this order, as the app does it (src/host/main.ts, frame). */
export function frame(scene: ShellScene, m: ShellMatch, fps = 60, heard: GameEvent[] = []): CameraPose {
  const events = m.step(1 / fps);
  scene.update(m.view.scene, 1 / fps);
  for (const e of events) { scene.onEvent(e); heard.push(e); }
  scene.root.updateMatrixWorld(true);
  return scene.camera(m.view.scene);
}
/** Pictures until `of`; the last one. */
export function film(scene: ShellScene, m: ShellMatch, of: (v: ShellView) => boolean, each: (v: ShellView, c: CameraPose) => void = () => {}, fps = 60): CameraPose {
  let c = frame(scene, m, fps);
  for (let i = 0; i < 60 * fps && !of(see(m)); i++) each(see(m), c = frame(scene, m, fps));
  expect(of(see(m)), 'it came to that').toBe(true);
  return c;
}
export const wait = (sec: number) => { let left = sec * 60; return (): boolean => left-- <= 0; };

/** Someone who plays anyhow: at Dalang or at themselves, often with the saw, which they put back now and then. */
export function anyhow(m: ShellMatch, seed: number): () => void {
  const rng = createRng(seed);
  let [t, due, stop] = [0, 0, 99];
  return () => {
    const v = see(m);
    t += 1 / 60;
    if (turnOf(0)(v)) {
      if (t < due) return;
      due = t + 0.6 + rng();
      const saw = v.seats[0]!.items[0];
      if (saw && !v.sawn && rng() < 0.6) {
        choose(m, `item:${saw.id}`);
        choose(m, 'use');
        stop = rng() < 0.3 ? 0.2 + 0.6 * rng() : 99;
      } else choose(m, rng() < 0.5 ? 'at:0' : 'at:2');
    } else if (v.move?.by === 0 && v.move.job === 'saw') {
      if (v.move.k > stop) choose(m, 'back');
      m.input(0, { kind: 'reach', along: Math.sin(t * 8) * 1.1 });
    } else if (v.phase.name === 'count' && rng() < 0.002) choose(m, 'skip');
  };
}

/** How far the palm is from the outside of a round thing: from `a` to `b` in the space of `o`, and `r` thick. */
export function gap(palm: Vector3, o: Object3D, a: Vector3, b: Vector3, r: number): number {
  const [p, q] = [place(o, a), place(o, b)];
  const way = q.clone().sub(p);
  const k = Math.min(1, Math.max(0, palm.clone().sub(p).dot(way) / way.lengthSq()));
  return Math.max(0, palm.distanceTo(p.addScaledVector(way, k)) - r);
}
const HANDLE = [v3(0.06, 0.008, -0.03), v3(0.06, 0.008, 0.022)] as const;
const BLADE = [v3(-0.06, 0.008, 0.0125), v3(0.04, 0.008, 0.0125)] as const;
const GRIP = [GUN.grip.clone().addScaledVector(GUN.up, 0.04), GUN.grip.clone().addScaledVector(GUN.up, -0.04)] as const;
const slide = (back: number): [Vector3, Vector3] => [-0.065, 0.065].map((z) => v3(0, -0.014, GUN.slide(back) + z)) as [Vector3, Vector3];

/** Points on the head and the chest of the figure, as large as it is drawn: there are only bones here. */
const BALL = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => v3(x, y, z)))).filter((p) => p.length() > 0).map((p) => p.normalize());
const BODY = [['head', v3(0, 0.206, 0.024), v3(0.22, 0.21, 0.21)], ['chest', v3(0, 0.12, -0.008), v3(0.17, 0.16, 0.1)]] as const;
/** Who the gun goes through. The player's own head is not there to be seen, but their eyes are. */
export function through(scene: ShellScene, eyes: Vector3): string[] {
  const boxes: { o: Mesh; box: Box3 }[] = [];
  scene.gun.root.traverse((o) => { if (o instanceof Mesh && o.visible) boxes.push({ o, box: new Box3().setFromBufferAttribute(o.geometry.getAttribute('position')) }); });
  const near = (at: Vector3, d = 0): boolean => boxes.some(({ o, box }) => box.distanceToPoint(o.worldToLocal(at.clone())) <= d);
  return [...(near(eyes, 0.05) ? ['the eyes'] : []), ...(scene.loader === 1 ? scene.sitters : [...scene.sitters, scene.sitter(scene.loader)]).flatMap((s, w) => BODY.flatMap(([bone, middle, size]) => (w === 0 && bone === 'head' && scene.eyes ? [] : BALL.flatMap((p) =>
    (near(s.root.getObjectByName(bone)!.localToWorld(p.clone().multiply(size).add(middle))) ? [`${w} ${bone}`] : [])))))];
}
export const lens = (c: CameraPose): PerspectiveCamera => {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.03, 200);
  cam.position.copy(c.pos as Vector3);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  return cam;
};
export const sees = (c: CameraPose, at: Vector3): boolean => {
  const p = at.clone().project(lens(c));
  return p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95;
};
export const shells = (scene: ShellScene): Object3D[] => scene.loose.root.children.filter((o) => o.name === 'shell');

/** What has to be right in every picture. */
export function right(scene: ShellScene, v: ShellView, c: CameraPose, n: number, held: Record<string, number>): void {
  const when = `${v.phase.name} ${v.phase.t.toFixed(2)} of ${v.up}`;
  for (const x of [c.pos.x, c.pos.y, c.pos.z, c.look.x, c.look.y, c.look.z, c.fov, c.roll ?? 0]) if (!Number.isFinite(x)) throw new Error(`the camera is nowhere: ${when}`);
  if (c.pos.y < TOP + 0.1) throw new Error(`the camera is under the table: ${when}`);
  if (c.pos.z < -2.5) throw new Error(`the camera is behind the cloth: ${when}`);
  if (n % 10 === 0) scene.root.traverse((o) => { if (!o.matrixWorld.elements.every(Number.isFinite)) throw new Error(`${o.type} ${o.name} is nowhere: ${when}`); });
  if (n % 5 === 0) expect(through(scene, v3(c.pos.x, c.pos.y, c.pos.z)), `the gun goes through somebody: ${when}`).toEqual([]);

  const onTable = v.phase.name === 'drop' ? v.shown.length : ['gather', 'shake', 'put'].includes(v.phase.name) ? null : v.spent;
  if (onTable !== null && shells(scene).length !== onTable) throw new Error(`${shells(scene).length} shells on the table, not ${onTable}: ${when}`);
  if (scene.gun.sawn !== v.sawn) throw new Error(`the barrel is wrong: ${when}`);

  const near = (what: string, d: number): void => {
    held[what] = (held[what] ?? 0) + 1;
    if (d > 0.03) throw new Error(`the ${what} is ${d.toFixed(3)} m from the hand: ${when}`);
  };
  const { hold, gun, loading } = scene;
  if (hold.by !== null && hold.k === 1) {
    const s = scene.sitter(hold.by);
    if (v.move?.job === 'saw') {
      near('barrel', gap(s.palm('L').at, gun.root, ...slide(0), 0.029));
      if (gun.cut !== v.move.k) throw new Error(`the cut is ${gun.cut} deep, not ${v.move.k}: ${when}`);
      if (v.move.k > 0) {
        const saw = scene.root.getObjectByName(`item ${v.move.id}`) ?? scene.root;
        near('saw', gap(s.palm('R').at, saw, ...HANDLE, 0.0076));
        const off = gap(place(gun.root, v3(0, 0.039 - 0.034 * v.move.k, GUN.cut)), saw, ...BLADE, 0);
        if (off > 0.02) throw new Error(`the blade is ${off.toFixed(3)} m from its cut: ${when}`);
      }
    } else if (hold.does === 'working' || hold.does === 'emptied') near('slide', gap(s.palm('L').at, gun.root, ...slide(gun.back), 0.029));
    else if (hold.does === 'loading') near('gun being loaded', gap(s.palm('R').at, gun.root, v3(0, 0.022, GUN.slide(0) - 0.06), v3(0, 0.022, GUN.slide(0) + 0.06), 0.017)); // belly up it lies on its barrel
    else {
      near('grip', gap(s.palm('R').at, gun.root, ...GRIP, 0.0185));
      near('slide', gap(s.palm('L').at, gun.root, ...slide(gun.back), 0.029));
    }
  }
  if (loading.carried !== null) near('shell', gap(scene.sitter(loading.carried).palm('L').at, loading.ball, v3(0, -0.04, 0), v3(0, 0.04, 0), 0.02));
  if (loading.cup.state === 'held') near('cup', gap(scene.sitter(loading.him).palm('L').at, loading.cup.o, v3(0, 0.02, 0), v3(0, 0.12, 0), 0.055));
}
