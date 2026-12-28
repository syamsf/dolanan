import {
  BoxGeometry, BufferAttribute, CapsuleGeometry, CircleGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, type BufferGeometry, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, surface } from '../../../core/render/kit.ts';
import type { ItemKind, Look } from '../rules.ts';
import { BRASS, copies, group, lathe, paint, solid, WOOD } from './things.ts';

/** Several parts as one, so that they are drawn at once. */
function joined(parts: readonly Mesh[], m: Material, dye: boolean): Mesh {
  return solid(mergeGeometries(parts.map((p) => {
    p.updateMatrix();
    const g: BufferGeometry = (p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()).applyMatrix4(p.matrix);
    for (const name of ['uv', 'color']) g.deleteAttribute(name);
    if (dye) {
      const { r, g: green, b } = (p.material as MeshStandardMaterial).color;
      const n = g.getAttribute('position').count;
      g.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [r, green, b]).flat()), 3));
    }
    return g;
  })), m);
}
/** Parts of the same stuff in different colours. */
export const dyed = (parts: readonly Mesh[], roughness = 0.6, metalness = 0): Mesh => joined(parts, new MeshStandardMaterial({ vertexColors: true, roughness, metalness }), true);
export const alike = (...parts: Mesh[]): Mesh => joined(parts, parts[0]!.material as Material, false);
/** Something to be seen through. */
export const clear = (color: string, opacity: number, roughness = 0.1): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, transparent: true, opacity, side: DoubleSide, depthWrite: false });

const CHROME = paint('#cfd8e6', 0.22, 0.75);
const [RED, HOLE, STRAW] = [paint('#d8352a'), paint('#141020'), paint('#ecd2a0')];
const FLAT: [number, number, number] = [Math.PI / 2, 0, 0];

/** One side of a pair of handcuffs, round a wrist that runs along z. Its lock, where the chain starts, is at -y. */
export const cuffRing = copies(() => group(dyed([
  ...[0.005, -0.005].map((z) => solid(new TorusGeometry(0.041, 0.0055, 10, 32), CHROME, [0, 0, z])),
  solid(new BoxGeometry(0.036, 0.022, 0.022), CHROME, [0, -0.046, 0]), solid(new CylinderGeometry(0.0035, 0.0035, 0.0235, 10), HOLE, [0.006, -0.046, 0], FLAT),
], 0.22, 0.75)));
/** One link of their chain, along x. */
export const cuffLink = copies(() => {
  const o = solid(new TorusGeometry(0.0085, 0.0026, 8, 16), CHROME);
  o.scale.set(1.25, 0.8, 1);
  return group(o);
});
/** Folded on the table: the rings beside each other, the chain in front of them. */
function cuffs(): Group {
  const parts: Mesh[] = [];
  const add = (from: Group): void => {
    from.updateMatrixWorld(true);
    from.traverse((o) => { if (o instanceof Mesh) parts.push(solid(o.geometry.clone().applyMatrix4(o.matrixWorld), CHROME)); });
  };
  for (const s of [-1, 1]) {
    const r = cuffRing();
    r.scale.setScalar(0.75);
    r.position.set(s * 0.036, 0.0081, -0.012);
    r.rotation.x = -Math.PI / 2; // its lock towards the chain
    add(r);
  }
  for (let i = -1; i < 2; i++) {
    const l = cuffLink();
    l.position.set(i * 0.0135, 0.0095, 0.04 - Math.abs(i) * 0.004);
    l.rotation.set(i ? Math.PI / 2 : 0, 0, 0);
    add(l);
  }
  return group(joined(parts, CHROME, false));
}

