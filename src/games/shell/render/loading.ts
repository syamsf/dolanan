import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, smooth } from '../../../core/render/ease.ts';
import { createRng } from '../../../core/rng.ts';
import { IN, pushes, type ShellView } from '../match.ts';
import { GUN } from './gun.ts';
import type { HeldGun, Lie } from './held.ts';
import { Thing, type Loose } from './loose.ts';
import type { Plan } from './plan.ts';
import { angleOf, local, palmFor, putInHand, turned, world, type Seats, type Who } from './seats.ts';
import { rest, TOP, type Hand, type Sitter } from './sitter.ts';
import { cup, grasp, group, shell, SHELL_SIZE } from './things.ts';
import { JAR } from './uses/mixing.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const UP = v3(0, 1, 0);
/** Where the cup of Dalang stands: across from the player, and closer to him between two, whose things lie at both sides of him. */
const HOMES = { across: v3(-0.37, TOP, -0.46), between: v3(-0.12, TOP, -0.41) } as const;
/** He has the cup in his hand from so far into `gather` on, puts it down so far into `put`, and the shells begin to go into it, s. */
const CUP = { taken: 0.34, down: 0.42, from: 0.62, r: 0.055, y: 0.065 } as const;
/** Half as long as a shell is drawn, and as thick. */
const SHELL = { half: 0.036, r: 0.024 } as const;
/** The hand takes a shell so far over the cup or the glass, and over the table, m. */
const OVER = { deep: v3(-0.02, 0.215, -0.04), flat: v3(0, 0.05, 0) } as const;
/** A shell of one's own is brought to the gun in so long, s, once that has come; how far it is then, and how far the hand itself pushes it; and so fast it goes in. */
const OWN = { sec: 1.35, there: 0.5, push: 0.09, in: 0.6, rest: 0.8 } as const;
const KINDS = ['dark', 'live', 'blank'] as const;

/** Who pushes a shell in, how far that is, 0..1, from where, seen from the seat, and what can be seen of it. */
interface Push { by: Who; k: number; from: Vector3; kind: (typeof KINDS)[number] }
/** So many shells there are in the gun, or were before they were shaken. */
export const inAll = (v: ShellView): number => v.shown.length + v.more.length - v.spent;

/** Dalang catches the shells in his cup, shakes it, and pushes them into the gun, black as shadows, so that nobody can tell them apart. Out of a glass they go back in the same way, whoever shook it, and a shell of one's own too. */
export class Loading {
  readonly cup = new Thing(cup(), world(1, HOMES.across), 0, 1, createRng(5));
  /** Dalang's seat. */
  him: Who = 1;
  private home: Vector3 = HOMES.across;
  private all: ReadonlySet<Who> = new Set([0, 1]);
  /** The shell on its way into the gun. */
  readonly ball = group(...KINDS.map((kind) => shell(kind)));
  readonly root = group(this.cup.o, this.ball);
  /** The gun jolts at each shell. */
  jolt = 0;
  private readonly mouth = v3(0, 1, 0);
  private pulledIn = 0;
  private toHand = false;
  /** Who loads, and how far their own shell is, 0..1. */
  private who: Who = 1;
  private own = 0;
  /** The muzzle is turned so far to the front, rad: at the larger table somebody sits close to his right. */
  private aside = 0;

  constructor() { this.ball.visible = false; }

  /** Whose hand the shell is in now. */
  get carried(): Who | null { return this.toHand && this.ball.visible ? this.who : null; }

  /** Who sits there, and where Dalang does. */
  seat({ dalang: him, players }: Seats): void {
    this.all = new Set([...players, him]);
    this.aside = players.length > 2 ? 0.45 : 0;
    this.him = this.who = him;
    this.home = him === 1 ? HOMES.across : HOMES.between;
    this.cup.home.copy(world(him, this.home));
    this.cup.rest();
  }

  reset(): void {
    this.cup.rest();
    this.ball.visible = this.toHand = false;
    this.jolt = this.pulledIn = this.own = 0;
  }

