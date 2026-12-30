import { Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Vector3 } from 'three';
import type { CameraPose, GameEvent, OwnScene, SoundCue } from '../../../core/game.ts';
import { clamp } from '../../../core/render/ease.ts';
import { GLUE_COLOR } from '../../../core/render/itemLooks.ts';
import { EXACT } from '../../../core/render/kit.ts';
import { PLAYER_COLORS, type Mood } from '../../../core/render/player.ts';
import { Sparks } from '../../../core/render/sparks.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { RADIUS } from '../course.ts';
import { BANK, ground } from '../flight.ts';
import type { ArcheryView } from '../match.ts';
import { Archer } from './archer.ts';
import { balloonColor } from './balloons.ts';
import { ArrowMesh, Bow, clearing, GOLD } from './bow.ts';
import { EYES, RangeCamera, wayOf } from './camera.ts';
import { RangeItems } from './items.ts';
import { KiteMesh } from './kite.ts';
import { Range } from './range.ts';
import { TargetMesh } from './target.ts';
import { ArrowTrail } from './trail.ts';

const RAD = Math.PI / 180;
/** Where the others wait, in the order they will shoot: x, z, and their turn towards the targets. */
const WAITING = [[2.6, 0.1, 0.3], [-1.4, -0.3, -0.2], [3.7, -0.4, 0.45]] as const;
/** Once it is over they stand to both sides of the results, m. The first is on the left as the camera sees them. */
const ENDS = [2.15, -1.85, 3.2, -2.9] as const;
/** Nobody is drawn this close to the camera, m. */
const TOO_CLOSE = 1.4;
/** The bow as its archer sees it: to the right and below the eye, and how far off in a picture this wide, m and degrees. */
const HELD = { x: 0.19, y: -0.2, z: -0.95, fov: 50, tilt: -0.35 } as const;
/** It is drawn from beside the archer's jaw, though it leaves from the eye; that is made up for on this much of its way, m. */
const BESIDE = { x: 0.24, y: -0.12, by: 9 } as const;
/** Further off it is drawn this much thicker, to be seen from the bow. */
const FAT = 2.4;

/** How well the trail is seen: of the arrow in the air, and of one's last one while aiming the next. */
const TRAIL = { now: 0.85, last: 0.3 } as const;
/** What flies when an arrow hits, or comes down in the grass. */
const BITS = { straw: '#e6c06a', gold: '#ffd21f', grass: '#5fae4c', leaf: '#3f8a3c' } as const;
/** How far around the middle the bow is drawn see-through, m: the target, all the balloons, and the pinwheel over the hedge, which is that much higher, m. */
const CLEAR = { target: RADIUS * 1.1, balloons: 2.7, wheel: 0.75, up: 2.5 } as const;
/** From so many points on people clap; for a ten all of them cheer. */
const GOOD = 7;
/** Nothing flies any more for a hit that is seen this late, and nobody claps, s. */
const LATE = 0.3;

const SOUNDS: Record<string, SoundCue> = { creak: 'creak', loose: 'loose', thud: 'thud', rustle: 'rustle', burnt: 'rustle', pop: 'pop', ten: 'cheer' };

class ArcheryScene implements OwnScene {
  readonly root = new Group();
  private readonly range = new Range();
  private readonly archers = PLAYER_COLORS.map((_, slot) => new Archer(slot));
  /** Around the target, where the archer's own bow does not hide it. */
  private readonly clear = clearing();
  private readonly bows = PLAYER_COLORS.map((c) => new Bow(c, this.clear));
  /** The bow in the archer's own eyes. */
  private readonly own = new Group();
  private readonly target = new TargetMesh();
  private readonly kite = new KiteMesh();
  private readonly flying = new ArrowMesh({ bends: true });
  private readonly trail = new ArrowTrail();
  private readonly items = new RangeItems();
  private readonly bits = new Sparks(0.075);
  private readonly sight = sightMesh();
  private readonly gauge = gaugeMesh();
  private readonly lens = new RangeCamera();
  private turn = '';
  /** How far the match was, s. */
  private clock = 0;
  /** The turn whose arrow drew the trail, and the one whose hit has been seen. */
  private drawn = { turn: '', slot: -1, target: -1 };
  private struck = '';
  private won: boolean | null = null;
  /** Since the arrow left, s. */
  private loosed: number | null = null;

