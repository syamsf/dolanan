import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { sideOf, type View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { smooth } from '../../../core/render/ease.ts';
import { canvasTexture } from '../../../core/render/kit.ts';
import { Mate } from '../../../core/render/person/mate.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { FIELD_SKY } from '../../../core/render/sportsGround.ts';
import { RingCue, type RingWay } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Trail } from '../../../core/stage/trail.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { PenaltyView, Side } from '../match.ts';
import { KEEPER_Z, LINE, P } from '../rules.ts';
import { spread, type Dive } from '../shot.ts';
import { CATCH, dive, KEEP, KICK } from './moves.ts';
import { keeperGlove, pitch, type Net } from './place.ts';
import { SOUNDS, type Told } from './sounds.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Where the run-up begins, in the time of the kick: 0 is when the foot meets the ball. */
const STANDS = -1.4;

function football(): Mesh {
  const skin = canvasTexture(128, 64, (g) => {
    g.fillStyle = '#fbfaf6';
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#1d2b45';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(i * 22 + (j % 2) * 11 + 6, j * 22 + 10, 5.5, 0, 7); g.fill(); }
  });
  const o = new Mesh(new SphereGeometry(P.r, 24, 16), new MeshStandardMaterial({ ...(skin ? { map: skin } : { color: '#fbfaf6' }), roughness: 0.5 }));
  o.castShadow = true;
  return o;
}
/** Where the shooter looks: a ring as large as the shot may go off, seen from both sides. */
class Sight {
  readonly group = new Group();
  private readonly ring: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly dot: Mesh<SphereGeometry, MeshBasicMaterial>;
  constructor() {
    const look = { transparent: true, depthTest: false, toneMapped: false, side: DoubleSide } as const;
    this.ring = new Mesh(new RingGeometry(0.84, 1, 48), new MeshBasicMaterial({ ...look, color: '#ffffff', opacity: 0.95 }));
    this.dot = new Mesh(new SphereGeometry(0.06, 12, 10), new MeshBasicMaterial({ ...look, color: '#ffffff' }));
    const dark = new Mesh(new RingGeometry(0.76, 1.09, 48), new MeshBasicMaterial({ ...look, color: '#1d2b45', opacity: 0.6 }));
    dark.renderOrder = 8;
    this.ring.add(dark);
    this.ring.renderOrder = this.dot.renderOrder = 9;
    this.group.add(this.ring, this.dot);
  }
  put(x: number, y: number, size: number, color: string): void {
    this.group.position.set(x, y, LINE + 0.05);
    this.ring.scale.setScalar(size);
    this.ring.material.color.set(color);
    this.dot.material.color.set(color);
  }
}

class PenaltyScene extends StageScene<PenaltyView> {
  readonly sky = FIELD_SKY;
  private readonly net: Net;
  private readonly mates = [new Mate(0, TEAM_COLORS[0]), new Mate(2, TEAM_COLORS[1])] as const;
  private readonly gloves = { R: keeperGlove('R'), L: keeperGlove('L') } as const;
  private readonly ball = football();
  private readonly shade = new Mesh(new SphereGeometry(1, 20, 4).scale(1, 0.001, 1), new MeshBasicMaterial({ color: '#0c1a2c', transparent: true, opacity: 0.3, depthWrite: false }));
  private readonly trail = new Trail(P.r * 0.8, 16);
  private readonly sight = new Sight();
  private readonly ring = new RingCue();
  private kick = 0;
  private phase: PenaltyView['phase'] = 'aim';
  /** Where the shooter is in the kick, s; they stand again on their own feet; and how the keeper was as the ball was stopped or was in. */
  private tau = STANDS;
  private free = false;
  private low: { x: number; y: number; lean: number } | null = null;
  private spin = v(1, 0, 0);
  private shaking = 0;
  /** The keeper is to be shown where to. */
  private rings = false;
  /** Which kick each picture showed last. */
  private readonly shown = new Map<string, string>();

