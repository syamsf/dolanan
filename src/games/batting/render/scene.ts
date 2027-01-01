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
import { MEET, on, pathFrom, pathOf, type Path } from '../ball.ts';
import type { Man, Runner } from '../field.ts';
import type { BattingView } from '../match.ts';
import { B, BASES, FIELD, type Flat, type Pitch } from '../rules.ts';
import { BATTER, LEADS, LIFTS, SLIDE, SPENT, STOOPS, THROW, WAITS } from './moves.ts';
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
const gap = (a: Flat, b: Flat): number => Math.hypot(a.x - b.x, a.z - b.z);
/** From the throw in the match until the ball leaves the hand that is seen, s. */
const LEAVES = 0.09;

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
  private readonly catches = new RingCue();
  private readonly pops = new Pops();

  private team = '';
  private turn = -1;
  private going: { no: number; path: Path } | null = null;
  /** How far down in a slide each of the four is, 0..1. */
  private readonly slid = [0, 0, 0, 0];
  /** Where a ball comes down, or is picked up, for whoever goes for it. */
  private readonly throwTo = v(0, 1.2, 0);
  private readonly eye = v(0, 2, 6);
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
  /** From the glove to the hand that throws, 0..1. */
  private inHand = 0;
  /** Where it was let go of for a throw. */
  private left = v(0, 1.7, 0);
  private booms = 0;
  private shaking = 0;

  constructor() {
    const park = ballpark();
    super(park.place);
    this.park = park;
    this.ball.castShadow = true;
    this.root.add(...this.bats.map((m) => m.group), ...this.men.map((m) => m.group), ...this.gloves, this.stick, this.ball, this.shade, this.drop, this.trail.group, this.swings.group, this.throws.group, this.catches.group, this.pops.group);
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
      this.pops.add(say.say(e.name === 'out' ? 'btOutPop' : 'btSafePop'), v(b.x, at ? 2.5 : 2.1, b.z), e.name === 'out' ? '#ff6a4a' : '#8ff0a8', at ? 1.1 : 0.7, 0.5);
      if (close) this.shaking = Math.max(this.shaking, 0.35);
      this.place.crowd?.cheer();
    } else if (e.name === 'run') {
      const far = this.going?.path.far ?? 0;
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
    if (p.hit && p.hit.no !== this.going?.no) this.going = { no: p.hit.no, path: pathFrom(MEET, p.hit.l) };
    if (!p.hit) this.going = null;
    const path = this.going?.path ?? null;
    const off = p.walk !== null || (path !== null && !p.contest && !path.foul && p.run > RUNS);
    if (p.phase === 'over') this.ending(p, dt);
    else {
      if (!off) { this.fallen = null; this.swinging(p, dt); this.holds(p, dt); } else this.falls(dt);
      this.bats.forEach((m, i) => this.runs(p, m, i, off, dt));
      this.men.forEach((m, i) => this.fields(p, path, m, i, dt));
    }
    this.flies(p, path, dt);
    this.aids(p, path);
    if (this.booms > 0 && path && Math.random() < dt * 5) {
      this.booms--;
      this.sparks.burst(v(on(path, 9).x + (Math.random() - 0.5) * 16, 9 + Math.random() * 6, on(path, 9).z - 4), 46, 4.5, ['#ffd21f', '#ff6a9a', '#5aa2ff', '#ffffff'][this.booms % 4]!, 0.3);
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
  private runs(p: BattingView, m: Mate, i: number, off: boolean, dt: number): void {
    if (i === p.up && !off) { this.slid[i] = 0; return; }
    const r = p.runners.find((q) => q.m === i);
    m.group.visible = r !== undefined;
    if (!r) { this.slid[i] = 0; return; }
    const k = Math.min(3, Math.floor(r.at));
    const [a, b] = [BASES[k]!, BASES[k + 1]!];
    const moves = r.v > 0.3 && !r.out && !r.home;
    const to = this.runsTo(r, r.at - k, k, m.tall);
    const far = Math.hypot(to.x - m.x, to.z - m.z);
    if (m.z > 25 || far > 4) { m.reset(); Object.assign(m, to); }
    BattingScene.goes(m, to.x, to.z, 9, dt);
    BattingScene.turns(m, moves ? Math.atan2(a.x - b.x, a.z - b.z) : Math.atan2(m.x, m.z + B.mound), 10, dt);
    this.slides(m, i, r.slides, dt);
    if (r.slides || this.slid[i]! > 0.02) return;
    if (r.home && p.phase === 'play') return m.cheer(r.t, dt);
    if (r.out && r.t > 0.35) return m.sorry(r.t - 0.35, dt);
    // Somebody who pumps runs with all they have: it shows in the face, and in the arms.
    const hard = p.pump ?? 0.5;
    if (moves || m.speed > 1) return m.draw({ focus: 0.6 + 0.4 * hard, open: 0.25 + 0.5 * hard, brow: -0.4 * hard }, dt, { calm: 0.1 });
    m.draw(p.phase === 'play' && r.at >= 1 && p.run > 3 && p.pump !== null ? SPENT : LEADS, dt, { calm: 0.3 });
  }
  /** Down, feet first, with the dust; and up again. */
  private slides(m: Mate, i: number, down: boolean, dt: number): void {
    const was = this.slid[i]!;
    const q = this.slid[i] = clamp(was + (down ? dt / 0.16 : -dt / 0.3));
    if (q < 0.02) { if (was >= 0.02) { m.tip.rotation.x = 0; m.tip.position.set(0, 0, 0); } return; }
    const k = smooth(q);
    m.tip.rotation.x = SLIDE.lean * k;
    m.tip.position.set(0, SLIDE.down * k, 0.35 * k);
    if (down && Math.random() < dt * 40) this.sparks.burst(v(m.x, 0.08, m.z), 3, 1.1, '#d8ab78', 0.5);
    m.keep(SLIDE.pose, dt, { calm: 0, dangle: true });
  }
  /** Between two bases; from beside the plate at first; and behind the base once they are there, so that whoever catches there has room. */
  private runsTo(r: Runner, f: number, k: number, tall: number): Flat {
    const [a, b] = [BASES[k]!, BASES[k + 1]!];
    const to = { x: mix(a.x, b.x, f), z: mix(a.z, b.z, f) };
    if (r.at >= r.to && r.to < 4 && r.at > 0) {
      const q = BASES[Math.round(r.to)]!;
      const l = Math.hypot(q.x, q.z + B.mound) || 1;
      return { x: q.x + (q.x / l) * 0.3, z: q.z + ((q.z + B.mound) / l) * 0.3 };
    }
    if (k !== 0 || f >= 0.25) return to;
    const q = smooth(f / 0.25);
    return { x: mix(BOX.x * tall, to.x, q), z: mix(BOX.z * tall, to.z, q) };
  }

  // ---- the six in the field

  private fields(p: BattingView, path: Path | null, m: Mate, i: number, dt: number): void {
    const seen = i === 0 || !p.contest;
    m.group.visible = this.gloves[i]!.visible = seen;
    if (!seen) return;
    const home = FIELD[i]!;
    const t = p.run;
    if (i === 0) {
      if (p.phase === 'wind') this.w = p.since - B.wind; else this.w = Math.min(9, this.w + dt);
    }
    if (i === 0 && (!p.men || (t < 0.35 && p.men[0]!.does === 'stands')) && gap(m, home) <= 0.4) {
      Object.assign(m, { x: home.x, z: home.z, turn: Math.PI });
      m.act(THROW[this.kind].part(this.w), dt, { calm: this.w > 2 ? 0.2 : 0 });
    } else if (!p.men) {
      const far = gap(m, home);
      if (far > 0.05) BattingScene.goes(m, home.x, home.z, 6, dt);
      if (far > 0.5) BattingScene.faces(m, home.x, home.z, dt); else BattingScene.faces(m, 0, 0, dt);
      m.draw(far > 0.3 ? {} : WAITS, dt, { calm: 0.4 });
    } else this.plays(p, path, p.men[i]!, m, i, dt);
    this.wears(m, this.gloves[i]!);
  }
  private plays(p: BattingView, path: Path | null, man: Man, m: Mate, i: number, dt: number): void {
    Object.assign(m, { x: man.x, z: man.z });
    const { ball } = p;
    switch (man.does) {
      case 'chases': return this.gets(p, path, m, dt);
      case 'has': case 'drops': {
        const to = ball?.is === 'loose' ? null : this.next(p);
        if (to === null) BattingScene.faces(m, 0, 0, dt); else BattingScene.faces(m, BASES[to]!.x, BASES[to]!.z, dt);
        if (ball?.is === 'loose') { // after it, on the ground
          const at = this.looseAt(m);
          return m.draw(STOOPS, dt, { stands: true, holds: { L: m.grab(at, v(0, 1, 0), undefined, smooth((man.t - 0.15) / 0.3)), R: m.grab(at.clone().add(v(0.08, 0.05, 0)), v(0, 1, 0), undefined, smooth((man.t - 0.15) / 0.3)) } });
        }
        if (to === null) return man.t > 0.5 && p.runners.some((r) => r.out) ? m.cheer(man.t - 0.5, dt) : m.draw({ hbend: 0.08, lx: -0.12, ly: 1.16, lz: -0.3, rx: 0.1, ry: 1.14, rz: -0.28 }, dt, { stands: true });
        return m.act(THROW.fast.part(-0.62 + 0.42 * smooth(man.t / 0.5)), dt); // wound up, until it is thrown
      }
      case 'threw': return m.act(THROW.fast.part(-0.2 + man.t * (man.t < LEAVES ? 0.2 / LEAVES : 1) + (man.t < LEAVES ? 0 : 0.2 - LEAVES)), dt);
      case 'covers': return this.covers(p, m, dt);
      default:
    }
    BattingScene.faces(m, this.at.x, this.at.z, dt);
    if (path?.home && i > 2) { const q = on(path, path.down); BattingScene.goes(m, mix(m.x, q.x, 0.02), mix(m.z, q.z, 0.02), 3.5, dt); }
    m.draw(m.speed > 0.4 ? {} : { ...WAITS, nbend: -0.1 }, dt, { calm: 0.4 });
  }
  /** Where a throw would go now: to whoever runs, the furthest on. */
  private next(p: BattingView): number | null { const to = p.runners.filter((r) => !r.out && !r.home && r.at < r.to).map((r) => r.to); return to.length && p.outs < B.outs ? Math.max(...to) : null; }
  private looseAt(m: Mate): Vector3 { const l = Math.hypot(m.x, m.z) || 1; return v(m.x - (m.x / l) * 0.5, 0.07, m.z - (m.z / l) * 0.5); }
  /** Runs to the ball with all they have, and has the glove there in time. */
  private gets(p: BattingView, path: Path | null, m: Mate, dt: number): void {
    const due = p.due ?? 0;
    const to = path && on(path, p.run + due);
    if (!to) return m.draw({}, dt);
    const at = v(to.x, to.y, to.z);
    if (due > 0.5) { BattingScene.faces(m, at.x, at.z, dt); return m.draw({ focus: 1, open: 0.4 }, dt); }
    BattingScene.faces(m, 0, 0, dt);
    const q = smooth((0.5 - due) / 0.36);
    const low = at.y < 0.75;
    m.draw(low ? STOOPS : at.y > 1.35 ? LIFTS : { hbend: 0.12, focus: 1 }, dt, { stands: due < 0.2, holds: { L: m.grab(at, v(-0.3, 1, 0), undefined, q), R: m.grab(at.clone().add(v(0.12, -0.02, 0.03)), v(0, 1, 0), undefined, q * 0.85) } });
  }
  /** Stands at the base it is thrown to, a little inside, and reaches for it. */
  private covers(p: BattingView, m: Mate, dt: number): void {
    const b = p.ball;
    if (m.speed > 0.8 || b?.is !== 'thrown') { BattingScene.faces(m, b?.is === 'thrown' ? BASES[b.to]!.x : this.at.x, b?.is === 'thrown' ? BASES[b.to]!.z : this.at.z, dt); return m.draw(m.speed > 0.8 ? {} : WAITS, dt); }
    BattingScene.faces(m, b.from.x, b.from.z, dt);
    const q = smooth((b.t - b.sec + 0.5) / 0.38);
    m.draw({ hbend: 0.16, cbend: 0.12, hy: -0.08 * q, Rz: 0.22, Lz: -0.46 * q, focus: 1, open: 0.3 }, dt, { stands: true, holds: { L: m.grab(m.out(-0.12, 1.28, -0.66), v(-0.2, 1, 0), undefined, q) } });
  }
  private wears(m: Mate, o: Group): void {
    const hand = m.person.bones.handL;
    hand.updateWorldMatrix(true, false);
    o.position.copy(m.palm('L'));
    o.quaternion.copy(hand.getWorldQuaternion(new Quaternion()));
    o.rotateZ(-0.645);
  }

  // ---- the ball

  private flies(p: BattingView, path: Path | null, dt: number): void {
    this.held = false;
    let shown = true;
    if (p.phase === 'wind') { this.hand.copy(this.men[0]!.palm('R')); this.at.copy(this.hand); }
    else if (p.phase === 'pitch') {
      const c = pathOf(this.kind, this.hand, p.t / p.fly);
      this.at.set(c.x, c.y, c.z);
      if (p.swing && p.swing.turn !== null) this.at.lerp(this.meets(p), clamp(p.swing.t / p.swing.lead) ** 2);
    } else if (p.phase === 'gone' && p.since < 0.25) { const c = pathOf(this.kind, this.hand, 1.4 + p.since * 0.4); this.at.set(c.x, c.y, c.z); } else if (path && p.phase === 'play') this.where(p, path, dt);
    else shown = false;
    this.ball.visible = this.shade.visible = shown;
    this.ball.position.copy(this.at);
    // Far away it is drawn larger than it is, or nobody would see it.
    this.ball.scale.setScalar(this.held ? 1 : p.phase === 'play' ? 1 + clamp((this.eye.distanceTo(this.at) - 7) * 0.06, 0, 1.8) : 1);
    this.trail.put(shown && p.phase !== 'wind' && !this.held ? this.at : null, path?.home ? '#ffd21f' : '#ffffff', 0.9);
    this.shade.position.set(this.at.x, 0.01, this.at.z);
    this.shade.scale.set(0.13 * (1 + this.at.y * 0.25), 1, 0.13 * (1 + this.at.y * 0.25));
    this.shade.material.opacity = 0.34 / (1 + this.at.y * 0.3);
  }
  /** On its way, in the hand of whoever has it, thrown, and there. */
  private where(p: BattingView, path: Path, dt: number): void {
    const { ball } = p;
    if (!ball) {
      const q = on(path, p.run);
      const was = this.meets(p).sub(PLATE); // it leaves the bat where the bat is
      const k = 1 - smooth(p.run / 0.15);
      this.at.set(q.x + was.x * k, q.y + was.y * k, q.z + was.z * k);
      const due = p.due;
      if (due !== null && due < 0.12 && p.men) { const by = this.men[p.men.findIndex((m) => m.does === 'chases')]; if (by) this.at.lerp(by.palm('L'), smooth(1 - due / 0.12)); }
      return;
    }
    const by = this.men[ball.by]!;
    if (ball.is === 'held') {
      this.held = true; // out of the glove, into the other hand, when there is somebody to throw it to
      this.inHand = ball.t < 0.14 ? 0 : clamp(this.inHand + (this.next(p) === null ? -dt : dt) / 0.2);
      this.at.copy(by.palm('L')).lerp(by.palm('R'), smooth(this.inHand));
      return;
    }
    if (ball.is === 'loose') {
      const to = this.looseAt(by);
      const q = clamp(ball.t / 0.4);
      const drop = by.palm('L').lerp(to, q);
      drop.y = Math.max(0.06, mix(drop.y, 0.06, q) + Math.abs(Math.sin(q * Math.PI * 1.5)) * 0.35 * (1 - q));
      this.at.copy(drop).lerp(by.palm('L'), smooth((ball.t - B.fumble + 0.15) / 0.15));
      return;
    }
    if (ball.t < LEAVES) { this.held = true; this.left.copy(this.at.copy(by.palm('R'))); return; }
    const k = clamp((ball.t - LEAVES) / Math.max(0.05, ball.sec - LEAVES));
    this.throwTo.copy(this.men[ball.cover]!.palm('L'));
    this.at.lerpVectors(this.left, this.throwTo, k);
    this.at.y += Math.sin(k * Math.PI) * Math.min(2.2, this.left.distanceTo(this.throwTo) * 0.06);
  }

  private aids(p: BattingView, path: Path | null): void {
    const falls = path && !path.home && !p.ball && p.run < path.down && path.down > 0.9;
    this.drop.visible = falls === true;
    if (path && falls) { const q = on(path, path.down); this.drop.position.set(q.x, 0.03, q.z); this.drop.scale.setScalar(0.55 + 1.6 * clamp(1 - p.run / path.down)); }
    const due = this.due(p);
    const bats = p.phase === 'pitch' && p.people[p.half] && !p.swing && due > -B.edge;
    this.swings.show(bats ? v3(PLATE.x, PLATE.y, PLATE.z) : null, due, 'any', 0.36, 0.72, 'cueHit');
    const pitches = p.phase === 'wind' && p.people[1 - p.half] && !p.threw;
    this.throws.show(pitches ? v3(-1.25, 1.35, -B.mound) : null, B.wind - B.closes - p.since, 'down', 0.8, 0.9, 'cueThrow');
    // The glove is to close, and then to throw: the ring is as large as the distance needs it.
    const at = p.grab ? v3(p.grab.x, Math.max(0.5, p.grab.y), p.grab.z) : p.throws ? v3(this.at.x, this.at.y + 0.2, this.at.z) : null;
    const big = at ? 0.34 + 0.03 * this.eye.distanceTo(v(at.x, at.y, at.z)) : 1;
    this.catches.show(at, p.grab ? p.grab.in : 0, 'any', big, 0.9, p.grab ? 'cueCatch' : 'cueThrow');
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
    this.eye.set(pose.pos.x, pose.pos.y, pose.pos.z);
    const k = reducedMotion() ? 0 : this.shaking ** 2 * 0.1;
    if (k < 1e-4) return pose;
    const by = (a: Vec3): Vec3 => v3(a.x + k * Math.sin(this.time * 51), a.y + k * Math.sin(this.time * 69), a.z);
    return { ...pose, pos: by(pose.pos), look: by(pose.look) };
  }
  protected aim(p: BattingView): Aim {
    if (p.phase === 'over') return { pos: v3(0.6, 1.9, 4.2), look: v3(0, 1, -2.6), fov: 42, rate: 2 };
    if (p.phase === 'swap') return { pos: v3(0, 9, 12), look: v3(0, 0, -15), fov: 44, rate: 1.5 };
    if (p.walk !== null) return { pos: v3(0, 6, 11), look: v3(2, 0, -9), fov: 42, rate: 2.2 };
    const path = p.phase === 'play' ? this.going?.path : undefined;
    if (!path) return { pos: v3(0.55, 2.15, 5.5), look: v3(-0.35, -0.45, -B.mound), fov: 29, rate: 4 };
    const [x, y, z] = [this.at.x, this.at.y, this.at.z];
    if (p.contest || path.home || path.foul) { // after the ball
      const q = on(path, path.down);
      const near = clamp(1 - p.run / 0.6);
      return { pos: v3(0.9 + q.x * 0.06, 2.8 + path.far * 0.1, 6), look: v3(x, y * 0.7, Math.min(-5 * near, z)), fov: 36, rate: 5.5 };
    }
    const r = this.hero(p);
    if (r) { // behind whoever runs, with the base ahead of them, and whoever waits there for the ball
      const m = this.bats[r.m]!;
      const b = BASES[Math.min(4, r.to)]!;
      const l = Math.hypot(b.x - m.x, b.z - m.z);
      const [dx, dz] = l > 2 ? [(b.x - m.x) / l, (b.z - m.z) / l] : [Math.sin(this.went), Math.cos(this.went)];
      if (l > 2) this.went = Math.atan2(dx, dz);
      const out = 1.5; // from outside the field: the ball comes from within
      return { pos: v3(m.x - dx * 3.3 - dz * out, 2.0, m.z - dz * 3.3 + dx * out), look: v3(m.x + dx * 3.2, 0.95, m.z + dz * 3.2), fov: 46, rate: 3.6 };
    }
    const ball = p.ball;
    if (ball?.is === 'thrown' && ball.t > 0.1) {
      const b = BASES[ball.to]!;
      return { pos: v3(b.x * 0.45 + 1, 4.6, b.z * 0.3 + 5.5), look: v3(b.x * 0.9, 0.8, b.z), fov: 32, rate: 3.4 };
    }
    const wide = clamp((path.far - 12) / 18);
    return { pos: v3(x * 0.1 + 0.5, 5.6 + 2.6 * wide, 11), look: v3(x * 0.55, y * 0.25 - 0.5, Math.min(-9, z * 0.66)), fov: 39, rate: 3.2 };
  }
  private went = 0.78;
  /** Whom to watch: the batter of somebody who pumps, once it is sure that there is somewhere to run to. */
  private hero(p: BattingView): Runner | null {
    if (p.pump === null || p.run < 0.75 || (p.people[0] && p.people[1] && (p.due ?? -1) > -0.1)) return null;
    const r = p.runners.find((q) => q.m === p.up);
    return r && !(r.out && p.ball?.is === 'held' && r.at < 0.9 && r.to === 1 && r.t < 0.01) ? r : null;
  }
}
export const createBattingScene = (): BattingScene => new BattingScene();
