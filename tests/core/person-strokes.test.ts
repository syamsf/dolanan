import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BODY } from '../../src/core/render/person/bones.ts';
import { trunkOf } from '../../src/core/render/person/mover.ts';
import { GRASP, channelsOf, contactOf, restOf, strokeAt, turnOf, type Pose } from '../../src/core/render/person/strokes.ts';
import { SwingTrack, swingKind, type NextHit, type Style, type SwingKind } from '../../src/core/render/person/swingTrack.ts';
import { v3, type Vec3 } from '../../src/core/vec.ts';

/** From the hand to the middle of the racket's head, m. */
const RACKETS = { badminton: 0.686, tennis: 0.6076 } as const;
const HEIGHTS = { over: 2.5, fore: 1.2, back: 1.1, under: 0.35, lowBack: 0.35 } as const satisfies Partial<Record<SwingKind, number>>;
const SHOULDERS = 0.17;
/** The court as the player sees it: the origin under them, forward -z. */
const seen = (root: Vec3, team: 0 | 1) => (p: Vec3): Vector3 => {
  const f = team === 0 ? 1 : -1;
  return new Vector3((p.x - root.x) * f, p.y, (p.z - root.z) * f);
};
/** The pose now, or null between swings. */
function poseNow(t: SwingTrack, see: (p: Vec3) => Vector3, racket: number): Pose | null {
  if (t.time === null) return null;
  return strokeAt(t.style, t.kind, contactOf(t.style, t.kind, see(t.ball!), racket, SHOULDERS, t.leap(0)).pose, t.time, restOf(t.style, false), 1);
}
/** Where the hand has the racket, `up` m off the floor. */
function handOf(p: Pose, up = 0): Vector3 {
  const c = channelsOf(p);
  const { chest, high } = trunkOf(c);
  return new Vector3(c.rx, c.ry - BODY.chest, c.rz).applyQuaternion(high).add(chest).setY(new Vector3(c.rx, c.ry - BODY.chest, c.rz).applyQuaternion(high).y + chest.y + up);
}
const headOf = (p: Pose, racket: number, up = 0): Vector3 =>
  new Vector3(0, racket, 0).applyQuaternion(trunkOf(channelsOf(p)).high.multiply(turnOf(p))).add(handOf(p, up));
const reachOf = (p: Pose, up: number): number => {
  const { chest, high } = trunkOf(channelsOf(p));
  return handOf(p, up).distanceTo(new Vector3(SHOULDERS, BODY.shoulder - BODY.chest, 0).applyQuaternion(high).add(chest).add(new Vector3(0, up, 0)));
};
const next = (inSec: number, pos: Vec3, sure = true): NextHit => ({ inSec, pos, sure });

describe('swingKind', () => {
  const me = v3(0, 0, 5);
  it('goes by the height of the contact, then by its side', () => {
    expect(swingKind(v3(0, 2.4, 5), me, 0)).toBe('over');
    expect(swingKind(v3(0.5, 0.4, 5), me, 0)).toBe('under');
    expect(swingKind(v3(-0.5, 0.4, 5), me, 0)).toBe('lowBack');
    expect(swingKind(v3(0.5, 1.1, 5), me, 0)).toBe('fore');
    expect(swingKind(v3(-0.5, 1.1, 5), me, 0)).toBe('back');
  });
  it('knows the volleys of tennis, and a ball that was tossed', () => {
    const near = v3(0, 0, 3);
    expect(swingKind(v3(0.5, 1.1, 3), near, 0, 'tennis')).toBe('volley');
    expect(swingKind(v3(-0.5, 1.1, 3), near, 0, 'tennis')).toBe('backVolley');
    expect(swingKind(v3(0.5, 1.1, 3), near, 0, 'badminton')).toBe('fore');
    expect(swingKind(v3(0, 2.6, 5), me, 0, 'tennis', true)).toBe('toss');
  });
  it('is mirrored for the team facing the other way', () => {
    expect(swingKind(v3(0.5, 1.1, 5), me, 1)).toBe('back');
    expect(swingKind(v3(-0.5, 1.1, 5), me, 1)).toBe('fore');
  });
});

