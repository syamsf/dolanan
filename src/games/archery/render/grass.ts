import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Vector3, Quaternion } from 'three';
import { matte } from '../../../core/render/kit.ts';
import type { Rng } from '../../../core/rng.ts';

const TUFTS = 7000;
/** Where it grows: to both sides, and from behind the archer to the bank, m. Not where the archers stand. */
const FIELD = { side: 17, from: 4, to: -51 } as const;
const STAND = { side: 5, from: 2.5, to: -1.6 } as const;
const HIGH = [0.1, 0.24] as const;
const COLORS = ['#7cc062', '#6fb457', '#8acb6c', '#66a94f'] as const;

/** Three blades in a tuft 1 m high, each seen from both sides. They take the light as the lawn does. */
function tuft(): BufferGeometry {
  const at: number[] = [];
  for (const [turn, lean, out] of [[0, 0.22, 0.12], [2.2, -0.26, 0.2], [4.1, 0.3, 0.16]] as const) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [x, z] = [c * out, s * out];
    const [a, b, top] = [[x - c * 0.07, 0, z - s * 0.07], [x + c * 0.07, 0, z + s * 0.07], [x + lean, 1 - out, z + lean * 0.4]];
    at.push(...a, ...b, ...top, ...b, ...a, ...top);
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  return g.setAttribute('normal', new BufferAttribute(new Float32Array(at.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
}

/** Tufts all over the range, bent by the wind. */
export class Grass {
  readonly mesh: InstancedMesh;
  private readonly wind = { value: 0 };
  private readonly time = { value: 0 };

  constructor(rng: Rng) {
    const m = matte('#ffffff', 1);
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { wind: this.wind, time: this.time });
      shader.vertexShader = `uniform float wind;\nuniform float time;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
        vec3 transformed = position;
        vec2 foot = instanceMatrix[3].xz;
        // Waves that go across the field the way the wind blows.
        float wave = 0.65 + 0.35 * sin(foot.x * 0.55 * sign(wind) + foot.y * 0.35 - time * 2.6) + 0.12 * sin(foot.x * 3.1 + foot.y * 2.3 + time * 7.0);
        float blown = wind * 0.2 * wave / (1.0 + 0.09 * abs(wind)) + 0.07 * sin(time * 1.7 + foot.x * 1.9 + foot.y * 1.3);
        transformed.x += blown * position.y * position.y;
        transformed.y -= min(0.5, blown * blown * 0.35) * position.y;`);
    };
    m.customProgramCacheKey = () => 'grass';
    this.mesh = new InstancedMesh(tuft(), m, TUFTS);
    const [at, color, turn] = [new Matrix4(), new Color(), new Quaternion()];
    for (let i = 0; i < TUFTS; i++) {
      let [x, z] = [0, 0];
      do {
        x = (rng() * 2 - 1) * FIELD.side;
        z = FIELD.from + (FIELD.to - FIELD.from) * rng();
      } while (Math.abs(x) < STAND.side && z < STAND.from && z > STAND.to);
      const h = HIGH[0] + (HIGH[1] - HIGH[0]) * rng() ** 2;
      const w = (0.16 + rng() * 0.1) * (rng() < 0.5 ? -1 : 1);
      this.mesh.setMatrixAt(i, at.compose(new Vector3(x, 0, z), turn, new Vector3(w, h, Math.abs(w))));
      this.mesh.setColorAt(i, color.set(COLORS[Math.floor(rng() * COLORS.length)]!));
    }
    this.mesh.receiveShadow = true;
    this.mesh.name = 'grass';
  }

  /** `wind`: m/s, + = to the right. */
  update(wind: number, dt: number): void {
    this.wind.value = wind;
    this.time.value = (this.time.value + dt) % 3600;
  }
}
