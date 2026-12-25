import { Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, OwnScene, SoundCue } from '../../../core/game.ts';
import { clamp } from '../../../core/render/figure/pose.ts';
import type { Mood } from '../../../core/render/player.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { FighterView, SwordView } from '../match.ts';
import { CHARGE, DECK, reachAt, WATER } from '../rules.ts';
import { Foam, glow } from './blade.ts';
import { DuelCamera } from './camera.ts';
import { Deck, SWORD_SKY } from './deck.ts';
import { Dress } from './dress.ts';
import { Fighter } from './fighter.ts';
import { Impact } from './impact.ts';
import { Splash } from './splash.ts';
import { Tape } from './tape.ts';

/** A push is made in one go; the one pushed is seen to slide there, at this much of the way a second. */
const SLIDE = 9;
/** Anything further than this in one frame is a push, m. */
const PUSHED = 0.08;
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, 1);
const RIGHT = new Vector3(1, 0, 0);
/** A sword that was blocked springs back the way it came: how far, how soon it is there and how soon it is back in the hand, s. Whoever holds it is stunned, so it counts for nothing then. */
const BOUNCE = { far: 1.5, there: 0.05, back: 0.2 } as const;
/** How hard a knock swings the foam to and fro, m/s: of a block, and of a hit of full strength. */
const KNOCK = { block: 9, hit: 12 } as const;
/** Someone in the air leans over to the side they fly to, rad, about the middle of the body, m up. */
const LEAN = { most: 0.85, middle: 0.95 } as const;

interface Way { x: number; y: number }
interface Told { team?: 0 | 1; strength?: number; full?: boolean; timely?: boolean; way?: Way }

const SOUNDS: Record<string, SoundCue> = { hit: 'foam', glance: 'foam', block: 'clack', clash: 'clack', splash: 'splash', creak: 'creak', drop: 'thud', full: { fanfare: 0 }, meet: { fanfare: 0 }, land: 'bump', feint: { whoosh: 0.35 } };
const GOLD = '#ffd34d';
/** The yellow line while a guard that turns there is a perfect block. */
const NOW = '#ffffff';

/** A line in the air that shows a slope: where to swing, or how to hold the sword. */
class Line {
  readonly mesh: Mesh;
  constructor(name: string, color: string) {
    const paint = (c: string, opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ color: c, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new Mesh(new PlaneGeometry(1.7, 0.085), paint(color, 0.95));
    const dark = new Mesh(new PlaneGeometry(1.76, 0.145), paint('#16213a', 0.45));
    this.mesh.renderOrder = 6;
    dark.renderOrder = 5;
    this.mesh.add(dark);
    this.mesh.name = name;
    this.mesh.visible = false;
  }

  paint(color: string): void {
    (this.mesh.material as MeshBasicMaterial).color.set(color);
  }

  /** `line`: its slope as the one who looks sees it, or null for none. `size`: 0..1. */
  show(line: number | null, x: number, y: number, z: number, size: number, camera: Matrix4): void {
    this.mesh.visible = line !== null;
    if (line === null) return;
    this.mesh.position.set(x, y, z);
    this.mesh.quaternion.setFromRotationMatrix(camera);
    this.mesh.rotateZ((line * Math.PI) / 180);
    this.mesh.scale.set(0.35 + 0.65 * size, 1, 1);
  }
}

class SwordScene implements OwnScene {
  readonly root = new Group();
  readonly sky = SWORD_SKY;
  readonly sides = true;
  private readonly deck = new Deck();
  private readonly impact = new Impact();
  private readonly splash = new Splash();
  private readonly tape = new Tape();
  /** What is shown now: the match, or in the replay what was. */
  private shown: SwordView | null = null;
  private again = false;
  private readonly fighters = [new Fighter(0), new Fighter(1)] as const;
  /** Around each of them, to turn whoever flies through the air. */
  private readonly frames = [new Group(), new Group()] as const;
  private readonly foam: readonly Foam[];
  private readonly dress: Dress;
  /** Which opponent of the challenge is on the deck. */
  private rival: number | null = null;
  private readonly bounce: { way: Way; ago: number }[] = [{ way: { x: 0, y: 0 }, ago: Infinity }, { way: { x: 0, y: 0 }, ago: Infinity }];
  private readonly sparks = new Sparks();
  private readonly open = new Line('open', '#3ddc6a');
  private readonly cover = new Line('cover', '#ffd21f');
  /** One for each picture. */
  private readonly lenses = new Map<string, DuelCamera>();
  /** Where each is in the match, and how far from there they are drawn. */
  private last: [number, number] | null = null;
  private slide: [number, number] = [0, 0];
  private round = 0;
  private time = 0;

