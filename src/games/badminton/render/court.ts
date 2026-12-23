import { Group, MeshStandardMaterial } from 'three';
import { floorPlane } from '../../../core/render/kit.ts';
import { buildMat } from '../../../core/render/mat.ts';
import { buildNet } from '../../../core/render/net.ts';
import { BCOURT } from '../court.ts';

const LINE_W = 0.05;

/** The mat, lines and net. Court centre is the origin; team 0 at +z. */
export function buildCourt(): Group {
  const g = new Group();
  const { halfLength: hl, doublesHalfWidth: dw, singlesHalfWidth: sw, shortService: ss, doublesLongService: ls } = BCOURT;
  g.add(buildMat({ halfWidth: dw, halfLength: hl, marginX: 1.3, marginZ: 1.5, court: '#3f55c6', edge: '#5b70dd', roughness: 0.55 }));

  const white = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.08 });
  const line = (w: number, d: number, x: number, z: number): void => void g.add(floorPlane(w, d, white, 0.012, x, z));
  const full = 2 * hl + LINE_W;
  for (const s of [-1, 1]) {
    line(2 * dw + LINE_W, LINE_W, 0, s * hl); // back line
    line(LINE_W, full, s * dw, 0); // doubles side line
    line(LINE_W, full, s * sw, 0); // singles side line
    line(2 * dw, LINE_W, 0, s * ss); // short service line
    line(2 * dw, LINE_W, 0, s * ls); // doubles long service line
    line(LINE_W, hl - ss, 0, (s * (ss + hl)) / 2); // centre line, short service to back line
  }
  g.add(buildNet({ width: 2 * dw + 0.3, top: BCOURT.netCenter, depth: 0.76, tape: 0.075, postHeight: BCOURT.netPost + 0.05, feet: true }));
  return g;
}
