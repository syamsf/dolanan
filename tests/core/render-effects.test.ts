import { afterEach, describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D } from 'three';
import type { GameEvent, HitKind } from '../../src/core/game.ts';
import { Effects } from '../../src/core/render/effects.ts';
import { v3, type Vec3 } from '../../src/core/vec.ts';

const eye = new Vector3(0, 4, 12);
const DT = 1 / 60;
const hit = (pos: Vec3, hard = false): GameEvent => ({ type: 'hit', slot: 0, quality: 'good', label: '', hard, pos });
const part = (e: Effects, name: string): Mesh => e.group.getObjectByName(name) as Mesh;
const shown = (o: Object3D): boolean => o.visible;

/** The corners of the trail that are drawn. */
function corners(e: Effects): Vector3[] {
  const trail = part(e, 'trail');
  if (!trail.visible) return [];
  const g = trail.geometry as BufferGeometry;
  const pos = g.getAttribute('position');
  const seen = new Set<number>();
  for (let i = 0; i < g.drawRange.count; i++) seen.add(g.index!.getX(i));
  return [...seen].map((i) => new Vector3().fromBufferAttribute(pos, i));
}
const extent = (e: Effects): number => {
  const z = corners(e).map((c) => c.z);
  return z.length ? Math.max(...z) - Math.min(...z) : 0;
};
/** A frame seen by one camera. */
function step(e: Effects, ball: Vec3 | null, dt: number): void {
  e.update(ball, dt);
  e.face(eye);
}
/** A ball flying away from the camera at 20 m/s for `sec`, drawn at `fps`. */
function fly(e: Effects, sec: number, fps = 60, from = v3(0, 2, 5), hard = false): Vec3 {
  e.onEvent(hit(from, hard));
  let at = from;
  const n = Math.round(sec * fps);
  for (let i = 1; i <= n; i++) {
    at = v3(from.x, from.y, from.z - (20 * i) / fps);
    step(e, at, 1 / fps);
  }
  return at;
}

describe('the trail', () => {
  it('is only there once the ball has been hit', () => {
    const e = new Effects();
    for (let i = 0; i < 20; i++) step(e, v3(0, 1 + i * 0.05, 5), DT); // held, or tossed up
    expect(corners(e)).toHaveLength(0);
    fly(e, 0.2);
    expect(corners(e).length).toBeGreaterThan(4);
  });

  it('starts where the ball left the racket, also when it is first drawn further on', () => {
    const e = new Effects();
    step(e, v3(3, 1, -4), DT);
    e.onEvent(hit(v3(0, 2, 5)));
    step(e, v3(0, 2, 3), DT); // a swing that arrived late: 2 m of flight already gone
    const z = corners(e).map((c) => c.z);
    expect(Math.max(...z)).toBeCloseTo(5, 1);
    expect(Math.min(...z)).toBeCloseTo(3, 1);
    expect(Math.max(...corners(e).map((c) => Math.abs(c.x)))).toBeLessThan(0.2); // nothing left of the old flight
  });

  it('is as long at 30 as at 144 frames a second', () => {
    const [a, b] = [30, 144].map((fps) => {
      const e = new Effects();
      fly(e, 1, fps);
      return extent(e);
    });
    expect(a).toBeGreaterThan(6);
    expect(Math.abs(a! - b!)).toBeLessThan(0.8); // within a 30 fps frame of flight
  });

  it('is wider after a hard hit, and warm instead of the ball\'s own colour', () => {
    const width = (hard: boolean): { w: number; c: Color } => {
      const e = new Effects();
      e.setTrail('#ffffff');
      fly(e, 0.3, 60, v3(0, 2, 5), hard);
      const c = corners(e);
      const col = (part(e, 'trail').geometry as BufferGeometry).getAttribute('color');
      return { w: Math.max(...c.map((p) => p.x)) - Math.min(...c.map((p) => p.x)), c: new Color(col.getX(4), col.getY(4), col.getZ(4)) };
    };
    const soft = width(false);
    const hot = width(true);
    expect(hot.w).toBeGreaterThan(soft.w * 1.5);
    expect(soft.c.b).toBeCloseTo(1, 5);
    expect(hot.c.r).toBeGreaterThan(hot.c.b * 3);
  });

  it.each<[string, GameEvent]>([['a point', { type: 'point', team: 0 }], ['a fault or let', { type: 'toast', text: 'Let' }]])('fades out after %s, though the ball is still rolling', (_n, over) => {
    const e = new Effects();
    let at = fly(e, 0.4);
    e.onEvent(over);
    for (let i = 0; i < 40; i++) {
      at = v3(at.x, 0.1, at.z - 0.05);
      step(e, at, DT);
    }
    expect(corners(e)).toHaveLength(0);
  });

  it('never produces a broken shape when the ball stands still', () => {
    const e = new Effects();
    e.onEvent(hit(v3(0, 2, 5)));
    for (let i = 0; i < 10; i++) step(e, v3(0, 2, 5), DT);
    for (const c of corners(e)) expect(Number.isFinite(c.x + c.y + c.z)).toBe(true);
  });
});

