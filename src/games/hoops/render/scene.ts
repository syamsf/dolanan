import { Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { HOOP, type Heard } from '../../../core/hoop/ball.ts';
import { BALL, ballSkin, Hoop } from '../../../core/hoop/hoop.ts';
import { park, PARK_SKY } from '../../../core/hoop/park.ts';
import { PICK, SHOT as SHOOTS, STAND } from '../../../core/hoop/strokes.ts';
import { disposeTree } from '../../../core/render/dispose.ts';
import { smooth } from '../../../core/render/ease.ts';
import { boxMesh, matte } from '../../../core/render/kit.ts';
import { Athlete } from '../../../core/render/person/athlete.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { Trail } from '../../../core/stage/trail.ts';
import { v3 } from '../../../core/vec.ts';
import type { HoopsView } from '../match.ts';
import { ARC, GOLD, PLACES } from '../rules.ts';

/** The balls of each, paler than their shirts. */
export const LIGHT = ['#ff8a4a', '#a878ec', '#5aa2ff', '#35c4b2'] as const;
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const loud = (e: GameEvent): number => (e.type === 'fx' ? (e.data as { k?: number } | undefined)?.k ?? 1 : 1);
const SOUNDS: Readonly<Record<string, (k: number) => SoundCue>> = {
  throw: (k) => ({ own: (d) => d.noise(0.14, 700, 0.2 * k, 1, 0, 1500) }),
  rim: (k) => ({ own: (d) => { d.tone(520, 500, 0.3, 0.45 * k, 0, 'triangle'); d.tone(1240, 1200, 0.16, 0.18 * k); } }),
  board: (k) => ({ own: (d) => { d.tone(190, 120, 0.12, 0.5 * k); d.noise(0.05, 700, 0.3 * k); } }),
  bounce: (k) => ({ own: (d) => d.tone(150, 80, 0.1, k) }),
  swish: (k) => ({ own: (d) => d.noise(0.3, 2600, 0.6 * k, 1.2, 0, 900) }),
  net: (k) => ({ own: (d) => d.noise(0.22, 2000, 0.4 * k, 1.2, 0, 800) }),
  bump: () => 'bump',
  whistle: () => ({ own: (d) => { for (const late of [0, 0.02]) d.tone(2350, 2300, 0.34, 0.1, late, 'triangle'); d.noise(0.34, 2400, 0.16, 12); } }),
  warn: () => ({ own: (d) => { for (const late of [0, 0.12]) d.tone(740, 700, 0.07, 0.16, late, 'triangle'); } }),
  cheer: () => 'cheer',
};

class HoopsScene extends StageScene<HoopsView> {
  readonly sky = PARK_SKY;
  override readonly sides = undefined;
  readonly athletes: Athlete[] = [];
  private readonly hoop = new Hoop();
  private readonly pops = new Pops();
  private readonly skins = LIGHT.map((c) => ballSkin(c, '#1d2b45'));
  private readonly gold = ballSkin('#ffd21f', '#a86a00', 0.35);
  private readonly held = LIGHT.map((_, i) => this.ball(i));
  private readonly racks: Mesh[][];
  private readonly flying = new Map<number, { mesh: Mesh; trail: Trail }>();
  private readonly cues = LIGHT.map(() => new RingCue());
  private seat: number | null = null;

  constructor() {
    super(park(ARC));
    const [steel, tray] = [matte('#26364f', 0.4), matte('#ffd21f', 0.6)];
    this.racks = PLACES.map((a) => {
      const r = new Group();
      r.add(boxMesh(1.34, 0.05, 0.34, tray, 0, 0.8, 0, true), boxMesh(1.3, 0.04, 0.26, steel, 0, 0.3, 0));
      for (const x of [-0.6, 0.6]) for (const z of [-0.13, 0.13]) r.add(boxMesh(0.045, 0.8, 0.045, steel, x, 0.4, z, true));
      const balls = Array.from({ length: GOLD }, (_, i) => { const o = this.ball(0); o.position.set(-0.52 + i * 0.26, 0.95, 0); r.add(o); return o; });
      const [x, z] = [Math.sin(a) * ARC, Math.cos(a) * ARC];
      r.position.set(x + Math.cos(a) * 0.86 + Math.sin(a) * 0.12, 0, z - Math.sin(a) * 0.86 + Math.cos(a) * 0.12);
      r.rotation.y = a + Math.PI / 2;
      const ring = new Mesh(new TorusGeometry(0.46, 0.03, 8, 44).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#ffffff' }));
      ring.position.set(x, 0.008, z);
      this.root.add(r, ring);
      return balls;
    });
    this.root.add(this.hoop.group, ...this.held, ...this.cues.map((c) => c.group), this.pops.group);
  }
  private ball(slot: number): Mesh {
    const o = new Mesh(BALL, this.skins?.[slot]);
    o.castShadow = true;
    return o;
  }

  from(view: View): void { this.seat = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null); }
  override cut(): void {
    super.cut();
    for (const a of this.athletes) a.reset();
    for (const id of [...this.flying.keys()]) this.gone(id);
  }
  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.(loud(e)) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') this.fx.onEvent(e);
    if (e.type !== 'fx') return;
    const { name } = e;
    if (name === 'rim' || name === 'board') this.hoop.felt(name as Heard, loud(e));
    if (name === 'net' || name === 'swish') this.hoop.felt('in', 1, (e.data as { x: number }).x);
    if (name === 'bump' && e.pos) this.sparks.burst(v(e.pos.x, e.pos.y, e.pos.z), 14, 1.6, '#ffffff', 0.3);
    if (name !== 'score') return;
    const s = e.data as { slot: number; n: number; gold: boolean; last: boolean; fire: boolean };
    this.pops.add(`+${s.n}`, v((s.slot - 1.5) * 0.45, HOOP.high + 1.15, 0.2), PLAYER_COLORS[s.slot]!, 0.6);
    if (s.fire) { const a = this.athletes.find((x) => x.slot === s.slot); if (a) this.pops.add('\u{1F525}', v(a.x, 2.7, a.z), '#ff7a1a', 0.5); }
    this.sparks.burst(v(0, HOOP.high - 0.25, 0.1), s.gold ? 44 : 16, s.gold ? 2.2 : 1.2, s.gold ? '#ffd21f' : LIGHT[s.slot]!, 0.4);
    if (s.last || s.fire) this.place.crowd?.cheer();
    else if (s.gold) this.place.crowd?.clap();
  }

  protected draw(p: HoopsView, dt: number): void {
    this.hoop.update(dt, this.time);
    this.pops.update(dt);
    this.fx.update(null, dt);
    if (this.athletes.length !== p.bodies.length) {
      for (const a of this.athletes.splice(0)) this.root.remove(a.group, a.mark);
      this.athletes.push(...p.bodies.map((b) => new Athlete(b.slot, PLAYER_COLORS[b.slot]!, STAND, { shot: SHOOTS, pick: PICK }, b.turn)));
      this.root.add(...this.athletes.flatMap((a) => [a.group, a.mark]));
    }
    const ring = v(0, HOOP.high, 0);
    p.shooters.forEach((s, i) => {
      const [a, ball] = [this.athletes[i]!, this.held[i]!];
      const mine = p.balls.filter((b) => b.by === s.slot).at(-1);
      const joy = s.good === true && s.shot > 1 && s.shot < 2;
      const gone = s.good === false && s.shot > 1 && s.shot < 1.9;
      a.show(p.bodies[i]!, dt, {
        at: p.phase === 'over' ? null : s.shot < 1.3 && mine ? v(mine.p.x, mine.p.y, mine.p.z) : ring, calm: 0.2,
        add: joy ? { arc: 1, eye: -0.8, smile: 0.6, open: 0.5 } : gone ? { sad: 0.5, smile: -0.8 } : {},
      });
      a.mark.visible = this.seat === s.slot && p.phase !== 'over';
      const up = a.clip === SHOOTS ? smooth((a.u + 0.34) / 0.2) : 0;
      const ahead = a.world(v(0, 0, -1)).sub(a.world(v(0, 0, 0)));
      ball.position.copy(a.hand('R')).add(a.hand('L')).multiplyScalar(0.5).addScaledVector(ahead, 0.04 - up * 0.02);
      ball.position.y += 0.02 + up * 0.1;
      ball.visible = s.has;
      ball.material = s.gold ? this.gold : this.skins[s.slot]!;
      if (p.phase !== 'move') this.racks[s.place]!.forEach((o, k) => {
        o.visible = k >= s.taken;
        o.material = k === GOLD - 1 ? this.gold : this.skins[s.slot]!;
      });
    });
    this.fly(p, dt);
  }
  private fly(p: HoopsView, dt: number): void {
    for (const b of p.balls) {
      let o = this.flying.get(b.id);
      if (!o) {
        o = { mesh: this.ball(b.by), trail: new Trail(HOOP.ball * 0.85, 16) };
        o.mesh.material = b.gold ? this.gold : this.skins[b.by]!;
        this.flying.set(b.id, o);
        this.root.add(o.mesh, o.trail.group);
      }
      o.mesh.position.set(b.p.x, b.p.y, b.p.z);
      o.mesh.rotation.x -= dt * (b.live ? 9 : 3);
      o.mesh.scale.setScalar(1 - smooth((b.t - 2.9) / 0.5));
      o.trail.put(b.live ? o.mesh.position : null, b.hot ? '#ff4a12' : b.gold ? '#ffd21f' : LIGHT[b.by]!, b.hot || b.gold ? 1.5 : 0.7);
    }
    for (const id of [...this.flying.keys()]) if (!p.balls.some((b) => b.id === id)) this.gone(id);
  }
  /** The skins and the shape of a ball are shared, its trail is its own. */
  private gone(id: number): void {
    const o = this.flying.get(id)!;
    this.root.remove(o.mesh, o.trail.group);
    disposeTree(o.trail.group);
    this.flying.delete(id);
  }

  override camera(view: unknown, dt: number): CameraPose {
    const rings = (view as HoopsView).rings.filter((r) => this.seat === null || r.slot === this.seat);
    this.cues.forEach((c, i) => { const r = rings[i]; c.show(r?.at ?? null, r?.in, r?.way, 0.5, 0.62, r?.word); });
    return super.camera(view, dt, { side: 0, camera: 'broadcast', ...(this.seat === null ? {} : { slot: this.seat }) });
  }
  protected aim(p: HoopsView, { slot }: View): Aim {
    if (p.phase === 'over') return { pos: v3(0.45, 1.65, 7.2), look: v3(0.45, 1.08, 2.7), fov: 40, rate: 2.6 };
    if (p.phase === 'last') return { pos: v3(1.5, 2.6, 8.8), look: v3(0, 2, 0), fov: 46, rate: 2 };
    const b = slot === undefined ? undefined : p.bodies.find((q) => q.slot === slot);
    if (!b) return { pos: v3(0, 3.7, 11.4), look: v3(0, 1.72, 0), fov: 45, rate: 3 };
    const l = Math.hypot(b.x, b.z) || 1;
    const [x, z] = [b.x / l, b.z / l];
    return { pos: v3(b.x + x * 3 - z * 1.15, 2.3, b.z + z * 3 + x * 1.15), look: v3(b.x * 0.16, 2.2, b.z * 0.16), fov: 47, rate: 3 };
  }
}
export const createHoopsScene = (): HoopsScene => new HoopsScene();