  constructor() {
    this.fighters.forEach((f, i) => this.frames[i]!.add(f.group));
    this.foam = this.fighters.map((f) => new Foam(f.group.getObjectByName('sword')!));
    this.dress = new Dress(this.fighters[1].group, this.fighters[1].dye);
    this.root.add(this.deck.group, this.sparks.points, this.impact.group, this.splash.group, this.splash.points, this.open.mesh, this.cover.mesh, ...this.frames, ...this.fighters.map((f) => f.trail.mesh));
  }

  private z(v: SwordView, i: 0 | 1): number { return v.fighters[i].pos.z + this.slide[i]; }

  update(view: unknown, passed: number): void {
    const live = view as SwordView;
    if ((live.ladder?.no ?? null) !== this.rival) {
      this.rival = live.ladder?.no ?? null;
      this.dress.wear(live.ladder);
      for (const l of this.lenses.values()) l.cut(); // someone else stands there now
    }
    this.tape.watch(live);
    const again = live.replay !== null && this.tape.ready;
    const v = again ? this.tape.at(live.replay!) : live;
    if (v.round !== this.round || again !== this.again) {
      this.round = v.round;
      this.last = null;
      for (const f of this.fighters) f.reset();
      for (const f of this.foam) f.reset();
      if (again !== this.again && again) {
        this.still();
        this.deck.cut(); // the crowd does not know yet either
      }
      this.again = again;
    }
    // In the replay everything moves as slowly as it is shown.
    const dt = again && this.shown?.replay === null && this.last ? Math.max(0, Math.min(passed, v.clock - this.shown.clock)) : passed;
    this.shown = v;
    this.time += dt;
    const reach = reachAt(v.clock);
    for (const i of [0, 1] as const) {
      const f = v.fighters[i];
      const moved = this.last ? f.pos.z - this.last[i] : 0;
      if (!this.last) this.slide[i] = 0;
      else if (Math.abs(moved) > PUSHED) this.slide[i] -= moved;
      this.slide[i] *= Math.exp(-SLIDE * dt);
      const down = v.fighters.some((q) => q.fallen);
      const mood: Mood | null = down && !f.fallen && (v.phase === 'over' || v.t > 0.5) ? 'cheer' : null;
      const out = Math.abs(f.pos.z);
      this.turn(i, f, this.z(v, i), v.phase === 'over' ? Infinity : v.t);
      this.fighters[i].update(this.bounced(i, f, dt), new Vector3(f.pos.x, f.pos.y, this.z(v, i)), dt, {
        mood, wet: f.fallen && (v.phase === 'over' || (f.pos.y < WATER && v.t > 0.9)), edge: f.fallen || down ? 0 : clamp((out - reach + 0.6) / 0.6, 0, 1),
      });
    }
    this.fighters.forEach((f, i) => glow(f.group, v.fighters[i as 0 | 1].fallen ? 0 : v.fighters[i as 0 | 1].charge / CHARGE.blocks, this.time));
    for (const f of this.foam) f.update(dt);
    this.last = [v.fighters[0].pos.z, v.fighters[1].pos.z];
    this.deck.update(v, dt);
    this.sparks.update(dt);
    this.impact.update(dt);
    this.splash.update(dt);
  }

  /** Nothing is in the air any more. */
  private still(): void {
    this.sparks.clear();
    this.impact.clear();
    this.splash.clear();
    for (const b of this.bounce) b.ago = Infinity;
  }

