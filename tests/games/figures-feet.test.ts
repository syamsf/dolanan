import { Bone, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { LANE } from '../../src/games/bowling/lane.ts';
import { Archer } from '../../src/games/archery/render/archer.ts';
import { Bowler, RELEASE, THROW_SEC } from '../../src/games/bowling/render/bowler.ts';
import { Fighter } from '../../src/games/sword/render/fighter.ts';
import type { FighterView } from '../../src/games/sword/match.ts';

/** Follows both feet and finds how far one that stands flat on the floor gets from where it came down, and how far any bone goes in a picture, m. */
class Watch {
  slid = { far: 0, at: '' };
  jump = { far: 0, at: '' };
  private readonly stood = new Map<string, Vector3>();
  private was = new Map<string, Vector3>();

  constructor(private readonly who: Object3D) {}

  /** They may have moved since. */
  lift(): void { this.stood.clear(); }

  see(at: string): void {
    this.who.updateMatrixWorld(true);
    const now = new Map<string, Vector3>();
    this.who.traverse((o) => { if (o instanceof Bone) now.set(o.name, new Vector3().setFromMatrixPosition(o.matrixWorld)); });
    for (const [n, p] of now) {
      const far = this.was.has(n) ? p.distanceTo(this.was.get(n)!) : 0;
      if (far > this.jump.far) this.jump = { far, at: `${n}, ${at}` };
    }
    for (const S of ['R', 'L']) {
      const foot = now.get(`foot${S}`)!;
      const toe = now.get(`toe${S}`)!;
      if (toe.y > 0.0225 || foot.y > 0.098) { // the heel or all of it is up
        this.stood.delete(S);
        continue;
      }
      const from = this.stood.get(S) ?? toe;
      this.stood.set(S, from);
      const far = Math.hypot(toe.x - from.x, toe.z - from.z);
      if (far > this.slid.far) this.slid = { far, at: `${S}, ${at}` };
    }
    this.was = now;
  }
}

describe('feet stand where they are', () => {
  it.each([30, 60, 144])('through a whole turn at the lane, and after it, at %i fps', (fps) => {
    for (const slot of [0, 1, 2, 3]) {
      const b = new Bowler(slot);
      b.wait(2, 1.5, 0.75);
      const look = new Vector3(0, 1.5, 3);
      for (let i = 0; i < fps; i++) b.update(1 / fps, { throwing: null, holds: false, mood: null, look });
      b.come();
      const w = new Watch(b.group);
      const run = (sec: number, doing: (t: number) => Parameters<Bowler['update']>[1], what: string, x = (_: number) => 0.1): void => {
        for (let i = 0; i < sec * fps; i++) {
          b.stand(x(i / fps), 0);
          b.update(1 / fps, doing(i / fps));
          w.see(`${what} at ${(i / fps).toFixed(2)}`);
        }
      };
      run(2, () => ({ throwing: null, holds: true, mood: null }), 'aiming', (t) => 0.1 * Math.min(1, t));
      run(1, (t) => ({ throwing: t, holds: true, mood: null }), 'the run');
      const { slid } = w;
      for (let i = 0; i < (THROW_SEC - 1) * fps; i++) { // here the left one slides on purpose
        const t = 1 + i / fps;
        b.update(1 / fps, { throwing: t, holds: t < RELEASE, mood: null });
        w.see(`the slide at ${t.toFixed(2)}`);
      }
      w.slid = slid;
      w.lift();
      const ball = new Vector3(0.2, 0.1, -9);
      run(3, () => ({ throwing: null, holds: false, mood: null, look: ball, rolls: 0.3 }), 'back');
      run(2.5, () => ({ throwing: null, holds: false, mood: 'cheer' }), 'glad');
      run(1.5, () => ({ throwing: null, holds: false, mood: null }), 'after');
      expect(w.slid.far, `player ${slot}, ${w.slid.at}`).toBeLessThan(0.01);
      expect(w.jump.far * Math.min(1, fps / 60), `player ${slot}, ${w.jump.at}`).toBeLessThan(0.22);
      expect(b.group.position.z).toBeCloseTo(3.3, 1);
    }
  });

  it.each([30, 60, 144])('through a whole turn with the bow, at %i fps', (fps) => {
    for (const slot of [0, 1, 2, 3]) {
      const a = new Archer(slot);
      a.come();
      const w = new Watch(a.group);
      const shoot = (t: number): void => {
        const aim = { yaw: 5 * Math.min(1, Math.max(0, t - 1)), pitch: 2 };
        a.shoot(aim);
        const loosed = t > 6 ? t - 6 : null;
        a.update(1 / fps, { aim, pull: t > 1 && t <= 6 ? Math.min(1, t - 1) : null, loosed, mood: null, turn: true, golden: true });
        w.see(`${t.toFixed(2)}`);
      };
      for (let t = 0; t < 9; t += 1 / fps) shoot(t);
      expect(w.slid.far, `player ${slot}, ${w.slid.at}`).toBeLessThan(0.01);
      expect(w.jump.far * Math.min(1, fps / 60), `player ${slot}, ${w.jump.at}`).toBeLessThan(0.22);
    }
  });

  it('in a duel: pushed back, stunned, hit and in a hard cut', () => {
    for (const side of [0, 1] as const) {
      const f = new Fighter(side);
      const w = new Watch(f.group);
      const v: FighterView = { slot: side * 2, human: true, pos: { x: 0, y: 0, z: 1 }, way: { x: 0, y: 0.5, z: -0.8 }, guard: null, fast: 0, stab: false, stun: 0, hurt: 0, fallen: false, live: true, aimed: true, thrown: null, charge: 0 };
      let z = 1;
      for (let t = 0; t < 6; t += 1 / 60) {
        if (Math.abs(t - 2) < 0.005) f.jolt(1);
        z += ((t > 2 ? 1.5 : 1) - z) * (1 - Math.exp(-9 / 60));
        const swing = t > 4 && t < 4.3;
        const a = swing ? -1 + ((t - 4) / 0.3) * 2 : t > 4 ? Math.max(0, 1 - (t - 4.3) * 3) : -Math.max(0, t - 3);
        f.update({ ...v, way: { x: a, y: 0.4, z: -0.8 }, fast: swing ? 0.8 : 0, stun: Math.max(0, t > 2 ? 3 - t : 0) }, new Vector3(0, 0, z), 1 / 60, { mood: null, edge: 0, wet: false });
        w.see(t.toFixed(2));
      }
      expect(w.slid.far, w.slid.at).toBeLessThan(0.01);
      expect(w.jump.far, w.jump.at).toBeLessThan(0.25);
    }
  });
});

describe('a throw that comes early', () => {
  it.each([0, 0.1, 0.4, 0.8])('leaves the ball where the lane has it, %f s after the turn began', (sec) => {
    for (const slot of [0, 3]) {
      const b = new Bowler(slot);
      b.come();
      b.stand(0.2, 0.02);
      for (let i = 0; i < sec * 60; i++) b.update(1 / 60, { throwing: null, holds: true, mood: null });
      for (let t = 0; t < RELEASE; t += 1 / 60) b.update(1 / 60, { throwing: t, holds: true, mood: null });
      b.update(1 / 60, { throwing: RELEASE, holds: true, mood: null });
      expect(b.ball.getWorldPosition(new Vector3()).distanceTo(new Vector3(0.2, LANE.ball + 0.01, -0.05))).toBeLessThan(0.06);
    }
  });
});

const STILL: FighterView = { slot: 0, human: true, pos: { x: 0, y: 0, z: 1 }, way: { x: 0, y: 0.5, z: -0.8 }, guard: null, fast: 0, stab: false, stun: 0, hurt: 0, fallen: false, live: true, aimed: true, thrown: null, charge: 0 };
const NOTHING = { mood: null, edge: 0, wet: false };

describe('a hit that sends them back', () => {
  it.each([0.5, 1.16, 1.74].flatMap((push) => [30, 60, 144].map((fps) => [push, fps] as const)))('by %f m: the feet go with the body and no further, at %i fps', (push, fps) => {
    const f = new Fighter(0);
    const [at, was] = [new Map<string, Vector3>(), new Map<string, Vector3>()];
    let [z, last, low] = [1, 1, 0];
    const bone = (n: string): Vector3 => f.group.getObjectByName(n)!.getWorldPosition(new Vector3());
    for (let i = 0; i < 2.5 * fps; i++) {
      const t = i / fps;
      z += ((t > 1 ? 1 + push : 1) - z) * (1 - Math.exp(-9 / fps));
      f.update({ ...STILL, stun: Math.max(0, t > 1 ? 2 - t : 0) }, new Vector3(0, 0, z), 1 / fps, NOTHING);
      f.group.updateMatrixWorld(true);
      for (const n of ['toeR', 'toeL', 'pelvis']) at.set(n, bone(n));
      if (t > 0.5) {
        const body = Math.abs(z - last);
        for (const n of ['toeR', 'toeL']) {
          expect(at.get(n)!.distanceTo(was.get(n)!), `${n} at ${t.toFixed(2)}`).toBeLessThan(Math.max(body + 0.06 * (60 / fps), 0.22));
          expect(Math.abs(at.get(n)!.z - z), `${n} from the body at ${t.toFixed(2)}`).toBeLessThan(0.75);
        }
        low = Math.max(low, 0.8 - at.get('pelvis')!.y);
      }
      last = z;
      for (const [n, v] of at) was.set(n, v);
    }
    expect(low).toBeLessThan(0.16);
  });
});

describe('a sword held still', () => {
  it('is held by hands that are still, wherever it points', () => {
    let worst = { far: 0, at: '' };
    for (let x = -1; x <= 1.001; x += 0.25) for (let y = -1; y <= 1.001; y += 0.25) for (const z of [-0.6, -0.1]) {
      const f = new Fighter(0);
      const hands = ['handR', 'handL'].map((n) => f.group.getObjectByName(n)!);
      const was = hands.map((h) => h.quaternion.clone());
      const way = new Vector3(x, y, z).normalize();
      for (let i = 0; i < 90; i++) {
        hands.forEach((h, n) => was[n]!.copy(h.quaternion));
        f.update({ ...STILL, way: { x: way.x, y: way.y, z: way.z } }, new Vector3(0, 0, 1), 1 / 60, NOTHING);
        if (i > 60) hands.forEach((h, n) => { const far = h.quaternion.angleTo(was[n]!); if (far > worst.far) worst = { far, at: `${h.name}, ${way.toArray().map((v) => v.toFixed(2))}` }; });
      }
    }
    expect(worst.far, worst.at).toBeLessThan(0.02);
  });
});

describe('who comes next', () => {
  it('walks the last bit, also from where they waited', () => {
    const b = new Bowler(1);
    b.wait(2, 1.5, 0.75);
    b.update(1 / 60, { throwing: null, holds: false, mood: null });
    b.come();
    b.stand(0, 0);
    expect(b.group.position.z).toBeGreaterThan(3.8);
    const a = new Archer(1);
    a.wait(2, 1.5, 0);
    a.update(1 / 60, { aim: { yaw: 0, pitch: 0 }, pull: null, loosed: null, mood: null, turn: false });
    a.come();
    a.shoot({ yaw: 0, pitch: 0 });
    expect(a.group.position.z).toBeGreaterThan(0.4);
  });

  it('is where they wait at once when that is somewhere else, also out of a throw', () => {
    const b = new Bowler(1);
    b.stand(0, 0);
    b.update(1 / 60, { throwing: 1.2, holds: true, mood: null });
    b.wait(2.75, 0.9, 0.7);
    b.update(1 / 60, { throwing: null, holds: false, mood: null });
    expect(b.group.position.distanceTo(new Vector3(2.75, 0, 0.9))).toBeLessThan(0.01);
  });

  it('begins an act at its beginning, also after another one', () => {
    for (const slot of [0, 1, 2, 3]) {
      const b = new Bowler(slot);
      b.stand(0, 0);
      const w = new Watch(b.group);
      for (let i = 0; i < 240; i++) {
        b.update(1 / 60, { throwing: null, holds: false, mood: i < 120 ? 'cheer' : 'droop' });
        if (i > 60) w.see(`${slot}, ${i}`);
      }
      expect(w.jump.far, w.jump.at).toBeLessThan(0.22);
    }
  });

  it('does not bob up when a throw begins on the way', () => {
    const b = new Bowler(0);
    b.come();
    b.stand(0, 0);
    let [was, most] = [0, 0];
    for (let i = 0; i < 60; i++) {
      b.update(1 / 60, { throwing: i < 25 ? null : (i - 25) / 60, holds: true, mood: null });
      const { y } = b.group.getObjectByName('pelvis')!.position;
      if (i > 0) most = Math.max(most, Math.abs(y - was));
      was = y;
    }
    expect(most).toBeLessThan(0.025);
  });
});

it('the arms of an archer do not turn over as the arrow goes', () => {
  for (const slot of [0, 1, 2, 3]) {
    const a = new Archer(slot);
    const aim = { yaw: 0, pitch: 2 };
    a.shoot(aim);
    const bones = ['handR', 'foreR', 'upperR', 'handL', 'foreL', 'upperL'].map((n) => a.group.getObjectByName(n)!);
    let worst = { far: 0, at: '' };
    for (let i = 0; i < 300; i++) {
      const was = bones.map((b) => b.quaternion.clone());
      const t = i / 60 - 1;
      a.update(1 / 60, { aim, pull: t > 0 && t < 1.5 ? Math.min(1, t) : null, loosed: t >= 1.5 && t < 3 ? t - 1.5 : null, mood: null, turn: true });
      if (i > 5) bones.forEach((b, n) => { const far = b.quaternion.angleTo(was[n]!); if (far > worst.far) worst = { far, at: `${slot}, ${b.name} at ${t.toFixed(2)}` }; });
    }
    expect(worst.far, worst.at).toBeLessThan(0.8); // the hand springs away from the string
  }
});
