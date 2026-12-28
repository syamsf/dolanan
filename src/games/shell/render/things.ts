import {
  AdditiveBlending, BoxGeometry, CircleGeometry, CylinderGeometry, DoubleSide, FrontSide, BackSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Sprite, SpriteMaterial,
  TorusGeometry, Vector2, type BufferGeometry, type CanvasTexture, type Material, type Object3D, type Side,
} from 'three';
import { canvasTexture, EXACT, surface } from '../../../core/render/kit.ts';
import type { ShellKind } from '../rules.ts';
import type { CharmId } from '../charms.ts';

type At = readonly [number, number, number];

export const paint = (color: string, roughness = 0.6, metalness = 0): MeshStandardMaterial => new MeshStandardMaterial({ color, roughness, metalness });
export const WOOD = paint('#6b3a22', 0.55);
export const STEEL = paint('#5d6780', 0.32, 0.7);
export const BRASS = paint('#d9a441', 0.3, 0.8);
const [RED, BLUE, INK] = [paint('#d8352a', 0.5), paint('#2f6fd6', 0.5), paint('#150c1c', 0.5)];

/** A part of a thing: it throws a shadow and takes one. */
export function solid(shape: BufferGeometry, m: Material | Material[], [x, y, z]: At = [0, 0, 0], [rx, ry, rz]: At = [0, 0, 0]): Mesh {
  const o = new Mesh(shape, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.castShadow = o.receiveShadow = true;
  return o;
}
export const group = (...parts: Object3D[]): Group => new Group().add(...parts);
export const lathe = (outline: readonly (readonly [number, number])[], around: number): LatheGeometry => new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), around);
/** Made once; all others are copies that share its shapes and colours, so they may come and go in the middle of a match. */
export function copies(build: () => Group): () => Group {
  let first: Group | null = null;
  return () => (first ??= build()).clone();
}

