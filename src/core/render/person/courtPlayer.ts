import { Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3, type Object3D } from 'three';
import type { CorePlayerView, HitKind } from '../../game.ts';
import { v3, type Vec3 } from '../../vec.ts';
import { clamp, ease, mix, smooth } from '../ease.ts';
import { TEAM_COLORS, type Mood, type NextHit } from '../player.ts';
import { busy, glad, habit, sad } from './acts.ts';
import { alive, STAND, type Channels, type Part } from './channels.ts';
import { Flow } from './flow.ts';
import { Gaze } from './gaze.ts';
import { Mover } from './mover.ts';
import { Person } from './person.ts';
import { Stride } from './stride.ts';
import { HIGH, blend, channelsOf, contactOf, feetOf, gripTurn, nearest, onto, poseOf, restOf, strokeAt, turnOf, upOf, type Contact, type Pose, type Sides } from './strokes.ts';
import { SwingTrack, type Style, type SwingKind } from './swingTrack.ts';
import type { Edge } from '../swoosh.ts';

/** What else a player minds: `ball` to look at, and `held` while it is in their hand. `pause`: nothing is in play. */
export interface Around { ball: Vec3 | null; held: Vec3 | null; pause?: boolean }

/** A match may have a player this far from where the ball can be met and still mean to get there, m. */
const NEARBY = 1.6;
/** For a hit that is certain the figure may run on ahead of the match, this far at most, m. */
const AHEAD = 3;
/** From the hand to the middle of a racket that does not say, m. */
const RACKET = 0.65;
/** From the middle of a racket's head to its ends, for one that does not say, m; and when in a swing, from the hit, it goes fast enough to be worth following, s. */
const HEAD = 0.2;
const FAST = [-0.2, 0.26] as const;
/** A small hop as the other side hits, ready to go either way. */
const SPLIT_STEP = { sec: 0.28, high: 0.075 } as const;
/** How far the hips and the chest turn the way they run, rad, and how quickly, per second; and how far the toes of someone standing point outwards. */
const TURN = { hips: 0.95, chest: 0.42, rate: 9, out: 0.2, outRate: 20 } as const;
/** How quickly the feet get to another stance, per second. */
const STANCE_RATE = 15;
/** How quickly the racket gets to where it is wanted between swings, per second. */
const RACKET_RATE = 11;
/** How far a swing goes on, by what was hit; 1 is all the way. */
const FAR: Record<HitKind, number> = { smash: 1, drop: 0.42, save: 0.8, offBalance: 0.7 };
/** Partners this near each other tap rackets after a point they have won, if both are free `within` so many s: `from` and `to` s after they set off, standing `apart` m from the middle. */
const TAP = { near: 3.6, within: 0.4, from: 0.3, at: 0.78, to: 1.15, apart: 0.62 } as const;
/** The racket may slide this far in the hand in the picture of the hit, m. */
const SLIDE = 0.055;
/** How much higher the hand is then, m. */
const VAIN = 0.26;
/** Nor do they start before the ball is past: the wind-up lasts longer, and the arm comes through faster. */
const inVain = (u: number): number => (u < -0.3 || u >= 0 ? u : u < -0.14 ? mix(-0.3, -0.22, (u + 0.3) / 0.16) : mix(-0.22, 0, (u + 0.14) / 0.14));
/** The ball to serve with is there once the free hand is this near to it, m, or after so long, s. */
const CATCH = { near: 0.05, sec: 0.75 } as const;
/** Nobody comes down from a jump faster than this, m/s, though the next ball is on its way already. */
const FALL = 3.4;
/** From the shoulder, what the free hand can get to, m, no further back than `back`; and how long it takes to take hold of the racket or let go, s. */
const FREE_HAND = { far: 0.62, back: -0.12, sec: 0.09 } as const;
/** They have waited this long before they do something else than wait, s. */
const IDLE_SEC = 1.4;

interface Spot { x: number; z: number }

