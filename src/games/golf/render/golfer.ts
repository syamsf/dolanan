import { CylinderGeometry, Group, Matrix4, Mesh, SphereGeometry, Vector3 } from 'three';
import { clamp } from '../../../core/render/ease.ts';
import { matte } from '../../../core/render/kit.ts';
import { Athlete, mk, type Clip, type Grab } from '../../../core/render/person/athlete.ts';
import { CLUB, CLUBS, type Club } from '../rules.ts';
import type { Spot } from '../course.ts';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
type T3 = readonly [number, number, number]; 
interface Key { p: number; /** the hands */ g: T3; /** from the hands to the head of the club */ d: T3 }
/** As the golfer sees it, with the ball ahead of them and the hole to their left, m. */
const KEYS: readonly Key[] = [
  { p: -1, g: [0.3, 1.46, 0.02], d: [-0.72, 0.2, 0.62] }, { p: -0.75, g: [0.42, 1.26, -0.12], d: [-0.12, 0.92, 0.36] }, { p: -0.5, g: [0.42, 1.0, -0.26], d: [0.42, 0.88, 0.04] }, { p: -0.25, g: [0.25, 0.8, -0.34], d: [0.92, 0.02, -0.26] }, { p: 0, g: [0, 0, 0], d: [0, 0, 0] },
  { p: 0.25, g: [-0.26, 0.82, -0.34], d: [-0.92, -0.02, -0.26] }, { p: 0.5, g: [-0.42, 1.06, -0.24], d: [-0.4, 0.88, 0.06] }, { p: 0.75, g: [-0.38, 1.32, -0.12], d: [0.2, 0.86, 0.44] }, { p: 1, g: [-0.26, 1.44, 0], d: [0.72, 0.06, 0.66] } ];
const body = (hyaw: number, cyaw: number, o: Partial<Record<string, number>> = {}) => ({ hy: -0.08, hyaw, cyaw, hbend: 0.24, cbend: 0.42, nbend: -0.1, rg: 0.95, lg: 0.95, focus: 0.75, smile: 0.1, rex: 0.5, rey: -0.8, rez: 0.3, lex: -0.5, ley: -0.8, lez: 0.3, ...o });
export const SWING: Clip = { stance: { R: [0.2, 0], L: [-0.2, 0] }, keys: [
  [-1.4, mk(body(-0.62, -1.35, { hx: 0.05, cbend: 0.34, ctilt: 0.1, Lh: 0.25, lex: -0.2, ley: -0.6, rex: 0.9, rey: -0.7 }), [0.3, 1.46, 0.02], [0.28, 1.5, 0])], [-1, mk(body(-0.62, -1.35, { hx: 0.05, cbend: 0.34, ctilt: 0.1, Lh: 0.25, lex: -0.2, ley: -0.6, rex: 0.9, rey: -0.7 }), [0.3, 1.46, 0.02], [0.28, 1.5, 0])], [-0.5, mk(body(-0.32, -0.8, { hx: 0.04, rex: 0.8 }), [0.42, 1, -0.26], [0.4, 1.04, -0.26])],
  [0, mk(body(0.08, 0, { hx: -0.02 }), [0.02, 0.74, -0.32], [-0.02, 0.8, -0.3])], [0.25, mk(body(0.5, 0.4, { hx: -0.07, Rh: 0.25 }), [-0.24, 0.8, -0.34], [-0.28, 0.84, -0.34])], [0.6, mk(body(1.0, 1.05, { hx: -0.1, hbend: 0.1, cbend: 0.16, nbend: 0, hy: -0.03, Rh: 0.7, lex: -0.8, ley: -0.5 }), [-0.42, 1.16, -0.2], [-0.44, 1.12, -0.2])],
  [1, mk(body(1.2, 1.4, { hx: -0.12, hbend: 0, cbend: 0.02, nbend: 0, hy: 0, Rh: 0.95, focus: 0.3, smile: 0.3, lex: -0.9, ley: -0.4, rex: 0.3 }), [-0.26, 1.44, 0], [-0.3, 1.42, 0])], [1.4, mk(body(1.2, 1.4, { hx: -0.12, hbend: 0, cbend: 0.02, nbend: 0, hy: 0, Rh: 0.95, focus: 0.3, smile: 0.3, lex: -0.9, ley: -0.4, rex: 0.3 }), [-0.26, 1.44, 0], [-0.3, 1.42, 0])] ] };
