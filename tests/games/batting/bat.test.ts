import { existsSync, readFileSync } from 'node:fs';
import { SkinnedMesh, Vector3, type BufferAttribute, type Group } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BONES } from '../../../src/core/render/person/bones.ts';
import type { Mate } from '../../../src/core/render/person/mate.ts';
import { loadPeople } from '../../../src/core/render/person/people.ts';
import { BattingMatch, type BattingView } from '../../../src/games/batting/match.ts';
import { createBattingScene } from '../../../src/games/batting/render/scene.ts';
import { run, see, setup } from './play.ts';

// The surface of the figures, as the build has it: these heads are large, and bones alone do not show that a bat is inside one.
beforeAll(async () => {
  await loadPeople('court', async (at) => new Response(readFileSync([at.replace(/^\/@fs/, ''), `${process.cwd()}${at}`].map((p) => p.split('?')[0]!).find((p) => existsSync(p))!)));
}, 60_000);

interface Inside { u: number; sw: number; met: number | null; stick: Group; batter(p: BattingView): Mate; holds(p: BattingView, dt: number): void; batAt(m: Mate, u: number): { grip: Vector3; way: Vector3 } }
const TRUNK = /^(head|fringe|tail|pelvis|hem|spine|chest|neck)/;
/** Every second point of the head, the hair and the trunk, in the world. */
function surface(m: Mate): Vector3[] {
  const all: Vector3[] = [];
  m.group.updateMatrixWorld(true);
  m.group.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const [bone, weight] = [o.geometry.getAttribute('skinIndex'), o.geometry.getAttribute('skinWeight')] as [BufferAttribute, BufferAttribute];
    for (let i = 0; i < bone.count; i += 2) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
      if (TRUNK.test(BONES[bone.getComponent(i, best)]!)) all.push(o.localToWorld(o.getVertexPosition(i, new Vector3())));
    }
  });
  return all;
}

describe('the bat', () => {
  it.each([0, 1, 2, 3])('goes round the head and the body of player %i, from waiting to the swing and back, with both hands on it', (who) => {
    const scene = createBattingScene() as unknown as Inside;
    const m = new BattingMatch(setup({ controllers: {}, seed: 3, length: 1 }));
    run(m, 0.3);
    const p = { ...see(m), up: who };
    const mate = scene.batter(p);
    for (let n = 0; n <= 40; n++) {
      const u = -2 + n * 0.1;
      Object.assign(scene, { sw: 9, met: null });
      for (let i = n ? 7 : 60; i >= 0; i--) { scene.u = Math.max(-2, u - i * 0.0125); scene.holds(p, 1 / 60); }
      const points = surface(mate);
      expect(points.length).toBeGreaterThan(1000);
      scene.stick.updateMatrixWorld(true);
      // The bat is longer than anybody is thick: if it goes in anywhere, one of these is close to the surface.
      for (let y = 0.2; y <= 0.84; y += 0.03) {
        const at = scene.stick.localToWorld(new Vector3(0, y, 0));
        const near = Math.sqrt(points.reduce((a, q) => Math.min(a, q.distanceToSquared(at)), 9));
        expect(near - (y < 0.3 ? 0.02 : 0.047), `at ${u.toFixed(1)}, ${y.toFixed(2)} m up the bat`).toBeGreaterThan(0.015);
      }
      const { grip, way } = scene.batAt(mate, u);
      for (const [S, far] of [['L', 0.02], ['R', 0.115]] as const) expect(mate.palm(S).distanceTo(grip.clone().addScaledVector(way, far * mate.tall)), `hand ${S} at ${u.toFixed(1)}`).toBeLessThan(0.03);
    }
  }, 60_000);
});
