import { Group, MeshStandardMaterial } from 'three';
import { floorPlane, canvasTexture, speckle, surface } from '../../../core/render/kit.ts';
import { buildNet } from '../../../core/render/net.ts';
import { createRng } from '../../../core/rng.ts';
import { BCOURT } from '../court.ts';

const GREEN = '#1f9a72';
const LINE_W = 0.05;
/** Green mat beyond the lines, m. */
const MARGIN = 0.9;

/** The mat, lines and net. Court centre is the origin; team 0 at +z. */
export function buildCourt(): Group {
  const g = new Group();
  const { halfLength: hl, doublesHalfWidth: dw, singlesHalfWidth: sw, shortService: ss, doublesLongService: ls } = BCOURT;
  const width = 2 * (dw + MARGIN);
  const length = 2 * (hl + MARGIN);
  const mat = canvasTexture(1024, 2048, (c) => {
    c.fillStyle = GREEN;
    c.fillRect(0, 0, 1024, 2048);
    // a shade lighter inside the lines
    c.fillStyle = 'rgba(255,255,255,0.075)';
    c.fillRect((MARGIN / width) * 1024, (MARGIN / length) * 2048, ((2 * dw) / width) * 1024, ((2 * hl) / length) * 2048);
    speckle(c, 1024, 2048, 16000, 0.055, createRng(3));
  });
  g.add(floorPlane(width, length, surface(mat, GREEN, 0.6), 0.004));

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
