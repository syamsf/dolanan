import { InstancedMesh, Matrix4, PlaneGeometry, Color, DoubleSide, Euler, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Rng } from '../../../core/rng.ts';

const MOST = 26;
/** Where they fly, m. */
const ROOM = { side: 15, near: -4, far: -38, low: 0.25, high: 3.4 } as const;
/** From this wind on the first are seen, and all of them from this, m/s; and they go so much faster than it, to be noticed. */
const SEEN = { from: 1.2, all: 5 } as const;
const FAST = 1.7;
const COLORS = ['#e8a33a', '#d9722e', '#b9c24a', '#8fb24a'] as const;

/** Leaves that a gust carries across the range. */
export class Leaves {
  readonly mesh = new InstancedMesh(new PlaneGeometry(0.13, 0.08), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: DoubleSide }), MOST);
  private readonly leaves: { x: number; y: number; z: number; from: number; turn: number; size: number }[];
  private time = 0;

  constructor(rng: Rng) {
    const color = new Color();
    this.leaves = Array.from({ length: MOST }, (_, i) => {
      this.mesh.setColorAt(i, color.set(COLORS[i % COLORS.length]!));
      return {
        x: (rng() * 2 - 1) * ROOM.side, y: ROOM.low + (ROOM.high - ROOM.low) * rng(), z: ROOM.near + (ROOM.far - ROOM.near) * rng(),
        from: SEEN.from + ((SEEN.all - SEEN.from) * i) / MOST, turn: rng() * 6.3, size: 0,
      };
    });
    this.mesh.frustumCulled = false; // they move
    this.mesh.name = 'leaves';
    this.update(0, 0);
  }

  /** `wind`: m/s, + = to the right. */
  update(wind: number, dt: number): void {
    this.time += dt;
    const [at, pos, turn, size, e] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(), new Euler()];
    this.leaves.forEach((l, i) => {
      l.size += ((Math.abs(wind) > l.from ? 1 : 0) - l.size) * (1 - Math.exp(-5 * dt));
      l.x += wind * FAST * dt;
      if (Math.abs(l.x) > ROOM.side) l.x -= Math.sign(l.x) * 2 * ROOM.side;
      const spin = this.time * 5 + l.turn;
      this.mesh.setMatrixAt(i, at.compose(pos.set(l.x, l.y + Math.sin(spin * 0.45) * 0.25, l.z), turn.setFromEuler(e.set(spin, spin * 0.6, l.turn)), size.setScalar(l.size < 0.02 ? 0 : l.size)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
