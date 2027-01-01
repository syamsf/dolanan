import { type Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { tongue } from '../../../core/lang.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { smooth } from '../../../core/render/ease.ts';
import { KAMPUNG_SKY } from '../../../core/render/kampung.ts';
import { between, Mate } from '../../../core/render/person/mate.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Trail } from '../../../core/stage/trail.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { KelerengView, MarbleView } from '../match.ts';
import { flight, near, reach, rolls, way } from '../row.ts';
import { K, SLOW, SUIT, SUIT_AT, TIMES } from '../rules.ts';
import { Badge, glass, GLASS, HEAD, shade } from './marbles.ts';
import { ARM_BACK, drawn, LUNGE, suited, toss, TOSS_FOR, WATCH } from './moves.ts';
import { stone, yard } from './place.ts';
import { SOUNDS, type Told } from './sounds.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
/** A flick: when its maker stands up again, s. And a marble that was won is so long on its way to whoever has it, s. */
const UP_AGAIN = 0.62;
const FLIES = { sec: 0.5, apart: 0.07 } as const;
/** s: for how long whoever won something is glad. */
const GLAD = 1.8;

interface Fly { t: number; from: Vector3; to: number }
type Flat = Mesh<RingGeometry, MeshBasicMaterial>;

class KelerengScene extends StageScene<KelerengView> {
  readonly sky = KAMPUNG_SKY;
  override readonly sides = undefined;
  readonly mates = PLAYER_COLORS.slice(0, 4).map((c, i) => new Mate(i, c));
  /** The row by place, and everyone's own, each with its shade. */
  private readonly row = Array.from({ length: K.n }, (_, i) => this.ball(i ? GLASS[i % GLASS.length]! : HEAD, K.r, false, i));
  private readonly own = PLAYER_COLORS.slice(0, 4).map((c, i) => this.ball(c, K.big, true, i));
  private readonly dots: Mesh<SphereGeometry, MeshBasicMaterial>[];
  private readonly trail = new Trail(K.big * 0.85, 12);
  private readonly halo: Flat;
  private readonly mark: Flat;
  private readonly crown: Flat;
  private readonly badges = PLAYER_COLORS.slice(0, 4).map((c) => new Badge(c));
  private readonly pops = new Pops();
  private seat: number | null = null;
  /** Of the picture before: who had what, to see what flies where. */
  private was: readonly Pick<MarbleView, 'won' | 'gone'>[] = [];
  private readonly flies = new Map<number, Fly>();
  private readonly chalk: Group;
  private readonly stones = Array.from({ length: 4 }, (_, i) => stone(i));
  private gladFor = 0;
  private shaking = 0;
  /** The way one faced as the turn began, rad, and which turn that is. */
  private base = { key: '', turn: 0 };
  private eye: CameraPose | null = null;

  constructor() {
    const { place, row } = yard();
    super(place);
    this.chalk = row;
    this.root.add(...this.stones);
    const flat = (a: number, b: number, color: string, opacity = 1): Flat => new Mesh(new RingGeometry(a, b, 40).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    this.halo = flat(K.big * 1.55, K.big * 1.95, '#ffffff');
    this.mark = flat(0.13, 0.2, '#ffffff');
    this.crown = flat(K.r * 1.5, K.r * 2.1, HEAD, 0.95);
    this.dots = Array.from({ length: 15 }, () => new Mesh(new SphereGeometry(0.03, 10, 8), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false })));
    this.root.add(...this.mates.map((m) => m.group), ...[...this.row, ...this.own].flatMap((b) => [b.o, b.under]), ...this.dots, this.halo, this.mark, this.crown, ...this.badges.map((b) => b.sprite), this.trail.group, this.pops.group);
  }
  private ball(color: string, r: number, own: boolean, i: number): { o: Mesh; under: ReturnType<typeof shade>; r: number } {
    const o = glass(color, r, own);
    o.rotation.set(i * 1.3, i * 2.1, 0.5);
    return { o, under: shade(r), r };
  }

  from(view: View): void { this.seat = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null); }
  /** The picture is behind whoever throws, if they sit here; with nobody's own seat, behind every person. */
  private behind(p: KelerengView): boolean { return p.people[p.turn] === true && (this.seat === null || this.seat === p.turn); }
  override cut(): void {
    super.cut();
    this.was = [];
    this.flies.clear();
    this.trail.clear();
    this.gladFor = this.shaking = 0;
    this.base.key = '';
    for (const m of this.mates) m.reset();
  }

  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data ?? {}) as Told) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'match') this.place.crowd?.cheer();
    if (e.type !== 'fx') return;
    const at = v(e.pos?.x ?? 0, e.pos?.y ?? 0, e.pos?.z ?? 0);
    const { k = 0, n = 0, by = 0, whose = 0, over: ended = false, all = [] } = (e.data ?? {}) as Told;
    const pop = (text: string, high: number, color: string, size: number, stay: number): void => this.pops.add(text, v(at.x, high, at.z), color, size, stay);
    const say = tongue();
    const over = (i: number, text: string, color: string, size: number, stay: number): void => this.pops.add(text, v(SUIT_AT(i).x, 1.98, SUIT_AT(i).z + 0.05), color, size, stay);
    // What each has shown, and then who throws first, over their heads.
    if (e.name === 'signs') all.forEach((s, i) => over(i, say.say(SUIT[s]!), PLAYER_COLORS[i]!, 0.4, 0.9));
    else if (e.name === 'order') all.forEach((i, n1) => over(i, String(n1 + 1), HEAD, 0.5, 0.5));
    else if (e.name === 'click' && k > 0.6) this.shaking = Math.max(this.shaking, 0.2);
    else if (e.name === 'land') this.sparks.burst(at, 7, 0.8, '#e8c48e', 0.3);
    else if (e.name === 'flick') this.sparks.burst(at, 8, 0.9, '#e8c48e', 0.3);
    else if (e.name === 'head') pop(say.say(ended ? 'klHeadPop' : 'klAgain'), 0.5, '#ffffff', 0.4, 0.3);
    else if (e.name === 'safe') pop(say.say('klSafePop'), 0.45, '#8ff0a8', 0.34, 0.5);
    else if (e.name === 'rest') this.gladFor = GLAD;
    else if (e.name === 'row') {
      this.gladFor = GLAD;
      pop(`+${n}`, 0.42, PLAYER_COLORS[by]!, 0.3 + Math.min(0.3, n * 0.035), 0.3);
      this.sparks.burst(at, 10 + n * 2, 1.4, '#fff4d8', 0.35);
      if (n > 5) this.place.crowd?.cheer();
    } else if (e.name === 'steal') {
      this.gladFor = GLAD;
      this.shaking = 0.5;
      pop(say.say(n ? 'klStealPop' : 'klOutPop'), 0.62, PLAYER_COLORS[by]!, 0.62, 0.7);
      this.sparks.burst(at, 26, 2, PLAYER_COLORS[whose]!, 0.5);
      this.place.crowd?.cheer();
    }
  }

  protected draw(p: KelerengView, real: number): void {
    const dt = p.slow ? real * SLOW : real;
    this.pops.update(real);
    this.fx.update(null, real);
    this.gladFor = Math.max(0, this.gladFor - dt);
    this.shaking = Math.max(0, this.shaking - real * 1.6);
    const d = way(p.aim);
    this.mates.forEach((m, i) => { m.x = p.men[i]!.x; m.z = p.men[i]!.z; this.person(p, m, i, d, dt); });
    this.marbles(p, dt);
    this.aids(p, d);
  }

  // ---- the marbles

  /** Where they lie; those won fly to whoever has them now, one after the other, and out of a pocket again when they are stolen. */
  private marbles(p: KelerengView, dt: number): void {
    let late = 0;
    p.row.forEach((m, i) => {
      const w = this.was[i];
      const ball = this.row[i]!;
      if (w && m.won !== null && m.gone && (!w.gone || (w.won !== null && w.won !== m.won))) this.flies.set(i, { t: -FLIES.apart * late++, from: w.gone ? this.chest(w.won!) : ball.o.position.clone(), to: m.won });
      const f = this.flies.get(i);
      if (f) this.fly(i, f, dt);
      else this.lies(ball, m, dt);
    });
    this.was = p.row.map(({ won, gone }) => ({ won, gone }));
    p.own.forEach((m, i) => {
      const ball = this.own[i]!;
      const mine = i === p.turn;
      const held = mine && (p.phase === 'swing' || (p.phase === 'aim' && p.throws));
      if (!held) this.lies(ball, m, dt);
      else {
        ball.o.visible = true;
        ball.under.visible = false;
        ball.o.position.copy(this.mates[i]!.palm('R'));
      }
      // It leaves the hand where the hand is, and is on its way a moment later.
      if (mine && p.tossed && p.phase === 'roll' && p.since < 0.12) ball.o.position.lerp(this.mates[i]!.palm('R'), 1 - p.since / 0.12);
    });
    const m = p.own[p.turn]!;
    this.trail.put(p.phase === 'roll' && !m.gone && p.since > 0.05 && Math.hypot(m.vx, m.vz) > 0.4 ? v(m.x, m.y + K.big, m.z) : null, PLAYER_COLORS[p.turn]!, 0.7);
  }
  private chest(i: number): Vector3 { return v(this.mates[i]!.x, 0.95, this.mates[i]!.z); }
  private fly(i: number, f: Fly, dt: number): void {
    const { o, under } = this.row[i]!;
    f.t += dt;
    const k = clamp(f.t / FLIES.sec);
    o.visible = k < 1;
    under.visible = false;
    o.position.lerpVectors(f.from, this.chest(f.to), smooth(k));
    o.position.y += Math.sin(k * Math.PI) * 0.7;
    o.rotation.x += dt * 9;
    if (k >= 1) this.flies.delete(i);
  }
  private lies({ o, under, r }: { o: Mesh; under: ReturnType<typeof shade>; r: number }, m: MarbleView, dt: number): void {
    o.visible = under.visible = !m.gone;
    if (m.gone) return;
    o.position.set(m.x, m.y + r + 0.006, m.z);
    under.position.set(m.x, 0.011, m.z);
    under.scale.setScalar(1 + m.y * 0.5);
    under.material.opacity = 0.34 / (1 + m.y);
    const n = Math.hypot(m.vx, m.vz);
    if (n > 0.01) o.rotateOnWorldAxis(v(m.vz / n, 0, -m.vx / n), ((m.y > 0 ? 0.25 : 1) * n * dt) / r);
  }

  /** The way a throw goes through the air and where it lands, or the way along the ground; the head; and what everyone would lose. */
  private aids(p: KelerengView, d: { x: number; z: number }): void {
    const aims = p.phase === 'aim' && this.behind(p);
    const { from: at, power } = p;
    this.halo.visible = aims && !p.throws;
    this.halo.position.set(at.x, 0.013, at.z);
    this.halo.scale.setScalar(1 + Math.sin(this.time * 4) * 0.06);
    this.halo.material.color.set(PLAYER_COLORS[p.turn]!);
    const thrown = p.throws && power !== null;
    const far = power === null ? (p.throws ? 2.2 : 1.1) : p.throws ? reach(power) : Math.min(3.2, rolls(power) * 0.6);
    this.dots.forEach((o, i) => {
      const k = ((i + 0.6) / this.dots.length) * (thrown ? p.shown : 1);
      o.visible = aims && p.since > p.ready * 0.6;
      const f = thrown ? flight(power, flight(power, 0).done * k) : null;
      const on = f ? f.on : K.big + 0.09 + k * far;
      o.position.set(at.x + d.x * on, f ? f.up : 0.014, at.z + d.z * on);
      o.scale.setScalar((f ? 0.85 : 1) * (1 - k * 0.35));
    });
    const [x, z] = [at.x + d.x * far, at.z + d.z * far];
    this.mark.visible = aims && thrown && p.shown >= 1;
    this.mark.position.set(x, 0.016, z);
    this.mark.scale.setScalar(1 + Math.sin(this.time * 9) * 0.07);
    this.mark.material.color.set(p.row.some((m, i) => i > 0 && m.won === null && Math.hypot(m.x - x, m.z - z) < K.r + K.big) ? '#5dff8a' : '#ffffff');
    this.chalk.position.set(p.lay.x, 0, p.lay.z);
    this.chalk.rotation.y = -p.lay.turn;
    this.stones.forEach((o, i) => { const s = p.lay.stones[i]; o.visible = s !== undefined; if (s) { o.position.set(s.x, s.r * 0.25, s.z); o.scale.setScalar(s.r); } });
    const head = p.row[0]!;
    this.crown.visible = !head.gone && head.won === null && p.phase !== 'over';
    this.crown.position.set(head.x, 0.012, head.z);
    this.badges.forEach((b, i) => {
      const [m, n] = [p.own[i]!, p.hands[i]!];
      b.sprite.visible = !m.gone && n > 0 && p.phase !== 'over' && m.y < 0.05;
      b.put(n);
      b.sprite.position.set(m.x, 0.36 + Math.sin(this.time * 3 + i) * 0.012, m.z);
    });
  }

  // ---- the people

  private person(p: KelerengView, m: Mate, i: number, d: { x: number; z: number }, dt: number): void {
    const face = (to: number, rate: number): void => { m.turn += near(to, m.turn) * Math.min(1, dt * rate); };
    const suit = p.phase === 'suit' || p.phase === 'show';
    const acts = i === p.turn && !suit && p.phase !== 'over';
    m.group.visible = suit || acts || p.best?.[0] === i || this.clear(m);
    if (p.best) {
      const c = this.eye?.pos ?? v3(0, 0, 9);
      if (p.best[0] !== i) return m.draw({ smile: 0.6 }, dt);
      face(Math.atan2(m.x - c.x, m.z - c.z), 8);
      return m.cheer(p.since, dt);
    }
    if (suit) {
      const { pose, arm } = suited(p.phase === 'show' ? p.since : null);
      face(Math.PI, 9);
      return m.draw(pose, dt, { calm: 0.3, ...(arm ? { hard: arm } : {}) });
    }
    if (acts) return this.plays(p, m, d, dt, face);
    const ball = p.own[p.turn]!;
    const { sad } = p.men[i]!;
    if (sad !== null) { face(Math.atan2(m.x - ball.x, m.z - ball.z), 5); return m.sorry(sad, dt); }
    const walks = m.speed > 0.5;
    face(walks ? this.ahead(m) : Math.atan2(m.x - ball.x * 0.6, m.z - (ball.gone ? 0 : ball.z)), 7);
    m.draw(walks ? {} : WATCH[i % 2]!, dt, { calm: 0.5 });
  }
  private readonly places = this.mates.map((m) => ({ x: m.x, z: m.z, turn: 0 }));
  /** The way they walk, as they were last seen to. */
  private ahead(m: Mate): number {
    const w = this.places[m.slot]!;
    if (Math.hypot(m.x - w.x, m.z - w.z) > 0.03) Object.assign(w, { turn: Math.atan2(w.x - m.x, w.z - m.z), x: m.x, z: m.z });
    return w.turn;
  }
  /** Nobody who only watches stands close before the camera. */
  private clear(m: Mate): boolean {
    const e = this.eye;
    if (!e) return true;
    const l = Math.hypot(e.look.x - e.pos.x, e.look.z - e.pos.z) || 1;
    const [x, z] = [(e.look.x - e.pos.x) / l, (e.look.z - e.pos.z) / l];
    const deep = (m.x - e.pos.x) * x + (m.z - e.pos.z) * z;
    return deep > 4.2 || deep < -0.6 || Math.abs((m.x - e.pos.x) * z - (m.z - e.pos.z) * x) > 1.9;
  }

  /** Whoever has the turn: throws from the line, or gets down to their marble and flicks it. */
  private plays(p: KelerengView, m: Mate, d: { x: number; z: number }, dt: number, face: (to: number, rate: number) => void): void {
    const ball = p.own[p.turn]!;
    const { from: at } = p;
    const after = (): void => {
      face(Math.atan2(m.x - ball.x, m.z - ball.z), 4);
      if (p.got > 0 && this.gladFor > 0) m.cheer(GLAD - this.gladFor, dt);
      else m.draw(WATCH[0], dt, { calm: 0.3 });
    };
    if (p.phase === 'swing' || (p.phase === 'roll' && p.tossed)) {
      const u = p.phase === 'swing' ? p.since - TIMES.let : p.since;
      return u < TOSS_FOR ? m.act(toss(p.drawn, u), dt) : after();
    }
    if (p.phase === 'roll') {
      // The hand goes through the marble and on, up and ahead; then they stand up and look after it.
      const f = p.since;
      if (f > UP_AGAIN) return after();
      const [q, up] = [smooth(f / 0.08), smooth((f - 0.05) / 0.3)];
      const on = -K.big - 0.05 + 0.2 * q + 0.16 * up;
      return m.draw({ ...LUNGE, hz: LUNGE.hz - 0.07 * q, cbend: LUNGE.cbend - 0.35 * up, rg: 0.75 - 0.6 * q }, dt, {
        calm: 0,
        holds: {
          R: m.grab(v(at.x + d.x * on, 0.08 + 0.34 * up, at.z + d.z * on), v(-d.z * 0.15, 1, d.x * 0.15), v(d.x, -0.1 + up * 0.5, d.z), 1 - smooth((f - 0.4) / 0.2)),
          L: m.grab(m.out(ARM_BACK.x, ARM_BACK.y + 0.1 * q, ARM_BACK.z), v(0, 1, 0), undefined, 1 - smooth((f - 0.3) / 0.3)),
        },
      });
    }
    const there = Math.hypot(p.stand.x - m.x, p.stand.z - m.z) < 0.3;
    face(there ? p.stand.turn : this.ahead(m), 11);
    const t = p.since - p.ready;
    if (p.throws) return m.draw(between({ hbend: 0.1, rx: 0.2, ry: 0.98, rz: -0.3, rg: 0.8 }, drawn(p.drawn), there ? smooth((t + 0.35) / 0.35) : 0), dt, { calm: 0.2 });
    if (!there) return m.draw({ hbend: 0.1 }, dt);
    // Down in one movement: the right foot goes back as the hips go down, so that the legs never fold up on the way.
    const down = smooth((t + 0.4) / 0.42);
    const pull = 0.18 * p.drawn;
    const back = K.big + 0.05 + pull;
    const low = between({ hbend: 0.1, cbend: 0.1 }, { ...LUNGE, hz: LUNGE.hz + pull * 0.4 }, down);
    low.Ry = Math.sin(down * Math.PI) * 0.09;
    const going = down < 1 || m.speed > 0.3;
    const { Rx, Rz, Ry, Rw, Rh, Lx, Lz, Lw, hy } = low;
    m.draw(low, dt, {
      stands: !going, calm: 0.06, ...(going ? { act: (t + 0.4) * 1.4, hard: { Rx, Rz, Ry, Rw, Rh, Lx, Lz, Lw, hy } as typeof low } : {}),
      holds: {
        R: m.grab(v(at.x - d.x * back, 0.08 + pull * 0.35, at.z - d.z * back), v(-d.z * 0.15, 1, d.x * 0.15), v(d.x, -0.1, d.z), down),
        L: m.grab(m.out(ARM_BACK.x, ARM_BACK.y, ARM_BACK.z), v(0, 1, 0), undefined, down),
      },
    });
  }

  // ---- the camera

  override camera(view: unknown, dt: number): CameraPose {
    const pose = super.camera(view, dt, { side: 0, camera: 'broadcast' });
    this.eye = pose;
    const k = reducedMotion() ? 0 : this.shaking ** 2 * 0.12;
    if (k < 1e-4) return pose;
    const by = (a: Vec3): Vec3 => v3(a.x + k * Math.sin(this.time * 51), a.y + k * Math.sin(this.time * 69), a.z);
    return { ...pose, pos: by(pose.pos), look: by(pose.look) };
  }
  protected aim(p: KelerengView): Aim {
    if (p.best) { const w = p.men[p.best[0]!]!; return { pos: v3(w.x * 0.45 + 0.3, 1.7, w.z + 3.5), look: v3(w.x, 1, w.z), fov: 42, rate: 2 }; }
    if (p.phase === 'suit' || p.phase === 'show') return { pos: v3(0, 1.95, 7.5), look: v3(0, 1.13, 2.2), fov: 36, rate: 3 };
    const rolling = p.phase === 'roll';
    const air = rolling && p.tossed;
    const line = p.throws || p.tossed || p.phase === 'swing';
    if (!this.behind(p)) {
      return line ? { pos: v3(air ? 3.3 : 4.3, 3, air ? 6.2 : 8.2), look: v3(0, 0.2, air ? -0.3 : 1.1), fov: 34, rate: air ? 1.7 : 2.4 } : { pos: v3(3, 2.9, 4.6), look: v3(0, 0.1, -0.75), fov: 36, rate: 2.2 };
    }
    const { from: s } = p;
    if (line) return air ? { pos: v3(s.x * 0.5 + 0.8, 2.5, 3.9), look: v3(0, 0, -0.75), fov: 38, rate: 1.9 } : { pos: v3(s.x * 0.8 + Math.max(0.62, 0.45 - 0.75 * p.lay.x), 3.25, K.line + 2.9), look: v3(s.x * 0.3 + 0.05 + p.lay.x * 0.25, 0.05, 0.35), fov: 33, rate: 3 };
    // It turns with the aim, but less, so that one sees which way one turns; and all the way once that is far.
    const key = `${p.round} ${p.turn} ${s.x} ${s.z}`;
    if (this.base.key !== key) this.base = { key, turn: p.aim };
    const off = near(p.aim, this.base.turn);
    if (Math.abs(off) > 0.7) this.base.turn += (off - Math.sign(off) * 0.7) * 1;
    const e = way(this.base.turn + near(p.aim, this.base.turn) * 0.6);
    const on = rolling ? 1.45 : 1.2;
    return { pos: v3(s.x - e.x * 3.7 - e.z * 1.15, 2.25, s.z - e.z * 3.7 + e.x * 1.15), look: v3(s.x + e.x * on - e.z * 0.05, 0.12, s.z + e.z * on + e.x * 0.05), fov: 38, rate: rolling ? 2 : 3.2 };
  }
}
export const createKelerengScene = (): KelerengScene => new KelerengScene();
