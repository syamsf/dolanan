import { Group, Quaternion, Vector3 } from 'three';
import { MOUTH_Y, buildBody, type Body } from '../../../core/render/figure/body.ts';
import { idle } from '../../../core/render/figure/idle.ts';
import { AT, blend, clamp, ease, freeHandOf, handOf, smooth, trunkOf, turned, type Pose } from '../../../core/render/figure/pose.ts';
import { setArm, setHead, setLeg, setTrunk } from '../../../core/render/figure/rig.ts';
import type { Foot } from '../../../core/render/figure/stride.ts';
import { LOOKS, PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import type { Aim } from '../flight.ts';
import { Bow } from './bow.ts';

const RAD = Math.PI / 180;
/** The hand on the bow in a pull, from the middle of the chest, m: a nearly straight arm, with the arrow beside the jaw. */
const GRIP = new Vector3(-0.65, 0.42, -0.27);
/** Before the pull that arm is bent, so that the other hand reaches the string: this much closer, m. */
const BENT = 0.29;
/** The bow stays up this long after the arrow left, s. */
const FOLLOW = 0.8;
/** Nobody bends further than this, rad. */
const BEND = 0.6;
const SIDEWAYS = Math.PI / 2;
const APART = { shoot: 0.19, stand: 0.13 } as const;

/** `loosed`: how long ago the arrow left, s, or null. `turn`: it is their turn, so they stand sideways to the target and look at it. `golden`: their arrow counts double. */
export interface Doing { aim: Aim; pull: number | null; loosed: number | null; mood: Mood | null; turn: boolean; golden?: boolean }

/** A player with a bow. They shoot to the left of the way their chest faces: bow in the left hand, string in the right. */
export class Archer {
  readonly group = new Group();
  readonly bow: Group;
  private readonly held: Bow;
  private readonly body: Body;
  private pose: Pose;
  private time: number;
  private moodAge = 0;
  /** How far the bow is up, 0..1. */
  private up = 0;

  constructor(slot: number) {
    const color = PLAYER_COLORS[slot]!;
    this.time = slot * 1.7; // so that they do not all breathe and blink together
    this.body = buildBody(this.group, { ...LOOKS[slot]!, team: color });
    this.body.bones.handL.name = 'left';
    this.body.bones.handR.name = 'right';
    this.held = new Bow(color);
    this.bow = this.held.group;
    this.group.add(this.bow);
    this.pose = idle(this.time, null, 0).want;
  }

  /** On the line, sideways to the aim. */
  shoot(aim: Aim): void {
    this.group.position.set(0, 0, 0);
    this.group.rotation.y = -SIDEWAYS - aim.yaw * RAD;
  }

  /** Behind the line, to watch. */
  wait(x: number, z: number, turn: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = turn;
  }

  /** What comes next has nothing to do with what was. */
  reset(): void {
    this.pose = idle(this.time, null, 0).want;
    this.moodAge = 0;
    this.up = 0;
  }

  update(dt: number, { aim, pull, loosed, mood, turn, golden }: Doing): void {
    this.time += dt;
    this.moodAge = mood ? this.moodAge + dt : 0;
    const shooting = pull !== null || (loosed !== null && loosed < FOLLOW);
    this.up += ((shooting ? 1 : 0) - this.up) * ease(shooting ? 14 : 6, dt);
    const { up } = this;
    const { want, bob } = idle(this.time, mood, this.moodAge);
    this.pose = blend(this.pose, want, ease(14, dt));

    // The whole upper body leans with the aim, so the arms stay as they are.
    const lean = clamp(aim.pitch * RAD, -BEND, BEND);
    const pose = [...this.pose];
    for (const at of [AT.yaw, AT.pitch, AT.roll]) pose[at] = pose[at]! * (1 - up);
    pose[AT.roll]! -= lean * up;
    const trunk = trunkOf(pose, bob * (1 - up));
    const { bones, mouth } = this.body;
    setTrunk(bones, trunk);

    const grip = GRIP.clone();
    grip.x += BENT * (1 - smooth((pull ?? 1) / 0.7));
    const raised = grip.applyQuaternion(trunk.chestTurn).add(trunk.chest);
    const ready = turn && !mood;
    const left = (ready ? READY.clone() : freeHandOf(pose)).lerp(raised, up);
    setArm(bones, 'L', trunk, left, new Vector3(-0.6, -0.8, 0.3));
    this.bow.position.copy(bones.handL.position);
    this.bow.quaternion.copy(ready ? AT_READY : AT_SIDE).slerp(trunk.chestTurn.clone().multiply(TO_LEFT), up);
    this.held.draw(pull, loosed, golden);

    const back = new Vector3(0, 0, this.held.nock.position.z);
    // The hand springs back from the string as the arrow goes.
    if (loosed !== null) back.set(0, -0.05 * smooth(loosed / 0.3), 0.62 + 0.2 * smooth(loosed / 0.12));
    const right = handOf(pose).at.lerp(back.applyQuaternion(this.bow.quaternion).add(this.bow.position), up);
    setArm(bones, 'R', trunk, right, new Vector3(0.5, -0.7, 0.5).lerp(new Vector3(1, 0.2, 0.1), up));

    const apart = turn ? APART.shoot : APART.stand;
    const feet = [apart, -apart].map((x): Foot => ({ at: { x, y: 0, z: 0 }, lift: 0, yaw: 0, planted: true }));
    feet.forEach((f, i) => setLeg(bones, i as 0 | 1, trunk, f, { hop: mood === 'cheer' ? bob : 0, jump: 0, run: 0 }));

    const sad = mood === 'droop';
    const look = turn && !mood ? turned(SIDEWAYS * (0.82 + 0.13 * up), lean * up) : turned(0, sad ? -0.6 : 0);
    setHead(bones, trunk, look, Math.sin(this.time * 1.7) > 0.995 ? 0.12 : 1);
    mouth.position.y = sad ? MOUTH_Y.frown : MOUTH_Y.smile;
    mouth.rotation.z = sad ? 0 : Math.PI;
  }
}

/** The bow's turn when it is up, and when it hangs beside the leg. */
const TO_LEFT = turned(SIDEWAYS, 0);
const AT_SIDE: Quaternion = turned(0.2, -0.25, 0.12);
/** One's own turn: the bow already before the body, pointing at the grass ahead. */
const READY = new Vector3(-0.42, 1.06, -0.3);
const AT_READY = turned(SIDEWAYS, -0.5);
