import { Group, Vector3 } from 'three';
import { MOUTH_Y, buildBody, type Body } from '../../../core/render/figure/body.ts';
import { ARM, blend, clamp, ease, freeHandOf, handOf, makePose, mix, shoulderOf, smooth, trunkOf, turned, type Pose, type Trunk } from '../../../core/render/figure/pose.ts';
import { setArm, setHead, setLeg, setTrunk } from '../../../core/render/figure/rig.ts';
import type { Foot } from '../../../core/render/figure/stride.ts';
import { LOOKS, type Mood } from '../../../core/render/player.ts';
import { PLAYER_COLORS } from '../colors.ts';
import { LANE } from '../lane.ts';
import { TIMES } from '../match.ts';
import { ballMesh } from './ball.ts';

/** Where the hips are when the run-up starts, as the ball goes, and at the end of the slide: m before the foul line. */
const HIPS = { start: 3.3, release: 0.42, slide: 0.12 } as const;
/** The ball hangs this far to the right of the hips. */
const BESIDE = 0.26;
/** The ball goes this long after the run-up starts, s. */
export const RELEASE = TIMES.run[0];
/** The whole throw, until the arm is up and the bowler has come to rest, s. */
export const THROW_SEC = 2.3;

/** The swinging arm's angle from hanging straight down, + forward, rad, at times into the throw, s. */
const ARC: readonly (readonly [at: number, angle: number])[] = [
  [0, 1.05], [0.3, 0.95], [0.55, 0], [0.84, -1.25], [0.88, -1.25], [RELEASE, 0.12], [1.32, 1.7], [1.55, 2.5], [2.1, 2.5],
];
/** The four steps: which foot, when it leaves and lands, s, and where, m. Right is foot 0. */
const STEPS: readonly { foot: 0 | 1; from: number; to: number; z: number; x: number }[] = [
  { foot: 0, from: 0.06, to: 0.3, z: 2.55, x: 0.1 },
  { foot: 1, from: 0.3, to: 0.54, z: 1.75, x: -0.1 },
  { foot: 0, from: 0.54, to: 0.78, z: 0.95, x: 0.06 },
  { foot: 1, from: 0.76, to: 0.98, z: 0.35, x: -0.02 },
];
const APART = 0.13;
const CHEER = { rate: 6.6, hop: 0.2, calmSec: 2.4, least: 0.35 } as const;

function armAngle(t: number): number {
  const i = ARC.findIndex(([at]) => at >= t);
  if (i < 0) return ARC.at(-1)![1];
  if (i === 0) return ARC[0]![1];
  const [a, b] = [ARC[i - 1]!, ARC[i]!];
  const k = (t - a[0]) / (b[0] - a[0]);
  // From rest to rest, except around the moment the ball goes: the arm gathers speed until then, and swings on through.
  return mix(a[1], b[1], b[0] === RELEASE ? k ** 1.6 : a[0] === RELEASE ? k : smooth(k));
}

/** `throwing`: how long ago the run-up began, s, or null when standing. `holds`: has a ball. */
export interface Doing { throwing: number | null; holds: boolean; mood: Mood | null }

interface Moves { want: Pose; feet: Foot[]; z: number; bob: number; run: number }

/** A player at the lane. Its forward is -z; it bowls with the right hand. */
export class Bowler {
  readonly group = new Group();
  readonly ball: Group;
  private readonly body: Body;
  private pose: Pose;
  private time: number;
  private moodAge = 0;
  private z: number = HIPS.start;
  private line = 0;

  constructor(slot: number) {
    const color = PLAYER_COLORS[slot]!;
    this.time = slot * 1.7; // so that they do not all breathe and blink together
    this.body = buildBody(this.group, { ...LOOKS[slot]!, team: color });
    this.ball = ballMesh(color).group;
    this.group.add(this.ball);
    this.pose = this.ready(false);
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
    this.pose = this.ready(false);
    this.moodAge = 0;
  }

