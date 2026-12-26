import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3,
} from 'three';
import type { Sky } from '../../../core/game.ts';
import { addView } from '../../../core/render/complex.ts';
import { buildCourtside } from '../../../core/render/courtside.ts';
import type { Fans } from '../../../core/render/fans.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { boxMesh, canvasTexture, floorPlane, instances, matte, repeat, surface, type Instance } from '../../../core/render/kit.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { boards } from '../../../core/render/wood.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import { BCOURT } from '../court.ts';

/** Daylight from the glass wall at the far end, and the warm light of the lamps on wood. */
export const HALL_SKY: Sky = {
  background: '#c9dbe0', fogNear: 45, fogFar: 150,
  light: {
    up: '#ffe6c4', horizon: '#e6eef0', down: '#b98a56', strong: 0.34,
    glows: [{ way: [0, 0.35, -1], color: '#cfe8ff', wide: 0.7, power: 2 }, { way: [-0.6, 1, 0.1], color: '#fff0d4', wide: 0.35, power: 2 }, { way: [0.6, 1, 0.1], color: '#fff0d4', wide: 0.35, power: 2 }],
  },
};

const WOOD = '#d39a5c';
const STEEL = '#33506b';
/** How high the roof is in the middle, m, and how its arches go from one side to the other: across and up, as parts of that. */
const TOP = 10.2;
const ARCH = [[-1, 0], [-0.985, 0.42], [-0.76, 0.8], [-0.4, 0.96], [0, 1], [0.4, 0.96], [0.76, 0.8], [0.985, 0.42], [1, 0]] as const;
/** From one arch to the next, m, and how many there are from the glass wall on. */
const STEP = 4.6;
const ARCHES = 7;
/** The lamps hang over the sides of the court: that far from the middle, further than a shuttle is hit from, and how high, m. */
export const LAMPS = { x: 6.2, y: 7.6 } as const;
/** m/s, in the garden. */
const BREEZE = 1.4;

/** A bright hall of wood with a garden behind its glass wall, around a court whose centre is the origin. */
export class Hall {
  readonly group = new Group();
  readonly fans: Fans;
  private readonly garden: Grove;
  private readonly pots: Grove;
  private time = 0;

  constructor() {
    const rng = createRng(5);
    const [boardZ, boardX] = [BCOURT.halfLength + 4, BCOURT.doublesHalfWidth + 4];
    const side = buildCourtside({
      boardZ, boardX, rows: { far: 4, side: 4 }, benchX: BCOURT.doublesHalfWidth + 2.3,
      words: 'DOLANAN BADMINTON', board: '#1d2c5e', ink: '#a9bdf0',
      seats: { step: '#a9764a', bench: '#3c62c4', wall: '#8d5f3a' },
    });
    this.fans = side.fans;
    const [backZ, wide] = [side.backZ - 1.6, side.sideX + 1.6];
    this.group.add(
      new HemisphereLight('#fff4e4', '#c89a68', 1.0), sunLight('#fff0d8', 2.3, [5, 16, 5], { x: 9.5, z: 11 }), side.group,
      floorPlane(2 * wide, 60, surface(repeat(boards('#cf9f68', '#855632', 36, 380), 3, 3), '#c49560', 0.36), 0, 0, backZ + 30),
    );
    this.addShell(backZ, wide);
    addGarden(this.group, backZ, rng);
    this.garden = new Grove(garden(backZ, rng), rng);
    // In the corners between the tribunes.
    const corners: Plant[] = [-1, 1].map((s) => ({ x: s * (boardX + 1.5), y: 0.55, z: -boardZ - 1.5, size: 1.25 }));
    this.pots = new Grove({ trees: [], bushes: corners }, rng);
    this.group.add(this.garden.group, this.pots.group, instances(new CylinderGeometry(0.55, 0.42, 0.7, 20), matte('#e8743a', 0.6), corners.map((c) => ({ ...c, y: 0.35 }))));
  }