describe('the trail of a special hit', () => {
  const special = (kind: HitKind | undefined, fps = 60): { colors: Color[]; dots: number[] } => {
    const e = new Effects();
    e.setTrail('#ffffff');
    e.onEvent({ type: 'hit', slot: 0, quality: 'good', label: '', hard: kind === 'smash', pos: v3(0, 2, 5), ...(kind ? { kind } : {}) });
    for (let i = 1; i <= 0.3 * fps; i++) step(e, v3(0, 2, 5 - (8 * i) / fps), 1 / fps);
    const g = part(e, 'trail').geometry as BufferGeometry;
    const [pos, col] = [g.getAttribute('position'), g.getAttribute('color')];
    const n = g.drawRange.count / 6 + 1;
    const colors: Color[] = [];
    const dots: number[] = []; // where each dot starts
    for (let i = 0; i < n; i++) {
      colors.push(new Color(col.getX(i * 2), col.getY(i * 2), col.getZ(i * 2)));
      if (col.getW(i * 2) > 0 && (i === 0 || col.getW(i * 2 - 2) === 0)) dots.push(pos.getZ(i * 2));
    }
    return { colors, dots };
  };

  it('has a colour for each kind', () => {
    const middle = (kind?: HitKind): string => { const c = special(kind).colors; return c[c.length >> 1]!.getHexString(); };
    expect(new Set([undefined, 'smash', 'drop', 'save', 'offBalance'].map((k) => middle(k as HitKind | undefined))).size).toBe(5);
  });

  it('is dots for a drop only, in the same places at any frame rate', () => {
    expect(special(undefined).dots).toHaveLength(1);
    const [slow, fast] = [special('drop', 30).dots, special('drop', 120).dots];
    expect(slow.length).toBeGreaterThan(4);
    expect(slow).toHaveLength(fast.length);
    slow.forEach((z, i) => expect(Math.abs(z - fast[i]!)).toBeLessThan(0.1));
  });
});

describe('the starburst and sparks', () => {
  it('only come with a hard hit, at the hit, and are gone after half a second', () => {
    const e = new Effects();
    e.onEvent(hit(v3(1, 2, 5)));
    step(e, v3(1, 2, 5), DT);
    expect([part(e, 'star'), part(e, 'sparks')].map(shown)).toEqual([false, false]);

    e.onEvent(hit(v3(1, 2.4, 5), true));
    step(e, v3(1, 2.4, 5), DT);
    expect([part(e, 'star'), part(e, 'sparks')].map(shown)).toEqual([true, true]);
    expect(part(e, 'star').position.distanceTo(new Vector3(1, 2.4, 5))).toBeLessThan(0.01);
    const sparks = part(e, 'sparks') as InstancedMesh;
    const m = new Matrix4();
    let near = 0;
    for (let i = 0; i < sparks.count; i++) {
      sparks.getMatrixAt(i, m);
      const at = new Vector3().setFromMatrixPosition(m);
      if (m.getMaxScaleOnAxis() > 0.01 && at.distanceTo(new Vector3(1, 2.4, 5)) < 0.5) near++;
    }
    expect(near).toBe(20);

    for (let i = 0; i < 30; i++) step(e, v3(0, 1, 0), DT);
    expect([part(e, 'star'), part(e, 'sparks')].map(shown)).toEqual([false, false]);
  });

  it('clear removes everything at once', () => {
    const e = new Effects();
    fly(e, 0.1, 60, v3(0, 2, 5), true);
    e.clear();
    step(e, v3(0, 1, 0), DT);
    expect(corners(e)).toHaveLength(0);
    expect(['trail', 'star', 'sparks'].map((n) => shown(part(e, n)))).toEqual([false, false, false]);
  });
});

