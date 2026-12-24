import { Group, Mesh, MeshBasicMaterial, Object3D, RingGeometry, Vector3 } from 'three';
import type { CorePlayerView, GameView } from '../game.ts';
import { createRng, type Rng } from '../rng.ts';
import { v3, type Vec3 } from '../vec.ts';
import { MOUTH_Y, buildBody, type Body, type Look } from './figure/body.ts';
import { AT, blend, clamp, ease, freeHandOf, handOf, makePose, mix, smooth, trunkOf, turned, type Pose, type Triple } from './figure/pose.ts';
import { neckOf, setArm, setHead, setLeg, setTrunk } from './figure/rig.ts';
import { Stride } from './figure/stride.ts';
import { READY, SwingTrack, type NextHit } from './figure/swings.ts';

export type { NextHit } from './figure/swings.ts';
export const TEAM_COLORS = ['#ff6a2b', '#2f86ff'] as const;
/** Each player's own in a sport without teams, by slot. */
export const PLAYER_COLORS = [TEAM_COLORS[0], '#8a4fd8', TEAM_COLORS[1], '#12a594'] as const;

/** What tells the four players apart, by slot. */
export const LOOKS: readonly Omit<Look, 'team'>[] = [
  { skin: '#f0c19a', hair: '#4a2d1c', bun: false, number: 7 },
  { skin: '#8d5a3a', hair: '#1d191d', bun: true, number: 12 },
  { skin: '#f5d2b3', hair: '#c9722e', bun: false, number: 9 },
  { skin: '#c68a5e', hair: '#2b2330', bun: true, number: 21 },
];

/** How a player takes the end of a point. */
export type Mood = 'cheer' | 'droop';

/** `winner`: who won the point just played; null once the next serve is due. */
export const moodAfter = (slot: number, winner: 0 | 1 | null): Mood | null =>
  winner === null ? null : (slot < 2 ? 0 : 1) === winner ? 'cheer' : 'droop';

/** The hit `slot` is about to make, if any. `serve`: how this game's serve starts, from the hand or with a toss. */
export function nextHit(view: GameView, slot: number, serve: 'hand' | 'toss'): NextHit | null {
  const c = view.contact;
  if (c?.slot === slot) {
    if (c.planned) return { ...c.planned, sure: true, ...(c.fooled ? { waiting: true } : {}) };
    return c.swung ? null : { inSec: c.inSec, pos: c.pos, sure: false };
  }
  const p = view.players.find((q) => q.slot === slot);
  return p && serve === 'hand' && view.serveWaitSlot === slot ? { inSec: Infinity, pos: p.pos, sure: false, serve: true } : null;
}

/** What else a player minds: `ball` to look at, and `held` while it is in their hand. */
export interface Around { ball: Vec3 | null; held: Vec3 | null }

/** A match may have a player this far from where the ball can be met and still mean to get there, m. */
const NEARBY = 1.6;
/** For a hit that is certain the figure may run on ahead of the match, this far at most, m. */
const AHEAD = 3;
/** From the hand to the middle of a racket that does not say, m. */
const RACKET = 0.65;
const FREE_ELBOW: Triple = [-0.65, -0.8, 0.25];
const RACKET_ELBOW: Triple = [0.55, -0.85, 0.35];
/** A cheer: its speed, rad/s (a hop each half turn), how high the hops are at first, m, how long they take to calm down, s, and the part of that they never go below. */
const CHEER = { rate: 6.6, hop: 0.24, calmSec: 2.4, least: 0.35 } as const;
/** A small hop as the other side hits, ready to go either way. */
const SPLIT_STEP = { sec: 0.26, high: 0.07 } as const;
const BLINK = { shut: 0.13, every: 1.6, upTo: 2.6 } as const;

/**
 * A player. The match says where they are and what they hit; the figure runs there, stands beside the ball and swings to meet
 * it. Its forward is -z, and it is right-handed.
 */
export class PlayerMesh {
  readonly group = new Group();
  private readonly inner = new Group();
  private readonly body: Body;
  private readonly marker: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly team: 0 | 1;
  private readonly face: 1 | -1;
  private readonly reach: number;
  private readonly rng: Rng;
  private readonly stride = new Stride();
  private readonly track: SwingTrack;

  /** The pose shown, the one it is coming from, and how far it is on the way, 0..1, which takes `fadeSec`. */
  private pose: Pose = [...READY];
  private from: Pose = [...READY];
  private fade = 1;
  private fadeSec = 0.16;
  private lastSwing: number | null = null;

