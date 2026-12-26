import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3, type MeshStandardMaterial } from 'three';
import type { Rng } from '../rng.ts';
import { reducedMotion } from '../motion.ts';
import { matte } from './kit.ts';

/** Where one grows, on the ground, m, and how big it is: 1 is a tree of 5 m or a bush of 1 m. */
export interface Plant { x: number; y: number; z: number; size: number }

const LEAVES = ['#4fb06a', '#6cc06a', '#3f9e62', '#86c95f'] as const;
const BARK = new Color('#8a6448');

/** Lumps that make up the leaves: the middle of each and how big it is, m. */
const TREE = [[0, 3.55, 0, 1.45], [1.0, 3.05, 0.35, 1.0], [-0.95, 3.0, 0.4, 1.05], [0.15, 2.95, -1.0, 1.0], [-0.1, 2.9, 1.05, 0.95], [0.45, 4.35, -0.2, 0.95], [-0.55, 4.2, 0.3, 0.85]] as const;
const BUSH = [[0, 0.42, 0, 0.55], [0.5, 0.32, 0.1, 0.42], [-0.48, 0.34, 0.08, 0.44], [0.05, 0.34, 0.4, 0.4], [-0.1, 0.36, -0.4, 0.4]] as const;

/** One soft body of leaves, on a trunk if there is one. `leafy`: 1 for leaves; `shade`: how much light gets there, less deep inside and below. */
function plant(lumps: readonly (readonly [number, number, number, number])[], trunk: boolean, fine: number): BufferGeometry {
  const [at, normal, leafy, shade, index]: number[][] = [[], [], [], [], []];
  const add = (geo: BufferGeometry, leaf: number, light: (p: Vector3) => number): void => {
    const [p, n] = [geo.getAttribute('position'), geo.getAttribute('normal')];
    const first = at!.length / 3;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      at!.push(v.x, v.y, v.z);
      normal!.push(n.getX(i), n.getY(i), n.getZ(i));
      leafy!.push(leaf);
      shade!.push(light(v));
    }
    const order = geo.getIndex();
    for (let i = 0; i < (order?.count ?? p.count); i++) index!.push(first + (order ? order.getX(i) : i));
    geo.dispose();
  };
  const [low, high] = [Math.min(...lumps.map(([, y, , r]) => y - r)), Math.max(...lumps.map(([, y, , r]) => y + r))];
  for (const [x, y, z, r] of lumps) {
    const g = new IcosahedronGeometry(r, fine);
    const p = g.getAttribute('position');
    const n = new Vector3();
    for (let i = 0; i < p.count; i++) {
      n.fromBufferAttribute(p, i).normalize();
      const bump = 1 + 0.055 * Math.sin(n.x * 7 + x * 5) * Math.sin(n.y * 8 + z * 3) + 0.04 * Math.sin(n.z * 13 + n.x * 9);
      p.setXYZ(i, x + n.x * r * bump, y + n.y * r * bump, z + n.z * r * bump);
      g.getAttribute('normal').setXYZ(i, n.x, n.y, n.z);
    }
    add(g, 1, (v) => {
      // Dark where another lump is close by, and below.
      const deep = Math.max(0, ...lumps.filter((o) => o[0] !== x || o[1] !== y || o[2] !== z).map(([a, b, c, q]) => 1 - Math.max(0, v.distanceTo(new Vector3(a, b, c)) - q * 0.86) / (q * 0.4)));
      return (0.62 + 0.38 * Math.min(1, (v.y - low) / (high - low) / 0.7)) * (1 - 0.42 * Math.min(1, deep));
    });
  }
  if (trunk) add(new CylinderGeometry(0.11, 0.2, 2.6, 8, 3).translate(0, 1.3, 0), 0, (v) => 0.6 + 0.4 * (1 - v.y / 2.6));
  const g = new BufferGeometry();
  for (const [name, data, size] of [['position', at, 3], ['normal', normal, 3], ['leafy', leafy, 1], ['shade', shade, 1]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data!), size));
  return g.setIndex(index!);
}

