import { CylinderGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { disposeTree } from '../../../core/render/dispose.ts';
import { smooth } from '../../../core/render/ease.ts';
import { matte } from '../../../core/render/kit.ts';
import { Athlete } from '../../../core/render/person/athlete.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { createRng } from '../../../core/rng.ts';
import { Pops } from '../../../core/stage/pops.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { v3 } from '../../../core/vec.ts';
import type { GasingView, TopView } from '../match.ts';
import { bowl, G, SLOW } from '../rules.ts';
import { dish } from './dish.ts';
import { fair, FAIR_SKY } from './place.ts';
import { THROW, WATCH, WINDS } from './strokes.ts';
import { TopModel } from './top.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const UP = v(0, 1, 0);
interface Told { slot: number; k: number; by: number | null; pts: number; kind: string; loud: number }
const SOUNDS: Readonly<Record<string, (e: Told) => SoundCue>> = {
  throw: ({ loud: k }) => ({ own: (d) => { d.noise(0.3, 900, 0.5 * k, 1, 0, 2600); d.noise(0.12, 260, 0.6 * k, 0.8, 0.55); } }),
  clash: ({ k, loud }) => { const s = Math.min(1, 0.25 + k * 0.4) * loud; return { own: (d) => { d.tone(1150, 700, 0.07, 0.3 * s, 0, 'triangle'); d.noise(0.06, 2100, 0.6 * s, 2); } }; },
  dash: ({ loud: k }) => ({ own: (d) => d.noise(0.16, 900, 0.22 * k, 1.1, 0, 2200) }), fling: ({ loud: k }) => ({ own: (d) => d.noise(0.2, 1100, 0.35 * k, 1.1, 0, 2800) }),
  wall: ({ loud: k }) => ({ own: (d) => { d.tone(190, 120, 0.12, 0.3 * k); d.noise(0.05, 700, 0.18 * k); } }),
  ride: ({ loud: k }) => ({ own: (d) => { d.noise(0.8, 900, 0.4 * k, 3, 0, 3200); d.tone(300, 900, 0.7, 0.14 * k, 0, 'triangle'); } }),
  special: () => ({ own: (d) => { d.tone(90, 40, 0.5, 0.9); d.noise(0.5, 300, 0.8, 0.6, 0, 1800); } }),
  burst: () => ({ own: (d) => { d.noise(0.4, 1400, 1, 0.5, 0, 200); d.tone(160, 40, 0.4, 0.8); for (let i = 0; i < 5; i++) d.tone(1800 + i * 300, 1500, 0.05, 0.16, 0.1 + i * 0.05, 'triangle'); } }),
  out: () => 'cheer', finish: () => ({ fanfare: 1 }), orb: () => ({ fanfare: 0 }), second: () => ({ fanfare: 0 }),
  whistle: () => ({ own: (d) => { d.tone(2350, 2300, 0.34, 0.1, 0, 'triangle'); d.noise(0.34, 2400, 0.16, 12); } }),
  tick: () => ({ own: (d) => d.tone(1250, 1100, 0.03, 0.12, 0, 'triangle') }), got: () => ({ own: (d) => { d.tone(660, 660, 0.09, 0.2, 0, 'triangle'); d.tone(990, 990, 0.16, 0.22, 0.09, 'triangle'); } }),
};

/** The string between two hands. */
class Cord {
  readonly mesh = new Mesh(new CylinderGeometry(0.008, 0.008, 1, 6), matte('#f4efe4'));
  put(a: Vector3, b: Vector3): void {
    const d = b.clone().sub(a);
    const l = d.length() || 0.001;
    this.mesh.position.copy(a).addScaledVector(d, 0.5);
    this.mesh.scale.set(1, l, 1);
    this.mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
    this.mesh.visible = true;
  }
}

class GasingScene extends StageScene<GasingView> {
  readonly sky = FAIR_SKY;
  override readonly sides = undefined;
  readonly athletes = PLAYER_COLORS.map((c, i) => new Athlete(i, c, WINDS, { throw: THROW }));
  readonly tops: TopModel[] = [];
  private readonly pops = new Pops();
  private readonly cords = PLAYER_COLORS.map(() => new Cord());
  private readonly cues = PLAYER_COLORS.map(() => new RingCue());
  private readonly orbs = [0, 1].map(() => new Mesh(new SphereGeometry(0.1, 20, 14), new MeshStandardMaterial({ color: '#5ad1ff', emissive: '#2aa0ff', emissiveIntensity: 1 })));
  private readonly wave = new Mesh(new TorusGeometry(1, 0.05, 10, 60).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: '#ffd21f', transparent: true, depthWrite: false }));
  private waved = 9;
  private wide = 1.2;
  /** Which tops these are: others in another round. */
  private key = '';
  private readonly focus = v(0, 0, 0);
  private seat: number | null = null;
  /** How fast each top was spinning in the picture before: a broken one goes on with that. */
  private readonly spins = [0, 0, 0, 0];
  private readonly rng = createRng(11);

  constructor() {
    super(fair());
    this.root.add(dish(), ...this.athletes.flatMap((a) => [a.group, a.mark]), ...this.cords.map((c) => c.mesh), ...this.cues.map((c) => c.group), ...this.orbs, this.wave, this.pops.group);
  }

  from(view: View): void { this.seat = view.slot ?? (view.camera === 'solo' ? view.side * 2 : null); }
  override cut(): void {
    super.cut();
    this.key = '';
    for (const a of this.athletes) a.reset();
  }
  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.((e.data ?? { k: 1, loud: 1 }) as Told) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') this.fx.onEvent(e);
    if (e.type === 'round' || e.type === 'match') this.place.crowd?.cheer();
    if (e.type !== 'fx' || !e.pos) return;
    const at = v(e.pos.x, e.pos.y, e.pos.z);
    const { slot, k, by, pts, kind } = e.data as Told;
    const burst = (n: number, speed: number, color: string, up: number, from = at): void => this.sparks.burst(from, n, speed, color, up);
    if (e.name === 'dash') burst(8, 1.4, '#ffd9a0', 0.4, at.clone().setY(at.y - 0.12));
    else if (e.name === 'clash') burst(Math.round(5 + k * 9), 1.2 + k * 0.7, k > 2 ? '#ffd21f' : '#fff0c0', 0.5);
    else if (e.name === 'fling') burst(18, 2, '#ffd21f', 0.5);
    else if (e.name === 'orb') burst(22, 1.4, kind === 'spin' ? '#5ad1ff' : '#ff7a1a', 0.8);
    else if (e.name === 'second') burst(26, 1.6, '#8fe0c0', 0.8);
    else if (e.name === 'special') {
      this.waved = 0;
      this.wide = kind === 'heavy' ? 1.3 : 0.9;
      this.wave.position.copy(at);
      burst(40, 2.6, '#ff7a1a', 0.6);
    } else if (e.name === 'out' || e.name === 'burst') {
      burst(40, 2.6, e.name === 'burst' ? '#ffd21f' : '#ffb070', 1);
      if (e.name === 'burst') this.tops[slot]?.burst(this.rng, this.spins[slot]);
      if (by !== null) this.pops.add(`+${pts}`, at.clone().add(v(0, 0.7, 0)), PLAYER_COLORS[by]!, 0.5);
      this.place.crowd?.clap();
    } else if (e.name === 'finish') { const a = this.athletes[slot]!; this.pops.add('+2', v(a.x, 2.3, a.z), PLAYER_COLORS[slot]!, 0.55); }
  }

  /** The four tops of this round. */
  private set(p: GasingView): void {
    const key = `${p.phase === 'point' || p.phase === 'over' ? p.round : `${p.round} ${p.phase === 'play' ? 'play' : 'pick'}`} ${p.tops.map((t) => t.kind)}`;
    const same = this.key !== '' && (p.phase === 'point' || p.phase === 'over');
    if (key === this.key || same) return;
    this.key = key;
    for (const t of this.tops.splice(0)) for (const g of [t.group, t.trail.group]) { this.root.remove(g); disposeTree(g); }
    this.tops.push(...p.tops.map((t) => new TopModel(PLAYER_COLORS[t.slot]!, t.kind)));
    this.root.add(...this.tops.flatMap((t) => [t.group, t.trail.group]));
  }

  protected draw(p: GasingView, real: number): void {
    const dt = p.slow ? real * SLOW : real;
    this.pops.update(real);
    this.fx.update(null, real);
    this.set(p);
    this.waved += dt;
    this.wave.visible = this.waved < 0.45;
    this.wave.scale.setScalar(0.1 + this.wide * smooth(this.waved / 0.45));
    this.wave.material.opacity = 1 - this.waved / 0.45;
    this.orbs.forEach((o, i) => {
      const b = p.phase === 'play' ? p.orbs[i] : undefined;
      o.visible = b !== undefined && b.t >= 0;
      if (!b) return;
      o.position.set(b.x, bowl(Math.hypot(b.x, b.z)) + 0.16 + 0.04 * Math.sin(this.time * 4), b.z);
      o.scale.setScalar(smooth(b.t / 0.4) * (b.t > 7.5 && Math.sin(b.t * 20) > 0 ? 0.6 : 1));
      o.material.color.set(b.kind === 'spin' ? '#5ad1ff' : '#ff8a3a');
      o.material.emissive.set(b.kind === 'spin' ? '#2aa0ff' : '#ff5a10');
    });
    for (const t of p.tops) { this.one(p, t, dt); if (t.out === null) this.spins[t.slot] = t.spin; }
    this.look(p, real);
  }

  private one(p: GasingView, t: TopView, dt: number): void {
    const [a, top, cord] = [this.athletes[t.slot]!, this.tops[t.slot]!, this.cords[t.slot]!];
    cord.mesh.visible = false;
    const over = p.phase === 'over';
    const waits = t.thrown === null;
    const winds = p.phase === 'play' && p.t < G.wind;
    a.ready = waits && !over ? WINDS : WATCH;
    a.mark.visible = this.seat === t.slot && !over;
    const spins = !waits && t.out === null && !over;
    const [c, s, w] = [Math.cos(a.turn), Math.sin(a.turn), this.time * (9 + t.slot)];
    const side = spins ? t.tx * c - t.tz * s : 0;
    const on = t.dash > 0 ? 1 : 0;
    a.show(p.bodies[t.slot]!, dt, {
      at: over ? null : waits ? v(0, 0.1, 0) : top.group.position, calm: 0.2,
      add: winds ? { rx: Math.cos(w) * 0.1, ry: Math.sin(w) * 0.035, rz: Math.sin(w) * 0.09 } : spins ? { ctilt: -side * 0.24, ntilt: -side * 0.18, hx: side * 0.06, cbend: on * 0.14, open: on ? 0.7 : 0.1, brow: t.spin < 0.25 ? 0.8 : 0 } : {},
    });
    if (over) return top.still();
    const [L, R] = [a.hand('L'), a.hand('R')];
    if (waits) {
      top.held(p.phase === 'play' && !winds ? R.clone().add(v(0, -0.14, 0)) : L.clone().add(v(0, 0.02, 0)));
      if (winds) cord.put(R, L.clone().add(v(0, 0.12, 0)));
      return;
    }
    const u = Math.max(0, (p.t - t.thrown!) / G.air);
    if (u >= 1) return top.play(t, p.t, dt);
    const at = top.from.clone().lerp(v(t.x, 0, t.z), u);
    at.y = top.from.y * (1 - u * u) + bowl(Math.hypot(t.x, t.z)) * u * u + 0.3 * Math.sin(Math.PI * u);
    top.fly(at, t.spin * smooth(u * 2), dt);
    if (u < 0.75) cord.put(R, at.clone().add(v(0, 0.2, 0)));
  }

  /** What the picture is about: where the tops are, and one's own most of all. */
  private look(p: GasingView, dt: number): void {
    const alive = p.tops.filter((t) => t.thrown !== null && t.out === null && p.t > t.thrown + G.air);
    const f = v(0, 0, 0);
    for (const t of alive) f.add(v(t.x, 0, t.z).divideScalar(alive.length));
    const me = this.seat === null ? undefined : alive.find((t) => t.slot === this.seat);
    if (me) f.lerp(v(me.x, 0, me.z), 0.45);
    this.focus.lerp(f, Math.min(1, dt * 3));
  }

  override camera(view: unknown, dt: number): CameraPose {
    const all = (view as GasingView).rings.filter((q) => this.seat === null || q.slot === this.seat);
    // All throw in one place, so one ring is enough for that.
    const rings = all.filter((r, i) => r.way !== 'down' || all.findIndex((q) => q.way === 'down') === i);
    this.cues.forEach((c, i) => { const r = rings[i]; c.show(r?.at ?? null, r?.in, r?.way, r?.way === 'up' ? 0.3 : 0.5, 1, r?.word); });
    return super.camera(view, dt, { side: 0, camera: 'broadcast' });
  }
  protected aim(p: GasingView): Aim {
    if (p.phase === 'over') return { pos: v3(0.5, 1.6, 7.3), look: v3(0.5, 1.05, 2.6), fov: 42, rate: 2.6 };
    const picks = p.phase === 'top' || p.phase === 'charm';
    const first = Math.min(...p.tops.map((t) => t.thrown ?? 1e3));
    const k = picks ? 0 : smooth((p.t - first - 0.1) / 1.1);
    const near = picks ? 1 : 0;
    const tight = p.slow ? 0.5 : 0;
    const f = this.focus;
    return {
      pos: v3(-0.35 * near + f.x * 0.25 * k, 1.65 + 1.95 * k - tight * 0.7, 3.7 + 0.15 * k - near * 1.4 + f.z * 0.2 * k - tight * 0.7),
      look: v3(-0.2 * near + f.x * 0.45 * k, 1.05 - 0.92 * k, -1.7 + 1.45 * k + f.z * 0.4 * k), fov: 42 + 2 * k, rate: 3.4,
    };
  }
}
export const createGasingScene = (): GasingScene => new GasingScene();