let dot: CanvasTexture | null | undefined;
/** A soft round spot. */
export const softDot = (): CanvasTexture | null => dot ??= canvasTexture(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
});
/** Light in the air around something. */
export function glow(color: string, size: number, opacity: number): Sprite {
  const s = new Sprite(new SpriteMaterial({ map: softDot(), color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

const SHELL = { tube: 0.019, base: 0.0215 } as const;
/** How long and how thick a shell is that lies on the table: they are drawn larger there. */
export const SHELL_SIZE = 1.25;
const shells: Record<ShellKind | 'dark', () => Group> = {
  live: copies(() => shellOf(RED).add(solid(new CylinderGeometry(0.0197, 0.0197, 0.01, 18), BRASS, [0, 0.026, 0]))),
  blank: copies(() => shellOf(BLUE)),
  dark: copies(() => shellOf(INK)),
};
const shellOf = (tube: Material): Group => group(
  solid(new CylinderGeometry(SHELL.tube, SHELL.tube, 0.07, 18), tube, [0, 0.012, 0]),
  solid(new CylinderGeometry(0.0205, SHELL.base, 0.024, 18), BRASS, [0, -0.035, 0]),
);
/** Along y, its middle at the origin. A live one is red with a second ring of brass; in the dark nobody can tell. */
export const shell = (kind: ShellKind | 'dark'): Group => shells[kind]();

/** An orange drop with a yellow heart, so that it can be told from its glow. Its foot is the origin. */
export const flame = copies(() => {
  const drop = (r: number, h: number, color: string, side: Side): Mesh => new Mesh(
    lathe([[0, 0], [0.62, 0.1], [1, 0.3], [0.86, 0.52], [0.45, 0.78], [0.12, 0.96], [0, 1]].map(([x, y]) => [x! * r, y! * h]), 18),
    new MeshBasicMaterial({ color, side, ...EXACT }),
  );
  const heart = drop(0.0105, 0.042, '#ffe36b', FrontSide);
  heart.position.y = 0.003;
  const o = group(drop(0.019, 0.074, '#ff7a12', BackSide), heart);
  o.name = 'flame';
  return o;
});
const bowl = copies(() => group(
  solid(lathe([[0, 0], [0.027, 0], [0.024, 0.006], [0.013, 0.013], [0.013, 0.022], [0.031, 0.036], [0.034, 0.047], [0.03, 0.049], [0.024, 0.041], [0, 0.04]], 26), paint('#5a3440', 0.85)),
  solid(new CylinderGeometry(0.0022, 0.0028, 0.018, 7), paint('#0e0a12', 1), [0, 0.048, 0]),
));
const CLAY = { lit: ['#a85a34', '#5a1e04'], out: ['#3d3547', '#000000'] } as const;
/** A clay lamp: one that burns and one that is out must not look alike. `t`: a time that goes on, for the flame. */
export function lampBowl(): { o: Group; set(lit: boolean, t: number): void } {
  const o = bowl();
  const cup = o.children[0] as Mesh<BufferGeometry, MeshStandardMaterial>;
  const clay = cup.material = cup.material.clone();
  const [fire, light] = [flame(), glow('#ff8a2a', 0.12, 0.4)];
  fire.position.y = 0.05;
  light.position.y = 0.075;
  o.add(fire, light);
  return {
    o,
    set(lit, t) {
      const [color, warm] = CLAY[lit ? 'lit' : 'out'];
      clay.color.set(color);
      clay.emissive.set(warm);
      fire.visible = light.visible = lit;
      const high = 0.94 + 0.08 * Math.sin(t * 11) + 0.05 * Math.sin(t * 23);
      fire.scale.set(1, high, 1);
      fire.rotation.z = Math.sin(t * 5) * 0.06;
      light.scale.setScalar(0.12 * high);
    },
  };
}

/** A long match, and how far it is from its middle to its head. */
export const MATCH = { r: 0.0035, half: 0.075 } as const;
/** Along y, its head up, its middle at the origin. */
export const match = copies(() => {
  const o = group(solid(new CylinderGeometry(0.0034, 0.0034, 0.15, 7), paint('#ecd2a0')), solid(new SphereGeometry(0.007, 10, 8), RED, [0, MATCH.half, 0]));
  o.name = 'match';
  return o;
});

/** What Dalang shakes the shells in. */
export const cup = copies(() => group(
  solid(new CylinderGeometry(0.06, 0.05, 0.13, 26, 1, true), new MeshStandardMaterial({ color: '#c79a55', roughness: 0.7, side: DoubleSide }), [0, 0.065, 0]),
  solid(new CircleGeometry(0.05, 24), paint('#c79a55', 0.7), [0, 0.003, 0], [-Math.PI / 2, 0, 0]),
  ...([[0.03, 0.0535], [0.1, 0.0585]] as const).map(([y, r]) => solid(new TorusGeometry(r, 0.004, 8, 28), paint('#5a2d1a'), [0, y, 0], [Math.PI / 2, 0, 0])),
));

/** Dalang's hat of folded batik, for a head whose middle is the origin. */
export const blangkon = copies(() => {
  const cloth = surface(canvasTexture(512, 256, (c) => {
    c.fillStyle = '#2a1238';
    c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#d9a441';
    c.lineWidth = 3;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 20; x++) for (const r of [9, 2]) {
      c.beginPath();
      c.arc(x * 27 + (y % 2) * 13, y * 32 + 8, r, 0, 7);
      c.stroke();
    }
  }), '#3a2140', 0.8);
  return group(
    solid(new SphereGeometry(0.236, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), cloth, [0, 0.055, 0.012]),
    solid(new TorusGeometry(0.224, 0.03, 12, 44), cloth, [0, 0.06, 0.01], [Math.PI / 2 - 0.12, 0, 0]),
    solid(new SphereGeometry(0.066, 18, 12), cloth, [0, 0.07, 0.245]),
  );
});

/** Drawn on a small leather figure, 100 x 100. */
const DRAWN: Record<CharmId, string> = {
  kendang: 'M22 34h56l8 16-8 16H22l-8-16zM36 34l-6 32M64 34l6 32',
  kentongan: 'M38 12h24v70q-12 10-24 0zM47 28h6v38h-6z',
  kelereng: 'M34 66a15 15 0 1 1 .1 0M68 72a12 12 0 1 1 .1 0M58 36a11 11 0 1 1 .1 0',
  kerupuk: 'M50 14c18-6 34 10 30 28 10 18-8 40-28 36-22 8-40-10-34-30-8-20 14-38 32-34M40 40h4M60 36h4M54 58h4M36 58h4',
  angklung: 'M18 22h64M30 22v52M30 74h14V34M58 22v40h16V30M22 82h58',
  kunang: 'M50 40a13 13 0 1 1-.1 0M50 38L38 22M50 38l12-16M37 52L16 40M63 52l21-12M34 72l-12 10M66 72l12 10',
  payon: 'M10 52l40-32 40 32M22 48v36M78 48v36M22 62h56',
  gong: 'M50 20a30 30 0 1 1-.1 0M50 41a9 9 0 1 1-.1 0M20 12h60',
  celengan: 'M22 54q0-22 28-22 24 0 28 18l8 4v10l-9 4-5 14h-9l-2-8H42l-2 8h-9l-4-13q-5-5-5-15zM34 34l-6-12 16 8M44 26h16M70 48h.1M22 52q-10-2-8-12',
  batik: 'M18 18h64v64H18zM50 18l32 32-32 32-32-32zM50 36l14 14-14 14-14-14zM50 50h.1',
  keranjang: 'M18 46h64l-9 38H27zM28 46a22 30 0 0 1 44 0M23 60h54M26 72h48M42 46l3 38M58 46l-3 38',
  payung: 'M12 50q38-62 76 0zM50 14v64q0 10 10 8M32 50q18-30 36 0',
  korek: 'M46 86V44h8v42zM50 12q16 18 0 32-16-14 0-32',
  sisa: 'M28 16h44l-7 68H35zM33 66q8-6 17 0t16 0M58 56l14-48',
  cermin: 'M50 10a23 25 0 1 1-.1 0M50 60v28M42 88h16M40 34l12-12M42 46l20-20',
};
/** A charm on its thread; it hangs from the origin. */
export function charmTag(id: CharmId): Group {
  const map = canvasTexture(256, 300, (g) => {
    g.fillStyle = '#c8442f';
    g.fillRect(0, 0, 256, 300);
    g.strokeStyle = '#ffcf6a';
    g.lineWidth = 9;
    g.strokeRect(14, 14, 228, 272);
    g.setLineDash([3, 14]);
    g.lineWidth = 6;
    g.strokeRect(30, 30, 196, 240);
    g.setLineDash([]);
    g.translate(48, 62);
    g.scale(1.6, 1.6);
    g.lineJoin = g.lineCap = 'round';
    g.stroke(new Path2D(DRAWN[id]));
  });
  const leather = surface(map, '#c8442f', 0.6);
  leather.side = DoubleSide;
  if (map) {
    leather.emissive.set('#ffffff');
    leather.emissiveMap = map;
    leather.emissiveIntensity = 0.35;
  }
  return group(solid(new CylinderGeometry(0.0016, 0.0016, 0.04, 5), BRASS, [0, -0.02, 0]), solid(new BoxGeometry(0.062, 0.073, 0.004), leather, [0, -0.076, 0]));
}

/** What falls off a sawn gun, along y, its middle at the origin. */
export const barrelEnd = copies(() => group(solid(new CylinderGeometry(0.017, 0.017, 0.2, 18), STEEL), solid(new CylinderGeometry(0.021, 0.021, 0.03, 18), STEEL, [0, 0.09, 0])));

/** By the radius of a rod: how far closed a hand is that holds it, and how far the rod's middle is out of the palm and on along the fingers. Measured on the figure. */
const GRASP = [[0.004, 1, 0, 0], [0.012, 0.3, 0.006, 0.02], [0.0185, 0.12, 0.009, 0.025], [0.026, 0.1, 0.017, 0.025], [0.031, 0.1, 0.024, 0.025], [0.036, 0.1, 0.03, 0.025], [0.055, 0, 0.046, 0.025]] as const;
/** How a hand closes on a rod of radius `r`, and how far it then sits out of the palm and along the fingers. */
export function grasp(r: number): { grip: number; out: number; on: number } {
  let i = 1;
  while (i < GRASP.length - 1 && r > GRASP[i]![0]) i++;
  const [a, b] = [GRASP[i - 1]!, GRASP[i]!];
  const k = Math.min(1, Math.max(0, (r - a[0]) / (b[0] - a[0])));
  const at = (n: 1 | 2 | 3): number => a[n] + (b[n] - a[n]) * k;
  return { grip: at(1), out: at(2), on: at(3) };
}
