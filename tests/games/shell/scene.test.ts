import { Group, PointLight, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoundCue } from '../../../src/core/game.ts';
import type { ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import { heard, hears } from '../../../src/games/shell/first.ts';
import { GUN } from '../../../src/games/shell/render/gun.ts';
import { planOf } from '../../../src/games/shell/render/plan.ts';
import { Rack } from '../../../src/games/shell/render/rack.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import { ITEMS, type ItemKind, type ShellKind } from '../../../src/games/shell/rules.ts';
import { anyhow, film, frame, place, sees, shells, v3, wait } from './film.ts';
import { choose, make, night, phase, see, turnOf, whole } from './play.ts';

afterEach(() => vi.unstubAllGlobals());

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

  it('each thing is there as what it is, dealt one after the other, and keeps its place until there are nine', () => {
    const things = Array.from({ length: 6 }, (): [ItemKind[], ItemKind[]] => [['tea', 'card'], ['glove', 'coin']]);
    const [scene, m] = [new ShellScene(), whole({ round: 3, lamps: 4, load: [['blank']], things })];
    const lies = (w: 0 | 1): { name: string; at: Vector3; size: number }[] => see(m).seats[w]!.items.map(({ id }) => {
      const o = scene.root.getObjectByName(`item ${id}`)!;
      return { name: String(o.userData.kind), at: place(o), size: o.scale.x };
    });
    film(scene, m, (v) => v.phase.name === 'deal' && v.phase.t > 0.35);
    expect(see(m).seats[0]!.items.map(({ id }) => scene.root.getObjectByName(`item ${id}`) !== undefined)).toEqual([true, false]);
    film(scene, m, turnOf(0));
    const first = lies(0);
    expect(first.map((x) => x.name)).toEqual(['tea', 'card']);
    expect(lies(1).map((x) => x.name)).toEqual(['glove', 'coin']);
    for (let i = 0; i < 3; i++) {
      choose(m, 'at:0');
      m.step(1 / 60);
      film(scene, m, turnOf(0));
    }
    expect(see(m).seats[0]!.items).toHaveLength(8);
    lies(0).slice(0, 2).forEach((x, i) => expect(x.at.distanceTo(first[i]!.at)).toBeLessThan(0.002));
    choose(m, 'at:0');
    m.step(1 / 60);
    film(scene, m, turnOf(0));
    const ten = lies(0);
    expect(ten).toHaveLength(10);
    for (const x of ten) expect(x.size).toBeCloseTo(1.15 * 0.72, 2);
    ten.forEach((a, i) => ten.slice(i + 1).forEach((b) => expect(a.at.distanceTo(b.at)).toBeGreaterThan(0.08)));
  });

  it('as many lamps burn as each has left', () => {
    const [scene, m] = [new ShellScene(), make({ load: [['live', 'live', 'blank']] })];
    film(scene, m, turnOf(0));
    expect(scene.burning).toEqual([3, 3]);
    choose(m, 'at:2');
    film(scene, m, phase('pump'));
    expect(scene.burning).toEqual([3, 2]);
  });

  it('there are as many bowls as lamps to begin with, also when the match before had more', () => {
    const scene = new ShellScene();
    const bowls = (round: 1 | 3): number => {
      film(scene, whole({ round }), turnOf(0));
      return scene.bowls;
    };
    expect(bowls(3)).toBe(8);
    scene.cut();
    expect(bowls(1)).toBe(4);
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

describe('before a match', () => {
  /** What the graphics card has to get ready for it. */
  const look = (o: Mesh): string => {
    const m = o.material as MeshStandardMaterial;
    return JSON.stringify([m.type, m.transparent, m.side, m.vertexColors, !!m.map, m.flatShading ?? null, 'isInstancedMesh' in o, Object.keys(o.geometry.attributes).sort()]);
  };
  const all = (scene: ShellScene): Mesh[] => {
    const l: Mesh[] = [];
    scene.root.traverse((o) => { if ((o as Mesh).isMesh || 'isSprite' in o) l.push(o as Mesh); });
    return l;
  };

  it('everything is there already, hidden: the first thing dealt must not make the picture stop', () => {
    const scene = new ShellScene();
    const looks = new Set(all(scene).map(look));
    const shapes = new Set(all(scene).map((o) => o.geometry));
    const late = new Set<string>();
    const load: ShellKind[] = ['blank', 'live', 'blank', 'live', 'blank', 'live', 'blank', 'live'];
    const dealt = new Set<string>();
    for (const mine of [[...ITEMS.slice(0, 20)], [...ITEMS].reverse().slice(0, 20)]) {
      const m = whole({ a: 'ai', level: 'easy', round: 2, lamps: 4, seed: 6, load: [load], things: [[mine, [...ITEMS.slice(0, 20)]]] });
      for (let i = 0; i < 90 * 20; i++) {
        frame(scene, m, 20);
        for (const o of all(scene)) if (!looks.has(look(o))) late.add(look(o));
        if (i % 40 === 0) scene.root.traverse((g) => {
          if (!g.name.startsWith('item ')) return;
          dealt.add(g.userData.kind as string);
          g.traverse((o) => { if ((o as Mesh).isMesh && !shapes.has((o as Mesh).geometry)) late.add(`the shape of ${g.userData.kind}`); });
        });
      }
      scene.cut();
    }
    expect(dealt.size).toBe(ITEMS.length);
    expect([...late]).toEqual([]);
  }, 30_000);

  it('also for a night: the stall, what is bought there, and the mask', () => {
    const scene = new ShellScene();
    const looks = new Set(all(scene).map(look));
    const late = new Set<string>();
    const m = night({ seed: 5, lamps: 1, load: [['honey', 'echo', 'gold', 'live']], things: [[[], []]], tempt: 'gerhana', dares: ['bare'], run: { pot: 9000, masks: ['wind'], own: ['salt', 'honey', 'echo'] } });
    const been = new Set<string>();
    for (let i = 0; i < 20 * 260 && see(m).night! < 2; i++) {
      const v = see(m);
      been.add(v.phase.name);
      if (i % 20 === 0) {
        if (turnOf(0)(v)) choose(m, v.spent < 2 ? 'at:0' : 'at:2');
        if (v.phase.name === 'ask') choose(m, 'on');
        if (v.phase.name === 'dare' || v.phase.name === 'bargain') choose(m, 'yes');
        const good = v.stall?.goods.find((g) => !g.sold && !g.no);
        if (v.stall && v.phase.t > 3 && !good) choose(m, 'leave');
        if (good) choose(m, `good:${good.id}`);
        if (good) choose(m, 'buy');
      }
      frame(scene, m, 20);
      for (const o of all(scene)) if (!looks.has(look(o))) late.add(look(o));
    }
    expect(see(m).night).toBe(2);
    // The whole story, two masks, the dawn and his seat.
    for (const o of [{ story: 'all' as const, run: { round: 1 as const, masks: ['wind' as const] } }, { story: 'heard' as const, run: { night: 7, round: 3 as const, masks: ['wind' as const, 'thunder' as const] } }]) {
      const told = night({ lamps: 1, load: [['live', 'blank']], things: [[[], []]], ...o });
      for (let i = 0; i < 20 * 200 && see(told).phase.name !== 'over' && see(told).night! < 10; i++) {
        const v = see(told);
        if (i % 20 === 0) {
          if (turnOf(0)(v)) choose(told, 'at:2');
          if (v.tale) { been.add(v.tale.moment); choose(told, v.phase.t > 2 ? 'next' : ''); }
          if (v.stall && v.phase.t > 1) choose(told, 'leave');
          if (v.ask && v.phase.t > 1) choose(told, v.seat || v.night! < 7 ? 'home' : 'on');
        }
        frame(scene, told, 20);
        for (const x of all(scene)) if (!looks.has(look(x))) late.add(look(x));
      }
      scene.cut();
    }
    const salt = night({ load: [['salt', 'live', 'blank']], things: [[['tea'], ['tea']]] });
    for (let i = 0; i < 20 * 30; i++) {
      if (i % 20 === 0 && turnOf(0)(see(salt))) choose(salt, 'at:2');
      frame(scene, salt, 20);
      if (see(salt).fired) been.add(see(salt).fired!);
      for (const o of all(scene)) if (!looks.has(look(o))) late.add(look(o));
    }
    expect([...been]).toEqual(expect.arrayContaining(['stall', 'mask', 'ask', 'dare', 'bargain', 'salt', 'start', 'back', 'freed', 'home', 'dawn', 'after', 'seat']));
    expect([...late]).toEqual([]);
  }, 30_000);

  it('and none of it is seen', () => {
    const scene = new ShellScene();
    const seen: string[] = [];
    scene.root.traverseVisible((o) => { if (o.userData.kind) seen.push(String(o.userData.kind)); });
    expect(seen).toEqual([]);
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

  it('grey shells in fog, that tell nobody which they are', () => {
    const [scene, m] = [new ShellScene(), night({ run: { masks: ['fog'], round: 3 } })];
    film(scene, m, (v) => v.phase.name === 'drop' && v.phase.t > 1);
    const kinds: unknown[] = [];
    scene.root.traverse((o) => { if (o.name === 'shell' && o.userData.kind) kinds.push(o.userData.kind); });
    expect(kinds).toHaveLength(see(m).shown.length);
    expect(new Set(kinds)).toEqual(new Set(['hidden']));
  });

  it('at dawn there is no hum', () => {
    const hums = (m: ReturnType<typeof night>): boolean => { const scene = new ShellScene(); film(scene, m, (v) => v.phase.name === 'turn'); return play(scene.noises()).hums.includes(1); };
    expect([hums(night({ story: 'none', run: { night: 7, masks: ['wind', 'thunder'] } })), hums(night({ story: 'none', run: { night: 8, masks: [] } }))]).toEqual([true, false]);
  });
  it('that the opening was heard is kept in this browser, and blocked storage breaks nothing', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
    expect(heard()).toBe(false);
    hears();
    expect(heard()).toBe(true);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(hears).not.toThrow();
    expect(heard()).toBe(false);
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

describe('the lamps and the shadows of a whole match', () => {
  /** How many flames burn on the table before each. */
  const flames = (scene: ShellScene): [number, number] => {
    const at: [number, number] = [0, 0];
    scene.root.traverse((o) => {
      if (o.name !== 'flame' || !o.visible) return;
      const p = place(o);
      if (p.y > TOP && p.y < TOP + 0.2) at[p.z > 0 ? 0 : 1]++;
    });
    return at;
  };
  /** The lights on the table before each. */
  const lights = (scene: ShellScene): [number, number] => {
    const at: [number, number] = [0, 0];
    scene.root.traverse((o) => { if (o instanceof PointLight && Math.abs(o.position.z) > 0.2 && Math.abs(o.position.z) < 0.5) at[o.position.z > 0 ? 0 : 1] = o.intensity; });
    return at;
  };

  it('in the dark all lamps of that side are out and its light is gone, and the other side keeps both', () => {
    const [scene, m] = [new ShellScene(), whole({ special: true, lamps: 2, load: [['live', 'live', 'live', 'blank']], things: [[[], []]] })];
    film(scene, m, turnOf(0));
    expect(flames(scene)).toEqual([2, 2]);
    for (let i = 0; i < 9 && !see(m).seats[0]!.dark; i++) {
      choose(m, 'at:0');
      film(scene, m, phase('pump'));
      film(scene, m, turnOf(0));
    }
    film(scene, m, wait(2));
    expect(see(m).seats.map((s) => s.dark)).toEqual([true, false]);
    expect(flames(scene)[0]).toBe(0);
    expect(flames(scene)[1]).toBe(see(m).seats[1]!.lamps);
    expect(lights(scene)[0]).toBeLessThan(0.01);
    expect(lights(scene)[1]).toBeGreaterThan(0.1);
  });

  it('a lamp that is lit again has a flame', () => {
    const [scene, m] = [new ShellScene(), whole({ round: 2, lamps: 3, load: [['live', 'blank', 'blank', 'live']], things: [[['matches'], []]] })];
    film(scene, m, turnOf(0));
    choose(m, 'at:0');
    film(scene, m, phase('pump'));
    film(scene, m, turnOf(0));
    film(scene, m, wait(0.1));
    const before = flames(scene)[0];
    expect(before).toBe(see(m).seats[0]!.lamps);
    expect(before).toBeLessThan(3);
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    let [part, t] = ['', 0];
    film(scene, m, (v) => v.used?.kind === 'matches', (v) => {
      if (!v.move) return;
      if (part !== v.move.part) [part, t] = [v.move.part, 0];
      m.input(0, { kind: 'reach', along: byItself(v.move.part, Math.max(0, (t += 1 / 60) - 0.6)) });
    });
    film(scene, m, wait(1.5)); // the match itself burns no more
    expect(flames(scene)[0]).toBe(before + 1);
  });

  it('the shadows dance when a round is won, and not before', () => {
    const [scene, m] = [new ShellScene(), whole({ round: 2, lamps: 1, load: [['live', 'live', 'blank']], things: [[[], []]] })];
    /** How far the shadows lean, at most, before the round is won or after it. */
    const lean = (won: boolean, of: (v: ShellView) => boolean): number => {
      let most = 0;
      film(scene, m, of, () => phase('won')(see(m)) === won && scene.root.traverse((o) => { if (o.name === 'shadow') most = Math.max(most, Math.abs(o.rotation.z)); }));
      return most;
    };
    expect(lean(false, turnOf(0))).toBeLessThan(0.06);
    choose(m, 'at:2');
    expect(lean(false, phase('won'))).toBeLessThan(0.06);
    expect(lean(true, wait(1.5))).toBeGreaterThan(0.12);
  });
});
