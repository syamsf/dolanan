import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, Path, Shape } from 'three';
import { boxMesh, matte } from '../../render/kit.ts';

/** In the hand at the origin, its face ahead: a drop with holes for padel, a rounded board for pickleball. */
export function paddle(padel: boolean, color: string): Group {
  const g = new Group(), s = new Shape(), w = padel ? 0.125 : 0.1, a = 0.15, b = padel ? 0.415 : 0.41; if (padel) { s.moveTo(0.022, a); s.bezierCurveTo(w * 1.05, a + 0.05, w * 1.25, b - 0.03, 0, b); s.bezierCurveTo(-w * 1.25, b - 0.03, -w * 1.05, a + 0.05, -0.022, a); for (let y = 0; y < 5; y++) for (let x = -2; x <= 2; x++) if (Math.hypot(x, (y - 2) * 0.95) < 2.4) { const h = new Path(); h.absarc(x * 0.024, 0.292 + (y - 2) * 0.026, 0.0062, 0, 7); s.holes.push(h); } }
  else { const r = 0.035; s.moveTo(-0.025, a); s.lineTo(0.025, a); s.quadraticCurveTo(w, a + 0.01, w, a + 0.07); s.lineTo(w, b - r); s.quadraticCurveTo(w, b, w - r, b); s.lineTo(-w + r, b); s.quadraticCurveTo(-w, b, -w, b - r); s.lineTo(-w, a + 0.07); s.quadraticCurveTo(-w, a + 0.01, -0.025, a); }
  const deep = padel ? 0.034 : 0.016, face = new Mesh(new ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -deep / 2), [matte(color, 0.4), matte('#20242e', 0.5)]); face.castShadow = true; const grip = new Mesh(new CylinderGeometry(0.0165, 0.018, 0.2, 14), matte('#23272f', 0.9)); grip.position.y = 0.055; grip.castShadow = true; g.add(face, grip, boxMesh(0.05, 0.006, deep + 0.012, matte('#fff4dc', 0.5), 0, a + 0.012, 0)); if (!padel) g.add(boxMesh(0.12, 0.022, deep + 0.011, matte('#fff4dc', 0.5), 0, 0.3, 0)); return g;
}

