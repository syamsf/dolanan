import { DoubleSide, Mesh, SphereGeometry, type Group, type MeshStandardMaterial, type Vector3 } from 'three';
import { canvasTexture, surface } from '../../../core/render/kit.ts';
import { MASKS, type MaskId } from '../rules.ts';
import { copies, group, paint, solid } from './things.ts';

/** The mask is a piece of a ball round the middle of the skull, which is so far above the head's joint. Nothing of the head comes out of it. m, rad */
export const SKULL = { y: 0.165, z: -0.004 } as const;
export const SHELL = { r: 0.23, wide: 1.9, from: 0.95, high: 1.47 } as const;
const PX = 512 / SHELL.wide;
const SIZE = { w: 512, h: Math.round(SHELL.high * PX) } as const;
/** Where his own eyes and mouth are seen through it from the seat, which is higher than he is, px: that is how one reads him. */
const EYE = { x: 76, y: 157, rx: 45, ry: 44 } as const;
const MOUTH = { y: 278, rx: 64, ry: 40 } as const;
const MID = SIZE.w / 2;
/** How far a point of the mask, from the middle of the skull, is from the middle of the nearest hole: 1 is its rim. */
export function holeAt(p: Vector3): number {
  const x = Math.abs(Math.atan2(p.x, -p.z)) * PX;
  const y = (Math.acos(p.y / p.length()) - SHELL.from) * PX;
  return Math.min(Math.hypot((x - EYE.x) / EYE.rx, (y - EYE.y) / EYE.ry), Math.hypot(x / MOUTH.rx, (y - MOUTH.y) / MOUTH.ry));
}

type Pen = CanvasRenderingContext2D;
interface Paint { base: string; dark: string; bright: string; draw(g: Pen, both: (f: () => void) => void): void; under?(g: Pen): void; /** Across the holes. */ over?(g: Pen, both: (f: () => void) => void): void }
const line = (g: Pen, wide: number, color: string, f: () => void): void => {
  g.strokeStyle = color;
  g.lineWidth = wide;
  g.beginPath();
  f();
  g.stroke();
};
const blot = (g: Pen, color: string, f: () => void): void => {
  g.fillStyle = color;
  g.beginPath();
  f();
  g.fill();
};
const curl = (g: Pen, x: number, y: number, r: number, from = 0): void => { for (let i = 0; i < 40; i++) { const a = from + i * 0.28; const s = r * (1 - i / 44); g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * s, y + Math.sin(a) * s); } };

