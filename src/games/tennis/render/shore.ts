import { Group, HemisphereLight, PlaneGeometry, TorusGeometry } from 'three';
import type { Sky } from '../../../core/game.ts';
import { SailBoats } from '../../../core/render/boats.ts';
import { addView, COMPLEX_SKY } from '../../../core/render/complex.ts';
import { buildCourtside } from '../../../core/render/courtside.ts';
import type { Fans } from '../../../core/render/fans.ts';
import { FlagRow } from '../../../core/render/flags.ts';
import { Grove, type Plant } from '../../../core/render/grove.ts';
import { canvasTexture, floorPlane, instances, matte, repeat, speckle, surface } from '../../../core/render/kit.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { Sea } from '../../../core/render/sea.ts';
import { sunLight } from '../../../core/render/sun.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { createRng, type Rng } from '../../../core/rng.ts';
import { COURT } from '../court.ts';

export const SHORE_SKY: Sky = {
  ...COMPLEX_SKY,
  light: {
    up: '#5fa8f0', horizon: '#e9f3f6', down: '#b99468', strong: 0.36,
    glows: [{ way: [9, 16, 7], color: '#fff0d2', wide: 0.5, power: 3 }, { way: [-0.5, 0.4, -1], color: '#ffe9c8', wide: 0.6, power: 1.3 }],
  },
};

/** Hard hitting pushes players up to 23.3 m from the net: they need room before the boards, and a shadow. */
const DEEPEST = 24;
/** Redder than sand, and the leaves are bluer than grass: the ball is between them in colour. */
const FLOOR = '#b87455';
const LEAVES = ['#3f9c74', '#52ad84', '#2f8767'] as const;
/** The poles of the flags stand behind the seats at the sides. */
const POLES = { high: 6.2, z: [-23, -15.5, -8, -0.5] } as const;
/** How high the water is, and between which z the boats sail, m. */
const WATER = { y: -0.5, near: -46, far: -55, side: 58 } as const;
/** From the quay on, m: some of it below the painted water further out. */
const SEA = 44;
/** m/s, + = to the right. */
const BREEZE = 2.2;

/** A court by the water on a sunny day: hedges, trees and flags in the wind, and boats beyond them. The court's middle is the origin. */
export class Shore {
  readonly group = new Group();
  readonly fans: Fans;
  private readonly grove: Grove;
  private readonly flags: FlagRow;
  private readonly sea = new Sea(null, new PlaneGeometry(240, SEA));
  private readonly boats: SailBoats;
  private time = 0;

  constructor() {
    const rng = createRng(5);
    const side = buildCourtside({
      boardZ: DEEPEST + 0.5, boardX: COURT.doublesHalfWidth + 6, rows: { far: 3, side: 3 }, benchX: COURT.doublesHalfWidth + 3.4,
      words: 'DOLANAN TENNIS', board: '#1b4a80', ink: '#cfe0f5',
      seats: { step: '#d9c4b4', bench: '#ff8a5c', wall: '#e6d6cb' },
    });
    this.fans = side.fans;
    const { backZ, sideX } = side;
    this.group.add(
      new HemisphereLight('#f2f8ff', '#d9c3a0', 0.85), sunLight('#fff4e0', 2.7, [9, 16, 7], { x: 15, z: DEEPEST }), side.group,
      floorPlane(2 * sideX + 5, 70, surface(repeat(canvasTexture(512, 512, drawTiles), 12, 20), FLOOR, 0.85), -0.001, 0, backZ + 34),
      ...[-1, 1].map((s) => floorPlane(50, 90, matte('#7cc062', 1), -0.02, s * (sideX + 27), backZ + 40)),
      floorPlane(150, 7, matte('#7cc062', 1), -0.02, 0, backZ - 4),
      Object.assign(floorPlane(150, 1.6, matte('#efe4d2', 0.8), -0.01, 0, backZ - 7.6), { name: 'quay' }),
    );
    addView(this.group, backZ - 22, rng);
    this.sea.mesh.position.set(0, WATER.y, backZ - 8 - SEA / 2);
    this.boats = new SailBoats(rng, WATER);
    this.grove = new Grove({ ...plants(backZ, sideX, rng), leaves: LEAVES }, rng);
    const poles = POLES.z.flatMap((z, i) => [-1, 1].map((s) => ({ x: s * (sideX + 0.7), y: 0, z, kind: (i + Number(s > 0)) % 2 })));
    this.flags = new FlagRow(TEAM_COLORS.map((color, i) => ({ color, at: poles.filter((p) => p.kind === i) })), POLES.high);
    this.group.add(
      this.sea.mesh, this.boats.group, this.grove.group, this.flags.group,
      instances(new TorusGeometry(21, 0.34, 10, 56, Math.PI), matte('#f4f6f8', 0.5), [-1, -11].map((z) => ({ x: 0, y: -4, z: backZ + z }))),
    );
  }

  update(phase: string, dt: number): void {
    const moved = reducedMotion() ? 0 : dt; // the flags would wave: here they say nothing one has to know
    this.time += moved;
    const wind = BREEZE * (1 + 0.5 * Math.sin(this.time * 0.23) + 0.2 * Math.sin(this.time * 0.71));
    this.grove.update(wind, dt);
    this.flags.update(wind, moved);
    this.sea.update(dt);
    this.boats.update(dt);
    this.fans.update(phase, dt);
  }
}

/** Hedges round the seats, trees behind them, and between the trees gaps to see the water through. */
function plants(backZ: number, sideX: number, rng: Rng): { trees: Plant[]; bushes: Plant[] } {
  const [trees, bushes]: Plant[][] = [[], []];
  for (let x = -sideX - 2; x <= sideX + 2; x += 1.25) bushes!.push({ x, y: 0, z: backZ - 1.1 + rng() * 0.3, size: 1.35 + rng() * 0.25 });
  for (const s of [-1, 1]) {
    for (let z = backZ; z < 14; z += 1.4) bushes!.push({ x: s * (sideX + 2.2 + rng() * 0.3), y: 0, z, size: 1.35 + rng() * 0.3 });
    for (let z = backZ + 3; z < 16; z += 5.5) trees!.push({ x: s * (sideX + 5.5 + rng() * 3), y: 0, z: z + rng() * 2, size: 1 + rng() * 0.4 });
    // Two groups at the far end; between them, and beside them, the water.
    for (const x of [5.2, 8.6, 11.8, 19.5, 23, 27, 34, 38]) trees!.push({ x: s * (x + rng() * 1.6), y: 0, z: backZ - 3.4 - rng() * 2.4, size: 0.95 + rng() * 0.35 });
  }
  return { trees: trees!, bushes: bushes! };
}

/** Warm paving, each stone a little different. */
function drawTiles(g: CanvasRenderingContext2D): void {
  const rng = createRng(9);
  const stone = 128;
  g.fillStyle = FLOOR;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    g.fillStyle = `rgba(${rng() > 0.5 ? '255,214,190' : '120,55,35'},${(rng() * 0.14).toFixed(3)})`;
    g.fillRect(i * stone, k * stone, stone, stone);
  }
  g.strokeStyle = 'rgba(110,55,36,0.3)';
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) g.strokeRect(i * stone, k * stone, stone, stone);
  speckle(g, 512, 512, 5000, 0.08, rng);
}
