import {
  BoxGeometry, CapsuleGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { canvasTexture, surface } from '../../../core/render/kit.ts';
import type { ItemKind } from '../rules.ts';
import { alike, clear, dyed } from './items.ts';
import { BRASS, copies, group, lathe, paint, shell, solid } from './things.ts';

/** The twelve things of a run. As in items.ts each lies or stands on the table, its foot at the origin; what is done with it knows its parts, in this order. */

const FLAT: [number, number, number] = [Math.PI / 2, 0, 0];
const [CHROME, BLACK, WHITE, RED, GOLD] = [paint('#cfd8e6', 0.22, 0.75), paint('#17131f', 0.6), paint('#f4f1ea', 0.9), paint('#d8352a'), paint('#ffc83a')];
const around = (n: number, r: number): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r]);

/** What is long lies across the table; in the hand it stands along y, its middle at the origin. */
const lies = (o: Mesh, high: number): Group => {
  o.rotation.z = Math.PI / 2;
  o.position.y = high;
  return group(o);
};
/** Lengthwise in the hand, or lying down again. */
export function straight(o: Group, yes: boolean, high: number): void {
  const inner = o.children[0]!;
  inner.rotation.z = yes ? 0 : Math.PI / 2;
  inner.position.y = yes ? 0 : high;
}
export const HIGH = { driver: 0.0115, chalk: 0.0068 } as const;

/** Its six sides beside each other in one picture, so that it is drawn at once. */
const PIPS: readonly (readonly [number, number])[][] = [
  [[48, 48]], [[26, 26], [70, 70]], [[24, 24], [48, 48], [72, 72]], [[26, 26], [70, 26], [26, 70], [70, 70]], [[24, 24], [72, 24], [48, 48], [24, 72], [72, 72]], [[26, 22], [70, 22], [26, 48], [70, 48], [26, 74], [70, 74]],
];
/** On its sides towards +x -x +y -y +z -z. */
export const SIDES = [2, 5, 1, 6, 3, 4] as const;
const die = copies(() => {
  const map = canvasTexture(576, 96, (c) => {
    c.fillStyle = '#fff8ea';
    c.fillRect(0, 0, 576, 96);
    PIPS.forEach((dots, i) => {
      c.fillStyle = i === 0 ? '#d8352a' : '#1b1430';
      for (const [x, y] of dots) {
        c.beginPath();
        c.arc(i * 96 + x, y, i === 0 ? 15 : 9.5, 0, 7);
        c.fill();
      }
    });
  });
  const g = new BoxGeometry(0.032, 0.032, 0.032);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (SIDES[Math.floor(i / 4)]! - 1 + uv.getX(i)) / 6);
  return group(solid(g, surface(map, '#fff8ea', 0.35), [0, 0.016, 0]));
});

/** The bag's skin is gathered into folds. */
function folds(): LatheGeometry {
  const g = new LatheGeometry([[0, 0.002], [0.026, 0], [0.037, 0.014], [0.036, 0.034], [0.026, 0.052], [0.03, 0.064]].map(([x, y]) => new Vector2(x, y)), 18);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.09 * Math.sin(a * 5 + p.getY(i) * 90) + 0.05 * Math.sin(a * 9);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k * 0.72);
  }
  g.computeVertexNormals();
  return g;
}
const both = (color: string, roughness: number): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, side: DoubleSide });

/** Its middle over the origin, and its foot on the table, by so much. */
function middle(o: Group, z: number, y = 0): Group {
  for (const m of o.children) m.position.add(new Vector3(0, y, z));
  return o;
}

