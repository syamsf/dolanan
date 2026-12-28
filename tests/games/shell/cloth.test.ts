import { existsSync, readFileSync } from 'node:fs';
import { Box3, type Mesh, type MeshBasicMaterial, type Object3D, Vector3 } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { SHELL, SKULL } from '../../../src/games/shell/render/masks.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { MASKS, type MaskId, type ShellKind } from '../../../src/games/shell/rules.ts';
import { film, frame, lens, place, sees, v3, wait } from './film.ts';
import { choose, night, phase, run, see, turnOf, whole } from './play.ts';

beforeAll(async () => {
  await loadPeople('bowler', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));
}, 60_000);
afterEach(() => vi.unstubAllGlobals());

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
type Setup = Parameters<typeof night>[0] & object;
const quick = (o: Setup = {}): ShellMatch => night({ lamps: 1, load: [[L, B]], things: [[[], []]], story: 'heard', ...o });
const named = (scene: ShellScene, of: RegExp): Object3D[] => { const l: Object3D[] = []; scene.root.traverseVisible((o) => { if (of.test(o.name)) l.push(o); }); return l; };
const tale = phase('tale');
const line = (key: string) => (v: ShellView): boolean => v.tale?.keys[v.tale.at] === key;
const pieces = (scene: ShellScene): string[] => named(scene, /^piece \d$/).map((o) => o.name).sort();
const calm = (): void => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {} })); };
/** Which figure throws a shadow: the parts of its body. */
const casts = (scene: ShellScene, w: 0 | 1): boolean => { let some = false; scene.sitters[w].root.traverse((o) => { if ((o as Mesh).isMesh && (o as Mesh).geometry.getAttribute('skinIndex') && o.castShadow && o.visible) some = true; }); return some; };
function wins(scene: ShellScene, m: ShellMatch, of: (v: ShellView) => boolean = tale): CameraPose {
  film(scene, m, turnOf(0));
  choose(m, 'at:2');
  return film(scene, m, of);
}

describe('the shadow in pieces', () => {
  it('hangs on the cloth where the story shows it, and each piece leaves in its round', () => {
    const [scene, m] = [new ShellScene(), quick({ story: 'all', run: { masks: ['fingers'] } })];
    film(scene, m, line('s3'));
    expect(pieces(scene)).toEqual([]);
    const c = film(scene, m, (v) => line('s4')(v) && v.phase.t > 1.5);
    expect(pieces(scene)).toEqual(['piece 1', 'piece 2', 'piece 3']);
    for (const o of named(scene, /^piece/)) {
      const box = new Box3().setFromObject(o);
      expect([box.max.x - box.min.x, box.max.y - box.min.y].map((x) => +x.toFixed(2))).toEqual([0.94, 1.41]);
      for (const p of [box.min, box.max]) expect(sees(c, p), 'all of it is in the picture').toBe(true);
    }
    for (let i = 1; i <= 3; i++) {
      wins(scene, m);
      if (i === 3) film(scene, m, line('back3'));
      const from = place(named(scene, new RegExp(`^piece ${i}$`))[0]!);
      film(scene, m, wait(0.6));
      const flies = named(scene, new RegExp(`^piece ${i}$`))[0]!;
      expect(place(flies).distanceTo(from), `piece ${i} comes`).toBeGreaterThan(0.4);
      film(scene, m, (v) => ['stall', 'ask'].includes(v.phase.name));
      expect(pieces(scene)).toHaveLength(3 - i);
      expect(casts(scene, 0), `after round ${i}`).toBe(i === 3);
      film(scene, m, wait(0.7));
      if (i < 3) choose(m, 'leave');
    }
  });
  it('is not there from the second night on, nor in the normal match, and is back when the run is lost', () => {
    for (const m of [quick({ run: { night: 2 } }), whole()]) {
      const scene = new ShellScene();
      film(scene, m, turnOf(0));
      expect(pieces(scene)).toEqual([]);
    }
    const [scene, m] = [new ShellScene(), quick({ load: [[B, L]], run: { night: 2 } })];
    film(scene, m, turnOf(0));
    expect(casts(scene, 0)).toBe(true);
    choose(m, 'at:0');
    film(scene, m, (v) => v.phase.name === 'pump');
    film(scene, m, turnOf(0));
    choose(m, 'at:0');
    film(scene, m, line('lost'));
    film(scene, m, wait(1.5));
    expect([pieces(scene).length, casts(scene, 0)]).toEqual([3, false]);
    // Play again at once: a new run.
    scene.cut();
    const next = quick();
    film(scene, next, turnOf(0));
    expect([pieces(scene).length, casts(scene, 0)]).toEqual([3, false]);
  });
  it('a story that was skipped leaves the pieces where they belong', () => {
    const [scene, m] = [new ShellScene(), night({ lamps: 1, load: [[L, B]], things: [[[], []]] })];
    film(scene, m, turnOf(0));
    expect(pieces(scene)).toHaveLength(3);
    wins(scene, m, phase('stall'));
    run(m, 0.7); choose(m, 'leave');
    film(scene, m, turnOf(0));
    expect(pieces(scene)).toEqual(['piece 2', 'piece 3']);
  });
  it('without movement they fade and do not fly', () => {
    calm();
    const [scene, m] = [new ShellScene(), quick()];
    wins(scene, m);
    const o = named(scene, /^piece 1$/)[0]!;
    const from = place(o);
    const was = ((o as Mesh).material as MeshBasicMaterial).opacity;
    film(scene, m, wait(0.5));
    expect(place(o).distanceTo(from)).toBeLessThan(1e-6);
    expect(((o as Mesh).material as MeshBasicMaterial).opacity).toBeLessThanOrEqual(was);
  });
});

