import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, ExtrudeGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Shape, Vector3, Euler,
} from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { matte } from '../../../core/render/kit.ts';
import type { Rng } from '../../../core/rng.ts';
import { WATER } from '../rules.ts';

/** The open side of the pool: between which z the boats sail, and how far to both sides before they come back from the other one, m. */
export const OPEN = { near: 34, far: 58, side: 52 } as const;
const BOATS = 6;
const SAILS = ['#fffdf5', '#ff8a5c', '#ffd34d', '#fffdf5', '#7fc4ff', '#ff8fb4'] as const;
const GULLS = 8;
/** They circle so high and so wide, m. */
const CIRCLE = { low: 7.5, high: 13, near: 24, far: 40 } as const;

/** Little sailing boats, all alike but for the colour of their sails: hulls in one draw call, sails in another. */
export class Boats {
  readonly group = new Group();
  private readonly hulls: InstancedMesh;
  private readonly sails: InstancedMesh;
  private readonly all: { x: number; z: number; speed: number; phase: number; size: number }[];
  private time = 0;

  constructor(rng: Rng) {
    const side = new Shape().moveTo(-1.5, 0.55).quadraticCurveTo(0, 0.38, 1.75, 0.68).quadraticCurveTo(1.2, -0.25, 0.7, -0.3).lineTo(-1.2, -0.3).quadraticCurveTo(-1.45, -0.1, -1.5, 0.55);
    const hull = new ExtrudeGeometry(side, { depth: 0.55, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.22, bevelSegments: 3, curveSegments: 6 }).translate(0, 0, -0.28);
    const big = new Shape().moveTo(0.02, 0.85).lineTo(0.02, 4.2).quadraticCurveTo(-0.75, 2.4, -1.45, 0.95).lineTo(0.02, 0.85);
    big.moveTo(0.16, 0.95).lineTo(0.16, 3.5).quadraticCurveTo(0.8, 2.1, 1.45, 0.95).lineTo(0.16, 0.95);
    this.hulls = new InstancedMesh(hull, matte('#ffffff', 0.5), BOATS);
    this.sails = new InstancedMesh(new ExtrudeGeometry(big, { depth: 0.03, bevelEnabled: false, curveSegments: 6 }), matte('#ffffff', 0.8), BOATS);
    const color = new Color();
    this.all = Array.from({ length: BOATS }, (_, i) => {
      this.hulls.setColorAt(i, color.set(i % 2 ? '#fbf6ea' : '#c8694a'));
      this.sails.setColorAt(i, color.set(SAILS[i % SAILS.length]!));
      return { x: (i / BOATS) * 2 * OPEN.side - OPEN.side + rng() * 8, z: OPEN.near + (OPEN.far - OPEN.near) * ((i * 0.618) % 1), speed: (i % 2 ? 1 : -1) * (0.5 + rng() * 0.5), phase: rng() * 6.28, size: 0.95 + rng() * 0.4 };
    });
    this.group.add(this.hulls, this.sails);
    this.group.name = 'boats';
    this.hulls.frustumCulled = this.sails.frustumCulled = false;
    this.update(0);
  }

  update(dt: number): void {
    if (reducedMotion()) dt = 0;
    this.time += dt;
    const [at, turn, e, size, pos] = [new Matrix4(), new Quaternion(), new Euler(), new Vector3(), new Vector3()];
    this.all.forEach((b, i) => {
      b.x += b.speed * dt;
      if (Math.abs(b.x) > OPEN.side) b.x -= Math.sign(b.x) * 2 * OPEN.side;
      const t = this.time * 0.9 + b.phase;
      const small = Math.min(1, (OPEN.side - Math.abs(b.x)) / 6); // it comes and goes softly
      at.compose(pos.set(b.x, WATER + 0.1 + 0.05 * Math.sin(t), b.z), turn.setFromEuler(e.set(0.05 * Math.sin(t * 0.8), b.speed > 0 ? 0.12 : Math.PI - 0.12, 0.03 * Math.sin(t * 1.3))), size.setScalar(b.size * small));
      this.hulls.setMatrixAt(i, at);
      this.sails.setMatrixAt(i, at);
    });
    this.hulls.instanceMatrix.needsUpdate = this.sails.instanceMatrix.needsUpdate = true;
  }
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
