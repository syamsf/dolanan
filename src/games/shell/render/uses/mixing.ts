import { Quaternion, Vector3, type Group, type Object3D } from 'three';
import { clamp, mix, smooth } from '../../../../core/render/ease.ts';
import { FALLS, pushes, UNDER, type ShellView } from '../../match.ts';
import { HOLDS } from '../../rules.ts';
import type { Air } from '../air.ts';
import type { Lie } from '../held.ts';
import { lid } from '../items12.ts';
import type { Thing } from '../loose.ts';
import { isFirst, local, seen, turned, world, type Player } from '../seats.ts';
import { TOP, type Hand, type Sitter } from '../sitter.ts';
import { group, shell } from '../things.ts';
import { between, InHand, laid, onGun, over, putRound, round, v3, type DrawnMove } from './use.ts';

const BIG = 1.2;
/** How thick the glass is where a hand has it, at that y, and how high it is. */
const GLASS = { r: 0.046, y: 0.05, high: 0.108, rim: 0.109 } as const;
/** Where it stands while the shells go back into the gun, seen from the seat. */
export const JAR = new Vector3(-0.2, TOP, -0.47);
const LID = new Vector3(-0.34, TOP + 0.022, -0.4);
/** The slide goes back for each shell that falls out, s; and that is in the glass after so long. */
const SLIDE = 0.13;
const FALL = 0.24;
/** The gun goes back so long after the last one began to fall, s. */
const LEAVES = 0.1;
/** The lid is on after so long, s, and then the hand goes to the side of the glass. */
const SHUT = { hand: 0.32, from: 0.24, sec: 0.14, round: 0.26 } as const;
/** Once it is mixed it is down so soon, s, and the lid is off. */
const DOWN = { from: 0.2, sec: 0.24 } as const;
const OFF = { from: 0.18, sec: 0.36 } as const;
/** A shell in the glass is so much smaller. */
const SMALL = 0.75;

/** From then on the gun is not needed any more until the shells go in again, s after it was picked. */
export const emptied = (shells: number): number => UNDER + shells * FALLS + LEAVES;

/** A hand round the glass, the thumb along it: bent in it would go through. */
const about = (...of: Parameters<typeof round>): Hand => ({ ...round(...of), curl: [1.2, 0.4, -0.12, -0.05] });

/** Where shell `n` stands in the glass. */
function stands(n: number): Vector3 {
  const a = n * 2.05;
  return n % 8 < 5 ? v3(Math.cos(a) * 0.0205, 0.036 + Math.floor(n / 8) * 0.03, Math.sin(a) * 0.0205) : v3(Math.cos(a) * 0.012, 0.066, Math.sin(a) * 0.012);
}

/** All shells fall out of the gun into a glass, are shaken under a lid, and go back in one by one: see loading.ts. */
export class Mixing extends InHand {
  private readonly lid = lid();
  private readonly shells: Group[] = Array.from({ length: HOLDS }, () => shell('dark'));
  readonly props = group(this.lid, ...this.shells);
  private many = 0;

  constructor() {
    super('R', BIG);
    this.lid.name = 'lid';
    this.lid.scale.setScalar(BIG);
    for (const o of this.shells) o.name = 'in the glass';
    this.reset();
  }

  override reset(): void {
    super.reset();
    this.many = 0;
    for (const o of this.props.children) o.visible = false;
  }

  lie(w: Player): Lie { return laid(w, { at: v3(0.09, TOP + 0.4, -0.54), yaw: 0.95, roll: 0.85 }); }

  back({ age, k }: NonNullable<ShellView['move']>, shells: number): number {
    const n = Math.floor((age - UNDER) / FALLS);
    const into = age - UNDER - n * FALLS;
    return k < 1 && n >= 0 && n < shells && into < SLIDE ? Math.sin((into / SLIDE) * Math.PI) : 0;
  }

