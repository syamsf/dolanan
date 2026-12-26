import { CircleGeometry, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { reducedMotion } from '../motion.ts';

/** Foam round each post, that breathes. */
const foam = (posts: { n: number; r: number }): string => `
        float part = ${(2 * Math.PI / posts.n).toFixed(5)}, turnTo = atan(vSea.y, vSea.x);
        turnTo = (turnTo / part - floor(turnTo / part + 0.5)) * part;
        float post = length(vec2(seaOut * cos(turnTo) - ${posts.r.toFixed(3)}, seaOut * sin(turnTo)));
        float ring = 0.27 + 0.05 * sin(time * 1.7 + floor(atan(vSea.y, vSea.x) / part + 0.5) * 2.0) + sea.z * 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.98, 1.0), 0.75 * smoothstep(0.07, 0.02, abs(post - ring)));`;

/** Water with small waves that glint in the sun, and foam round the posts. `posts`: how many stand in a ring, and how far from the middle, m, if there are any; `shape`: of the water, flat in x and y. */
export class Sea {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly time = { value: 0 };

  constructor(posts: { n: number; r: number } | null, shape: BufferGeometry = new CircleGeometry(70, 48)) {
    const m = new MeshStandardMaterial({ color: '#1f93c8', roughness: 0.16 });
    m.onBeforeCompile = (s) => {
      s.uniforms.time = this.time;
      s.vertexShader = `varying vec2 vSea;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xz;');
      s.fragmentShader = `varying vec2 vSea;
        uniform float time;
        /** The slope of the water, and in z its height, all of small waves that go different ways. */
        vec3 waves(vec2 p) {
          vec3 all = vec3(0.0);
          float turn = 0.4, k = 1.3, high = 0.034;
          for (int i = 0; i < 7; i++) {
            vec2 way = vec2(cos(turn), sin(turn));
            float at = dot(p, way) * k + time * sqrt(9.8 * k) * 0.42 + 0.6 * sin(dot(p, way.yx) * k * 0.31 + turn);
            all += vec3(way * k * high * cos(at), high * sin(at));
            turn += 2.4; k *= 1.42; high *= 0.66;
          }
          return all;
        }
        ${s.fragmentShader}`
        .replace('#include <color_fragment>', `#include <color_fragment>
        float seaFar = length(vViewPosition), seaCalm = 1.0 / (1.0 + seaFar * seaFar * 0.0022);
        vec3 sea = waves(vSea);
        float seaOut = length(vSea);
        // Lighter where a wave stands up, and round the deck, where one sees the ground.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.62, 0.74), clamp(0.3 + sea.z * 7.0 * seaCalm, 0.0, 1.0) * 0.75);
        ${posts ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.72, 0.76), 0.4 * smoothstep(9.0, 3.0, seaOut));' : ''}
        // Bright threads of light, as on the ground of a pool.
        vec2 q = vSea * 1.15 + sea.xy * 1.6;
        float net = abs(sin(q.x + 1.3 * sin(q.y * 0.9 + time * 0.55)) + sin(q.y * 1.1 + 1.2 * sin(q.x * 0.8 - time * 0.45)));
        diffuseColor.rgb += 0.2 * seaCalm * smoothstep(0.16, 0.0, net) * vec3(0.7, 1.0, 1.0);
        ${posts ? foam(posts) : ''}`)
        .replace('#include <normal_fragment_maps>', `
        normal = normalize((viewMatrix * vec4(normalize(vec3(-sea.x * seaCalm * 1.5, 1.0, -sea.y * seaCalm * 1.5)), 0.0)).xyz);`);
    };
    m.customProgramCacheKey = () => (posts ? 'sea' : 'open sea');
    this.mesh = new Mesh(shape.rotateX(-Math.PI / 2), m);
    this.mesh.name = 'sea';
    this.mesh.receiveShadow = true;
  }

  update(dt: number): void {
    if (!reducedMotion()) this.time.value = (this.time.value + dt) % 3600;
  }
}
