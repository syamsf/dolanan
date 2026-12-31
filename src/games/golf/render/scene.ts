import { BufferGeometry, Float32BufferAttribute, Group, Line, LineDashedMaterial, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector3, type Material, type MeshStandardMaterial } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { clamp, mix, smooth } from '../../../core/render/ease.ts';
import { matte } from '../../../core/render/kit.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Trail } from '../../../core/stage/trail.ts';
import { v3 } from '../../../core/vec.ts';
import { Course, far, type Spot } from '../course.ts';
import { hit, step } from '../flight.ts';
import type { GolferView, GolfView } from '../links.ts';
import { BALL, defOf, PINS, TARGET, type Club } from '../rules.ts';
import { Golfer } from './golfer.ts';
import { GOLF_SKY, Land } from './land.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const UP = v(0, 1, 0);
interface Told { slot: number; k: number; pts: number; hit: boolean }
const told = (e: GameEvent): Told => (e.type === 'fx' && e.data ? e.data as Told : { slot: 0, k: 1, pts: 0, hit: false });
const SOUNDS: Readonly<Record<string, (k: number) => SoundCue>> = {
  swing: (k) => ({ whoosh: Math.min(1, k) }),
  drive: (k) => ({ own: (d) => { d.tone(1500, 700, 0.05, 0.5 * k, 0, 'triangle'); d.noise(0.05, 2600, 0.7 * k, 1); d.tone(240, 120, 0.09, 0.35 * k); } }),
  chip: (k) => ({ own: (d) => { d.tone(1100, 700, 0.04, 0.35 * k, 0, 'triangle'); d.noise(0.08, 1200, 0.4 * k, 0.8); } }),
  putt: (k) => ({ own: (d) => d.tone(900, 620, 0.05, 0.4 * k, 0, 'triangle') }),
  bounce: (k) => ({ own: (d) => { d.tone(150, 80, 0.08, 0.35 * k); d.noise(0.06, 900, 0.2 * k, 0.8); } }),
  sand: (k) => ({ own: (d) => d.noise(0.22, 1700, 0.55 * k, 0.6, 0, 500) }),
  splash: () => 'splash', leaves: () => 'rustle',
  cup: () => ({ own: (d) => { d.tone(420, 260, 0.08, 0.4, 0, 'triangle'); d.tone(330, 220, 0.08, 0.3, 0.09, 'triangle'); d.tone(988, 988, 0.24, 0.2, 0.2, 'triangle'); } }),
  flag: () => ({ own: (d) => { d.tone(1900, 1850, 0.25, 0.3, 0, 'triangle'); d.tone(2850, 2800, 0.14, 0.12, 0, 'triangle'); } }),
  rim: () => ({ own: (d) => d.tone(640, 560, 0.06, 0.25, 0, 'triangle') }),
  tick: () => ({ own: (d) => d.tone(1250, 1100, 0.03, 0.14, 0, 'triangle') }),
};