  /** How long it is shaken, s; below 0 the gun is still over it. */
  private shaken(m: DrawnMove): number { return m.age - emptied(this.many); }

  protected use(w: Player, a: Sitter, m: DrawnMove): Hand {
    a.still = true;
    a.lean = isFirst(w) ? -0.12 : -0.05;
    const up = v3(0, 1, 0);
    if (m.k >= 1) return about(w, a, 'R', JAR.clone().add(v3(0, GLASS.y * BIG, 0)), up, GLASS.r, 15, v3(-0.85, 0, -0.5));
    const beat = clamp(m.along, -1.2, 1.2);
    const shake = smooth(this.shaken(m) / 0.25);
    const tilt = v3(beat * 0.14, 1, 0.12).normalize();
    const shaking = about(w, a, 'R', v3(0.02, 1.08 + beat * 0.065, -0.5), tilt, GLASS.r, 40, v3(-0.5, 0, -0.85), v3(0.8, -0.7, 0.3));
    if (shake >= 1) return shaking;
    // Under the opening of the gun, where that is now.
    const gate = onGun(w, m, v3(0, -0.034, 0.02));
    const way = seen(w, v3(0, -1, 0).applyQuaternion(m.gun.root.quaternion)).setY(0);
    const under = v3(gate.x, gate.y - 0.05 - GLASS.high * BIG * 0.55, gate.z).addScaledVector(way, 0.05);
    const hand = about(w, a, 'R', v3(0.16, 1, -0.42).lerp(under, shake > 0 ? 1 : smooth(m.hold.k * 2 - 0.8)), up, GLASS.r, 16, v3(-0.75, 0, -0.65), v3(0.25, -1, 0.2));
    return shake > 0 ? { ...between(hand, shaking, shake), rate: 40 } : hand;
  }

  protected override grab(w: Player, a: Sitter, at: Vector3): Hand { return about(w, a, 'R', at.add(v3(0, GLASS.y * BIG, 0)), v3(0, 1, 0), GLASS.r, 16, v3(-0.75, 0, -0.65)); }
  protected hold(_w: Player, a: Sitter, o: Object3D): void { putRound(a, 'R', o, GLASS.r, GLASS.y); }

  override goals(w: Player, a: Sitter, thing: Thing, m: DrawnMove, dt: number): void {
    if (m.k < 1) this.many = m.shells;
    const [right, left] = [a.goal.R, a.goal.L];
    super.goals(w, a, thing, m, dt);
    if (this.over > DOWN.from + DOWN.sec) a.goal.R = right; // it stands there, and the gun wants this hand
    const t = this.shaken(m);
    if (t < 0) return;
    a.goal.L = left;
    const top = local(w, thing.o.localToWorld(v3(0, GLASS.rim, 0))).add(v3(-0.02, 0.046, 0.04));
    if (m.k >= 1) {
      const k = smooth((this.over - OFF.from) / OFF.sec);
      if (this.over < OFF.from + OFF.sec + 0.06) a.goal.L = over('L', top.lerp(LID.clone().add(v3(0, 0.035, 0.03)), k).add(v3(0, 0.05 * Math.sin(k * Math.PI), 0)), [0.6, 0.45, 0.3, 0.1], 26, v3(0.2, -0.3, -1));
      return;
    }
    const shuts = over('L', v3(-0.24, 1.12, -0.4).lerp(top, smooth(t / SHUT.hand)), [0.5, 0.4, 0.2, 0.1], t < 0.15 ? 20 : 40, v3(0.3, -0.25, -1));
    const k = smooth((t - SHUT.hand - 0.08) / SHUT.round);
    if (k <= 0) {
      a.goal.L = shuts;
      return;
    }
    const holds = about(w, a, 'L', local(w, thing.o.localToWorld(v3(0, GLASS.y, 0))), v3(clamp(m.along, -1.2, 1.2) * 0.14, 1, 0.12), GLASS.r, 40, v3(0.5, 0, -0.85), v3(-0.8, -0.7, 0.3));
    a.goal.L = k < 1 ? { ...between(shuts, holds, k), rate: 40 } : holds;
    a.goal.L.at.x -= 0.07 * Math.sin(k * Math.PI); // round the glass, not through it
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    const { o } = thing;
    const down = smooth((this.over - DOWN.from) / DOWN.sec);
    if (down > 0) {
      o.position.lerp(world(w, JAR), down);
      o.quaternion.slerp(turned(w, v3(0, 0, 1)).z < 0 ? new Quaternion(0, 1, 0, 0) : new Quaternion(), down);
    }
    o.updateMatrixWorld(true);
    this.shut(w, a, o, m);
    this.fill(w, o, m);
  }

