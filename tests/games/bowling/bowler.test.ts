import { Bone, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LANE } from '../../../src/games/bowling/lane.ts';
import { Bowler, RELEASE, THROW_SEC } from '../../../src/games/bowling/render/bowler.ts';

/** The bowler `t` s into a throw, having got there at `fps` from standing ready. */
function* throwing(fps: number): Generator<{ t: number; b: Bowler }> {
  const b = new Bowler(0);
  for (let i = 0; i < fps; i++) b.update(1 / fps, { throwing: null, holds: true, mood: null });
  for (let t = 0; t <= THROW_SEC; t += 1 / fps) {
    b.update(1 / fps, { throwing: t, holds: t < RELEASE, mood: null });
    b.group.updateMatrixWorld(true);
    yield { t, b };
  }
}
const ballOf = (b: Bowler): Vector3 => b.ball.getWorldPosition(new Vector3());

describe('the throw', () => {
  it('lets go of the ball where the lane has it', () => {
    const b = new Bowler(0);
    b.stand(0.2, 0);
    b.update(1 / 60, { throwing: RELEASE - 1 / 60, holds: true, mood: null });
    b.update(1 / 60, { throwing: RELEASE, holds: true, mood: null });
    expect(ballOf(b).distanceTo(new Vector3(0.2, LANE.ball + 0.01, -0.05))).toBeLessThan(0.06);
  });

  it.each([30, 144])('keeps every bone sound and off the floor at %i fps', (fps) => {
    for (const { t, b } of throwing(fps)) {
      b.group.traverse((o) => {
        if (!(o instanceof Bone)) return;
        const at = o.getWorldPosition(new Vector3());
        expect(Number.isFinite(at.x + at.y + at.z + o.quaternion.length()), `at ${t}`).toBe(true);
        expect(at.y, `at ${t}`).toBeGreaterThan(o.name.startsWith('toe') ? 0.01 : 0.05);
      });
    }
  });

  it('moves the ball in the hand without a jump', () => {
    let was: Vector3 | null = null;
    for (const { t, b } of throwing(60)) {
      if (t >= RELEASE) break;
      const at = ballOf(b);
      if (was) expect(at.distanceTo(was), `at ${t}`).toBeLessThan(0.16);
      was = at;
    }
  });

  it.each([0, 1, 2, 3])('keeps the ball in the hand until it goes, player %i', (slot) => {
    const b = new Bowler(slot);
    b.stand(0.2, 0.03);
    for (let i = 0; i < 60; i++) b.update(1 / 60, { throwing: null, holds: true, mood: null });
    for (let t = 0; t <= RELEASE; t += 1 / 60) {
      b.update(1 / 60, { throwing: t, holds: true, mood: null });
      b.group.updateMatrixWorld(true);
      // From the wrist to the middle of the ball.
      if (t > 0.5) expect(b.group.getObjectByName('handR')!.getWorldPosition(new Vector3()).distanceTo(ballOf(b)), `at ${t}`).toBeLessThan(0.21);
    }
  });

  it('shows a ball only while it is held', () => {
    for (const { t, b } of throwing(60)) expect(b.ball.visible).toBe(t < RELEASE);
  });
});
