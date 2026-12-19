import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
} from 'three';
import { BCOURT } from '../court.ts';

const FLOOR = '#b98a52';
const COURT_GREEN = '#2e7a52';
const LINE_W = 0.04;
const NET_DEPTH = 0.76;
const NET_TOP = BCOURT.netCenter;

function flat(w: number, d: number, color: string, y: number, x = 0, z = 0): Mesh {
  const m = new Mesh(new PlaneGeometry(w, d), new MeshLambertMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

/** A square-mesh pattern; absent (plain dark net) where there is no canvas. */
function netTexture(width: number): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (!g) return null;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 32, 32);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(width * 12, NET_DEPTH * 12);
  return t;
}

/** Hall floor, court, lines, net with tape and posts. Court centre is the origin; team 0 at +z. */
export function buildCourt(): Group {
  const g = new Group();
  const hl = BCOURT.halfLength;
  const dw = BCOURT.doublesHalfWidth;
  const sw = BCOURT.singlesHalfWidth;
  const ss = BCOURT.shortService;
  const ls = BCOURT.doublesLongService;

  // wooden hall floor: boards as alternating planks
  g.add(flat(30, 34, FLOOR, 0));
  for (let i = -7; i <= 7; i++) {
    const plank = flat(1.9, 34, i % 2 === 0 ? '#c0915a' : '#b48449', 0.001, i * 2, 0);
    g.add(plank);
  }
  g.add(flat(2 * dw + 3, 2 * hl + 3, COURT_GREEN, 0.004));

  const line = (w: number, d: number, x: number, z: number): void => {
    const m = flat(w, d, '#ffffff', 0.01, x, z);
    m.receiveShadow = false;
    g.add(m);
  };
  const lenZ = 2 * hl + LINE_W;
  for (const s of [-1, 1]) {
    line(2 * dw + LINE_W, LINE_W, 0, s * hl); // back line
    line(LINE_W, lenZ, s * dw, 0); // doubles side line
    line(LINE_W, lenZ, s * sw, 0); // singles side line
    line(2 * dw, LINE_W, 0, s * ss); // short service line
    line(2 * dw, LINE_W, 0, s * ls); // doubles long service line
    line(LINE_W, hl - ss, 0, s * (ss + hl) * 0.5); // centre line, short service to back line
  }

  // net: dark mesh, white tape along the top
  const netW = 2 * dw + 0.3;
  const map = netTexture(netW);
  const net = new Mesh(
    new PlaneGeometry(netW, NET_DEPTH),
    new MeshBasicMaterial({
      ...(map ? { map } : {}),
      color: '#1c1c1c',
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  net.position.set(0, NET_TOP - NET_DEPTH / 2, 0);
  g.add(net);
  const tape = new Mesh(new BoxGeometry(netW, 0.075, 0.02), new MeshLambertMaterial({ color: '#ffffff' }));
  tape.position.set(0, NET_TOP - 0.0375, 0);
  g.add(tape);
  const postH = BCOURT.netPost + 0.02;
  const postGeo = new CylinderGeometry(0.03, 0.04, postH, 10);
  const postMat = new MeshLambertMaterial({ color: '#3a3f47' });
  for (const s of [-1, 1]) {
    const p = new Mesh(postGeo, postMat);
    p.position.set(s * (dw + 0.15), postH / 2, 0);
    p.castShadow = true;
    g.add(p);
  }

  // hall walls: a low dark band and pale wall behind
  const wall = (w: number, h: number, d: number, color: string, x: number, y: number, z: number): void => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    g.add(m);
  };
  wall(30, 1.2, 0.3, '#2b3a55', 0, 0.6, -17);
  wall(30, 6, 0.2, '#d9dde3', 0, 4.2, -17.1);
  for (const s of [-1, 1]) {
    wall(0.3, 1.2, 34, '#2b3a55', s * 15, 0.6, 0);
    wall(0.2, 6, 34, '#d9dde3', s * 15.1, 4.2, 0);
  }
  return g;
}
