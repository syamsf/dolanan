import { Group, Vector3 } from 'three';
import { ARM, BODY } from '../../../core/render/person/bones.ts';
import { glad, habit, sad } from '../../../core/render/person/acts.ts';
import { alive, between, STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { clamp, mix, smooth } from '../../../core/render/person/clay.ts';
import { Feet, type Place } from '../../../core/render/person/feet.ts';
import { Flow } from '../../../core/render/person/flow.ts';
import { Gaze } from '../../../core/render/person/gaze.ts';
import { Mover, type Hold } from '../../../core/render/person/mover.ts';
import { Person } from '../../../core/render/person/person.ts';
import { play, track } from '../../../core/render/person/track.ts';
import { Walk } from '../../../core/render/person/walk.ts';
import { PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import { LANE } from '../lane.ts';
import { ballMesh } from './ball.ts';
import { armAngle, HIPS, HOLDING, RELEASE, stepsAt, THROW } from './throw.ts';

export { RELEASE, THROW_SEC } from './throw.ts';

/** The ball hangs this far to the right of the hips. */
const BESIDE = 0.26;
/** They walk up to the start from so far behind it, m, at so many m/s, and back to it after a throw, once they have stood at the line for so long, s. */
const WALK = { up: 0.8, to: 1.5, back: 1.9, rest: 0.35 } as const;
/** Whoever throws before they are there has caught up after so long, s. */
const CATCH_UP = 0.6;
/** So far they lean with a ball that is so far off the middle, rad and m. */
const LEAN = { most: 0.17, off: 0.45 } as const;

/** `throwing`: how long ago the run-up began, s, or null when standing. `holds`: has a ball. `look`: a place in the world worth looking at. `rolls`: how far from the middle their own ball is, m. */
export interface Doing { throwing: number | null; holds: boolean; mood: Mood | null; look?: Vector3 | null; rolls?: number | null }

const WATCH: Part = { Rx: 0.13, Lx: -0.12, Rw: -0.24, Lw: 0.2, smile: 0.65 };
const READY: Part = { ...HOLDING, Rx: 0.12, Lx: -0.12, Rw: -0.2, Lw: 0.16, hy: -0.006, cbend: 0.05, hbend: 0, nbend: -0.02, smile: 0.6 };
const pose = (p: Part): Channels => ({ ...STAND, ...p });
/** Waiting to throw: the ball gets two small lifts, and the hips a sway. */
const WEIGHS = track(READY, [
  [0, { ry: 1.09, ly: 1.15, nbend: -0.02, hy: -0.006, ctilt: 0, htilt: 0, ntilt: 0, hx: 0 }], [1.4, { ry: 1.09, ly: 1.15, nbend: -0.02, hy: -0.006 }], [1.75, { ry: 1.03, ly: 1.09, hy: -0.03, nbend: 0.1 }], [2, { ry: 1.17, ly: 1.23, hy: 0.004, nbend: 0.03 }],
  [2.3, { ry: 1.05, ly: 1.11, hy: -0.028, nbend: 0.1 }], [2.55, { ry: 1.16, ly: 1.22, hy: 0.004, nbend: 0.03 }], [2.95, { ry: 1.09, ly: 1.15, hy: -0.006, nbend: -0.02 }],
  [3.6, { htilt: 0, ctilt: 0, ntilt: 0, hx: 0 }], [4.1, { ctilt: 0.07, htilt: -0.05, ntilt: 0.06, hx: -0.025 }], [4.8, { ctilt: -0.07, htilt: 0.05, ntilt: -0.06, hx: 0.025 }], [5.5, { htilt: 0, ctilt: 0, ntilt: 0, hx: 0 }],
]);
const WEIGHS_SEC = 7;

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
  /** What their ball looks like; its own colour without. */
  readonly hold: (color?: string, glow?: string) => void;
  private readonly person: Person;
  private readonly mover: Mover;
  private readonly flow = new Flow(pose(WATCH));
  private readonly feet = new Feet();
  private readonly gaze = new Gaze();
  /** How far they still are from where they should be. */
  private readonly walk = new Walk();
  /** They have been sent somewhere, and walk the last bit of it. */
  private comes = false;
  /** How much they sway and look about, 0..1. */
  private calm = 1;
  private time: number;
  private mood: Mood | null = null;
  private moodAge = 0;
  /** For how long they have been waiting, or holding the ball, s. */
  private idle = 0;
  private goal = { x: -BESIDE, z: HIPS.start as number, turn: 0 };
  private line = 0;
  /** Since the last throw was over, s; and whether one is going on. */
  private rested = Infinity;
  private busy = false;
  /** Where the throw has brought them. */
  private readonly left = new Vector3();
  private lean = 0;

  constructor(slot: number) {
    this.time = slot * 1.7; // so that they do not all breathe and blink together
    this.person = new Person(slot, 'bowler');
    this.mover = new Mover(this.person);
    this.group.add(this.person.group);
    const { group, paint } = ballMesh(PLAYER_COLORS[slot]!);
    this.ball = group;
    this.hold = (color, glow) => { paint.color.set(color ?? PLAYER_COLORS[slot]!); paint.emissive.set(glow ?? '#000000'); };
    this.person.props.add(this.ball);
  }

  /** At the start of the run-up, for a ball from `x` on the foul line at `angle`. */
  stand(x: number, angle: number): void {
    this.line = x;
    this.go(x - BESIDE, HIPS.start, -angle);
  }

  /** Beside the lane, to watch. */
  wait(x: number, z: number, turn: number): void {
    this.go(x, z, turn);
  }

  private go(x: number, z: number, turn: number): void {
    // Another place altogether: they are there when the camera looks again.
    if (Math.hypot(x - this.goal.x, z - this.goal.z) > 0.5) {
      if (!this.comes) this.walk.put(0, 0);
      this.feet.reset();
      this.rested = Infinity;
      this.busy = false;
    }
    this.comes = false;
    this.goal = { x, z, turn };
    this.stands();
  }

  private stands(): void {
    this.group.position.set(this.goal.x + this.walk.x, 0, this.goal.z + this.walk.z);
    this.group.rotation.y = this.goal.turn;
  }

  /** Their turn begins, wherever `stand` puts them next: they come up to it with a ball. */
  come(): void {
    this.reset();
    this.flow.put(pose(READY));
    this.walk.put(0, WALK.up);
    this.comes = true;
  }

  /** What was before is over: as if they had stood there all along. */
  reset(): void {
    this.flow.put(pose(WATCH));
    this.mood = null;
    this.moodAge = this.idle = this.lean = 0;
    this.busy = false;
    this.rested = Infinity;
    this.feet.reset();
    this.gaze.reset();
    this.walk.put(0, 0);
    this.mover.reset();
  }

  update(dt: number, { throwing: t, holds, mood, look = null, rolls = null }: Doing): void {
    this.time += dt;
    this.moodAge = mood && mood === this.mood ? this.moodAge + dt : 0;
    this.mood = mood;
    this.idle = t === null && !mood ? this.idle + dt : 0;
    const { mover, person, flow, walk, goal } = this;
    const { slot, who: { tall } } = person;
    let p: Channels;
    const own = t !== null || mood || holds ? null : habit(slot, this.idle);
    this.calm = mix(this.calm, t !== null || mood ? 0 : own ? 0.3 : holds ? 0.5 : 1, 1 - Math.exp(-8 * dt));
    if (t !== null) {
      this.busy = true;
      this.rested = 0;
      // The throw itself is not blended: the ball must be where the lane takes it over.
      const { z, feet } = stepsAt(t);
      const late = 1 - smooth(0, CATCH_UP, t);
      this.group.position.set(goal.x + walk.x * late, 0, z + walk.z * late);
      this.group.rotation.y = goal.turn;
      this.left.copy(this.group.position);
      // The steps are as long for everyone, whoever they are.
      const steps = { ...feet, Rx: feet.Rx / tall, Rz: feet.Rz / tall, Lx: feet.Lx / tall, Lz: feet.Lz / tall };
      p = { ...between(flow.now, play(THROW, t), smooth(0, 0.2, t)), ...steps };
      if (t >= 0.2) flow.follow(p, dt);
      p = alive(p, this.time, this.calm, slot * 1.7);
      this.feet.follow(p, this.place(tall), dt, { x: goal.x, z, turn: goal.turn, tall });
    } else {
      if (this.busy) { // from the line back to the start, whenever they like
        this.busy = false;
        walk.put(this.left.x - goal.x, this.left.z - goal.z);
      }
      this.rested += dt;
      if (this.rested > WALK.rest) walk.step(dt, this.rested === Infinity ? WALK.to : WALK.back);
      this.stands();
      const { still } = mover;
      const rest = mood ? { ...WATCH, ...(mood === 'cheer' ? glad : sad)(slot, this.moodAge, still) } : holds ? play(WEIGHS, this.idle % WEIGHS_SEC) : { ...WATCH, ...own };
      p = alive(mood ? flow.act(pose(rest), this.moodAge, dt) : flow.step(pose(rest), dt), this.time, this.calm, slot * 1.7);
      // As if that could help the ball.
      this.lean += ((rolls === null || still ? 0 : clamp(rolls / LEAN.off, -1, 1) * LEAN.most) - this.lean) * (1 - Math.exp(-4 * dt));
      p.ctilt += this.lean;
      p.htilt += this.lean * 0.5;
      p.ntilt += this.lean * 0.7;
      p.hx += this.lean * 0.25;
      this.group.updateWorldMatrix(true, false);
      this.gaze.step(p, look && !mood ? person.inside(this.group.worldToLocal(look.clone())) : null, dt, own ? 0.3 : 0.9);
      this.feet.step(p, this.place(tall), dt);
    }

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

  private place(tall: number): Place {
    const { position, rotation } = this.group;
    return { x: position.x, z: position.z, turn: rotation.y, tall };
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
    const place = new Vector3(this.line, LANE.ball + 0.01, -0.05).sub(new Vector3(this.goal.x, 0, z));
    return this.person.inside(place.applyAxisAngle(new Vector3(0, 1, 0), -this.goal.turn)).sub(ball);
  }
}
