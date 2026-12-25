import {
  BackSide, BoxGeometry, CatmullRomCurve3, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry, TubeGeometry, Vector3,
  type BufferGeometry, type CanvasTexture, type InstancedMesh,
} from 'three';
import { createRng, type Rng } from '../rng.ts';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, surface, type Instance } from './kit.ts';
import { TEAM_COLORS } from './player.ts';
import { Stands } from './stands.ts';
import { sunLight } from './sun.ts';

export interface ComplexOptions {
  /** In a hall with a glass wall, or in the open air. */
  indoor: boolean;
  /** Distance from the court's centre to the boards behind the far baseline, and to those at the sides, m. */
  boardZ: number;
  boardX: number;
  rows: number;
  /** Repeated along the boards. */
  words: string;
  /** Where the benches stand, m from the court's centre line. */
  benchX: number;
  /** Half the size of the area around the court that gets shadows, m. */
  shadow: { x: number; z: number };
}

const FLOOR = '#dfe5e8';
const WHITE = '#f4f6f8';
const LEAVES = ['#3fa069', '#57b872', '#2f8b61'] as const;
const TOWERS = ['#9cc4dc', '#aed0e2', '#8bb6d2', '#c0dce8'] as const;
/** The far haze: things fade into it, and it is behind everything. */
export const COMPLEX_SKY = { background: '#bfe3f0', fogNear: 60, fogFar: 170 } as const;

/** The arches: how high, how thick, how many and how far apart, m. */
const ARCHES = { indoor: { top: 10.5, r: 0.24, n: 6, step: 4.6 }, open: { top: 17, r: 0.36, n: 5, step: 9 } } as const;
/** Banners: height of their middle, and distance between them, m. Outdoors they hang on poles. */
const BANNERS = { indoor: { y: 6.3, step: 2.6, first: 3.2 }, open: { y: 6.7, step: 4.4, first: 5.4 } } as const;

/** A bright, modern sports complex by the water, around a court whose centre is the origin. Both games are played in it. */
export function buildComplex(o: ComplexOptions): { group: Group; stands: Stands } {
  const group = new Group();
  const rng = createRng(5);
  group.add(new HemisphereLight('#f2f8ff', '#cfd8dd', 2), sunLight('#fff4e0', 2.7, [9, 16, 7], o.shadow));

  const tiles = repeat(canvasTexture(256, 256, (g) => {
    g.fillStyle = FLOOR;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(80,100,120,0.13)';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 256, 256);
  }), 30, 30);
  group.add(floorPlane(120, 120, surface(tiles, FLOOR, 0.5), 0));

  const stands = new Stands({ boardZ: o.boardZ, boardX: o.boardX, rows: o.rows, stand: '#c3ccd6', seat: '#a9b6c6', board: '#e2462f', words: o.words });
  group.add(stands.group);

  addView(group, stands.backZ, rng);
  addTrees(group, stands.backZ, o.rows, rng);
  addArches(group, stands, o.indoor);
  addBanners(group, stands.backZ, o.indoor);
  addBenches(group, o.benchX);
  return { group, stands };
}

/** The colours of the sky from straight up (0) past the horizon (0.5) to straight down (1). */
export type SkyColors = readonly (readonly [number, string])[];
export const DAY_SKY: SkyColors = [[0, '#2c86e0'], [0.36, '#7cc3f2'], [0.5, '#d7f0f6'], [1, '#8fc7cf']];

export const skyTexture = (colors: SkyColors): CanvasTexture | null => canvasTexture(4, 256, (g) => {
  const fade = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of colors) fade.addColorStop(at, color);
  g.fillStyle = fade;
  g.fillRect(0, 0, 4, 256);
});

/** What is far away. No light falls on it, so it is painted for another time of day. */
export interface FarView { dome: Mesh<BufferGeometry, MeshBasicMaterial>; towers: InstancedMesh<BufferGeometry, MeshBasicMaterial>; water: Mesh<BufferGeometry, MeshBasicMaterial> }

