import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CHANNELS, STAND, type Channels, type Part } from '../../src/core/render/person/channels.ts';
import { Feet, type Place } from '../../src/core/render/person/feet.ts';
import { Flow } from '../../src/core/render/person/flow.ts';
import { Gaze } from '../../src/core/render/person/gaze.ts';
import { Walk } from '../../src/core/render/person/walk.ts';
import { glad, habit, sad } from '../../src/core/render/person/acts.ts';

const pose = (p: Part): Channels => ({ ...STAND, ...p });
const RATES = [30, 60, 144];
/** Where both feet are on the floor of the world, for a pose there. */
function soles(p: Channels, { x, z, turn, tall }: Place): { x: number; z: number; y: number }[] {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  return [[p.Rx, p.Rz, p.Ry], [p.Lx, p.Lz, p.Ly]].map(([a, b, y]) => ({ x: x + tall * (cos * a! + sin * b!), z: z + tall * (cos * b! - sin * a!), y: y! }));
}
const gap = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('from pose to pose', () => {
  it.each(RATES)('gets there soon, a little too far, and never jumps, at %i fps', (fps) => {
    const f = new Flow(pose({}));
    const to = pose({ ry: 1.885, cyaw: 1, hyaw: 1 });
    const [ry, cyaw] = [[] as number[], [] as number[]];
    for (let i = 0; i < fps; i++) {
      const p = f.step(to, 1 / fps);
      ry.push(p.ry - 0.885);
      cyaw.push(p.cyaw);
    }
    expect(ry[Math.ceil(fps * 0.6)]!).toBeCloseTo(1, 1);
    expect(Math.max(...ry)).toBeGreaterThan(1.005);
    expect(Math.max(...ry)).toBeLessThan(1.06);
    expect(Math.max(...ry.map((v, i) => v - (ry[i - 1] ?? 0))) * fps).toBeLessThan(9);
    expect(ry.at(-1)).toBeCloseTo(1, 2);
    expect(cyaw.at(-1)).toBeCloseTo(1, 2);
  });

  it('moves the hips before the chest, and the chest before the hands', () => {
    const f = new Flow(pose({}));
    const to = pose({ hyaw: 1, cyaw: 1, rx: 1.262 });
    for (let i = 0; i < 6; i++) f.step(to, 1 / 60);
    expect(f.now.hyaw).toBeGreaterThan(f.now.cyaw + 0.01);
    expect(f.now.cyaw).toBeGreaterThan(f.now.rx - 0.262 + 0.01);
  });

  it('goes on from what moved them, and does not blow up after a long picture', () => {
    const f = new Flow(pose({}));
    for (let i = 1; i <= 10; i++) f.follow(pose({ ry: 0.885 + i * 0.03 }), 1 / 60);
    expect(f.step(pose({ ry: 1.185 }), 1 / 60).ry).toBeGreaterThan(1.19);
    for (const dt of [0.1, 0.1, 0, 0.1]) for (const n of CHANNELS) expect(Math.abs(f.step(pose({ ry: 0.5 }), dt)[n])).toBeLessThan(3);
  });
});

describe('the feet', () => {
  /** Walks along `at` and gives what both feet did. */
  function walked(fps: number, sec: number, at: (t: number) => Omit<Place, 'tall'>, body: (t: number) => Part = () => ({})): { slid: number; both: number; steps: number; end: Channels; off: number; hips: number } {
    const feet = new Feet();
    const stood = [null, null] as ({ x: number; z: number } | null)[];
    let [slid, both, steps, hips, end, off] = [0, 0, 0, 0, pose({}), 0];
    for (let i = 0; i <= sec * fps; i++) {
      const place = { ...at(i / fps), tall: 1.03 };
      const p = pose(body(i / fps));
      feet.step(p, place, 1 / fps);
      const now = soles(p, place);
      now.forEach((s, n) => {
        if (s.y < 0.002) {
          if (!stood[n]) steps++;
          slid = Math.max(slid, gap(s, stood[n] ??= s));
        } else stood[n] = null;
      });
      if (now.every((s) => s.y > 0.004)) both++;
      hips = Math.min(hips, p.hy);
      end = p;
      const want = soles(pose(body(i / fps)), place);
      off = Math.max(gap(now[0]!, want[0]!), gap(now[1]!, want[1]!));
    }
    return { slid, both, steps, end, off, hips };
  }

  it.each(RATES)('step one after the other on the way, and never slide, at %i fps', (fps) => {
    const r = walked(fps, 4, (t) => ({ x: 0, z: -1.4 * Math.max(0, Math.min(2.2, t - 0.5)), turn: 0 }));
    expect(r.slid).toBeLessThan(0.002);
    expect(r.both).toBe(0);
    expect(r.steps).toBeGreaterThan(6);
    expect(r.steps).toBeLessThan(16);
    expect(r.off).toBeLessThan(0.075);
    expect(r.hips).toBeGreaterThan(-0.16);
  });

  it('also backwards, to the side, turning, and pushed', () => {
    for (const at of [(t: number) => ({ x: 0, z: 1.2 * Math.min(2, t), turn: 0 }), (t: number) => ({ x: 0.8 * Math.min(2, t), z: 0, turn: 0 }), (t: number) => ({ x: 0, z: 0, turn: Math.min(Math.PI, t * 2) }), (t: number) => ({ x: 0, z: 0.6 * (1 - Math.exp(-9 * t)), turn: 0 })]) {
      const r = walked(60, 3.5, at);
      expect(r.slid).toBeLessThan(0.002);
      expect(r.both).toBe(0);
      expect(r.off).toBeLessThan(0.075);
    }
  });

  it('stay while the body only shifts above them', () => {
    expect(walked(60, 3, () => ({ x: 0, z: 0, turn: 0 }), (t) => ({ hx: 0.05 * Math.sin(t * 3), hy: -0.05, cyaw: 0.5 * Math.sin(t * 2) })).steps).toBe(2);
  });

  it('are there at once in another place, and leave the floor in a jump', () => {
    const feet = new Feet();
    feet.step(pose({}), { x: 0, z: 0, turn: 0, tall: 1 }, 1 / 60);
    const p = pose({});
    feet.step(p, { x: 3, z: 0, turn: 1, tall: 1 }, 1 / 60);
    expect(p.Rx).toBeCloseTo(STAND.Rx, 6);
    let up = pose({});
    for (let i = 0; i < 20; i++) feet.step(up = pose({ hy: 0.2, Ry: 0.2, Ly: 0.2 }), { x: 3, z: 0, turn: 1, tall: 1 }, 1 / 60);
    expect(up.Ry).toBeCloseTo(0.2, 1);
  });
});

