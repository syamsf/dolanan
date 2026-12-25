import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { reducedMotion } from '../../../core/motion.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { smooth } from '../../../core/render/figure/pose.ts';
import { createRng } from '../../../core/rng.ts';
import { LANE, SPOTS } from '../lane.ts';
import { RELEASE, THROW_SEC, type Bowler } from './bowler.ts';
import { PITCH } from './hall.ts';
import { pinMesh } from './pins.ts';

/** The lanes they play on, those best in sight first; the first only when somebody can be seen throwing there. */
export const NEAR_LANES = [-1, 2, -2] as const;
/** A round, s: they stand with the ball, throw it, see it hit, and wait for new pins. */
const ROUND = { stand: 3.4, swept: 2.2, set: 3.2, sec: 11.5, apart: 4.1 } as const;
const BALL = { speed: 7.6, from: 0.1 } as const;
/** How long a pin takes to fall, s, how far it is thrown, m, and how fast the ball's hit goes through the rack, m/s. */
const FALL = { sec: 0.32, far: 0.45, spread: 5 } as const;
const COLORS = ['#1fa8a0', '#ffb31f', '#8a4fd8'] as const;

const AWAY = new Matrix4().makeScale(0, 0, 0);
const ONE = new Vector3(1, 1, 1);
const AXIS = new Vector3();

/** How each pin falls in a round: which way, m, and how long after the ball got there, s; null for one that stays. */
type Fall = { x: number; z: number; after: number } | null;

/** One lane's round after round, from its own dice: it has nothing to do with the match. */
class Round {
  private t: number;
  private readonly rng;
  falls: Fall[] = [];
  to = 0;

  constructor(readonly lane: number, i: number) {
    this.rng = createRng(31 + i);
    this.t = i * ROUND.apart;
    this.roll();
  }

  private roll(): void {
    this.to = (this.rng() - 0.5) * 0.3;
    const leave = Math.floor(this.rng() * 4);
    const stay = new Set(Array.from({ length: leave }, () => 3 + Math.floor(this.rng() * 7)));
    this.falls = SPOTS.map(({ x, z }, n) => (stay.has(n) ? null : {
      x: (x - this.to) * 1.4 + (this.rng() - 0.5) * 0.3, z: -FALL.far - this.rng() * 0.3, after: (-LANE.head - z + Math.abs(x - this.to)) / FALL.spread,
    }));
  }

  step(dt: number): void {
    this.t += dt;
    if (this.t < ROUND.sec) return;
    this.t -= ROUND.sec;
    this.roll();
  }

  /** How long ago the run-up began, s; negative before it. */
  get run(): number { return this.t - ROUND.stand; }
  /** ... and how long the ball has rolled. */
  get rolled(): number { return this.run - RELEASE; }
  /** ... and how long ago it got to the pins. */
  get hit(): number { return this.rolled - LANE.head / BALL.speed; }
  get strike(): boolean { return this.falls.every(Boolean); }
}

/** The people on the other lanes. They bowl for themselves, always the same way: nothing of it is a real throw. */
export class Neighbours {
  readonly pins = pinMesh(NEAR_LANES.flatMap(() => SPOTS), true);
  readonly pinTwins = pinMesh(NEAR_LANES.flatMap(() => SPOTS), true);
  readonly balls: InstancedMesh;
  private readonly rounds = NEAR_LANES.map((l, i) => new Round(l, i));
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();

  constructor() {
    this.balls = new InstancedMesh(new SphereGeometry(LANE.ball, 20, 14), new MeshStandardMaterial({ roughness: 0.12 }), NEAR_LANES.length);
    COLORS.forEach((c, i) => this.balls.setColorAt(i, new Color(c)));
    this.pins.frustumCulled = this.pinTwins.frustumCulled = this.balls.frustumCulled = false;
  }

  /** `free`: the bowlers who have no part in the match, with their slots. */
  update(dt: number, free: readonly { slot: number; bowler: Bowler }[]): void {
    const still = reducedMotion();
    // Without somebody to throw it, a ball so near would come from nowhere.
    const first = free.length > 0 ? 0 : 1;
    this.rounds.forEach((r, i) => {
      if (!still) r.step(dt);
      const plays = i >= first && !still;
      this.moveBall(i, r, plays);
      this.movePins(i, r, plays);
      const who = free[i];
      if (!who) return;
      this.balls.setColorAt(i, new Color(PLAYER_COLORS[who.slot]!));
      const x = r.lane * PITCH;
      who.bowler.stand(x + BALL.from, 0);
      const throwing = plays && r.run >= 0 && r.run < THROW_SEC ? r.run : null;
      const cheers = plays && r.strike && r.hit > 0.3 && r.hit < 2.4;
      who.bowler.update(dt, { throwing, holds: !plays || r.rolled < 0, mood: cheers ? 'cheer' : null });
    });
    for (const m of [this.pins, this.pinTwins, this.balls]) m.instanceMatrix.needsUpdate = true;
    if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
  }

  private moveBall(i: number, r: Round, plays: boolean): void {
    const z = -r.rolled * BALL.speed;
    const seen = plays && r.rolled >= 0 && z > LANE.end - 0.6;
    const k = Math.min(1, -z / LANE.head);
    this.balls.setMatrixAt(i, seen ? this.matrix.makeTranslation(r.lane * PITCH + BALL.from + (r.to - BALL.from) * k, LANE.ball - Math.max(0, LANE.end - z), z) : AWAY);
  }

  private movePins(i: number, r: Round, plays: boolean): void {
    SPOTS.forEach((spot, n) => {
      const fall = r.falls[n];
      const at = i * SPOTS.length + n;
      const down = plays && fall ? smooth((r.hit - fall.after) / FALL.sec) : 0;
      this.at.set(r.lane * PITCH + spot.x, 0, spot.z);
      this.turn.identity();
      if (fall && down > 0) {
        this.at.x += fall.x * down;
        this.at.z += fall.z * down;
        this.at.y = 0.06 * down + 0.35 * down * (1 - down);
        this.turn.setFromAxisAngle(AXIS.set(fall.z, 0, -fall.x).normalize(), (down * Math.PI) / 2);
      }
      // Swept back into the dark, all of them, and new ones come down.
      const swept = plays ? smooth((r.hit - ROUND.swept) / 0.4) : 0;
      const set = plays ? smooth((r.hit - ROUND.set) / 0.7) : 0;
      if (set > 0) {
        this.at.set(r.lane * PITCH + spot.x, 0.75 * (1 - set), spot.z);
        this.turn.identity();
      } else if (swept > 0) this.at.z -= 1.6 * swept;
      this.matrix.compose(this.at, this.turn, ONE);
      const gone = set === 0 && swept === 1;
      this.pins.setMatrixAt(at, gone ? AWAY : this.matrix);
      this.pinTwins.setMatrixAt(at, gone ? AWAY : this.matrix);
    });
  }
}