describe('Dalang', () => {
  it('throws no shadow in a run, and does in the normal match', () => {
    const [a, b] = [new ShellScene(), new ShellScene()];
    film(a, quick(), turnOf(0));
    film(b, whole(), turnOf(0));
    expect([casts(a, 1), casts(b, 1)]).toEqual([false, true]);
    // The same scene, from one to the other.
    a.cut();
    film(a, whole(), turnOf(0));
    expect(casts(a, 1)).toBe(true);
  });
});

describe('those behind the masks', () => {
  it.each(MASKS)('run off the cloth, and the mask falls: %s', (id) => {
    const [scene, m] = [new ShellScene(), quick({ run: { night: 2, round: 3, masks: [id] }, load: [[L, B]] })];
    if (id === 'word') return; // he would begin
    const c = wins(scene, m);
    film(scene, m, wait(0.25));
    const runner = named(scene, /^runner$/)[0]!;
    const fallen = (): Vector3 => place(named(scene, /^fallen mask$/)[0]!);
    expect(sees(c, place(runner)) || sees(frame(scene, m), place(runner))).toBe(true);
    expect(named(scene, new RegExp(`^mask ${id}$`)).length).toBeGreaterThan(0);
    const [x, y] = [place(runner).x, fallen().y];
    film(scene, m, wait(1.1));
    expect(fallen().y).toBeLessThan(y - 0.4);
    expect(place(runner).x).toBeGreaterThan(x + 0.4);
    film(scene, m, (v) => v.phase.t > 3.6 || !v.tale);
    expect(named(scene, /^(runner|fallen)/)).toEqual([]);
  });
});

describe('a mask that is beaten', () => {
  it.each([[1, ['fingers']], [6, ['wind', 'thunder']]] as const)('is nowhere from then on until the next night: night %i', (n, masks) => {
    for (const what of ['on', 'home'] as const) {
      const [scene, m] = [new ShellScene(), quick({ run: { night: n, round: 3, masks: [...masks], shadow: 2 } })];
      wins(scene, m, phase('ask'));
      const there = new Set<string>();
      const look = (): void => { const v = see(m); if (v.phase.t > 0.05 && !v.stall) for (const o of named(scene, /^mask /)) if (o.parent!.name !== 'fallen mask') there.add(`${v.phase.name} ${o.name}`); };
      film(scene, m, wait(0.8), look);
      choose(m, what);
      film(scene, m, phase(what === 'on' ? 'stall' : 'over'), look);
      if (what === 'home') film(scene, m, wait(1), look);
      expect([...there]).toEqual([]);
    }
  });
});