  constructor() {
    this.sight.add(this.gauge.group);
    this.own.rotation.order = 'YXZ';
    this.own.position.set(EYES.x, EYES.y, EYES.z);
    for (const b of this.bows) {
      b.group.rotation.z = HELD.tilt;
      this.own.add(b.group);
    }
    this.root.add(this.range.group, this.target.group, this.kite.group, this.flying.group, this.trail.mesh, this.bits.points, this.items.group, this.own, this.sight, ...this.archers.map((a) => a.group));
  }

  get sky(): OwnScene['sky'] { return this.range.sky; }
  get skies(): OwnScene['skies'] { return this.range.skies; }

  update(view: unknown, dt: number): void {
    const v = view as ArcheryView;
    if (v.clock < this.clock - 1) this.cut(); // another match
    this.clock = v.clock;
    this.range.update(v, dt);
    const turn = `${v.slot} ${v.target} ${v.arrow}`;
    if (turn !== this.turn) {
      this.turn = turn;
      this.archers[v.slot]!.come();
    }
    if (v.winners && this.won === false) this.range.crowd.cheer();
    this.won = v.winners !== null;
    this.loosed = v.phase === 'fly' ? v.t : v.phase === 'show' && this.loosed !== null ? this.loosed + dt : null;
    this.moveArchers(v, dt);
    this.target.update(v, dt);
    this.kite.update(v);
    this.moveArrow(v);
    this.items.update(v, v.flying && { pos: this.flying.group.position, way: v.flying.way }, dt);
    this.strike(v);
    const mine = v.phase === 'aim' && this.drawn.slot === v.slot && this.drawn.target === v.target;
    const left = v.phase === 'show' && v.spec.sway > 0 && v.result?.stuck; // the target takes the arrow along, away from its trail
    this.trail.update(left ? 0 : v.phase === 'fly' || v.phase === 'show' ? TRAIL.now : mine ? TRAIL.last : 0, dt);
    this.bits.update(dt);
  }

  private moveArchers(v: ArcheryView, dt: number): void {
    const n = v.slots.length;
    const at = v.slots.indexOf(v.slot);
    const look = v.phase === 'over' ? null : v.phase === 'aim' ? HEAD : new Vector3(v.centre.x, v.centre.y, v.centre.z);
    this.archers.forEach((a, slot) => {
      const place = v.slots.indexOf(slot);
      a.group.visible = place >= 0;
      if (place < 0) return;
      const mood = moodOf(v, slot);
      if (v.phase === 'over') a.wait(ENDS[place]!, 0, 0);
      else if (slot === v.slot) a.shoot(v.aim);
      else {
        const [x, z, y] = WAITING[((place - at + n) % n) - 1]!;
        a.wait(x, z, y);
      }
      const turn = slot === v.slot && v.phase !== 'over';
      a.update(dt, turn ? { aim: v.aim, pull: v.pull, loosed: this.loosed, mood: null, turn, golden: v.golden || v.items?.great === true } : { aim: v.aim, pull: null, loosed: null, mood, turn, look });
    });
  }

  private moveArrow(v: ArcheryView): void {
    const f = v.flying;
    this.flying.group.visible = f !== null;
    if (!f) return;
    const gold = v.golden || v.items?.great === true;
    const color = gold ? GOLD : PLAYER_COLORS[v.slot]!;
    this.flying.show(color, gold);
    const k = 1 - clamp(-f.pos.z / BESIDE.by, 0, 1);
    const at = { x: f.pos.x + BESIDE.x * k, y: f.pos.y + BESIDE.y * k, z: f.pos.z };
    this.flying.fly(at, f.way);
    this.flying.bend(this.loosed ?? v.t);
    const thick = FAT - (FAT - 1) * k;
    this.flying.group.scale.set(thick, thick, 1);
    if (this.drawn.turn !== this.turn) {
      this.drawn = { turn: this.turn, slot: v.slot, target: v.target };
      this.trail.start(color);
    }
    this.trail.add(at);
  }

