import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3, type Group } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { tongue } from '../../../core/lang.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { smooth } from '../../../core/render/ease.ts';
import { Mate } from '../../../core/render/person/mate.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { FIELD_SKY } from '../../../core/render/sportsGround.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Trail } from '../../../core/stage/trail.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { baseAt, MEET, on, pathFrom, pathOf, playOut, type Play } from '../ball.ts';
import type { BattingView, Runner } from '../match.ts';
import { B, BASES, COVERS, FIELD, type Flat, type Pitch } from '../rules.ts';
import { BATTER, LEADS, STOOPS, THROW, WAITS } from './moves.ts';
import { ballpark, glove, stick, SWEET } from './place.ts';
import { SOUNDS, type Told } from './sounds.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const PLATE = v(MEET.x, MEET.y, MEET.z);
/** Where the batter stands, for somebody as tall as 1, so that the bat meets the ball over the plate. */
const BOX = ((): Flat => { const m = BATTER.at(0); const l = Math.hypot(m.dx!, m.dy!, m.dz!); return { x: m.gz! + (m.dz! / l) * SWEET, z: -(m.gx! + (m.dx! / l) * SWEET) }; })();
/** s after the hit: when the batter lets go of the bat and runs. */
const RUNS = 0.32;
/** How fast runners go on a home run, against the usual. */
const TROT = 1 / 0.62;
const gap = (a: Flat, b: Flat): number => Math.hypot(a.x - b.x, a.z - b.z);
/** When whoever has the ball throws it, s. */
const throwsAt = (p: Play): number => p.there - gap(p.spot, BASES[p.to]!) / B.throws;
const coverOf = (p: Play): number => { const c = COVERS[p.to]!; return c === p.by ? (p.to === 1 ? 0 : 1) : c; };