  private bounced(i: 0 | 1, f: FighterView, dt: number): FighterView {
    const b = this.bounce[i]!;
    b.ago += dt;
    if (f.stun <= 0 || f.fallen || b.ago > 6 * BOUNCE.back) return f;
    const k = BOUNCE.far * Math.min(1, b.ago / BOUNCE.there) * Math.exp(-Math.max(0, b.ago - BOUNCE.there) / BOUNCE.back);
    return { ...f, way: v3(f.way.x - b.way.x * k, f.way.y - b.way.y * k + 0.25 * k, f.way.z + 0.35 * k) };
  }

  /** Whoever flies leans the way they go, and turns over once after a mighty hit. `t`: how long they have been falling, s. */
  private turn(i: 0 | 1, { thrown, pos }: FighterView, z: number, t: number): void {
    const frame = this.frames[i];
    const k = thrown ? t / thrown.sec : 1;
    if (!thrown || k >= 1.35) {
      frame.position.set(0, 0, 0);
      frame.quaternion.identity();
    } else {
      const s = i === 0 ? 1 : -1;
      const lean = -s * thrown.aside * LEAN.most * Math.sin(Math.min(1, k / 1.35) * Math.PI);
      const over = thrown.flip && !reducedMotion() ? s * 2 * Math.PI * Math.min(1, k) ** 1.15 : 0;
      frame.quaternion.setFromAxisAngle(AHEAD, lean).multiply(new Quaternion().setFromAxisAngle(RIGHT, over));
      const middle = new Vector3(pos.x, pos.y + LEAN.middle, z);
      frame.position.copy(middle).sub(middle.clone().applyQuaternion(frame.quaternion));
    }
    frame.updateMatrixWorld(true);
  }

  /** A way as a fighter sees it, in the world. */
  private world(i: 0 | 1, { x, y }: Way): Vector3 { return new Vector3(i === 0 ? x : -x, y, 0); }

  private kick(k: number, closer = true): void {
    for (const l of this.lenses.values()) l.kick(k, closer);
  }

  /** The side it is seen from: the one asked for, or that of whoever plays, or neither. */
  private side({ fighters: [a, b] }: SwordView, at?: View): 0 | 1 | null {
    if (at && at.camera !== 'broadcast') return at.side;
    return a.human ? 0 : b.human ? 1 : null;
  }

  private lens(at?: View): DuelCamera {
    const key = at ? `${at.camera} ${at.side}` : '';
    let lens = this.lenses.get(key);
    if (!lens) this.lenses.set(key, lens = new DuelCamera(at?.camera === 'half'));
    return lens;
  }

  camera(view: unknown, dt: number, at?: View): CameraPose {
    const live = view as SwordView;
    const v = this.again && this.shown ? this.shown : live;
    const z = [this.z(v, 0), this.z(v, 1)] as const;
    const side = this.side(v, at);
    // Whoever still stands says where the middle is: the other one may be on their way into the water.
    const mid = v.fighters[1].fallen ? z[0] - DECK.gap : v.fighters[0].fallen ? z[1] + DECK.gap : (z[0] + z[1]) / 2;
    const pose = this.lens(at).update(v, side, { mid, z, again: this.again ? { k: live.replay ?? 1, z: this.tape.where } : null }, dt);
    const { pos, look } = pose;
    const facing = new Matrix4().lookAt(new Vector3(pos.x, pos.y, pos.z), new Vector3(look.x, look.y, look.z), UP);
    this.impact.face(new Quaternion().setFromRotationMatrix(facing), pose.pos.z < look.z);
    const { help } = live;
    const s = help?.side === 1 ? -1 : 1;
    const me = help?.side ?? 0;
    this.open.show(help?.open ?? null, 0, 1.2, z[1 - me as 0 | 1] + s * 0.35, 1, facing);
    this.cover.paint(help?.now ? NOW : '#ffd21f');
    this.cover.show(help?.cover ?? null, s * 0.25, 1.25, z[me] - s * 0.75, help?.t ?? 0, facing);
    return pose;
  }

