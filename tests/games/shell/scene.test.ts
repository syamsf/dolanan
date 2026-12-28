import { Box3, Group, Mesh, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraPose, GameEvent, SoundCue } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { GUN } from '../../../src/games/shell/render/gun.ts';
import { planOf } from '../../../src/games/shell/render/plan.ts';
import { Rack } from '../../../src/games/shell/render/rack.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import { choose, make, phase, see, turnOf } from './play.ts';

afterEach(() => vi.unstubAllGlobals());

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const place = (o: Object3D, at = v3(0, 0, 0)): Vector3 => {
  o.updateWorldMatrix(true, false);
  return o.localToWorld(at.clone());
};

/** One picture, and what happened until then. */
function frame(scene: ShellScene, m: ShellMatch, fps = 60, heard: GameEvent[] = []): CameraPose {
  for (const e of m.step(1 / fps)) { scene.onEvent(e); heard.push(e); }
  scene.update(m.view.scene, 1 / fps);
  scene.root.updateMatrixWorld(true);
  return scene.camera(m.view.scene);
}
/** Pictures until `of`; the last one. */
function film(scene: ShellScene, m: ShellMatch, of: (v: ShellView) => boolean, each: (v: ShellView, c: CameraPose) => void = () => {}, fps = 60): CameraPose {
  let c = frame(scene, m, fps);
  for (let i = 0; i < 60 * fps && !of(see(m)); i++) each(see(m), c = frame(scene, m, fps));
  expect(of(see(m)), 'it came to that').toBe(true);
  return c;
}
const wait = (sec: number) => { let left = sec * 60; return (): boolean => left-- <= 0; };

/** Someone who plays anyhow: at Dalang or at themselves, often with the saw, which they put back now and then. */
function anyhow(m: ShellMatch, seed: number): () => void {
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
function gap(palm: Vector3, o: Object3D, a: Vector3, b: Vector3, r: number): number {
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
function through(scene: ShellScene, eyes: Vector3): string[] {
  const boxes: { o: Mesh; box: Box3 }[] = [];
  scene.gun.root.traverse((o) => { if (o instanceof Mesh && o.visible) boxes.push({ o, box: new Box3().setFromBufferAttribute(o.geometry.getAttribute('position')) }); });
  const near = (at: Vector3, d = 0): boolean => boxes.some(({ o, box }) => box.distanceToPoint(o.worldToLocal(at.clone())) <= d);
  return [...(near(eyes, 0.05) ? ['the eyes'] : []), ...scene.sitters.flatMap((s, w) => BODY.flatMap(([bone, middle, size]) => (w === 0 && bone === 'head' ? [] : BALL.flatMap((p) =>
    (near(s.root.getObjectByName(bone)!.localToWorld(p.clone().multiply(size).add(middle))) ? [`${w} ${bone}`] : [])))))];
}
const lens = (c: CameraPose): PerspectiveCamera => {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.03, 200);
  cam.position.copy(c.pos as Vector3);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  return cam;
};
const sees = (c: CameraPose, at: Vector3): boolean => {
  const p = at.clone().project(lens(c));
  return p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95;
};
const shells = (scene: ShellScene): Object3D[] => scene.loose.root.children.filter((o) => o.name === 'shell');

/** What has to be right in every picture. */
function right(scene: ShellScene, v: ShellView, c: CameraPose, n: number, held: Record<string, number>): void {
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
    const s = scene.sitters[hold.by];
    if (v.move?.job === 'saw') {
      near('barrel', gap(s.palm('L').at, gun.root, ...slide(0), 0.029));
      if (gun.cut !== v.move.k) throw new Error(`the cut is ${gun.cut} deep, not ${v.move.k}: ${when}`);
      if (v.move.k > 0) {
        const saw = scene.root.getObjectByName(`item ${v.move.id}`) ?? scene.root;
        near('saw', gap(s.palm('R').at, saw, ...HANDLE, 0.0076));
        const off = gap(place(gun.root, v3(0, 0.039 - 0.034 * v.move.k, GUN.cut)), saw, ...BLADE, 0);
        if (off > 0.02) throw new Error(`the blade is ${off.toFixed(3)} m from its cut: ${when}`);
      }
    } else if (v.phase.name === 'fill') near('gun being loaded', gap(s.palm('R').at, gun.root, v3(0, 0.022, GUN.slide(0) - 0.06), v3(0, 0.022, GUN.slide(0) + 0.06), 0.017)); // belly up it lies on its barrel
    else {
      near('grip', gap(s.palm('R').at, gun.root, ...GRIP, 0.0185));
      near('slide', gap(s.palm('L').at, gun.root, ...slide(gun.back), 0.029));
    }
  }
  if (loading.carried) near('shell', gap(scene.sitters[1].palm('L').at, loading.ball, v3(0, -0.04, 0), v3(0, 0.04, 0), 0.02));
  if (loading.cup.state === 'held') near('cup', gap(scene.sitters[1].palm('L').at, loading.cup.o, v3(0, 0.02, 0), v3(0, 0.12, 0), 0.055));
}