const UP = new Vector3(0, 1, 0);
/** The racket held up for joy, and hanging down. */
const RAISED = gripTurn(new Vector3(0.18, 1, -0.22), new Vector3(0, 0, -1));
const HANGING = gripTurn(new Vector3(0.12, -0.86, -0.5), new Vector3(1, 0, 0));
/** The racket hand while the other one is busy with joy, up and down. */
const PUMP = (t: number): Part => ({ rx: 0.33, ry: 1.68 + 0.13 * Math.sin(t * 9), rz: -0.16, rex: 1, rey: -0.6, rez: 0.1 });
/** Looks at the strings and puts them straight. */
const STRINGS: Part = { rx: 0.2, ry: 1.0, rz: -0.36, nbend: 0.34, nyaw: 0.1, hook: 1, focus: 0.3 };
const STRINGS_TURN = gripTurn(new Vector3(-0.5, 0.8, -0.2), new Vector3(0, 0.3, 1));

/**
 * A player of tennis or badminton. The match says where they are and what they hit; the figure runs there, stands beside the ball
 * and swings to meet it. Its forward is -z, and it is right-handed.
 */
export class CourtPlayer {
  readonly group = new Group();
  private readonly person: Person;
  private readonly mover: Mover;
  private readonly racket = new Group();
  private readonly marker: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly team: 0 | 1;
  private readonly face: 1 | -1;
  private readonly tall: number;
  /** From the hand to the middle of the racket's head, in the person's own m. */
  private readonly reach: number;
  /** The ends of the racket's head, as far up as they are from the hand, m. */
  private readonly head: readonly [number, number];
  private readonly stride = new Stride();
  private readonly track: SwingTrack;
  private readonly gaze = new Gaze();
  /** What the body does when it does not swing, and how the racket is held then. */
  private readonly flow: Flow;
  private readonly turn: Quaternion;

  /** The pose shown, the one it is coming from, and how far it is on the way, 0..1, which takes `fadeSec`. */
  private pose: Pose;
  private from: Pose;
  private fade = 1;
  private fadeSec = 0.16;
  private lastSwing: number | null = null;
  private lastKind: SwingKind | null = null;
  private readonly sides: Sides = new Map();
  private contact: Contact | null = null;
  private far = 1;

  private time = 0;
  private sinceSplit: number = SPLIT_STEP.sec;
  private waited = 0;
  private runTurn = 0;
  /** Where the feet belong, right and left, from the hips. */
  private readonly spots = [{ x: 0.2, z: 0 }, { x: -0.2, z: 0 }] as [Spot, Spot];
  /** How far the right and the left foot are turned out, rad. */
  private readonly out = [TURN.out, TURN.out] as [number, number];
  private hold = 0;
  /** How much the left hand holds the racket too, 0..1. */
  private second = 0;
  /** How high they are off the floor, m. */
  private air = 0;
  /** For how long there has been a ball to hold, s, and whether the hand has got to it. */
  private holding = 0;
  caught = false;
  private mood: Mood | null = null;
  /** The mood being shown, how much of it, 0..1, and for how long, s. It outlasts `mood` while it fades. */
  private acting: Mood = 'cheer';
  private actK = 0;
  private actAge = 0;
  /** For how long they have been glad or sad by themselves, s. */
  private joyAge = 0;
  /** Glad, or sad, and not in the middle of something. */
  private showing = false;
  /** Where they go to meet their partner, in the court, which way the partner is from there, how long ago they set off, s, and whether they have met after this point. */
  private meet: { at: Vec3; way: Vector3 } | null = null;
  private meetAge = 0;
  private met = false;

  /** `racket`: its origin is the hand, its +y runs from the grip to the head; `userData.middle` is how far it is to the middle of the head. */
  constructor(readonly slot: number, racket: Object3D, readonly style: Style) {
    this.team = slot < 2 ? 0 : 1;
    this.face = this.team === 0 ? 1 : -1; // team 0 plays from +z, facing -z
    this.person = new Person(slot, 'court');
    this.mover = new Mover(this.person);
    this.mover.steady = true;
    this.tall = this.person.who.tall;
    this.reach = (typeof racket.userData.middle === 'number' ? racket.userData.middle : RACKET) / this.tall;
    const [middle, half] = [this.reach * this.tall, typeof racket.userData.half === 'number' ? racket.userData.half : HEAD];
    this.head = [middle - half, middle + half];
    this.track = new SwingTrack(this.team, style);
    const ready = restOf(style, false);
    this.pose = [...ready];
    this.from = [...ready];
    this.flow = new Flow(channelsOf(ready));
    this.turn = turnOf(ready);
    this.time = slot * 1.9;
    this.racket.name = 'racket';
    this.racket.add(racket);
    this.person.props.add(this.racket);
    this.person.group.rotation.y = this.face === 1 ? 0 : Math.PI;
    this.group.add(this.person.group);

    // on the floor under everyone, brighter under whoever plays the next hit
    this.marker = new Mesh(
      new RingGeometry(0.44, 0.52, 48),
      new MeshBasicMaterial({ color: TEAM_COLORS[this.team], transparent: true, depthWrite: false }),
    );
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.018;
    this.group.add(this.marker);
  }