/** The way the ball will go with the club and the power of now, without wind, and where it comes down. */
class Preview {
  readonly group = new Group();
  private readonly line: Line<BufferGeometry, LineDashedMaterial>;
  private readonly spot: Mesh<RingGeometry, MeshBasicMaterial>;
  private sig = '';
  constructor(color: string) {
    this.line = new Line(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(180), 3)), new LineDashedMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
    this.line.frustumCulled = false;
    this.spot = new Mesh(new RingGeometry(0.72, 1, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
    this.line.renderOrder = this.spot.renderOrder = 5;
    this.group.add(this.line, this.spot);
  }
  show(c: Course, o: GolferView, on: boolean, eye: Vector3): void {
    this.group.visible = on;
    if (!on) return;
    const putt = o.club === 'putter';
    const power = o.power > 0.03 * o.most ? o.power : o.need;
    const sig = `${o.turn.toFixed(4)} ${power.toFixed(3)} ${o.club} ${o.at.x.toFixed(2)} ${o.at.z.toFixed(2)}`;
    this.spot.scale.setScalar(clamp(this.spot.position.distanceTo(eye) * 0.018, 0.4, 2.2));
    if (sig === this.sig) return;
    this.sig = sig;
    const s = hit(c, o.at, o.club, o.turn, power);
    const path: Spot3[] = [];
    let land: Spot3 | null = null;
    for (let i = 0; i < 900 && !s.done && !land; i++) {
      step(c, s, 0.02, { x: 0, z: 0 });
      path.push({ x: s.x, y: s.y, z: s.z });
      if (!putt && s.bumps) land = { x: s.x, y: s.y, z: s.z };
    }
    // On the green only how it starts: the rest is for the player to see.
    const shown = putt ? path.slice(0, Math.max(4, Math.round(path.length * 0.3))) : path;
    const a = this.line.geometry.getAttribute('position') as Float32BufferAttribute;
    for (let i = 0; i < 60; i++) {
      const q = shown[Math.min(shown.length - 1, Math.round((i / 59) * (shown.length - 1)))]!;
      a.setXYZ(i, q.x, q.y + (putt ? 0.02 : 0), q.z);
    }
    a.needsUpdate = true;
    this.line.computeLineDistances();
    Object.assign(this.line.material, putt ? { dashSize: 0.12, gapSize: 0.09, opacity: 0.9 } : { dashSize: 1.1, gapSize: 0.9, opacity: 0.55 });
    const e = land ?? s;
    this.spot.visible = !putt;
    this.spot.position.set(e.x, e.y + 0.1, e.z);
  }
}
type Spot3 = { x: number; y: number; z: number };

interface One { golfer: Golfer; ball: Mesh<SphereGeometry, MeshStandardMaterial>; shade: Mesh<SphereGeometry, MeshBasicMaterial>; trail: Trail; preview: Preview }

class GolfScene extends StageScene<GolfView> {
  readonly sky = GOLF_SKY;
  override readonly sides = undefined;
  readonly ones = new Map<number, One>();
  private readonly pops = new Pops();
  private readonly field = new Group();
  private readonly lands = new Map<number, Land>();
  private land: Land | null = null;
  private course = new Course(defOf(PINS));
  private at = -1;
  private seat: number | null = null;
  private readonly seen = v(0, 2, 6);

  constructor() {
    super({ group: new Group(), crowd: null, update: () => {} });
    this.root.add(this.field, this.pops.group);
    this.open(PINS);
  }

