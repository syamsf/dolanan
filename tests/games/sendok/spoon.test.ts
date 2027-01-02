import { Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BIG, R, Spoon } from '../../../src/games/sendok/render/spoon.ts';

describe('the spoon', () => {
  it('carries the marble on it: wherever it is, up to the rim, it touches the bowl and is not in it', () => {
    const s = new Spoon('#ff6a1a');
    const cup = s.marble.parent!.children.find((o): o is Mesh => o instanceof Mesh && o.geometry.type === 'LatheGeometry')!;
    const points = cup.geometry.getAttribute('position');
    for (let a = 0; a < 6.28; a += 0.39) for (const far of [0, 0.3, 0.6, 0.86, 1]) {
      s.put(Math.sin(a) * far, Math.cos(a) * far, 0);
      const near = Math.min(...Array.from({ length: points.count }, (_, i) => new Vector3().fromBufferAttribute(points, i).distanceTo(s.marble.position)));
      expect(near, `${far} of the way, ${a.toFixed(1)}`).toBeGreaterThan(R / BIG - 0.0012);
      expect(near, `${far} of the way, ${a.toFixed(1)}`).toBeLessThan(R / BIG + 0.003);
    }
  });
  it('lets it hop', () => {
    const s = new Spoon('#ff6a1a');
    s.put(0, 0, 0);
    const low = s.marble.position.y;
    s.put(0, 0, 1);
    expect(s.marble.position.y).toBeGreaterThan(low + 0.03);
  });
});
