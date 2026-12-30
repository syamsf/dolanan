import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { busy, glad, habit, sad } from '../../../core/render/person/acts.ts';
import { alive, between, Change, STAND, type Channels, type Part } from '../../../core/render/person/channels.ts';
import { clamp, mix, smooth } from '../../../core/render/person/clay.ts';
import { Feet } from '../../../core/render/person/feet.ts';
import { Flow } from '../../../core/render/person/flow.ts';
import { Gaze } from '../../../core/render/person/gaze.ts';
import { Mover } from '../../../core/render/person/mover.ts';
import { Person } from '../../../core/render/person/person.ts';
import { Walk } from '../../../core/render/person/walk.ts';
import { PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import type { Aim } from '../flight.ts';
import { Bow } from './bow.ts';

const RAD = Math.PI / 180;
/** The bow stays up this long after the arrow left, s. */
const FOLLOW = 0.8;
/** Nobody bends further than this, rad. */
const BEND = 0.6;
/** From standing to the bow up, and back down, per second. */
const RATE = { pose: 12, up: 14, down: 6, shot: 40 } as const;
/** From a full pull back to rest without a shot, s. */
const LET_DOWN = 0.35;
/** They step up to the line from so far behind it, m, at so many m/s; at once when the string is pulled. */
const STEP_UP = { from: 0.5, fast: 1.1, pulled: 9 } as const;
/** The arms begin to shake after a full pull of so long, s, and shake the most, so far, m, that much later. */
const TIRED = { after: 3, more: 6, most: 0.0045 } as const;
/** A deep breath before the arrow that counts double, s. */
const BREATH = 1.6;
/** The part of a gap closed in `dt`. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** `loosed`: how long ago the arrow left, s, or null. `turn`: it is their turn, so they stand sideways to the target and look at it. `golden`: their arrow counts double. */
export interface Doing { aim: Aim; pull: number | null; loosed: number | null; mood: Mood | null; turn: boolean; golden?: boolean; /** a place in the world worth looking at */ look?: Vector3 | null }

/** They shoot to their left. */
const SIDEWAYS: Part = { Rx: 0.2, Rz: 0.02, Rw: -0.12, Lx: -0.2, Lz: -0.01, Lw: 0.3 };
/** Watching, with the bow beside the leg. */
const WATCH: Part = { lx: -0.27, ly: 0.9, lz: -0.07, lg: 0.92, rg: 0.35, smile: 0.7, Rx: 0.13, Rz: 0.03, Rw: -0.3, Lx: -0.11, Lz: -0.03, Lw: 0.12, hx: 0.025, htilt: 0.05, ctilt: -0.04 };
/** One's own turn: the bow before the body, the other hand on the string, the eyes on the target. */
const READY: Part = { ...SIDEWAYS, lx: -0.36, ly: 1.03, lz: -0.27, lex: -0.8, ley: -0.5, lez: 0.6, lg: 0.92, rex: 0.8, rey: -0.5, rez: 0.6, rg: 0.62, nyaw: 1.05, nbend: 0.08, smile: 0.35, hook: 1 };
/** The bow up, before the pull: nearer, so that the other hand reaches the string. */
const RAISED: Part = { ...SIDEWAYS, lx: -0.4, ly: 1.468, lz: -0.2, lex: -0.4, ley: -1, lez: 0.4, lg: 0.92, rex: 0.7, rey: 0.1, rez: 0.3, rg: 0.62, cyaw: 0.32, hyaw: 0.1, nyaw: 0.98, focus: 0.35, smile: 0.1, hook: 1 };
/** And at a full pull. */
const DRAWN: Part = { ...RAISED, lx: -0.675, lz: -0.155, cyaw: -0.05, hyaw: 0, cbend: -0.05, hx: -0.012, nyaw: 1.36, ntilt: 0.05, rex: 0.95, rey: 0.05, rez: 0.4, focus: 0.9, low: 0.5, smile: -0.05, brow: -0.4 };
/** The arrow is gone: the hand springs back from the string, and the bow arm stays. */
const LOOSED: Part = { ...DRAWN, rx: 0.5, ry: 1.45, rz: 0.08, rex: 0.6, rey: -0.4, rez: 0.8, rg: 0.12, cyaw: -0.17, lg: 0.6, focus: 0.2, low: 0.1, brow: 0.8, open: 0.25, smile: 0.05, hook: 0 };
const pose = (p: Part): Channels => ({ ...STAND, ...p });

/** How the bow lies in the hand: the way it points and its upper end, as the archer sees them. */
type Lie = readonly [ahead: Vector3, up: Vector3];
const BESIDE: Lie = [new Vector3(-0.55, -0.62, 0.55), new Vector3(-0.12, -0.6, -0.79)];
const BEFORE: Lie = [new Vector3(-0.72, -0.66, -0.2), new Vector3(-0.5, 0.7, -0.5)];
const HIGH: Lie = [new Vector3(-0.9, 0.1, -0.15), new Vector3(0.1, 1, 0)];
/** It tips over in the open hand after the shot. */
const TIPPED: Lie = [new Vector3(-0.9, -0.5, 0), new Vector3(-0.5, 0.87, 0)];
/** The hand that holds it while they are glad. */
const BOW_UP: Part = { lx: -0.36, ly: 1.7, lz: -0.1, lex: -1, ley: -0.5, lez: -0.1, lg: 0.95 };
function turnOf([ahead, up]: Lie): Quaternion {
  const z = ahead.clone().normalize().negate();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
}

/** A player with a bow. They shoot to the left of the way their chest faces: bow in the left hand, string in the right. */
export class Archer {
  readonly group = new Group();
  readonly bow: Group;
  /** Glue on their string, or not. */
  readonly stick: (on: boolean) => void;
  private readonly held: Bow;
  private readonly person: Person;
  private readonly mover: Mover;
  private readonly flow = new Flow(pose(WATCH));
  private readonly feet = new Feet();
  private readonly gaze = new Gaze();
  private readonly walk = new Walk();
  /** They have been sent somewhere, and walk the last bit of it. */
  private comes = false;
  private goal = { x: 0, z: 0 };
  private readonly change = new Change();
  /** How much they sway and look about, 0..1. */
  private calm = 1;
  private readonly lie = turnOf(BESIDE);
  private time: number;
  private mood: Mood | null = null;
  private moodAge = 0;
  /** For how long this has been their turn, or they have been waiting, and for how long the string has been all the way back, s. */
  private idle = 0;
  private full = 0;
  /** How far the bow is up, 0..1. */
  private up = 0;
  /** How long it has been going up, s: it gets going softly. */
  private rising = 0;
  /** The pose of the shot: as far as it was pulled, and as it is now. It stays while the bow comes down. */
  private drawn = pose(DRAWN);
  private shot = pose(DRAWN);
  /** How far back the string is while it is let down without a shot, 0..1. */
  private down = 0;

  constructor(slot: number) {
    this.time = slot * 1.7; // so that they do not all breathe and blink together
    this.person = new Person(slot, 'archer');
    this.mover = new Mover(this.person);
    this.group.add(this.person.group);
    this.person.palms.L.name = 'left';
    this.person.palms.R.name = 'right';
    this.held = new Bow(PLAYER_COLORS[slot]!);
    this.bow = this.held.group;
    this.stick = (on) => this.held.stick(on);
    this.person.props.add(this.bow);
  }

  /** On the line, sideways to the aim. */
  shoot(aim: Aim): void {
    this.go(0, 0, -Math.PI / 2 - aim.yaw * RAD);
  }

  /** Behind the line, to watch. */
  wait(x: number, z: number, turn: number): void {
    this.go(x, z, turn);
  }

  private go(x: number, z: number, turn: number): void {
    // Another place altogether: they are there when the camera looks again.
    if (Math.hypot(x - this.goal.x, z - this.goal.z) > 0.3) {
      if (!this.comes) this.walk.put(0, 0);
      this.feet.reset();
    }
    this.comes = false;
    this.goal = { x, z };
    this.group.rotation.y = turn;
    this.stands();
  }

  private stands(): void { this.group.position.set(this.goal.x + this.walk.x, 0, this.goal.z + this.walk.z); }

  /** Their turn begins, wherever `shoot` puts them next: they step up to it. */
  come(): void {
    this.reset();
    this.walk.put(0, STEP_UP.from);
    this.comes = true;
  }

  /** What was before is over: as if they had stood there all along. */
  reset(): void {
    this.mood = null;
    this.flow.put(pose(WATCH));
    this.feet.reset();
    this.gaze.reset();
    this.walk.put(0, 0);
    this.idle = this.full = 0;
    this.lie.copy(turnOf(BESIDE));
    this.moodAge = 0;
    this.up = 0;
    this.drawn = pose(DRAWN);
    this.shot = pose(DRAWN);
    this.down = 0;
    this.mover.reset();
  }

  update(dt: number, { aim, pull, loosed, mood, turn, golden, look = null }: Doing): void {
    this.time += dt;
    this.moodAge = mood && mood === this.mood ? this.moodAge + dt : 0;
    this.mood = mood;
    const shooting = pull !== null || (loosed !== null && loosed < FOLLOW);
    const fresh = this.up < 0.05; // nothing is left of the shot before
    this.rising = shooting ? this.rising + dt : 0;
    this.up += ((shooting ? 1 : 0) - this.up) * ease(shooting ? RATE.up * Math.min(1, this.rising / 0.12) : RATE.down, dt);
    const { up } = this;
    const ready = turn && !mood;
    const { mover, person, bow, walk } = this;
    const { slot } = person;
    this.idle = mood || shooting ? 0 : this.idle + dt;
    const own = mood || ready || shooting ? null : habit(slot, this.idle);
    const rest: Part = mood === 'cheer' ? busy(glad(slot, this.moodAge, mover.still), 'L', BOW_UP) : mood ? busy(sad(slot, this.moodAge, mover.still), 'L', {}) : ready ? READY : own ? busy(own, 'L', {}) : {};
    const goal = pose({ ...WATCH, ...rest });
    const now = mood ? this.flow.act(goal, this.moodAge, dt) : this.flow.step(goal, dt);
    const k = this.change.step(mood ?? ready, RATE.pose, dt);
    this.calm = mix(this.calm, mood ? 0.1 : ready ? 0.35 : own ? 0.3 : 1, k);
    this.lie.slerp(turnOf(mood === 'cheer' ? HIGH : ready ? BEFORE : BESIDE), k);

    if (pull !== null) this.drawn = between(pose(RAISED), pose(DRAWN), smooth(0, 0.8, pull));
    if (shooting) this.shot = between(this.shot, loosed === null ? this.drawn : between(this.drawn, pose(LOOSED), smooth(0, 0.12, loosed)), fresh ? 1 : ease(RATE.shot, dt));
    const p = alive(between(now, this.shot, up), this.time, (1 - up) * this.calm, slot * 1.7);
    this.full = pull !== null && pull > 0.97 ? this.full + dt : 0;
    const tired = smooth(TIRED.after, TIRED.after + TIRED.more, this.full) * TIRED.most;
    p.lx += tired * Math.sin(this.time * 47);
    p.ly += tired * Math.sin(this.time * 61);
    if (golden && ready && this.idle < BREATH) {
      const deep = Math.sin((this.idle / BREATH) * Math.PI) ** 2 * (1 - up);
      p.shrug += 0.045 * deep;
      p.cbend -= 0.1 * deep;
      p.eye *= 1 - 0.8 * deep;
    }
    // The whole upper body leans with the aim, and the head with it.
    const lean = clamp(aim.pitch * RAD, -BEND, BEND);
    p.ctilt -= lean * up;
    p.htilt -= lean * 0.3 * up;
    p.nbend -= lean * 0.6 * up;
    // Away from the string at once, though the rest of the arm takes its time.
    if (loosed !== null) p.hook = mix(p.hook, 0, up);

    if (pull !== null) walk.less(ease(STEP_UP.pulled, dt));
    walk.step(dt, STEP_UP.fast);
    this.stands();
    this.group.updateWorldMatrix(true, false);
    this.gaze.step(p, look && !mood && !turn ? person.inside(this.group.worldToLocal(look.clone())) : null, dt, own ? 0.3 : 0.9);
    const { position, rotation } = this.group;
    this.feet.step(p, { x: position.x, z: position.z, turn: rotation.y, tall: person.who.tall }, dt);
    mover.trunk(p);
    const level = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -lean).multiply(TO_LEFT);
    if (loosed !== null) level.slerp(turnOf(TIPPED), 0.75 * smooth(0.06, 0.4, loosed));
    bow.quaternion.copy(this.lie).slerp(level, up);
    this.down = pull ?? (loosed === null ? Math.max(0, this.down - dt / LET_DOWN) : 0);
    this.held.draw(pull ?? (this.down > 0 ? this.down : null), loosed, golden);
    const [ahead, above] = [new Vector3(0, 0, -1), new Vector3(0, 1, 0)].map((v) => v.applyQuaternion(bow.quaternion)) as [Vector3, Vector3];
    const back = person.inside(new Vector3(0, 0, this.held.nock.position.z)).applyQuaternion(bow.quaternion);
    mover.limbs(p, dt, {
      L: { thumb: above, fingers: ahead, k: 1 },
      ...(p.hook > 0.001 ? { R: { thumb: above, k: clamp(p.hook, 0, 1), at: () => mover.grip('L').add(back) } } : {}),
    }, ['L', 'R']);
    bow.position.copy(person.outside(mover.grip('L')));
  }
}
/** The bow points along the archer's left arm. */
const TO_LEFT = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
