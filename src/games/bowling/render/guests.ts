import { CylinderGeometry, Group } from 'three';
import { Crowd, type Seat } from '../../../core/render/crowd.ts';
import { instances, matte, type Instance } from '../../../core/render/kit.ts';
import { createRng } from '../../../core/rng.ts';
import type { BowlingView } from '../match.ts';

/** Tables at the back of the hall, in the picture of the bowler after a strike and out of all others: their middle, m, and the turn of their stools. */
export const TABLES = [[-5.6, 10.4, 0.3], [-3.1, 9.6, 0.9], [-0.9, 11, 0.1], [1.4, 9.8, 0.6], [3.7, 10.8, 1.1], [5.9, 9.7, 0.2]] as const;
const TABLE = { round: 0.5, high: 0.72 } as const;
/** A stool: how far from the table's middle, and how high, m. The one before it, with their back to the lanes, stays free. */
const STOOL = { off: 0.82, high: 0.46, each: 4 } as const;
/** So far into the show they have seen how many fell, s; whoever sees it later than this has missed it. */
const SEEN = { from: 0.25, to: 1.2 } as const;
/** They clap from so many pins at once on, and are sorry for fewer than this. */
const FINE = 8;
const POOR = 3;
const CUPS = ['#ff7a45', '#ffffff', '#3f8ff5', '#ffd34d'] as const;

/** People at tables behind the players, who watch the game. */
export class Guests {
  readonly group = new Group();
  readonly crowd: Crowd;
  /** The ball they have been glad or sorry about; null before they have seen anything of this match. */
  private seen: string | null = null;
  /** The hit is being shown again. */
  private again = false;

  constructor() {
    const rng = createRng(21);
    const [tops, legs, feet, stools, posts, cups]: Instance[][] = [[], [], [], [], [], []];
    const seats: Seat[] = [];
    for (const [x, z, turn] of TABLES) {
      tops!.push({ x, y: TABLE.high, z });
      legs!.push({ x, y: TABLE.high / 2, z, scale: [0.045, TABLE.high, 0.045] });
      feet!.push({ x, y: 0.015, z, scale: [0.28, 0.03, 0.28] });
      for (let i = 0; i < STOOL.each; i++) {
        const a = turn + ((i + 0.5) / STOOL.each) * 2 * Math.PI;
        const [sx, sz] = [x + STOOL.off * Math.sin(a), z + STOOL.off * Math.cos(a)];
        stools!.push({ x: sx, y: STOOL.high - 0.03, z: sz, scale: [0.2, 0.06, 0.2] });
        posts!.push({ x: sx, y: STOOL.high / 2 - 0.03, z: sz, scale: [0.03, STOOL.high - 0.06, 0.03] });
        cups!.push({ x: x + 0.3 * Math.sin(a + 0.35), y: TABLE.high + 0.075, z: z + 0.3 * Math.cos(a + 0.35), scale: [0.036, 0.11, 0.036], color: CUPS[(i + tops!.length) % CUPS.length]! });
        if (Math.cos(a) < -0.4 || rng() < 0.12) continue;
        // Half towards the table, half towards the lanes.
        const [tx, tz] = [-Math.sin(a) - sx * 0.12, -Math.cos(a) - 1.4];
        seats.push({ x: sx, y: STOOL.high, z: sz, turn: Math.atan2(tx, tz) });
      }
    }
    const round = new CylinderGeometry(1, 1, 1, 20);
    const steel = matte('#c9d2db', 0.35);
    const top = instances(new CylinderGeometry(TABLE.round, TABLE.round, 0.05, 28), matte('#fff6e6', 0.4), tops!);
    this.group.add(top, instances(round, steel, [...legs!, ...feet!, ...posts!]), instances(round, matte('#ff6a2b', 0.6), stools!), instances(new CylinderGeometry(1, 0.8, 1, 12), matte('#ffffff', 0.4), cups!));
    this.crowd = new Crowd(seats, rng);
    this.group.add(this.crowd.mesh);
    this.group.name = 'guests';
  }

  /** `shown`: how far into the show, s. */
  update(v: BowlingView, shown: number, dt: number): void {
    const ball = v.winners ? 'over' : `${v.slot} ${v.frame} ${v.ball}`;
    this.seen ??= v.winners ? 'over' : '';
    if (this.seen !== ball && (v.winners || (v.phase === 'show' && v.result && shown > SEEN.from))) {
      this.seen = ball;
      if (v.winners || (v.result!.clear && shown < SEEN.to)) this.crowd.cheer();
      else if (shown < SEEN.to && v.result!.felled >= FINE) this.crowd.clap();
      else if (shown < SEEN.to && v.result!.felled < POOR) this.crowd.sigh();
    }
    // They were glad as it happened, and are so once more when the picture comes back to the bowler and them.
    const again = v.replay !== null;
    if (again !== this.again) {
      this.again = again;
      if (again) this.crowd.reset();
      else if (v.phase === 'show' && v.result?.clear) this.crowd.cheer();
    }
    this.crowd.update(dt);
  }

  cut(): void {
    this.seen = null;
    this.again = false;
    this.crowd.reset();
  }
}
