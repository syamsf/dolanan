import { Quaternion, type Object3D, type Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GUN, SCREW } from '../../../src/games/shell/render/gun.ts';
import { HIGH } from '../../../src/games/shell/render/items12.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import type { ItemKind, ShellKind } from '../../../src/games/shell/rules.ts';
import { gap, place, through as pierced, v3 } from './film.ts';
import { choose, see } from './play.ts';
import { begin, cylinder, depth, figures, NAMES, SEATS, through, use, type Film } from './using.ts';

beforeAll(figures, 60_000);

const KINDS = ['driver', 'shaker', 'oil', 'chalk'] as const satisfies readonly ItemKind[];
const ALL = [...KINDS, 'spare'] as const;
/** What a movement takes at most until the hand is free, s. */
const LONG = 11;
/** Along its own length, where it lies along x, its top to the left. */
const lying = (p: Vector3, high: number): Vector3 => v3(p.y - high, -p.x, p.z);
const SOLID: Record<(typeof KINDS)[number], (p: Vector3) => number> = {
  driver: (p) => { const q = lying(p, HIGH.driver); return Math.min(cylinder(q, 0.0105, 0.016, 0.062), cylinder(q, 0.0036, -0.068, 0.014)); },
  shaker: (p) => cylinder(p, 0.0375, 0.002, 0.108),
  oil: (p) => Math.min(cylinder(p, 0.0262, 0.001, 0.056), cylinder(p, 0.0055, 0.074, 0.152)),
  chalk: (p) => cylinder(lying(p, HIGH.chalk), 0.0062, -0.028, 0.028),
};
const shut = (o: Object3D, name: string): Object3D[] => { const all: Object3D[] = []; o.traverseVisible((x) => { if (x.name === name) all.push(x); }); return all; };
const slide = (f: Film): number => gap(f.scene.sitters[f.w].palm('L').at, f.scene.gun.root, v3(0, -0.014, GUN.slide(0) - 0.09), v3(0, -0.014, GUN.slide(0) + 0.09), 0.029);

