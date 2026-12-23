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
import { COURT } from '../court.ts';

const SURFACE = '#2f7d6d';
const SURROUND = '#c86b4a';
const LINE_W = 0.05;
const NET_TOP = COURT.netCenter;

function flat(w: number, d: number, color: string, y: number, x = 0, z = 0): Mesh {
  const m = new Mesh(new PlaneGeometry(w, d), new MeshLambertMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

/** Null without a DOM (tests build the scene in Node): the net is then plain. */
function netTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 32, 32);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(2 * COURT.doublesHalfWidth * 6, NET_TOP * 6);
  return t;
}

/** Court surface, lines, net, posts and distant stands. Court centre is the origin; team 0 at +z. */
export function buildCourt(): Group {
  const g = new Group();
  const hl = COURT.halfLength;
  const sw = COURT.singlesHalfWidth;
  const dw = COURT.doublesHalfWidth;

  g.add(flat(40, 46, SURROUND, 0));
  g.add(flat(2 * dw + 5, 2 * hl + 5, SURFACE, 0.002));

  const line = (w: number, d: number, x: number, z: number): void => {
    const m = flat(w, d, '#ffffff', 0.01, x, z);
    m.receiveShadow = false;
    g.add(m);
  };
  for (const s of [-1, 1]) {
    line(2 * dw + LINE_W, LINE_W, 0, s * hl); // baseline
    line(LINE_W, 2 * hl, s * dw, 0); // doubles sideline
    line(LINE_W, 2 * hl, s * sw, 0); // singles sideline
    line(2 * sw, LINE_W, 0, s * COURT.serviceLine); // service line
    line(LINE_W, COURT.serviceLine, 0, s * COURT.serviceLine * 0.5); // centre service line
  }

  // net
  const netW = 2 * dw + 0.3;
  const net = new Mesh(
    new PlaneGeometry(netW, NET_TOP),
    new MeshBasicMaterial({
      map: netTexture(),
      color: '#222222',
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  net.position.set(0, NET_TOP / 2, 0);
  g.add(net);
  const band = new Mesh(new BoxGeometry(netW, 0.08, 0.04), new MeshLambertMaterial({ color: '#ffffff' }));
  band.position.set(0, NET_TOP, 0);
  g.add(band);
  const postGeo = new CylinderGeometry(0.05, 0.05, COURT.netPost + 0.02, 10);
  const postMat = new MeshLambertMaterial({ color: '#2a2f36' });
  for (const s of [-1, 1]) {
    const p = new Mesh(postGeo, postMat);
    p.position.set(s * (dw + 0.15), (COURT.netPost + 0.02) / 2, 0);
    p.castShadow = true;
    g.add(p);
  }

  // stands
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number): void => {
    const m = new Mesh(new BoxGeometry(w, h, d), new MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    g.add(m);
  };
  const cols = ['#3a4660', '#4a3a60', '#3a6054'];
  for (let i = 0; i < 3; i++) {
    box(44, 1.4 + i * 1.2, 2.2, cols[i]!, 0, (1.4 + i * 1.2) / 2, -20 - i * 2.2);
    for (const s of [-1, 1]) box(2.2, 1.4 + i * 1.2, 30, cols[i]!, s * (14 + i * 2.2), (1.4 + i * 1.2) / 2, -4);
  }
  return g;
}