/** The back of the fortune card: batik kawung. Its face stands empty until somebody has read it. */
const cardBack = (): MeshStandardMaterial => surface(canvasTexture(200, 300, (c) => {
  c.fillStyle = '#4a1f2b';
  c.fillRect(0, 0, 200, 300);
  c.strokeStyle = '#e9b44c';
  c.lineWidth = 7;
  c.strokeRect(10, 10, 180, 280);
  c.lineWidth = 3;
  for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) for (const [dx, dy, turn] of [[-9, -9, 0.8], [9, -9, -0.8], [-9, 9, -0.8], [9, 9, 0.8]] as const) {
    c.beginPath();
    c.ellipse(40 + x * 40 + dx, 48 + y * 41 + dy, 5.5, 11, turn + Math.PI / 2, 0, 7);
    c.stroke();
  }
}), '#6b2c3b', 0.7);
/** What a card tells: which shell, counted from the chamber, and what that is. A live one is red with a second ring of brass. */
const TUBE: Record<Look, string> = { live: '#c01d18', blank: '#1f55b8', gold: '#e8ab1c', salt: '#ffffff', honey: '#f09000', echo: '#7d38d8' };
export const cardFace = (kind: Look, place: number): MeshStandardMaterial => surface(canvasTexture(200, 300, (c) => {
  c.translate(200, 300); // its upper edge is at the hand that turned it over
  c.rotate(Math.PI);
  c.fillStyle = '#f3e7c6';
  c.fillRect(0, 0, 200, 300);
  c.strokeStyle = '#4a1f2b';
  c.lineWidth = 6;
  c.strokeRect(10, 10, 180, 280);
  c.fillStyle = '#4a1f2b';
  c.font = '800 104px Figtree, system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(String(place), 100, 112);
  c.fillStyle = TUBE[kind];
  if (kind === 'honey') {
    c.beginPath();
    c.arc(100, 168, 28, Math.PI, 0);
    c.fill();
    c.fillRect(72, 167, 56, 65);
  } else c.fillRect(72, 140, 56, 92);
  if (kind === 'salt') c.strokeRect(72, 140, 56, 92);
  c.fillStyle = '#d9a441';
  c.fillRect(66, 228, 68, 36);
  if (kind === 'live') c.fillRect(69, 158, 62, 14);
  const rings = kind === 'gold' ? ['#c01d18', 158, 186] as const : kind === 'salt' ? ['#1f55b8', 158, 186] as const : kind === 'echo' ? ['#ffffff', 154, 176, 198] as const : null;
  if (rings) {
    const [color, ...ys] = rings;
    c.fillStyle = color;
    for (const y of ys) c.fillRect(69, y, 62, 9);
  }
}), '#f3e7c6', 0.8);

const LIGHT_WOOD = paint('#c79a62');
/** The cork of the remedy: how thick it is, half its length, and where it sits in the bottle. */
export const CORK = { r: 0.0088, half: 0.006, y: 0.117 } as const;
/** By itself, along y, its middle at the origin. */
export const cork = copies(() => {
  const o = group(solid(new CylinderGeometry(CORK.r, 0.0082, CORK.half * 2, 14), LIGHT_WOOD));
  o.name = 'cork';
  return o;
});
const jamuLabel = (): MeshStandardMaterial => {
  const m = surface(canvasTexture(448, 96, (c) => {
    c.fillStyle = '#f0dfb4';
    c.fillRect(0, 0, 448, 96);
    c.fillStyle = '#2f7a4a';
    c.fillRect(0, 0, 448, 12);
    c.fillRect(0, 84, 448, 12);
    c.fillStyle = '#9b2d1e';
    c.font = '700 44px Figtree, system-ui, sans-serif';
    c.textAlign = 'center';
    for (const x of [112, 336]) c.fillText('JAMU', x, 64);
  }), '#f0dfb4', 0.85);
  m.side = DoubleSide;
  return m;
};

/** How a thing lies: turned by so much, rad, so that its long side is across. */
export const LYING: Partial<Record<ItemKind, number>> = { magnifier: Math.PI / 2, glove: Math.PI / 2, mirror: Math.PI / 2 };