  /** As the arrow is there: the end of its trail, and what flies about. */
  private strike(v: ArcheryView): void {
    if (v.phase === 'aim') this.struck = '';
    if (v.phase !== 'show' || !v.result || this.struck === this.turn) return;
    this.struck = this.turn;
    const { result, spec, centre } = v;
    if (v.t <= LATE) this.tellCrowd(result.points);
    const balloon = result.balloon === null ? null : this.target.balloonAt(v, result.balloon);
    const [hit, lost] = [v.stuck.at(-1), v.lost.at(-1)];
    const yaw = spec.yaw * RAD;
    const at: Vec3 | null = result.stuck && hit ? v3(centre.x + Math.cos(yaw) * hit.dx, centre.y + hit.dy, centre.z + Math.sin(yaw) * hit.dx)
      : result.kite ? v.kite?.pos ?? null : balloon ?? lost?.pos ?? null;
    if (!at) return;
    if (this.drawn.turn === this.turn && !balloon) this.trail.add(at); // past a balloon it goes on
    if (v.t > LATE) return;
    const { points } = result;
    if (result.stuck) this.bits.burst({ ...at, z: at.z + 0.05 }, 5 + points, 1.2 + points * 0.12, BITS.straw, 0.8);
    if (balloon) this.bits.burst(balloon, 80, 4.6, balloonColor(points), 0.4);
    if (result.hedge) this.bits.burst({ ...at, z: at.z + 0.35 }, 26, 1.6, BITS.leaf, 1);
    if (points === 10) this.bits.burst({ ...at, z: at.z + 0.05 }, 70, 3.6, BITS.gold, 1.6);
    if (points === 0 && at.y < ground(at.z) + 0.1 && at.z > -BANK.from - BANK.deep) this.bits.burst(at, 14, 0.9, BITS.grass, 2);
  }

  private tellCrowd(points: number): void {
    const { crowd } = this.range;
    if (points === 10) crowd.cheer();
    else if (points >= GOOD) crowd.clap();
    else if (points === 0) crowd.sigh();
  }

  camera(view: unknown, dt: number): CameraPose {
    const v = view as ArcheryView;
    const pose = this.lens.update(v, dt);
    const eye = new Vector3(pose.pos.x, pose.pos.y, pose.pos.z);
    for (const a of this.archers) if (a.group.visible) a.group.visible = eye.distanceTo(HEAD.clone().add(a.group.position)) > TOO_CLOSE;
    this.target.face(pose.pos);
    this.moveOwn(v, pose);
    this.trail.face(pose.pos, Math.tan((pose.fov / 2) * RAD));
    return pose;
  }

  /** What a person sees of their own bow, and the sight. Both keep their size as the picture gets closer. */
  private moveOwn(v: ArcheryView, { pos, look, fov }: CameraPose): void {
    const shown = v.phase === 'aim' && v.human && v.pull !== null;
    const gone = v.phase === 'fly' && v.human;
    const close = Math.tan((fov / 2) * RAD);
    this.own.visible = (shown || gone) && this.lens.inEyes > 0.8;
    const eye = new Vector3(pos.x, pos.y, pos.z);
    const turned = new Matrix4().lookAt(eye, new Vector3(look.x, look.y, look.z), UP).transpose();
    const { spec } = v;
    const hedge = spec.kind === 'hedge';
    this.clear.way.value.set(v.centre.x, v.centre.y + (hedge ? CLEAR.up : 0), v.centre.z).sub(eye).applyMatrix4(turned).normalize();
    this.clear.radius.value = Math.atan((hedge ? CLEAR.wheel : spec.balloons ? CLEAR.balloons : CLEAR.target) / spec.dist);
    this.own.rotation.set(v.aim.pitch * RAD, -v.aim.yaw * RAD, 0);
    this.bows.forEach((b, slot) => {
      b.group.visible = slot === v.slot;
      if (!this.own.visible || slot !== v.slot) return;
      b.group.position.set(HELD.x, HELD.y, (HELD.z * Math.tan((HELD.fov / 2) * RAD)) / close);
      b.draw(v.pull, gone ? v.t : null, v.golden || v.items?.great === true);
    });
    const sticky = v.phase === 'aim' && (v.items?.most ?? 1) < 1;
    this.bows.forEach((b, slot) => b.stick(sticky && slot === v.slot));
    this.archers.forEach((a, slot) => a.stick(sticky && slot === v.slot));
    const shines = v.items?.great === true && v.phase === 'aim';
    this.items.shine(!shines ? null : this.own.visible ? this.bows[v.slot]!.nock.getWorldPosition(new Vector3()) : this.archers[v.slot]!.bow.getWorldPosition(new Vector3()), this.own.visible ? 0.16 : 1.1);

    this.sight.visible = shown && this.lens.inEyes > 0.5;
    const most = v.items?.most ?? 1;
    this.gauge.group.visible = hedge || most < 1;
    this.gauge.fill(v.pull ?? 0, most);
    const way = wayOf(v.aim);
    const far = spec.dist;
    const at = v3(way.x * far, EYES.y + way.y * far, way.z * far);
    this.sight.position.set(at.x, at.y, at.z);
    this.sight.quaternion.setFromUnitVectors(BACK, new Vector3(-way.x, -way.y, -way.z));
    this.sight.scale.setScalar(far * close * (1.7 - 0.7 * (v.pull ?? 0)));
  }

