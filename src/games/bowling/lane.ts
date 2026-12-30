import type { Collider, ColliderDesc, RigidBody, World } from '@dimforge/rapier3d-deterministic-compat';
import { v3, type Vec3 } from '../../core/vec.ts';
import { BLOCK, blockX, distanceTo, STOPPED, type Block } from './course.ts';

/**
 * One lane with its pins and a ball, in a physics engine. Real sizes, in m, kg and s. The bowler is at +z, the foul
 * line at z = 0 and the front pin at z = -head; +x is the bowler's right.
 */
export const LANE = { head: 18.288, half: 0.527, gutter: 0.235, ball: 0.1085, end: -(18.288 + 0.86) } as const;
/** Pins 1 to 10, as bowlers number them. */
export const SPOTS: readonly { x: number; z: number }[] = [0, 1, 2, 3].flatMap((row) =>
  Array.from({ length: row + 1 }, (_, i) => ({ x: (i - row / 2) * 0.3048, z: -(LANE.head + row * 0.264) })));
const INCH = 0.0254;
/** A pin's outline from the floor up: height and radius. */
export const PIN: readonly (readonly [y: number, r: number])[] = ([
  [0, 2.031], [0.75, 2.828], [2.25, 3.906], [3.375, 4.51], [4.5, 4.766], [5.875, 4.563], [7.25, 3.703], [8.625, 2.472], [9.375, 1.965],
  [10, 1.797], [10.875, 1.87], [11.75, 2.094], [12.625, 2.406], [13.5, 2.547], [14.3, 2.1], [14.8, 1.2], [15, 0],
] as const).map(([y, wide]) => [y * INCH, (wide * INCH) / 2]);

/** The physics moves in steps of this long, whatever the frame rate: only then is the same throw always the same. */
export const STEP = 1 / 120;
const PIN_BODY = { mass: 1.53, middle: 0.1473, tumble: 0.011, twirl: 0.0017, bounce: 0.72, grip: 0.25, drag: 0.25 } as const;
const BALL = { mass: 6.35, bounce: 0.55, /** how much of a full roll it has when it lands */ roll: 0.5 } as const;
/**
 * How well the lane grips the ball: hardly on the oil, and well on the dry part, where it then curls. Late and sharply: over a
 * longer way each small difference in the arm's speed took a curve somewhere else, and it was never worth throwing.
 */
export const GRIP = { oil: 0.005, dry: 0.8, pins: 0.2, dryFrom: -16 } as const;
const STILL = { move: 0.03, turn: 0.15, steps: 30 } as const;
/** The count is made at the latest this long after the ball got to the pins, and after it was thrown. */
const LONGEST = { hit: 7, throw: 14 } as const;
/** A pin leaning further than this has fallen (the cosine of its tilt), as has one this far below the lane. */
const FALLEN = { lean: 0.75, y: -0.05 } as const;
/** One leaning further than this is about to (3 degrees): of those that did, hardly any stayed up. */
const TIPS = 0.9985;
/** A pin that moves faster than this has been hit, m/s. */
const HIT = 0.3;

/** What the blocks of a lane with obstacles are like; the ball touches one when it is this near, m. */
const SOLID = { grip: 0.3, bounce: 0.6, touch: 0.006 } as const;