  /** Arches, the roof on them, the glass wall, the side walls and the lamps. */
  private addShell(backZ: number, wide: number): void {
    const curve = new CatmullRomCurve3(ARCH.map(([x, y]) => new Vector3(x * wide, y * TOP, 0)));
    const named = <T extends Mesh>(name: string, o: T): T => Object.assign(o, { name });
    this.group.add(named('arches', instances(beam(curve, 0.26, 0.5), matte('#c58a4e', 0.6), Array.from({ length: ARCHES }, (_, i) => ({ x: 0, y: 0, z: backZ + i * STEP })))));
    const slats = repeat(boards('#b97f48', '#6d4020', 14, 900), 1, 6);
    this.group.add(named('roof', new Mesh(vault(curve, backZ, backZ + (ARCHES - 1) * STEP), Object.assign(surface(slats, '#ad7743', 0.8), { side: DoubleSide }))));

    // The glass is tinted, and its bars are dark, so that a white shuttle stands out against them.
    const glass = new Mesh(new PlaneGeometry(wide * 2, TOP), new MeshBasicMaterial({ color: '#1f5f8c', transparent: true, opacity: 0.42, depthWrite: false }));
    glass.position.set(0, TOP / 2, backZ - 0.1);
    const bars: Instance[] = [];
    const roof = curve.getSpacedPoints(80);
    const roofAt = (x: number): number => roof.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).y;
    const over = roofAt(LAMPS.x) + 0.1;
    for (let i = -5; i <= 5; i++) {
      const x = (i / 5.5) * wide;
      const high = roofAt(x);
      bars.push({ x, y: high / 2, z: backZ, scale: [0.08, high, 0.14] });
    }
    for (const y of [3.4, 6.6]) bars.push({ x: 0, y, z: backZ, scale: [wide * 1.96, 0.08, 0.14] });
    this.group.add(glass, instances(new BoxGeometry(1, 1, 1), matte(STEEL, 0.5), bars));

    const panes = repeat(canvasTexture(256, 256, drawPane), 9, 1);
    const wall = surface(panes, '#b98a5a', 0.8);
    for (const s of [-1, 1]) this.group.add(boxMesh(0.3, TOP * 0.62, 42, wall, s * (wide - 0.1), TOP * 0.31, backZ + 21));

    const lamps: Instance[] = Array.from({ length: 5 }, (_, i) => [-1, 1].map((s): Instance => ({ x: s * LAMPS.x, y: LAMPS.y, z: backZ + 2.3 + i * STEP, scale: [0.42, 0.1, 3.2] }))).flat();
    this.group.add(
      instances(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: '#fff3da', toneMapped: false }), lamps),
      instances(new BoxGeometry(1, 1, 1), matte(STEEL, 0.5), lamps.map((l) => ({ ...l, y: l.y + 0.11, scale: [0.56, 0.14, 3.3] }))),
      named('rods', instances(new BoxGeometry(1, 1, 1), matte(STEEL, 0.5), lamps.flatMap((l) => [-1.2, 1.2].map((dz): Instance => ({ x: l.x, y: (l.y + over) / 2, z: l.z + dz, scale: [0.03, over - l.y, 0.03] }))))),
    );
    TEAM_COLORS.forEach((color, team) => {
      const map = canvasTexture(128, 256, (g) => drawBanner(g, color));
      this.group.add(instances(new PlaneGeometry(1.3, 2.6), new MeshBasicMaterial(map ? { map } : { color }), [-1, 1].map((s) => ({ x: s * (7.6 + (s > 0 ? team : 1 - team) * 1.9), y: 5.4, z: backZ + 0.4 }))));
    });
  }

  update(phase: string, dt: number): void {
    this.time += dt;
    this.garden.update(BREEZE * (1 + 0.5 * Math.sin(this.time * 0.23)), dt);
    this.fans.update(phase, dt);
  }
}

