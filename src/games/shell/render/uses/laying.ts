import { Mesh, Quaternion, Vector3, type BufferAttribute, type Object3D } from 'three';
import { clamp, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import { drape } from '../items12.ts';
import type { Thing } from '../loose.ts';
import { angleOf, freeSide, local, world, type Player } from '../seats.ts';
import { TOP, type Curl, type Hand, type Sitter } from '../sitter.ts';
import { wrap } from '../things.ts';
import { NEAR } from '../traps.ts';
import { basis, InHand, over, round, v3, type DrawnMove } from './use.ts';

const BIG = 1.25;
/** Flat on the table it is so large. */
const LAID = 1.05;
/** What the hand is round: the mirror's stem, or the width of the bundle. */
const R = { mirror: 0.008, cracker: 0.0135 } as const;
/** The bundle lies flat between the palm and the fingers. */
const PINCH: Curl = [0.7, 0.7, 0.1, 0];
/** From the middle of the mirror to where the hand has it, m. */
const STEM = 0.0665;
/** The cloth is so wide, and so deep, m; its middle is so high over what is under it, and so far that reaches. */
const CLOTH = { wide: 0.165, high: 0.024, far: 0.066 } as const;
/** So far into the movement the hand lets go of it, and the cloth is pulled over it. */
const LETS = { from: 0.04, over: 0.14 } as const;
const PULL = { from: 0.18, over: 0.8 } as const;

/** A mirror or a firecracker is laid down, the other hand pulls a cloth over it, and then it is carried to its place. What Dalang lays down is not to be seen. */
export class Laying extends InHand {
  readonly props = drape();
  private readonly cloth = this.props.children[0] as Mesh;
  /** As it lies when it is flat. */
  private readonly flat: Float32Array;

  constructor() {
    super('R', BIG);
    this.cloth.geometry = this.cloth.geometry.clone(); // this one hangs, and is pulled
    this.cloth.frustumCulled = false;
    this.cloth.name = 'pulled cloth';
    this.flat = (this.cloth.geometry.getAttribute('position').array as Float32Array).slice();
    this.props.visible = false;
  }

  override reset(): void {
    super.reset();
    this.props.visible = false;
  }

  /** To the left or to the right, seen from the seat: whoever sits across lays with the left hand, so that both do it on the same side of the picture. */
  private static way(w: Player): 1 | -1 { return w === 1 ? -1 : 1; }
  private static low(m: DrawnMove): number { return m.k >= 1 ? 1 : smooth(-m.along / 0.5); }
  private static pull(m: DrawnMove): number { return smooth((m.k - PULL.from) / PULL.over); }
  private static lets(m: DrawnMove): number { return smooth((m.k - LETS.from) / LETS.over); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    const [s, low, glass] = [Laying.way(w), Laying.low(m), m.part === 'mirror'];
    if (Laying.lets(m) >= 0.5) return over(this.side, v3(s * 0.2, TOP + 0.05, -0.4), [0.3, 0.3, 0.1, 0.1], 9);
    const up = v3(0, 1, 0).multiplyScalar(1 - low).add((glass ? v3(-s * 0.95, 0.05, -0.32) : v3(-s, 0, 0)).multiplyScalar(low)).normalize();
    const ahead = v3(-s * 0.45, 0.05, -0.9).multiplyScalar(1 - low).add((glass ? v3(s * 0.32, -0.12, -0.95) : v3(0, -0.1, -1)).multiplyScalar(low));
    const on = NEAR.clone().add(glass ? v3(s * STEM * LAID, 0.036, 0.012) : v3(0, 0.034, 0));
    const hand = round(w, a, this.side, v3(s * 0.09, 1.04, -0.44).lerp(on, low), up, glass ? R.mirror : R.cracker, 22, ahead.addScaledVector(up, -ahead.dot(up)));
    return glass ? hand : { ...hand, curl: PINCH };
  }

  protected hold(w: Player, a: Sitter, o: Object3D, m: DrawnMove): void {
    const s = Laying.way(w);
    const [p, f] = [a.palm(this.side), wrap(m.part === 'mirror' ? R.mirror : R.cracker)];
    const at = p.at.clone().addScaledVector(p.out, f.out).addScaledVector(p.fingers, f.on);
    const y = p.out.clone().negate();
    const glass = m.part === 'mirror';
    if (glass) { // its glass to whoever holds it, until it is laid down
      y.applyAxisAngle(p.up, (1 - Laying.low(m)) * s * -2.1);
      const z = p.up.clone().negate();
      o.quaternion.copy(basis(y.clone().cross(z), y, z));
      o.position.copy(at).addScaledVector(p.up, STEM * o.scale.y).addScaledVector(y, -0.007 * o.scale.y);
    } else {
      const x = p.up.clone();
      o.quaternion.copy(basis(x, y, x.clone().cross(y)));
      o.position.copy(at).addScaledVector(p.fingers, -0.004).addScaledVector(y, -0.008 * o.scale.y);
    }
    const lies = Laying.lets(m);
    if (lies === 0) return;
    o.position.lerp(world(w, NEAR), lies);
    o.quaternion.slerp(new Quaternion().setFromAxisAngle(v3(0, 1, 0), angleOf(w) + (glass ? (-s * Math.PI) / 2 : 0)), lies);
    o.scale.setScalar(BIG + (LAID - BIG) * lies);
  }

  override goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    this.side = Laying.way(w) < 0 ? 'L' : 'R';
    super.goals(w, a, thing, m, dt);
    const [other, s, low, pull] = [this.side === 'L' ? 'R' as const : 'L' as const, Laying.way(w), Laying.low(m), Laying.pull(m)];
    if (m.k >= 1) { // under the hand on that side it goes to its place
      const [S, x] = freeSide(w) > 0 ? ['R', -0.15] as const : ['L', 0.15] as const;
      a.goal[S] = over(S, local(w, m.traps.at(w, 'cloth').clone()).add(v3(0, 0.05, 0.035)), [0.5, 0.3, 0.1, 0.1], this.over < 0.15 ? 26 : 60, v3(x, -0.35, -1));
      return;
    }
    const from = NEAR.clone().add(v3(-s * 0.05, 0.045, 0));
    const at = pull > 0 ? from.lerp(NEAR.clone().add(v3(s * 0.082, 0.012, 0)), pull).add(v3(0, Math.sin(pull * Math.PI) * 0.06, 0)) : v3(-s * 0.21, 0.95, -0.4).lerp(from, low);
    const thumb = v3(s, 0.05, -0.15).normalize();
    const ahead = v3(s * 0.35, -0.35, -1).normalize();
    const palm = thumb.clone().cross(ahead).multiplyScalar(-s);
    a.goal[other] = { at: at.addScaledVector(ahead, -0.034).addScaledVector(palm, -0.012).add(v3(0, 0.012, 0)), thumb, fingers: ahead, grip: 0.5, curl: [0.75, 0.6, 0.6, 0.3], rate: 20, elbow: v3(-s * 0.8, -0.4, 0.4) };
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    thing.o.visible = m.k < 1; // from now on it is under the cloth beside the gun: see traps.ts
    this.props.visible = this.up > 0 && m.k < 1;
    if (this.props.visible) this.hang(w, a, m);
  }

  /** The cloth: by one corner in the hand, its other end on the table, and at last over the thing. */
  private hang(w: Player, a: Sitter, m: DrawnMove): void {
    const [s, low, pull] = [Laying.way(w), Laying.low(m), Laying.pull(m)];
    const on = smooth((m.k - 0.06) / 0.12) * low;
    const p = a.palm(this.side === 'L' ? 'R' : 'L');
    const held = local(w, p.at.clone().addScaledVector(p.fingers, 0.036).addScaledVector(p.out, 0.014));
    const tail = held.clone().add(v3(-s * 0.02 + Math.sin(this.t * 5) * 0.006, -0.13, 0.012));
    tail.y = Math.max(TOP + 0.004, tail.y);
    tail.lerp(NEAR.clone().add(v3(-s * 0.083, 0.003, 0)), on);
    const broad = v3(s * 0.8 * (1 - on), 0, -s * 0.6 * (1 - on) + on).normalize();
    const loose = clamp(1 - held.distanceTo(tail) / CLOTH.wide, 0, 1);
    const at = this.cloth.geometry.getAttribute('position') as BufferAttribute;
    const v = new Vector3();
    for (let i = 0; i < at.count; i++) {
      const [x, z] = [this.flat[i * 3]!, this.flat[i * 3 + 2]!];
      const u = clamp(0.5 - (s * x) / CLOTH.wide, 0, 1);
      const gather = 1 - 0.62 * (1 - pull) * (1 - Math.min(1, u * 2.2));
      v.lerpVectors(held, tail, u);
      v.y -= 0.08 * u * (1 - u) * (1 - pull);
      v.addScaledVector(broad, z * gather);
      v.y += loose * 0.016 * Math.sin(u * 19) * (1 - pull) + 0.004 * Math.sin(z * 190 + u * 4) * (1 - pull * 0.6);
      const [dx, dz] = [v.x - NEAR.x, v.z - NEAR.z];
      const d = Math.hypot(dx * 0.85, dz) / CLOTH.far;
      const bump = TOP + 0.003 + CLOTH.high * Math.max(0, 1 - d ** 3) + 0.0035 * Math.max(0, Math.sin(Math.atan2(dz, dx) * 7)) * Math.min(1, d);
      if (on > 0.2) v.y = Math.max(v.y, bump);
      if (pull > 0.85) v.y += ((bump - v.y) * (pull - 0.85)) / 0.15;
      const q = world(w, v);
      at.setXYZ(i, q.x, q.y, q.z);
    }
    at.needsUpdate = true;
    this.cloth.geometry.computeVertexNormals();
  }

  /** Put back it is seen again; used it lies under its cloth, and nothing is thrown away. */
  leave({ o }: Thing, used: boolean): void {
    o.visible = !used;
    this.props.visible = false;
  }
}