  private time = 0;
  private sinceSplit: number = SPLIT_STEP.sec;
  private blink: number = BLINK.every;
  private look = { yaw: 0, pitch: 0 };
  private mood: Mood | null = null;
  /** The mood being shown, how much of it, 0..1, and for how long, s. It outlasts `mood` while it fades. */
  private acting: Mood = 'cheer';
  private actK = 0;
  private actAge = 0;

  /** `racket`: its origin is the hand, its +y runs from the grip to the head; `userData.middle` is how far it is to the middle of the head. */
  constructor(slot: number, racket: Object3D) {
    this.team = slot < 2 ? 0 : 1;
    this.face = this.team === 0 ? 1 : -1; // team 0 plays from +z, facing -z
    this.rng = createRng(slot + 1);
    this.track = new SwingTrack(this.team);
    this.reach = typeof racket.userData.middle === 'number' ? racket.userData.middle : RACKET;
    this.body = buildBody(this.inner, { ...(LOOKS[slot] ?? LOOKS[0]!), team: TEAM_COLORS[this.team] });
    const { bones } = this.body;
    bones.handR.add(racket);
    for (const [name, bone] of [['hand', bones.handR], ['free-hand', bones.handL], ['foot-0', bones.footR], ['foot-1', bones.footL]] as const) bone.name = name;
    this.inner.rotation.y = this.face === 1 ? 0 : Math.PI;
    this.group.add(this.inner);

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
    this.stride.reset();
    this.track.reset();
    this.pose = [...READY];
    this.fade = 1;
    this.lastSwing = null;
    this.mood = null;
    this.actK = 0;
  }

  /** How they take the point just played, until told otherwise; null for back to the game. */
  setMood(mood: Mood | null): void {
    if (mood === this.mood) return;
    this.mood = mood;
    if (!mood) return;
    this.acting = mood;
    this.actAge = 0;
  }

  /** The ball has just left this player's racket at `pos`. */
  hit(pos: Vec3): void {
    this.track.hit(pos);
  }

  update(p: CorePlayerView, next: NextHit | null, dt: number, around: Around = { ball: null, held: null }): void {
    this.time += dt;
    this.swing(p, next, dt);
    this.run(p, next, dt, around.held !== null);
    // A swing or a stumble comes first.
    this.act(this.mood !== null && this.track.time === null && p.swinging === 0 && !p.stumble, dt);
    this.settle(dt, around.held);
    this.draw(p, around, dt);
  }

  /** A place in the court, as the player sees it. */
  private readonly seen = (p: Vec3): Vector3 => {
    const { x, z } = this.stride.root;
    return new Vector3((p.x - x) * this.face, p.y, (p.z - z) * this.face);
  };

  private swing(p: CorePlayerView, next: NextHit | null, dt: number): void {
    const root = this.stride.root;
    const goal = p.goal ?? p.pos;
    // Tennis stands its player to the side the ball is meant to be hit from.
    const settled = next && Math.abs(next.pos.x - goal.x) > 0.3 && Math.hypot(next.pos.x - goal.x, next.pos.z - goal.z) < NEARBY;
    const had = this.track.stand() !== null;
    this.track.follow(next, next?.serve ? p.pos : settled ? goal : root, p.swinging > 0, dt);
    const { velocity: v } = this.stride;
    if (!had && next && !next.serve && Math.hypot(v.x, v.z) < 1) this.sinceSplit = 0;
  }

  /** `serving`: the ball is already at the place to serve from. */
  private run(p: CorePlayerView, next: NextHit | null, dt: number, serving: boolean): void {
    const stand = next?.waiting ? null : this.track.stand();
    let goal = p.goal ?? p.pos;
    const hitIn = Math.max(0, (next?.inSec ?? 0) - 0.1);
    let arriveIn: number | null = serving ? 0.25 : stand ? hitIn : null;
    if (stand && (next?.sure || Math.hypot(goal.x - stand.x, goal.z - stand.z) < NEARBY)) {
      const k = Math.min(1, AHEAD / Math.max(1e-6, Math.hypot(stand.x - p.pos.x, stand.z - p.pos.z)));
      goal = v3(mix(p.pos.x, stand.x, k), 0, mix(p.pos.z, stand.z, k));
    }
    const yaw = this.pose[AT.yaw]! * 0.6;
    const stretch = this.track.stretch(this.seen, this.reach);
    const lunge = (this.track.kind === 'under' || this.track.kind === 'lowBack') && (stretch.x !== 0 || stretch.z !== 0 || Math.abs(this.track.time ?? 1) < 0.25);
    const wide = mix(0.21, 0.1, this.stride.run);
    this.stride.update({
      at: p.pos, goal, arriveIn, yaw: yaw * this.face, jump: this.track.jump(),
      home: (foot, root) => {
        const side = foot === 0 ? 1 : -1;
        const x = side * wide;
        const z = lunge ? (foot === 0 ? -0.44 : 0.26) : 0.02;
        // The feet go along with a stretch, the nearer one further.
        const part = stretch.x * side > 0 || (stretch.z < 0 && foot === 0) ? 1 : 0.45;
        const at = new Vector3(x * Math.cos(yaw) + z * Math.sin(yaw) + stretch.x * part, 0, -x * Math.sin(yaw) + z * Math.cos(yaw) + (lunge ? 0 : stretch.z * part));
        return v3(root.x + at.x * this.face, 0, root.z + at.z * this.face);
      },
    }, dt);
    this.group.position.set(this.stride.root.x, 0, this.stride.root.z);
  }