const PAINTS: Record<MaskId, Paint> = {
  // Green, long curled brows, and a grin.
  fingers: { base: '#3fa06a', dark: '#12351f', bright: '#ffe08a', draw(g, both) {
    both(() => {
      line(g, 18, this.dark, () => { g.moveTo(120, 112); g.quadraticCurveTo(170, 68, 232, 112); });
      line(g, 8, this.bright, () => curl(g, 84, 268, 48));
      for (const k of [0, 1, 2]) line(g, 9, this.dark, () => { g.moveTo(26 + k * 19, 130 + k * 6); g.quadraticCurveTo(44 + k * 17, 180, 36 + k * 20, 214); });
    });
  }, over: (g, both) => both(() => blot(g, '#fff8e6', () => { g.moveTo(196, 304); g.lineTo(218, 316); g.lineTo(203, 272); })) },
  // Red, with lightning over the eyes and bared teeth.
  thunder: { base: '#d8402f', dark: '#3b0b0b', bright: '#ffd23a', draw(g, both) {
    both(() => {
      line(g, 22, this.dark, () => { g.moveTo(100, 78); g.lineTo(232, 122); });
      blot(g, this.bright, () => { for (const [i, [x, y]] of [[60, 196], [104, 236], [84, 242], [122, 300], [56, 250], [78, 244], [40, 210]].entries()) g[i ? 'lineTo' : 'moveTo'](x!, y!); });
    });
  }, over: (g, both) => both(() => { for (const [x, y] of [[214, 246], [234, 239], [252, 237]] as const) blot(g, '#fff8e6', () => g.rect(x - 8, y, 16, 14)); }) },
  // Pale, with clouds that drift over it.
  fog: { base: '#dfe3ee', dark: '#4a4d6b', bright: '#8fa6d8', draw(g, both) {
    for (const [x, y, w] of [[90, 70, 150], [300, 96, 170], [30, 232, 110], [372, 218, 120], [70, 352, 130], [330, 350, 140]] as const) {
      line(g, 12, this.bright, () => { g.moveTo(x, y); g.bezierCurveTo(x + w * 0.3, y - 22, x + w * 0.6, y + 22, x + w, y); });
      line(g, 7, '#ffffff', () => { g.moveTo(x + 14, y + 16); g.bezierCurveTo(x + w * 0.35, y - 4, x + w * 0.6, y + 36, x + w - 10, y + 16); });
    }
    both(() => line(g, 11, this.dark, () => { g.moveTo(126, 104); g.quadraticCurveTo(176, 92, 226, 112); }));
  } },
  // Blue, and it blows.
  wind: { base: '#57a9c9', dark: '#123a52', bright: '#e9fbff', draw(g, both) {
    both(() => {
      line(g, 13, this.dark, () => { g.moveTo(118, 108); g.quadraticCurveTo(168, 68, 224, 94); });
      line(g, 8, this.bright, () => curl(g, 60, 130, 40, 2));
      line(g, 7, this.bright, () => { g.moveTo(150, 372); g.quadraticCurveTo(96, 396, 34, 356); });
    });
  }, under: (g) => { for (const r of [20, 34]) line(g, 6, '#e9fbff', () => g.ellipse(MID, MOUTH.y, MOUTH.rx + r - 6, MOUTH.ry + r - 8, 0, 0.25 * Math.PI, 0.75 * Math.PI)); } },
  // Orange, its eyes wide open, and a sand glass on the brow.
  haste: { base: '#ef8a2c', dark: '#4a1d08', bright: '#fff1c9', draw(g, both) {
    both(() => {
      blot(g, this.bright, () => g.ellipse(MID - EYE.x, EYE.y, EYE.rx + 24, EYE.ry + 24, 0, 0, 7));
      for (let i = 0; i < 9; i++) { const a = Math.PI * (0.62 + i * 0.13); line(g, 7, this.dark, () => { g.moveTo(MID - EYE.x + Math.cos(a) * 80, EYE.y + Math.sin(a) * 84); g.lineTo(MID - EYE.x + Math.cos(a) * 100, EYE.y + Math.sin(a) * 104); }); }
      for (const k of [0, 1, 2]) line(g, 8, this.dark, () => { g.moveTo(40, 292 + k * 26); g.lineTo(128 - k * 14, 286 + k * 26); });
    });
    blot(g, this.dark, () => { g.moveTo(222, 22); g.lineTo(290, 22); g.lineTo(262, 66); g.lineTo(290, 110); g.lineTo(222, 110); g.lineTo(250, 66); });
    blot(g, this.bright, () => { g.moveTo(234, 32); g.lineTo(278, 32); g.lineTo(256, 62); });
  } },
  // Purple, and it has something to say.
  word: { base: '#8a4fc0', dark: '#2a0f44', bright: '#ffc857', draw(g, both) {
    both(() => {
      line(g, 15, this.dark, () => { g.moveTo(112, 104); g.quadraticCurveTo(172, 70, 230, 116); });
      for (const [a, r] of [[-0.55, 74], [0, 88], [0.55, 74]] as const) line(g, 11, this.bright, () => { g.moveTo(MID - Math.cos(a) * 98, MOUTH.y + Math.sin(a) * 84); g.lineTo(MID - Math.cos(a) * (98 + r), MOUTH.y + Math.sin(a) * (84 + r * 0.8)); });
    });
  }, under: (g) => blot(g, '#e4513f', () => g.ellipse(MID, MOUTH.y, MOUTH.rx + 24, MOUTH.ry + 22, 0, 0, 7)) },
  // Dark, with a band of cloth over the mouth, that is only slit.
  quiet: { base: '#566079', dark: '#161a29', bright: '#c9b27a', draw(g, both) {
    both(() => line(g, 11, this.dark, () => { g.moveTo(122, 100); g.lineTo(228, 100); }));
  }, under: (g) => {
    blot(g, '#7a1f33', () => g.rect(0, 212, SIZE.w, 126));
    for (let x = -10; x < SIZE.w; x += 44) for (const y of [230, 320]) line(g, 5, '#d9a441', () => { g.moveTo(x, y); g.lineTo(x + 22, y - 11); g.lineTo(x + 44, y); });
    for (const y of [213, 337]) line(g, 7, '#d9a441', () => { g.moveTo(0, y); g.lineTo(SIZE.w, y); });
  } },
};