export const TWELVE = {
  // Lying flat, its glass up. [0] the frame, [1] the glass
  mirror: copies(() => middle(group(
    dyed([
      solid(new CylinderGeometry(0.038, 0.033, 0.014, 30), CHROME, [0, 0.007, -0.02]), solid(new TorusGeometry(0.0365, 0.0028, 8, 30), CHROME, [0, 0.0145, -0.02], FLAT), solid(new SphereGeometry(0.0085, 14, 10), BLACK, [0, 0.0085, 0.018]),
      solid(new CylinderGeometry(0.0052, 0.0052, 0.066, 12), CHROME, [0, 0.0075, 0.05], FLAT), solid(new CylinderGeometry(0.0075, 0.0075, 0.01, 12), BLACK, [0, 0.0075, 0.083], FLAT),
    ], 0.25, 0.7),
    solid(new CircleGeometry(0.0345, 30), new MeshStandardMaterial({ color: '#cfe9ff', emissive: '#35506e', roughness: 0.05, metalness: 0.6 }), [0, 0.0152, -0.02], [-Math.PI / 2, 0, 0]),
  ), -0.0145)),
  // Five red tubes and a fuse.
  cracker: copies(() => middle(group(dyed([
    ...[-2, -1, 0, 1, 2].flatMap((i) => [solid(new CylinderGeometry(0.0078, 0.0078, 0.056, 12), RED, [i * 0.0148, 0.0079, 0], FLAT), solid(new CylinderGeometry(0.0079, 0.0079, 0.007, 12), GOLD, [i * 0.0148, 0.0079, 0.022], FLAT)]),
    solid(new BoxGeometry(0.077, 0.0175, 0.008), paint('#ffd35c'), [0, 0.0088, -0.004]), solid(new CylinderGeometry(0.0014, 0.0014, 0.04, 6), paint('#e9dcc0'), [0.004, 0.0155, -0.043], [1.15, 0, 0.3]),
  ])), 0.0165)),
  driver: copies(() => lies(dyed([
    solid(new CapsuleGeometry(0.011, 0.04, 6, 14), paint('#ffb21f'), [0, 0.034, 0]), ...around(6, 0.0108).map(([x, z]) => solid(new BoxGeometry(0.0028, 0.036, 0.0028), paint('#a02a1e'), [x, 0.034, z])),
    solid(new CylinderGeometry(0.0036, 0.0036, 0.07, 10), CHROME, [0, -0.028, 0]), solid(new BoxGeometry(0.0085, 0.009, 0.0022), CHROME, [0, -0.064, 0]),
  ], 0.35, 0.3), HIGH.driver)),
  // The glass for drawing lots. [0] rolled papers, its red rim and band, [1] the glass
  shaker: copies(() => {
    const glass = clear('#e6f0ff', 0.26);
    const opaque = dyed([
      ...['#ffd35c', '#ff9d8a', '#9fe0c0'].map((color, i) => solid(new CylinderGeometry(0.0038, 0.0038, 0.03, 8), paint(color), [Math.cos(i * 2.1) * 0.014, 0.0082, Math.sin(i * 2.1) * 0.014], [Math.PI / 2, 0, i * 1.1])),
      solid(new TorusGeometry(0.0402, 0.0032, 8, 32), RED, [0, 0.106, 0], FLAT), solid(new CylinderGeometry(0.0385, 0.0378, 0.02, 30, 1, true), RED, [0, 0.022, 0]),
    ], 0.7);
    (opaque.material as MeshStandardMaterial).side = DoubleSide;
    return group(opaque, alike(solid(new CylinderGeometry(0.04, 0.0365, 0.108, 30, 1, true), glass, [0, 0.054, 0]), solid(new CylinderGeometry(0.0365, 0.0365, 0.004, 28), glass, [0, 0.002, 0])));
  }),
  // Nobody has said yet which it is.
  spare: copies(() => {
    const o = shell('dark');
    o.position.y = 0.047;
    return group(o);
  }),
  oil: copies(() => group(dyed([
    solid(lathe([[0, 0], [0.025, 0], [0.0262, 0.003], [0.0262, 0.05], [0.024, 0.056], [0.0085, 0.074], [0.0062, 0.08], [0.0058, 0.09]], 28), paint('#c9822b')), solid(new CylinderGeometry(0.0022, 0.0055, 0.064, 12), BRASS, [0, 0.12, 0]),
    solid(new CylinderGeometry(0.0266, 0.0266, 0.03, 28, 1, true), paint('#a8291f'), [0, 0.027, 0]), solid(new CylinderGeometry(0.0269, 0.0269, 0.012, 28, 1, true), paint('#f3e3bd'), [0, 0.027, 0]),
  ], 0.38, 0.4))),
  dice: die,
  // A thin black bag, its two ears up.
  bag: copies(() => {
    const skin = new MeshStandardMaterial({ color: '#35324a', emissive: '#0d0b18', roughness: 0.2, metalness: 0.15, side: DoubleSide });
    return group(alike(solid(folds(), skin), ...[-1, 1].map((s) => solid(new TorusGeometry(0.0125, 0.0032, 6, 16, Math.PI), skin, [s * 0.021, 0.061, 0]))));
  }),
  // [0] the blue sheet and the pad, [1] the paper on top, where the copy comes
  carbon: copies(() => group(
    dyed([solid(new BoxGeometry(0.09, 0.0014, 0.062), paint('#23307a'), [0.004, 0.001, -0.004], [0, 0.07, 0]), solid(new BoxGeometry(0.088, 0.0012, 0.06), WHITE, [0, 0.0026, 0])], 0.5),
    solid(new PlaneGeometry(0.088, 0.06), paint('#ffffff', 0.9), [0, 0.0034, 0], [-Math.PI / 2, 0, 0]),
  )),
  chili: copies(() => group(dyed([
    solid(new CylinderGeometry(0.0195, 0.0195, 0.05, 22), paint('#ee3a22'), [0, 0.025, 0]), solid(new CylinderGeometry(0.0198, 0.0198, 0.018, 22, 1, true), paint('#ffe9b8'), [0, 0.024, 0]), solid(new CylinderGeometry(0.0185, 0.0205, 0.014, 22), WHITE, [0, 0.057, 0]),
    ...around(5, 0.009).map(([x, z]) => solid(new CylinderGeometry(0.0016, 0.0016, 0.0146, 6), BLACK, [x, 0.0573, z])),
  ], 0.45))),
  // Sitting, in patched cloth, with buttons for eyes.
  doll: copies(() => {
    const [linen, dress, hair] = [paint('#e8c79a'), paint('#3f8f7a'), paint('#7a2f1c')];
    return middle(group(dyed([
      solid(new CapsuleGeometry(0.0165, 0.02, 6, 14), dress, [0, 0.028, 0]), solid(new SphereGeometry(0.0185, 20, 16), linen, [0, 0.067, 0]), solid(new SphereGeometry(0.0197, 20, 12, 0, Math.PI * 2, 0, 1.45), hair, [0, 0.069, 0.003], [0.35, 0, 0]),
      ...[-1, 1].flatMap((s) => [
        solid(new CapsuleGeometry(0.0055, 0.024, 4, 10), linen, [s * 0.022, 0.034, -0.004], [0.5, 0, s * 0.75]), solid(new CapsuleGeometry(0.0068, 0.03, 4, 10), linen, [s * 0.011, 0.008, -0.024], [Math.PI / 2, 0, s * 0.25]),
        solid(new CylinderGeometry(0.0034, 0.0034, 0.0022, 10), BLACK, [s * 0.0072, 0.068, -0.018], FLAT), solid(new SphereGeometry(0.0075, 10, 8), hair, [s * 0.02, 0.066, 0.004]),
      ]),
      solid(new BoxGeometry(0.009, 0.0014, 0.0014), RED, [0, 0.0585, -0.0165]), solid(new BoxGeometry(0.011, 0.011, 0.0012), paint('#ffb21f'), [0.005, 0.026, -0.0165], [0, 0, 0.3]),
    ], 0.95)), 0.0113, -0.0015);
  }),
  chalk: copies(() => lies(solid(new CylinderGeometry(0.0062, 0.0068, 0.056, 14), WHITE), HIGH.chalk)),
} as const satisfies Partial<Record<ItemKind, () => Group>>;