describe('the head', () => {
  it('turns to a place, the eyes first, and no further than a neck does', () => {
    const g = new Gaze();
    let p = pose({});
    g.step(p, new Vector3(-3, 1.6, -3), 1 / 60);
    p = pose({});
    g.step(p, new Vector3(-3, 1.6, -3), 1 / 60);
    expect(p.gx).toBeLessThan(0);
    for (let i = 0; i < 120; i++) g.step(p = pose({}), new Vector3(-3, 1.6, -3), 1 / 60);
    expect(p.nyaw).toBeCloseTo(Math.PI / 4, 1);
    for (let i = 0; i < 120; i++) g.step(p = pose({}), new Vector3(0.1, 1.6, 3), 1 / 60);
    expect(Math.abs(p.nyaw)).toBeLessThan(1.2);
    for (let i = 0; i < 120; i++) g.step(p = pose({}), null, 1 / 60);
    expect(p.nyaw).toBeCloseTo(0, 2);
  });
});

describe('someone who is not there yet', () => {
  it('gets there, softly', () => {
    const w = new Walk();
    w.put(0, 3);
    let [last, most] = [3, 0];
    for (let i = 0; i < 60 * 4; i++) {
      w.step(1 / 60, 1.5);
      most = Math.max(most, (last - w.z) * 60);
      last = w.z;
    }
    expect(most).toBeLessThan(1.52);
    expect(w.far).toBeLessThan(0.01);
  });
});

describe('waiting, winning and losing', () => {
  const SLOTS = [0, 1, 2, 3];
  const numbers = (p: Part): string => JSON.stringify(Object.entries(p).map(([n, v]) => [n, v!.toFixed(2)]));

  it('is different for each of the four', () => {
    for (const act of [(s: number) => glad(s, 0.9), (s: number) => sad(s, 2.4), (s: number) => Array.from({ length: 200 }, (_, i) => habit(s, i / 10)).filter((p) => p)[10]!]) expect(new Set(SLOTS.map((s) => numbers(act(s)))).size).toBe(4);
  });

  it('goes on for as long as it has to, without a jump', () => {
    for (const s of SLOTS) {
      for (const act of [glad, sad]) {
        let was = pose(act(s, 0));
        for (let t = 1 / 60; t < 20; t += 1 / 60) {
          const now = pose(act(s, t));
          for (const n of ['rx', 'ry', 'rz', 'lx', 'ly', 'lz', 'hy', 'Ry', 'cyaw', 'cbend', 'nbend'] as const) expect(Math.abs(now[n] - was[n]), `${act.name} ${s}, ${n} at ${t.toFixed(2)}`).toBeLessThan(0.13);
          was = now;
        }
      }
    }
  });

  it('has nobody jump who asked for less motion, and ends still', () => {
    for (const s of SLOTS) {
      for (let t = 0; t < 6; t += 0.05) expect(Math.max(glad(s, t, true).Ry ?? 0, glad(s, t, true).hy ?? 0)).toBeLessThan(0.02);
      expect(numbers(glad(s, 4, true))).toBe(numbers(glad(s, 9, true)));
    }
  });

  it('has a habit only now and then', () => {
    for (const s of SLOTS) {
      const on = Array.from({ length: 600 }, (_, i) => habit(s, i / 10) !== null).filter(Boolean).length / 600;
      expect(on).toBeGreaterThan(0.15);
      expect(on).toBeLessThan(0.45);
    }
  });
});
