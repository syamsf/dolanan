import { Group, MeshStandardMaterial } from 'three';
import { canvasTexture, floorPlane, speckle, surface } from '../../../core/render/kit.ts';
import { buildNet } from '../../../core/render/net.ts';
import { createRng } from '../../../core/rng.ts';
import { COURT } from '../court.ts';

const PURPLE = '#5b57ad';
const LINE_W = 0.075;
/** Purple beyond the lines at the sides and behind the baselines, m. */
const MARGIN_X = 2.3;
const MARGIN_Z = 3.25;

/** The hard court, lines and net. Court centre is the origin; team 0 at +z. */
export function buildCourt(): Group {
  const g = new Group();
  const { halfLength: hl, doublesHalfWidth: dw, singlesHalfWidth: sw, serviceLine: sl } = COURT;
  const width = 2 * (dw + MARGIN_X);
  const length = 2 * (hl + MARGIN_Z);
  const hard = canvasTexture(1024, 2048, (c) => {
    c.fillStyle = PURPLE;
    c.fillRect(0, 0, 1024, 2048);
    // a shade lighter inside the lines, and worn where players stand
    c.fillStyle = 'rgba(255,255,255,0.075)';
    c.fillRect((MARGIN_X / width) * 1024, (MARGIN_Z / length) * 2048, ((2 * dw) / width) * 1024, ((2 * hl) / length) * 2048);
    speckle(c, 1024, 2048, 16000, 0.055, createRng(3));
    for (const s of [-1, 1]) {
      const y = ((length / 2 + s * hl) / length) * 2048;
      const worn = c.createRadialGradient(512, y, 10, 512, y, 300);
      worn.addColorStop(0, 'rgba(255,255,255,0.1)');
      worn.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = worn;
      c.fillRect(0, y - 300, 1024, 600);
    }
  });
  g.add(floorPlane(width, length, surface(hard, PURPLE, 0.9), 0.004));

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
