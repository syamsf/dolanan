import { Color, Vector3 } from 'three';
import { sideOf, type View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { tongue } from '../../../core/lang.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { smooth } from '../../../core/render/ease.ts';
import { KAMPUNG_SKY } from '../../../core/render/kampung.ts';
import { Mate } from '../../../core/render/person/mate.ts';
import { TEAM_KITS } from '../../../core/render/player.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Tag } from '../../../core/stage/tag.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { ManView, TambangView } from '../match.ts';
import { SLOW, T } from '../rules.ts';
import type { Side } from '../tug.ts';
import { field, Pit, Scratches } from './place.ts';
import { ALL, DO, FALL, mirror, mixed, OPEN, standing, type Weights } from './poses.ts';
import { HIGH, Rope, type Pin } from './rope.ts';
import { SOUNDS, type Told } from './sounds.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/** m: the first of a side from the flag, how far the next one is behind them, and all of them behind the rope. */
const [FIRST, GAP, BACK] = [2.3, 1.3, -0.2];
const MUD = '#6d4a2b';
const DUST = '#c9a66a';
/** s: how long one falls, and the winners step back, before they are glad. */
const [FALLS, STEPS_BACK] = [0.95, 0.75];

interface Man { mate: Mate; w: Weights; lean: number; back: number; fall: number; sunk: boolean; puff: number }

class TambangScene extends StageScene<TambangView> {
  readonly sky = KAMPUNG_SKY;
  override readonly sides = undefined;
  private readonly men: Man[] = [0, 1, 2, 3].map((slot) => ({ mate: new Mate(slot, TEAM_KITS[slot]!), w: standing(), lean: DO.hold.lean, back: 0, fall: 0, sunk: false, puff: 0 }));
  private readonly pit = new Pit();
  private readonly scratches = new Scratches();
  private rope: { two: boolean; o: Rope } | null = null;
  private readonly pops = new Pops();
  /** Over those who are open, and over those who have to dig in, for each side that a person plays. */
  private readonly pulls = [new RingCue(), new RingCue()] as const;
  private readonly digs = [new RingCue(), new RingCue()] as const;
  private readonly you = new Tag('tagYou', '#c8420e');
  /** The side on the left of the picture; and who alone sits here. */
  private home: Side = 0;
  private sits: number | null = null;
  private seat: number | null = null;
  private key = '';
  /** s since this pull was decided. */
  private after = 0;
  private close = 0;
  private jerk = 0;
  private shaking = 0;
  private beat = 0;
  private shouted = -9;
  private heard: SoundCue[] = [];
  private flag = 0;

  constructor() {
    super(field());
    this.root.add(this.pit.group, this.scratches.group, ...this.men.map((m) => m.mate.group), this.pops.group, ...[...this.pulls, ...this.digs].map((c) => c.group), this.you.sprite);
  }

  from(view: View): void {
    this.sits = this.seat = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null);
    const home = this.seat === null ? view.side : sideOf(this.seat);
    if (home === this.home) return;
    this.home = home;
    this.pit.home(home);
    this.cut();
  }
  override cut(): void {
    super.cut();
    this.key = '';
    this.shaking = this.jerk = 0;
    this.heard = [];
  }
  noises(): readonly SoundCue[] { const all = this.heard; this.heard = []; return all; }

  /** Which way a side stands from the flag: to the left is less than 0. */
  private way(side: Side): 1 | -1 { return side === this.home ? -1 : 1; }
  private base(slot: number, two: boolean): number { return this.way(sideOf(slot)) * (FIRST + (two && slot % 2 ? GAP : 0)); }

  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data ?? {}) as Told) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'match') this.place.crowd?.cheer();
    if (e.type !== 'fx') return;
    const { side = 0, slot = null } = (e.data ?? {}) as Told;
    const two = this.rope?.two ?? false;
    const x = this.flag + this.base(slot ?? side * 2, two);
    const shout = (word: 'ttPull' | 'ttOops', color: string, size: number): void => this.pops.add(tongue().say(word), v(x - this.way(side) * 0.85, 1.9, 0.3), color, size, 0.1); // beside the ring over them
    if (e.name === 'load' && slot !== null && (this.seat === slot || (this.seat === null && side === this.home)) && this.time - this.shouted > 0.3) { this.shouted = this.time; shout('ttPull', TEAM_KITS[side * 2]!, 0.62); }
    else if (e.name === 'heave') { this.sparks.burst(v(x - this.way(side) * 0.3, 0.05, 0.1), 7, 1.1, DUST, 0.5); this.jerk = 1; }
    else if (e.name === 'held' && side === this.home) this.place.crowd?.clap();
    else if (e.name === 'slip') {
      this.shaking = Math.max(this.shaking, 0.55);
      shout('ttOops', '#ffffff', 0.5);
      this.sparks.burst(v(x, 0.06, 0.15), 26, 2, DUST, 0.8);
      if (side !== this.home) this.place.crowd?.cheer();
    } else if (e.name === 'pull') { this.shaking = 0.7; this.place.crowd?.cheer(); }
  }

  protected draw(p: TambangView, real: number): void {
    const dt = p.slow ? real * SLOW.rate : real;
    const two = p.men.length > 2;
    this.seat = this.sits ?? p.alone;
    if (this.rope?.two !== two) {
      if (this.rope) this.root.remove(this.rope.o.group);
      this.rope = { two, o: new Rope(FIRST + (two ? GAP : 0)) };
      this.root.add(this.rope.o.group);
    }
    const key = `${p.pull} ${p.won === null}`;
    if (this.key !== key) {
      const fresh = !this.key || p.won === null;
      this.key = key;
      this.after = 0;
      if (fresh) this.begins(two);
    }
    this.pops.update(real);
    this.fx.update(null, real);
    this.scratches.update(dt);
    this.shaking = Math.max(0, this.shaking - real * 1.6);
    this.jerk *= Math.exp(-5 * dt);
    if (p.won !== null) this.after += real;
    this.flag = this.way(0) * p.x;
    this.close += ((Math.abs(p.v) < 0.05 && p.phase === 'pull' ? 1 : 0) - this.close) * (1 - Math.exp(-0.7 * dt));
    this.counts(p);
    const on = new Set(p.men.map((m) => m.slot));
    this.men.forEach((m, slot) => { m.mate.group.visible = on.has(slot); });
    for (const m of p.men) this.person(p, m, this.men[m.slot]!, two, dt);
    const v0 = this.way(0) * p.v;
    const loose = p.won !== null;
    this.rope.o.update(Math.min(dt, 0.05), this.flag, v0, p.men.flatMap((m) => this.pins(p, m, two)), loose ? 0.05 : p.tension, loose ? 0 : p.tension * (0.3 + this.jerk));
    this.aids(p, two);
  }
  private begins(two: boolean): void {
    this.rope!.o.reset();
    this.scratches.clear();
    this.close = 0;
    this.men.forEach((m, slot) => {
      m.mate.reset();
      m.mate.person.dye.set(TEAM_KITS[slot]!);
      m.mate.x = this.base(slot, two);
      m.mate.z = BACK;
      m.mate.turn = (this.way(sideOf(slot)) * Math.PI) / 2;
      Object.assign(m, { w: standing(), lean: DO.hold.lean, back: 0, fall: 0, sunk: false, puff: 0 });
    });
  }
  /** A drum before they go. */
  private counts(p: TambangView): void {
    const n = p.phase === 'ready' ? Math.ceil(-p.t / 0.8) : 0;
    if (n > 0 && n !== this.beat) this.heard.push(SOUNDS.drum!({}));
    this.beat = n;
  }

  // ---- the people

  /** Where each of their hands has the rope, along it from the flag, m. */
  private grips(base: number): [number, number] { const d = Math.sign(base); return [base - d * 0.17, base + d * 0.13]; }
  private high(m: Man): number { return HIGH - 0.13 * m.w.brace - 0.06 * m.w.heave - 0.07 * m.w.slide + 0.03 * m.w.open; }
  private pins(p: TambangView, m: ManView, two: boolean): Pin[] {
    const man = this.men[m.slot]!;
    const lost = p.won !== null && p.won !== sideOf(m.slot);
    if (lost ? man.fall >= 0.34 : p.won !== null && this.after >= 0.55) return [];
    const y = lost ? HIGH * (1 - smooth(man.fall / 0.34)) + 0.05 : p.won !== null ? HIGH - 0.25 * smooth(this.after / 0.5) : this.high(man);
    return this.grips(this.base(m.slot, two)).map((s, i) => ({ s, y: y + i * 0.02 }));
  }
  private person(p: TambangView, q: ManView, m: Man, two: boolean, dt: number): void {
    const side = sideOf(q.slot);
    const base = this.base(q.slot, two);
    if (p.won !== null) { if (p.won === side) this.wins(m, base, dt); else this.falls(m, base, dt); return; }
    const { mate } = m;
    const dir = this.way(side);
    const to = DO[q.does];
    const k = 1 - Math.exp(-to.rate * dt);
    for (const n of ALL) m.w[n] += ((n === q.does ? 1 : 0) - m.w[n]) * k;
    m.lean += (to.lean - m.lean) * k;
    m.back += (to.back - m.back) * k;
    const work = q.strain * (0.6 + 0.4 * Math.sin(this.time * 9 + q.slot * 2));
    const shiver = reducedMotion() ? 0 : q.does === 'brace' || q.does === 'heave' ? 0.006 : 0.002;
    mate.x = base + this.flag + dir * m.back + Math.sin(this.time * 47 + q.slot) * shiver * q.strain;
    mate.tip.rotation.x = m.lean + Math.sin(this.time * 39 + q.slot * 3) * shiver;
    const pose = mixed(m.w);
    pose.hy -= 0.015 * work;
    if (q.tired) { pose.open = 0.7; pose.sad = 0.5; pose.cbend += 0.08 + 0.05 * Math.sin(this.time * 7); }
    const [s0, s1] = this.grips(base);
    const y = this.high(m);
    const thumb = v(-dir, 0, 0);
    const [near, far] = dir > 0 ? (['L', 'R'] as const) : (['R', 'L'] as const);
    const slides = q.does === 'slide';
    mate.keep(dir > 0 ? mirror(pose) : pose, dt, { stands: !slides, calm: 0.04, holds: { [near]: mate.grab(v(this.flag + s0, y, 0), thumb), [far]: mate.grab(v(this.flag + s1, y + 0.02, 0), thumb) } });
    if (!slides && !(p.slides === side && Math.abs(p.v) > 0.2)) return;
    m.puff -= dt;
    if (m.puff > 0) return;
    m.puff = 0.045;
    const foot = mate.x - dir * 0.42;
    this.scratches.add(foot, -0.1);
    this.scratches.add(foot + 0.1, 0.06);
    this.sparks.burst(v(foot, 0.04, 0), 4, 1.2, DUST, 0.5);
  }
  /** Into the mud, head first, still on the rope for a moment. */
  private falls(m: Man, base: number, dt: number): void {
    const { mate } = m;
    const dir = Math.sign(base);
    m.fall = Math.min(1, m.fall + dt / FALLS);
    const k = smooth(m.fall);
    const far = Math.abs(base) - FIRST;
    mate.x = dir * (Math.abs(base + this.flag) * (1 - k) + (0.95 + far * 0.6) * k);
    mate.z = BACK + k * (0.25 + far * 0.45);
    mate.tip.rotation.x = 0.3 * (1 - smooth(m.fall * 3)) - 1.44 * smooth((m.fall - 0.12) / 0.75);
    mate.tip.position.y = 0.1 * k;
    const wave = Math.sin(this.time * 15) * 0.06 * (1 - m.fall);
    mate.keep({ ...FALL, ly: 1.7 + wave, ry: 1.7 - wave }, dt, { calm: 0 });
    if (m.fall >= 0.8 && !m.sunk) {
      m.sunk = true;
      this.heard.push(SOUNDS.mud!({}));
      for (const q of [-0.5, 0.4, 1.1]) this.sparks.burst(v(mate.x - dir * q, 0.1, mate.z), 26, 2.9, MUD, 1.3);
      this.shaking = Math.max(this.shaking, 0.5);
    }
    if (m.sunk) mate.person.dye.lerp(new Color(MUD), Math.min(0.06, dt * 3));
  }
  /** The rope gives way: two steps back, and then they are glad. */
  private wins(m: Man, base: number, dt: number): void {
    const { mate } = m;
    const k = smooth(this.after / 0.5);
    m.lean -= m.lean * (1 - Math.exp(-7 * dt));
    mate.tip.rotation.x = m.lean;
    mate.x = base + this.flag + Math.sign(base) * (m.back * (1 - k) + 0.42 * k);
    if (this.after > STEPS_BACK) mate.cheer(this.after - STEPS_BACK, dt);
    else mate.draw({ ...OPEN, rg: 0.6, lg: 0.6, smile: 0.6, open: 0.8 }, dt);
  }

  // ---- what to do now

  private aids(p: TambangView, two: boolean): void {
    ([0, 1] as const).forEach((s) => {
      const shown = p.phase === 'pull' && p.people[s] && (this.seat === null || s === this.home);
      const them = (1 - s) as Side;
      const slides = p.slides === s;
      const open = shown && !slides ? p.opens[them] : null;
      const at = (side: Side, by: number): Vec3 => v3(this.flag + this.base(side * 2, two) + by, 2.2, 0);
      this.pulls[s].show(open === null ? null : at(them, -0.1), Math.max(0, open ?? 0), 'down', 0.4, T.heave, 'cuePull');
      this.digs[s].show(shown && (slides || p.comes[them]) ? at(s, 0.1) : null, 0, 'hold', 0.34, 1, 'cueDig');
    });
    const own = this.seat !== null && two && p.phase === 'ready' ? this.men[this.seat] : undefined;
    this.you.put(own && own.mate.group.visible ? v(own.mate.x, 1.95, 0) : null);
  }

  override camera(view: unknown, dt: number): CameraPose {
    const pose = super.camera(view, dt, { side: 0, camera: 'broadcast' });
    const k = reducedMotion() ? 0 : this.shaking ** 2 * 0.1;
    if (k < 1e-4) return pose;
    const by = (a: Vec3): Vec3 => v3(a.x + k * Math.sin(this.time * 51), a.y + k * Math.sin(this.time * 69), a.z);
    return { ...pose, pos: by(pose.pos), look: by(pose.look) };
  }
  protected aim(p: TambangView): Aim {
    const f = this.flag;
    const two = p.men.length > 2;
    if (p.won !== null) {
      const d = this.way(p.won);
      if (p.phase === 'over' || this.after > 1.25) { const x = f + d * (FIRST + (two ? GAP / 2 : 0)); return { pos: v3(x * 0.85, 1.5, 5.6), look: v3(x * 0.82, 0.95, 0), fov: 40, rate: 1.6 }; }
      return { pos: v3(-d * 0.9, 0.95, 4.4), look: v3(-d * 0.5, 0.6, 0), fov: 44, rate: 5 };
    }
    // While it stands still the picture creeps closer; a slip opens it again. Near a line it goes to whoever is about to fall.
    const e = smooth((Math.abs(f) - 0.8) / 0.6) * Math.sign(f);
    const far = (two ? 7.6 : 6.1) - 0.7 * this.close;
    return { pos: v3(f * 0.8 + e * 0.2, 1.42 - 0.25 * Math.abs(e), far + 0.25), look: v3(f * 0.86 + e * 0.15, 1.02, 0), fov: 38, rate: 3 };
  }
}
export const createTambangScene = (): TambangScene => new TambangScene();