describe.each(SEATS.map((w) => [NAMES[w], w] as const))('%s at the gun', (_, w) => {
  it.each(ALL)('%s: nothing jumps, neither the thing nor the gun nor a hand, and the gun goes through nobody', (kind) => {
    const f = begin(kind, w);
    use(f);
    const { scene } = f;
    const at = (): Record<string, Vector3 | null> => ({ thing: f.thing()?.visible ? place(f.thing()!) : null, gun: place(scene.gun.root), butt: place(scene.gun.root, GUN.butt), right: scene.sitters[w].palm('R').at, left: scene.sitters[w].palm('L').at, ball: scene.loading.ball.visible ? place(scene.loading.ball) : null });
    let [before, n] = [at(), 0];
    const far: Record<string, number> = {};
    const through2 = new Set<string>();
    through(f, () => {
      const now = at();
      const used = !see(f.m).seats[0]!.items.some((x) => x.id === f.id) && !see(f.m).move; // over the shoulder with it
      const reaches = (see(f.m).move?.age ?? 1) < 0.3; // empty hands may be quick
      for (const [k, p] of Object.entries(now)) if (p && before[k] && !(k === 'thing' && used) && !(reaches && (k === 'left' || k === 'right'))) far[k] = Math.max(far[k] ?? 0, p.distanceTo(before[k]!));
      before = now;
      if (n++ % 4 === 0 && see(f.m).move) for (const x of pierced(scene, v3(0, 9, 0))) through2.add(`${x} at ${see(f.m).move!.age.toFixed(1)} ${see(f.m).move!.over.toFixed(1)}`);
    }, LONG);
    for (const [k, d] of Object.entries(far)) expect(d, k).toBeLessThan(0.12);
    expect([...through2]).toEqual([]);
    expect(f.thing(), 'used up').toBeUndefined();
    expect(scene.hold.k, 'the gun is on its stand again').toBeLessThan(0.7);
  });

  it.each(KINDS)('%s: no finger is deep inside it, and it is in the hand', (kind) => {
    const f = begin(kind, w);
    use(f);
    f.go(0.6);
    let [n, worst, at, off] = [0, 0, '', 0];
    through(f, () => {
      const { move } = see(f.m);
      const o = f.thing();
      if (!move || move.job !== kind || !o || move.k >= 1 || n++ % 5) return;
      const d = depth(f.scene, w, o, SOLID[kind]);
      off = Math.max(off, place(o).distanceTo(f.scene.sitters[w].palm('R').at));
      if (d > worst) [worst, at] = [d, `along ${move.along.toFixed(2)}, k ${move.k.toFixed(2)}`];
    });
    expect(n).toBeGreaterThan(20);
    expect(off).toBeLessThan(0.12);
    expect(worst, at).toBeLessThan(0.005);
  });

  it.each(ALL)('%s: put back halfway, all is where it was', (kind) => {
    const f = begin(kind, w);
    const [home, turn] = [place(f.thing()!), f.thing()!.quaternion.clone()];
    use(f);
    f.go(kind === 'shaker' ? 2.6 : 1.6, (t) => 0.3 * Math.sin(t * 9));
    expect(f.m.view.scene).toMatchObject({ move: { job: kind } });
    choose(f.m, 'back');
    expect(see(f.m).move).toBeNull();
    let [before, far] = [place(f.thing()!), 0];
    f.go(2, undefined, () => {
      far = Math.max(far, place(f.thing()!).distanceTo(before));
      before = place(f.thing()!);
    });
    expect(far).toBeLessThan(0.12);
    expect(place(f.thing()!).distanceTo(home)).toBeLessThan(0.003);
    expect(f.thing()!.quaternion.angleTo(turn)).toBeLessThan(0.02);
    expect(f.thing()!.visible).toBe(true);
    const { gun, hold, loading } = f.scene;
    expect([hold.k, loading.ball.visible, gun.chalk.root.visible, gun.back]).toEqual([0, false, false, 0]);
    expect(gun.screw.position.distanceTo(SCREW)).toBeLessThan(1e-6);
    expect([...shut(f.scene.root, 'in the glass'), ...shut(f.scene.root, 'lid'), ...shut(f.scene.root, 'oil')]).toEqual([]);
  });

  it('the driver is in the screw while it turns, and brings it out; then the shell of the chamber goes round', () => {
    const f = begin('driver', w);
    use(f);
    f.go(1);
    const tip = (): Vector3 => f.thing()!.localToWorld(v3(0.0685, HIGH.driver, 0));
    let [worst, last, turned, seen] = [0, 0, 0, 0];
    through(f, () => {
      const { move } = see(f.m);
      const { screw } = f.scene.gun;
      if (move?.job === 'driver' && move.k < 1) {
        worst = Math.max(worst, tip().distanceTo(place(screw)));
        expect(screw.rotation.x).toBeGreaterThanOrEqual(last);
        last = screw.rotation.x;
        turned = screw.position.x;
      }
      if (move?.k === 1 && shut(f.scene.root, 'goes round').length > 0) seen++;
    });
    expect(worst).toBeLessThan(0.02);
    expect(last).toBeGreaterThan(3);
    expect(turned - SCREW.x).toBeGreaterThan(0.009);
    expect(seen).toBeGreaterThan(40);
    expect(f.scene.gun.screw.position.distanceTo(SCREW), 'it is in again').toBeLessThan(1e-6);
  });

  it('oil runs on the chamber while the bottle is tipped', () => {
    const f = begin('oil', w);
    use(f);
    f.go(1.1);
    expect(shut(f.scene.root, 'oil')).toEqual([]);
    let [seen, worst] = [0, 0];
    through(f, () => {
      const [oil] = shut(f.scene.root, 'oil');
      if (!oil) return;
      seen++;
      const spout = f.thing()!.localToWorld(v3(0, 0.152, 0));
      const port = place(f.scene.gun.root, v3(0, 0.012, 0.012));
      worst = Math.max(worst, Math.hypot(spout.x - port.x, spout.z - port.z));
      expect(spout.y).toBeGreaterThan(port.y + 0.01);
    });
    expect(seen).toBeGreaterThan(50);
    expect(worst).toBeLessThan(0.03);
  });

  it('the chalk is where the word grows, and the word stays there until that shell is out', () => {
    const f = begin('chalk', w);
    use(f);
    f.go(1);
    const { chalk } = f.scene.gun;
    let [worst, last] = [0, 0];
    through(f, () => {
      const { move } = see(f.m);
      if (move?.job !== 'chalk' || move.k >= 1) return;
      expect(chalk.word).toBe('LIVE');
      expect(chalk.done).toBeGreaterThanOrEqual(last);
      last = chalk.done;
      worst = Math.max(worst, f.thing()!.localToWorld(v3(0.028, HIGH.chalk, 0)).distanceTo(place(f.scene.gun.root, chalk.tip(move.k).at)));
    });
    expect(worst).toBeLessThan(0.02);
    expect([chalk.word, chalk.done, chalk.root.visible]).toEqual(['LIVE', 1, true]);
    choose(f.m, 'at:2');
    f.go(9, (t) => Math.sin(t * 6), () => {
      const v = see(f.m);
      if (v.spent === 0) expect(chalk.word).toBe('LIVE');
    });
    expect(see(f.m).spent, see(f.m).phase.name).toBe(1);
    expect(chalk.root.visible).toBe(false);
  });

  it.each([2, 4, 9])('%i shells fall into the glass, all black, are shaken under a lid, and go back one by one', (many) => {
    const load = Array.from({ length: many }, (_, i): ShellKind => (i % 2 ? 'blank' : 'live'));
    const f = begin('shaker', w, { load });
    use(f);
    const inside = (): number => shut(f.scene.root, 'in the glass').length;
    const seen = new Set<number>();
    let [lid, shaken, was, loaded] = [0, 0, 0, 0];
    let up = true;
    through(f, () => {
      const v = see(f.m);
      const n = inside();
      seen.add(n);
      if (v.move?.job === 'shaker') {
        if (v.move.k > 0 && v.move.k < 1) {
          shaken++;
          expect(n).toBe(many);
          const [l] = shut(f.scene.root, 'lid');
          lid = Math.max(lid, place(l!).distanceTo(place(f.thing()!, v3(0, 0.109, 0))));
          for (const o of shut(f.scene.root, 'in the glass')) {
            const p = f.thing()!.worldToLocal(place(o));
            expect(Math.hypot(p.x, p.z) < 0.03 && p.y > 0.01 && p.y < 0.1, `${p.toArray()}`).toBe(true);
          }
        }
        if (v.move.k >= 1) {
          expect(v.inGun).toBeGreaterThanOrEqual(was);
          if (v.inGun > was) loaded++;
          was = v.inGun;
          expect(n + v.inGun, 'none is in both').toBeLessThanOrEqual(many);
          expect(f.scene.loading.ball.children.slice(1).some((o) => o.visible && f.scene.loading.ball.visible), 'black').toBe(false);
        } else up &&= n >= Math.max(...seen);
      }
    }, 14);
    expect(shaken).toBeGreaterThan(20);
    expect(lid).toBeLessThan(0.01);
    expect(up, 'none leaves it before it is shaken').toBe(true);
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: many + 1 }, (_, i) => i));
    expect(loaded).toBe(many);
    expect(see(f.m).move).toBeNull();
    expect(inside()).toBe(0);
  });

  it('a spare shell is taken from the table and pushed in; what it is only the player sees', () => {
    const f = begin('spare', w);
    const { loading } = f.scene;
    use(f);
    const kinds = new Set<string>();
    let [off, carried, last] = [0, 0, v3(0, 0, 0)];
    through(f, () => {
      if (loading.carried === null && !loading.ball.visible) return;
      expect(f.thing()?.visible ?? false, 'there is only one of it').toBe(false);
      loading.ball.children.forEach((o, i) => { if (o.visible) kinds.add(['dark', 'live', 'blank'][i]!); });
      last = place(loading.ball);
      if (loading.carried === null) return;
      carried++;
      expect(loading.carried).toBe(w);
      off = Math.max(off, loading.ball.position.distanceTo(f.scene.sitters[w].palm('L').at));
    });
    expect([...kinds]).toEqual([w ? 'dark' : 'live']);
    expect(carried).toBeGreaterThan(20);
    expect(off).toBeLessThan(0.07);
    expect(last.y).toBeGreaterThan(TOP + 0.1);
    expect(see(f.m).inGun).toBe(5);
  });

  it('the left hand has the gun by its slide while the right one works', () => {
    for (const kind of ['driver', 'oil', 'chalk'] as const) {
      const f = begin(kind, w);
      use(f);
      let [worst, n] = [0, 0];
      through(f, () => {
        if (f.scene.hold.k < 1) return;
        n++;
        worst = Math.max(worst, slide(f));
      });
      expect(n).toBeGreaterThan(60);
      expect(worst, kind).toBeLessThan(0.03);
    }
  });
});

it('what lies along the table lies so in the hand too: nothing of it is turned inside out', () => {
  const f = begin('driver', 0);
  use(f);
  f.go(0.3);
  let [worst, was] = [0, new Quaternion().copy(f.thing()!.quaternion)];
  f.go(1, undefined, () => {
    worst = Math.max(worst, was.angleTo(f.thing()!.quaternion));
    was = f.thing()!.quaternion.clone();
  });
  expect(worst).toBeLessThan(0.6);
});
