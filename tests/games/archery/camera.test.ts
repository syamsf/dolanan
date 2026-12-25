import { describe, expect, it } from 'vitest';
import { RangeCamera } from '../../../src/games/archery/render/camera.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';

const FPS = 60;
const RAD = Math.PI / 180;

/** Someone's own turn at the target with that number, seen while the string goes `sec` s to a full pull and is held. */
function pulling(target: number, sec: number): { t: number; pull: number; size: number }[] {
  const m = new ArcheryMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 5 });
  for (let i = 0; i < 90_000 && (m.view.scene as ArcheryView).target < target; i++) {
    const v = m.view.scene as ArcheryView;
    if (v.phase === 'aim') m.input(v.slot, { kind: 'loose', pull: 1, yaw: 25, pitch: 1 });
    m.step(1 / FPS);
  }
  const lens = new RangeCamera();
  const seen = [];
  for (let t = -0.5; t < sec + 0.6; t += 1 / FPS) {
    const v = m.view.scene as ArcheryView;
    const pull = Math.min(1, Math.max(0, t / sec));
    if (t > 0) m.input(v.slot, { kind: 'draw', pull, yaw: 0, pitch: 0 });
    m.step(1 / FPS);
    const c = lens.update(m.view.scene as ArcheryView, 1 / FPS);
    const to = (m.view.scene as ArcheryView).centre;
    // How big the target is in the picture.
    const size = 1 / (Math.hypot(to.x - c.pos.x, to.y - c.pos.y, to.z - c.pos.z) * Math.tan((c.fov / 2) * RAD));
    if (t > -0.05) seen.push({ t, pull, size });
  }
  return seen;
}

describe('the picture in a pull', () => {
  it.each([[0, 0.3], [0, 1.5], [1, 0.5], [2, 0.5]])('only ever gets closer, target %i pulled in %f s', (target, sec) => {
    let was = 0;
    for (const { t, size } of pulling(target, sec)) {
      expect(size, `at ${t}`).toBeGreaterThan(was * 0.998);
      was = size;
    }
  });

  it('is with the finger: at most a tenth of the way behind it 0.1 s later', () => {
    const seen = pulling(0, 0.5);
    const [first, last] = [seen[0]!.size, seen.at(-1)!.size];
    const done = (size: number): number => Math.log(size / first) / Math.log(last / first);
    for (const { t, pull } of seen) {
      const later = seen.find((s) => s.t >= t + 0.1);
      if (later) expect(done(later.size), `at ${t}`).toBeGreaterThan(pull - 0.1);
    }
  });
});