describe('minutes of play', () => {
  it.each([[1, 60, 2], [2, 60, 3], [3, 60, 2], [7, 60, 2], [6, 25, 2]])('are right in every picture: seed %i, %i a second', (seed, fps, minutes) => {
    const scene = new ShellScene();
    let m = make({ seed });
    let act = anyhow(m, seed);
    const held: Record<string, number> = {};
    const heard: GameEvent[] = [];
    scene.cut();
    for (let n = 0; n < minutes * 60 * fps; n++) {
      if (see(m).phase.name === 'over' && see(m).phase.t > 1) { // and another one
        m = make({ seed: seed + n });
        act = anyhow(m, seed + n);
        scene.cut();
      }
      act();
      const c = frame(scene, m, fps, heard);
      right(scene, see(m), c, n, held);
    }
    for (const what of ['barrel', 'saw', 'gun being loaded', 'grip', 'slide', 'shell', 'cup']) expect(held[what], what).toBeGreaterThan(20);
    const told = new Set(heard.flatMap((e) => (e.type === 'fx' ? [e.name] : [])));
    for (const name of ['in', 'heart', 'shot', 'stroke', 'sawn', 'open', 'shut', 'lamp', 'step', 'total', 'pick']) expect(told.has(name), name).toBe(true);
  });

  it('are right when nobody plays: both saw, shoot and pump by themselves', () => {
    const [scene, m] = [new ShellScene(), make({ a: 'ai', seed: 2 })];
    const held: Record<string, number> = {};
    for (let n = 0; n < 60 * 60; n++) {
      const c = frame(scene, m);
      right(scene, see(m), c, n, held);
    }
    expect(held.saw).toBeGreaterThan(20);
  });
});