  /** Forget motion state (called while the slot is hidden) so a reshown player starts neutral. */
  reset(): void {
    const ready = restOf(this.style, false);
    this.stride.reset();
    this.track.reset();
    this.mover.reset();
    this.gaze.reset();
    this.flow.put(channelsOf(ready));
    this.turn.copy(turnOf(ready));
    this.pose = [...ready];
    this.fade = 1;
    this.lastSwing = this.lastKind = this.mood = this.meet = null;
    this.met = this.showing = false;
    this.sides.clear();
    this.actK = this.waited = this.runTurn = this.hold = this.second = this.air = 0;
    this.far = 1;
    this.holding = 0;
    this.caught = false;
  }

  /** How they take the point just played, until told otherwise; null for back to the game. */
  setMood(mood: Mood | null): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.meet = null;
    this.met = this.showing = false;
    if (!mood) return;
    this.acting = mood;
    this.actAge = this.joyAge = 0;
  }

  /** The ball has just left this player's racket at `pos`. */
  hit(pos: Vec3, kind?: HitKind): void {
    this.track.hit(pos);
    this.far = kind ? FAR[kind] : 1;
  }

  update(p: CorePlayerView, next: NextHit | null, dt: number, around: Around = { ball: null, held: null }): void {
    this.time += dt;
    this.swing(p, next, dt, around.held !== null);
    // A swing or a stumble comes first.
    this.air = Math.max(this.track.jump(), this.air - FALL * dt, 0);
    this.act(this.mood !== null && this.track.time === null && p.swinging === 0 && !p.stumble, around, dt);
    this.run(p, next, dt, around.held !== null);
    this.settle(p, around, dt);
    this.draw(p, around, dt);
  }

  /** Where the racket's head is in the court, as it was last drawn, while it is swung fast. */
  edge(): Edge | null {
    const u = this.track.time;
    if (u === null || u < FAST[0] || u > FAST[1]) return null;
    this.racket.updateWorldMatrix(true, false);
    const at = (y: number): Vector3 => new Vector3(0, y, 0).applyMatrix4(this.racket.matrixWorld);
    return [at(this.head[0]), at(this.head[1])];
  }

  /** A place in the court, as the player sees it, in their own m. */
  private readonly seen = (p: Vec3): Vector3 => {
    const { x, z } = this.stride.root;
    return new Vector3((p.x - x) * this.face, p.y, (p.z - z) * this.face).divideScalar(this.tall);
  };

  private swing(p: CorePlayerView, next: NextHit | null, dt: number, holding: boolean): void {
    const root = this.stride.placed ? this.stride.root : p.pos;
    const goal = p.goal ?? p.pos;
    // Tennis stands its player to the side the ball is meant to be hit from.
    const settled = next && Math.abs(next.pos.x - goal.x) > 0.3 && Math.hypot(next.pos.x - goal.x, next.pos.z - goal.z) < NEARBY;
    const had = this.track.stand() !== null;
    const was = this.track.time;
    this.track.follow(next, next?.serve ? p.pos : settled ? goal : root, p.swinging > 0, dt, holding);
    if ((this.track.time ?? 0) < 0 && (was ?? 0) >= 0 && next) this.far = 1;
    const { velocity: v } = this.stride;
    if (!had && next && !next.serve && Math.hypot(v.x, v.z) < 1) this.sinceSplit = 0;
  }

  /** Glad since a moment, and free to go to their partner. */
  private get free(): boolean { return this.showing && this.mood === 'cheer' && !this.met && !this.mover.still; }

  /** Two partners who have just won a point go and tap rackets, if they are near each other and both have their hands free. */
  static meet(a: CourtPlayer, b: CourtPlayer): void {
    if (!a.free || !b.free || Math.max(a.actAge, b.actAge) > TAP.within) return;
    const [p, q] = [a.stride.root, b.stride.root];
    const far = Math.hypot(q.x - p.x, q.z - p.z);
    if (far < 0.4 || far > TAP.near) return;
    const k = (far / 2 - TAP.apart) / far;
    const way = new Vector3(q.x - p.x, 0, q.z - p.z).divideScalar(far);
    a.meet = { at: v3(mix(p.x, q.x, k), 0, mix(p.z, q.z, k)), way };
    b.meet = { at: v3(mix(q.x, p.x, k), 0, mix(q.z, p.z, k)), way: way.clone().negate() };
    a.met = b.met = true;
    a.meetAge = b.meetAge = 0;
  }

  private act(on: boolean, around: Around, dt: number): void {
    this.actK = clamp(this.actK + (on ? dt / 0.18 : -dt / 0.2), 0, 1);
    this.showing = on;
    this.meetAge += dt;
    if (this.meetAge > TAP.to) this.meet = null;
    if (on) {
      this.actAge += dt;
      this.joyAge = this.tapping ? 0 : this.joyAge + dt;
    }
    this.waited = around.pause && this.mood === null && this.track.time === null && !around.held && this.stride.run < 0.03 ? this.waited + dt : 0;
  }

  /** `serving`: the ball is already at the place to serve from. */
  private run(p: CorePlayerView, next: NextHit | null, dt: number, serving: boolean): void {
    const { track, stride, tall, face } = this;
    const stand = next?.waiting ? null : track.stand();
    let goal = p.goal ?? p.pos;
    const hitIn = Math.max(0, (next?.inSec ?? 0) - 0.1);
    let arriveIn: number | null = serving ? 0.25 : stand ? hitIn : null;
    if (stand && (next?.sure || Math.hypot(goal.x - stand.x, goal.z - stand.z) < NEARBY)) {
      const k = Math.min(1, AHEAD / Math.max(1e-6, Math.hypot(stand.x - p.pos.x, stand.z - p.pos.z)));
      goal = v3(mix(p.pos.x, stand.x, k), 0, mix(p.pos.z, stand.z, k));
    }
    if (this.meet) [goal, arriveIn] = [this.meet.at, Math.max(0.1, TAP.at - 0.2 - this.meetAge)];

    const u = track.time;
    // Hips the way they go; straight back they go with quick small steps, facing the net.
    const { velocity: v } = stride;
    const way = Math.hypot(v.x, v.z) > 0.6 ? (-v.x * face) / Math.hypot(v.x, v.z) : 0;
    const inSwing = u === null ? 0 : smooth((u + 0.45) / 0.25) * (1 - smooth((u - 0.2) / 0.2));
    this.runTurn = mix(this.runTurn, way * stride.run * (1 - inSwing), ease(TURN.rate, dt));
    const stance = u !== null && u > -0.5 && u < 0.2 ? feetOf(this.style, track.kind) : serving && this.style === 'tennis' ? feetOf('tennis', 'toss') : null;
    const yaw = stance ? mix(stance.yaw, this.runTurn * TURN.hips, stride.run * (1 - inSwing)) : this.runTurn * TURN.hips;
    const wide = mix(0.2, 0.1, stride.run);
    const stretch = this.contact && u! > -0.3 && u! < 0.2 ? this.contact : { x: 0, z: 0 };
    const placed = stride.placed;
    this.spots.forEach((spot, foot) => {
      const side = foot === 0 ? 1 : -1;
      const [x, z] = stance ? (foot === 0 ? stance.R : stance.L) : [side * wide * Math.cos(yaw), -side * wide * Math.sin(yaw) + 0.02];
      // The feet go along with a stretch, the nearer one further.
      const part = stretch.x * side > 0 || (stretch.z < 0 && z < 0) ? 1 : 0.45;
      const k = placed ? ease(STANCE_RATE, dt) : 1;
      spot.x = mix(spot.x, x + stretch.x * part, k);
      spot.z = mix(spot.z, z + stretch.z * part, k);
    });
    stride.update({
      at: p.pos, goal, arriveIn, yaw: yaw * face, jump: this.air,
      home: (foot, root) => v3(root.x + this.spots[foot].x * tall * face, 0, root.z + this.spots[foot].z * tall * face),
    }, dt);
    this.group.position.set(stride.root.x, 0, stride.root.z);
    // Once it is hit the swing goes on by itself, wherever the player runs.
    if (u === null) this.contact = null;
    else if (u <= 0 || !this.contact) this.contact = contactOf(this.style, track.kind, this.seen(track.ball!), this.reach, this.person.shoulders, track.leap(0) / tall);
  }

  /** How the point was taken, and the way the racket is held for it. */
  private feeling(): { body: Channels; turn: Quaternion } {
    const { actAge: t, slot } = this;
    const { still } = this.mover;
    if (this.acting === 'droop') return { body: { ...STAND, ...busy(sad(slot, t, still), 'R', {}) }, turn: HANGING };
    if (this.tapping) return this.tap(this.meet!.way);
    const joy = glad(slot, this.joyAge, still);
    return { body: { ...STAND, ...(slot % 2 ? busy(joy, 'R', still ? PUMP(0) : PUMP(t)) : joy) }, turn: RAISED };
  }

  private get tapping(): boolean { return this.meet !== null && this.meetAge > TAP.from; }

  /** Rackets together, high up between the two. */
  private tap(way: Vector3): { body: Channels; turn: Quaternion } {
    const to = way.clone().multiplyScalar(this.face);
    const near = 1 - smooth(Math.abs(this.meetAge - TAP.at) / 0.24);
    const turn = clamp(Math.atan2(-to.x, -to.z), -1.3, 1.3);
    const body: Channels = { ...STAND, hyaw: turn * 0.5, cyaw: turn * 0.8, cbend: 0.02, hy: 0.02 * near, smile: 1, open: 0.7, arc: 0.6, eye: 0.7, brow: 0.7, rex: 0.8, rey: -0.8, rez: 0.3 };
    const hand = to.clone().multiplyScalar(0.12 + 0.17 * near).setY(1.4 + 0.14 * near);
    const at = onto(body, hand.addScaledVector(new Vector3(-to.z, 0, to.x), 0.1));
    [body.rx, body.ry, body.rz] = [at.x, at.y, at.z];
    const along = to.clone().multiplyScalar(0.15 + 0.4 * near).setY(0.85);
    return { body, turn: new Quaternion().setFromAxisAngle(UP, -body.cyaw).multiply(gripTurn(along, to)) };
  }

  /** What they do while they wait. */
  private idle(holding: boolean): { body: Channels; turn: Quaternion; up: number } {
    const rest = restOf(this.style, holding);
    const body = channelsOf(rest);
    const w = this.waited - IDLE_SEC;
    if (w <= 0 || this.mover.still) return { body, turn: turnOf(rest), up: upOf(rest) };
    // By turns something of their own, and the strings of the racket.
    const calm: Part = { hy: -0.02, hbend: 0.03, cbend: 0.06, nbend: 0, smile: 0.5, focus: 0 };
    if (Math.floor((this.time + this.slot * 2.3) / 7) % 2) return { body: { ...body, ...calm, ...STRINGS }, turn: STRINGS_TURN, up: 0.36 };
    const own = habit(this.slot, this.time);
    return { body: { ...body, ...calm, ...(own ? { ...busy(own, 'R', {}), hook: 0 } : {}) }, turn: turnOf(rest), up: upOf(rest) };
  }

  /** Bring the pose to where it should be, without jumps, and in time for the hit. */
  private settle(p: CorePlayerView, around: Around, dt: number): void {
    const { track, stride } = this;
    const u = track.time;
    const last = this.lastSwing;
    const other = u !== null && this.lastKind !== track.kind;
    if ((u === null) !== (last === null) || other || (u !== null && last !== null && Math.abs(u - last - dt) > 0.03)) {
      this.sides.clear();
      this.from = [...this.pose];
      this.fade = 0;
      this.fadeSec = u === null || u > 0 ? 0.16 : clamp(-u * 0.8, 0.001, 0.16);
    }
    this.lastSwing = u;
    this.lastKind = u === null ? null : track.kind;

    const feels = this.actK > 0 && this.mood !== null;
    const holding = around.held !== null;
    const idle = this.idle(holding);
    const goal = feels ? { ...this.feeling(), up: idle.up } : idle;
    goal.body.rg = 0.92;
    const body = alive(feels && !this.tapping ? this.flow.act(goal.body, this.joyAge, dt) : this.flow.step(goal.body, dt), this.time, 0.35, this.slot);
    this.turn.slerp(nearest(this.turn, goal.turn), ease(RACKET_RATE, dt));
    // The arms and the trunk go with a run.
    const beat = Math.sin(stride.phase * Math.PI * 2) * stride.run * (1 - this.actK);
    const go = stride.run * (1 - this.actK);
    body.cyaw += this.runTurn * TURN.chest + beat * 0.2;
    body.hyaw += this.runTurn * TURN.hips - beat * 0.12;
    body.hook *= 1 - smooth(go * 3);
    body.rx += 0.1 * go;
    body.rz += 0.12 * go - beat * 0.12;
    body.lx -= 0.12 * go;
    body.ly -= 0.04 * go;
    body.lz += 0.14 * go + beat * 0.24;
    body.lg = mix(body.lg, body.hook > 0.5 ? 0.9 : 0.4, Math.max(go, body.hook));
    let want = poseOf(body, this.turn, goal.up);
    if (this.contact && u !== null) {
      // The swing takes over from ready, and gives way to it again.
      const k = u < -0.3 ? smooth((u + 0.55) / 0.25) : u > 0.28 ? 1 - smooth((u - 0.28) / 0.24) : 1;
      const stroke = strokeAt(this.style, track.kind, this.contact.pose, track.vain ? inVain(u) : u, restOf(this.style, track.kind === 'toss'), u > 0 ? this.far : 1, this.sides);
      // Swinging in vain, the racket keeps clear of the ball on its way there.
      if (track.vain) stroke[HIGH]! += VAIN * smooth((u + 0.35) / 0.15) * (1 - smooth((u + 0.07) / 0.07));
      want = blend(want, stroke, k, this.sides, 'in');
    }
    this.fade = this.fadeSec > 0 ? Math.min(1, this.fade + dt / this.fadeSec) : 1;
    this.pose = this.fade < 1 ? blend(this.from, want, smooth(this.fade), this.sides, 'fade') : want;
  }

  private draw(p: CorePlayerView, { ball, held }: Around, dt: number): void {
    const { mover, person, stride, face, tall } = this;
    const { run, phase, push } = stride;
    const u = this.track.time;
    /** How much this is the moment of a hit, when nothing may move the racket off the ball. */
    const loose = u === null ? 1 : smooth(Math.abs(u) / 0.14);
    // Off balance only once the ball has been hit.
    const wobble = (p.stumble ?? 0) * loose;
    const sway = Math.sin((1 - (p.stumble ?? 0)) * 15) * wobble;
    const jump = this.air / tall;
    const c = channelsOf(this.pose);

    // Leaning into the start of a run and back against the end of it.
    const ahead = clamp(-push.z * face * 0.011, -0.22, 0.3) * loose;
    const aside = clamp(-push.x * face * 0.011, -0.26, 0.26) * loose;
    c.cbend += ahead + 0.07 * run * loose + wobble * 0.5;
    c.hbend += ahead * 0.5 + wobble * 0.2;
    c.ctilt += aside + sway * 0.4;
    c.htilt += aside * 0.6;
    this.sinceSplit += dt;
    const split = !mover.still && this.sinceSplit < SPLIT_STEP.sec ? Math.sin((this.sinceSplit / SPLIT_STEP.sec) * Math.PI) * SPLIT_STEP.high * loose : 0;
    const bob = Math.cos(4 * Math.PI * (phase - 0.16)) * -0.03 * run + (1 - run) * (1 - this.actK) * (this.waited > IDLE_SEC ? 0 : Math.sin(this.time * 7) * 0.006);
    c.hy += (bob - run * 0.055 - (p.owner ? 0.01 : 0) - wobble * 0.1) * loose + split + jump;
    if (wobble > 0) { // arms out for balance
      const out = Math.min(1, wobble * 1.6);
      const to: Part = { rx: 0.62, ry: 1.3 - sway * 0.2, rz: -0.12 - sway * 0.25, rex: 0.4, rey: -1, rez: 0.3, lx: -0.62, ly: 1.3 + sway * 0.2, lz: -0.12 + sway * 0.25, hook: 0, eye: 1.1, brow: 0.9, open: 0.5, focus: 0, smile: -0.2 };
      for (const [n, v] of Object.entries(to) as [keyof Channels, number][]) c[n] = mix(c[n], v, out);
    }
    stride.feet.forEach((f, i) => {
      const spot = this.seen(f.at);
      const [side, lift] = [i === 0 ? 1 : -1, f.lift / tall + split * 0.9];
      mover.lifted[i === 0 ? 'R' : 'L'] = !f.planted;
      // A foot turns out only while it is off the floor.
      if (!f.planted) this.out[i] = mix(this.out[i as 0 | 1], TURN.out * (1 - run), ease(TURN.outRate, dt));
      if (i === 0) Object.assign(c, { Rx: spot.x, Rz: spot.z, Ry: Math.max(0, c.Ry) + lift, Rw: f.yaw * face - side * this.out[i as 0 | 1], Rh: f.roll + c.Rh * (1 - run) + split * 5 });
      else Object.assign(c, { Lx: spot.x, Lz: spot.z, Ly: Math.max(0, c.Ly) + lift, Lw: f.yaw * face - side * this.out[i as 0 | 1], Lh: f.roll + c.Lh * (1 - run) + split * 5 });
    });
    this.watch(c, ball, dt);

    mover.over = 0;
    mover.trunk(c);
    const turn = mover.chest.turn.clone().multiply(turnOf(this.pose));
    const along = UP.clone().applyQuaternion(turn);
    const hand = mover.onChest(c.rx, c.ry, c.rz);
    const inHand = held ? this.seen(held) : null;
    const shoulder = mover.onChest(-person.shoulders, 1.375, 0);
    const near = inHand !== null && (this.caught || (inHand.distanceTo(shoulder) < FREE_HAND.far && inHand.z < FREE_HAND.back));
    this.hold = clamp(this.hold + (near ? dt / 0.2 : -dt / 0.15), 0, 1);
    if (inHand) this.lastHeld.copy(inHand);
    const cup = smooth(this.hold);
    const up = upOf(this.pose);
    // The left hand lets go of what it cannot reach.
    const far = hand.clone().addScaledVector(along, up).distanceTo(shoulder);
    const most = dt / FREE_HAND.sec;
    this.second += clamp(clamp(c.hook, 0, 1) * (1 - smooth((far - 0.5) / 0.08)) - this.second, -most, most);
    const hook = this.second * (1 - cup);
    mover.limbs(c, dt, {
      R: { thumb: along, k: 1, at: () => hand.clone() },
      ...(cup > 0.01 ? { L: { thumb: new Vector3(-1, 0.1, 0.1), fingers: new Vector3(0.1, 0.12, -1), k: cup, at: () => this.lastHeld.clone() } }
        : hook > 0.01 ? { L: { thumb: along, k: hook, at: () => mover.grip('R').addScaledVector(along, up) } } : {}),
    });
    this.place(turn, u);
    this.holding = inHand ? this.holding + dt : 0;
    this.caught = inHand !== null && (this.caught || this.holding > CATCH.sec || mover.grip('L').distanceTo(inHand) < CATCH.near);

    this.marker.material.opacity = p.owner ? 0.95 : 0.35;
    this.marker.scale.setScalar(p.owner ? 1.12 + Math.sin(this.time * 9) * 0.04 : 1);
  }
  private readonly lastHeld = new Vector3();

  /** The racket in the hand. In the picture of the hit its middle is on the ball, to the last centimetre. */
  private place(turn: Quaternion, u: number | null): void {
    const { mover, person, racket } = this;
    const grip = mover.grip('R');
    if (u === 0 && this.track.ball) {
      const to = this.seen(this.track.ball).sub(grip);
      const along = UP.clone().applyQuaternion(turn);
      if (to.lengthSq() > 0.01) {
        const far = clamp(to.length() - this.reach, -SLIDE, SLIDE);
        turn = new Quaternion().setFromUnitVectors(along, to.normalize()).multiply(turn);
        grip.addScaledVector(to, far);
      }
    }
    racket.position.copy(person.outside(grip));
    racket.quaternion.copy(turn);
  }

  /** The head turns to the ball, or as the mood has it. */
  private watch(c: Channels, ball: Vec3 | null, dt: number): void {
    const at = ball && !this.mood ? this.seen(ball) : null;
    const close = at !== null && at.distanceTo(new Vector3(c.hx, 1.67 + c.hy, c.hz)) < 0.5;
    if (at && !close) this.eyes.copy(at);
    // too close to look at: go on as before
    this.gaze.step(c, at ? this.eyes : null, dt, this.waited > IDLE_SEC ? 0.3 : 1);
  }
  private readonly eyes = new Vector3(0, 1.5, -5);
}