describe('two pictures of one frame', () => {
  const other = new Vector3(0, 4, -12);
  it('look the same to a camera whether or not another was served first', () => {
    const e = new Effects();
    fly(e, 0.1, 60, v3(0, 2, 5), true); // the star is still there
    expect(shown(part(e, 'star'))).toBe(true);
    const before = corners(e).map((c) => c.toArray());
    const turned = part(e, 'star').quaternion.toArray();
    e.face(other);
    expect(part(e, 'star').quaternion.toArray()).not.toEqual(turned);
    e.face(eye);
    expect(corners(e).map((c) => c.toArray())).toEqual(before);
    expect(part(e, 'star').quaternion.toArray()).toEqual(turned);
  });
  it('turning to a camera takes no time', () => {
    const e = new Effects();
    fly(e, 0.3);
    const long = extent(e);
    for (let i = 0; i < 100; i++) e.face(i % 2 ? eye : other);
    expect(extent(e)).toBeCloseTo(long, 1);
    expect(shown(part(e, 'trail'))).toBe(true);
  });
});

describe('how big a hit looks', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const struck = (o: { hard?: boolean; quality?: 'perfect' | 'good' }): Effects => {
    const e = new Effects();
    e.onEvent({ type: 'hit', slot: 0, quality: 'good', label: '', hard: false, pos: v3(1, 2.4, 5), ...o });
    step(e, v3(1, 2.4, 5), DT);
    for (let i = 0; i < 6; i++) step(e, v3(1, 2.4, 5 - i), DT);
    return e;
  };
  const sparks = (e: Effects): number => {
    const all = part(e, 'sparks') as InstancedMesh;
    const m = new Matrix4();
    return !all.visible ? 0 : Array.from({ length: all.count }, (_, i) => { all.getMatrixAt(i, m); return m.getMaxScaleOnAxis() > 0.01; }).filter(Boolean).length;
  };

  it('is nothing for an ordinary one, a little for a perfect one, and a lot for a smash', () => {
    const [plain, perfect, smash] = [struck({}), struck({ quality: 'perfect' }), struck({ hard: true, quality: 'perfect' })];
    expect([plain, perfect, smash].map((e) => shown(part(e, 'ring')))).toEqual([false, true, true]);
    expect(part(smash, 'ring').scale.x).toBeGreaterThan(2 * part(perfect, 'ring').scale.x);
    expect([plain, perfect, smash].map((e) => shown(part(e, 'star')))).toEqual([false, false, true]);
    expect([plain, perfect, smash].map(sparks)).toEqual([0, 6, 20]);
  });

  it('does not flash for somebody who wants less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const e = struck({ hard: true });
    expect([part(e, 'star'), part(e, 'ring')].map(shown)).toEqual([false, true]);
  });
});

describe('the streak behind a racket', () => {
  /** A racket goes round in a fifth of a second, and hits after half of it. */
  const swung = (fps: number, hard: boolean, quality: 'perfect' | 'good' = 'good'): { long: number; after: boolean; before: boolean } => {
    const e = new Effects();
    const streak = e.group.getObjectsByProperty('name', 'swoosh')[2] as Mesh;
    let [before, long] = [false, 0];
    for (let i = 0; i <= 0.2 * fps; i++) {
      const a = (i / (0.2 * fps)) * Math.PI;
      const way = new Vector3(0, Math.sin(a), Math.cos(a));
      e.swing(2, [way.clone().multiplyScalar(0.8), way.clone().multiplyScalar(1.2)], 1 / fps);
      if (i < 0.1 * fps) before ||= streak.visible;
      if (Math.abs(i - 0.1 * fps) < 0.5) e.onEvent({ type: 'hit', slot: 2, quality, label: '', hard, pos: v3(0, 1, 0) });
      if (!streak.visible) continue;
      const at = streak.geometry.getAttribute('position');
      let far = 0;
      const n = streak.geometry.drawRange.count / 6 + 1;
      for (let k = 1; k < n; k++) far += Math.hypot(at.getY(k * 2 + 1) - at.getY(k * 2 - 1), at.getZ(k * 2 + 1) - at.getZ(k * 2 - 1));
      long = Math.max(long, far);
    }
    for (let i = 0; i < 0.2 * fps; i++) e.swing(2, null, 1 / fps);
    return { long, before, after: streak.visible };
  };

  it('is there only once the ball is hit hard or perfectly, and gone after it', () => {
    expect(swung(60, false)).toEqual({ long: 0, before: false, after: false });
    const [smash, perfect] = [swung(60, true), swung(60, false, 'perfect')];
    expect(smash).toMatchObject({ before: false, after: false });
    expect(perfect.long).toBeGreaterThan(0.5);
    expect(smash.long).toBeGreaterThan(perfect.long * 1.3);
  });

  it('is as long and as round at 30 as at 144 pictures a second', () => {
    const [slow, usual, fast] = [30, 60, 144].map((fps) => swung(fps, true).long) as [number, number, number];
    expect(Math.abs(usual - fast)).toBeLessThan(0.35);
    expect(Math.abs(slow - fast)).toBeLessThan(0.8);
  });
});