/** Trees and bushes that the wind moves: the higher up, the further, and the leaves tremble. */
export class Grove {
  readonly group = new Group();
  private readonly wind = { value: 0 };
  private readonly time = { value: 0 };

  constructor(o: { trees: readonly Plant[]; bushes: readonly Plant[]; leaves?: readonly string[] }, rng: Rng) {
    const leaves = o.leaves ?? LEAVES;
    this.group.name = 'grove';
    if (o.trees.length) this.group.add(this.plants(plant(TREE, true, 4), o.trees, 0.021, leaves, rng));
    if (o.bushes.length) this.group.add(this.plants(plant(BUSH, false, 2), o.bushes, 0.07, leaves, rng));
  }

  /** `soft`: how far the wind moves it 1 m up, m for each m/s. */
  private plants(geo: BufferGeometry, places: readonly Plant[], soft: number, leaves: readonly string[], rng: Rng): InstancedMesh<BufferGeometry, MeshStandardMaterial> {
    const m = matte('#ffffff', 0.95);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { wind: this.wind, time: this.time, soft: { value: soft } });
      s.vertexShader = `attribute float leafy, shade;\nuniform float wind, time, soft;\nvarying float vLeafy, vShade; varying vec3 vAt;\n${s.vertexShader}`.replace('#include <project_vertex>', `
        vLeafy = leafy; vShade = shade; vAt = position + instanceMatrix[3].xyz;
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        { // in the world's own directions, whichever way the plant is turned
          vec2 foot = instanceMatrix[3].xz;
          float high = position.y * length(instanceMatrix[1].xyz), blown = wind / (1.0 + 0.05 * abs(wind));
          float gust = 0.62 + 0.38 * sin(time * 1.35 - foot.x * 0.13 * sign(wind) + foot.y * 0.07);
          mvPosition.x += soft * high * high * 0.3 * blown * gust;
          float stir = leafy * (0.018 + 0.012 * min(6.0, abs(wind)));
          mvPosition.xyz += stir * vec3(sin(time * 3.1 + vAt.y * 2.7 + foot.x), sin(time * 2.7 + vAt.x * 3.3), sin(time * 3.7 + vAt.z * 2.9 + foot.y));
        }
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
      s.fragmentShader = `varying float vLeafy, vShade; varying vec3 vAt;
        float dot3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }
        float tufts(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(dot3(i), dot3(i + vec3(1, 0, 0)), f.x), mix(dot3(i + vec3(0, 1, 0)), dot3(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(dot3(i + vec3(0, 0, 1)), dot3(i + vec3(1, 0, 1)), f.x), mix(dot3(i + vec3(0, 1, 1)), dot3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        ${s.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
        float leaves = tufts(vAt * 4.2) * 0.6 + tufts(vAt * 9.5) * 0.4;
        diffuseColor.rgb = mix(vec3(${BARK.toArray().map((x) => x.toFixed(4)).join(', ')}), diffuseColor.rgb * mix(0.74, 1.24, smoothstep(0.25, 0.75, leaves)), step(0.5, vLeafy)) * vShade;`);
    };
    m.customProgramCacheKey = () => 'grove';
    const mesh = new InstancedMesh(geo, m, places.length);
    const [at, color, turn] = [new Matrix4(), new Color(), new Quaternion()];
    places.forEach((p, i) => {
      const [wide, tall] = [p.size * (0.92 + rng() * 0.22), p.size * (0.94 + rng() * 0.16)];
      turn.setFromEuler(new Euler(0, rng() * 6.28, 0));
      mesh.setMatrixAt(i, at.compose(new Vector3(p.x, p.y, p.z), turn, new Vector3(wide, tall, wide)));
      mesh.setColorAt(i, color.set(leaves[Math.floor(rng() * leaves.length)]!));
    });
    mesh.frustumCulled = false; // it moves
    return mesh;
  }

  /** `wind`: m/s, + = to the right. */
  update(wind: number, dt: number): void {
    this.wind.value = reducedMotion() ? 0 : wind;
    this.time.value = reducedMotion() ? 0 : (this.time.value + dt) % 3600;
  }
}
