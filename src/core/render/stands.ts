import { CapsuleGeometry, Color, Group, MeshStandardMaterial, SphereGeometry, type InstancedMesh } from 'three';
import type { GameEvent } from '../game.ts';
import { createRng } from '../rng.ts';
import { boxMesh, canvasTexture, instances, matte } from './kit.ts';

export interface StandsOptions {
  /** Distance from the court's centre to the boards behind the far baseline, and to those at the sides, m. */
  boardZ: number;
  boardX: number;
  rows: number;
  stand: string;
  seat: string;
  board: string;
  /** Repeated along the boards. */
  words: string;
}

const ROW_RISE = 0.62;
const ROW_DEPTH = 0.95;
const SHIRTS = ['#ff6a2b', '#2f86ff', '#e0a92f', '#e4487a', '#39b88a', '#7a5cd6'] as const;
const SKINS = ['#f0c19a', '#8d5a3a', '#f5d2b3', '#c68a5e', '#5d3a27'] as const;

/** The crowd is behind the ball most of the time, so its colours are pulled this far towards a dull blue-grey. */
const HAZE = { color: new Color('#56647f'), amount: 0.42 } as const;
const dulled = (color: string): string => `#${new Color(color).lerp(HAZE.color, HAZE.amount).getHexString()}`;

/** How excited the crowd is, 0..1: at rest, during a long rally, the most a rally can raise it, and at a point. */
const MOOD = { idle: 0.04, longRally: 0.18, rallyMax: 0.55, point: 1, perHit: 0.05, longRallyHits: 3, calmPerSec: 0.45 } as const;

/** Stands on three sides (the camera's side is open) with a crowd that follows the match, behind advertising boards. */
export class Stands {
  readonly group = new Group();
  /** Where the stands end: behind the far baseline, and at the sides. */
  readonly backZ: number;
  readonly sideX: number;
  private readonly bodies: InstancedMesh;
  private readonly heads: InstancedMesh;
  private readonly seats: { y: number; phase: number; keen: number }[] = [];
  private mood: number = MOOD.idle;
  private rally = 0;
  private t = 0;

  constructor(o: StandsOptions) {
    const rng = createRng(7);
    const { boardZ, boardX, rows } = o;
    this.backZ = -(boardZ + 0.9 + rows * ROW_DEPTH);
    this.sideX = boardX + 0.9 + rows * ROW_DEPTH;

    const people: { x: number; y: number; z: number }[] = [];
    const tones = [matte(o.seat), matte(o.stand)];
    const sideLen = 2 * boardZ * 0.92;
    const sideZ = -boardZ * 0.08;
    for (let i = 0; i < rows; i++) {
      const h = ROW_DEPTH + i * ROW_RISE;
      const z = -(boardZ + 0.9 + i * ROW_DEPTH);
      const x = boardX + 0.9 + i * ROW_DEPTH;
      const width = 2 * (boardX + i * ROW_DEPTH);
      const m = tones[i % 2]!;
      this.group.add(boxMesh(width, h, ROW_DEPTH, m, 0, h / 2, z));
      for (let k = -width / 2 + 0.4; k < width / 2 - 0.3; k += 0.62) if (rng() < 0.86) people.push({ x: k + rng() * 0.12, y: h, z });
      for (const s of [-1, 1]) {
        this.group.add(boxMesh(ROW_DEPTH, h, sideLen, m, s * x, h / 2, sideZ));
        for (let k = -sideLen / 2 + 0.4; k < sideLen / 2 - 0.3; k += 0.66) if (rng() < 0.82) people.push({ x: s * x, y: h, z: sideZ + k });
      }
    }

    const pick = (from: readonly string[]): string => from[Math.floor(rng() * from.length)]!;
    this.bodies = instances(new CapsuleGeometry(0.19, 0.3, 3, 7), matte('#ffffff'), people.map((p) => ({ ...p, color: dulled(pick(SHIRTS)) })));
    this.heads = instances(new SphereGeometry(0.15, 9, 7), matte('#ffffff'), people.map((p) => ({ ...p, color: dulled(pick(SKINS)) })));
    this.bodies.name = 'crowd';
    // They are all around the court and always moving: not worth testing against the view.
    this.bodies.frustumCulled = this.heads.frustumCulled = false;
    for (const p of people) this.seats.push({ y: p.y, phase: rng() * Math.PI * 2, keen: 0.3 + rng() * 0.7 });
    this.group.add(this.bodies, this.heads);

    const text = canvasTexture(2048, 96, (g) => {
      g.fillStyle = o.board;
      g.fillRect(0, 0, 2048, 96);
      g.fillStyle = '#fff6df';
      g.font = '800 62px "Barlow Condensed", "Arial Narrow", sans-serif';
      // Stretched a little, so a whole number of repeats fits and no word is cut off at a corner.
      const w = Math.max(g.measureText(o.words).width, 1);
      const n = Math.max(1, Math.round(2048 / w));
      g.scale(2048 / (n * w), 1);
      for (let i = 0; i < n; i++) g.fillText(o.words, i * w + 12, 70);
    });
    const plain = matte(o.board, 0.6);
    const front = text ? new MeshStandardMaterial({ map: text, roughness: 0.6, emissive: '#ffffff', emissiveMap: text, emissiveIntensity: 0.25 }) : plain;
    const board = [plain, plain, plain, plain, front, plain]; // the words only on the +z side, which faces the court
    const far = boxMesh(2 * boardX, 0.85, 0.15, board, 0, 0.42, -boardZ, true);
    far.name = 'board-far';
    this.group.add(far);
    for (const s of [-1, 1]) {
      const side = boxMesh(2 * boardZ * 0.9, 0.85, 0.15, board, s * boardX, 0.42, -boardZ * 0.1, true);
      side.name = s < 0 ? 'board-left' : 'board-right';
      side.rotation.y = (-s * Math.PI) / 2;
      this.group.add(side);
    }
    this.update(0);
  }

  onEvent(e: GameEvent): void {
    if (e.type === 'hit') {
      this.rally++;
      this.mood = Math.max(this.mood, Math.min(MOOD.rallyMax, this.mood + MOOD.perHit));
    } else if (e.type === 'point') {
      this.rally = 0;
      this.mood = MOOD.point;
    }
  }

  update(dt: number): void {
    const rest = this.rally > MOOD.longRallyHits ? MOOD.longRally : MOOD.idle;
    this.mood = Math.max(rest, this.mood - MOOD.calmPerSec * dt);
    this.t += dt * (2 + this.mood * 9);
    const reach = 0.03 + this.mood * 0.34;
    const bodies = this.bodies.instanceMatrix.array;
    const heads = this.heads.instanceMatrix.array;
    this.seats.forEach((s, i) => {
      const up = Math.max(0, Math.sin(this.t + s.phase)) * s.keen * reach;
      // Only the height changes: element 13 of each 4x4 matrix.
      bodies[i * 16 + 13] = s.y + 0.32 + up;
      heads[i * 16 + 13] = s.y + 0.8 + up * 1.15;
    });
    this.bodies.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
  }
}