/** `x`: where on the foul line. `angle`: rad, + to the right. `speed`: m/s. `spin`: rad/s, + curls to the left. */
export interface Throw { x: number; angle: number; speed: number; spin: number }
/** What a player can do: how far from the middle, how much to a side, how fast and how much spin. */
export const LIMITS = { x: 0.42, angle: 0.07, slowest: 5.5, fastest: 10.5, spin: 16 } as const;
/** A patch of glue on the lane: its middle, m, and how many times as large as usual it is. */
export interface Goo { x: number; z: number; size: number }
/** What items do to a ball and its lane. `burst`: how hard it pushes the pins apart as it gets to them, one of BURSTS. `beside`: so far beside it goes another ball just like it, m. `wind`: pushes it aside, m/s², + = to the right. */
export interface Spell { burst?: 1 | 2; beside?: readonly number[]; wind?: number; goo?: readonly Goo[] }
/** How far around the ball it reaches, m, and how fast a pin right beside it flies off, m/s: weaker further off. */
export const BURSTS = { 1: { reach: 0.65, speed: 1.4 }, 2: { reach: 0.7, speed: 2 } } as const;
/** The glue: how far to the sides and along the lane it goes, m, and what is left of the speed of a ball whose middle rolls into it. */
export const GOO = { wide: 0.2, long: 0.5, slows: 0.25 } as const;
/** The wind does not get in between the pins, m. */
const SHELTER = -18;
/** A steered ball: how fast it goes to a side at most, m/s, how soon it does, 1/s, and how near the edge of the lane it can be steered, m. */
export const STEER = { speed: 0.42, soon: 6, edge: 0.4 } as const;
/** How near the middle of a ball is to that of a pin as it touches it, m. */
const TOUCH = 0.172;
/** `turn`: a quaternion x, y, z, w. */
export interface Body { pos: Vec3; turn: readonly [number, number, number, number] }

type Physics = typeof import('@dimforge/rapier3d-deterministic-compat');
let physics: Physics | null = null;

/** Must be done before the first Lane. It is a few MB, so it is only fetched for bowling. */
export async function loadPhysics(): Promise<void> {
  if (physics) return;
  const engine = await import('@dimforge/rapier3d-deterministic-compat');
  await engine.init();
  physics = engine;
}

function engine(): Physics {
  if (!physics) throw new Error('loadPhysics() has not finished');
  return physics;
}

function hull(rows: readonly (readonly [number, number])[]): ColliderDesc {
  const sides = 14;
  const points = rows.flatMap(([y, r]) => r === 0 ? [0, y, 0] : Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }).flat());
  return engine().ColliderDesc.convexHull(new Float32Array(points))!;
}

function bodyOf(b: RigidBody): Body {
  const p = b.translation();
  const q = b.rotation();
  return { pos: v3(p.x, p.y, p.z), turn: [q.x, q.y, q.z, q.w] };
}

export class Lane {
  private readonly world: World;
  private readonly pins: (RigidBody | null)[];
  /** The ball that was thrown first, and those beside it. */
  private readonly balls: { body: RigidBody; shape: Collider; burst: boolean; stuck: boolean }[] = [];
  /** Where a steered ball is told to go: -1, to the left, to 1; null for any other. */
  private steered: number | null = null;
  private steps = 0;
  private hitStep: number | null = null;
  /** The same for the last of the balls. */
  private allStep: number | null = null;
  private stillFor = 0;
  private readonly sliding: { block: Block; body: RigidBody }[] = [];
  /** How many steps the ball has made no way towards the pins. */
  private stoppedFor = 0;
  private touching = false;
  private touches = 0;

  /** `up`: which pins stand. `blocks`: what stands on the lane, and how many steps ago its turn began. */
  constructor(up: readonly boolean[], private readonly blocks: readonly Block[] = [], private blockSteps = 0, private readonly spell: Spell = {}) {
    const { World } = engine();
    this.world = new World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = STEP;
    this.world.numSolverIterations = 8;
    this.build();
    for (const b of blocks) this.put(b);
    this.pins = SPOTS.map((spot, i) => (up[i] ? this.stand(spot) : null));
  }