/** Sky, towers and water beyond the far end. */
export function addView(group: Group, backZ: number, rng: Rng): FarView {
  const map = skyTexture(DAY_SKY);
  const far = { fog: false } as const;
  const dome = new Mesh(new SphereGeometry(95, 24, 16), new MeshBasicMaterial({ ...(map ? { map } : { color: '#7cc3f2' }), ...far, side: BackSide, depthWrite: false }));
  group.add(dome);

  const towers: Instance[] = Array.from({ length: 46 }, (_, i) => {
    const h = 6 + rng() ** 2 * 22;
    const w = 3 + rng() * 4;
    return { x: -80 + i * 3.6 + rng() * 2, y: h / 2 - 1, z: backZ - 40 - rng() * 14, scale: [w, h, w], color: TOWERS[i % TOWERS.length]! };
  });
  const skyline = instances(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#ffffff', ...far }), towers) as FarView['towers'];
  group.add(skyline);

  const water = new Mesh(new PlaneGeometry(200, 34), new MeshBasicMaterial({ color: '#4fb3cf', ...far }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.05, backZ - 24);
  group.add(water);
  return { dome, towers: skyline, water };
}

export function addTrees(group: Group, backZ: number, rows: number, rng: Rng): void {
  const crowns: Instance[] = [];
  const trunks: Instance[] = [];
  for (let i = 0; i < 26; i++) {
    const x = -44 + i * 3.6 + rng();
    const z = backZ - 5.5 - rng() * 2.5;
    const h = 3.1 + rng() * 1.4 + rows * 0.35;
    crowns.push({ x, y: h, z, scale: [1, 1.1, 1], color: LEAVES[i % LEAVES.length]! });
    trunks.push({ x, y: h / 2, z, scale: [0.28, h, 0.28] });
  }
  group.add(instances(new SphereGeometry(1.7, 12, 9), matte('#ffffff'), crowns), instances(new BoxGeometry(1, 1, 1), matte('#8a6a50'), trunks));
}

/** White arches over the court; indoors with a glass wall under the last one, walls at the sides and lights between them. */
function addArches(group: Group, { backZ, sideX }: Stands, indoor: boolean): void {
  const { top, r, n, step } = indoor ? ARCHES.indoor : ARCHES.open;
  const wide = sideX + 2.2;
  const first = backZ - 1.2;
  const white = matte(WHITE, 0.5);
  const half: [number, number][] = [[1, 0], [0.99, 0.45], [0.72, 0.86]];
  const curve = new CatmullRomCurve3([...half.map(([x, y]) => [-x, y] as const), [0, 1] as const, ...half.toReversed()].map(([x, y]) => new Vector3(x * wide, y * top, 0)));
  group.add(instances(new TubeGeometry(curve, 44, r, 8), white, Array.from({ length: n }, (_, i) => ({ x: 0, y: 0, z: first + i * step }))));
  if (!indoor) return;

  const bars: Instance[] = [];
  for (let i = -8; i <= 8; i++) {
    const h = top * Math.sqrt(Math.max(0.08, 1 - (Math.abs(i) / 8.6) ** 3));
    bars.push({ x: (i / 8) * wide * 0.98, y: h / 2, z: first, scale: [0.09, h, 0.09] });
  }
  for (const y of [0.34, 0.62]) bars.push({ x: 0, y: top * y, z: first, scale: [wide * 2, 0.09, 0.09] });
  group.add(instances(new BoxGeometry(1, 1, 1), white, bars));
  // Tinted, so that a white shuttle stands out against it.
  const glass = new Mesh(new PlaneGeometry(wide * 2, top), new MeshBasicMaterial({ color: '#2c6f9e', transparent: true, opacity: 0.34, depthWrite: false }));
  glass.position.set(0, top / 2, first - 0.05);
  group.add(glass);

  const wallH = top * 0.62;
  const panes = repeat(canvasTexture(256, 256, drawPanes), 10, 1);
  const side = surface(panes, '#dfe6ec', 0.8);
  for (const s of [-1, 1]) group.add(boxMesh(0.3, wallH, 44, side, s * (wide + 0.75), wallH / 2, -4));

  const lights: Instance[] = [];
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) lights.push({ x: s * 3.4, y: top - 1.1, z: backZ + 1 + i * step, scale: [3.6, 0.08, 0.35] });
  group.add(instances(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), lights));
}

/** One length of side wall: white, with a tall window. */
function drawPanes(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#e8edf1';
  g.fillRect(0, 0, 256, 256);
  const sky = g.createLinearGradient(0, 24, 0, 170);
  sky.addColorStop(0, '#7fb9dc');
  sky.addColorStop(1, '#b9dbe8');
  g.fillStyle = sky;
  g.fillRect(22, 24, 212, 146);
}

/** Banners in the two teams' colours with a racket on them. */
function addBanners(group: Group, backZ: number, indoor: boolean): void {
  const { y, step, first } = indoor ? BANNERS.indoor : BANNERS.open;
  const z = backZ - 0.8;
  TEAM_COLORS.forEach((color, team) => {
    const map = canvasTexture(128, 256, (g) => {
      g.fillStyle = color;
      g.fillRect(0, 0, 128, 256);
      g.strokeStyle = g.fillStyle = 'rgba(255,255,255,0.92)';
      g.lineWidth = 9;
      g.beginPath();
      g.ellipse(64, 104, 30, 38, 0, 0, Math.PI * 2);
      g.stroke();
      g.fillRect(57, 144, 14, 62);
    });
    // The outer two on each side are one team's, the middle one the other's.
    const at = [0, 1, 2].filter((i) => i % 2 === (team === 0 ? 1 : 0));
    const items = at.flatMap((i) => [-1, 1].map((s): Instance => ({ x: s * (first + i * step), y, z })));
    group.add(instances(new PlaneGeometry(1.3, 2.6), new MeshBasicMaterial(map ? { map } : { color }), items));
    if (indoor) return;
    group.add(instances(new BoxGeometry(1, 1, 1), matte(WHITE, 0.5), items.map((b) => ({ x: b.x, y: 4.1, z: z - 0.08, scale: [0.12, 8.2, 0.12] }))));
  });
}

/** A bench and a planter on each side of the court. */
function addBenches(group: Group, x: number): void {
  const both = (y: number, z: number, scale: [number, number, number]): Instance[] => [-1, 1].map((s) => ({ x: s * x, y, z, scale }));
  const solid = (o: InstancedMesh): InstancedMesh => Object.assign(o, { castShadow: true, receiveShadow: true });
  group.add(
    solid(instances(new BoxGeometry(1, 1, 1), matte(WHITE, 0.5), [...both(0.21, -2.6, [0.45, 0.42, 2.4]), ...both(0.25, -5.4, [0.7, 0.5, 0.7])])),
    solid(instances(new BoxGeometry(1, 1, 1), matte('#51617a', 0.7), both(0.45, -2.6, [0.5, 0.07, 2.5]))),
    solid(instances(new SphereGeometry(0.55, 12, 9), matte('#46a86c'), both(0.85, -5.4, [1, 1, 1]))),
  );
}
