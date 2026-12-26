import { Group, MeshStandardMaterial } from 'three';
import { floorPlane } from '../../../core/render/kit.ts';
import { buildMat } from '../../../core/render/mat.ts';
import { buildNet } from '../../../core/render/net.ts';
import { COURT } from '../court.ts';

const LINE_W = 0.075;

/** The hard court, lines and net. Court centre is the origin; team 0 at +z. */
export function buildCourt(): Group {
  const g = new Group();
  const { halfLength: hl, doublesHalfWidth: dw, singlesHalfWidth: sw, serviceLine: sl } = COURT;
  g.add(buildMat({ halfWidth: dw, halfLength: hl, marginX: 3.2, marginZ: 6, court: '#13747c', edge: '#209494', roughness: 0.85, wear: 0.3 }));

  const white = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.08 });
  const line = (w: number, d: number, x: number, z: number): void => void g.add(floorPlane(w, d, white, 0.012, x, z));
  for (const s of [-1, 1]) {
    line(2 * dw + LINE_W, LINE_W * 1.3, 0, s * hl); // baseline
    line(LINE_W, 2 * hl, s * dw, 0); // doubles sideline
    line(LINE_W, 2 * hl, s * sw, 0); // singles sideline
    line(2 * sw, LINE_W, 0, s * sl); // service line
    line(LINE_W, sl, 0, (s * sl) / 2); // centre service line
    line(LINE_W, 0.25, 0, s * (hl - 0.12)); // centre mark
  }
  g.add(buildNet({ width: 2 * dw + 0.9, top: COURT.netCenter, depth: COURT.netCenter, tape: 0.1, postHeight: COURT.netPost + 0.05, strap: true }));
  return g;
}
