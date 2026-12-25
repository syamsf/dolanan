import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Group, LineBasicMaterial, LineSegments, MeshBasicMaterial, Points, PointsMaterial, SphereGeometry,
  type CanvasTexture,
} from 'three';
import { EXACT, canvasTexture, instances, matte, type Instance } from '../../../core/render/kit.ts';

/** Two rows of poles beside the range, further out than any target as the archer sees it, m. */
export const ROW = { side: 10.4, first: -4, step: 7, poles: 7, high: 3.7, sag: 0.75, between: 4 } as const;
const COLORS = ['#ffd58a', '#ffb45e', '#ffe3ad', '#ff9550'] as const;

/** White in the middle, nothing at the edge. */
export const glowTexture = (core: number): CanvasTexture | null => canvasTexture(128, 128, (g) => {
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 1], [core, 1], [core + 0.02, 0.45], [0.5, 0.14], [1, 0]] as const) fade.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
});

/** Paper lanterns on cords, with the light they throw on the grass. */
export function buildLanterns(): Group {
  const group = new Group();
  group.name = 'lanterns';
  const [poles, lamps, pools]: Instance[][] = [[], [], []];
  const cord: number[] = [];
  const height = (k: number): number => ROW.high - 0.1 - ROW.sag * 4 * k * (1 - k);
  for (const side of [-ROW.side, ROW.side]) {
    for (let i = 0; i < ROW.poles; i++) {
      const z = ROW.first - i * ROW.step;
      poles!.push({ x: side, y: ROW.high / 2, z, scale: [0.09, ROW.high, 0.09] });
      if (i === ROW.poles - 1) continue;
      for (let j = 0; j < 12; j++) for (const k of [j / 12, (j + 1) / 12]) cord.push(side, height(k), z - k * ROW.step);
      for (let j = 0; j < ROW.between; j++) {
        const k = (j + 0.5) / ROW.between;
        lamps!.push({ x: side, y: height(k) - 0.27, z: z - k * ROW.step, scale: [1, 1.2, 1], color: COLORS[(i + j) % COLORS.length]! });
      }
      pools!.push({ x: side, y: 0.03, z: z - ROW.step / 2, scale: [3.4, 1, 4.6] });
    }
  }
  group.add(instances(new BoxGeometry(1, 1, 1), matte('#5a4636', 0.9), poles!));
  group.add(new LineSegments(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(cord), 3)), new LineBasicMaterial({ color: '#3c3f52' })));
  group.add(instances(new SphereGeometry(0.2, 14, 10), new MeshBasicMaterial({ color: '#ffffff', ...EXACT }), lamps!));

  const map = glowTexture(0);
  const shine = { transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, ...(map ? { map } : {}) } as const;
  const halo = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(lamps!.flatMap((l) => [l.x, l.y, l.z])), 3));
  group.add(new Points(halo, new PointsMaterial({ color: '#ff9a48', size: 2.6, opacity: 0.55, ...shine })));
  group.add(instances(new CircleGeometry(1, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#c9762e', opacity: 0.5, ...shine }), pools!));
  return group;
}
