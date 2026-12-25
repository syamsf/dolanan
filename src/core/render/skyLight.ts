import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLCubeRenderTarget, type WebGLRenderer } from 'three';

/** A bright place in the sky, such as around the sun, or a window: which way it is, how wide, rad, and how much brighter than its colour. */
export interface Glow { way: readonly [number, number, number]; color: string; wide: number; power: number }

/** What the light from all round comes from: the colours straight up, at the horizon and from the floor. `strong`: how much of it there is. */
export interface SkyLight { up: string; horizon: string; down: string; glows: readonly Glow[]; strong: number }

const MOST_GLOWS = 3;

/** The sky as a small world of its own, to be made into light. */
export function skyScene(l: SkyLight): Scene {
  const glows = Array.from({ length: MOST_GLOWS }, (_, i) => l.glows[i]);
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: {
      up: { value: new Color(l.up) }, horizon: { value: new Color(l.horizon) }, down: { value: new Color(l.down) },
      way: { value: glows.map((g) => (g ? new Vector3(...g.way).normalize() : new Vector3(0, 1, 0))) },
      paint: { value: glows.map((g) => (g ? new Color(g.color).multiplyScalar(g.power) : new Color(0, 0, 0))) },
      wide: { value: glows.map((g) => g?.wide ?? 1) },
    },
    vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 at;
      uniform vec3 up, horizon, down, way[${MOST_GLOWS}], paint[${MOST_GLOWS}];
      uniform float wide[${MOST_GLOWS}];
      void main() {
        vec3 d = normalize(at);
        vec3 c = mix(horizon, up, smoothstep(0.0, 0.85, d.y));
        c = mix(c, down, smoothstep(0.03, -0.12, d.y));
        for (int i = 0; i < ${MOST_GLOWS}; i++) {
          float off = acos(clamp(dot(d, way[i]), -1.0, 1.0)) / wide[i];
          c += paint[i] * exp(-off * off);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  return new Scene().add(new Mesh(new SphereGeometry(20, 32, 20), material)) as Scene;
}

/** Light from all round, made by the graphics card once for each sky of the sport on screen. */
export class SkyLights {
  private made = new Map<SkyLight, WebGLCubeRenderTarget>();

  constructor(private readonly renderer: WebGLRenderer) {}

  /** From now on there are these and no others. */
  make(lights: readonly SkyLight[]): void {
    this.dispose();
    if (!lights.length) return;
    const generator = new PMREMGenerator(this.renderer);
    for (const l of new Set(lights)) {
      const sky = skyScene(l);
      this.made.set(l, generator.fromScene(sky, 0.02));
      const dome = sky.children[0] as Mesh<SphereGeometry, ShaderMaterial>;
      dome.geometry.dispose();
      dome.material.dispose();
    }
    generator.dispose();
  }

  of(l: SkyLight | undefined): Texture | null { return (l && this.made.get(l)?.texture) ?? null; }

  dispose(): void {
    for (const t of this.made.values()) t.dispose();
    this.made.clear();
  }
}