describe('SwingTrack', () => {
  describe.each([0, 1] as const)('team %i', (team) => {
    describe.each(Object.keys(HEIGHTS) as (keyof typeof HEIGHTS)[])('%s', (kind) => {
      it.each([30, 60, 120])('has the racket on the ball in the frame of the hit, at %i fps', (fps) => {
        for (const style of ['tennis', 'badminton'] as Style[]) {
          const racket = RACKETS[style];
          const ball = v3(1, HEIGHTS[kind], 9);
          const side = (kind === 'back' || kind === 'lowBack' ? 1 : -1) * (team === 0 ? 1 : -1);
          const from = v3(ball.x + side, 0, ball.z);
          const t = new SwingTrack(team, style);
          for (let i = Math.round(0.8 * fps); i > 0; i--) t.follow(next(i / fps, ball), from, false, 1 / fps);
          expect(t.kind).toBe(kind);
          const stand = t.stand()!;
          t.hit(ball);
          t.follow(null, from, true, 1 / fps);
          const p = poseNow(t, seen(stand, team), racket)!;
          expect(headOf(p, racket, t.jump()).distanceTo(seen(stand, team)(ball))).toBeLessThan(0.02);
        }
      });
    });
  });

  it('a person\'s swing gets there a moment after it arrives, whatever the frame rate', () => {
    const ball = v3(1, 1.2, 4);
    for (const fps of [30, 60, 120]) {
      const t = new SwingTrack(0);
      for (let i = 0; i < fps / 2; i++) t.follow(next(0.45 - i / fps, ball, false), v3(0, 0, 4), false, 1 / fps);
      const stand = t.stand()!;
      t.hit(ball);
      let met: number | null = null;
      for (let i = 1; i <= fps / 5; i++) {
        t.follow(null, v3(0, 0, 4), true, 1 / fps);
        if (headOf(poseNow(t, seen(stand, 0), 0.686)!, 0.686).distanceTo(seen(stand, 0)(ball)) < 0.02) met ??= i / fps;
      }
      expect(met).not.toBeNull();
      expect(met!).toBeLessThan(0.08);
    }
  });

  it('waits wound up for a person, and lets go soon after the ball has passed', () => {
    const ball = v3(1, 2.4, 4);
    const t = new SwingTrack(0);
    const height = (sec: number): number | null => {
      t.follow(next(sec, ball, false), v3(0, 0, 4), false, 1 / 60);
      const p = poseNow(t, seen(t.stand() ?? v3(0, 0, 4), 0), 0.686);
      return p && handOf(p).y;
    };
    for (let s = 0.6; s > 0.01; s -= 1 / 60) height(s);
    expect(height(0)).toBeGreaterThan(1.4);
    expect(height(-0.1)).toBeGreaterThan(1.4);
    for (let s = -0.1; s > -0.35; s -= 1 / 60) height(s);
    expect(height(-0.4)).toBeNull();
  });

  it('finishes with a swing when the computer misses, and is ready again', () => {
    const ball = v3(1, 1.2, 4);
    const t = new SwingTrack(0);
    for (let i = 30; i > 0; i--) t.follow(next(i / 60, ball), v3(0, 0, 4), false, 1 / 60);
    let swinging = 0;
    let gone = false;
    for (let i = 0; i < 60; i++) {
      t.follow(null, v3(0, 0, 4), i > 0 && i < 20, 1 / 60);
      if (poseNow(t, seen(v3(0, 0, 4), 0), 0.686)) swinging++;
      else gone = true;
    }
    expect(swinging).toBeGreaterThan(20);
    expect(swinging).toBeLessThan(45);
    expect(gone).toBe(true);
  });

  it("goes through with the computer's swing when it misses, though the ball is still there to be hit", () => {
    for (const lost of [0, 1, 3]) { // frames before the hit
      const ball = v3(1, 2.9, 4);
      const t = new SwingTrack(0);
      let i = 40;
      for (; i > lost; i--) t.follow(next(i / 60, ball), v3(0, 0, 4), false, 1 / 60);
      let before = t.time!;
      let high = t.jump();
      for (; i > -60; i--) {
        t.follow(next(i / 60, ball, false), v3(0, 0, 4), i < -3 && i > -20, 1 / 60);
        if (t.time === null) break;
        expect(t.time).toBeGreaterThanOrEqual(before);
        expect(Math.abs(t.jump() - high)).toBeLessThan(0.08);
        [before, high] = [t.time, t.jump()];
      }
      expect(before).toBeGreaterThan(0.4);
      expect(i).toBeGreaterThan(-60);
    }
  });

  it('a plan dropped long before the hit is forgotten at once', () => {
    const t = new SwingTrack(0);
    t.follow(next(0.3, v3(1, 2.4, 4)), v3(0, 0, 4), false, 1 / 60);
    expect(poseNow(t, seen(v3(0, 0, 4), 0), 0.686)).not.toBeNull();
    t.follow(null, v3(0, 0, 4), false, 1 / 60);
    expect(poseNow(t, seen(v3(0, 0, 4), 0), 0.686)).toBeNull();
    expect(t.stand()).toBeNull();
  });

  it('swings at the air when there is nothing to hit', () => {
    const t = new SwingTrack(0);
    t.follow(null, v3(0, 0, 4), false, 1 / 60);
    t.follow(null, v3(0, 0, 4), true, 1 / 60);
    expect(poseNow(t, seen(v3(0, 0, 4), 0), 0.686)).not.toBeNull();
    for (let i = 0; i < 60; i++) t.follow(null, v3(0, 0, 4), i < 20, 1 / 60);
    expect(poseNow(t, seen(v3(0, 0, 4), 0), 0.686)).toBeNull();
  });

  it('stretches towards a ball out of reach, with every number finite', () => {
    for (const ball of [v3(4, 1, 1), v3(-3, 0, 6), v3(0, 5, 4), v3(0, 1.3, 4), v3(0, 0, 4)]) {
      const t = new SwingTrack(0);
      for (let i = 30; i > 0; i--) t.follow(next(i / 60, ball), v3(0, 0, 4), false, 1 / 60);
      t.hit(ball);
      for (let i = 0; i < 40; i++) {
        t.follow(null, v3(0, 0, 4), true, 1 / 60);
        const p = poseNow(t, seen(v3(0, 0, 4), 0), 0.686);
        expect((p ?? [0]).every(Number.isFinite)).toBe(true);
        if (i === 0) expect(reachOf(p!, t.jump())).toBeLessThan(GRASP.most + 0.05);
      }
    }
  });

  it('jumps for a high ball only', () => {
    const top = (y: number): number => {
      const t = new SwingTrack(0);
      let most = 0;
      for (let i = 60; i > 0; i--) {
        t.follow(next(i / 60, v3(0, y, 4)), v3(0, 0, 4), false, 1 / 60);
        most = Math.max(most, t.jump());
      }
      return most;
    };
    expect(top(2.3)).toBe(0);
    expect(top(2.9)).toBeGreaterThan(0.3);
    expect(top(9)).toBeLessThan(0.5);
  });

  it('jumps once for a high ball while a person makes up their mind, without hanging in the air', () => {
    for (const swingAt of [null, -0.02, -0.1, -0.18]) {
      const ball = v3(0, 2.95, 4);
      const t = new SwingTrack(0);
      let air = 0;
      let most = 0;
      let high = 0;
      for (let i = 48, hit = false; i > -60; i--) {
        if (!hit && swingAt !== null && i / 60 <= swingAt) { t.hit(ball); hit = true; }
        t.follow(hit ? null : next(i / 60, ball, false), v3(0, 0, 4), hit, 1 / 60);
        expect(Math.abs(t.jump() - high)).toBeLessThan(0.08);
        high = t.jump();
        most = Math.max(most, high);
        if (high > 0) air += 1 / 60;
      }
      expect(most).toBeGreaterThan(0.3);
      expect(air).toBeLessThan(0.55);
      expect(high).toBe(0);
    }
  });

  it('leaves the end of a swing for the next ball, when that comes soon', () => {
    const t = new SwingTrack(0);
    const [ball, other] = [v3(1, 1.2, 4), v3(-1, 2.3, 4)];
    for (let i = 30; i > 0; i--) t.follow(next(i / 60, ball), v3(0, 0, 4), false, 1 / 60);
    t.hit(ball);
    for (let i = 0; i < 8; i++) t.follow(null, v3(0, 0, 4), true, 1 / 60);
    expect(t.time).toBeGreaterThan(0.1);
    t.follow(next(0.45, other), v3(0, 0, 4), true, 1 / 60);
    expect(t.time).toBeCloseTo(-0.45, 5);
    expect(t.kind).toBe('over');
  });

  it('starts from ready and ends at ready', () => {
    const t = new SwingTrack(0);
    const ball = v3(1, 1.2, 4);
    t.follow(next(0.54, ball), v3(0, 0, 4), false, 1 / 60);
    poseNow(t, seen(t.stand()!, 0), 0.686)!.forEach((v, i) => expect(v).toBeCloseTo(restOf('badminton', false)[i]!, 1));
  });
});