  /** Between hits: ready on the toes, the arms going with a run. */
  private idle(): Pose {
    const p = [...READY];
    const { run, phase } = this.stride;
    const beat = Math.sin(phase * Math.PI * 2);
    p[AT.yaw]! += beat * 0.16 * run;
    p[AT.pitch]! += 0.06 * run;
    p[AT.hand]! += 0.05 * run;
    p[AT.hand + 1]! += 0.04 * run;
    p[AT.hand + 2]! += (0.1 - beat * 0.16) * run;
    p[AT.free]! -= 0.05 * run;
    p[AT.free + 1]! -= Math.abs(beat) * 0.03 * run;
    p[AT.free + 2]! += (0.12 + beat * 0.24) * run;
    return p;
  }

  /** How the point was taken. */
  private feeling(): Pose {
    const t = this.actAge;
    if (this.acting === 'droop') return makePose({ yaw: Math.sin(t * 1.8) * 0.1, pitch: 0.42, drop: 0.07 }, [0.33, 0.86, -0.2], [0.1, -0.86, -0.5], [1, 0, 0], [-0.32, 0.83, -0.2]);
    const beat = Math.abs(Math.sin(t * CHEER.rate));
    return makePose(
      { yaw: Math.sin(t * CHEER.rate) * 0.22, pitch: -0.12, roll: Math.sin((t * CHEER.rate) / 2) * 0.06, drop: 0.1 * (1 - beat) },
      [0.4, 1.8 + beat * 0.1, -0.1], [0.12, 1, -0.12], [0, 0, -1], [-0.4, 1.76 + beat * 0.14, -0.12],
    );
  }

  private act(on: boolean, dt: number): void {
    this.actK = clamp(this.actK + (on ? dt / 0.18 : -dt / 0.2), 0, 1);
    if (on) this.actAge += dt;
  }

  /** Bring the pose to where it should be, without jumps, and in time for the hit. */
  private settle(dt: number, held: Vec3 | null): void {
    const u = this.track.time;
    const last = this.lastSwing;
    if ((u === null) !== (last === null) || (u !== null && last !== null && Math.abs(u - last - dt) > 0.03)) {
      this.from = [...this.pose];
      this.fade = 0;
      this.fadeSec = u === null || u > 0 ? 0.16 : clamp(-u * 0.8, 0.001, 0.16);
    }
    this.lastSwing = u;
    let want = blend(this.idle(), this.feeling(), smooth(this.actK));
    if (held) {
      const h = this.seen(held);
      want.splice(AT.free, 3, h.x, h.y - 0.02, h.z);
    }
    const swing = this.track.pose(this.seen, this.reach);
    if (swing) {
      // The swing takes over from ready, and gives way to it again.
      const k = u! < -0.3 ? smooth((u! + 0.55) / 0.25) : u! > 0.28 ? 1 - smooth((u! - 0.28) / 0.24) : 1;
      const free = held ? want.slice(AT.free) : null;
      want = blend(want, swing, k);
      if (free) want.splice(AT.free, 3, ...free);
    }
    this.fade = this.fadeSec > 0 ? Math.min(1, this.fade + dt / this.fadeSec) : 1;
    this.pose = blend(this.from, want, smooth(this.fade));
  }

