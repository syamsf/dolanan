import { Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { HOOP, type Heard } from '../../../core/hoop/ball.ts';
import { BALL, ballSkin, Hoop } from '../../../core/hoop/hoop.ts';
import { park, PARK_SKY } from '../../../core/hoop/park.ts';
import { SHOT as SHOOTS } from '../../../core/hoop/strokes.ts';
import { ease, mix, smooth } from '../../../core/render/ease.ts';
import { Athlete, type Look } from '../../../core/render/person/athlete.ts';
import { TEAM_COLORS, TEAM_KITS } from '../../../core/render/player.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { Tag } from '../../../core/stage/tag.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { v3 } from '../../../core/vec.ts';
import type { BasketView } from '../match.ts';
import { COURT } from '../rules.ts';
import { BLOCK, DUNK, GUARDS, PASS, RUNS, STEAL, WAITS } from './strokes.ts';

/** The two of a side, by slot. */
export const KITS = TEAM_KITS;
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const teamOf = (s: number): 0 | 1 => (s < 2 ? 0 : 1);
const SOUNDS: Readonly<Record<string, (k: number) => SoundCue>> = {
  throw: (k) => ({ own: (d) => d.noise(0.14, 700, 0.2 * k, 1, 0, 1500) }), swing: (k) => ({ own: (d) => d.noise(0.16, 900, 0.22 * k, 1.1, 0, 2200) }), bop: () => ({ own: (d) => { d.tone(230, 130, 0.08, 0.32); d.noise(0.06, 420, 0.4); } }),
  rim: (k) => ({ own: (d) => { d.tone(520, 500, 0.3, 0.45 * k, 0, 'triangle'); d.tone(1240, 1200, 0.16, 0.18 * k); } }), board: (k) => ({ own: (d) => { d.tone(190, 120, 0.12, 0.5 * k); d.noise(0.05, 700, 0.3 * k); } }),
  bounce: (k) => ({ own: (d) => d.tone(150, 80, 0.1, k) }), swish: (k) => ({ own: (d) => d.noise(0.3, 2600, 0.6 * k, 1.2, 0, 900) }), net: (k) => ({ own: (d) => d.noise(0.22, 2000, 0.4 * k, 1.2, 0, 800) }),
  slam: () => ({ own: (d) => { d.tone(120, 45, 0.3, 0.9); d.noise(0.25, 700, 0.7, 0.6, 0, 250); d.tone(520, 480, 0.4, 0.4, 0, 'triangle'); } }), block: () => ({ own: (d) => { d.tone(200, 70, 0.16, 0.7); d.noise(0.12, 1000, 0.6, 0.8); } }),
  fooled: () => ({ own: (d) => { d.noise(0.12, 2600, 0.35, 3); d.tone(1400, 900, 0.1, 0.12); } }), whistle: () => ({ own: (d) => { for (const late of [0, 0.02]) d.tone(2350, 2300, 0.34, 0.1, late, 'triangle'); d.noise(0.34, 2400, 0.16, 12); } }),
};

class BasketScene extends StageScene<BasketView> {
  readonly sky = PARK_SKY;
  override readonly sides = undefined;
  readonly athletes = KITS.map((c, i) => new Athlete(i, c, WAITS, { shot: SHOOTS, steal: STEAL, block: BLOCK, pass: PASS, dunk: DUNK }));
  readonly ball = new Mesh(BALL, ballSkin('#f07a2e', '#3a1d10'));
  private readonly hoop = new Hoop();
  private readonly pops = new Pops();
  private readonly cues = [0, 1, 2, 3].map(() => new RingCue());
  /** Whose ball it is; and the line one has to take it behind first. */
  private readonly arc = new Mesh(new RingGeometry(COURT.arc + 0.45, COURT.arc + 0.65, 72, 1, Math.PI * 1.02, Math.PI * 0.96).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.8, depthWrite: false }));
  private seat: number | null = null;
  private bounce = 0;
  private side = 1;

  /** Over the only person there is, and over the computer that plays with them. */
  private readonly you = new Tag('tagYou', TEAM_COLORS[0]);
  private readonly ally = new Tag('tagPartner', '#e0762f');

  constructor() {
    super(park(COURT.arc));
    this.ball.castShadow = true;
    this.arc.position.y = 0.02;
    this.arc.visible = false;
    this.root.add(this.you.sprite, this.ally.sprite, this.hoop.group, ...this.athletes.flatMap((a) => [a.group, a.mark]), this.ball, this.arc, ...this.cues.map((c) => c.group), this.pops.group);
  }

  from(view: View): void { this.seat = view.camera === 'solo' ? view.slot ?? view.side * 2 : null; }
  override cut(): void {
    super.cut();
    for (const a of this.athletes) a.reset();
  }
  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data as { k?: number } | undefined)?.k ?? 1) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') this.fx.onEvent(e);
    if (e.type === 'match') this.place.crowd?.cheer();
    if (e.type !== 'fx') return;
    const { name } = e;
    const at = e.pos ? v(e.pos.x, e.pos.y, e.pos.z) : v(0, HOOP.high, 0);
    if (name === 'rim' || name === 'board') this.hoop.felt(name as Heard, (e.data as { k: number }).k);
    else if (name === 'net' || name === 'swish') this.hoop.felt('in', 1, (e.data as { x: number }).x);
    else if (name === 'slam') { this.hoop.felt('in', 1.4); this.hoop.felt('rim', 1); this.sparks.burst(at, 40, 2.4, '#ffd21f', 0.3); } else if (name === 'block') { this.sparks.burst(at, 26, 2, '#ffffff', 0.4); this.place.crowd?.cheer(); } else if (name === 'fooled') {
      const { slot, way } = e.data as { slot: number; way: number };
      this.athletes[slot]!.shove(2.4, way * 2);
      this.sparks.burst(at, 10, 1, '#fff0c0', 0.3);
      this.place.crowd?.clap();
    } else if (name === 'score') {
      const { team, n } = e.data as { team: 0 | 1; n: number };
      this.pops.add(`+${n}`, v(0, HOOP.high + 1.1, 0.2), TEAM_COLORS[team], 0.8);
      this.sparks.burst(v(0, HOOP.high - 0.2, 0.1), 34, 1.8, '#ffd21f', 0.4);
      if (n === 3) this.place.crowd?.cheer();
      else this.place.crowd?.clap();
    }
  }

  private head(a: Athlete): Vector3 { return a.person.bones.head.getWorldPosition(v(0, 0, 0)).add(v(0, 0.36, 0)); }

  protected draw(p: BasketView, dt: number): void {
    this.hoop.update(dt, this.time);
    this.pops.update(dt);
    const { is, by, t } = p.ball;
    const has = is === 'held' ? by : -1;
    const pt = v(p.ball.p.x, p.ball.p.y, p.ball.p.z);
    if (has >= 0) this.dribbles(p, this.athletes[has]!, dt, pt);
    // Whoever plays alone is told who they are, and who is with them.
    const me = p.people.filter((q) => q).length === 1 ? p.people.indexOf(true) : -1;
    if (me < 0) { this.you.put(null); this.ally.put(null); }
    this.athletes.forEach((a, s) => {
      const b = p.bodies[s]!;
      const own = s === has;
      const shoots = b.clip === 'shot' && b.u < 0 && own;
      const dunks = is === 'dunk' && by === s;
      a.ready = p.phase === 'over' ? WAITS : own ? RUNS : has >= 0 && teamOf(has) !== teamOf(s) ? GUARDS : WAITS;
      const look: Look = {
        at: p.phase === 'over' ? null : own ? v(0, shoots ? HOOP.high : 2, 0) : pt, calm: 0.15, meet: b.clip === 'steal' ? pt : null,
        palm: own && !b.clip && p.phase !== 'over' ? { S: this.side > 0 ? 'R' : 'L', at: v(pt.x, Math.max(0.8, pt.y + 0.12), pt.z), k: 1 } : null,
      };
      a.show(b, dt, look);
      a.mark.visible = p.phase !== 'over' && ((p.people[s]! && (this.seat === null || this.seat === s)) || own);
      a.mark.material.opacity = p.people[s] ? 0.95 : 0.4;
      const up = p.phase !== 'over' && b.clip === null ? this.head(a) : null;
      if (s === me) this.you.put(up);
      if (me >= 0 && s === (me ^ 1)) this.ally.put(up);
      if (shoots) {
        const up = smooth((a.u + 0.34) / 0.2);
        pt.copy(a.hand('R').add(a.hand('L')).multiplyScalar(0.5));
        pt.y += 0.02 + up * 0.1;
      } else if (dunks) {
        pt.copy(a.hand('R')).lerp(a.hand('L'), t < -0.36 ? 0.5 : 0);
        pt.y += 0.08;
      }
    });
    this.ball.visible = p.phase !== 'over';
    this.ball.position.copy(pt);
    this.ball.rotation.x -= dt * 6;
    this.fx.setTrail(TEAM_COLORS[teamOf(by)]);
    this.fx.update(this.ball.visible && (is === 'air' || is === 'pass') ? pt : null, dt);
    this.arc.visible = p.clear;
    this.arc.material.opacity = 0.5 + 0.35 * Math.sin(this.time * 7);
  }
  /** Down and up again under one hand; to the other one on a quick step. */
  private dribbles(p: BasketView, a: Athlete, dt: number, pt: Vector3): void {
    this.bounce = (this.bounce + dt * (p.cross ? 2.9 : 1.9 + a.speed * 0.12)) % 1;
    const to = p.cross || (this.side >= 0 ? 1 : -1);
    this.side += (to - this.side) * ease(p.cross ? 11 : 10, dt);
    const high = Math.abs(Math.cos(Math.PI * this.bounce)) ** 0.85;
    pt.copy(a.world(v(0.36 * this.side, 0, -0.34 - (1 - Math.abs(this.side)) * 0.16))).setY(mix(HOOP.ball, 0.94, high));
  }

  override camera(view: unknown, dt: number): CameraPose {
    const rings = (view as BasketView).rings.filter((r) => this.seat === null || r.slot === this.seat);
    this.cues.forEach((c, i) => { const r = rings[i]; c.show(r?.at ?? null, r?.in, r?.way, 0.5, 0.62, r?.word); });
    return super.camera(view, dt, { side: 0, camera: 'broadcast' });
  }
  protected aim(p: BasketView): Aim {
    if (p.phase === 'over') return { pos: v3(0, 1.65, 7.6), look: v3(0, 1.1, 3), fov: 42, rate: 2.6 };
    if (p.ball.is === 'dunk') return { pos: v3(1.9, 2.5, 5.2), look: v3(0, 2.2, 0.4), fov: 44, rate: 4 };
    const { x } = p.ball.p;
    return { pos: v3(x * 0.4, 4.7, 13.5), look: v3(x * 0.42, 1.5, 2.6), fov: 39, rate: 2.6 };
  }
}
export const createBasketScene = (): BasketScene => new BasketScene();