/** A small batik cloth with something under it: it looks the same whatever that is. */
export const drape = copies(() => {
  const g = new PlaneGeometry(0.165, 0.135, 20, 16).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const d = Math.hypot(x * 0.85, z) / 0.066;
    p.setY(i, 0.003 + 0.024 * Math.max(0, 1 - d ** 3) + 0.0035 * Math.max(0, Math.sin(Math.atan2(z, x) * 7)) * Math.min(1, d));
  }
  g.computeVertexNormals();
  const m = surface(canvasTexture(256, 256, (c) => {
    c.fillStyle = '#7a2230';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#ffcf7a';
    c.lineWidth = 6;
    c.strokeRect(12, 12, 232, 232);
    c.lineWidth = 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) for (const r of [15, 4]) {
      c.beginPath();
      c.arc(46 + x * 55, 46 + y * 55, r, 0, 7);
      c.stroke();
    }
  }), '#7a2230', 0.9);
  m.side = DoubleSide;
  return group(solid(g, m));
});
/** The shaker's lid: brown paper, and a rubber band to hold it. Its top is the origin. */
export const lid = copies(() => {
  const paper = both('#d8b27a', 0.95);
  return group(
    alike(solid(new CylinderGeometry(0.0425, 0.0435, 0.003, 30), paper, [0, 0.0015, 0]), solid(new CylinderGeometry(0.0435, 0.047, 0.018, 24, 1, true), paper, [0, -0.007, 0])),
    solid(new TorusGeometry(0.0448, 0.0016, 6, 30), paint('#c8442c'), [0, -0.004, 0], FLAT),
  );
});