  private draw(p: CorePlayerView, { ball, held }: Around, dt: number): void {
    const { bones } = this.body;
    const { run, phase, push } = this.stride;
    const u = this.track.time;
    /** How much this is the moment of a hit, when nothing may move the racket off the ball. */
    const atHit = u === null ? 0 : 1 - smooth(Math.abs(u) / 0.14);
    const loose = 1 - atHit;
    const cheer = this.acting === 'cheer' ? smooth(this.actK) : 0;
    // Off balance only once the ball has been hit.
    const wobble = (p.stumble ?? 0) * loose;
    const sway = Math.sin((1 - (p.stumble ?? 0)) * 15) * wobble;
    const jump = this.track.jump();

    const pose = [...this.pose];
    // Leaning into the start of a run and back against the end of it.
    pose[AT.pitch]! += clamp(-push.z * this.face * 0.011, -0.24, 0.34) * loose + wobble * 0.5;
    pose[AT.roll]! += clamp(-push.x * this.face * 0.011, -0.28, 0.28) * loose + sway * 0.4;
    pose[AT.drop]! += (run * 0.045 + (p.owner ? 0.012 : 0)) * loose + wobble * 0.1;

    this.sinceSplit += dt;
    const split = this.sinceSplit < SPLIT_STEP.sec ? Math.sin((this.sinceSplit / SPLIT_STEP.sec) * Math.PI) * SPLIT_STEP.high : 0;
    const hop = split + cheer * Math.abs(Math.sin(this.actAge * CHEER.rate)) * CHEER.hop * Math.max(CHEER.least, 1 - this.actAge / CHEER.calmSec);
    const bob = Math.cos(4 * Math.PI * (phase - 0.16)) * -0.028 * run + (1 - run) * Math.sin(this.time * 7) * 0.007;
    const trunk = trunkOf(pose, jump + hop * loose + bob * loose);
    setTrunk(bones, trunk);

    // The hands were placed for the trunk as it was, so they go along with its lean and its bobbing.
    const before = trunkOf(this.pose);
    const carried = (h: Vector3): Vector3 => h.clone().sub(before.chest).applyQuaternion(before.chestTurn.clone().invert()).applyQuaternion(trunk.chestTurn).add(trunk.chest);
    const { at, turn } = handOf(this.pose);
    const hand = carried(at).lerp(at, atHit);
    const freeAt = freeHandOf(this.pose);
    const free = held ? freeAt : carried(freeAt);
    if (wobble > 0) { // arms out for balance
      const out = Math.min(1, wobble * 1.6);
      hand.lerp(new Vector3(0.64, 1.2 - sway * 0.2, -0.1 - sway * 0.25), out);
      free.lerp(new Vector3(-0.64, 1.2 + sway * 0.2, -0.1 + sway * 0.25), out);
    }
    setArm(bones, 'R', trunk, hand, this.track.elbow(RACKET_ELBOW).applyQuaternion(trunk.chestTurn), turn);
    setArm(bones, 'L', trunk, free, new Vector3(...FREE_ELBOW).applyQuaternion(trunk.chestTurn));
    this.stride.feet.forEach((f, i) => {
      const spot = this.seen(f.at);
      setLeg(bones, i as 0 | 1, trunk, { ...f, at: v3(spot.x, 0, spot.z), yaw: f.yaw * this.face }, { hop: hop * loose * 0.9, jump, run });
    });
    this.watch(ball, dt);
    setHead(bones, trunk, turned(this.look.yaw, this.look.pitch, this.pose[AT.roll]! * 0.3), this.eyes(dt, wobble));
    this.smile();

    this.marker.material.opacity = p.owner ? 0.95 : 0.35;
    this.marker.scale.setScalar(p.owner ? 1.12 + Math.sin(this.time * 9) * 0.04 : 1);
  }

  /** The head turns to the ball, or as the mood has it. */
  private watch(ball: Vec3 | null, dt: number): void {
    let { yaw, pitch } = { yaw: 0, pitch: 0 };
    if (ball && !this.mood) {
      const to = this.seen(ball).sub(neckOf(trunkOf(this.pose))).sub(new Vector3(0, 0.24, 0));
      // too close to look at: go on as before
      if (to.length() < 0.5) ({ yaw, pitch } = this.look);
      else [yaw, pitch] = [clamp(Math.atan2(-to.x, -to.z), -1.15, 1.15), clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.5, 0.75)];
    }
    const k = smooth(this.actK);
    const down = this.acting === 'droop';
    yaw = mix(yaw, down ? Math.sin(this.actAge * 5) * 0.3 : 0, k);
    pitch = mix(pitch, down ? -0.62 : 0.18, k);
    this.look = { yaw: mix(this.look.yaw, yaw, ease(13, dt)), pitch: mix(this.look.pitch, pitch, ease(13, dt)) };
  }

  private eyes(dt: number, wobble: number): number {
    this.blink -= dt;
    if (this.blink < -BLINK.shut) this.blink = BLINK.every + this.rng() * BLINK.upTo;
    return this.blink < 0 ? 0.12 : wobble > 0.1 ? 1.2 : 1;
  }

  private smile(): void {
    const { mouth } = this.body;
    const sad = this.acting === 'droop' && this.actK > 0.4;
    mouth.rotation.z = sad ? 0 : Math.PI;
    mouth.position.y = sad ? MOUTH_Y.frown : MOUTH_Y.smile;
    mouth.scale.setScalar(this.acting === 'cheer' ? 1 + 0.35 * smooth(this.actK) : 1);
  }
}