/** Each thing of the normal match as it lies or stands on the table, its foot at the origin. What is done with it knows their parts, in this order. The other twelve: items12.ts; all of them: made.ts. */
/** Its handle: how thick, and where the hand has it, m over the table. */
export const BELL = { r: 0.0088, grip: 0.082 } as const;
/** A hand bell of brass, standing on its mouth. */
export const BELL_MADE = {
  bell: copies(() => group(dyed([
    solid(lathe([[0.0355, 0.004], [0.0405, 0], [0.0395, 0.006], [0.0325, 0.016], [0.0285, 0.03], [0.0245, 0.042], [0.013, 0.05], [0, 0.0515]], 26), BRASS),
    solid(new TorusGeometry(0.0305, 0.0014, 6, 26), paint('#a8741f'), [0, 0.0235, 0], FLAT), solid(new CylinderGeometry(0.0065, 0.009, 0.008, 14), BRASS, [0, 0.054, 0]),
    solid(new CylinderGeometry(BELL.r, 0.0068, 0.046, 14), WOOD, [0, 0.081, 0]), solid(new SphereGeometry(0.0108, 14, 10), WOOD, [0, 0.106, 0]),
  ], 0.32, 0.55))),
} satisfies Partial<Record<ItemKind, () => Group>>;
export const NINE_MADE = {
  // The handle towards +z. [0] frame and handle, [1] the glass
  magnifier: copies(() => group(
    dyed([solid(new TorusGeometry(0.036, 0.007, 10, 28), BRASS, [0, 0.0101, -0.026], FLAT), solid(new CylinderGeometry(0.008, 0.01, 0.06, 12), WOOD, [0, 0.0101, 0.039], FLAT)], 0.35, 0.35),
    solid(new CircleGeometry(0.034, 24), clear('#bfe6ff', 0.45), [0, 0.0101, -0.026], [-Math.PI / 2, 0, 0]),
  )),
  // [0] the tea, whose foot is at 0.005, [1] what floats in it, [2] the glass
  tea: copies(() => {
    const ice = paint('#eaf6ff');
    const float = dyed([
      solid(new BoxGeometry(0.018, 0.018, 0.018), ice, [-0.009, 0.078, 0.004], [0.4, 0.5, 0.2]), solid(new BoxGeometry(0.016, 0.016, 0.016), ice, [0.01, 0.077, -0.006], [0.2, 1.1, 0.5]),
      solid(new CylinderGeometry(0.013, 0.013, 0.003, 18), paint('#f2d23c'), [0.004, 0.084, 0.013], [0.9, 0, 0.2]),
    ], 0.3);
    const glass = clear('#dff1ff', 0.36);
    return group(
      solid(new CylinderGeometry(0.0275, 0.0225, 0.075, 22), new MeshStandardMaterial({ color: '#c4600f', emissive: '#7a3206', roughness: 0.25, transparent: true, opacity: 0.9 }), [0, 0.0425, 0]), float,
      alike(solid(new CylinderGeometry(0.0305, 0.0245, 0.095, 26, 1, true), glass, [0, 0.0475, 0]), solid(new TorusGeometry(0.0303, 0.0014, 6, 30), glass, [0, 0.095, 0], FLAT), solid(new CylinderGeometry(0.0245, 0.0235, 0.005, 24), glass, [0, 0.0025, 0])),
    );
  }),
  // A box half open: its strip for striking is on top, towards +z.
  matches: copies(() => group(dyed([
    solid(new BoxGeometry(0.075, 0.022, 0.048), paint('#e8a91f'), [-0.0115, 0.011, 0]), solid(new BoxGeometry(0.05, 0.0008, 0.022), RED, [-0.0155, 0.0223, -0.009]),
    solid(new BoxGeometry(0.0755, 0.001, 0.013), paint('#3b1f18'), [-0.0115, 0.0224, 0.0145]), solid(new BoxGeometry(0.03, 0.016, 0.042), paint('#f3dfb4'), [0.0335, 0.01, 0]),
    ...[-2, -1, 0, 1, 2].flatMap((i) => [solid(new BoxGeometry(0.02, 0.003, 0.003), STRAW, [0.0335, 0.0195, i * 0.0072]), solid(new SphereGeometry(0.0042, 8, 6), RED, [0.0445, 0.0198, i * 0.0072])]),
  ], 0.75))),
  // A hacksaw, lying down: its teeth are towards +z, its handle at +x.
  saw: copies(() => {
    const bar = new MeshStandardMaterial({ color: '#d8452f', emissive: '#7a1a0c', roughness: 0.45 });
    const [from, long, n] = [-0.066, 0.106, 26];
    const teeth = new Shape().moveTo(from, 0.006);
    for (let i = 0; i < n; i++) {
      const x = from + (i / n) * long;
      teeth.lineTo(x, 0.0135);
      teeth.lineTo(x + long / n, 0.0108);
    }
    teeth.lineTo(from + long, 0.006);
    return group(
      solid(new ExtrudeGeometry(teeth, { depth: 0.0011, bevelEnabled: false }).rotateX(Math.PI / 2), paint('#dfe6f0', 0.25, 0.7), [0, 0.0085, 0]),
      alike(
        solid(new BoxGeometry(0.121, 0.006, 0.0065), bar, [-0.0105, 0.008, -0.031]), ...[-0.068, 0.0425].map((x) => solid(new BoxGeometry(0.0065, 0.006, 0.042), bar, [x, 0.008, -0.0115])),
        ...[-0.026, 0.008].map((z) => solid(new BoxGeometry(0.02, 0.0062, 0.006), bar, [0.051, 0.008, z])),
      ),
      solid(new CapsuleGeometry(0.0076, 0.044, 6, 14), WOOD, [0.06, 0.008, -0.004], FLAT),
    );
  }),
  cuffs: copies(cuffs),
  coin: copies(() => group(dyed([solid(new CylinderGeometry(0.032, 0.032, 0.007, 28), BRASS, [0, 0.0043, 0]), solid(new CylinderGeometry(0.009, 0.009, 0.0085, 4), paint('#1b1430'), [0, 0.0043, 0])], 0.3, 0.6))),
  // [0] its edge, [1] its back, which is up, [2] its face
  card: copies(() => group(
    solid(new BoxGeometry(0.062, 0.0018, 0.092), paint('#efe2c0', 0.8), [0, 0.0012, 0]),
    solid(new PlaneGeometry(0.06, 0.09), cardBack(), [0, 0.0022, 0], [-Math.PI / 2, 0, 0]),
    solid(new PlaneGeometry(0.06, 0.09), paint('#f3e7c6', 0.8), [0, 0.0002, 0], [Math.PI / 2, 0, 0]),
  )),
  // Its palm up, the fingers towards -z. [0] cotton, [1] what sticks
  glove: copies(() => {
    const [cotton, hem, line] = [paint('#e9e2d0'), paint('#d9a02c'), paint('#2f7a4a')];
    const part = (g: BufferGeometry, m: Material, at: [number, number, number], turn: [number, number, number] = [0, 0, 0], high = 1): Mesh => {
      const o = solid(g, m, at, turn);
      o.scale.y = high;
      return o;
    };
    const all = [
      dyed([
        part(new SphereGeometry(0.036, 20, 14), cotton, [0, 0.0108, 0.004], [0, 0, 0], 0.3), part(new CylinderGeometry(0.03, 0.033, 0.034, 20), cotton, [0, 0.0108, 0.036], FLAT),
        ...[-0.0265, -0.009, 0.0085, 0.0255].map((x, i) => solid(new CapsuleGeometry(0.0087, [0.024, 0.032, 0.031, 0.022][i]!, 5, 12), cotton, [x, 0.0095, -0.04 + [0.004, 0, 0.001, 0.007][i]!], [Math.PI / 2, 0, -x * 5])),
        solid(new CapsuleGeometry(0.0092, 0.024, 5, 12), cotton, [-0.0365, 0.0098, 0.002], [Math.PI / 2, 0, 0.75]),
        part(new CylinderGeometry(0.0335, 0.0335, 0.006, 20), hem, [0, 0.0108, 0.053], FLAT), part(new CylinderGeometry(0.0332, 0.0332, 0.003, 20), line, [0, 0.0108, 0.046], FLAT),
      ].map((o) => { // flat, as it lies
        o.updateMatrix();
        const g = o.geometry.clone().applyMatrix4(o.matrix);
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.015) p.setY(i, 0.0108 + (p.getY(i) - 0.0108) * 0.32);
        g.computeVertexNormals();
        return solid(g, o.material as Material);
      }), 0.95),
      dyed([
        part(new SphereGeometry(0.022, 18, 12), hem, [0, 0.0185, 0.002], [0, 0, 0], 0.2),
        ...[-0.0265, -0.009, 0.0085, 0.0255].map((x) => part(new SphereGeometry(0.0062, 10, 8), hem, [x * 1.12, 0.0172, -0.05], [0, 0, 0], 0.35)),
      ], 0.08),
    ];
    for (const o of all) o.geometry.translate(0.009, 0, -0.004); // its middle is the origin
    return group(...all);
  }),
  // [0] the bottle, [1] its label, [2] its cork
  remedy: copies(() => {
    const brown = paint('#6e3410', 0.22);
    return group(
      solid(lathe([[0, 0], [0.024, 0], [0.0265, 0.004], [0.0265, 0.062], [0.022, 0.074], [0.0105, 0.088], [0.0098, 0.106], [0.0122, 0.107], [0.0122, 0.112], [0, 0.112]], 24), brown),
      solid(new CylinderGeometry(0.0269, 0.0269, 0.036, 26, 1, true), jamuLabel(), [0, 0.034, 0], [0, -Math.PI / 2, 0]),
      solid(new CylinderGeometry(CORK.r, 0.0082, CORK.half * 2, 14), LIGHT_WOOD, [0, CORK.y, 0]),
    );
  }),
} as const satisfies Partial<Record<ItemKind, () => Group>>;
