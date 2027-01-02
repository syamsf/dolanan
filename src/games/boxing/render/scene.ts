import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { clamp } from '../../../core/render/ease.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { Swoosh } from '../../../core/render/swoosh.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Tag } from '../../../core/stage/tag.ts';
import { v3 } from '../../../core/vec.ts';
import type { BoxerView, BoxView } from '../match.ts';
import { FOES } from '../foes.ts';
import { PUNCHES, RING, type Hand, type Punch } from '../rules.ts';
import { Fighter } from './fighter.ts';
import { arena, ARENA_SKY } from './place.ts';
import type { Ropes } from './ropes.ts';
import { boot, soundOf, thud } from './sounds.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/** What a punch did, for the picture. `power`: how they take it, 0.15..1.2. */
interface Told { by: 0 | 1; on: 0 | 1; kind: Punch; hand: Hand; hurt: number; counter: boolean; power: number; was: 'hit' | 'guard' | 'broken' }
interface Fell { who: 0 | 1; kind: Punch; hand: Hand; power: number }

/** The colours of the numbers, from a tap to a hard one. */
const TINT = { soft: '#dbe4ef', good: '#ffffff', hard: '#ff8a3c', counter: '#ffd21f' } as const;

class BoxScene extends StageScene<BoxView> {
  readonly sky = ARENA_SKY;
  readonly ownHits = true as const;
  readonly men = [0, 1].map((i) => new Fighter(i * 2, TEAM_COLORS[i as 0 | 1])) as [Fighter, Fighter];
  private readonly trails = [new Swoosh(), new Swoosh()];
  private readonly stars = new Group();
  get ropes(): Ropes { return this.ring.ropes; }
  private readonly cues = [new RingCue(), new RingCue()];
  private readonly pops = new Pops();
  /** Where the punch of each lands. */
  private readonly hit: [Vector3 | null, Vector3 | null] = [null, null];
  private fell: Fell | null = null;
  /** How much the picture shakes, 0..1. */
  private jar = 0;
  /** What is heard of the picture itself, until somebody asks. */
  private heard: SoundCue[] = [];
  private readonly steps = [0, 0];