describe('two masks', () => {
  const PAIRS = MASKS.flatMap((a, i) => MASKS.slice(i + 1).map((b): [MaskId, MaskId] => [a, b]));
  it('one before his face, one at the side of his head, both to be seen and neither in the other', () => {
    for (const ids of [PAIRS[0]!, PAIRS[9]!, PAIRS[20]!]) {
      const [scene, m] = [new ShellScene(), night({ seed: 5, lamps: 2, load: [[L, B, L]], things: [[[], []]], run: { night: 6, round: 3, masks: ids } })];
      film(scene, m, phase('mask'));
      const c = film(scene, m, wait(1.8));
      const [front, side] = ids.map((id) => { const l: Object3D[] = []; scene.face.traverseVisible((o) => { if (o.name === `mask ${id}`) l.push(o); }); expect(l, id).toHaveLength(1); return l[0]!; }) as [Object3D, Object3D];
      // Points of each ball, as seen from its middle; neither goes through the other.
      const far = (o: Object3D, at: Vector3): number => o.worldToLocal(at.clone()).length() / SHELL.r;
      const on = (o: Object3D): Vector3[] => { const mesh = o.children[0] as Mesh; const p = mesh.geometry.getAttribute('position'); return Array.from({ length: Math.floor(p.count / 9) }, (_, i) => place(mesh, v3(p.getX(i * 9), p.getY(i * 9), p.getZ(i * 9)))); };
      const outside = on(side).map((p) => far(front, p));
      expect(Math.min(...outside)).toBeGreaterThan(1.02);
      const cam = lens(c);
      const seen = on(side).filter((p) => { const q = p.clone().project(cam); const n = p.clone().sub(place(side)).normalize(); return Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && n.dot(cam.position.clone().sub(p).normalize()) > 0.1; });
      expect(seen.length / on(side).length, `${ids[1]} can be seen`).toBeGreaterThan(0.15);
      // His eyes stay free of it.
      const face = scene.face;
      for (const s of [-1, 1]) {
        const eye = place(face, v3(s * 0.0665, -0.004, -0.178));
        const way = cam.position.clone().sub(eye).normalize();
        expect(on(side).every((p) => { const a = p.clone().sub(eye); const along = a.dot(way); return along < 0 || a.addScaledVector(way, -along).length() > 0.02; }), 'nothing before his eyes').toBe(true);
      }
      expect(SKULL.y).toBeGreaterThan(0);
    }
  });
  it('both are on the cloth before he wears them, and at the stall', () => {
    const [scene, m] = [new ShellScene(), quick({ run: { night: 6, masks: ['fog', 'haste'] } })];
    const c = film(scene, m, (v) => v.phase.name === 'round' && v.phase.t > 1.6);
    const all = named(scene, /^mask /);
    expect(all.map((o) => o.name).sort()).toEqual(['mask fog', 'mask haste']);
    for (const o of all) expect(sees(c, place(o))).toBe(true);
    const [a, b] = all.map((o) => new Box3().setFromObject(o)) as [Box3, Box3];
    expect(a.intersectsBox(b)).toBe(false);
    wins(scene, m, phase('stall'));
    film(scene, m, wait(1));
    const there: string[] = [];
    scene.stall.root.traverseVisible((o) => { if (o.name.startsWith('mask ')) there.push(o.name); });
    expect(there.sort()).toEqual(['mask fog', 'mask haste']);
  });
});