/** The outside of a curve in the plane of x and y, `out` m from it. */
function outline(curve: CatmullRomCurve3, out: number, n = 56): Vector3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const way = curve.getTangentAt(i / n);
    return curve.getPointAt(i / n).add(new Vector3(-way.y, way.x, 0).multiplyScalar(out));
  });
}

/** A square beam bent along a curve, without its upper side, where the roof lies. */
function beam(curve: CatmullRomCurve3, wide: number, high: number): BufferGeometry {
  const [inner, outer] = [outline(curve, -high), outline(curve, 0)];
  const strips = [[inner, wide / 2, inner, -wide / 2], [outer, wide / 2, inner, wide / 2], [inner, -wide / 2, outer, -wide / 2]] as const;
  return sheet(strips.map(([a, za, b, zb]) => ({ a, za, b, zb })));
}

/** What lies on the arches from `from` to `to`. */
function vault(curve: CatmullRomCurve3, from: number, to: number): BufferGeometry {
  const line = outline(curve, 0);
  return sheet([{ a: line, za: from, b: line, zb: to }]);
}

/** Strips between the points of two lines, each at a z of its own. */
function sheet(strips: readonly { a: readonly Vector3[]; za: number; b: readonly Vector3[]; zb: number }[]): BufferGeometry {
  const [at, uv, index]: number[][] = [[], [], []];
  for (const { a, za, b, zb } of strips) {
    const first = at!.length / 3;
    a.forEach((p, i) => {
      at!.push(p.x, p.y, za, b[i]!.x, b[i]!.y, zb);
      uv!.push(0, i / (a.length - 1), 1, i / (a.length - 1));
      if (i) index!.push(...[0, 1, 2, 1, 3, 2].map((k) => first + 2 * (i - 1) + k));
    });
  }
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at!), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uv!), 2)).setIndex(index!);
  g.computeVertexNormals();
  return g;
}

/** One length of side wall: wood, with a tall window onto the garden. */
function drawPane(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#b98652';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(90,50,20,0.22)';
  for (let x = 0; x < 256; x += 16) g.fillRect(x, 0, 2, 256);
  g.fillStyle = STEEL;
  g.fillRect(26, 18, 204, 150);
  const out = g.createLinearGradient(0, 24, 0, 162);
  for (const [at, color] of [[0, '#6fa9cf'], [0.55, '#9cc7d8'], [0.62, '#4d8f5e'], [1, '#3c7a4f']] as const) out.addColorStop(at, color);
  g.fillStyle = out;
  for (const x of [32, 131]) g.fillRect(x, 24, 93, 138);
}

function drawBanner(g: CanvasRenderingContext2D, color: string): void {
  g.fillStyle = color;
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = g.fillStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 9;
  g.beginPath();
  g.ellipse(64, 104, 30, 38, 0, 0, Math.PI * 2);
  g.stroke();
  g.fillRect(57, 144, 14, 62);
}

/** Lawn, towers and water outside. */
function addGarden(group: Group, backZ: number, rng: Rng): void {
  group.add(floorPlane(90, 24, matte('#6fae58', 1), -0.02, 0, backZ - 12));
  addView(group, backZ - 14, rng);
}

/** Trees and bushes right behind the glass. */
function garden(backZ: number, rng: Rng): { trees: Plant[]; bushes: Plant[] } {
  const [trees, bushes]: Plant[][] = [[], []];
  for (let x = -21; x <= 21; x += 3.1) trees!.push({ x: x + rng() * 1.3, y: 0, z: backZ - 4.4 - rng() * 3, size: 1.25 + rng() * 0.45 });
  for (let x = -20; x <= 20; x += 2) bushes!.push({ x: x + rng(), y: 0, z: backZ - 2 - rng() * 0.8, size: 1.5 + rng() * 0.8 });
  return { trees: trees!, bushes: bushes! };
}