class BattingScene extends StageScene<BattingView> {
  readonly sky = FIELD_SKY;
  override readonly sides = undefined;
  private readonly park: ReturnType<typeof ballpark>;
  private readonly bats = [0, 1, 2, 3].map((s) => new Mate(s, TEAM_COLORS[0]));
  private readonly men = [2, 3, 0, 1, 2, 3].map((s) => new Mate(s, TEAM_COLORS[1]));
  private readonly gloves = this.men.map(glove);
  private readonly stick = stick();
  private readonly ball = new Mesh(new SphereGeometry(0.06, 16, 12), new MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.25 }));
  private readonly shade = new Mesh(new SphereGeometry(1, 20, 4).scale(1, 0.001, 1), new MeshBasicMaterial({ color: '#0c1a2c', transparent: true, opacity: 0.3, depthWrite: false }));
  private readonly trail = new Trail(0.055, 16);
  /** Where a high ball comes down. */
  private readonly drop = new Mesh(new RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.9, depthWrite: false }));
  private readonly swings = new RingCue();
  private readonly throws = new RingCue();
  private readonly pops = new Pops();

  private team = '';
  private turn = -1;
  private going: { no: number; p: Play } | null = null;
  /** Where the bat is in its swing (moves.ts), where it was as that began, and s since then. */
  private u = -2;
  private u0 = -2;
  private sw = 9;
  private lead: number = B.lead;
  private met: number | null = null;
  /** The bat on the ground: how fast it falls, m/s. */
  private fallen: number | null = null;
  /** The pitcher's throw: s since the ball left the hand, and from where. */
  private w = 9;
  private kind: Pitch = 'fast';
  private hand = v(0.25, 1.8, 0.8 - B.mound);
  /** Where the ball is, and whether somebody holds it. */
  private at = v(0, -5, 0);
  private held = false;
  /** Where it was let go of for a throw. */
  private left = v(0, 1.7, 0);
  private booms = 0;
  private shaking = 0;

  constructor() {
    const park = ballpark();
    super(park.place);
    this.park = park;
    this.ball.castShadow = true;
    this.root.add(...this.bats.map((m) => m.group), ...this.men.map((m) => m.group), ...this.gloves, this.stick, this.ball, this.shade, this.drop, this.trail.group, this.swings.group, this.throws.group, this.pops.group);
  }
  from(_view: View): void {}
  override cut(): void { super.cut(); this.team = ''; this.turn = -1; this.going = null; this.booms = this.shaking = 0; this.trail.clear(); }

  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data ?? {}) as Told) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type !== 'fx') return;
    const { k = 0, at = 0, n = 0, close = false, side = 0 } = (e.data ?? {}) as Told;
    const say = tongue();
    if (e.name === 'crack') { this.sparks.burst(this.at, 10 + Math.round(k * 14), 2.4, '#fff4d8', 0.4); if (k >= 1) this.shaking = 0.5; }
    else if (e.name === 'boom') { this.booms = 6; this.place.crowd?.cheer(); }
    else if (e.name === 'out' || e.name === 'safe') {
      const b = at ? BASES[at]! : { x: 1.2, z: -1 };
      this.pops.add(say.say(e.name === 'out' ? 'btOutPop' : 'btSafePop'), v(b.x, at ? 2.5 : 2.1, b.z), e.name === 'out' ? '#ff6a4a' : '#8ff0a8', at ? 1.5 : 0.7, 0.5);
      if (close) this.shaking = Math.max(this.shaking, 0.35);
      this.place.crowd?.cheer();
    } else if (e.name === 'run') {
      const far = this.going?.p.path.far ?? 0;
      const p = this.park.rings.visible ? v(this.at.x, 2.2 + far * 0.05, this.at.z) : v(0.4, 2.3, -1.2);
      this.pops.add(`+${n}`, p, TEAM_COLORS[side], this.park.rings.visible ? 1 + far * 0.06 : 0.9, 0.5);
      this.place.crowd?.cheer();
    } else if (e.name === 'won') this.place.crowd?.cheer();
  }

  private batter(p: BattingView): Mate { return this.bats[p.up]!; }
  /** So far would a swing be from just right, s. */
  private due(p: BattingView): number { return p.fly - B.lead - p.t; }

  protected draw(p: BattingView, dt: number): void {
    this.fx.update(null, dt);
    this.pops.update(dt);
    this.shaking = Math.max(0, this.shaking - dt * 1.6);
    this.park.bases.visible = !p.contest;
    this.park.rings.visible = p.contest;
    if (p.kind) this.kind = p.kind;
    const team = `${p.half} ${p.inning} ${p.contest}`;
    if (team !== this.team) { this.team = team; this.changes(p); }
    if (p.turn !== this.turn && p.phase !== 'swap') { this.turn = p.turn; this.comesUp(p); }
    if (p.hit && p.hit.no !== this.going?.no) this.going = { no: p.hit.no, p: playOut(pathFrom(MEET, p.hit.l), p.hit.was, p.hit.outs) };
    if (!p.hit) this.going = null;
    const g = this.going?.p ?? null;
    const off = p.walk !== null || (g !== null && !p.contest && !g.path.foul && p.run > RUNS);
    if (p.phase === 'over') this.ending(p, dt);
    else {
      if (!off) { this.fallen = null; this.swinging(p, dt); this.holds(p, dt); } else this.falls(dt);
      this.bats.forEach((m, i) => this.runs(p, g, m, i, off, dt));
      this.men.forEach((m, i) => this.fields(p, g, m, i, dt));
    }
    this.flies(p, g);
    this.aids(p, g);
    if (this.booms > 0 && g && Math.random() < dt * 5) {
      this.booms--;
      this.sparks.burst(v(g.spot.x + (Math.random() - 0.5) * 16, 9 + Math.random() * 6, g.spot.z - 4), 46, 4.5, ['#ffd21f', '#ff6a9a', '#5aa2ff', '#ffffff'][this.booms % 4]!, 0.3);
    }
  }
  /** The two teams go to their places. */
  private changes(p: BattingView): void {
    const [bats, fields] = [TEAM_COLORS[p.half], TEAM_COLORS[1 - p.half]!];
    for (const m of this.bats) { m.reset(); m.person.dye.set(bats); Object.assign(m, { x: 0, z: 30, turn: 0 }); }
    this.men.forEach((m, i) => { m.reset(); m.person.dye.set(fields); Object.assign(m, { x: FIELD[i]!.x, z: FIELD[i]!.z, turn: Math.PI }); });
    this.w = 9;
    this.going = null;
    this.trail.clear();
  }
  private comesUp(p: BattingView): void {
    const m = this.batter(p);
    m.reset();
    Object.assign(m, { x: BOX.x * m.tall, z: BOX.z * m.tall, turn: -Math.PI / 2 });
    this.u = this.u0 = -2;
    this.sw = 9;
    this.fallen = null;
  }

  // ---- the batter

  private swinging(p: BattingView, dt: number): void {
    if (p.swing) {
      if (p.swing.t < this.sw) this.u0 = Math.min(-0.3, this.u); // it begins
      Object.assign(this, { sw: p.swing.t, lead: p.swing.lead, met: p.swing.turn });
    } else this.sw += dt;
    const t = this.sw;
    if (t < 1.9) {
      const after = t - this.lead;
      this.u = after < 0 ? this.u0 * (1 - (t / this.lead) ** 1.35) : after < 0.34 ? 1 - (1 - after / 0.34) ** 2.1 : t < 1.05 ? 1 : 1 + smooth((t - 1.05) / 0.8);
      return;
    }
    if (this.u > 0) this.u = -2;
    const due = this.due(p);
    const want = p.phase === 'pitch' && due > -0.25 ? -2 + smooth((0.5 - due) / 0.4) : p.phase === 'wind' && p.since > B.wind - 0.3 ? -1.9 : -2;
    this.u += clamp(want - this.u, -2.6 * dt, 4.5 * dt);
  }
  /** Where the lower hand has the bat, and the way the bat points, in the world. */
  private batAt(m: Mate, u: number): { grip: Vector3; way: Vector3 } {
    const q = BATTER.at(u);
    const grip = m.out(q.gx!, q.gy!, q.gz!);
    const d = v(q.dx!, q.dy!, q.dz!).normalize();
    const way = m.out(d.x, d.y, d.z).sub(m.out(0, 0, 0)).normalize();
    const turn = this.met === null || this.sw > 1.9 ? 0 : -clamp(this.met, -0.9, 0.9) * 0.55 * Math.max(0, 1 - Math.abs(u) / 0.6);
    return { grip, way: way.applyAxisAngle(v(0, 1, 0), turn) };
  }
  private meets(p: BattingView): Vector3 { const m = this.batter(p); const { grip, way } = this.batAt(m, 0); return grip.addScaledVector(way, SWEET * m.tall); }
  /** The bat first, then both hands onto it. */
  private holds(p: BattingView, dt: number): void {
    const m = this.batter(p);
    const calm = clamp(1 - Math.abs(this.u + 2) * 3) + clamp(1 - Math.abs(this.u - 2) * 3);
    const { grip, way } = this.batAt(m, this.u);
    way.add(v(Math.sin(this.time * 3.1) * 0.07 * calm, 0, Math.cos(this.time * 3.1) * 0.07 * calm)).normalize();
    this.stick.visible = m.group.visible = true;
    this.stick.position.copy(grip);
    this.stick.quaternion.setFromUnitVectors(v(0, 1, 0), way);
    const hold = (far: number): ReturnType<Mate['grab']> => m.grab(grip.clone().addScaledVector(way, far * m.tall), way);
    m.act({ ...BATTER.part(this.u), rg: 1, lg: 1, focus: 0.9, smile: 0 }, dt, { calm: 0.15 * calm, holds: { L: hold(0.02), R: hold(0.115) } });
  }
  /** It is let go of, and lies there. */
  private falls(dt: number): void {
    this.fallen = (this.fallen ?? 0) + 9.8 * dt;
    const { position, quaternion } = this.stick;
    if (position.y > 0.05) { position.x -= dt * 0.9; position.z += dt * 0.5; }
    position.y = Math.max(0.04, position.y - this.fallen * dt);
    const now = v(0, 1, 0).applyQuaternion(quaternion);
    quaternion.setFromUnitVectors(v(0, 1, 0), now.lerp(v(1, 0, 0.4).normalize(), 1 - Math.exp(-7 * dt)).normalize());
  }

  // ---- those who run

  private static turns(m: Mate, want: number, rate: number, dt: number): void { m.turn += Math.atan2(Math.sin(want - m.turn), Math.cos(want - m.turn)) * (1 - Math.exp(-rate * dt)); }
  private static faces(m: Mate, x: number, z: number, dt: number): void { BattingScene.turns(m, Math.atan2(m.x - x, m.z - z), 11, dt); }
  /** Towards there, no faster than that, m/s. */
  private static goes(m: Mate, x: number, z: number, speed: number, dt: number): void {
    const far = Math.hypot(x - m.x, z - m.z);
    const k = far < 1e-4 ? 1 : Math.min(1, (speed * dt) / far);
    m.x += (x - m.x) * k;
    m.z += (z - m.z) * k;
  }
  private runs(p: BattingView, g: Play | null, m: Mate, i: number, off: boolean, dt: number): void {
    if (i === p.up && !off) return;
    const r = p.runners.find((q) => q.m === i);
    m.group.visible = r !== undefined;
    if (!r) return;
    const t = g ? p.run : p.walk ?? 0;
    const fast = g?.path.home ? TROT : 1;
    const s = r.from + clamp(((t - (r.from === 0 ? B.off : B.off * 0.5)) * B.run * fast) / B.base, 0, r.to - r.from);
    const k = Math.min(3, Math.floor(s));
    const [a, b] = [BASES[k]!, BASES[k + 1]!];
    const still = s >= r.to - 0.001 || t <= 0;
    const to = this.runsTo(r, s - k, k, still, m.tall);
    if (m.z > 25) { m.reset(); Object.assign(m, to); }
    BattingScene.goes(m, to.x, to.z, 12, dt);
    BattingScene.turns(m, still ? Math.atan2(m.x, m.z + B.mound) : Math.atan2(a.x - b.x, a.z - b.z), 10, dt);
    if (r.home && g) return m.cheer(Math.max(0, p.run - baseAt(r.to - r.from) / fast), dt);
    if (r.out && g && still && p.run > Math.max(g.there, g.runner)) return m.sorry(p.run - Math.max(g.there, g.runner), dt);
    m.draw(still ? LEADS : { hbend: 0.12, cbend: 0.12, rg: 0.9, lg: 0.9, focus: 0.5, open: 0.3 }, dt, { calm: 0.2 });
  }
  /** Between two bases; from beside the plate at first; and behind the base once they are there, so that whoever catches there has room. */
  private runsTo(r: Runner, f: number, k: number, still: boolean, tall: number): Flat {
    const [a, b] = [BASES[k]!, BASES[k + 1]!];
    if (still && r.to < 4) {
      const q = BASES[Math.round(r.to)]!;
      const l = Math.hypot(q.x, q.z + B.mound) || 1;
      return { x: q.x + (q.x / l) * 0.3, z: q.z + ((q.z + B.mound) / l) * 0.3 };
    }
    const to = { x: mix(a.x, b.x, f), z: mix(a.z, b.z, f) };
    if (r.from !== 0 || k !== 0 || f >= 0.25) return to;
    const q = smooth(f / 0.25);
    return { x: mix(BOX.x * tall, to.x, q), z: mix(BOX.z * tall, to.z, q) };
  }

  // ---- the six in the field

  private fields(p: BattingView, g: Play | null, m: Mate, i: number, dt: number): void {
    const seen = i === 0 || !p.contest;
    m.group.visible = this.gloves[i]!.visible = seen;
    if (!seen) return;
    const home = FIELD[i]!;
    const t = p.run;
    if (i === 0) {
      if (p.phase === 'wind') this.w = p.since - B.wind; else this.w = Math.min(9, this.w + dt);
    }
    if (i === 0 && (!g || t < 0.35) && gap(m, home) <= 0.4) {
      Object.assign(m, { x: home.x, z: home.z, turn: Math.PI });
      m.act(THROW[this.kind].part(this.w), dt, { calm: this.w > 2 ? 0.2 : 0 });
    } else if (!g || p.contest) {
      const far = gap(m, home);
      if (far > 0.05) BattingScene.goes(m, home.x, home.z, 6, dt);
      if (far > 0.5) BattingScene.faces(m, home.x, home.z, dt); else BattingScene.faces(m, 0, 0, dt);
      m.draw(far > 0.3 ? {} : WAITS, dt, { calm: 0.4 });
    } else if (i === g.by) this.gets(g, m, home, t, dt);
    else if (g.by !== null && !g.caught && i === coverOf(g)) this.covers(g, m, t, dt);
    else {
      BattingScene.faces(m, this.at.x, this.at.z, dt);
      if (g.path.home && i > 2) BattingScene.goes(m, mix(home.x, g.spot.x, 0.3), mix(home.z, g.spot.z, 0.3), 3.5, dt);
      m.draw(m.speed > 0.4 ? {} : { ...WAITS, nbend: -0.1 }, dt, { calm: 0.4 });
    }
    this.wears(m, this.gloves[i]!);
  }
  /** Runs to the ball, has it, and throws it. */
  private gets(g: Play, m: Mate, home: Flat, t: number, dt: number): void {
    const { spot } = g;
    const starts = B.sees * 0.8;
    const k = smooth((t - starts) / Math.max(0.1, g.t - starts));
    const [x, z] = [mix(home.x, spot.x, k), mix(home.z, spot.z, k)];
    const l = Math.hypot(x, z) || 1;
    m.x = x + (x / l) * 0.28; // behind it, as seen from home
    m.z = z + (z / l) * 0.28;
    const [near, has] = [t > g.t - 0.4, t >= g.t];
    const base = BASES[g.to]!;
    if (!near && k > 0.02) BattingScene.faces(m, 2 * spot.x - home.x, 2 * spot.z - home.z, dt);
    else if (has && !g.caught) BattingScene.faces(m, base.x, base.z, dt);
    else BattingScene.faces(m, 0, 0, dt);
    if (!near) return m.draw(k > 0.02 ? { focus: 1, open: 0.3 } : WAITS, dt);
    if (t < g.t + 0.22) {
      const q = has ? 1 : smooth((t - g.t + 0.4) / 0.35);
      const at = v(spot.x, spot.y, spot.z);
      return m.draw(at.y < 0.7 ? STOOPS : { nbend: -0.3 * clamp(at.y - 1.2), focus: 1 }, dt, { stands: k > 0.95, holds: { L: m.grab(at, v(0, 1, 0), undefined, q), R: m.grab(at.clone().add(v(0.06, 0.06, 0)), v(0, 1, 0), undefined, q * 0.9) } });
    }
    if (g.caught) return m.cheer(t - g.t - 0.22, dt);
    const u = (t - throwsAt(g)) / 0.3;
    const q = smooth((u + 0.55) / 0.55);
    const at = m.out(0.36, 1.5, 0.34);
    if (u >= -0.5) at.lerp(m.out(0.1, 1.5, -0.62), q);
    at.y += Math.sin(q * Math.PI) * 0.3;
    m.draw({ cyaw: -0.5 + 0.9 * q, cbend: 0.1 + 0.25 * q, hyaw: -0.3 + 0.5 * q, Lz: -0.28, Rz: 0.22, Rh: 0.5 * q, focus: 1, lx: -0.3, ly: 1.1, lz: -0.3 + 0.3 * q }, dt, { stands: true, holds: { R: m.grab(at, v(0, 1, -0.2), undefined, u < 1.6 ? 1 : 0) } });
  }
  /** Stands at the base it is thrown to, a little inside, and reaches for it. */
  private covers(g: Play, m: Mate, t: number, dt: number): void {
    const b = BASES[g.to]!;
    const l = Math.hypot(b.x, b.z + B.mound) || 1;
    const to = { x: b.x - (b.x / l) * 0.85, z: b.z - ((b.z + B.mound) / l) * 0.85 };
    if (t > 0.3) BattingScene.goes(m, to.x, to.z, 6.4, dt);
    if (gap(m, to) > 0.4) { BattingScene.faces(m, to.x, to.z, dt); return m.draw({}, dt); }
    BattingScene.faces(m, g.spot.x, g.spot.z, dt);
    const has = t >= g.there;
    const q = has ? 1 : smooth((t - g.there + 0.5) / 0.4);
    m.draw({ hbend: 0.12, cbend: 0.1, Rz: 0.2, Lz: -0.4 * q, focus: 1 }, dt, { stands: true, holds: { L: m.grab(has ? m.out(-0.2, 1.2, -0.5) : m.out(-0.16, 1.3, -0.62), v(0, 1, 0), undefined, q) } });
  }
  private wears(m: Mate, o: Group): void {
    const hand = m.person.bones.handL;
    hand.updateWorldMatrix(true, false);
    o.position.copy(m.palm('L'));
    o.quaternion.copy(hand.getWorldQuaternion(new Quaternion()));
    o.rotateZ(-0.645);
  }

  // ---- the ball

  private flies(p: BattingView, g: Play | null): void {
    this.held = false;
    let shown = true;
    if (p.phase === 'wind') { this.hand.copy(this.men[0]!.palm('R')); this.at.copy(this.hand); }
    else if (p.phase === 'pitch') {
      const c = pathOf(this.kind, this.hand, p.t / p.fly);
      this.at.set(c.x, c.y, c.z);
      if (p.swing && p.swing.turn !== null) this.at.lerp(this.meets(p), clamp(p.swing.t / p.swing.lead) ** 2);
    } else if (p.phase === 'gone' && p.since < 0.25) { const c = pathOf(this.kind, this.hand, 1.4 + p.since * 0.4); this.at.set(c.x, c.y, c.z); } else if (g && p.phase === 'play') this.where(p, g);
    else shown = false;
    this.ball.visible = this.shade.visible = shown;
    this.ball.position.copy(this.at);
    // Far away it is drawn larger than it is, or nobody would see it.
    this.ball.scale.setScalar(this.held ? 1.3 : p.phase === 'play' ? 1 + Math.min(2.2, this.at.distanceTo(PLATE) * 0.055) : 1);
    this.trail.put(shown && p.phase !== 'wind' && !this.held ? this.at : null, g?.path.home ? '#ffd21f' : '#ffffff', 0.9);
    this.shade.position.set(this.at.x, 0.01, this.at.z);
    this.shade.scale.set(0.13 * (1 + this.at.y * 0.25), 1, 0.13 * (1 + this.at.y * 0.25));
    this.shade.material.opacity = 0.34 / (1 + this.at.y * 0.3);
  }
  /** On its way, in the hand of whoever has it, thrown, and there. */
  private where(p: BattingView, g: Play): void {
    const t = p.run;
    if (g.by === null || t < g.t) {
      const q = on(g.path, t);
      const was = this.meets(p).sub(PLATE); // it leaves the bat where the bat is
      const k = 1 - smooth(t / 0.15);
      this.at.set(q.x + was.x * k, q.y + was.y * k, q.z + was.z * k);
      return;
    }
    const from = this.men[g.by]!;
    const go = throwsAt(g);
    if (g.caught || t < go) { this.held = true; this.left.copy(this.at.copy(from.palm('L')).lerp(from.palm('R'), smooth((t - g.t - 0.12) / 0.22)).add(v(0, 0.04, 0))); return; } // out of the glove, into the other hand
    if (t >= g.there) { this.held = true; this.at.copy(this.men[coverOf(g)]!.palm('L')).add(v(0, 0.03, 0)); return; }
    const b = BASES[g.to]!;
    const k = clamp((t - go) / Math.max(0.05, g.there - go));
    const to = this.men[coverOf(g)]!.palm('L');
    this.at.lerpVectors(this.left, to, k);
    this.at.y += Math.sin(k * Math.PI) * Math.min(3, gap(g.spot, b) * 0.07);
  }

  private aids(p: BattingView, g: Play | null): void {
    const { path } = g ?? {};
    const falls = path && !path.home && p.run < path.down && path.down > 0.9 && !(g!.by !== null && p.run >= g!.t);
    this.drop.visible = falls === true;
    if (path && falls) { const q = on(path, path.down); this.drop.position.set(q.x, 0.03, q.z); this.drop.scale.setScalar(0.55 + 1.6 * clamp(1 - p.run / path.down)); }
    const due = this.due(p);
    const bats = p.phase === 'pitch' && p.people[p.half] && !p.swing && due > -B.edge;
    this.swings.show(bats ? v3(PLATE.x, PLATE.y, PLATE.z) : null, due, 'any', 0.36, 0.72, 'cueHit');
    const pitches = p.phase === 'wind' && p.people[1 - p.half] && !p.threw;
    this.throws.show(pitches ? v3(-1.25, 1.35, -B.mound) : null, B.wind - B.closes - p.since, 'down', 0.8, 0.9, 'cueThrow');
  }
  private ending(p: BattingView, dt: number): void {
    this.stick.visible = false;
    for (const o of [...this.men.map((m) => m.group), ...this.gloves]) o.visible = false;
    this.bats.forEach((m, i) => {
      m.person.dye.set(TEAM_COLORS[p.winner ?? 0]);
      Object.assign(m, { x: [-1.5, -0.5, 0.5, 1.5][i]!, z: -2.4 - (i % 2) * 0.5, turn: Math.PI });
      m.group.visible = true;
      m.cheer(p.since, dt);
    });
  }

  // ---- the camera

  override camera(view: unknown, dt: number): CameraPose {
    const pose = super.camera(view, dt, { side: 0, camera: 'broadcast' });
    const k = reducedMotion() ? 0 : this.shaking ** 2 * 0.1;
    if (k < 1e-4) return pose;
    const by = (a: Vec3): Vec3 => v3(a.x + k * Math.sin(this.time * 51), a.y + k * Math.sin(this.time * 69), a.z);
    return { ...pose, pos: by(pose.pos), look: by(pose.look) };
  }
  protected aim(p: BattingView): Aim {
    if (p.phase === 'over') return { pos: v3(0.6, 1.9, 4.2), look: v3(0, 1, -2.6), fov: 42, rate: 2 };
    if (p.phase === 'swap') return { pos: v3(0, 9, 12), look: v3(0, 0, -15), fov: 44, rate: 1.5 };
    if (p.walk !== null) return { pos: v3(0, 6, 11), look: v3(2, 0, -9), fov: 42, rate: 2.2 };
    const g = p.phase === 'play' ? this.going?.p : undefined;
    if (!g) return { pos: v3(0.55, 2.15, 5.5), look: v3(-0.35, -0.45, -B.mound), fov: 29, rate: 4 };
    const { path } = g;
    const [x, y, z] = [this.at.x, this.at.y, this.at.z];
    if (p.contest || g.by === null) { // after the ball
      const q = on(path, path.down);
      const near = clamp(1 - p.run / 0.6);
      return { pos: v3(0.9 + q.x * 0.06, 2.8 + path.far * 0.1, 6), look: v3(x, y * 0.7, Math.min(-5 * near, z)), fov: 36, rate: 5.5 };
    }
    const b = BASES[g.to]!;
    if (!g.caught && p.run > g.t + 0.35) return { pos: v3(b.x * 0.45 + 1, 4.6, b.z * 0.3 + 5.5), look: v3(b.x * 0.9, 0.8, b.z), fov: 34 - 4 * smooth((p.run - g.there + 0.6) / 0.5), rate: 3.4 };
    const wide = clamp((Math.hypot(g.spot.x, g.spot.z) - 12) / 18);
    return { pos: v3(x * 0.1 + 0.5, 5.6 + 2.6 * wide, 11), look: v3(x * 0.5, y * 0.25 - 0.5, Math.min(-9, z * 0.62)), fov: 41, rate: 3.2 };
  }
}
export const createBattingScene = (): BattingScene => new BattingScene();
