import {
  BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3, Euler,
} from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { SailBoats } from '../../../core/render/boats.ts';
import type { Rng } from '../../../core/rng.ts';
import { WATER } from '../rules.ts';

/** The open side of the pool: between which z the boats sail, and how far to both sides before they come back from the other one, m. */
export const OPEN = { near: 34, far: 58, side: 52 } as const;
const GULLS = 8;
/** They circle so high and so wide, m. */
const CIRCLE = { low: 7.5, high: 13, near: 24, far: 40 } as const;

/** Little sailing boats on the open side. */
export class Boats extends SailBoats {
  constructor(rng: Rng) { super(rng, { ...OPEN, y: WATER }); }
}

/** One gull: a slim body and two bent wings; `out`: how far along the wing a point is, m. */
function gull(): BufferGeometry {
  const [at, out]: number[][] = [[], []];
  const tri = (...p: (readonly [number, number])[]): void => { for (const [x, z] of p) { at!.push(x, 0, z); out!.push(x); } };
  for (const s of [-1, 1]) {
    tri([0, 0.12], [s * 0.36, 0.17], [0, -0.1]);
    tri([s * 0.36, 0.17], [s * 0.36, 0], [0, -0.1]);
    tri([s * 0.36, 0.17], [s * 0.82, -0.08], [s * 0.36, 0]);
  }
  tri([0.05, 0], [0, 0.34], [-0.05, 0]);
  tri([0.05, 0], [-0.05, 0], [0, -0.32]);
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at!), 3)).setAttribute('out_', new BufferAttribute(new Float32Array(out!), 1));
}

/** Gulls that circle high up. */
export class Gulls {
  readonly mesh: InstancedMesh;
  private readonly clock = { value: 0 };
  private readonly all: { r: number; y: number; turn: number; way: 1 | -1; x: number; z: number }[];

  constructor(rng: Rng) {
    const m = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide });
    m.onBeforeCompile = (s) => {
      s.uniforms.clock = this.clock;
      s.vertexShader = `attribute float out_;\nuniform float clock;\n${s.vertexShader}`.replace('#include <begin_vertex>', `
        float t = clock + float(gl_InstanceID) * 1.7;
        float beat = sin(t * 7.0) * smoothstep(-0.1, 0.5, sin(t * 0.6)) * 0.55 + 0.16; // some strokes, then it glides
        float far = abs(out_), bent = max(0.0, far - 0.36);
        vec3 transformed = vec3(sign(out_) * (min(far, 0.36) * cos(beat) + bent * cos(beat * 0.3)), min(far, 0.36) * sin(beat) + bent * sin(beat * 0.3 - 0.12), position.z);`);
    };
    m.customProgramCacheKey = () => 'gull';
    this.mesh = new InstancedMesh(gull(), m, GULLS);
    this.mesh.name = 'gulls';
    this.mesh.frustumCulled = false;
    this.all = Array.from({ length: GULLS }, (_, i) => ({
      r: 5 + rng() * 6, y: CIRCLE.low + (CIRCLE.high - CIRCLE.low) * rng(), turn: rng() * 6.28, way: i % 2 ? 1 : -1,
      x: Math.cos((i / GULLS) * 6.28) * (CIRCLE.near + rng() * (CIRCLE.far - CIRCLE.near)), z: Math.sin((i / GULLS) * 6.28) * (CIRCLE.near + rng() * (CIRCLE.far - CIRCLE.near)),
    }));
    this.update(0);
  }

  update(dt: number): void {
    if (reducedMotion()) dt = 0;
    this.clock.value = (this.clock.value + dt) % 3600;
    const [at, turn, e, size, pos] = [new Matrix4(), new Quaternion(), new Euler(0, 0, 0, 'YXZ'), new Vector3(1.15, 1.15, 1.15), new Vector3()];
    this.all.forEach((g, i) => {
      g.turn += (g.way * 4.2 * dt) / g.r;
      const [c, s] = [Math.cos(g.turn), Math.sin(g.turn)];
      pos.set(g.x + c * g.r, g.y + 0.5 * Math.sin(g.turn * 2), g.z + s * g.r);
      this.mesh.setMatrixAt(i, at.compose(pos, turn.setFromEuler(e.set(0, Math.atan2(-s * g.way, c * g.way), g.way * 0.35)), size));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