  constructor() {
    const { place, net } = pitch();
    super(place);
    this.net = net;
    this.root.add(...this.mates.map((m) => m.group), this.gloves.R, this.gloves.L, this.ball, this.shade, this.trail.group, this.sight.group, this.ring.group);
  }
  override cut(): void { super.cut(); this.kick = 0; this.shown.clear(); this.shaking = 0; this.net.still(); }

  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data ?? {}) as Told) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type !== 'fx') return;
    const at = v(e.pos?.x ?? 0, e.pos?.y ?? 0, e.pos?.z ?? 0);
    const { k = 0, end } = (e.data ?? {}) as Told;
    if (e.name === 'kick') { this.sparks.burst(at, 10, 1.6, '#bfe08a', 0.4); this.shakes(0.25 + 0.3 * k); }
    else if (e.name === 'bend') this.sparks.burst(at, 12, 1.4, '#ffb02e', 0.3);
    else if (e.name === 'wood') { this.sparks.burst(at, 14, 2, '#ffffff', 0.3); this.shakes(0.6); }
    else if (e.name === 'catch' || e.name === 'hand' || e.name === 'body') this.sparks.burst(at, 13, 1.7, '#ffffff', 0.3);
    else if (e.name === 'net') this.net.hit(at.x, at.y, k);
    else if (e.name === 'end') { this.shakes(end === 'goal' ? 0.5 : 0.25); if (end === 'goal' || end === 'saved') this.place.crowd?.cheer(); else this.place.crowd?.sigh(); }
    else if (e.name === 'won') this.place.crowd?.cheer();
  }
  private shakes(k: number): void { this.shaking = Math.max(this.shaking, k); }

  protected draw(p: PenaltyView, real: number): void {
    const dt = real * p.pace;
    this.fx.update(null, real);
    this.net.update(real);
    this.shaking = Math.max(0, this.shaking - real * 1.6);
    // Another kick, or the same one from the beginning.
    if (p.kick !== this.kick || (p.phase === 'aim' && this.phase !== 'aim')) this.begins(p);
    if (p.phase === 'fly' && this.phase !== 'fly') { this.tau = Math.max(0, this.tau); this.spin = v(p.v.z, 0, -p.v.x).normalize(); }
    this.phase = p.phase;
    if (p.phase === 'over') this.ending(p, dt);
    else {
      this.shoots(p, this.mates[p.who], dt);
      this.keeps(p, this.mates[1 - p.who]!, dt);
    }
    this.flight(p, dt);
    this.wears(p);
    this.aids(p);
  }
  private wears(p: PenaltyView): void {
    const m = this.mates[1 - p.who]!;
    for (const S of ['R', 'L'] as const) {
      const [o, hand] = [this.gloves[S], m.person.bones[`hand${S}`]];
      o.visible = p.phase !== 'over';
      hand.updateWorldMatrix(true, false);
      o.position.copy(m.palm(S));
      o.quaternion.copy(hand.getWorldQuaternion(new Quaternion()));
      o.rotateZ(S === 'R' ? 0.645 : -0.645);
    }
  }
  private begins(p: PenaltyView): void {
    this.kick = p.kick;
    this.tau = STANDS;
    this.free = false;
    this.low = null;
    this.trail.clear();
    const [s, k] = [this.mates[p.who], this.mates[1 - p.who]!];
    for (const m of this.mates) m.reset();
    Object.assign(s, { x: 0, z: 0, turn: 0 });
    Object.assign(k, { x: p.step, z: KEEPER_Z, turn: Math.PI });
    this.ball.rotation.set(0.4, 0.3, 0);
  }
  private flight(p: PenaltyView, dt: number): void {
    if (!p.caught) this.ball.position.set(p.ball.x, p.ball.y, p.ball.z);
    const speed = Math.hypot(p.v.x, p.v.y, p.v.z);
    if (speed > 0.1 && !p.caught) this.ball.rotateOnWorldAxis(this.spin, Math.min(18, speed * 1.6) * dt);
    this.trail.put(p.phase === 'fly' && speed > 2 ? this.ball.position : null, p.bent ? '#ffb02e' : '#ffffff', 0.8);
    const { x, y, z } = this.ball.position;
    this.shade.position.set(x, 0.01, z);
    this.shade.scale.set(0.16 * (1 + y * 0.25), 1, 0.16 * (1 + y * 0.25));
    this.shade.material.opacity = 0.34 / (1 + y * 0.8);
  }

  // ---- the people

  /** One movement from the first step on; near its end it waits for the finger, or hurries to it. */
  private shoots(p: PenaltyView, m: Mate, dt: number): void {
    if (p.phase === 'run') {
      if (p.strikeAt !== null && p.t < p.strikeAt) this.tau += (Math.max(0, -this.tau) * dt) / Math.max(dt, p.strikeAt - p.t + dt);
      else {
        const usual = p.t - P.run - P.lead;
        const waits = -P.lead - 0.08 + 0.02 * Math.sin(this.time * 8);
        this.tau = usual < -P.lead - 0.05 ? usual : this.tau + (waits - this.tau) * (1 - Math.exp(-9 * dt));
      }
    } else if (p.phase === 'fly' || p.phase === 'after') this.tau += dt;
    if (this.tau > 1 && !this.free) { // the kick is over: from here they stand on their own feet, where it took them
      this.free = true;
      const q = KICK.part(this.tau);
      const at = m.out(q.hx!, 0, q.hz!);
      m.rebase(q.hx!, q.hz!);
      m.x = at.x;
      m.z = at.z;
    }
    if (!this.free) m.act(KICK.part(this.tau), dt, { calm: this.tau < -1.3 ? 0.3 : 0 });
    else if (p.phase === 'after' && p.since > 0.25) { if (p.goal) m.cheer(p.since - 0.25, dt); else m.sorry(p.since - 0.25, dt); } else m.keep({ hbend: 0.06, cbend: 0.1, focus: 0.8 }, dt, { stands: true });
  }

  /** On their toes until the ball is struck, a push off the near leg, and then long through the air. */
  private keeps(p: PenaltyView, m: Mate, dt: number): void {
    const d = p.dive;
    const age = d === null ? null : p.phase === 'after' ? 9 : p.phase === 'fly' ? p.since - d.at : p.early;
    m.z = KEEPER_Z;
    if (d && age !== null && age > 0) { if (d.side) this.throws(p, d, m, age, dt); else this.reaches(p, d, m, age, dt); return; }
    m.tip.rotation.z = 0;
    m.tip.position.set(0, 0, 0);
    m.y = 0;
    m.x = d ? d.from : p.step;
    if (p.phase === 'after' && p.since > 0.5) { if (p.goal) m.sorry(p.since - 0.5, dt); else m.cheer(p.since - 0.5, dt); return; }
    const b = p.phase === 'run' ? Math.sin(this.time * 7.5) : 0;
    m.keep(p.phase === 'aim' ? { ...KEEP, hy: -0.08, hbend: 0.2 } : { ...KEEP, hx: b * 0.06, hy: KEEP.hy! - Math.abs(b) * 0.05, htilt: -b * 0.05, Rh: Math.max(0, -b) * 0.35, Lh: Math.max(0, b) * 0.35 }, dt, { calm: 0.15, stands: p.phase === 'aim' });
  }
  /** To a side: the hips are what flies, and the body turns about them. */
  private throws(p: PenaltyView, d: Dive, m: Mate, age: number, dt: number): void {
    const s = d.side;
    const tall = m.tall;
    const flies = p.phase !== 'after';
    const q = flies ? clamp(age / d.sec) : 1;
    const [HIP, arm] = [0.89 * tall, 1.02 * tall];
    const most = 1.38 - 0.4 * clamp(d.y / 2.2);
    const ends = { x: d.x - d.from - Math.sin(most) * arm * s, y: Math.max(0.2, d.y - Math.cos(most) * arm) };
    let x = (ends.x * smooth(q - 0.12)) / smooth(0.88);
    let y = HIP + (ends.y - HIP) * smooth((q - 0.2) / 0.8) + Math.sin(clamp((q - 0.25) / 0.75) * Math.PI) * 0.1;
    let lean = most * (0.28 * smooth(q / 0.4) + 0.72 * smooth((q - 0.25) / 0.75));
    let u = q;
    if (!flies) { // down on the side, and a little further through the grass
      this.low ??= { x: ends.x, y: ends.y, lean: most };
      const a = p.since;
      const drop = Math.sqrt(Math.max(0, (this.low.y - 0.17) * 2) / 9.8) + 0.02;
      const f = clamp(a / drop);
      const hop = a > drop && a - drop < 0.2 ? Math.sin(((a - drop) / 0.2) * Math.PI) * 0.03 : 0;
      y = mix(this.low.y, 0.17, f * f) + hop;
      x = this.low.x + s * 0.34 * (1 - Math.exp(-5 * a));
      lean = mix(this.low.lean, 1.52, smooth(f));
      u = 1 + clamp(a / 0.6);
    }
    m.x = d.from;
    m.y = 0;
    m.tip.rotation.z = s * lean;
    m.tip.position.set(-x + Math.sin(s * lean) * HIP, y - Math.cos(lean) * HIP, 0);
    // They look back at the field: their right is the other way.
    const near = s === -1 ? 1 : -1;
    const hug = p.caught && !flies ? smooth((p.since - 0.12) / 0.45) : 0;
    const pose = dive(u, near, hug) as Record<string, number>;
    if (q < 0.5 && flies) { // the foot they push off with stays where it stands
      const foot = m.inside(v(m.x - near * 0.29 * tall, 0, m.z));
      const k = 1 - smooth((q - 0.3) / 0.2);
      for (const c of ['x', 'y', 'z'] as const) { const n = `${near === 1 ? 'R' : 'L'}${c}`; pose[n] = mix(pose[n]!, foot[c], k); }
    }
    const both = flies && (p.caught || p.hand) ? smooth((q - 0.5) / 0.4) : 0;
    const at = (side: number): Vector3 => v(d.x, d.y - near * s * side * P.r * 0.8, m.z + 0.14);
    m.act(pose, dt, { dangle: true, ...(both > 0.02 ? { holds: { R: m.grab(at(1), v(s, 0.3, 0), undefined, both), L: m.grab(at(-1), v(s, 0.3, 0), undefined, both) } } : {}) });
    if (p.caught) this.ball.position.copy(m.palm('R').add(m.palm('L')).multiplyScalar(0.5));
  }
  /** Straight up, or just there. */
  private reaches(p: PenaltyView, d: Dive, m: Mate, age: number, dt: number): void {
    const after = p.phase === 'after' ? p.since : 0;
    const q = clamp(age / d.sec);
    const jump = clamp((d.y - 1.9) / 0.5) * 0.35;
    m.x = d.from;
    m.tip.rotation.z = 0;
    m.tip.position.set(0, 0, 0);
    m.y = p.phase === 'after' ? Math.max(0, jump * (1 - (after / 0.3) ** 2)) : jump * smooth(q);
    if (p.phase === 'after' && !p.caught && after > 0.5) { m.y = 0; if (p.goal) m.sorry(after - 0.5, dt); else m.cheer(after - 0.5, dt); return; }
    const at = p.caught && p.phase === 'after' ? v(m.x, mix(d.y, 1.15, smooth(after / 0.4)), m.z + 0.3) : v(mix(d.from, d.x, smooth(q)), mix(1.05, d.y, smooth(q)), m.z + 0.32);
    const up = m.y > 0.02;
    const side = (k: 1 | -1): ReturnType<Mate['grab']> => m.grab(at.clone().add(v(-k * P.r * 0.95, 0, 0)), v(0, 1, 0.2), v(k * 0.5, 0.2, -1));
    m.keep(CATCH, dt, { stands: !up, dangle: up, calm: 0, holds: { R: side(1), L: side(-1) } });
    if (p.caught) this.ball.position.copy(at);
  }
  private ending(p: PenaltyView, dt: number): void {
    const won = p.winner ?? 0;
    this.mates.forEach((m, side) => {
      m.tip.rotation.z = 0;
      m.tip.position.set(0, 0, 0);
      m.y = 0;
      Object.assign(m, { x: side === won ? 0 : 1.9, z: side === won ? -2.2 : -3.4, turn: Math.PI });
      if (side === won) m.cheer(p.since, dt); else m.sorry(p.since, dt);
    });
  }

  private aids(p: PenaltyView): void {
    const mine = p.people[p.who];
    const color = !mine ? '#7fb0ff' : p.power > 0.86 ? '#ff6a4a' : p.power > P.from ? '#ffb02e' : '#ffe14d';
    const shaky = mine ? Math.max(0, p.held - P.shaky + 0.3) * 0.12 : 0;
    this.sight.put(p.look.x + Math.sin(this.time * 23) * shaky, p.look.y + Math.cos(this.time * 19) * shaky, mine ? 0.17 + 1.4 * spread(p.power, p.held) : 0.3, color);
    const t = p.target;
    let way: RingWay = 'any';
    if (t) { const right = -(t.x - p.step); way = Math.abs(right) > 0.5 ? (right > 0 ? 'right' : 'left') : t.y > 1.5 ? 'up' : 'any'; }
    this.rings = t !== null && !p.dive;
    this.ring.show(t && v3(t.x, t.y, KEEPER_Z), 0, way, 0.5, 1, 'cueDive');
  }

  // ---- the camera: behind whoever shoots, or behind the goal for whoever keeps

  private sideAt(at: View): Side { return at.slot === undefined ? at.side : sideOf(at.slot); }
  private keepsAt(p: PenaltyView, at: View): boolean { const side = this.sideAt(at); return p.phase !== 'over' && side !== p.who && p.people[side]; }
  override camera(view: unknown, dt: number, at: View = { side: 0, camera: 'broadcast' }): CameraPose {
    const p = view as PenaltyView;
    const pose = super.camera(view, dt, at);
    this.place.group.rotation.y = 0; // there is one goal, whoever looks
    // Only for this picture: it is drawn next.
    const keeps = this.keepsAt(p, at);
    this.net.through(keeps);
    this.sight.group.visible = (p.phase === 'aim' && p.since > 0.2) || p.phase === 'run';
    this.ring.group.visible = keeps && this.rings;
    const k = reducedMotion() ? 0 : this.shaking ** 2 * 0.1;
    if (k < 1e-4) return pose;
    const by = (a: Vec3): Vec3 => v3(a.x + k * Math.sin(this.time * 51), a.y + k * Math.sin(this.time * 69), a.z);
    return { ...pose, pos: by(pose.pos), look: by(pose.look) };
  }
  protected aim(p: PenaltyView, at: View): Aim {
    const key = `${at.side} ${at.camera} ${at.slot ?? ''}`;
    const now = this.shown.get(key) !== `${p.kick}` && p.phase !== 'over';
    this.shown.set(key, `${p.kick}`);
    const half = at.camera === 'half';
    if (p.phase === 'over') return { pos: v3(0.9, 1.6, 2.1), look: v3(0.25, 1.05, -2.2), fov: half ? 48 : 38, rate: 2 };
    // Over the keeper's head and over the bar: from any lower they would hide the ball, and whoever shoots it.
    if (this.keepsAt(p, at)) return { pos: v3(p.step * 0.3, 4.1, LINE - 5 + (p.phase === 'after' ? 0.5 : 0)), look: v3(p.step * 0.2, 0.75, LINE + 2.9), fov: half ? 76 : 42, rate: 4, now };
    if (p.phase === 'after' && p.since > 0.15) return { pos: v3(1.1, 1.75, 2.2), look: v3(clamp(p.ball.x, -2, 2) * 0.5, 0.95, LINE), fov: half ? 40 : 32, rate: 1.6 };
    return { pos: v3(1.1, 2.35, 8.9), look: v3(-0.1, 0.45, LINE), fov: half ? 34 : 29, rate: 4, now };
  }
}
export const createPenaltyScene = (): PenaltyScene => new PenaltyScene();