  cut(): void {
    this.lenses.clear();
    this.deck.cut();
    this.last = this.shown = null;
    this.round = 0;
    this.again = false;
    this.tape.clear();
    this.still();
    for (const f of this.foam) f.reset();
  }

  onEvent(e: GameEvent): void {
    if (e.type !== 'fx') return;
    // `team`: who hit, or who blocked.
    const { team = 0, strength = 0.5, full = false, timely = false, way = { x: 1, y: 0 } } = (e.data ?? {}) as Told;
    const foe = team === 0 ? 1 : 0;
    if (e.name === 'hit' || e.name === 'glance') this.fighters[foe].jolt(0.4 + 0.6 * strength);
    else if (e.name === 'block' || e.name === 'clash') for (const f of this.fighters) f.jolt(e.name === 'clash' ? 0.6 : 0.45);
    if (!e.pos) return;
    if (e.name === 'hit' || e.name === 'glance') {
      const z = this.last?.[foe] ?? 0; // where they were just before
      const along = this.world(team, way);
      this.sparks.burst(v3(0, 1.2, z), Math.round(10 + 26 * strength) + (full ? 50 : 0), 2.5 + 2 * strength + (full ? 2 : 0), full ? GOLD : '#fff3c0');
      if (e.name === 'glance') return this.foam[team]!.knock(along.multiplyScalar(-KNOCK.hit * 0.5));
      this.flash(v3(0, 1.2, z + (foe === 0 ? -0.25 : 0.25)), strength, along, true, full);
      this.foam[team]!.knock(along.clone().multiplyScalar(-KNOCK.hit * (0.4 + 0.6 * strength)));
      this.kick(full ? 1 : 0.55 * strength);
    } else if (e.name === 'block') { // `team` is the one who blocked
      const along = this.world(foe, way);
      this.sparks.burst(v3(0, 1.3, e.pos.z), timely ? 60 : 26, timely ? 4.5 : 3, timely ? GOLD : '#ffffff');
      this.flash(v3(0, 1.3, e.pos.z), timely || full ? 0.8 : 0.3, along, false, timely);
      this.bounce[foe] = { way, ago: 0 };
      this.foam[foe]!.knock(along.clone().multiplyScalar(-KNOCK.block));
      this.foam[team]!.knock(along.multiplyScalar(KNOCK.block * 0.7));
      this.kick(timely ? 0.9 : full ? 0.7 : 0.25);
    } else if (e.name === 'clash') {
      this.sparks.burst(v3(0, 1.3, e.pos.z), 26, 3, '#ffffff');
      this.flash(v3(0, 1.3, e.pos.z), 0.4, new Vector3(1, 0, 0), false, false);
      this.foam.forEach((f, i) => f.knock(new Vector3(i ? KNOCK.block : -KNOCK.block, 3, 0)));
      this.kick(0.3);
    } else if (e.name === 'full') this.sparks.burst(v3(0, 1.7, this.last?.[team] ?? 0), 30, 1.8, GOLD);
    else if (e.name === 'splash') {
      // The feet are there; the body is over the water behind them.
      this.splash.at({ ...e.pos, z: e.pos.z + Math.sign(e.pos.z) * 0.5 }, full ? 1.3 : 1);
      this.kick(full ? 0.8 : 0.5, false);
    }
  }

  private flash(at: Vec3, k: number, along: Vector3, hit: boolean, gold: boolean): void {
    this.impact.at(at, k, (Math.atan2(along.y, along.x) * 180) / Math.PI, hit, gold ? GOLD : '#ffffff');
  }

  sound(e: GameEvent): SoundCue | null {
    if (e.type !== 'fx') return null;
    if (e.name === 'hit' && (e.data as { full: boolean }).full) return { fanfare: 1 };
    if (e.name === 'whoosh') return { whoosh: (e.data as { fast: number }).fast };
    return SOUNDS[e.name] ?? null;
  }
}

export const createSwordScene = (): OwnScene => new SwordScene();
