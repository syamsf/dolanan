import { Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { boxMesh, matte } from '../../../core/render/kit.ts';
import { createRng } from '../../../core/rng.ts';
import { HEDGE, type Target } from '../course.ts';

const RAD = Math.PI / 180;
const LEAVES = ['#3f8a3c', '#4f9d45', '#2f7434', '#62ad50'] as const;
/** How many leaves, how long one is, m, and how far in from the face of the hedge what is under them begins, m. */
const LEAF = { count: 2600, long: 0.17, under: 0.07 } as const;

/** A clipped hedge, exactly as big as the one that stops arrows. */
export class Hedge {
  readonly group = new Group();

  constructor() {
    const { deep, high, half } = HEDGE;
    const rng = createRng(31);
    const leaves = new InstancedMesh(new PlaneGeometry(LEAF.long, LEAF.long * 0.62), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, side: DoubleSide }), LEAF.count);
    const [at, pos, turn, size, e, color] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Euler(), new Color()];
    // On the front, the top and the back, as many as each has room for, and on the two ends.
    const faces = [high * 2 * half, deep * 2 * half, high * 2 * half * 0.5, high * deep * 2];
    const all = faces.reduce((a, b) => a + b, 0);
    for (let i = 0; i < LEAF.count; i++) {
      let left = rng() * all;
      const face = faces.findIndex((f) => (left -= f) < 0);
      const [x, y, z] = [(rng() * 2 - 1) * half, rng() * high, (rng() - 0.5) * deep];
      const inside = rng() * LEAF.under;
      if (face === 0) pos.set(x, y, deep / 2 - inside);
      else if (face === 1) pos.set(x, high - inside, z);
      else if (face === 2) pos.set(x, y, inside - deep / 2);
      else pos.set((rng() < 0.5 ? -1 : 1) * (half - inside), y, z);
      e.set((rng() - 0.5) * 1.5 - (face === 1 ? 1.2 : 0.3), (rng() - 0.5) * 1.6 + (face === 3 ? 1.5 : 0), rng() * 6.3);
      leaves.setMatrixAt(i, at.compose(pos, turn.setFromEuler(e), size.setScalar(0.75 + rng() * 0.5)));
      leaves.setColorAt(i, color.set(LEAVES[Math.floor(rng() * LEAVES.length)]!).multiplyScalar(0.8 + 0.3 * (y / high)));
    }
    leaves.receiveShadow = true;
    const under = LEAF.under;
    this.group.name = 'hedge';
    this.group.visible = false;
    this.group.add(leaves, boxMesh(2 * (half - under), high - under, deep - 2 * under, matte('#24582b', 1), 0, (high - under) / 2, 0, true));
  }

  stand(t: Target): void {
    this.group.visible = t.kind === 'hedge';
    this.group.position.set(Math.sin(t.yaw * RAD) * HEDGE.at, 0, -Math.cos(t.yaw * RAD) * HEDGE.at);
    this.group.rotation.y = -t.yaw * RAD;
  }
}
