import { Object3D, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SIDES } from '../../../src/core/render/person/bones.ts';
import { SEAT, Sitter, TOP, type Hand } from '../../../src/games/shell/render/sitter.ts';
import type { Mood } from '../../../src/games/shell/dealer.ts';

const LOOK = { skin: '#b9794c', hair: '#1c1518', eyes: '#2b1a10', dye: '#4a2470' };
const DT = 1 / 60;
const run = (s: Sitter, sec: number, from = 0, each: (t: number) => void = () => {}): void => {
  for (let i = 0; i < sec / DT; i++) {
    each(from + i * DT);
    s.update(from + i * DT, DT);
  }
};
/** Every number of its bones and hands. */
const numbers = (s: Sitter): number[] => {
  s.root.updateMatrixWorld(true);
  const all: number[] = [];
  s.root.traverse((o) => all.push(...o.matrixWorld.elements));
  return all;
};
const head = (s: Sitter): Vector3 => {
  const o = new Object3D();
  s.wear(o);
  s.root.updateMatrixWorld(true);
  const at = o.getWorldPosition(new Vector3());
  o.removeFromParent();
  return at;
};

afterEach(() => vi.unstubAllGlobals());

describe.each([['as usual', false], ['with less motion', true]])('someone at the table, %s', (_, less) => {
  const sit = (own = false): Sitter => {
    if (less) vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const s = new Sitter(LOOK, own);
    s.root.position.z = SEAT;
    return s;
  };

  it('gets a hand to any place in front of them within a second', () => {
    const s = sit(true);
    run(s, 1);
    let t = 1;
    for (const S of SIDES) {
      const side = S === 'R' ? 1 : -1;
      for (const x of [0.05, 0.2, 0.35]) for (const [y, z] of [[0.02, -0.3], [0.05, -0.55], [0.25, -0.35], [0.4, -0.45]] as const) {
        const at = new Vector3(side * x, TOP + y, z);
        s.goal[S] = { at, thumb: new Vector3(-side, 0.2, -0.1), grip: 0.4 };
        run(s, 1, t);
        t++;
        expect(s.hand(S).distanceTo(s.root.localToWorld(at.clone())), `${S} ${x} ${y} ${z}: told`).toBeLessThan(0.001);
        expect(s.palm(S).at.distanceTo(s.root.localToWorld(at.clone())), `${S} ${x} ${y} ${z}`).toBeLessThan(0.02);
      }
    }
  });

  it('never comes apart, whatever happens to them', () => {
    const s = sit();
    const moods: Mood[] = ['calm', 'glad', 'afraid', 'think', 'sure', 'hurt', 'sly'];
    const turned: Hand = { at: new Vector3(0.1, 1.2, -0.3), thumb: new Vector3(0, 1, 0), fingers: new Vector3(0, 0, -1), grip: 1, curl: [1, 1, 0.5, 0.2], elbow: new Vector3(1, 0, 0) };
    run(s, 20, 0, (t) => {
      const n = Math.floor(t * 2);
      s.mood = moods[n % 7]!;
      if (Math.abs((t * 60) % 170) < 0.5) s.hit();
      // The thumb to the other side at once, and back: half-way there is no way it points.
      s.goal.R = n % 2 ? turned : { ...turned, thumb: new Vector3(0, -1, 0), fingers: new Vector3(0, 0, 1) };
      s.look = n % 3 ? new Vector3(0, 1.2, -1.5) : n % 2 ? new Vector3(0, 1.27, -0.05) : null;
      Object.assign(s, { drum: n % 5 === 0, brace: n % 7 === 1, under: n % 7 === 2, wing: n % 7 === 3, still: n % 4 === 0, out: n % 11 === 10, recoil: n % 7 === 1 ? 1 : 0, lean: (n % 3) * 0.1 });
      if (n % 2) expect(numbers(s).every(Number.isFinite), `at ${t}`).toBe(true);
    });
    expect(numbers(s).every(Number.isFinite)).toBe(true);
  });

  it('is thrown back by a hit, and sits again within 1.5 s', () => {
    const s = sit();
    run(s, 1);
    const before = head(s);
    s.hit();
    let most = 0;
    run(s, 0.6, 1, () => { most = Math.max(most, head(s).z - before.z); });
    expect(most).toBeGreaterThan(0.12); // away from the table
    run(s, 0.9, 1.6);
    expect(head(s).distanceTo(before)).toBeLessThan(0.03);
  });
});