  update(dt: number, { throwing: t, holds, mood }: Doing): void {
    this.time += dt;
    this.moodAge = mood ? this.moodAge + dt : 0;
    const m = t !== null ? this.thrown(t) : this.standing(holds, mood);
    // The throw itself is not blended: the ball must be where the lane takes it over.
    this.pose = t !== null && t > 0.2 ? m.want : blend(this.pose, m.want, ease(14, dt));
    this.group.position.z = m.z;

    const { bones, mouth } = this.body;
    const trunk = trunkOf(this.pose, m.bob);
    setTrunk(bones, trunk);
    let hand = handOf(this.pose).at;
    let down = new Vector3(0, -1, 0);
    if (t !== null) {
      ({ hand, down } = swung(trunk, t));
      hand.addScaledVector(this.miss(), smooth((t - 0.88) / (RELEASE - 0.88)) * (1 - smooth((t - RELEASE) / 0.25)));
    }
    setArm(bones, 'R', trunk, hand, new Vector3(0.5, -0.7, 0.5));
    setArm(bones, 'L', trunk, freeHandOf(this.pose), new Vector3(-0.6, -0.8, 0.3));
    m.feet.forEach((f, i) => setLeg(bones, i as 0 | 1, trunk, f, { hop: mood === 'cheer' ? m.bob : 0, jump: 0, run: m.run }));
    setHead(bones, trunk, turned(0, mood === 'droop' ? -0.6 : 0), Math.sin(this.time * 1.7) > 0.995 ? 0.12 : 1);
    const sad = mood === 'droop';
    mouth.position.y = sad ? MOUTH_Y.frown : MOUTH_Y.smile;
    mouth.rotation.z = sad ? 0 : Math.PI;

    this.ball.visible = holds;
    const hangs = t === null ? 0 : smooth(t / 0.4);
    this.ball.position.copy(CRADLED).lerp(hand.clone().addScaledVector(down, IN_HAND), hangs);
  }

  /** How far beside the lane's starting place the arm alone would let go of the ball, as the figure sees it. */
  private miss(): Vector3 {
    const m = this.thrown(RELEASE);
    const { hand, down } = swung(trunkOf(m.want, m.bob), RELEASE);
    const place = new Vector3(this.line, LANE.ball + 0.01, -0.05).sub(new Vector3(this.group.position.x, 0, m.z));
    return place.applyAxisAngle(new Vector3(0, 1, 0), -this.group.rotation.y).sub(hand.addScaledVector(down, IN_HAND));
  }

  private thrown(t: number): Moves {
    const k = clamp(t / RELEASE, 0, 1);
    const run = 0.45 * (1 - smooth((t - 0.8) / 0.25));
    const z = mix(this.z, HIPS.release, clamp((k - 0.04) / 0.96, 0, 1) ** 1.12) - HIPS.slide * smooth((t - RELEASE) / 0.35);
    const low = smooth((t - 0.62) / 0.45);
    const up = smooth((t - 1.3) / 0.5);
    const back = smooth((t - 0.4) / 0.35);
    return {
      z, run, bob: Math.cos(t * 26) * 0.012 * run, feet: this.steps(t, z),
      want: makePose({
        yaw: -0.35 * smooth((t - 0.5) / 0.35) + 0.55 * smooth((t - 0.95) / 0.3),
        pitch: mix(0.12, 0.88, low) - 0.42 * up,
        roll: -0.12 * low,
        drop: mix(0.02, 0.32, low) - 0.12 * up,
      }, [HELD.x, HELD.y, HELD.z], [0, 1, 0], [0, 0, -1], [mix(-0.13, -0.62, back), mix(1.08, 1.12, low), mix(-0.3, 0.02, back)]),
    };
  }