describe('the camera', () => {
  it('shows all shells before they go into the cup, and the cup while it is shaken', () => {
    const [scene, m] = [new ShellScene(), make()];
    let seen = 0;
    film(scene, m, phase('gather'), (v, c) => {
      if (v.phase.name !== 'drop' || v.phase.t < 1.5) return;
      for (const o of shells(scene)) expect(sees(c, place(o))).toBe(true);
      seen++;
    });
    film(scene, m, phase('put'), (v, c) => {
      if (v.phase.name !== 'shake' || v.phase.t < 0.8) return;
      expect(sees(c, place(scene.loading.cup.o))).toBe(true);
      seen++;
    });
    expect(seen).toBeGreaterThan(150);
  });

  it('shows where each shell goes in', () => {
    const [scene, m] = [new ShellScene(), make()];
    let seen = 0;
    film(scene, m, phase('turn'), (v, c) => {
      if (v.phase.name !== 'fill' || !scene.loading.ball.visible || v.phase.t < 1.2) return;
      expect(sees(c, place(scene.loading.ball)), `${v.phase.t}`).toBe(true);
      seen++;
    });
    expect(seen).toBeGreaterThan(60);
  });

  it.each([[0, 'human'], [1, 'ai']] as const)('shows the cut while %i saws', (w, a) => {
    const [scene, m] = [new ShellScene(), make({ a, seed: 2 })];
    // Dalang has no saw in stage 1: the scene is told as if.
    const act = anyhow(m, 4);
    let seen = 0;
    for (let n = 0; n < 60 * 60 && seen < 60; n++) {
      if (a === 'human') act();
      frame(scene, m);
      const v = see(m);
      if (v.move?.job !== 'saw' || v.move.k < 0.3 || v.move.k === 1) continue;
      const as = w === 0 ? v : { ...v, up: 2, move: { ...v.move, by: 2 } };
      if (w === 1) for (let i = 0; i < 90; i++) { scene.update({ ...as, t: v.t + i / 60 }, 1 / 60); scene.camera(as); }
      const c = scene.camera(as);
      expect(sees(c, place(scene.gun.root, v3(0, 0.022, GUN.cut)))).toBe(true);
      seen += w === 1 ? 60 : 1;
    }
    expect(seen).toBeGreaterThanOrEqual(60);
  });

  it('shows who points the gun at you first, and then the muzzle', () => {
    const m = make({ seed: 1, load: [['blank', 'live', 'live']] });
    const until = (of: (v: ShellView) => boolean): void => { for (let i = 0; i < 7200 && !of(see(m)); i++) m.step(1 / 60); };
    until(turnOf(0));
    choose(m, 'at:2');
    until((v) => v.aim?.by === 2 && v.aim.at === 0 && v.phase.name === 'aim');
    expect(planOf(see(m)).shot).toBe('him');
    until((v) => v.phase.t > 1);
    expect(see(m).phase.name).toBe('aim');
    expect(planOf(see(m)).shot).toBe('self');
  });

  it('looks into the muzzle when Dalang aims at you, and is thrown back by the shot', () => {
    const scene = new ShellScene();
    let m = make({ seed: 1, load: [['blank', 'live', 'live']] });
    film(scene, m, turnOf(0));
    choose(m, 'at:2');
    film(scene, m, (v) => v.aim?.by === 2 && v.aim.at === 0 && v.phase.name === 'aim' && v.phase.t > 2);
    const c = frame(scene, m);
    const muzzle = place(scene.gun.root, scene.gun.muzzle);
    const way = scene.gun.root.localToWorld(v3(0, 0.022, -5)).sub(scene.gun.root.localToWorld(v3(0, 0.022, 0))).normalize();
    expect(sees(c, muzzle)).toBe(true);
    expect(way.dot(v3(c.pos.x, c.pos.y, c.pos.z).sub(muzzle).normalize())).toBeGreaterThan(0.9);
    const thrown = (calm: boolean): number => {
      if (calm) vi.stubGlobal('matchMedia', () => ({ matches: true }));
      const s = new ShellScene();
      m = make({ seed: 1, load: [['live', 'live', 'blank']] });
      film(s, m, turnOf(0));
      choose(m, 'at:0');
      const before = film(s, m, phase('shot'));
      let [far, roll] = [0, 0];
      film(s, m, wait(0.6), (_, now) => {
        far = Math.max(far, now.look.y - before.look.y);
        roll = Math.max(roll, Math.abs(now.roll ?? 0));
      });
      return far > 0.3 && roll > 0.05 ? 1 : far > 0.1 || roll > 0.001 ? 0.5 : 0;
    };
    expect(thrown(false)).toBe(1);
    expect(thrown(true), 'with less motion').toBe(0);
  });
});