describe('dawn', () => {
  const light = (scene: ShellScene): number => (scene as unknown as { room: { dawn: number } }).room.dawn;
  it('comes with its night, is full when the sun is up, and is gone in a new run', () => {
    const [scene, m] = [new ShellScene(), quick({ run: { night: 7, round: 3, masks: ['wind', 'thunder'] } })];
    wins(scene, m);
    expect(light(scene)).toBe(0);
    film(scene, m, phase('ask'));
    run(m, 0.7); choose(m, 'on');
    film(scene, m, phase('stall'));
    film(scene, m, wait(1)); choose(m, 'leave');
    film(scene, m, line('dawn2'));
    const half = light(scene);
    expect(half).toBeGreaterThan(0.3);
    expect(named(scene, /^mask /)).toEqual([]);
    wins(scene, m, line('after1'));
    film(scene, m, wait(2.4));
    expect(light(scene)).toBeGreaterThan(half);
    expect(scene.sitters[1].root.visible, 'his chair is empty').toBe(false);
    film(scene, m, phase('ask'));
    film(scene, m, wait(0.7)); choose(m, 'on');
    film(scene, m, line('seat1'));
    film(scene, m, wait(1));
    expect(scene.sitters[1].root.visible).toBe(true);
    expect(named(scene, /^hat$/), 'he sits there without his hat').toEqual([]);
    film(scene, m, phase('stall'));
    film(scene, m, wait(1)); choose(m, 'leave');
    film(scene, m, turnOf(0));
    expect([light(scene) < 0.05, named(scene, /^hat$/).length]).toEqual([true, 0]);
    scene.cut();
    film(scene, quick(), turnOf(0));
    expect([light(scene), named(scene, /^hat$/).length]).toEqual([0, 1]);
  });
  it('nobody sits in the empty chair, whoever goes home, and the sun stays up', () => {
    const [scene, m] = [new ShellScene(), quick({ run: { night: 8, masks: [], shadow: 3 } })];
    wins(scene, m, phase('ask'));
    film(scene, m, wait(2.5));
    choose(m, 'home');
    const seen: boolean[] = [];
    film(scene, m, phase('over'), () => { seen.push(scene.sitters[1].root.visible); });
    film(scene, m, wait(1), () => { seen.push(scene.sitters[1].root.visible); });
    expect([seen.length > 60, seen.some((x) => x), light(scene) > 0.9]).toEqual([true, false, true]);
  });
  it('in his seat the player has his sleeves', () => {
    const dye = (scene: ShellScene, w: 0 | 1): string => scene.sitters[w].dye;
    const [a, b] = [new ShellScene(), new ShellScene()];
    film(a, quick({ run: { night: 5 } }), turnOf(0));
    film(b, quick({ run: { night: 9, masks: ['wind', 'thunder'], seat: true } }), turnOf(0));
    expect(dye(b, 0)).toBe(dye(a, 1));
    expect(dye(b, 1)).not.toBe(dye(a, 1));
  });
});

it('nothing that is told stands behind Dalang, and the camera never looks into him', () => {
  const [scene, m] = [new ShellScene(), quick({ story: 'all', run: { masks: ['fingers'] } })];
  const seen = new Set<string>();
  const each = (v: ShellView, c: CameraPose): void => {
    if (!v.tale || v.phase.t < 1.2) return;
    seen.add(v.tale.moment);
    const head = scene.sitters[1].root.getObjectByName('head')!;
    if (scene.sitters[1].root.visible) expect(place(head).distanceTo(v3(c.pos.x, c.pos.y, c.pos.z)), `${v.tale.keys[v.tale.at]}`).toBeGreaterThan(0.45);
  };
  for (let i = 0; i < 3; i++) {
    film(scene, m, turnOf(0), each);
    choose(m, 'at:2');
    film(scene, m, (v) => ['stall', 'ask'].includes(v.phase.name), each);
    film(scene, m, wait(0.7), each);
    choose(m, i < 2 ? 'leave' : 'home');
  }
  film(scene, m, phase('over'), each);
  expect([...seen]).toEqual(['start', 'back', 'freed', 'home']);
});