  private put(block: Block): void {
    const { ColliderDesc, CoefficientCombineRule: Rule, RigidBodyDesc } = engine();
    const [hy, half] = [BLOCK.high / 2, (block.turn ?? 0) / 2];
    const body = this.world.createRigidBody((block.slide ? RigidBodyDesc.kinematicPositionBased() : RigidBodyDesc.fixed())
      .setTranslation(blockX(block, this.blockSteps * STEP), hy, block.z).setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }));
    this.world.createCollider(ColliderDesc.cuboid(block.wide / 2, hy, BLOCK.thick / 2).setFriction(SOLID.grip).setRestitution(SOLID.bounce)
      .setFrictionCombineRule(Rule.Average).setRestitutionCombineRule(Rule.Average), body);
    if (block.slide) this.sliding.push({ block, body });
  }

  private build(): void {
    const { ColliderDesc, CoefficientCombineRule: Rule } = engine();
    const { half, gutter, end } = LANE;
    const long = 13; // half the length: on beyond the foul line
    const block = (hx: number, hy: number, hz: number, x: number, y: number, z: number, grip: number, bounce: number): void => {
      this.world.createCollider(ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip).setRestitution(bounce)
        .setFrictionCombineRule(Rule.Multiply).setRestitutionCombineRule(Rule.Multiply));
    };
    block(half, 0.1, long, 0, -0.1, end + long, 1, 0);
    for (const s of [-1, 1]) {
      block(gutter / 2, 0.1, long, s * (half + gutter / 2), -0.19, end + long, 0.5, 0.2);
      block(0.05, 0.5, 10, s * (half + gutter + 0.05), -0.5, end + long, 0.3, 0.3);
      block(0.05, 0.6, 1.2, s * (half + gutter + 0.05), 0.4, end + 0.1, 0.4, 0.6); // the walls beside the pins
    }
    block(1, 0.1, 0.8, 0, -0.45, end - 0.8, 0.8, 0.1); // the pit, and the cushion behind it
    block(1, 0.8, 0.1, 0, 0.3, end - 1.1, 0.8, 0.1);
  }

  private stand({ x, z }: { x: number; z: number }): RigidBody {
    const { ColliderDesc, CoefficientCombineRule: Rule, RigidBodyDesc } = engine();
    const { mass, middle, tumble, twirl, bounce, grip, drag } = PIN_BODY;
    const pin = this.world.createRigidBody(RigidBodyDesc.dynamic().setTranslation(x, 0, z).setCcdEnabled(true).setAngularDamping(drag)
      .setAdditionalMassProperties(mass, { x: 0, y: middle, z: 0 }, { x: tumble, y: twirl, z: tumble }, { x: 0, y: 0, z: 0, w: 1 }));
    // A many-sided foot rocks by itself until the pin falls over; a round one stands.
    const foot = ColliderDesc.cylinder(0.01, PIN[0]![1]).setTranslation(0, 0.01, 0);
    for (const shape of [foot, hull(PIN.slice(1, 7)), hull(PIN.slice(6, 10)), hull(PIN.slice(9))]) {
      this.world.createCollider(shape.setDensity(0).setFriction(grip).setRestitution(bounce)
        .setFrictionCombineRule(Rule.Average).setRestitutionCombineRule(Rule.Average), pin);
    }
    return pin;
  }

  bowl(t: Throw): void {
    // One beside it stays on the lane too.
    const most = LANE.half - LANE.ball;
    for (const dx of [0, ...(this.spell.beside ?? [])]) this.send({ ...t, x: dx === 0 ? t.x : Math.min(most, Math.max(-most, t.x + dx)) });
    this.steps = 0;
  }

  private send({ x, angle, speed, spin }: Throw): void {
    const { ColliderDesc, CoefficientCombineRule: Rule, RigidBodyDesc } = engine();
    const body = this.world.createRigidBody(RigidBodyDesc.dynamic().setTranslation(x, LANE.ball + 0.01, -0.05).setCcdEnabled(true)
      .setLinvel(Math.sin(angle) * speed, 0, -Math.cos(angle) * speed)
      .setAngvel({ x: (-speed / LANE.ball) * BALL.roll, y: 0, z: spin }));
    const shape = this.world.createCollider(ColliderDesc.ball(LANE.ball).setMass(BALL.mass).setRestitution(BALL.bounce)
      .setFrictionCombineRule(Rule.Multiply).setRestitutionCombineRule(Rule.Average), body);
    this.balls.push({ body, shape, burst: false, stuck: false });
  }

  step(): void {
    if (this.balls.length > 0) this.steps++;
    for (const b of this.balls) {
      const { z } = b.body.translation();
      b.shape.setFriction(z > GRIP.dryFrom ? GRIP.oil : z > -LANE.head + 0.3 ? GRIP.dry : GRIP.pins);
      if (this.hitStep === null && z < -LANE.head + 0.25) this.hitStep = this.steps;
      this.charm(b);
    }
    if (this.allStep === null && this.balls.length > 0 && this.balls.every((b) => b.body.translation().z < -LANE.head + 0.25)) this.allStep = this.steps;
    this.blockSteps++;
    for (const { block, body } of this.sliding) body.setNextKinematicTranslation({ x: blockX(block, this.blockSteps * STEP), y: BLOCK.high / 2, z: block.z });
    this.world.step();
    if (this.blocks.length > 0) this.feel();
    this.stillFor = this.quiet() ? this.stillFor + 1 : 0;
  }

  /** What items do to a ball on its way. Without any, nothing. */
  private charm(b: Lane['balls'][number]): void {
    const { burst, wind, goo } = this.spell;
    const at = b.body.translation();
    const v = b.body.linvel();
    if (at.y < LANE.ball / 2) return; // in the gutter
    if (this.steered !== null && at.z > SHELTER) {
      const to = this.steered * STEER.speed;
      const x = v.x + (to - v.x) * STEER.soon * STEP;
      b.body.setLinvel({ x: Math.abs(at.x) > STEER.edge && x * at.x > 0 ? 0 : x, y: v.y, z: v.z }, true);
    } else if (wind && at.z > SHELTER) b.body.setLinvel({ x: v.x + wind * STEP, y: v.y, z: v.z }, true);
    if (goo && !b.stuck && goo.some((g) => ((at.x - g.x) / GOO.wide) ** 2 + ((at.z - g.z) / GOO.long) ** 2 < g.size ** 2)) {
      b.stuck = true;
      const w = b.body.angvel();
      b.body.setLinvel({ x: v.x * GOO.slows, y: v.y, z: v.z * GOO.slows }, true);
      b.body.setAngvel({ x: w.x * GOO.slows, y: w.y * GOO.slows, z: w.z * GOO.slows }, true);
    }
    if (burst && !b.burst && at.z < -LANE.head + 0.3) this.explode(b, BURSTS[burst]);
  }

  /** As it touches the first pin all those near it are pushed away from it. */
  private explode(b: Lane['balls'][number], { reach, speed }: { reach: number; speed: number }): void {
    const at = b.body.translation();
    const near = this.pins.flatMap((pin, i) => {
      if (!pin || this.down(i)) return [];
      const p = pin.translation();
      const [dx, dz] = [p.x - at.x, p.z - at.z];
      return [{ pin, p, dx, dz, far: Math.hypot(dx, dz) }];
    });
    if (!near.some((n) => n.far < TOUCH)) return;
    b.burst = true;
    for (const { pin, p, dx, dz, far } of near) {
      if (far >= reach) continue;
      const push = PIN_BODY.mass * speed * (1 - far / reach);
      pin.applyImpulseAtPoint({ x: (dx / far) * push, y: push * 0.25, z: (dz / far) * push }, { x: p.x, y: p.y + 0.25, z: p.z }, true);
    }
  }

  /** Steers the ball: from -1, to the left, to 1. */
  steer(to: number): void {
    this.steered = Math.min(1, Math.max(-1, to));
  }

  /** Whether a ball has burst, or been caught by the glue. */
  get burst(): boolean { return this.balls.some((b) => b.burst); }
  get stuck(): boolean { return this.balls.some((b) => b.stuck); }

  /** Whether the ball touches a block, and whether it still gets anywhere. */
  private feel(): void {
    const [ball] = this.balls;
    if (!ball || this.hitStep !== null) return;
    const { x, y, z } = ball.body.translation();
    const near = y > 0 && this.blocks.some((b) => distanceTo(b, this.blockSteps * STEP, x, z) < LANE.ball + SOLID.touch);
    if (near && !this.touching) this.touches++;
    this.touching = near;
    this.stoppedFor = ball.body.linvel().z > -STOPPED.speed ? this.stoppedFor + 1 : 0;
  }

  /** How many times the ball has run into a block. */
  get bumps(): number {
    return this.touches;
  }

  get ball(): Body | null {
    return this.balls[0] ? bodyOf(this.balls[0].body) : null;
  }

  /** The others that were thrown with it. */
  get beside(): Body[] {
    return this.balls.slice(1).map((b) => bodyOf(b.body));
  }

  /** Pin `i`, from 0; null when it was not set up. */
  pin(i: number): Body | null {
    const p = this.pins[i];
    return p ? bodyOf(p) : null;
  }

  /** Not standing on the lane: fallen, gone, or never set up. */
  down(i: number): boolean {
    const p = this.pins[i];
    if (!p) return true;
    const q = p.rotation();
    return 1 - 2 * (q.x * q.x + q.z * q.z) < FALLEN.lean || p.translation().y < FALLEN.y;
  }

  /** Leaning, and still up: it is about to fall. */
  tips(i: number): boolean {
    const p = this.pins[i];
    if (!p || this.down(i)) return false;
    const q = p.rotation();
    return 1 - 2 * (q.x * q.x + q.z * q.z) < TIPS;
  }

  /** The ball has hit a pin. */
  get struck(): boolean {
    return this.hitStep !== null && this.pins.some((p) => {
      if (!p) return false;
      const v = p.linvel();
      return Math.hypot(v.x, v.y, v.z) > HIT;
    });
  }

  /** How many steps after the throw the ball got to the pins, or passed them in the gutter. */
  get hitAt(): number | null {
    return this.hitStep;
  }

  /** How long ago that was, s. */
  get sinceHit(): number {
    return this.hitStep === null ? 0 : (this.steps - this.hitStep) * STEP;
  }

  /** Nothing moves any more that could fell a pin, so they may be counted. */
  get settled(): boolean {
    if (this.balls.length === 0) return false;
    if (this.stoppedFor * STEP >= STOPPED.sec) return true;
    if (this.steps * STEP >= LONGEST.throw || (this.allStep !== null && (this.steps - this.allStep) * STEP >= LONGEST.hit)) return true;
    return this.stillFor >= STILL.steps;
  }

  /** The ball has gone by the pins or stopped, and no pin on the lane moves. */
  private quiet(): boolean {
    if (this.balls.length === 0 || this.balls.some(({ body }) => body.translation().z > LANE.end && !still(body))) return false;
    return this.pins.every((p) => !p || p.translation().y < -0.2 || still(p));
  }

  /** The engine's memory is not freed by itself. */
  free(): void {
    this.world.free();
  }
}

function still(b: RigidBody): boolean {
  const v = b.linvel();
  const w = b.angvel();
  return Math.hypot(v.x, v.y, v.z) < STILL.move && Math.hypot(w.x, w.y, w.z) < STILL.turn;
}

/** Which of the pins `up` still stand after a throw, all at once. */
export function playOut(up: readonly boolean[], t: Throw, blocks: readonly Block[] = [], from = 0, spell: Spell = {}): boolean[] {
  const lane = new Lane(up, blocks, from, spell);
  lane.bowl(t);
  while (!lane.settled) lane.step();
  const left = up.map((_, i) => !lane.down(i));
  lane.free();
  return left;
}