describe('what happens on the table', () => {
  it('the saw goes the way the hand of the player goes', () => {
    const [scene, m] = [new ShellScene(), make()];
    film(scene, m, turnOf(0));
    const { id } = see(m).seats[0]!.items[0]!;
    choose(m, `item:${id}`);
    choose(m, 'use');
    film(scene, m, wait(1));
    const at = (along: number): Vector3 => {
      film(scene, m, wait(0.4), () => m.input(0, { kind: 'reach', along }));
      return place(scene.root.getObjectByName(`item ${id}`)!);
    };
    const [there, back] = [at(1), at(-1)];
    expect(there.distanceTo(back)).toBeGreaterThan(0.1);
    expect(there.z, 'forward is away from the player').toBeLessThan(back.z);
  });

  it('a charm that counts hops, and one that is no longer there is gone', () => {
    const rack = new Rack();
    rack.hang(['kendang', 'kelereng']);
    rack.update(0, 1 / 60, true);
    const tags = (): Object3D[] => rack.root.children.filter((o) => o instanceof Group);
    expect(tags()).toHaveLength(2);
    expect(rack.hop('kelereng')).not.toBeNull();
    for (let i = 0; i < 12; i++) rack.update(0, 1 / 60, true);
    expect(tags().map((o) => o.scale.x > 1.2)).toEqual([false, true]);
    rack.hang(['kelereng']);
    expect(tags()).toHaveLength(1);
    expect(rack.hop('kendang')).toBeNull();
  });

  it('a shell of the kind that was fired flies out when the pump opens', () => {
    const [scene, m] = [new ShellScene(), make({ load: [['live', 'blank', 'blank']] })];
    film(scene, m, turnOf(0));
    expect(shells(scene)).toHaveLength(0);
    choose(m, 'at:2');
    film(scene, m, phase('pump'));
    expect(shells(scene)).toHaveLength(0);
    film(scene, m, (v) => v.spent === 1);
    expect(shells(scene)).toHaveLength(1);
    expect(shells(scene)[0]!.userData.kind).toBe('live');
  });

  it('the saw floats while it is looked at, comes along in the hand, goes back to its place, and is gone once it is used up', () => {
    const [scene, m] = [new ShellScene(), make()];
    film(scene, m, turnOf(0));
    const { id } = see(m).seats[0]!.items[0]!;
    const saw = (): Object3D | undefined => scene.root.getObjectByName(`item ${id}`);
    const home = place(saw()!);
    expect(home.y).toBeCloseTo(TOP, 2);
    choose(m, `item:${id}`);
    film(scene, m, wait(0.6));
    expect(place(saw()!).y).toBeGreaterThan(TOP + 0.05);
    choose(m, 'use');
    film(scene, m, wait(1));
    expect(place(saw()!).y).toBeGreaterThan(TOP + 0.12);
    choose(m, 'back');
    film(scene, m, wait(1.5));
    expect(place(saw()!).distanceTo(home)).toBeLessThan(0.01);
    choose(m, `item:${id}`);
    choose(m, 'use');
    let t = 0;
    film(scene, m, (v) => v.sawn && !v.move, () => m.input(0, { kind: 'reach', along: Math.sin((t += 1 / 60) * 8) }));
    film(scene, m, wait(1.6));
    expect(saw()).toBeUndefined();
    expect(scene.loose.root.children.filter((o) => o.name === 'barrel end')).toHaveLength(1);
  });

  it('as many lamps burn as each has left', () => {
    const [scene, m] = [new ShellScene(), make({ load: [['live', 'live', 'blank']] })];
    film(scene, m, turnOf(0));
    expect(scene.burning).toEqual([3, 3]);
    choose(m, 'at:2');
    film(scene, m, phase('pump'));
    expect(scene.burning).toEqual([3, 2]);
  });

  it('stands still for a moment at a bang, but not for long, and the match goes on', () => {
    const [scene, m] = [new ShellScene(), make({ load: [['live', 'live', 'blank']] })];
    film(scene, m, turnOf(0));
    choose(m, 'at:2');
    film(scene, m, phase('shot'));
    const was = scene.air.count;
    expect(was).toBeGreaterThan(20);
    const at = (): number => scene.sitters[1].root.getObjectByName('head')!.getWorldPosition(v3(0, 0, 0)).z;
    const [z, t] = [at(), see(m).t];
    film(scene, m, wait(0.05));
    expect(Math.abs(at() - z)).toBeLessThan(0.012);
    expect(see(m).t - t).toBeGreaterThan(0.05);
    film(scene, m, wait(0.3));
    expect(Math.abs(at() - z)).toBeGreaterThan(0.05);
  });
});

