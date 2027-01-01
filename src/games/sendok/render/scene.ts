import { Object3D, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { smooth } from '../../../core/render/ease.ts';
import { KAMPUNG_SKY } from '../../../core/render/kampung.ts';
import type { Part } from '../../../core/render/person/channels.ts';
import { between, Mate } from '../../../core/render/person/mate.ts';
import { PLAYER_COLORS, TEAM_KITS } from '../../../core/render/player.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Tag } from '../../../core/stage/tag.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { ManView, SendokView } from '../match.ts';
import { aside } from '../race.ts';
import { LANES, PAIRS, S } from '../rules.ts';
import { Course, field, longOf, startOf } from './place.ts';
import { SOUNDS, type Told } from './sounds.ts';
import { R, Spoon } from './spoon.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));

/** On the way: bent a little over it, the arms out like somebody on a rope. */
const CARRY: Part = { hy: -0.05, hbend: 0.05, cbend: 0.05, nbend: -0.03, rx: 0.6, ry: 1.24, rz: -0.06, rex: 0.5, rey: -0.6, rez: 0.5, rg: 0.1, lx: -0.6, ly: 1.24, lz: -0.06, lex: -0.5, ley: -0.6, lez: 0.5, lg: 0.1, focus: 1, smile: -0.1, open: 0.16, brow: -0.2, gy: -0.7 };
const WAIT: Part = { ...CARRY, hy: -0.08, rx: 0.34, ry: 1.02, rz: -0.14, lx: -0.34, ly: 1.02, lz: -0.14, rg: 0.5, lg: 0.5, gy: 0 };
/** Face to face with the partner, the spoons meeting. */
const HAND_OVER: Part = { ...CARRY, hbend: 0.12, rx: 0.42, lx: -0.42, ry: 1.1, ly: 1.1, rz: -0.2, lz: -0.2 };
const OH: Part = { hy: -0.02, cbend: 0.06, nbend: 0.3, rx: 0.2, ry: 1.62, rz: -0.12, rex: 1, rey: -0.2, rez: 0.1, lx: -0.2, ly: 1.62, lz: -0.12, lex: -1, ley: -0.2, lez: 0.1, rg: 0.1, lg: 0.1, open: 0.9, eye: 1.3, brow: 1, smile: -0.6 };
const GRAB: Part = { hy: -0.42, hz: 0.1, hbend: 0.85, cbend: 0.45, nbend: -0.35, rx: 0.12, ry: 0.5, rz: -0.5, lx: -0.3, ly: 0.9, lz: 0.1, Rz: -0.14, Lz: 0.2, Lh: 0.4, rg: 0.7, smile: -0.4, brow: 0.5 };
const RUN: Part = { hbend: 0.16, cbend: 0.16, nbend: -0.1, rx: 0.24, ry: 1.08, rz: -0.24, lx: -0.24, ly: 1.08, lz: -0.1, rg: 1, lg: 0.8, open: 0.5, brow: 0.3, focus: 0.6 };
const PUT: Part = { hbend: 0.04, cbend: 0.05, nbend: 0.02, rx: 0.1, ry: 1.42, rz: -0.5, lx: -0.1, ly: 1.36, lz: -0.46, rg: 0.9, lg: 0.6, focus: 1 };
/** From when on a fallen marble is in the hand, s. */
const PICKED = 0.62;
/** So long after the line they stop, take the spoon out and are glad, s. */
const GLAD = 0.9;

interface Man { mate: Mate; spoon: Spoon; mouth: Object3D; fall: Vector3; does: ManView['does'] }

class SendokScene extends StageScene<SendokView> {
  readonly sky = KAMPUNG_SKY;
  override readonly sides = undefined;
  private readonly men: Man[];
  private readonly courses: Partial<Record<'heats' | 'relay', Course>> = {};
  private readonly pops = new Pops();
  private readonly you = new Tag('tagYou', '#c8420e');
  private sits: number | null = null;
  private key = '';
  private shaking = 0;
  /** s since this heat was over, and since it was a match. */
  private p: SendokView | null = null;

  constructor() {
    super(field());
    this.men = [0, 1, 2, 3].map((slot) => {
      const mate = new Mate(slot, PLAYER_COLORS[slot]!);
      const spoon = new Spoon(PLAYER_COLORS[slot]!);
      const mouth = new Object3D();
      mouth.position.set(0, 0.072, -0.17);
      mate.person.bones.head.add(mouth);
      return { mate, spoon, mouth, fall: v(0, 0, 0), does: 'go' };
    });
    this.root.add(...this.men.flatMap((m) => [m.mate.group, m.spoon.group, m.spoon.loose]), this.pops.group, this.you.sprite);
  }
  from(view: View): void { this.sits = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null); }
  override cut(): void { super.cut(); this.key = ''; this.shaking = 0; }

  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data ?? {}) as Told) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'match') this.place.crowd?.cheer();
    const p = this.p;
    if (e.type !== 'fx' || !p) return;
    const { slot = null, own = false, place = 1 } = (e.data ?? {}) as Told;
    if (slot === null) return;
    const { mate } = this.men[slot]!;
    const pop = (text: string, size: number, stay: number): void => this.pops.add(text, v(mate.x, 2.15, mate.z), PLAYER_COLORS[p.relay ? slot & 2 : slot]!, size, stay);
    if (e.name === 'drop') {
      if (own) this.shaking = Math.max(this.shaking, 0.4);
      pop('!', 0.5, 0.1);
    } else if (e.name === 'hop') this.sparks.burst(v(mate.x, 0.05, mate.z), 8, 1.2, '#d9c08a', 0.5);
    else if (e.name === 'close' || e.name === 'over') this.place.crowd?.clap();
    else if (e.name === 'done') {
      const n = p.relay ? (place ? 0 : 1) : S.points[place]! * (p.heat === p.heats && p.heats > 1 ? S.last : 1);
      if (n) pop(`+${n}`, 0.6, 0.6);
      if (!place) this.place.crowd?.cheer();
    }
  }

  /** Who the picture is about: whoever's marble the hand of the one who sits here carries; null with several people. */
  private mine(p: SendokView): ManView | null {
    const seat = this.sits ?? p.alone;
    if (seat === null) return null;
    const all = p.men.filter((m) => m.hand === seat);
    return all.find((m) => m.does !== 'wait' && !(p.relay && m.slot % 2 === 0 && m.does === 'done')) ?? all.at(-1) ?? null;
  }
  /** Whoever sits here has the lane on the right: the picture is taken from there, past nobody. */
  private lane(p: SendokView, slot: number): number {
    const seat = this.sits ?? p.alone;
    if (p.relay) return PAIRS[seat === null ? slot : slot ^ (seat & 2)]! * 0.95;
    if (seat === null) return LANES[slot]!;
    const [right, ...rest] = [...LANES].sort((a, b) => b - a) as [number, ...number[]];
    return slot === seat ? right : rest[[0, 1, 2, 3].filter((s) => s !== seat).indexOf(slot)]!;
  }
  private at(p: SendokView, m: ManView): { x: number; z: number; lane: number } {
    const lane = this.lane(p, m.slot);
    const from = p.relay && m.slot % 2 ? S.leg + S.apart : 0;
    return { lane, x: lane + aside(p.way, m.z, p.relay ? S.leg : S.long), z: startOf(p.relay) - from - m.z };
  }

  protected draw(p: SendokView, dt: number): void {
    this.p = p;
    const kind = p.relay ? 'relay' : 'heats';
    const course = this.courses[kind] ??= new Course(p.relay);
    for (const c of Object.values(this.courses)) { if (c.group.parent !== this.root) this.root.add(c.group); c.group.visible = c === course; }
    const key = `${kind} ${p.heat} ${this.sits ?? p.alone}`;
    if (key !== this.key && p.phase !== 'over') { this.key = key; this.begins(p); course.shows(p.way); }
    this.fx.update(null, dt);
    this.pops.update(dt);
    this.shaking = Math.max(0, this.shaking - dt * 1.6);
    const mine = this.mine(p);
    course.update(dt, this.time, p.order.length > 0, p.way === 'wild' && p.phase === 'race');
    for (const m of p.men) if (p.best) this.ending(p, m, dt); else this.man(p, m, dt);
    const own = mine && p.phase === 'still' ? this.men[mine.slot]!.mate : null;
    this.you.put(own && this.sits === null && p.alone === null ? v(own.x, 2, own.z) : null);
  }
  private begins(p: SendokView): void {
    for (const m of p.men) {
      const { mate, spoon } = this.men[m.slot]!;
      const at = this.at(p, m);
      mate.reset();
      mate.person.dye.set(p.relay ? TEAM_KITS[m.slot]! : PLAYER_COLORS[m.slot]!);
      Object.assign(mate, { x: at.x, z: at.z, turn: m.does === 'wait' ? Math.PI : 0 });
      spoon.loose.visible = false;
    }
  }

  private man(p: SendokView, m: ManView, dt: number): void {
    const o = this.men[m.slot]!;
    const { mate, spoon, mouth } = o;
    const at = this.at(p, m);
    if (m.does === 'lost' && o.does !== 'lost') { // from here on the marble is a thing of its own
      spoon.loose.position.copy(spoon.marble.getWorldPosition(v(0, 0, 0)));
      spoon.loose.visible = true;
      o.fall.set(m.out.x * 1.1, 0.9, -m.out.y * 1.1 - m.v * 0.8);
    }
    o.does = m.does;
    const long = p.relay ? S.leg : S.long;
    const along = (aside(p.way, m.z + 0.1, long) - aside(p.way, m.z - 0.1, long)) / 0.2;
    const back = m.does === 'home' || m.does === 'wait';
    const want = back ? Math.PI : m.does === 'turn' ? Math.PI * (1 - smooth(m.t / S.turn)) : -Math.atan(along);
    mate.x = at.x;
    mate.z = at.z;
    mate.turn = m.does === 'turn' ? want : mate.turn + Math.atan2(Math.sin(want - mate.turn), Math.cos(want - mate.turn)) * (1 - Math.exp(-(back || m.does === 'put' ? 13 : 9) * dt));
    const gave = m.does === 'done' && p.relay && m.slot % 2 === 0;
    this.loose(o, m, dt);
    if (m.does === 'done' && m.t > GLAD) { // the spoon is out of the mouth
      mate.turn = gave ? mate.turn : 0.2 * Math.sin(m.slot * 2);
      spoon.group.visible = false;
      return mate.cheer(m.t - GLAD, dt);
    }
    const bites = !(m.does === 'home' || m.does === 'put' || (m.does === 'lost' && m.t >= 0.2));
    const pose = this.poseOf(m);
    const far = Math.hypot(m.mx, m.my);
    const fear = bites ? Math.max(smooth((far - 0.7) / 0.3) * 0.7, m.hung > 0 && far > 0.9 ? 1 : 0) : 0;
    const t = bites && m.does !== 'wait' ? { x: m.tx, y: m.ty } : { x: 0, y: 0 };
    if (bites) Object.assign(pose, this.leans(pose, t, fear));
    const reach = m.does === 'lost' && m.t > 0.4 && spoon.loose.visible ? smooth((m.t - 0.4) / 0.25) : 0;
    mate.draw(pose, dt, { calm: 0.05, ...(reach ? { stands: true, holds: { R: mate.grab(spoon.loose.position.clone().add(v(0, 0.03, 0)), v(0, 0.3, -1), v(0, -1, -0.2), reach) } } : {}) });
    spoon.group.visible = true;
    spoon.marble.visible = !spoon.loose.visible && m.does !== 'wait' && !gave;
    if (bites) {
      spoon.group.position.copy(mouth.getWorldPosition(v(0, 0, 0)));
      spoon.group.rotation.set(-0.06 - t.y * 0.45 - (m.h > 0 ? 0.1 : 0), mate.turn, -t.x * 0.5);
    } else {
      spoon.group.position.copy(mate.palm('L'));
      spoon.group.rotation.set(m.does === 'put' ? 0 : 0.9, mate.turn, 0);
    }
    spoon.put(m.mx, m.my, m.h);
  }
  private poseOf(m: ManView): Part {
    switch (m.does) {
      case 'wait': return between(WAIT, CARRY, 0.35 + 0.1 * Math.sin(this.time * 3));
      case 'lost': return { ...(m.t < 0.5 ? OH : GRAB) };
      case 'home': return { ...RUN };
      case 'put': return { ...PUT };
      case 'pass': return { ...HAND_OVER, cbend: 0.12 + 0.2 * Math.max(0, m.ty) };
      default: return { ...CARRY };
    }
  }
  /** The head goes with the tilt, and the arms against it. */
  private leans(p: Part, t: { x: number; y: number }, fear: number): Part {
    const shakes = (k: number): number => (reducedMotion() ? 0 : 0.03 * Math.sin(this.time * k) * fear);
    return {
      ntilt: (p.ntilt ?? 0) - t.x * 0.42, nbend: (p.nbend ?? 0) + t.y * 0.34, ctilt: (p.ctilt ?? 0) + t.x * 0.14, hx: (p.hx ?? 0) + t.x * 0.03,
      ry: p.ry! + t.x * 0.42 + shakes(9), ly: p.ly! - t.x * 0.42 - shakes(11), eye: 1 + 0.35 * fear, brow: -0.2 + 1.1 * fear,
    };
  }
  /** On the ground it hops and rolls; then it is in the hand, all the way back. */
  private loose({ mate, spoon, fall }: Man, m: ManView, dt: number): void {
    const o = spoon.loose;
    if (!o.visible) return;
    if (m.does === 'lost' && m.t < PICKED) {
      fall.y -= 9.8 * dt;
      o.position.addScaledVector(fall, dt);
      if (o.position.y < R) { o.position.y = R; fall.set(fall.x * 0.7, fall.y * -0.45, fall.z * 0.7); }
      o.rotation.x -= dt * 12;
    } else if (m.does === 'lost') o.position.lerp(mate.palm('R'), 1 - Math.exp(-16 * dt));
    else if (m.does === 'home' || m.does === 'put') o.position.copy(mate.palm('R')).add(v(0, 0.02, 0));
    else o.visible = false;
  }
  private ending(p: SendokView, m: ManView, dt: number): void {
    const { mate, spoon } = this.men[m.slot]!;
    spoon.group.visible = spoon.loose.visible = false;
    const n = p.best!.indexOf(m.slot);
    const z = startOf(p.relay) - longOf(p.relay);
    const glad = p.relay ? n < 2 : n === 0;
    const places = p.relay ? [-0.55, 0.55, -1.75, 1.75] : [0, -1.1, 1.1, 2.1];
    Object.assign(mate, { x: places[n]!, z: z - (glad ? 0.7 : -0.7), turn: 0.1 });
    if (glad) mate.cheer(p.since, dt); else mate.keep({ smile: 0.5 }, dt);
  }

  // ---- the camera

  override camera(view: unknown, dt: number): CameraPose {
    const pose = super.camera(view, dt, { side: 0, camera: 'broadcast' });
    const k = reducedMotion() ? 0 : this.shaking ** 2 * 0.1;
    if (k < 1e-4) return pose;
    const by = (a: Vec3): Vec3 => v3(a.x + k * Math.sin(this.time * 51), a.y + k * Math.sin(this.time * 69), a.z);
    return { ...pose, pos: by(pose.pos), look: by(pose.look) };
  }
  protected aim(p: SendokView): Aim {
    const end = startOf(p.relay) - longOf(p.relay);
    if (p.best) return { pos: v3(0.5, 1.5, end - 4.6), look: v3(0.15, 1, end - 0.7), fov: 42, rate: 2.6 };
    const m = this.mine(p);
    if (p.phase === 'rest' || (p.relay && p.first !== null && p.first > 0.3)) return { pos: v3(0.9, 1.7, end - 4.6), look: v3(0, 0.95, end + 0.6), fov: 48, rate: 2.6 };
    if (!m) return this.all(p);
    const a = this.at(p, m);
    // Of two who stand face to face one sees both, and the spoons between them.
    if (m.does === 'pass' || m.does === 'turn') return { pos: v3(a.lane + 2.3, 1.95, a.z + (m.does === 'pass' ? 0.4 : 1.1)), look: v3(a.lane, 1.25, a.z - (m.does === 'pass' ? 0.65 : 0)), fov: 46, rate: 4 };
    if (p.phase === 'still' && p.since < 0.7 && !p.relay) return { pos: v3(3.4, 1.5, a.z - 3.4), look: v3(0, 1.1, a.z), fov: 46, rate: 9 };
    const x = a.lane + (a.x - a.lane) * 0.55;
    if (m.does === 'lost' || m.does === 'home') return { pos: v3(x + 1.7, 1.7, a.z + 2.5), look: v3(x - 0.1, 0.75, a.z - 0.5), fov: 48, rate: 5 };
    return { pos: v3(x + 1.42, 1.92, a.z + 0.86), look: v3(x + 0.02, 1.26, a.z - 1.25), fov: 50, rate: 7 };
  }
  /** With several people here: behind the last of them, and high enough to see the first. */
  private all(p: SendokView): Aim {
    const on = p.men.filter((m) => m.hand !== null && m.does !== 'wait' && !(p.relay && m.slot % 2 === 0 && m.does === 'done'));
    const zs = (on.length ? on : p.men).map((m) => this.at(p, m).z);
    const [front, rear] = [Math.min(...zs), Math.max(...zs)];
    const apart = clamp((rear - front) / 8);
    return { pos: v3(1.9, 2.7 + 1.5 * apart, rear + 3.5 + apart), look: v3(0, 0.95 - 0.4 * apart, rear - 1.4 - (rear - front) * 0.45), fov: 50, rate: 3 };
  }
}
export const createSendokScene = (): SendokScene => new SendokScene();
