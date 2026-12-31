import { BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial, LineDashedMaterial, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Plane, Quaternion, RingGeometry, SphereGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { clamp, ease, mix, smooth } from '../../../core/render/ease.ts';
import { canvasTexture } from '../../../core/render/kit.ts';
import { Athlete } from '../../../core/render/person/athlete.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { createRng } from '../../../core/rng.ts';
import { Puppet } from '../../../core/stage/puppet.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { v3 } from '../../../core/vec.ts';
import { after, HOLES, meets, wayOf, type Ball } from '../sim.ts';
import type { BallView, PoolView } from '../match.ts';
import { T, TIMES } from '../rules.ts';
import { Cueing, stanceFor, WAITS, type Stance } from './cueing.ts';
import { room, ROOM_SKY } from './place.ts';
import { poolTable } from './table.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const loudness = (e: GameEvent): number => (e.type === 'fx' && e.data ? (e.data as { k?: number }).k ?? 1 : 1);
const SOUNDS: Readonly<Record<string, (k: number) => SoundCue>> = {
  cue: (k) => ({ own: (d) => { d.tone(900, 500, 0.06, 0.4 * k, 0, 'triangle'); d.noise(0.03, 1800, 0.4 * k); } }),
  click: (k) => ({ own: (d) => { d.tone(2300, 2150, 0.05, 0.42 * k, 0, 'triangle'); d.noise(0.02, 4600, 0.5 * k, 1.5); } }),
  cushion: (k) => ({ own: (d) => d.tone(170, 110, 0.1, 0.5 * k) }),
  pot: () => ({ own: (d) => { d.tone(330, 120, 0.2, 0.5); d.noise(0.25, 380, 0.4, 0.8, 0.08); } }),
  burst: () => ({ own: (d) => { d.tone(150, 40, 0.4, 0.7); d.noise(0.4, 900, 0.7, 0.6, 0, 200); } }),
  tick: () => ({ own: (d) => d.tone(1250, 1100, 0.03, 0.12, 0, 'triangle') }),
  got: () => ({ own: (d) => { d.tone(660, 660, 0.09, 0.2, 0, 'triangle'); d.tone(990, 990, 0.16, 0.22, 0.09, 'triangle'); } }),
  tense: () => 'tense',
};

/** One of the two: where they stand, for which shot, and their cue. */
interface Player { body: Athlete; puppet: Puppet; cue: Cueing; spot: { x: number; z: number }; turn: number; stance: Stance | null; key: string; side: number }

class PoolScene extends StageScene<PoolView> {
  readonly sky = ROOM_SKY;
  /** Everyone sees one picture, and whoever's turn it is looks along their cue. */
  override readonly sides = undefined;
  readonly balls: Mesh<SphereGeometry, MeshPhysicalMaterial>[] = [];
  readonly players: readonly [Player, Player];
  private readonly rims: ReturnType<typeof poolTable>['rims'];
  private readonly line = this.stroke(new LineDashedMaterial({ color: '#ffffff', dashSize: 0.035, gapSize: 0.025, transparent: true, opacity: 0.95 }), 2);
  private readonly next = this.stroke(new LineBasicMaterial({ color: '#ffd21f' }), 3);
  private readonly after = this.stroke(new LineDashedMaterial({ color: '#ffffff', dashSize: 0.02, gapSize: 0.02, transparent: true, opacity: 0.7 }), 14);
  private readonly ghost = new Mesh(new RingGeometry(T.r * 0.82, T.r, 36).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
  private readonly mine = Array.from({ length: 7 }, () => new Mesh(new RingGeometry(T.r * 1.3, T.r * 1.55, 32).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false })));
  private readonly boom = new Mesh(new SphereGeometry(1, 24, 16), new MeshBasicMaterial({ color: '#ffb02e', transparent: true, depthWrite: false }));
  /** Who sits before this screen: the only one there, or null when both do, or none. */
  private seat: 0 | 1 | null = null;
  private pulled = 0;

  constructor() {
    super(room());
    const table = poolTable();
    this.rims = table.rims;
    const player = (t: 0 | 1): Player => ({ body: new Athlete(t * 2, TEAM_COLORS[t], WAITS, {}, t ? -Math.PI / 2 : Math.PI / 2), puppet: new Puppet(t * 2, {}).put(t ? -1.95 : 1.95, t ? -1.2 : 0.9, t ? -Math.PI / 2 : Math.PI / 2), cue: null!, spot: { x: 0, z: T.z / 2 }, turn: 0, stance: null, key: '', side: t ? -1 : 1 });
    this.players = [player(0), player(1)];
    this.players.forEach((p, t) => { p.cue = new Cueing(p.body, t ? '#8a2b1c' : '#2456b8'); });
    this.boom.visible = false;
    this.root.add(table.group, this.line, this.next, this.after, this.ghost, ...this.mine, this.boom, ...this.players.flatMap((p) => [p.body.group, p.cue.cue, p.cue.rest]));
  }
  private stroke(m: LineBasicMaterial, n: number): Line<BufferGeometry, LineBasicMaterial> {
    const o = new Line(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3), 3)), m);
    o.frustumCulled = false;
    return o;
  }

  from(view: View): void { this.seat = view.camera === 'solo' ? view.side : null; }
  /** It is seen along their cue: a person's, whose turn it is, and who sits here. */
  private through(p: PoolView): boolean { return p.people[p.turn] && (this.seat === null || this.seat === p.turn); }

  override cut(): void {
    super.cut();
    this.pulled = 0;
    for (const p of this.players) {
      p.puppet.put(p.side * 1.95, p.side * 0.9, (p.side * Math.PI) / 2);
      p.body.reset();
      p.key = '';
      p.stance = null;
    }
  }
  override sound(e: GameEvent): SoundCue | null { return e.type === 'fx' ? SOUNDS[e.name]?.(loudness(e)) ?? null : null; }
  override onEvent(e: GameEvent): void {
    if (e.type === 'match') this.place.crowd?.cheer();
    if (e.type !== 'fx' || !e.pos) return;
    const at = v(e.pos.x, e.pos.y, e.pos.z);
    if (e.name === 'click' && loudness(e) > 0.6) this.sparks.burst(at, 4, 0.5, '#ffffff', 0.2);
    if (e.name === 'burst') this.sparks.burst(at, 40, 2, '#ff8a3a', 1);
    if (e.name === 'pot') {
      const { team } = e.data as { team: BallView['team'] };
      this.sparks.burst(at, 24, 1, team === null ? '#ffffff' : team === 8 ? '#ffd21f' : TEAM_COLORS[team], 0.9);
      if (team !== null) this.place.crowd?.clap();
    }
  }

  // ---- the balls

  private rack(all: readonly BallView[]): void {
    for (const b of this.balls) { b.removeFromParent(); b.geometry.dispose(); b.material.map?.dispose(); b.material.dispose(); }
    this.balls.length = 0;
    const no = [0, 0];
    const rng = createRng(6);
    for (const { team } of all) {
      const color = team === null ? '#fdfaf0' : team === 8 ? '#17191f' : TEAM_COLORS[team];
      const n = team === null || team === 8 ? 8 : ++no[team]! + (team ? 8 : 0);
      const map = canvasTexture(256, 128, (g) => {
        g.fillStyle = color;
        g.fillRect(0, 0, 256, 128);
        for (const x of [64, 192]) {
          g.fillStyle = team === null ? '#e0311f' : '#fff';
          g.beginPath();
          g.arc(x, 64, team === null ? 7 : 27, 0, 7);
          g.fill();
          if (team === null) continue;
          g.fillStyle = '#17191f';
          g.font = '900 38px Figtree, sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(n), x, 67);
        }
      });
      const o = new Mesh(new SphereGeometry(T.r, 32, 22), new MeshPhysicalMaterial({ ...(map ? { map } : { color }), roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 }));
      o.castShadow = true;
      o.rotation.set(rng() * 1.2 - 0.6, rng() * 6, rng() - 0.5);
      this.balls.push(o);
      this.root.add(o);
    }
  }
  private drawBalls(p: PoolView, dt: number): void {
    if (this.balls.length !== p.balls.length) this.rack(p.balls);
    p.balls.forEach((b, i) => {
      const o = this.balls[i]!;
      const w = Math.hypot(b.wx, b.wy, b.wz);
      if (w > 0.05 && b.in === null) o.quaternion.premultiply(new Quaternion().setFromAxisAngle(v(b.wx / w, b.wy / w, b.wz / w), w * dt));
      if (b.in === null) {
        o.visible = true;
        o.position.set(b.x, T.high + T.r, b.z);
      } else {
        const h = HOLES[b.hole]!;
        const k = clamp(b.in / 0.12, 0, 1);
        o.visible = b.in < 0.35;
        o.position.set(mix(b.x, h.x, k), T.high + T.r - b.in * b.in * 4, mix(b.z, h.z, k));
      }
      o.scale.setScalar(i === 0 && p.rules.heavy ? 1.12 : 1);
      const gone = p.rules.ghost != null && b.team === p.rules.ghost;
      if (o.material.transparent !== gone) { o.material.transparent = gone; o.material.needsUpdate = true; }
      o.material.opacity = gone ? 0.35 : 1;
    });
  }

  // ---- the two players

  private person(p: PoolView, t: 0 | 1, dt: number): void {
    const me = this.players[t];
    const { body: b, puppet, cue } = me;
    const c = p.balls[0]!;
    const mine = p.turn === t;
    const aims = p.phase === 'aim' || p.phase === 'strike';
    const first = mine && this.through(p) && (aims || (p.phase === 'roll' && p.since < 0.24));
    const on = mine && (aims || (p.phase === 'roll' && p.since < 0.55));
    const face = (a: number, k: number): void => { puppet.turn += Math.atan2(Math.sin(a - puppet.turn), Math.cos(a - puppet.turn)) * Math.min(1, dt * k); };
    const put = (x: number, z: number, turn: number): void => { puppet.put(x, z, turn); b.reset(); };
    let st: Stance | null = null;
    if (on) {
      puppet.feel(null);
      if (aims) {
        const key = `${first} ${c.x.toFixed(3)} ${c.z.toFixed(3)} ${p.stand.toFixed(3)}`;
        me.spot = { x: c.x, z: c.z };
        me.turn = p.shot.turn;
        if (key !== me.key) { me.key = key; me.stance = stanceFor(c, p.stand, b.tall, b.person.shoulders, first); }
      }
      st = me.stance;
      if (st) {
        if (first) put(st.x, st.z, st.face);
        else {
          if (p.since < 0.05 && p.phase === 'aim' && Math.hypot(puppet.x - st.x, puppet.z - st.z) > 1.2) put(st.x, st.z, st.face);
          else puppet.go(st.x, st.z);
          face(st.face, 9);
        }
        b.rest = { R: [0.17, 0.2], L: [-0.13, -0.15], yaw: -0.3 };
        if (puppet.speed < 0.7) b.ready = st.pose;
        else { b.ready = WAITS; st = null; }
      }
    } else {
      b.ready = WAITS;
      b.rest = null;
      if (mine && this.through(p) && p.phase === 'roll' && me.key !== 'up') {
        // Up again, and to where they see it all from.
        me.key = 'up';
        const s = stanceFor(me.spot, me.turn, b.tall, b.person.shoulders);
        const z = clamp(s.z, -1.1, 0.2);
        put(1.7, z, Math.atan2(1.7 - c.x, z - c.z));
      }
      if (p.phase === 'over') {
        puppet.go(t ? 0.65 : -0.65, T.z + 0.9);
        face(Math.PI, 6);
        puppet.feel(puppet.speed < 0.4 ? (p.won === t ? 'glad' : 'sorry') : null);
      } else {
        puppet.feel(null);
        if (!mine || p.phase === 'pick' || p.phase === 'roll') {
          const x = me.side * 1.95;
          const other = this.players[1 - t]!.stance;
          const inWay = Math.abs(puppet.x) < T.x + 0.4 && Math.sign(puppet.x) !== me.side;
          puppet.go(x, inWay ? Math.sign(puppet.z || 1) * (T.z + 0.75) : !mine && other && other.z > 0 ? -1.3 : 1.1);
        } else puppet.go(puppet.x, puppet.z);
        const at = puppet.view();
        face(puppet.speed > 0.8 ? Math.atan2(at.x - at.gx, at.z - at.gz) : Math.atan2(at.x - c.x, at.z - c.z), 7);
      }
    }
    puppet.step(dt);

    // Drawn back, and on through the ball.
    const far = st ? Math.min(0.26, st.b - 0.03) : 0;
    const { power } = p.shot;
    let back = far * power + (power === 0 ? 0.012 + 0.012 * Math.sin(this.time * 3) : 0);
    if (p.phase === 'strike') {
      const k = p.since / (p.whip ?? TIMES.strike);
      back = p.whip === null ? far * power * (1 - smooth(k)) : far * power * (k < 0.5 ? smooth(k * 2) : 1 - smooth(k * 2 - 1));
    } else if (p.phase === 'roll') back = -(0.05 + 0.1 * power) * smooth(p.since / 0.1);
    if (mine) this.pulled = mix(this.pulled, back, p.phase === 'aim' ? ease(20, dt) : 1);
    const away = mine && this.through(p) && p.phase === 'roll';
    const holds = cue.update(dt, st, me.spot, me.turn, mine ? this.pulled : 0, p.shot.side, p.shot.top, first || away);
    b.group.visible = !(away && !first && p.since < 0.6);
    cue.cue.visible = b.group.visible;
    const d = wayOf(me.turn);
    b.cut(first ? new Plane().setFromNormalAndCoplanarPoint(v(d.x, -1, d.z).normalize(), v(me.spot.x - d.x * 0.84, 1, me.spot.z - d.z * 0.84)) : null, 1.2);
    b.show(puppet.view(), dt, { at: p.phase === 'over' ? null : v(c.x, T.high, c.z), calm: on ? 0.04 : 0.6, holds });
  }

  // ---- what whoever aims is shown

  private lines(p: PoolView): void {
    const show = this.through(p) && (p.phase === 'aim' || p.phase === 'strike');
    const c = p.balls[0]!;
    const all = p.balls as readonly BallView[] as readonly Ball[];
    const m = show ? meets(all, p.shot.turn, c, (b) => b.id === 0 || (p.rules.ghost != null && b.team === p.rules.ghost)) : null;
    this.line.visible = this.ghost.visible = m !== null;
    this.next.visible = this.after.visible = !!m?.out;
    const y = T.high + 0.012;
    const set = (o: Line<BufferGeometry>, a: number[]): void => { (o.geometry.getAttribute('position') as Float32BufferAttribute).set(a).needsUpdate = true; o.computeLineDistances(); };
    if (m) {
      set(this.line, [c.x, y, c.z, m.x, y, m.z]);
      this.ghost.position.set(m.x, y, m.z);
    }
    if (m?.out && m.ball) {
      const { ball, out } = m;
      const not = (b: Ball): boolean => b.id === ball.id || b.id === 0;
      const far = p.used === 'sight';
      const e = meets(all, Math.atan2(out.x, -out.z), ball, not);
      const l = Math.hypot(e.x - ball.x, e.z - ball.z);
      const k = far ? 1 : Math.min(1, 0.42 / (l || 1));
      const end = { x: mix(ball.x, e.x, k), z: mix(ball.z, e.z, k) };
      let last = end;
      if (far && !e.ball) {
        const side = Math.abs(e.x) > T.x - T.r - 0.004;
        last = meets(all, Math.atan2(side ? -out.x : out.x, side ? -out.z : out.z), e, not);
      }
      set(this.next, [ball.x, y, ball.z, end.x, y, end.z, last.x, y, last.z]);
      this.next.material.color.set(p.goals.includes(ball.id) ? '#ffd21f' : '#e0311f');
      const w = after(c, m, out, p.shot);
      set(this.after, Array.from({ length: 14 }, (_, i) => [w[i * 2]!, y, w[i * 2 + 1]!]).flat());
    }
    const goals = (p.phase === 'aim' || p.phase === 'strike') && p.people[p.turn] ? p.goals : [];
    this.mine.forEach((o, i) => {
      const b = p.balls[goals[i] ?? -1];
      o.visible = b !== undefined;
      if (!b) return;
      o.position.set(b.x, T.high + 0.006, b.z);
      o.scale.setScalar(1 + 0.08 * Math.sin(this.time * 4));
    });
  }

  protected draw(p: PoolView, dt: number): void {
    this.drawBalls(p, dt);
    this.person(p, 0, dt);
    this.person(p, 1, dt);
    this.lines(p);
    const c = p.balls[0]!;
    this.fx.setTrail(p.used ? '#ffd21f' : '#ffffff');
    this.fx.update(p.phase === 'roll' && p.fast > 0.9 && c.in === null ? v(c.x, T.high + T.r, c.z) : null, dt);
    this.boom.visible = p.boom !== null && p.boom.age < 0.35;
    if (p.boom) {
      this.boom.position.set(p.boom.x, T.high + T.r, p.boom.z);
      this.boom.scale.setScalar(0.05 + 0.5 * smooth(p.boom.age / 0.35));
      this.boom.material.opacity = 0.7 * Math.max(0, 1 - p.boom.age / 0.35);
    }
    for (const o of this.rims) {
      o.visible = !!p.rules.big || !!p.rules.magnet;
      o.material.color.set(p.rules.magnet ? '#5ad1ff' : '#ffd21f');
    }
  }

  override camera(view: unknown, dt: number): CameraPose {
    // From one to the other there is no way in between that shows anything.
    const p = view as PoolView;
    const key = `${this.through(p) && (p.phase === 'aim' || p.phase === 'strike') ? p.turn : 'all'}`;
    if (key !== this.where && key !== 'all') super.cut();
    this.where = key;
    return super.camera(view, dt, { side: 0, camera: 'broadcast' });
  }
  private where = '';

  protected aim(p: PoolView): Aim {
    const c = p.balls[0]!;
    const d = wayOf(p.shot.turn);
    if (p.phase === 'over' && p.since > TIMES.over) return { pos: v3(0, 1.7, T.z + 4.1), look: v3(0, 1.1, T.z + 0.8), fov: 40, rate: 2.6 };
    const hero = p.phase === 'roll' && p.hero !== null ? p.balls[p.hero]! : null;
    if (hero) {
      const h = HOLES.reduce((a, b) => (Math.hypot(b.x - hero.x, b.z - hero.z) < Math.hypot(a.x - hero.x, a.z - hero.z) ? b : a));
      return { pos: v3(hero.x * 0.55 - Math.sign(h.x) * 0.25, T.high + 0.55, hero.z * 0.6 + 0.3), look: v3((hero.x + h.x) / 2, T.high, (hero.z + h.z) / 2), fov: 40, rate: 7 };
    }
    if (p.phase === 'pick') return { pos: v3(-0.5, 2.1, 3.3), look: v3(0.2, 0.85, 0.2), fov: 46, rate: 3 };
    if (p.phase === 'aim' || p.phase === 'strike') {
      if (this.through(p)) {
        const k = p.phase === 'aim' ? p.shot.power : 0;
        return { pos: v3(c.x - d.x * (1 + k * 0.16), T.high + 0.6 - k * 0.1, c.z - d.z * (1 + k * 0.16)), look: v3(c.x + d.x * 0.6, T.high - 0.03, c.z + d.z * 0.6), fov: 47 - k * 3, rate: 9 };
      }
      const s = wayOf(p.stand);
      return { pos: v3(clamp(c.x + s.z * 1.75 + s.x, -3, 3), 1.85, clamp(c.z - s.x * 1.75 + s.z, -3.2, 3.4)), look: v3(c.x - s.x * 0.35, 0.98, c.z - s.z * 0.35), fov: 46, rate: 3 };
    }
    return { pos: v3(0, 2.95, 2.35), look: v3(0, T.high, 0.08), fov: 44, rate: p.since < 0.4 ? 1.8 : 3.4 };
  }
}
export const createPoolScene = (): PoolScene => new PoolScene();
