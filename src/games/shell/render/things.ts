import {
  AdditiveBlending, BoxGeometry, CapsuleGeometry, CircleGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, FrontSide, BackSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Shape, SphereGeometry, Sprite, SpriteMaterial,
  TorusGeometry, Vector2, type BufferGeometry, type CanvasTexture, type Material, type Object3D, type Side,
} from 'three';
import { canvasTexture, EXACT, surface } from '../../../core/render/kit.ts';
import type { ShellKind } from '../rules.ts';
import type { CharmId } from '../score.ts';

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
function copies(build: () => Group): () => Group {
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

/** A hacksaw, lying down: its teeth are towards +z, its handle at +x. */
export const saw = copies(() => {
  const bar = new MeshStandardMaterial({ color: '#d8452f', emissive: '#7a1a0c', roughness: 0.45 });
  const [from, long, n] = [-0.066, 0.106, 26];
  const teeth = new Shape().moveTo(from, 0.006);
  for (let i = 0; i < n; i++) {
    const x = from + (i / n) * long;
    teeth.lineTo(x, 0.0135);
    teeth.lineTo(x + long / n, 0.0108);
  }
  teeth.lineTo(from + long, 0.006);
  const blade = new ExtrudeGeometry(teeth, { depth: 0.0011, bevelEnabled: false }).rotateX(Math.PI / 2);
  return group(
    solid(blade, paint('#dfe6f0', 0.25, 0.7), [0, 0.0085, 0]),
    solid(new BoxGeometry(0.121, 0.006, 0.0065), bar, [-0.0105, 0.008, -0.031]),
    ...[-0.068, 0.0425].map((x) => solid(new BoxGeometry(0.0065, 0.006, 0.042), bar, [x, 0.008, -0.0115])),
    solid(new CapsuleGeometry(0.0076, 0.044, 6, 14), WOOD, [0.06, 0.008, -0.004], [Math.PI / 2, 0, 0]),
    ...[-0.026, 0.008].map((z) => solid(new BoxGeometry(0.02, 0.0062, 0.006), bar, [0.051, 0.008, z])),
  );
});

/** An orange drop with a yellow heart, so that it can be told from its glow. Its foot is the origin. */
const flame = copies(() => {
  const drop = (r: number, h: number, color: string, side: Side): Mesh => new Mesh(
    lathe([[0, 0], [0.62, 0.1], [1, 0.3], [0.86, 0.52], [0.45, 0.78], [0.12, 0.96], [0, 1]].map(([x, y]) => [x! * r, y! * h]), 18),
    new MeshBasicMaterial({ color, side, ...EXACT }),
  );
  const heart = drop(0.0105, 0.042, '#ffe36b', FrontSide);
  heart.position.y = 0.003;
  return group(drop(0.019, 0.074, '#ff7a12', BackSide), heart);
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