function painted(id: MaskId): MeshStandardMaterial {
  const p = PAINTS[id];
  const m = surface(canvasTexture(SIZE.w, SIZE.h, (g) => {
    const both = (f: () => void): void => {
      f();
      g.save();
      g.translate(SIZE.w, 0);
      g.scale(-1, 1);
      f();
      g.restore();
    };
    g.lineCap = g.lineJoin = 'round';
    g.fillStyle = p.base;
    g.fillRect(0, 0, SIZE.w, SIZE.h);
    p.under?.(g);
    p.draw(g, both);
    if (id !== 'haste') blot(g, p.bright, () => { g.moveTo(MID, 14); g.lineTo(MID + 26, 62); g.lineTo(MID, 110); g.lineTo(MID - 26, 62); });
    // The holes, with a rim; then a hem round it all.
    const holes: (() => void)[] = [
      () => g.ellipse(MID - EYE.x, EYE.y, EYE.rx, EYE.ry, 0, 0, 7), () => g.ellipse(MID + EYE.x, EYE.y, EYE.rx, EYE.ry, 0, 0, 7),
      () => (id === 'quiet' ? g.roundRect(MID - MOUTH.rx, MOUTH.y - 40, 2 * MOUTH.rx, 72, 20) : g.ellipse(MID, MOUTH.y, MOUTH.rx, MOUTH.ry, 0, 0, 7)),
    ];
    for (const h of holes) line(g, 14, p.dark, h);
    line(g, 16, p.dark, () => g.rect(0, 0, SIZE.w, SIZE.h));
    g.globalCompositeOperation = 'destination-out';
    for (const h of holes) blot(g, '#000000', h);
    g.globalCompositeOperation = 'source-over';
    p.over?.(g, both);
  }), p.base, 0.35);
  m.side = DoubleSide;
  m.alphaTest = 0.5;
  return m;
}

const ball = new SphereGeometry(SHELL.r, 40, 28, Math.PI * 1.5 - SHELL.wide / 2, SHELL.wide, SHELL.from, SHELL.high);
/** So far out of the ball, to the side and down, that is a cheek full of wind, m. */
const CHEEK = { r: 0.044, side: 0.52, down: 0.33 } as const;
const makers = Object.fromEntries(MASKS.map((id) => [id, copies(() => {
  const plain = paint(PAINTS[id].base, 0.35);
  const o = group(new Mesh(ball, painted(id)), solid(new SphereGeometry(id === 'fingers' ? 0.029 : 0.025, 16, 12), plain, [0, -0.026, -SHELL.r - 0.006]));
  if (id === 'wind') for (const s of [-1, 1]) {
    const flat = Math.cos(CHEEK.down);
    o.add(solid(new SphereGeometry(CHEEK.r, 18, 14), plain, [s * Math.sin(CHEEK.side) * flat * SHELL.r, -Math.sin(CHEEK.down) * SHELL.r, -Math.cos(CHEEK.side) * flat * (SHELL.r - 0.012)]));
  }
  o.traverse((x) => { x.castShadow = false; }); // it would put his eyes in the dark
  o.name = `mask ${id}`;
  return o;
})])) as Record<MaskId, () => Group>;
/** For a head whose joint is the origin, once it is moved to SKULL. It looks along -z. */
export const mask = (id: MaskId): Group => makers[id]();
