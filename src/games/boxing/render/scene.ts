import { Group, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { clamp, smooth } from '../../../core/render/ease.ts';
import { Athlete } from '../../../core/render/person/athlete.ts';
import type { Pose } from '../../../core/render/person/strokes.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { Tag } from '../../../core/stage/tag.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { v3 } from '../../../core/vec.ts';
import type { BoxerView, BoxView } from '../match.ts';
import type { Hand, Punch } from '../rules.ts';
import { arena, ARENA_SKY } from './place.ts';
import { ROUND } from '../rules.ts';
import { CROUCH, DAZED, FLUNG, HIGH, HUG, LIES, LOW, OPEN, READY, SITS, STANCE, STROKES } from './strokes.ts';

const RING = 2.9;
const SEE_THROUGH = 0.32;
const UP = new Vector3(0, 1, 0);
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const thud = (hz: number, dull: number, loud: number): SoundCue => ({ own: (d) => { d.tone(hz, hz * 0.4, 0.15, loud); d.noise(0.09, dull, loud, 0.8); } });
const SOUNDS: Readonly<Record<string, SoundCue>> = {
  blow: thud(170, 520, 0.5), pad: thud(230, 420, 0.25), swish: { whoosh: 0.35 }, past: { whoosh: 0.7 }, tick: 'bump', warn: { own: (d) => { d.tone(740, 700, 0.07, 0.12, 0, 'triangle'); d.tone(740, 700, 0.07, 0.12, 0.12, 'triangle'); } },
  bell: { own: (d) => { for (const f of [880, 1320, 2230]) d.tone(f, f * 0.995, 1.2, 0.12); d.tone(880, 876, 1.1, 0.12, 0.28); } },
};
interface Glove { group: Group; skin: MeshStandardMaterial; squash: number }

function glove(hand: Hand, color: string): Glove {
  const group = new Group();
  const skin = new MeshStandardMaterial({ color, roughness: 0.3, emissive: '#ffd21f', emissiveIntensity: 0 });
  const ball = new Mesh(new SphereGeometry(0.115, 30, 22).scale(0.95, 1.14, 1.02), skin);
  const cuff = new Mesh(new TorusGeometry(0.064, 0.034, 12, 26).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }));
  const thumb = new Mesh(new SphereGeometry(0.047, 16, 12).scale(0.9, 1.6, 0.9), skin);
  ball.position.y = -0.03;
  cuff.position.y = 0.1;
  thumb.position.set(hand === 'R' ? -0.09 : 0.09, 0, -0.05);
  for (const o of [ball, cuff, thumb]) { o.castShadow = true; group.add(o); }
  return { group, skin, squash: 0 };
}

/** How they go down, s since they were hit: they sag, sit back, and lie with a little bounce. `tip`: how far over, 0 upright and 1 flat on the back. */
function falls(t: number): { tip: number; pose: Pose } {
  const over = smooth((t - 0.16) / 0.52) ** 1.35;
  const bounce = t > 0.68 ? 0.06 * Math.sin(clamp((t - 0.68) / 0.26, 0, 1) * Math.PI) : 0;
  return { tip: over - bounce, pose: t < 0.2 ? DAZED : t < 0.62 ? FLUNG : LIES };
}
/** ... and how they get up: they sit up on their hands, crouch, and stand. */
function rises(t: number): { tip: number; pose: Pose } {
  const k = t / ROUND.rise;
  return { tip: k < 0.42 ? 1 - 0.72 * smooth(k / 0.42) : 0.28 * (1 - smooth((k - 0.42) / 0.24)), pose: k < 0.4 ? SITS : k < 0.72 ? CROUCH : READY };
}

interface Told { by: 0 | 1; on: 0 | 1; kind: Punch; hand: Hand; hurt: number; counter: boolean }

class BoxScene extends StageScene<BoxView> {
  readonly sky = ARENA_SKY;
  readonly athletes = [0, 2].map((slot, i) => new Athlete(slot, TEAM_COLORS[i as 0 | 1], READY, STROKES, i * Math.PI));
  private readonly gloves = this.athletes.map((_, i) => ({ R: glove('R', i ? '#1f6fe0' : '#e8481f'), L: glove('L', i ? '#1f6fe0' : '#e8481f') }));
  private readonly stars = new Group();
  private readonly cues = [new RingCue(), new RingCue()];
  protected override sounds = SOUNDS;