  cut(): void {
    this.clock = 0;
    this.lens.cut();
    for (const a of this.archers) a.reset();
    this.turn = this.struck = '';
    this.drawn = { turn: '', slot: -1, target: -1 };
    this.loosed = null;
    this.trail.clear();
    this.items.cut();
    this.bits.clear();
    this.range.crowd.reset();
    this.won = null;
  }

  onEvent(e: GameEvent): void {
    if (e.type !== 'fx' || !e.pos) return;
    if (e.name === 'box') this.items.taken(e.pos);
    if (e.name === 'burnt') this.items.burnt(e.pos);
  }

  sound(e: GameEvent): SoundCue | null {
    if (e.type !== 'fx') return null;
    if (e.name === 'full' || e.name === 'raised' || e.name === 'box') return { fanfare: e.name === 'box' ? 1 : 2 };
    return SOUNDS[e.name] ?? null;
  }
}

const HEAD = new Vector3(0, 1.6, 0);
const BACK = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);

/** Those who wait are glad about a ten; at the end the winner is. */
function moodOf(v: ArcheryView, slot: number): Mood | null {
  if (v.winners) return v.winners.includes(slot) ? 'cheer' : 'droop';
  return v.result?.points === 10 ? 'cheer' : null;
}

/** A ring with a dot in it, in front of everything, for a picture 2 high. */
function sightMesh(): Group {
  const paint = (color: string, order: number): { m: MeshBasicMaterial; order: number } => ({ m: new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, ...EXACT }), order });
  const [dark, light] = [paint('#16213a', 8), paint('#ffffff', 9)];
  const part = (geo: PlaneGeometry | RingGeometry, { m, order }: typeof dark): Mesh => Object.assign(new Mesh(geo, m), { renderOrder: order });
  const g = new Group().add(
    part(new RingGeometry(0.04, 0.054, 40), dark), part(new RingGeometry(0.0435, 0.0505, 40), light),
    part(new RingGeometry(0, 0.0075, 16), dark), part(new RingGeometry(0, 0.0045, 16), light),
  );
  g.name = 'sight';
  return g;
}

/** An arc beside the sight that fills as the string is pulled, with a mark at each quarter and the longest one half way: only where a part of the pull is best. */
function gaugeMesh(): { group: Group; /** `most`: no further than this; the rest of it is stuck */ fill(pull: number, most: number): void } {
  const [from, long, steps] = [-Math.PI / 3, (2 * Math.PI) / 3, 60];
  const paint = (color: string): MeshBasicMaterial => new MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, ...EXACT });
  const arc = (inner: number, outer: number, m: MeshBasicMaterial, order: number): Mesh => Object.assign(new Mesh(new RingGeometry(inner, outer, steps, 1, from, long), m), { renderOrder: order });
  const [dark, light] = [paint('#16213a'), paint('#ffffff')];
  const full = arc(0.083, 0.095, paint(GOLD), 9);
  const stuck = arc(0.083, 0.095, paint(GLUE_COLOR), 9);
  const group = new Group().add(arc(0.079, 0.099, dark, 8), full, stuck, ...[0.25, 0.5, 0.75].map((k) => {
    const half = k === 0.5;
    const mark = Object.assign(new Mesh(new PlaneGeometry(half ? 0.04 : 0.024, half ? 0.007 : 0.0045), light), { renderOrder: 10 });
    const at = from + long * k;
    const r = half ? 0.097 : 0.089;
    mark.position.set(Math.cos(at) * r, Math.sin(at) * r, 0);
    mark.rotation.z = at;
    return mark;
  }));
  group.name = 'gauge';
  return { group, fill: (pull, most) => {
    full.geometry.setDrawRange(0, 6 * Math.round(steps * clamp(pull, 0, 1)));
    stuck.visible = most < 1;
    const from = Math.round(steps * most);
    stuck.geometry.setDrawRange(6 * from, 6 * (steps - from));
  } };
}

export const createArcheryScene = (): OwnScene => new ArcheryScene();