  constructor(private readonly ring = arena(RING.half)) {
    super(ring);
    for (let i = 0; i < 5; i++) {
      const o = new Mesh(new SphereGeometry(0.042, 8, 6), new MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb800', emissiveIntensity: 1 }));
      o.position.set(Math.cos(i * 1.257) * 0.3, Math.sin(i * 2.5) * 0.03, Math.sin(i * 1.257) * 0.3);
      this.stars.add(o);
    }
    this.root.add(ring.still, this.below.sprite, ...Object.values(this.tags).map((t) => t.sprite), this.pops.group, this.stars, ...this.men.map((a) => a.group), ...this.trails.map((t) => t.mesh), ...this.cues.map((c) => c.group));
    this.men[0].warm();
  }

  /** Who stands at the far side. */
  private foe: number | null = null;
  /** Someone else comes into the ring. */
  private meet(no: number | null): void {
    const [, old] = this.men, who = no === null ? null : FOES[no]!, now = new Fighter(2, who?.color ?? TEAM_COLORS[1], who);
    this.foe = no;
    this.root.remove(old.group);
    old.dispose();
    this.men[1] = now;
    this.root.add(now.group);
    this.cut();
  }
  override cut(): void {
    super.cut();
    for (const a of this.men) a.reset();
    this.ring.ropes.reset();
    this.fell = null;
    this.jar = 0;
    this.heard = [];
  }

  override sound(e: GameEvent): SoundCue | null { return soundOf(e); }
  noises(): readonly SoundCue[] { return this.heard.splice(0); }

  override onEvent(e: GameEvent): void {
    if (e.type === 'match' || (e.type === 'toast' && e.big)) this.place.crowd?.cheer();
    if (e.type !== 'fx' || !e.data) return;
    if (e.name === 'down') { this.fell = e.data as Fell; this.jar = 1; this.ring.flare(1); }
    if (e.name !== 'blow' && e.name !== 'pad') return;
    const { by, on, kind, hand, hurt, counter, power, was } = e.data as Told, [a, d] = [this.men[by], this.men[on]], at = a.glove(hand);
    d.blow(kind, hand, power, was);
    a.squeeze(hand, 0.3 + power * 0.9);
    if (was !== 'hit') {
      this.sparks.burst(at, 3 + Math.round(5 * power), 0.9, '#ffffff', 0.25);
      return;
    }
    // From a tap to a hard one everything grows: the sparks, the number, and how much the picture shakes.
    const hard = power > 0.6 || counter, head = d.head, way = head.clone().sub(at).setY(0.25).normalize();
    this.jar = Math.max(this.jar, power < 0.4 ? 0 : 0.2 + 0.5 * power);
    for (let i = 0; i < (hard ? 3 : 1); i++) this.sparks.burst(hard ? head.clone().addScaledVector(way, 0.1 + i * 0.07) : at, 2 + Math.round(9 * power), 0.7 + power * 2, counter ? TINT.counter : hard && !i ? TINT.hard : '#ffffff', 0.25 + power * 0.35);
    this.pops.add(String(hurt), head.clone().add(v(0, 0.2, 0)), counter ? TINT.counter : power > 0.6 ? TINT.hard : power > 0.36 ? TINT.good : TINT.soft, 0.13 + 0.26 * power);
    if (hard) {
      this.fx.onEvent({ type: 'hit', slot: by * 2, quality: 'good', label: '', hard: true, pos: { x: at.x, y: at.y, z: at.z } });
      this.place.crowd?.clap();
      this.ring.flare(0.5 * power);
    }
  }

  /** How the line from the far one to the near one lies, and its middle. */
  private angle = 0;
  private readonly mid = { x: 0, z: 0 };
  private gap = 1;
  /** A way in that line: across, up, along towards the near one. */
  private way(x: number, y: number, z: number): Vector3 {
    const [c, s] = [Math.cos(this.angle), Math.sin(this.angle)];
    return v(x * c + z * s, y, -x * s + z * c);
  }
  /** ... and a place in it, from its middle. */
  private at(x: number, y: number, z: number): Vector3 { return this.way(x, y, z).add(v(this.mid.x, 0, this.mid.z)); }

  /** Where the punch of `i` lands on the other one: on the gloves that stop it, on them, or where their head was. */
  private target(i: 0 | 1, k: BoxerView, kind: Punch, hand: Hand, stopped: boolean): Vector3 {
    const [me, d] = [this.men[i], this.men[1 - i]!], way = me.group.position.clone().sub(d.group.position).setY(0).normalize(), left = v(way.z, 0, -way.x).multiplyScalar(hand === 'R' ? 1 : -1);
    if (stopped) return kind === 'hook' ? d.glove(hand === 'R' ? 'L' : 'R').addScaledVector(left, 0.1) : d.glove('R').lerp(d.glove('L'), 0.5).addScaledVector(way, 0.1);
    const gone = kind !== 'body' && k.state === 'up' && (k.duck > 0.4 || Math.abs(k.slip) > 0.4), h = gone ? d.group.position.clone().setY(1.6 * d.tall) : d.head;
    switch (kind) {
      case 'straight': return h.add(v(0, -0.02, 0)).addScaledVector(way, 0.17);
      case 'hook': return h.addScaledVector(left, 0.17).addScaledVector(way, 0.06);
      case 'upper': return h.add(v(0, -0.17, 0)).addScaledVector(way, 0.1);
      case 'body': return d.bone('chest').add(v(0, -0.1, 0)).addScaledVector(way, 0.15);
    }
  }

  protected draw(d: BoxView, dt: number): void {
    if ((d.foe?.no ?? null) !== this.foe) this.meet(d.foe?.no ?? null);
    const [n, f] = d.boxers, slow = dt * d.rate;
    this.angle = Math.atan2(n.x - f.x, n.z - f.z);
    this.gap = Math.hypot(n.x - f.x, n.z - f.z);
    Object.assign(this.mid, { x: (n.x + f.x) / 2, z: (n.z + f.z) / 2 });
    this.jar *= Math.exp(-7.5 * dt);
    this.pops.update(dt);
    d.boxers.forEach((b, i) => this.box(d, b, i as 0 | 1, slow));
    this.ring.ropes.update(slow, this.men.flatMap((a) => a.balls));
    const dazed = d.phase === 'over' ? -1 : d.boxers.findIndex((b) => b.state === 'down' || b.state === 'stagger');
    this.stars.visible = dazed >= 0;
    if (dazed >= 0) {
      this.stars.position.copy(this.men[dazed]!.head).add(v(0, 0.3, 0));
      this.stars.rotation.y += dt * 4.5;
    }
    this.fx.update(null, dt);
  }

  private box(d: BoxView, o: BoxerView, i: 0 | 1, dt: number): void {
    const [me, foe] = [this.men[i], this.men[1 - i]!], p = o.punch;
    if (o.state === 'down' && !me.fall) { // or they lay there already when this picture began
      const { kind, hand, power } = this.fell?.who === i ? this.fell : { kind: 'straight', hand: 'R', power: 0.8 } as const;
      me.drop(kind, hand, power, o);
    }
    if (!p) this.hit[i] = null;
    else if (p.t < 0.03) this.hit[i] = this.target(i, d.boxers[1 - i]!, p.kind, p.hand, p.stopped);
    const mood = d.phase === 'over' && d.since > 0.5 ? (d.winner === i ? 'glad' : o.state === 'down' ? null : 'sorry') : null;
    me.show(o, dt, foe, mood, d.phase === 'rest', this.hit[i]);
    const fast = me.thud();
    if (fast > 0.8) {
      this.jar = Math.max(this.jar, clamp(fast / 6, 0.2, 0.7));
      this.ring.ropes.jolt(clamp(fast / 4, 0, 1) * 0.9);
      this.heard.push(thud(fast));
    }
    if (me.steps !== this.steps[i] && o.state === 'up') this.heard.push(boot(clamp(Math.hypot(o.vx, o.vz) / 3, 0, 1)));
    this.steps[i] = me.steps;
    // The air behind a glove: none behind a soft one.
    const quick = p && !p.feint && p.t > -PUNCHES[p.kind].strike && p.t < 0.05 && p.power > 0.45;
    if (quick) this.trails[i]!.hit(p.power > 0.65 ? 'hard' : 'perfect');
    const g = quick ? me.glove(p.hand) : null, wide = p?.kind === 'upper' ? v(Math.cos(o.turn), 0, -Math.sin(o.turn)) : v(0, 1, 0), w = 0.075;
    this.trails[i]!.update(g && [g.clone().addScaledVector(wide, -w), g.clone().addScaledVector(wide, w)], dt);
  }

  /** Where the other one is open, and what goes there. */
  private readonly tags = { hook: new Tag('tagHook', '#1f9d57', 0.058), low: new Tag('tagStomach', '#1f9d57', 0.058), straight: new Tag('tagStraight', '#1f9d57', 0.058), head: new Tag('tagHead', '#1f9d57', 0.058), now: new Tag('tagNow', '#d1430b', 0.07), hard: new Tag('tagHard', '#d1430b', 0.07) };
  /** Over the other one while something hard comes from below: to duck is what most do, and the one thing that does not help. */
  private readonly below = new Tag('tagBelow', '#c01f2e', 0.066);
  private opens(d: BoxView, side: 0 | 1 | null): void {
    const open = side === null ? null : d.opens[side];
    const head = open ? this.men[1 - side!]!.head : null;
    const beside = (up: number): Vector3 => head!.clone().add(this.way(side ? -0.52 : 0.52, up, 0));
    const { hook, low, straight, head: face, now, hard } = this.tags;
    hook.put(open === 'tight' ? beside(0) : null);
    low.put(open === 'tight' ? beside(-0.62) : null);
    straight.put(open === 'wide' ? beside(0) : null);
    face.put(open === 'low' ? beside(0) : null);
    now.put(open === 'now' ? beside(0) : null);
    hard.put(open === 'hard' ? beside(0) : null);
  }

  override camera(view: unknown, dt: number, at?: View): CameraPose {
    const d = view as BoxView;
    const side = at && at.camera !== 'broadcast' ? at.side : null;
    this.opens(d, side);
    const low = side === null ? null : d.boxers[1 - side]!.punch;
    this.below.put(low?.heavy && d.phase === 'fight' && low.t < 0 && (low.kind === 'upper' || low.kind === 'body') ? this.men[1 - side!]!.head.clone().add(v(0, 0.24, 0)) : null);
    // Which way to lean, for whoever a punch comes at.
    this.cues.forEach((c, i) => {
      const p = i === 0 && side !== null ? d.boxers[1 - side]!.punch : null;
      const h = side ? -1 : 1;
      const right = p?.hand === 'R', under = p?.kind === 'hook';
      // Only for what no guard stops. Away from the hand it comes with, or down under a hook.
      const here = p?.heavy && d.phase === 'fight' && p.t < 0 ? this.at((under ? 0 : right ? 0.5 : -0.5) * h, under ? 1.72 : p.kind === 'straight' ? 1.5 : 1.12, -0.35 * h) : null;
      c.show(here, p ? -p.t : 0, under ? 'down' : right ? 'right' : 'left', 0.3, Math.max(0.3, p?.wind ?? 1), under ? 'cueDuck' : p?.kind === 'straight' ? 'cueLean' : 'cueAside');
    });
    const pose = super.camera(view, dt, at);
    if (d.phase === 'rest') this.ring.whole();
    else this.ring.clear(pose.pos.x, pose.pos.z);
    const k = reducedMotion() ? 0 : this.jar ** 2 * 0.05;
    return k < 1e-4 ? pose : { ...pose, pos: v3(pose.pos.x + Math.sin(this.time * 71) * k, pose.pos.y + Math.cos(this.time * 59) * k, pose.pos.z) };
  }

  protected aim(d: BoxView, { side, camera }: View): Aim {
    const pose = (pos: Vector3, look: Vector3, fov: number, rate: number): Aim => ({ pos: v3(pos.x, pos.y, pos.z), look: v3(look.x, look.y, look.z), fov, rate });
    const half = camera === 'half', w = d.best ? -1 : 1;
    /** From someone: towards the far one, to the right of the near one, and up. */
    const from = (a: Vector3, along: number, across: number, up: number): Vector3 => a.clone().add(this.way(across, 0, -along)).setY(up);
    const one = (i: number): Vector3 => this.men[i]!.bone('pelvis').setY(0);
    if (d.phase === 'over') { const a = one(d.best); return pose(from(a, 2.5 * w, 0.9, 1.5), from(a, 0, 0, 1.1), half ? 54 : 40, 2.4); }
    if (d.phase === 'down') { const a = one(1 - d.best).lerp(one(d.best), half ? 0.3 : 0.22); return pose(from(a, half ? 0 : -0.7 * w, half ? 4.2 : 3.7, half ? 1.5 : 1.35), from(a, half ? 0 : 0.25 * w, 0, 0.72), half ? 62 : 44, 3.2); }
    if (d.phase === 'rest') { const h = side ? -1 : 1; return pose(v(0.9 * h, 2.7, 5.5 * h), v(0, 1.35, -0.5 * h), half ? 66 : 50, 1.6); } // the whole ring, as they go to their corners
    if (camera === 'broadcast') return pose(this.at(3.2, 1.9, 1.7), this.at(0, 1.1, 0), 40, 3);
    // Over the right shoulder and well out to the side: one's own gloves must not hide theirs, as it all depends on those.
    const h = side ? -1 : 1, { slip, duck, load } = d.boxers[side], far = this.gap / 2, foe = d.boxers[1 - side]!;
    const close = foe.open > 0 || foe.state === 'stagger' ? 0.35 : 0;
    if (half) return pose(this.at((2.05 + slip * 0.12) * h, 2, (far + 1.95 - close) * h), this.at(0.04 * h, 1.02, (0.62 - far) * h), 56 - close * 8, 6);
    return pose(this.at((1.62 + slip * 0.14) * h, 1.86 - duck * 0.2, (far + 1.72 - close + (load?.k ?? 0) * 0.12) * h), this.at((0.02 + slip * 0.08) * h, 1.2 - duck * 0.05, (0.52 - far) * h), 43 - close * 10, 7);
  }
}
export const createBoxScene = (): BoxScene => new BoxScene();