  private steps(t: number, hips: number): Foot[] {
    const feet = [APART, -APART].map((x) => ({ x, z: this.z, lift: 0, planted: true }));
    for (const s of STEPS) {
      const f = feet[s.foot]!;
      const k = clamp((t - s.from) / (s.to - s.from), 0, 1);
      if (k <= 0) continue;
      f.z = mix(f.z, s.z, smooth(k));
      f.x = mix(f.x, s.x, k);
      f.planted = k === 1;
      f.lift = Math.sin(k * Math.PI) * 0.1;
    }
    const [right, left] = feet as [typeof feet[0], typeof feet[0]];
    left.z = mix(left.z, 0.16, smooth((t - 0.98) / 0.3)); // the slide
    const trail = smooth((t - 0.88) / 0.3); // the right leg swings out behind the left
    if (trail > 0) {
      right.z = mix(right.z, 0.98, trail);
      right.x = mix(right.x, -0.3, trail);
      right.lift = 0.05 * trail;
      right.planted = false;
    }
    return feet.map((f) => ({ at: { x: f.x, y: 0, z: f.z - hips }, lift: f.lift, yaw: 0, planted: f.planted }));
  }

  private standing(holds: boolean, mood: Mood | null): Moves {
    const feet: Foot[] = [APART, -APART].map((x) => ({ at: { x, y: 0, z: 0 }, lift: 0, yaw: 0, planted: true }));
    const m: Moves = { want: this.ready(holds), feet, z: this.z, bob: 0, run: 0 };
    const age = this.moodAge;
    if (mood === 'cheer') {
      const beat = Math.abs(Math.sin(age * CHEER.rate));
      m.bob = beat * CHEER.hop * Math.max(CHEER.least, 1 - age / CHEER.calmSec);
      m.want = makePose({ yaw: Math.sin(age * CHEER.rate) * 0.22, pitch: -0.12, drop: 0.1 * (1 - beat) }, [0.4, 1.8, -0.1], [0.12, 1, -0.12], [0, 0, -1], [-0.4, 1.78, -0.12]);
    } else if (mood === 'droop') {
      m.want = makePose({ yaw: Math.sin(age * 1.8) * 0.1, pitch: 0.4, drop: 0.06 }, [0.33, 0.86, -0.2], [0.1, -0.9, -0.4], [1, 0, 0], [-0.32, 0.84, -0.2]);
    }
    return m;
  }

  private ready(holds: boolean): Pose {
    const breath = Math.sin(this.time * 2.2) * 0.008;
    if (holds) return makePose({ yaw: 0.06, pitch: 0.1, drop: 0.02 }, [HELD.x, HELD.y + breath, HELD.z], [1, 0, 0], [0, 1, 0], [-0.13, HELD.y + breath, HELD.z]);
    return makePose({ yaw: Math.sin(this.time) * 0.05, pitch: 0, drop: 0.01 }, [0.33, 0.84 + breath, -0.03], [0, 1, 0], [0, 0, -1], [-0.33, 0.84 + breath, -0.03]);
  }
}

/** The swinging arm `t` s into a throw: the hand, and which way the ball hangs from it. */
function swung(trunk: Trunk, t: number): { hand: Vector3; down: Vector3 } {
  const angle = armAngle(t);
  const down = new Vector3(0.05, -Math.cos(angle), -Math.sin(angle)).normalize();
  const long = ARM * mix(0.8, 1, smooth(t / 0.5)) * (1 - 0.25 * smooth((t - 1.35) / 0.3));
  return { hand: shoulderOf(trunk, 1).addScaledVector(down, long).lerp(HELD, 1 - smooth(t / 0.32)), down };
}

/** The right hand under the ball before the throw, and the ball between both hands. */
const HELD = new Vector3(0.15, 1.08, -0.3);
const CRADLED = new Vector3(0.01, 1.17, -0.35);
/** From the hand to the middle of the ball hanging from it, m. */
const IN_HAND = 0.1;