  /** Belly up in the right hand, its muzzle up to the right; `way`: along the barrel, `belly`: up out of it. */
  private open(): Lie & { way: Vector3; belly: Vector3 } {
    const up = 0.36 + this.jolt * 0.05;
    const [way, belly] = [v3(Math.cos(up), Math.sin(up), -0.12).normalize(), v3(-Math.sin(up), Math.cos(up), -0.42)].map((v) => v.applyAxisAngle(UP, this.aside)) as [Vector3, Vector3];
    belly.addScaledVector(way, -belly.dot(way)).normalize();
    const [y, z] = [belly.clone().negate(), way.clone().negate()];
    return { at: v3(0.035 + this.jolt * 0.012, 1.02, -0.44), q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z)), way, belly };
  }

  /** Where the gun lies while it is loaded, in the room. */
  lie(w: Who): Lie {
    const { at, q } = this.open();
    return { at: world(w, at), q: new Quaternion().setFromAxisAngle(UP, angleOf(w)).multiply(q) };
  }

  /** Before the figures move: what their hands are to do. `lay`: where the thing in somebody's hand lay. */
  before(v: ShellView, p: Plan, sitters: (w: Who) => Sitter, loose: Loose, gun: Object3D, hold: HeldGun, lay: Vector3 | null, dt: number): void {
    const him = sitters(this.him);
    this.ball.visible = this.toHand = false;
    for (const w of this.all) sitters(w).wing = false;
    this.jolt *= Math.exp(-dt * 14);
    const { t } = v.phase;
    const taken = (p.cup === 'catch' && t >= CUP.taken) || p.cup === 'shake' || (p.cup === 'put' && t <= CUP.down);
    if (taken) this.cup.state = 'held';
    else if (this.cup.state === 'held') this.cup.state = 'home';
    if (p.cup) this.withCup(p.cup, t, him);
    const push = p.held?.how === 'loading' ? this.next(v, p.held.by, hold, lay, dt) : null;
    if (push) this.push(push, sitters(push.by), gun, hold);
    if (p.cup === 'catch' && t >= CUP.from && this.pulledIn !== v.load) {
      this.pulledIn = v.load;
      loose.pull(() => this.mouth);
    }
  }

  /** What is pushed in now. */
  private next(v: ShellView, by: Who, hold: HeldGun, lay: Vector3 | null, dt: number): Push | null {
    const { move } = v;
    const home = this.home.clone().add(OVER.deep);
    if (!move) return { by, k: Loading.along(v.phase.t, v.shown.length), from: home, kind: 'dark' };
    if (move.part === 'shaker') return { by, k: Loading.along(move.over, inAll(v)), from: JAR.clone().add(OVER.deep), kind: 'dark' };
    if (hold.k < 0.5) this.own = 0;
    else if (move.k >= 1) this.own = Math.min(1, Math.max(this.own, OWN.in) + dt / OWN.rest);
    else if (this.own < OWN.there) this.own = Math.min(OWN.there, this.own + dt / OWN.sec);
    else this.own = OWN.there + OWN.push * clamp(move.k, 0, 1);
    return { by, k: this.own, from: lay ? local(by, lay).add(OVER.flat) : home, kind: move.says === 'live' || move.says === 'blank' ? move.says : 'dark' };
  }

  private rod(w: Who, him: Sitter, S: 'R' | 'L', at: Vector3, thumb: Vector3, r: number, rate: number, fingers?: Vector3): Hand {
    return { at: local(w, palmFor(him, S, world(w, at), r)), thumb, grip: grasp(r).grip, rate, ...(fingers ? { fingers } : {}) };
  }

  /** His left hand has the cup by its side the whole time; the right one is the lid while he shakes. */
  private withCup(does: 'catch' | 'shake' | 'put', t: number, him: Sitter): void {
    const beat = Math.sin(t * 23);
    const onTable = this.home.clone().add(v3(0, CUP.y, 0));
    const taking = does === 'catch' && t < CUP.taken;
    const [at, up] = does === 'put' || taking ? [onTable, UP.clone()]
      : does === 'catch' ? [v3(-0.1, 0.96, -0.5), v3(0.08, 1, -0.55).normalize()]
        : [v3(-0.03, 1.02 + beat * 0.055, -0.44), v3(0.12 + beat * 0.16, 1, -0.1).normalize()];
    if (does === 'put' && t > CUP.down) him.goal.L = rest('L');
    else him.goal.L = this.rod(this.him, him, 'L', at, up, CUP.r, does === 'shake' ? 34 : 13, v3(0.55, 0, -0.85));
    if (does === 'shake') him.goal.R = { at: at.clone().addScaledVector(up, 0.079).add(v3(0.055, 0, 0.03)), thumb: v3(-0.35, 0.1, 1).normalize(), fingers: v3(-1, 0, -0.1), grip: 0.02, rate: 34 };
    him.look = does === 'shake' ? v3(0, 1.4, -2) : local(this.him, this.mouth).add(v3(0, 0.08, -0.12)); // he looks at you while he shakes
  }

  /** How far the shell is that goes in now, 0..1, `t` s after the first hand went there. Before the first one the hand waits over the cup. */
  private static along(t: number, shells: number): number {
    const now = pushes(shells).find(({ from, sec }) => t >= from && t < from + sec);
    return now ? (t - now.from) / now.sec : 1;
  }

  /** The gun lies in the right hand; the left one brings the shell. */
  private push({ by, k, from, kind }: Push, him: Sitter, gun: Object3D, hold: HeldGun): void {
    this.who = by;
    const g = this.open();
    const part = (a: number, b: number): number => smooth((k - a) / (b - a));
    const spot = (y: number, z: number): Vector3 => v3(0, y, z).applyQuaternion(g.q).add(g.at);
    // He lets the gun come to his hand: bowing over the table for it, his hat would be all there is to see.
    const under = v3(0, 0.006, GUN.slide(0)).applyQuaternion(gun.quaternion).add(gun.position);
    him.goal.R = this.rod(by, him, 'R', spot(0.006, GUN.slide(0)).lerp(local(by, under), smooth(hold.k * 2 - 1)), g.way.clone(), 0.038, hold.k > 0.05 ? 70 : 13);

    const over = from;
    const [ready, inside] = [spot(-0.078, 0.062), spot(0.004, -0.008)];
    const nose = g.way.clone().addScaledVector(g.belly, -0.42).normalize();
    const dip = v3(0.55, -0.7, 0.1).normalize();
    const [come, shove, back] = [part(0.05, 0.46), part(0.5, 0.64), part(0.68, 1)];
    const middle = over.clone().lerp(ready, come).add(v3(0, Math.sin(come * Math.PI) * 0.1, 0)).lerp(inside, shove);
    const axis = dip.clone().lerp(nose, come).lerp(g.way, shove).normalize();
    // The hand keeps behind the shell and stops at the belly; only the shell goes on.
    const palm = middle.clone().addScaledVector(axis, -SHELL.half);
    if (shove > 0) palm.copy(ready.clone().addScaledVector(nose, -SHELL.half).lerp(spot(-0.066, 0.05), shove));
    if (back > 0) palm.lerp(over, back).add(v3(0, Math.sin(back * Math.PI) * 0.11, 0));
    him.wing = true;
    him.goal.L = this.rod(by, him, 'L', palm, back > 0 ? axis.clone().lerp(dip, back).normalize() : axis, SHELL.r, 30);
    him.look = k > 0.72 || k < 0.2 ? from.clone().add(v3(0.12, 0.065, -0.08)) : spot(-0.12, 0).add(v3(0, 0.04, -0.16));

    if (k <= 0.02 || k >= IN + 0.02 || shove >= 1) return;
    this.ball.visible = true;
    this.ball.children.forEach((o, i) => { o.visible = KINDS[i] === kind; });
    this.toHand = shove === 0;
    const thin = SHELL_SIZE - 0.4 * shove; // so that it fits
    this.ball.scale.set(thin, SHELL_SIZE, thin);
    if (this.toHand) return;
    this.ball.position.copy(world(by, middle));
    this.ball.quaternion.setFromUnitVectors(UP, turned(by, axis));
  }

  /** After the figures have moved: what they hold goes into the palm as it is now. */
  after(sitters: (w: Who) => Sitter, dt: number): void {
    const him = sitters(this.him);
    if (this.cup.state === 'held') {
      putInHand(him, 'L', this.cup.o, CUP.r, CUP.y);
      this.mouth.copy(v3(0, 0.12, 0).applyQuaternion(this.cup.o.quaternion).add(this.cup.o.position));
    } else this.cup.update(dt);
    if (this.toHand) putInHand(sitters(this.who), 'L', this.ball, SHELL.r, -SHELL.half);
    this.jolt = clamp(this.jolt, 0, 1);
  }
}