describe('what is heard without an event', () => {
  const play = (all: readonly SoundCue[]): { hums: number[]; loud: number } => {
    const h = { hums: [] as number[], loud: 0 };
    for (const c of all) if (typeof c === 'object' && 'own' in c) c.own({ hum: (x) => void h.hums.push(x), noise: () => void h.loud++, tone: () => void h.loud++ });
    return h;
  };

  it('the shells clatter on the table, and each sound is told once', () => {
    const [scene, m] = [new ShellScene(), make()];
    film(scene, m, phase('drop'));
    film(scene, m, wait(0.2));
    scene.noises();
    film(scene, m, wait(1));
    expect(play(scene.noises()).loud).toBeGreaterThan(8);
    expect(scene.noises()).toEqual([]);
  });

  it('a hum, that begins again in the next match and stops when this one is paused', () => {
    const [scene, m] = [new ShellScene(), make()];
    film(scene, m, wait(0.5));
    expect(play(scene.noises()).hums).toEqual([1]);
    m.setPaused(true);
    film(scene, m, wait(0.5));
    expect(play(scene.noises()).hums).toEqual([0]);
    scene.cut();
    film(scene, make(), wait(0.1));
    expect(play(scene.noises()).hums).toEqual([1]);
  });

  it('nothing of the match before', () => {
    const [scene, m] = [new ShellScene(), make()];
    film(scene, m, wait(1));
    scene.cut();
    expect(scene.noises()).toEqual([]);
    film(scene, make(), wait(0.1));
    expect(play(scene.noises()).hums, 'it was turned off with the match before').toEqual([1]);
  });

  it('every event has its sound', () => {
    expect(new ShellScene().sound({ type: 'fx', name: 'heart', data: { at: 0 } })).not.toBeNull();
  });
});

describe('from one match to the next', () => {
  const places = (scene: ShellScene): string => {
    const all: string[] = [];
    scene.root.updateMatrixWorld(true);
    scene.root.traverse((o) => all.push(o.matrixWorld.elements.map((x) => x.toFixed(6)).join()));
    return all.join('\n');
  };

  it('nothing of the one before is left', () => {
    const [scene, old] = [new ShellScene(), make({ load: [['live', 'live', 'live', 'blank']] })];
    film(scene, old, turnOf(0));
    const saw = see(old).seats[0]!.items[0]!.id;
    choose(old, `item:${saw}`);
    choose(old, 'use');
    let t = 0;
    film(scene, old, (v) => v.sawn && !v.move, () => old.input(0, { kind: 'reach', along: Math.sin((t += 1 / 60) * 8) }));
    choose(old, 'at:0');
    film(scene, old, (v) => v.phase.name === 'shot' && v.phase.t > 0.2);
    scene.cut();
    const m = make({ seed: 3 });
    const c = frame(scene, m);
    const [fresh, other] = [new ShellScene(), make({ seed: 3 })];
    const d = frame(fresh, other);
    expect(scene.air.count).toBe(0);
    expect(scene.loose.count).toBe(0);
    expect(scene.gun.sawn).toBe(false);
    expect(scene.gun.cut).toBe(0);
    expect(scene.hold.k).toBe(0);
    expect(scene.burning).toEqual([3, 3]);
    expect(v3(c.pos.x, c.pos.y, c.pos.z).distanceTo(v3(d.pos.x, d.pos.y, d.pos.z))).toBeLessThan(0.02);
    expect(c.roll ?? 0).toBeCloseTo(0, 5);
    const count = (s: ShellScene): number => { let n = 0; s.root.traverse(() => n++); return n; };
    expect(count(scene)).toBe(count(fresh));
    for (const w of [0, 1] as const) for (const bone of ['head', 'handR', 'handL']) {
      const at = (s: ShellScene): Vector3 => s.sitters[w].root.getObjectByName(bone)!.getWorldPosition(v3(0, 0, 0));
      expect(at(scene).distanceTo(at(fresh)), `${w} ${bone}`).toBeLessThan(0.03);
    }
  });

  it('a match that is paused stands still, and goes on where it was', () => {
    for (const of of [phase('shake'), phase('fill'), phase('shot')]) {
      const [scene, m] = [new ShellScene(), make({ a: 'ai', seed: 8 })];
      film(scene, m, of);
      film(scene, m, wait(0.1));
      m.setPaused(true);
      film(scene, m, wait(0.1));
      const [before, c] = [places(scene), frame(scene, m)];
      film(scene, m, wait(1));
      expect(places(scene)).toBe(before);
      expect(frame(scene, m)).toEqual(c);
      m.setPaused(false);
      film(scene, m, wait(0.2));
      expect(places(scene)).not.toBe(before);
    }
  });

  it('is taken as the mockup was', () => {
    const scene = new ShellScene();
    expect(scene.film).toEqual({ tone: 'aces', exposure: 1.2, near: 0.03 });
  });
});
