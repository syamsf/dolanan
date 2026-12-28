import { existsSync, readFileSync } from 'node:fs';
import { Mesh, Vector3, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BONES } from '../../../src/core/render/person/bones.ts';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import { holeAt, mask, SHELL, SKULL } from '../../../src/games/shell/render/masks.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { Sitter } from '../../../src/games/shell/render/sitter.ts';
import { MASKS } from '../../../src/games/shell/rules.ts';
import { film, frame, place, v3, wait } from './film.ts';
import { choose, night, phase, see, turnOf, until } from './play.ts';

beforeAll(async () => {
  await loadPeople('bowler', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));
}, 60_000);

/** Where the joint of the head is in the figure as it was made, m. */
const HEAD = 1.505;
const names = (o: Object3D): string[] => { const all: string[] = []; o.traverseVisible((x) => { if (x.name.startsWith('mask ')) all.push(x.name); }); return all; };
/** His eyes and his mouth, on his face, from the middle of the skull. */
const FACE = { left: v3(-0.0665, -0.004, -0.178), right: v3(0.0665, -0.004, -0.178), mouth: v3(0, -0.103, -0.175) } as const;

describe('a mask', () => {
  it.each(MASKS)('%s sits before the face, and nothing of the head comes out of it', (id) => {
    const o = mask(id);
    expect(o.children.length).toBeLessThanOrEqual(4);
    const sitter = new Sitter({ skin: '#b9794c', hair: '#1c1518', eyes: '#2b1a10', dye: '#000000' }, false);
    let seen = 0;
    sitter.root.traverse((m) => {
      if (!(m instanceof Mesh) || !m.geometry.getAttribute('skinIndex')) return;
      const [at, bone, weight] = ['position', 'skinIndex', 'skinWeight'].map((n) => m.geometry.getAttribute(n)!) as [never, never, never] as unknown as { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number; getComponent(i: number, k: number): number }[];
      for (let i = 0; i < at!.count; i++) {
        if (BONES[bone!.getComponent(i, 0)] !== 'head' || weight!.getComponent(i, 0) < 0.6) continue;
        const p = new Vector3(at!.getX(i), at!.getY(i) - HEAD - SKULL.y, at!.getZ(i) - SKULL.z);
        const [r, down, side] = [p.length(), Math.acos(p.y / p.length()), Math.abs(Math.atan2(p.x, -p.z))];
        if (side > SHELL.wide / 2 || down < 1.15 || down > SHELL.from + SHELL.high) continue; // above that is the brim of the hat
        seen++;
        expect(r).toBeLessThan(SHELL.r);
      }
    });
    expect(seen).toBeGreaterThan(300);
  });
  it('leaves his eyes and his mouth to be seen, from the seat and from near by', () => {
    const [scene, m] = [new ShellScene(), night({ seed: 5, lamps: 2, load: [['live', 'blank', 'live']], things: [[[], []]], run: { round: 3, masks: ['fog'] } })];
    let looked = 0;
    const look = (pos: { x: number; y: number; z: number }, when: string): void => {
      scene.root.updateMatrixWorld(true);
      const eye = scene.face.worldToLocal(v3(pos.x, pos.y, pos.z));
      for (const [what, at] of Object.entries(FACE)) {
        // Where the line from the camera goes through the ball of the mask.
        const way = at.clone().sub(eye).normalize();
        const b = eye.dot(way);
        const through = eye.clone().addScaledVector(way, -b - Math.sqrt(b * b - eye.lengthSq() + SHELL.r ** 2));
        expect(holeAt(through), `${what}, ${when}`).toBeLessThan(0.75);
        looked++;
      }
    };
    until(m, phase('mask'));
    look(film(scene, m, wait(2)).pos, 'as he puts it on');
    look(film(scene, m, turnOf(0)).pos, 'in a turn');
    look(film(scene, m, wait(1)).pos, 'a little later');
    choose(m, 'at:2');
    film(scene, m, phase('aim'));
    look(film(scene, m, wait(1.5)).pos, 'before the gun');
    expect(looked).toBe(12);
  });
});

describe('the mask of the night', () => {
  it('is on the cloth from the start of the night, and on him only in the third round', () => {
    const [scene, m] = [new ShellScene(), night({ seed: 5, lamps: 1, load: [['live', 'live']], things: [[[], []]], run: { masks: ['wind'] } })];
    const on = new Map<string, Set<string>>();
    let t = 0;
    for (let i = 0; i < 60 * 240 && see(m).phase.name !== 'ask'; i++) {
      frame(scene, m);
      const v = see(m);
      const at = names(scene.face).length ? 'him' : names(scene.root).some((n) => n === 'mask wind') ? 'cloth' : 'nowhere';
      if (v.phase.t > 1.3) (on.get(`${v.round}`) ?? on.set(`${v.round}`, new Set()).get(`${v.round}`)!).add(at);
      if ((t += 1 / 60) < 0.5) continue;
      t = 0;
      if (turnOf(0)(v)) choose(m, 'at:2');
      if (v.phase.name === 'stall' && v.phase.t > 2) choose(m, 'leave');
    }
    expect([...on].map(([round, where]) => [round, [...where]])).toEqual([['1', ['cloth']], ['2', ['cloth']], ['3', expect.arrayContaining(['him'])]]);
    film(scene, m, wait(0.7));
    const next = see(m).masks!.ids[0]!;
    choose(m, 'on');
    film(scene, m, phase('stall'));
    film(scene, m, wait(1));
    expect(names(scene.face)).toEqual([]);
    expect(names(scene.stall.root)).toEqual([`mask ${see(m).masks!.ids[0]!}`]);
    expect(see(m).masks!.ids[0]!).not.toBe(next);
  });
  it('is not there in the normal match', () => {
    const [scene, m] = [new ShellScene(), night({ seed: 5 })];
    film(scene, m, wait(1));
    expect(names(scene.root)).toHaveLength(1);
    let z = 0;
    scene.root.traverseVisible((o) => { if (o.name.startsWith('mask ')) ({ z } = place(o)); });
    expect(z, 'on the cloth').toBeLessThan(-2);
    scene.update({ ...see(m), t: 0, night: null, masks: null }, 1 / 60);
    expect(names(scene.root)).toEqual([]);
  });
});