  from(view: View): void { this.seat = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null); }
  override cut(): void {
    super.cut();
    for (const o of this.ones.values()) { o.golfer.cut(); o.trail.clear(); }
  }
  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.(told(e).k) ?? (e.name === 'scored' && told(e).pts > 0 && told(e).k === 1 ? { fanfare: told(e).pts > 2 ? 2 : 1 } : null) : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') this.fx.onEvent(e);
    if (e.type !== 'fx' || !e.pos) return;
    const at = v(e.pos.x, e.pos.y, e.pos.z);
    const { slot, k, pts, hit: struck } = told(e);
    if (e.name === 'sand') this.sparks.burst(at, struck ? 40 : 26, struck ? 1.8 : 1.3, '#f6e4b6', 0.9);
    else if (e.name === 'drive' || e.name === 'chip') this.sparks.burst(at, 12, 1 + k, '#8fd060', 0.9);
    else if (e.name === 'bounce') this.sparks.burst(at, 5, 0.7, '#a5e27a', 0.5);
    else if (e.name === 'splash') this.sparks.burst(at, 46, 2.4, '#dff6ff', 1.4);
    else if (e.name === 'cup') this.sparks.burst(at.add(v(0, 0.2, 0)), 46, 1.7, '#ffd21f', 1.3);
    else if (e.name === 'scored' && pts) this.pops.add(`+${pts}`, at, PLAYER_COLORS[slot]!, clamp(at.distanceTo(this.seen) * 0.085, 0.6, 2.4));
  }

  private open(id: number): void {
    if (id === this.at) return;
    this.at = id;
    this.course = new Course(defOf(id));
    this.land = this.landOf(id);
    for (const [n, land] of this.lands) land.group.visible = n === id;
  }
  private landOf(id: number): Land {
    let land = this.lands.get(id);
    if (land) return land;
    land = new Land(new Course(defOf(id)), id === PINS ? TARGET.size : 0);
    this.lands.set(id, land);
    this.field.add(land.group); // also while it is only painted: all that hangs there is let go of with the scene
    land.group.visible = id === this.at;
    return land;
  }
  /** The grass gets finer, picture by picture; and the next hole is begun once this one is done. */
  private paints(p: GolfView): void {
    const { paint } = this.land!;
    if (!paint.done) return paint.more(5);
    if (p.way === 'holes' && p.round + 1 < p.rounds && p.phase !== 'show') this.landOf(p.course + 1).paint.more(3);
  }
  private one(slot: number): One {
    let o = this.ones.get(slot);
    if (o) return o;
    const color = PLAYER_COLORS[slot]!;
    const shade = new Mesh(new SphereGeometry(1, 20, 4).scale(1, 0.001, 1), new MeshBasicMaterial({ color: '#0c1a2c', transparent: true, opacity: 0.3, depthWrite: false }));
    o = { golfer: new Golfer(slot, color), ball: new Mesh(new SphereGeometry(BALL * 1.5, 20, 14), matte('#ffffff', 0.35)), shade, trail: new Trail(0.09, 26), preview: new Preview(color) };
    o.ball.castShadow = true;
    this.ones.set(slot, o);
    this.root.add(o.golfer.group, o.ball, o.shade, o.trail.group, o.preview.group);
    return o;
  }
  private high(p: Spot): number { return this.course.high(p.x, p.z); }
  private ballOf(o: GolferView): Vector3 { return o.ball ? v(o.ball.x, o.ball.y, o.ball.z) : v(o.at.x, this.high(o.at) + BALL * 1.4, o.at.z); }
  /** Whom the picture follows. */
  private lead(p: GolfView): GolferView { return p.golfers.find((o) => o.slot === (p.who ?? this.seat)) ?? p.golfers[0]!; }

  protected draw(p: GolfView, dt: number): void {
    this.open(p.course);
    this.paints(p);
    const lead = this.lead(p);
    const feet = lead.stand ?? lead.from;
    const land = this.land!;
    land.blow = p.wind;
    land.update(dt, this.seen, p.who === null && this.seat === null ? { x: 0, y: this.high({ x: 0, z: 0 }), z: 0 } : { x: feet.x, y: this.high(feet), z: feet.z });
    this.pops.update(dt);
    this.fx.update(null, dt);
    for (const [slot, o] of this.ones) if (!p.golfers.some((q) => q.slot === slot)) for (const m of [o.golfer.group, o.ball, o.shade, o.trail.group, o.preview.group]) m.visible = false;
    for (const o of p.golfers) {
      const { golfer, ball, shade, trail, preview } = this.one(o.slot);
      const at = this.ballOf(o);
      const d = at.distanceTo(this.seen);
      const gone = o.ball?.done === 'cup' || o.ball?.done === 'water';
      ball.visible = shade.visible = o.has && !gone;
      ball.position.copy(at);
      ball.scale.setScalar(Math.max(1, d * (p.way === 'pins' ? 0.11 : 0.07))); // it is to be seen from far off
      ball.material.color.set(p.way === 'pins' ? PLAYER_COLORS[o.slot]! : '#ffffff');
      if (o.ball && !o.ball.done) ball.rotation.x -= dt * 14;
      const floor = this.high(at);
      const up = Math.max(0, at.y - floor);
      const wide = 0.07 * (1 + up * 0.25) * Math.max(1, d * 0.06);
      shade.position.set(at.x, floor + 0.012, at.z);
      shade.scale.set(wide, 1, wide);
      const g = this.course.slope(at.x, at.z);
      shade.quaternion.setFromUnitVectors(UP, v(-g.x, 1, -g.z).normalize());
      (shade.material as Material).opacity = 0.42 / (1 + up * 0.5);
      trail.group.visible = true;
      trail.put(o.ball && !o.ball.done && o.ball.flies ? at : null, PLAYER_COLORS[o.slot]!, 1.5);
      const watched = p.phase === 'over' ? null : p.who === null ? at : this.ballOf(lead);
      golfer.show(o, dt, (x, z) => this.course.high(x, z), watched);
      golfer.group.visible = !(p.who !== null && o !== lead && o.stand !== null && p.phase === 'aim' && far(o.stand, this.seen) < 1.6); // not in front of the camera
      preview.show(this.course, o, o.aims && o.person && (this.seat === null || this.seat === o.slot), this.seen);
    }
  }

  override camera(view: unknown, dt: number): CameraPose {
    const c = super.camera(view, dt, { side: 0, camera: 'broadcast' });
    const least = this.course.high(c.pos.x, c.pos.z) + 0.5;
    const pose = c.pos.y < least ? { ...c, pos: { ...c.pos, y: least } } : c;
    this.seen.set(pose.pos.x, pose.pos.y, pose.pos.z);
    return pose;
  }

  private behind(o: GolferView, club: Club): Aim {
    const [s, c] = [Math.sin(o.turn), Math.cos(o.turn)];
    const putt = club === 'putter';
    const y = this.high(o.from);
    const at = (ahead: number, right: number, up: number): Spot3 => v3(o.from.x + s * ahead + c * right, y + up, o.from.z - c * ahead + s * right);
    return { pos: at(putt ? -3.1 : -4.2, 0.4, putt ? 1.8 : 1.95), look: at(putt ? 2 : 7, 0, putt ? 0 : 0.35), fov: 46, rate: 6 };
  }
  protected aim(p: GolfView): Aim {
    if (p.way === 'pins') return this.aimPins(p);
    const { pin, def } = this.course;
    const o = this.lead(p);
    if (p.phase === 'over') return { pos: v3(pin.x, pin.y + 1.7, pin.z + 5.6), look: v3(pin.x, pin.y + 1.05, pin.z + 1), fov: 44, rate: 3 };
    if (p.phase === 'show') {
      // From the pin back to the tee.
      const k = smooth(p.since / 3.1);
      const q = 1 - k;
      const mid = def.way[Math.floor(def.way.length / 2)]!;
      const at = v(pin.x + 9, pin.y + 7, pin.z + 17).multiplyScalar(q * q).addScaledVector(v(mid[0], 22, mid[1] + 20), 2 * q * k).addScaledVector(v(0.4, this.high({ x: 0, z: 0 }) + 2.6, 5.2), k * k);
      return { pos: v3(at.x, at.y, at.z), look: v3(mix(pin.x, 0, k), mix(pin.y + 0.5, 1.2, k), mix(pin.z, -12, k)), fov: 46, rate: 9, now: p.since < 0.05 };
    }
    const b = o.ball;
    if (!b) return { ...this.behind(o, o.club), rate: p.since < 0.05 ? 60 : 8, now: p.since < 0.05 };
    const at = v(b.x, b.y, b.z);
    if (o.club === 'putter' || far(o.from, pin) < 6) {
      const a = this.behind(o, 'putter');
      if (b.done !== 'cup' && far(b, pin) >= 2.2) return { ...a, look: v3(at.x, at.y, at.z), rate: 3 };
      const from = v(a.pos.x - pin.x, 0, a.pos.z - pin.z).setLength(3.9);
      return { pos: v3(pin.x + from.x, pin.y + 2, pin.z + from.z), look: v3(pin.x, pin.y + 0.45, pin.z), fov: 42, rate: 3 };
    }
    if (b.t < 0.55 && !b.done) return { ...this.behind(o, o.club), look: v3(at.x, at.y, at.z), rate: 7 };
    const near = far(b, pin) < 26;
    const to = near ? v(pin.x - at.x, 0, pin.z - at.z).normalize() : v(Math.sin(o.turn), 0, -Math.cos(o.turn));
    const low = b.bumps > 0 || b.vy < -3;
    const away = low ? 7 : 11;
    const look = at.clone().lerp(v(pin.x, pin.y + 0.6, pin.z), near ? 0.35 : 0.06);
    return { pos: v3(at.x - to.x * away, Math.max(at.y + (low ? 2.6 : 2.2), this.high(at) + 2.6), at.z - to.z * away), look: v3(look.x, look.y, look.z), fov: 46, rate: b.t < 1.2 ? 3 : 5.5 };
  }
  private aimPins(p: GolfView): Aim {
    const { pin } = this.course;
    const y = this.high({ x: 0, z: 6 });
    if (p.phase === 'over') return { pos: v3(0, y + 1.75, 6.8), look: v3(0, 1.45, 0.4), fov: 46, rate: 3 };
    const over = { pos: v3(pin.x + 1, pin.y + 13, pin.z + 21), look: v3(pin.x, pin.y, pin.z - 0.5), fov: 44, rate: 2.2 };
    const me = p.golfers.find((o) => o.slot === this.seat);
    if (me) {
      if (!me.ball) return { ...this.behind(me, 'iron'), rate: 8, now: p.since < 0.05 };
      return me.ball.t < 0.5 ? { ...this.behind(me, 'iron'), look: v3(me.ball.x, me.ball.y, me.ball.z), rate: 7 } : over;
    }
    // All of them before one screen: their backs until everyone has hit, then where the balls come down.
    const waits = p.golfers.some((o) => o.person && !o.ball) || p.golfers.every((o) => !o.ball);
    return waits ? { pos: v3(0, y + 2.9, 7.6), look: v3(0, 0.4, -12), fov: 46, rate: 4, now: p.since < 0.05 } : over;
  }
}
export const createGolfScene = (): GolfScene => new GolfScene();
