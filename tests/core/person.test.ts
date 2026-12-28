import { Quaternion, SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { disposeTree } from '../../src/core/render/dispose.ts';
import { ARM, BODY, SIDES } from '../../src/core/render/person/bones.ts';
import { CAST } from '../../src/core/render/person/cast.ts';
import { CHANNELS, STAND, alive, between, type Channels, type Part } from '../../src/core/render/person/channels.ts';
import { pack } from '../../src/core/render/person/file.ts';
import { Mover } from '../../src/core/render/person/mover.ts';
import { loadPeople, surfaceOf } from '../../src/core/render/person/people.ts';
import { Person } from '../../src/core/render/person/person.ts';

vi.mock('virtual:people/archer', () => ({ default: { 0: 'a0', 1: 'a1', 2: 'a2', 3: 'a3' } }));

const pose = (p: Part): Channels => ({ ...STAND, ...p });
/** Reaching up, far out, and crouching with the hands low. */
const POSES: Part[] = [{ rx: 0.3, ry: 1.9, rz: -0.2, lx: -0.2, ly: 1.7 }, { rx: 1.5, ry: 1.3, rz: -1, lx: 0.1, ly: 1.2, lz: -0.3 }, { hy: -0.35, cbend: 0.7, ry: 0.5, rz: -0.3, Rz: -0.3, Lz: 0.35, cyaw: 0.6 }];

describe('a person', () => {
  it('can have a look of their own, which nobody else gets', () => {
    const before = JSON.stringify(CAST);
    const other = new Person(0, 'bowler', { skin: '#112233', eyes: '#445566' });
    expect(other.who).toEqual({ ...CAST[0], skin: '#112233', eyes: '#445566' });
    expect(JSON.stringify(CAST)).toBe(before);
    expect(new Person(0, 'bowler').who.skin).toBe(CAST[0]!.skin);
  });

  it.each([30, 144])('keeps arms and legs of their own length at %i fps', (fps) => {
    for (const slot of [0, 1, 2, 3]) {
      const who = new Person(slot, 'archer');
      const mover = new Mover(who);
      for (let i = 0; i < fps * 1.5; i++) {
        const [k, n] = [((i / fps) * 2) % 1, Math.floor((i / fps) * 2)];
        const p = between(pose(POSES[n]!), pose(POSES[(n + 1) % 3]!), k);
        mover.trunk(p);
        mover.limbs(p, 1 / fps);
        const at = (b: Parameters<typeof far>[0]): Vector3 => who.bones[b].position;
        const far = (a: keyof typeof who.bones, b: keyof typeof who.bones): number => at(a).distanceTo(at(b));
        for (const S of SIDES) {
          expect(far(`upper${S}`, `elbow${S}`)).toBeCloseTo(BODY.upper, 4);
          // A straight arm is a very little longer than it: see `reach`.
          expect(Math.abs(far(`fore${S}`, `hand${S}`) - (ARM - BODY.upper))).toBeLessThan(0.002);
          expect(far(`thigh${S}`, `knee${S}`)).toBeCloseTo(BODY.thigh, 4);
          expect(Math.abs(far(`shin${S}`, `foot${S}`) - BODY.shin)).toBeLessThan(0.02);
        }
      }
    }
  });

  it('puts a hand where something is held, turned to it', () => {
    const mover = new Mover(new Person(0, 'fighter'));
    const [p, at, thumb] = [pose({}), new Vector3(0.15, 1.2, -0.4), new Vector3(0, 1, -0.3).normalize()];
    mover.trunk(p);
    mover.limbs(p, 1 / 60, { R: { thumb, k: 1, at: () => at.clone() } });
    expect(mover.grip('R').distanceTo(at)).toBeLessThan(0.01);
  });

  it('leaves a foot where it stands while the body moves above it', () => {
    const who = new Person(0, 'archer');
    const mover = new Mover(who);
    const [seen, turns] = [[] as Vector3[], [] as Quaternion[]];
    for (const hx of [-0.05, 0, 0.05]) {
      const p = pose({ hx, hy: -0.06, cyaw: hx * 6 });
      mover.trunk(p);
      mover.limbs(p, 1 / 60);
      seen.push(who.bones.footL.position.clone());
      turns.push(who.bones.footL.quaternion.clone());
    }
    for (const at of seen) expect(at.distanceTo(seen[0]!)).toBeLessThan(0.01);
    for (const q of turns) expect(q.angleTo(turns[0]!)).toBeLessThan(0.02);
  });

  it('blinks and breathes, whatever they do', () => {
    const open = Array.from({ length: 60 * 8 }, (_, i) => alive(pose({}), i / 60, 0).eye);
    expect(Math.min(...open)).toBeLessThan(0.2);
    expect(open.filter((e) => e > 0.9).length / open.length).toBeGreaterThan(0.85);
    for (const n of CHANNELS) for (let t = 0; t < 8; t += 0.1) expect(Math.abs(alive(pose({}), t, 1)[n] - STAND[n]), n).toBeLessThan(n === 'eye' ? 1.01 : 0.9);
  });
});

describe('getting the players', () => {
  const file = pack({
    at: new Float32Array(9), normal: new Float32Array(9), part: new Uint8Array(3), shut: new Uint8Array(3), bones: new Uint8Array(12), weights: new Uint8Array(12), index: Uint16Array.from([0, 1, 2]),
  });

  it('can be tried again after it failed, and is done once', async () => {
    const asked: string[] = [];
    let line = false;
    const get = async (at: string): Promise<Response> => {
      asked.push(at);
      if (!line && at === 'a2') throw new TypeError('no line');
      return !line && at === 'a1' ? new Response('gone', { status: 404 }) : new Response(file.slice());
    };
    await expect(loadPeople('archer', get)).rejects.toThrow();
    expect(surfaceOf(2, 'archer')).toBeNull();
    line = true;
    const both = [loadPeople('archer', get), loadPeople('archer', get)];
    expect(both[0]).toBe(both[1]);
    await Promise.all(both);
    expect(asked).toHaveLength(8);
    for (const slot of [0, 1, 2, 3]) expect(surfaceOf(slot, 'archer')).not.toBeNull();
  });

  it('lets go of the bones on the graphics card with the figure, and keeps the surface for the next one', () => {
    const { group } = new Person(1, 'archer'); // loaded just now
    let bones = 0;
    group.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      o.skeleton.computeBoneTexture();
      o.skeleton.boneTexture!.addEventListener('dispose', () => bones++);
    });
    disposeTree(group);
    expect(bones).toBeGreaterThan(0);
    expect(surfaceOf(1, 'archer')).not.toBeNull();
  });
});