  constructor() {
    super(arena(RING));
    this.athletes.forEach((a, i) => { a.rest = STANCE; for (const g of Object.values(this.gloves[i]!)) a.person.group.add(g.group); });
    for (let i = 0; i < 5; i++) {
      const o = new Mesh(new SphereGeometry(0.05, 8, 6), new MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb800', emissiveIntensity: 0.8 }));
      o.position.set(Math.cos(i * 1.257) * 0.32, 0, Math.sin(i * 1.257) * 0.32);
      this.stars.add(o);
    }
    this.root.add(this.head1.sprite, this.low1.sprite, this.stars, ...this.athletes.map((a) => a.group), ...this.cues.map((c) => c.group));
  }

  override cut(): void {
    super.cut();
    for (const a of this.athletes) a.reset();
  }

  override onEvent(e: GameEvent): void {
    if (e.type === 'match') this.place.crowd?.cheer();
    if (e.type === 'toast' && e.big) this.place.crowd?.cheer();
    if (e.type !== 'fx' || !e.data) return;
    const { by, on, kind, hand, hurt, counter } = e.data as Told;
    const it = this.athletes[on];
    if (!it) return;
    const at = this.mark(it, kind, e.name === 'pad', on);
    const side = hand === 'R' ? 1 : -1;
    if (e.name === 'pad') {
      it.shove(1);
      this.sparks.burst(at, 5, 0.7, '#ffffff', 0.2);
    } else if (e.name === 'blow') {
      if (kind === 'body') it.shove(-5);
      else it.shove(kind === 'upper' ? 9 : 5.4, (kind === 'hook' ? 10 : 3.5) * side);
      this.gloves[by]![hand].squash = 1;
      this.sparks.burst(at, counter ? 30 : 6 + hurt, counter ? 2.4 : 1.3, counter ? '#ffd21f' : '#ffffff', 0.5);
      this.fx.onEvent({ type: 'hit', slot: by * 2, quality: 'good', label: '', hard: counter, pos: { x: at.x, y: at.y, z: at.z } });
      if (counter) this.place.crowd?.clap();
    }
  }

  private angle = 0;
  /** A place in the line between the two: across, up, along towards the near one. */
  private at(x: number, y: number, z: number): Vector3 {
    const [c, s] = [Math.cos(this.angle), Math.sin(this.angle)];
    return v(x * c + z * s, y, -x * s + z * c);
  }
  private head(a: Athlete): Vector3 { return a.person.bones.head.getWorldPosition(v(0, 0, 0)).add(v(0, 0.12, 0)); }
  /** Where a punch lands on them. */
  private mark(a: Athlete, kind: Punch, blocked: boolean, on: number): Vector3 {
    const h = this.head(a);
    const off = this.at(0, 0, (on ? 1 : -1) * (blocked ? 0.34 : 0.2));
    if (kind === 'body') return v(h.x, h.y - 0.55, h.z).add(off.multiplyScalar(0.95));
    return kind === 'upper' ? h.add(v(0, -0.16, 0)).add(off.multiplyScalar(0.8)) : h.add(off);
  }

  protected draw(d: BoxView, dt: number): void {
    const slow = d.slow > 0 ? dt * 0.4 : dt;
    this.angle = d.angle;
    d.boxers.forEach((b, i) => this.box(d, b, i as 0 | 1, slow));
    const down = d.boxers.findIndex((b) => b.down !== null);
    this.stars.visible = down >= 0;
    if (down >= 0) {
      const a = this.athletes[down]!;
      a.group.updateWorldMatrix(true, true);
      this.stars.position.copy(this.head(a)).add(v(0, 0.24, 0));
      this.stars.rotation.y += dt * 4;
    }
    this.fx.update(null, dt);
  }

  private box(d: BoxView, k: BoxerView, i: 0 | 1, dt: number): void {
    const [a, o] = [this.athletes[i]!, this.athletes[1 - i]!];
    const fights = d.phase === 'fight' || d.phase === 'ready';
    const lies = k.down === null ? null : k.rises !== null ? rises(k.rises) : falls(k.down);
    a.ready = lies ? lies.pose : d.clinch ? HUG : !fights ? READY : k.open > 0 || k.cover === 'open' ? OPEN : k.cover === 'high' ? HIGH : k.cover === 'low' ? LOW : READY;
    const p = k.punch;
    const bob = lies ? 0 : Math.sin(this.time * 6.4 + i * 2) * (fights ? 1 : 0.3);
    const hurt = k.hurt < 0.4 ? 1 - k.hurt / 0.4 : 0;
    const { lean } = k;
    a.show(k.body, dt, {
      at: d.phase === 'over' || k.down !== null ? null : this.head(o).add(v(0, -0.05, 0)), meet: p && Math.abs(p.t) < 0.2 ? this.mark(o, p.kind, p.blocked, 1 - i) : null, calm: 0.05,
      add: {
        hx: lean * 0.24, htilt: -lean * 0.12, ctilt: -lean * 0.42, ntilt: lean * 0.16, hy: bob * 0.014 - Math.abs(lean) * 0.1, cbend: k.open > 0.4 ? 0.3 : 0,
        ...(hurt > 0 ? { eye: -0.85 * hurt, open: 0.7 * hurt, brow: 0.3 * hurt } : {}), ...(k.down !== null && k.rises === null ? { eye: -0.95 } : {}),
      },
    });
    // Over backwards, and up again.
    const g = a.group;
    const back = this.at(0, 0, i ? -1 : 1);
    const tip = lies?.tip ?? 0;
    g.rotation.set(0, 0, 0);
    if (tip > 0) {
      g.rotateOnWorldAxis(v(back.z, 0, -back.x).normalize(), tip * 1.45);
      g.position.y = tip * 0.17;
      g.position.add(back.multiplyScalar(tip * 0.12));
    }
    for (const hand of ['R', 'L'] as const) {
      const it = this.gloves[i]![hand];
      const s = (it.squash *= Math.exp(-11 * dt));
      const m = a.mover;
      it.group.position.copy(m.grip(hand));
      it.group.quaternion.setFromUnitVectors(UP, m.wrist[hand].clone().sub(m.grip(hand)).normalize());
      // The glove that is about to come glows.
      const glows = p && p.wind > 0.24 && p.t < 0 && p.hand === hand ? 0.35 + 0.35 * Math.sin(this.time * 24) : 0;
      it.skin.emissiveIntensity = glows;
      const big = glows ? 1.12 : 1;
      it.group.scale.set(big * (1 + s * 0.3), big * (1 - s * 0.35), big * (1 + s * 0.3));
    }
  }

  /** Where the computer is open, for whoever fights it. */
  private readonly head1 = new Tag('tagHead', '#1f9d57', 0.062);
  private readonly low1 = new Tag('tagStomach', '#1f9d57', 0.062);
  private opens(d: BoxView, side: 0 | 1 | null): void {
    const foe = side === null ? null : d.boxers[1 - side]!;
    const a = side === null ? null : this.athletes[1 - side]!;
    const on = foe !== null && d.phase === 'fight' && !d.clinch && foe.down === null && !foe.punch;
    const at = on ? this.head(a!) : null;
    const beside = at?.add(this.at(side ? -0.52 : 0.52, 0, 0));
    this.head1.put(on && foe.cover === 'low' ? beside!.clone() : null);
    this.low1.put(on && foe.cover === 'high' ? beside!.clone().add(v(0, -0.62, 0)) : null);
  }

  override camera(view: unknown, dt: number, at?: View): CameraPose {
    const d = view as BoxView;
    this.opens(d, at && at.camera !== 'broadcast' ? at.side : null);
    const side = at && at.camera !== 'broadcast' ? at.side : null;
    const stands = d.phase !== 'over' && d.phase !== 'down';
    this.athletes.forEach((a, i) => a.ghost(stands && side === i ? SEE_THROUGH : 1));
    // Which way to lean, for whoever a punch comes at.
    this.cues.forEach((c, i) => {
      const p = i === 0 && side !== null ? d.boxers[1 - side]!.punch : null;
      const h = side ? -1 : 1;
      const right = p?.hand === 'R';
      const here = p && d.phase === 'fight' && p.t < 0 ? this.at((right ? -0.5 : 0.5) * h, p.kind === 'body' || p.kind === 'upper' ? 1.12 : 1.5, -0.35 * h) : null;
      c.show(here, p ? -p.t : 0, right ? 'right' : 'left', 0.3, Math.max(0.3, p?.wind ?? 1), 'cueLean');
    });
    return super.camera(view, dt, at);
  }

  protected aim(d: BoxView, { side, camera }: View): Aim {
    const pose = (pos: Vector3, look: Vector3, fov: number, rate: number): Aim => ({ pos: v3(pos.x, pos.y, pos.z), look: v3(look.x, look.y, look.z), fov, rate });
    const w = d.best ? -1 : 1;
    if (d.phase === 'over') return pose(this.at(0.5, 1.6, -1.5 * w), this.at(0, 1.2, 0.6 * w), camera === 'half' ? 60 : 48, 2.6);
    if (d.phase === 'down') return pose(this.at(2.3, 1.9, 1.5 * w), this.at(0, 0.7, -0.7 * w), camera === 'half' ? 66 : 46, 3);
    if (camera === 'broadcast') return pose(this.at(3.2, 1.9, 1.7), this.at(0, 1.1, 0), 40, 3);
    const h = side ? -1 : 1;
    const l = d.boxers[side].lean;
    const close = d.boxers[1 - side]!.open > 0 ? 0.3 : 0;
    const narrow = camera === 'half' ? 0.25 : 0;
    return pose(this.at((0.28 + l * 0.14 + narrow) * h, 1.98 + narrow, (2.55 - close) * h), this.at((0.02 + l * 0.05) * h, 1.27, -0.75 * h), 43 - close * 8 + narrow * 10, 6);
  }
}
export const createBoxScene = (): BoxScene => new BoxScene();