const RESTS = mk({ hy: -0.02, rg: 0.9, lg: 0.35, smile: 0.4, rex: 0.9, rey: -0.6 }, [0.32, 0.9, -0.2], [-0.26, 0.88, -0.1]);
const at3 = (a: T3): Vector3 => new Vector3(...a);
function makeClub(k: Club): Group {
  const g = new Group(), l = CLUB[k].long, rod = (a: number, b: number, r: number, r2: number, c: string, s: number): Mesh => { const o = new Mesh(new CylinderGeometry(r2, r, b - a, 12).translate(0, -(a + b) / 2, 0), matte(c, s)); o.castShadow = true; return o; }; g.add(rod(-0.05, 0.22, 0.0145, 0.0165, '#22262f', 0.9), rod(0.22, l - 0.02, 0.0065, 0.009, '#d6dce4', 0.25));
  const head = new Mesh(new SphereGeometry(1, 24, 16), matte(k === 'wood' ? '#c8420e' : '#c4ccd6', 0.25)); head.castShadow = true; if (k === 'wood') { head.scale.set(0.05, 0.032, 0.062); head.position.set(0.012, -l + 0.022, -0.03); } else if (k === 'putter') { head.scale.set(0.014, 0.018, 0.066); head.position.set(0, -l + 0.014, -0.012); } else { head.scale.set(0.011, 0.034 + (k === 'wedge' ? 0.008 : 0), 0.044); head.position.set(0, -l + 0.026, -0.03); head.rotation.z = k === 'wedge' ? 0.7 : 0.4; } g.add(head); return g;
}

/** A golfer: the club leads, both hands are on it, and the body turns with it. `p`: where the swing is, -1 all the way back, 0 at the ball, 1 the finish. */
export class Golfer {
  readonly group = new Group();
  readonly who: Athlete;
  private readonly clubs = new Map<Club, Group>();
  private at = { x: 1e9, z: 0, turn: 0 };

  constructor(readonly slot: number, color: string) {
    this.who = new Athlete(slot, color, RESTS, { swing: SWING });
    for (const c of CLUBS) {
      const g = makeClub(c);
      g.visible = false;
      this.clubs.set(c, g);
      this.group.add(g);
    }
    this.group.add(this.who.group);
  }
  cut(): void { this.at.x = 1e9; }

  /** From the feet to the ball, m. */
  private ahead(club: Club): number { return 0.3 + 0.535 * CLUB[club].long * (club === 'putter' ? 0.6 : 1); }
  private grip(p: number, club: Club): { g: Vector3; d: Vector3 } {
    const l = CLUB[club].long;
    const d0 = (club === 'putter' ? v(0, -0.95, -0.31) : v(0, -0.845, -0.535)).normalize();
    const zero = { g: v(0, 0.02, -this.ahead(club)).addScaledVector(d0, -l).divideScalar(this.who.tall), d: d0 };
    if (club === 'putter') {
      // Small swings stay an arc round the shoulders: the putter hardly leaves the grass.
      const s = Math.sin(p * 1.5);
      return { g: zero.g.clone().add(v(-p * 0.62, Math.abs(p) * 0.06, 0)), d: v(-s, -Math.cos(s) * 0.95, -0.31).normalize() };
    }
    const of = (n: number): { g: Vector3; d: Vector3 } => { const k = KEYS[clamp(n, 0, KEYS.length - 1)]!; return k.p === 0 ? zero : { g: at3(k.g), d: at3(k.d).normalize() }; };
    let i = 0;
    while (i < KEYS.length - 2 && p > KEYS[i + 1]!.p) i++;
    const k = clamp((p - KEYS[i]!.p) / (KEYS[i + 1]!.p - KEYS[i]!.p), 0, 1);
    const [a, b, c, e] = [of(i - 1), of(i), of(i + 1), of(i + 2)];
    const smooth = (w: 'g' | 'd'): Vector3 => {
      const [k2, k3] = [k * k, k ** 3];
      return v(0, 0, 0).addScaledVector(a[w], -0.5 * k3 + k2 - 0.5 * k).addScaledVector(b[w], 1.5 * k3 - 2.5 * k2 + 1).addScaledVector(c[w], -1.5 * k3 + 2 * k2 + 0.5 * k).addScaledVector(e[w], 0.5 * k3 - 0.5 * k2);
    };
    return { g: smooth('g'), d: smooth('d').normalize() };
  }

