import { BoxGeometry, CylinderGeometry, Group, MeshStandardMaterial, type InstancedMesh } from 'three';
import { createRng } from '../rng.ts';
import type { Seat } from './crowd.ts';
import { Fans } from './fans.ts';
import { FONT, boxMesh, canvasTexture, drawIcon, instances, matte, type Instance } from './kit.ts';
import { TEAM_COLORS } from './player.ts';
import { tribune } from './tribune.ts';

export interface CourtsideOptions {
  /** From the court's middle to the boards behind the far baseline, and to those at the sides, m. */
  boardZ: number;
  boardX: number;
  /** Rows of seats at the far end and at the sides. */
  rows: { far: number; side: number };
  /** Repeated along the boards, each time after the logo; in the colour `ink` on `board`. */
  words: string;
  board: string;
  ink: string;
  seats: { step: string; bench: string; wall: string };
  /** Where the benches stand, m from the middle. */
  benchX: number;
}

const BOARD = { high: 0.85, thick: 0.12 } as const;
/** From the boards to the wall of the tribune behind them, m. */
const GAP = 0.45;
/** How much of the seats is taken. */
const FULL = 0.84;
/** Whoever sits further away than this part of the length is behind the ball now and then in the picture of a player, also at the sides. */
const FAR_SIDE = 0.45;

/** What both courts have round them: boards, people on three sides (the camera's side is open) and benches. */
export function buildCourtside(o: CourtsideOptions): { group: Group; fans: Fans; backZ: number; sideX: number } {
  const { boardZ, boardX, rows } = o;
  const group = new Group();
  const rng = createRng(7);
  const long = 2 * boardZ * 0.92;
  const midZ = -boardZ * 0.08;
  const stands = [
    tribune({ x: 0, y: 0, z: -boardZ - GAP, turn: 0 }, 2 * boardX - 0.4, rows.far, o.seats),
    ...[-1, 1].map((s) => tribune({ x: s * (boardX + GAP), y: 0, z: midZ, turn: (-s * Math.PI) / 2 }, long, rows.side, o.seats)),
  ];
  const seats: Seat[] = stands.flatMap((t) => t.seats).filter(() => rng() < FULL);
  const fans = new Fans(seats, rng, (s) => s.turn === 0 || s.z < -boardZ * FAR_SIDE);
  group.add(...stands.map((t) => t.group), fans.crowd.mesh, benches(o.benchX));

  const plain = matte(o.board, 0.6);
  const board = (length: number): MeshStandardMaterial[] => [plain, plain, plain, plain, front(o, length) ?? plain, plain]; // the words only on the +z side, which faces the court
  const far = boxMesh(2 * boardX, BOARD.high, BOARD.thick, board(2 * boardX), 0, BOARD.high / 2, -boardZ, true);
  far.name = 'board-far';
  const sideLong = 2 * boardZ * 0.9;
  const sides = board(sideLong);
  for (const s of [-1, 1]) {
    const side = boxMesh(sideLong, BOARD.high, BOARD.thick, sides, s * boardX, BOARD.high / 2, -boardZ * 0.1, true);
    side.name = s < 0 ? 'board-left' : 'board-right';
    side.rotation.y = (-s * Math.PI) / 2;
    group.add(side);
  }
  group.add(far);
  const back = (n: number): number => GAP + 0.6 + n * 0.86;
  return { group, fans, backZ: -boardZ - back(rows.far), sideX: boardX + back(rows.side) };
}

/** The side of a board `length` m long with the logo and the words on it; null without a canvas. */
function front({ board, ink, words }: CourtsideOptions, length: number): MeshStandardMaterial | null {
  const map = canvasTexture(2048, 96, (g) => {
    g.fillStyle = board;
    g.fillRect(0, 0, 2048, 96);
    g.font = `800 52px ${FONT}`;
    // The picture is pulled over the whole board, so it is drawn narrower or wider to come out in proportion.
    const across = 2048 / length / (96 / BOARD.high);
    const icon = { size: 62, gap: 18 };
    const least = 60; // between one name and the next
    const w = icon.size + icon.gap + g.measureText(words).width;
    // Spread a little, so a whole number of repeats fits and no word is cut off at a corner.
    const n = Math.max(1, Math.floor(2048 / ((w + least) * across)));
    const step = 2048 / across / n;
    g.scale(across, 1);
    for (let i = 0; i < n; i++) {
      const x = i * step + (step - w) / 2;
      drawIcon(g, x, 17, icon.size);
      g.fillStyle = ink;
      g.fillText(words, x + icon.size + icon.gap, 67);
    }
  });
  return map && new MeshStandardMaterial({ map, roughness: 0.6 });
}

/** On each side a wooden bench with a back, a towel and bottles on it, and a bag before it. */
function benches(x: number): Group {
  const group = new Group();
  const [boxes, rounds]: Instance[][] = [[], []];
  const WOOD = '#c98f52';
  [-1, 1].forEach((s, team) => {
    const box = (dx: number, y: number, z: number, scale: [number, number, number], color: string): void => void boxes!.push({ x: s * (x + dx), y, z: z - 2.6, scale, color });
    const round = (dx: number, y: number, z: number, scale: [number, number, number], color: string): void => void rounds!.push({ x: s * (x + dx), y, z: z - 2.6, scale, color });
    for (const dx of [-0.16, 0, 0.16]) box(dx, 0.44, 0, [0.14, 0.05, 2.4], WOOD);
    for (const y of [0.68, 0.84]) box(0.27, y, 0, [0.04, 0.12, 2.4], WOOD);
    for (const z of [-0.95, 0.95]) {
      box(0, 0.4, z, [0.5, 0.05, 0.07], '#33415e');
      for (const dx of [-0.2, 0.25]) box(dx, dx > 0 ? 0.44 : 0.2, z, [0.06, dx > 0 ? 0.88 : 0.4, 0.07], '#33415e');
    }
    const color = TEAM_COLORS[team]!;
    // A towel over the edge of the seat, with a stripe, and another one over the back.
    box(-0.04, 0.475, 0.55, [0.42, 0.025, 0.4], '#fbf3e4');
    box(-0.25, 0.36, 0.55, [0.025, 0.24, 0.4], '#fbf3e4');
    box(-0.264, 0.29, 0.55, [0.01, 0.05, 0.4], color);
    box(0.27, 0.8, -0.45, [0.075, 0.24, 0.36], color);
    // The bag, and bottles on the seat and on the floor.
    box(-0.06, 0.62, -0.75, [0.3, 0.3, 0.55], color);
    box(-0.06, 0.785, -0.75, [0.06, 0.05, 0.3], '#33415e');
    for (const [dx, y, z] of [[0.05, 0.465, 0.08], [-0.08, 0.465, -0.08], [-0.34, 0, 0.2]] as const) {
      round(dx, y + 0.11, z, [0.042, 0.22, 0.042], '#7cc7ea');
      round(dx, y + 0.245, z, [0.022, 0.05, 0.022], color);
    }
  });
  const solid = (m: InstancedMesh): InstancedMesh => Object.assign(m, { castShadow: true, receiveShadow: true });
  group.name = 'benches';
  group.add(solid(instances(new BoxGeometry(1, 1, 1), matte('#ffffff', 0.7), boxes!)), solid(instances(new CylinderGeometry(1, 1, 1, 12), matte('#ffffff', 0.3), rounds!)));
  return group;
}
