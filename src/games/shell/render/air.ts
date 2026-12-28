import { AdditiveBlending, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshBasicMaterial, NormalBlending, PlaneGeometry, Vector3, type Blending } from 'three';
import { createRng } from '../../../core/rng.ts';
import { TOP } from './sitter.ts';
import { softDot } from './things.ts';

const MOST = 110;
const UPWARDS = new Vector3(0, 0.25, 0);

interface Bit { at: Vector3; v: Vector3; age: number; life: number; size: number; grow: number; fall: number; thick: number; color: Color }

/** Soft spots that always face the one who looks. Each one's matrix holds its place, and in place of its turn how large it is and how thick. */
function spots(blending: Blending): InstancedMesh {
  const m = new MeshBasicMaterial({ map: softDot(), transparent: true, depthWrite: false, blending });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.a *= instanceMatrix[1][1];')
      .replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);\nmvPosition.xy += position.xy * instanceMatrix[0][0];\ngl_Position = projectionMatrix * mvPosition;');
  };
  const o = new InstancedMesh(new PlaneGeometry(1, 1), m, MOST);
  o.setColorAt(0, new Color('#ffffff'));
  o.instanceMatrix.setUsage(DynamicDrawUsage);
  o.frustumCulled = false;
  o.count = 0;
  return o;
}

/** Smoke and sparks, at most 110 bits at once. */
export class Air {
  readonly root = new Group();
  private readonly smoke = spots(NormalBlending);
  private readonly light = spots(AdditiveBlending);
  private bits: { of: InstancedMesh; bit: Bit }[] = [];
  private readonly rng = createRng(77);
  private readonly spot = new Matrix4();

  constructor() { this.root.add(this.smoke, this.light); }

  get count(): number { return this.bits.length; }

  private any(from: number, to: number): number { return from + this.rng() * (to - from); }
  private add(of: InstancedMesh, bit: Omit<Bit, 'age' | 'color'>, color: string): void {
    if (this.bits.length < MOST) this.bits.push({ of, bit: { ...bit, age: 0, color: new Color(color) } });
  }

  /** `n` clouds, each about `size` m wide and so `thick`, 0..1, which go `way`, m/s. */
  puff(at: Vector3, n: number, size: number, thick: number, color = '#cbb9c9', way = UPWARDS): void {
    for (let i = 0; i < n; i++) {
      const v = way.clone().multiplyScalar(this.rng()).add(new Vector3(this.any(-0.2, 0.2), this.any(0, 0.35), this.any(-0.2, 0.2)));
      this.add(this.smoke, { at: at.clone(), v, size: size * this.any(0.6, 1.5), life: this.any(1, 2), thick, grow: 0.35, fall: 0 }, color);
    }
  }

  /** `hard`: how fast they fly, m/s, and `up`: how much of it upwards. */
  sparks(at: Vector3, n: number, hard: number, color = '#ffd08a', up = 0.5): void {
    for (let i = 0; i < n; i++) {
      const v = new Vector3(this.any(-1, 1), this.any(0, 2.8) * up, this.any(-1, 1)).multiplyScalar(hard);
      this.add(this.light, { at: at.clone(), v, size: this.any(0.012, 0.03), life: this.any(0.3, 0.8), thick: 1, grow: 0, fall: 4 }, color);
    }
  }

  /** From the table: the more a count was worth, the more of them. */
  embers(n: number): void {
    for (let i = 0; i < n; i++) {
      const v = new Vector3(this.any(-0.12, 0.12), this.any(0.4, 1.1), this.any(-0.1, 0.1));
      this.add(this.light, { at: new Vector3(this.any(-0.35, 0.35), TOP + 0.02, this.any(-0.1, 0.35)), v, size: this.any(0.015, 0.04), life: this.any(0.8, 1.7), thick: 1, grow: 0, fall: -0.2 }, i % 3 ? '#ff9a3a' : '#ffe08a');
    }
  }

  clear(): void {
    this.bits = [];
    this.smoke.count = this.light.count = 0;
  }

  update(dt: number): void {
    this.smoke.count = this.light.count = 0;
    this.bits = this.bits.filter(({ of, bit: b }) => {
      b.age += dt;
      if (b.age > b.life) return false;
      b.v.y -= b.fall * dt;
      b.at.addScaledVector(b.v, dt);
      b.v.multiplyScalar(Math.exp(-0.8 * dt));
      b.size += b.grow * dt;
      const n = of.count++;
      of.setMatrixAt(n, this.spot.makeScale(b.size, b.thick * (1 - b.age / b.life), 1).setPosition(b.at));
      of.setColorAt(n, b.color);
      return true;
    });
    for (const o of [this.smoke, this.light]) {
      o.instanceMatrix.needsUpdate = true;
      o.instanceColor!.needsUpdate = true;
    }
  }
}