  /** The lid is in the left hand, on the glass, or on the table; at last it goes back on, and away with it. */
  private shut(w: Player, a: Sitter, o: Object3D, m: DrawnMove): void {
    const t = this.shaken(m);
    const { lid } = this;
    lid.visible = t > 0.02;
    if (!lid.visible) return;
    const on = o.localToWorld(v3(0, GLASS.rim, 0));
    const p = a.palm('L');
    const held = p.at.clone().addScaledVector(p.out, 0.02).addScaledVector(p.fingers, 0.02);
    lid.position.lerpVectors(held, on, smooth((t - SHUT.from) / SHUT.sec));
    lid.quaternion.copy(o.quaternion);
    const last = pushes(this.many).at(-1);
    const off = smooth((this.over - OFF.from) / OFF.sec) * (1 - smooth((this.over - (last ? last.from + last.sec : 0) - 0.35) / 0.4));
    if (off <= 0) return;
    lid.position.lerp(world(w, LID), off).y += 0.05 * Math.sin(off * Math.PI);
  }

  /** The shells on their way into the glass, in it, and one after the other out of it. */
  private fill(w: Player, o: Object3D, m: DrawnMove): void {
    const gate = v3(0, -0.045, 0.03).applyQuaternion(m.gun.root.quaternion).add(m.gun.root.position);
    const wild = m.k < 1 && this.shaken(m) > 0 ? Math.min(1, m.speed / 6) : 0;
    const gone = pushes(this.many).filter(({ from, sec }) => this.over >= from + sec * 0.1).length;
    const [t, side] = [this.t, turned(w, v3(1, 0, 0.3)).normalize()];
    this.shells.forEach((c, n) => {
      const fell = m.age - UNDER - n * FALLS;
      c.visible = n < this.many - gone && fell > 0;
      if (!c.visible) return;
      const k = clamp(fell / FALL, 0, 1);
      const at = stands(n).add(v3(wild * 0.006 * Math.sin(t * 37 + n * 2), wild * 0.02 * Math.abs(Math.sin(t * 19 + n * 1.7)), wild * 0.006 * Math.cos(t * 31 + n)));
      const to = o.localToWorld(at);
      c.position.set(mix(gate.x, to.x, smooth(k)), mix(gate.y, to.y, k * k), mix(gate.z, to.z, smooth(k)));
      const lean = new Quaternion().setFromAxisAngle(v3(1, 0, 0), 0.12 + wild * 0.25 * Math.sin(t * 17 + n * 3)).multiply(new Quaternion().setFromAxisAngle(v3(0, 0, 1), 0.1 * ((n % 3) - 1) + wild * 0.22 * Math.cos(t * 21 + n * 2)));
      c.quaternion.setFromAxisAngle(side, (-Math.PI / 2) * (1 - smooth(k * 1.4))).slerp(o.quaternion.clone().multiply(lean), smooth(k * 2 - 1));
      c.scale.setScalar(mix(1.1, SMALL * BIG, k));
    });
  }

  /** Whoever puts it back leaves nothing in the air. */
  leave(): void { for (const o of this.props.children) o.visible = false; }
}
