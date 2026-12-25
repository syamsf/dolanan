import { BoxGeometry, Group } from 'three';
import type { Seat } from './crowd.ts';
import { instances, matte, type Instance } from './kit.ts';

/** Where a tribune stands: the middle of its front, on the ground, and which way it looks, rad (0: to +z). */
export interface Place { x: number; y: number; z: number; turn: number }

const STEP = { rise: 0.44, deep: 0.86, bench: 0.05 } as const;
/** From one seat to the next, m. */
const APART = 0.68;

/** Steps to sit on, `long` m, with a low wall before them. All its seats are given; who is there is for the crowd to say. */
export function tribune(at: Place, long: number, rows: number, colors: { step: string; bench: string; wall: string }): { group: Group; seats: Seat[] } {
  const group = new Group();
  group.position.set(at.x, at.y, at.z);
  group.rotation.y = at.turn;
  const [steps, benches]: Instance[][] = [[], []];
  const seats: Seat[] = [];
  const [c, s] = [Math.cos(at.turn), Math.sin(at.turn)];
  const n = Math.floor((long - 0.5) / APART);
  for (let i = 0; i < rows; i++) {
    const high = (i + 1) * STEP.rise;
    const front = -(i + 0.7) * STEP.deep;
    steps!.push({ x: 0, y: high / 2, z: front - STEP.deep / 2, scale: [long, high, STEP.deep] });
    benches!.push({ x: 0, y: high + STEP.bench / 2, z: front - 0.2, scale: [long - 0.3, STEP.bench, 0.4] });
    for (let k = 0; k < n; k++) {
      const [x, z] = [(k - (n - 1) / 2) * APART, front - 0.16];
      seats.push({ x: at.x + x * c + z * s, y: at.y + high + STEP.bench, z: at.z - x * s + z * c, turn: at.turn });
    }
  }
  const cube = new BoxGeometry(1, 1, 1);
  const wall = { x: 0, y: 0.3, z: 0.02, scale: [long + 0.1, 0.6, 0.1] as [number, number, number] };
  const step = instances(cube, matte(colors.step), steps!);
  step.receiveShadow = true;
  step.name = 'steps';
  group.add(step, instances(cube, matte(colors.bench, 0.6), benches!), instances(cube, matte(colors.wall, 0.6), [wall]));
  return { group, seats };
}
