import { Bone, Quaternion, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { Archer, type Doing as Shooting } from '../../src/games/archery/render/archer.ts';
import { Bowler, RELEASE, THROW_SEC, type Doing as Bowling } from '../../src/games/bowling/render/bowler.ts';
import { Fighter, type Around } from '../../src/games/sword/render/fighter.ts';
import type { FighterView } from '../../src/games/sword/match.ts';

const FPS = 60;
const HOLD = 0.7;

const MOODS = ['joy', 'sorrow'];
/** Goes from every state to every other one that can follow it (not what `never` says; for one mood after another see figures-feet), and gives the furthest any bone gets in one picture, m. */
function furthest<S>(states: Record<string, (t: number) => S>, make: () => { group: Object3D; show: (s: S) => void }, never: (from: string, to: string) => boolean = () => false): { far: number; where: string } {
  let worst = { far: 0, where: '' };
  for (const from of Object.keys(states)) {
    for (const to of Object.keys(states)) {
      if (from === to || (MOODS.includes(from) && MOODS.includes(to)) || never(from, to)) continue;
      const one = make();
      let was = new Map<string, Vector3>();
      for (const n of [from, to]) {
        for (let i = 0; i < HOLD * FPS; i++) {
          one.show(states[n]!(i / FPS));
          one.group.updateMatrixWorld(true);
          const now = new Map<string, Vector3>();
          one.group.traverse((o) => { if (o instanceof Bone) now.set(o.name, new Vector3().setFromMatrixPosition(o.matrixWorld)); });
          for (const [b, at] of now) {
            const far = was.has(b) ? at.distanceTo(was.get(b)!) : 0;
            if (far > worst.far && (n === to || i > 1)) worst = { far, where: `${b}, ${from} to ${to}, ${n} at ${(i / FPS).toFixed(2)}` };
          }
          was = now;
        }
      }
    }
  }
  return worst;
}

// 0.22 m in a picture is an elbow at 13 m/s, as the bow goes up. A pose that is not blended goes 0.5 m and more.
const LIMIT = 0.22;

describe('nobody jumps from one thing to another', () => {
  it('archer', () => {
    // From one turn to the next they are somewhere else.
    const AFTER: Record<string, string[]> = {
      watching: ['ready', 'joy', 'sorrow'], ready: ['pulling', 'aiming', 'watching'], pulling: ['ready', 'loosing'], aiming: ['ready', 'loosing'], loosing: ['ready', 'watching', 'joy', 'sorrow'],
      joy: ['watching', 'ready'], sorrow: ['watching', 'ready'],
    };
    const still: Shooting = { aim: { yaw: 0, pitch: 0 }, pull: null, loosed: null, mood: null, turn: true };
    const { far, where } = furthest<Shooting>({
      watching: () => ({ ...still, turn: false }), ready: () => still, pulling: (t) => ({ ...still, pull: Math.min(1, t * 2) }), aiming: (t) => ({ ...still, pull: Math.min(1, t * 4), aim: { yaw: 6, pitch: 4 } }),
      loosing: (t) => ({ ...still, loosed: t }), joy: () => ({ ...still, turn: false, mood: 'cheer' }), sorrow: () => ({ ...still, turn: false, mood: 'droop' }),
    }, () => { const a = new Archer(1); a.shoot(still.aim); return { group: a.group, show: (s) => a.update(1 / FPS, s) }; }, (from, to) => !AFTER[from]?.includes(to));
    expect(far, where).toBeLessThan(LIMIT);
  });

  it('bowler', () => {
    const { far, where } = furthest<Bowling>({
      watching: () => ({ throwing: null, holds: false, mood: null }), ready: () => ({ throwing: null, holds: true, mood: null }),
      joy: () => ({ throwing: null, holds: false, mood: 'cheer' }), sorrow: () => ({ throwing: null, holds: false, mood: 'droop' }),
    }, () => { const b = new Bowler(2); b.stand(0, 0); return { group: b.group, show: (s) => b.update(1 / FPS, s) }; });
    expect(far, where).toBeLessThan(LIMIT);
  });

  it('bowler, into a throw and out of it', () => {
    for (const before of [true, false]) {
      const b = new Bowler(0);
      b.stand(0, 0);
      let was: Vector3 | null = null;
      const hand = (): Vector3 => { b.group.updateMatrixWorld(true); return b.group.getObjectByName('handR')!.getWorldPosition(new Vector3()); };
      const show = (doing: Bowling, at: string): void => {
        b.update(1 / FPS, doing);
        const now = hand();
        if (was) expect(now.distanceTo(was), at).toBeLessThan(LIMIT);
        was = now;
      };
      for (let i = 0; i < 60; i++) show({ throwing: null, holds: before, mood: null }, `before, ${i}`);
      for (let t = 0; t < THROW_SEC; t += 1 / FPS) show({ throwing: t, holds: t < RELEASE, mood: null }, `throw at ${t.toFixed(2)}`);
    }
  });

  it('nor does a head turn at once when a mood begins', () => {
    const b = new Bowler(0);
    b.stand(0, 0);
    const head = b.group.getObjectByName('head')!;
    const was = new Quaternion();
    let most = 0;
    const show = (doing: Bowling, times: number): void => {
      for (let i = 0; i < times; i++) {
        was.copy(head.quaternion);
        b.update(1 / FPS, doing);
        most = Math.max(most, (head.quaternion.angleTo(was) * 180) / Math.PI);
      }
    };
    show({ throwing: null, holds: false, mood: null }, 200);
    most = 0;
    for (let n = 0; n < 12; n++) { // whatever they were looking at
      show({ throwing: null, holds: false, mood: null }, 70 + n * 23);
      show({ throwing: null, holds: false, mood: 'cheer' }, 2);
    }
    expect(most).toBeLessThan(3);
  });

  it('fighter', () => {
    const v: FighterView = { slot: 0, human: true, pos: { x: 0, y: 0, z: 1 }, way: { x: 0, y: 0.5, z: -0.8 }, guard: null, fast: 0, stab: false, stun: 0, hurt: 0, fallen: false, live: false, aimed: true, thrown: null, charge: 0 };
    const none: Around = { mood: null, edge: 0, wet: false };
    type Both = { v: FighterView; a: Around };
    const { far, where } = furthest<Both>({
      guard: () => ({ v, a: none }), side: () => ({ v: { ...v, way: { x: 0.9, y: 0.2, z: -0.4 } }, a: none }), stab: () => ({ v: { ...v, stab: true, way: { x: 0, y: 0, z: -1 } }, a: none }),
      stunned: (t) => ({ v: { ...v, stun: 1 - t }, a: none }), edge: () => ({ v, a: { ...none, edge: 1 } }),
      joy: () => ({ v, a: { ...none, mood: 'cheer' } }), sorrow: () => ({ v, a: { ...none, mood: 'droop' } }),
    }, () => { const f = new Fighter(0); return { group: f.group, show: (s) => f.update(s.v, new Vector3(0, 0, 1), 1 / FPS, s.a) }; }, (from) => MOODS.includes(from)); // the next round begins anew
    expect(far, where).toBeLessThan(0.25); // a stab goes at once
  });

  it('nor does the hand on the sword turn over at once when the forearm comes in line with it', () => {
    const v: FighterView = { slot: 0, human: true, pos: { x: 0, y: 0, z: 1 }, way: { x: 0, y: 0, z: -1 }, guard: null, fast: 0, stab: true, stun: 0, hurt: 0, fallen: false, live: false, aimed: true, thrown: null, charge: 0 };
    for (const mood of ['cheer', 'droop'] as const) {
      const f = new Fighter(0);
      const hand = f.group.getObjectByName('handR')!;
      const was = new Quaternion();
      let most = 0;
      for (let i = 0; i < 90; i++) {
        was.copy(hand.quaternion);
        f.update(v, new Vector3(0, 0, 1), 1 / FPS, { mood: i < 45 ? null : mood, edge: 0, wet: false });
        if (i > 1) most = Math.max(most, hand.quaternion.angleTo(was));
      }
      expect(most, mood).toBeLessThan(0.7);
    }
  });
});
