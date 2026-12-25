import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, Euler } from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import type { Rng } from '../../../core/rng.ts';

const COUNT = 9;
/** Low over the grass to both sides, m: `aside` of straight ahead, as a part of how far off they are, no target is ever that far to the side. */
export const MEADOW = { near: 2.2, far: 9, aside: [0.5, 0.95], low: 0.25, high: 0.85, strays: 0.55 } as const;
const COLORS = ['#ffd84a', '#ff9d5c', '#ffffff', '#8fc7ff', '#ff8fb4'] as const;

/** Two wings on each side, flat, the body along z. `flap`: which side a point is on, and how far out. */
function wings(): BufferGeometry {
  const [at, flap]: number[][] = [[], []];
  for (const s of [-1, 1]) {
    for (const [reach, z, back] of [[0.1, 0.03, 0], [0.075, -0.034, -0.014]] as const) {
      const rim = [[0, z + 0.01], [reach * 0.55, z + 0.042 + back], [reach, z + 0.03 + back], [reach * 0.95, z - 0.006 + back], [reach * 0.4, z - 0.024], [0, z - 0.012]] as const;
      for (let i = 1; i < rim.length - 1; i++) for (const [x, y] of [rim[0], rim[i]!, rim[i + 1]!]) {
        at!.push(x * s, 0, y);
        flap!.push(x * s);
      }
    }
  }
  const n = at!.length / 3;
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at!), 3)).setAttribute('flap', new BufferAttribute(new Float32Array(flap!), 1))
    .setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0))), 3));
}

/** Butterflies over the grass by day. */
export class Butterflies {
  readonly mesh: InstancedMesh;
  private readonly time = { value: 0 };
  private readonly all: { x: number; y: number; z: number; phase: number }[];

  constructor(rng: Rng) {
    const m = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide }); // so small, they would be lost with a dark side
    m.onBeforeCompile = (s) => {
      s.uniforms.time = this.time;
      s.vertexShader = `attribute float flap;\nuniform float time;\n${s.vertexShader}`.replace('#include <begin_vertex>', `
        float up = 0.25 + 1.05 * abs(sin(time * 11.0 + instanceMatrix[3].x * 0.02 + float(gl_InstanceID) * 1.3));
        vec3 transformed = vec3(flap * cos(up), abs(flap) * sin(up), position.z);`);
    };
    m.customProgramCacheKey = () => 'butterfly';
    this.mesh = new InstancedMesh(wings(), m, COUNT);
    this.mesh.name = 'butterflies';
    this.mesh.frustumCulled = false;
    const color = new Color();
    this.all = Array.from({ length: COUNT }, (_, i) => {
      this.mesh.setColorAt(i, color.set(COLORS[i % COLORS.length]!));
      const far = MEADOW.near + (MEADOW.far - MEADOW.near) * rng();
      const [least, most] = MEADOW.aside;
      return { x: (i % 2 ? 1 : -1) * ((least + (most - least) * rng()) * far + MEADOW.strays * 1.4), y: MEADOW.low + (MEADOW.high - MEADOW.low) * rng(), z: -far, phase: rng() * 6.28 };
    });
    this.update(0, 0);
  }

  /** `wind`: m/s: they keep lower in it. */
  update(wind: number, dt: number): void {
    if (reducedMotion()) wind = dt = 0;
    this.time.value = (this.time.value + dt) % 3600;
    const [at, pos, turn, size, e] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3(1, 1, 1), new Euler()];
    const low = 1 / (1 + 0.12 * Math.abs(wind));
    this.all.forEach((b, i) => {
      const t = this.time.value * 0.55 + b.phase;
      const go = (k: number): [number, number] => [MEADOW.strays * (Math.sin(k) + 0.4 * Math.sin(k * 2.7)), MEADOW.strays * (Math.cos(k * 0.8) + 0.4 * Math.sin(k * 2.1))];
      const [[x, z], [x1, z1]] = [go(t), go(t + 0.05)];
      pos.set(b.x + x, (b.y + 0.12 * Math.sin(t * 3.1) + 0.05 * Math.sin(t * 9)) * low + 0.1, b.z + z);
      this.mesh.setMatrixAt(i, at.compose(pos, turn.setFromEuler(e.set(-0.25, Math.atan2(x1 - x, z1 - z), 0, 'YXZ')), size));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