  /** At the ball, which lay at `from`, for a stroke that way (0 is along -z, + to the right), or where they `stand` and look; `ground`: how high the land is there; `look`: what they watch. */
  show(o: { from: Spot; turn: number; club: Club; p: number; stand: { x: number; z: number; to: Spot } | null; mood: 'glad' | 'sorry' | null }, dt: number, ground: (x: number, z: number) => number, look: Vector3 | null): void {
    const w = this.who;
    const { club, stand } = o;
    const [c, s] = [Math.cos(o.turn), Math.sin(o.turn)];
    const f = this.ahead(club);
    const feet = stand ? { x: stand.x, z: stand.z, turn: Math.atan2(stand.x - stand.to.x, stand.z - stand.to.z) } : { x: o.from.x - c * f - s * 0.02, z: o.from.z - s * f + c * 0.02, turn: Math.atan2(-c, -s) };
    if (Math.hypot(feet.x - this.at.x, feet.z - this.at.z) > 0.6) w.reset();
    this.at = feet;
    const high = ground(feet.x, feet.z);
    const way = (d: Vector3): Vector3 => w.world(d).sub(w.world(v(0, 0, 0))).normalize();
    const puppet = { slot: this.slot, x: feet.x, z: feet.z, turn: feet.turn, gx: feet.x, gz: feet.z, soon: null, clip: stand ? null : 'swing', u: stand ? 0 : o.p, held: true, air: 0, mood: stand ? o.mood : null };
    w.turn = feet.turn;
    w.stride.root = { x: feet.x, y: 0, z: feet.z };
    const { g, d } = stand ? { g: v(0.31, (CLUB[club].long + 0.02) / w.tall, -0.23), d: v(0.02, -1, -0.02).normalize() } : this.grip(o.p, club);
    const [G, D] = [w.world(g), way(d)];
    const loose = stand !== null && o.mood === 'glad';
    const hold = (along: number): Grab => ({ at: G.clone().addScaledVector(D, along), thumb: D.clone(), k: 1 });
    w.ready = stand ? RESTS : SWING.keys[3]![1];
    w.show(puppet, dt, {
      at: look ? look.clone().setY(look.y - high) : null, calm: stand ? 0.5 : 0.02,
      holds: stand ? { R: { at: G.clone().addScaledVector(D, 0.06), thumb: D.clone().negate(), k: loose ? 0 : 1 } } : { R: hold(0.115), L: hold(0.03) },
    });
    for (const [n, m] of this.clubs) {
      m.visible = n === club;
      if (n !== club) continue;
      if (loose) {
        m.position.copy(w.hand('R'));
        m.quaternion.setFromUnitVectors(v(0, -1, 0), v(0.25, 0.95, 0.1).normalize());
        continue;
      }
      m.position.copy(G);
      const y = D.clone().negate();
      const face = way(v(-1, 0, 0));
      const x = face.addScaledVector(y, -face.dot(y)).normalize().negate();
      m.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
    }
    this.group.position.y = high;
  }
}
