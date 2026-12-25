import { Group, Vector3 } from 'three';
import { ARM, BODY } from '../../../core/render/person/bones.ts';
import { alive, between, Change, STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { mix, smooth } from '../../../core/render/person/clay.ts';
import { moodPose } from '../../../core/render/person/moods.ts';
import { Mover, type Hold } from '../../../core/render/person/mover.ts';
import { Person } from '../../../core/render/person/person.ts';
import { play } from '../../../core/render/person/track.ts';
import { PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import { LANE } from '../lane.ts';
import { ballMesh } from './ball.ts';
import { armAngle, HIPS, HOLDING, RELEASE, stepsAt, THROW } from './throw.ts';

export { RELEASE, THROW_SEC } from './throw.ts';

/** The ball hangs this far to the right of the hips. */
const BESIDE = 0.26;
/** From one pose to the next, per second. */
const RATE = 12;

/** `throwing`: how long ago the run-up began, s, or null when standing. `holds`: has a ball. */
export interface Doing { throwing: number | null; holds: boolean; mood: Mood | null }

const WATCH: Part = { Rx: 0.13, Lx: -0.12, Rw: -0.24, Lw: 0.2, smile: 0.65 };
const READY: Part = { ...HOLDING, Rx: 0.12, Lx: -0.12, Rw: -0.2, Lw: 0.16, hy: -0.006, cbend: 0.05, hbend: 0, nbend: -0.02, smile: 0.6 };
const pose = (p: Part): Channels => ({ ...STAND, ...p });

/** The hand under the ball before the chest: the way its fingers point, and out of its palm. The left one lies against the side. */
const UNDER = { fingers: new Vector3(-0.35, 0.05, -1).normalize(), palm: new Vector3(-0.12, 1, 0.05).normalize() };
const AGAINST = { fingers: new Vector3(0.45, 0.45, -0.9).normalize(), palm: new Vector3(0.9, 0.1, 0.5) };
AGAINST.palm.addScaledVector(AGAINST.fingers, -AGAINST.palm.dot(AGAINST.fingers)).normalize();
/** From the wrist to the middle of the ball, along the fingers and out of the palm, m: as it is carried, and as it hangs. */
const BALL = { carried: [0.085, 0.128], hanging: [0.175, 0.06] } as const;

/** Where the right hand is, how it is turned, and where the ball in it is. */
interface Swing { wrist: Vector3; fingers: Vector3; palm: Vector3; ball: Vector3 }

/** A player at the lane. Its forward is -z; it bowls with the right hand. */
export class Bowler {
  readonly group = new Group();
  readonly ball: Group;
  private readonly person: Person;
  private readonly mover: Mover;
  private now = pose(WATCH);
  private readonly change = new Change();
  /** How much they sway and look about, 0..1. */
  private calm = 1;
  private time: number;
  private moodAge = 0;
  private z: number = HIPS.start;
  private line = 0;

  constructor(slot: number) {
    this.time = slot * 1.7; // so that they do not all breathe and blink together
    this.person = new Person(slot, 'bowler');
    this.mover = new Mover(this.person);
    this.group.add(this.person.group);
    this.ball = ballMesh(PLAYER_COLORS[slot]!).group;
    this.person.props.add(this.ball);
  }

  /** At the start of the run-up, for a ball from `x` on the foul line at `angle`. */
  stand(x: number, angle: number): void {
    this.z = HIPS.start;
    this.line = x;
    this.group.position.x = x - BESIDE;
    this.group.rotation.y = -angle;
  }

  /** Beside the lane, to watch. */
  wait(x: number, z: number, turn: number): void {
    this.z = z;
    this.group.position.x = x;
    this.group.rotation.y = turn;
  }

  /** What comes next has nothing to do with what was. */
  reset(): void {
    this.now = pose(READY);
    this.moodAge = 0;
    this.mover.reset();
  }

  update(dt: number, { throwing: t, holds, mood }: Doing): void {
    this.time += dt;
    this.moodAge = mood ? this.moodAge + dt : 0;
    const { mover, person } = this;
    let p: Channels;
    this.calm = mix(this.calm, t !== null || mood ? 0 : holds ? 0.5 : 1, 1 - Math.exp(-8 * dt));
    if (t !== null) {
      // The throw itself is not blended: the ball must be where the lane takes it over.
      const { z, feet } = stepsAt(t);
      p = between(this.now, { ...play(THROW, t), ...feet }, smooth(0, 0.2, t));
      if (t >= 0.2) this.now = p;
      this.group.position.z = z;
    } else {
      const rest = mood ? { ...WATCH, ...moodPose(mood, this.moodAge) } : holds ? READY : WATCH;
      this.now = between(this.now, pose(rest), this.change.step(mood ?? holds, RATE, dt));
      this.group.position.z = this.z;
      p = this.now;
    }
    p = alive(p, this.time, this.calm, person.slot * 1.7);

    // How far the throw is off the lane's own starting place, made up for before the ball goes.
    const off = t === null || t < 0.7 || t > RELEASE + 0.3 ? null : this.miss().multiplyScalar(smooth(0.8, RELEASE, t) * (1 - smooth(RELEASE, RELEASE + 0.25, t)));
    mover.trunk(p);
    const swing = this.swing(p, t);
    if (off) for (const at of [swing.wrist, swing.ball]) at.add(off);
    const holding: { R?: Hold; L?: Hold } = {};
    if (holds || t !== null) {
      const { fingers, palm, wrist } = swing;
      holding.R = { thumb: fingers.clone().cross(palm), fingers, k: 1, at: () => wrist.clone().addScaledVector(fingers, BODY.grip.along).addScaledVector(palm, BODY.grip.out) };
      const left = 1 - smooth(0.1, 0.4, t ?? 0);
      if (left > 0.01) holding.L = { thumb: AGAINST.palm.clone().cross(AGAINST.fingers), fingers: AGAINST.fingers, k: left };
    }
    mover.limbs(p, dt, holding);
    this.ball.visible = holds;
    this.ball.position.copy(person.outside(swing.ball));
    this.ball.rotation.x = -1.2 * smooth(0.02, 0.42, t ?? 0);
  }

  /** The right arm of a pose, `t` s into a throw or standing. The trunk must be in place. */
  private swing(p: Channels, t: number | null): Swing {
    const at = t ?? 0;
    const k = smooth(0.02, 0.42, at);
    const angle = armAngle(at);
    const down = new Vector3(0.05, -Math.cos(angle), -Math.sin(angle)).normalize();
    const long = ARM * mix(0.86, 0.985, smooth(0.2, 0.6, at)) * (1 - 0.24 * smooth(1.3, 1.65, at));
    const hangs = this.mover.onChest(this.person.shoulders, BODY.shoulder, 0).addScaledVector(down, long);
    const wrist = this.mover.onChest(p.rx, p.ry, p.rz).lerp(hangs, k);
    const fingers = UNDER.fingers.clone().lerp(down, k).normalize();
    const palm = UNDER.palm.clone().lerp(new Vector3(0, Math.sin(angle), -Math.cos(angle)), k);
    palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
    const [along, out] = [0, 1].map((i) => mix(BALL.carried[i]!, BALL.hanging[i]!, k)) as [number, number];
    return { wrist, fingers, palm, ball: wrist.clone().addScaledVector(fingers, along).addScaledVector(palm, out) };
  }

  /** How far beside the lane's starting place the arm alone would let go of the ball, in the person's space. */
  private miss(): Vector3 {
    const { z, feet } = stepsAt(RELEASE);
    const p = { ...play(THROW, RELEASE), ...feet };
    this.mover.trunk(p);
    const { ball } = this.swing(p, RELEASE);
    const place = new Vector3(this.line, LANE.ball + 0.01, -0.05).sub(new Vector3(this.group.position.x, 0, z));
    return this.person.inside(place.applyAxisAngle(new Vector3(0, 1, 0), -this.group.rotation.y)).sub(ball);
  }
}
