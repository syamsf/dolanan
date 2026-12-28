import { loaded } from '../mind.ts';
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, smooth } from '../../../core/render/ease.ts';
import { createRng } from '../../../core/rng.ts';
import { IN, pushes, type ShellView } from '../match.ts';
import { GUN } from './gun.ts';
import type { HeldGun, Lie } from './held.ts';
import { Thing, type Loose } from './loose.ts';
import type { Plan } from './plan.ts';
import { local, palmFor, putInHand, turned, world } from './seats.ts';
import { rest, TOP, type Hand, type Sitter } from './sitter.ts';
import { cup, grasp, group, shell, SHELL_SIZE } from './things.ts';

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const UP = v3(0, 1, 0);
/** Dalang does it, and all places are seen from his seat. */
const HIM = 1;
const HOME = v3(-0.37, TOP, -0.46);
/** He has the cup in his hand from so far into `gather` on, puts it down so far into `put`, and the shells begin to go into it, s. */
const CUP = { taken: 0.34, down: 0.42, from: 0.62, r: 0.055, y: 0.065 } as const;
/** Half as long as a shell is drawn, and as thick. */
const SHELL = { half: 0.036, r: 0.024 } as const;

/** Dalang catches the shells in his cup, shakes it, and pushes them into the gun, black as shadows, so that nobody can tell them apart. */
export class Loading {
  readonly cup = new Thing(cup(), world(HIM, HOME), 0, 1, createRng(5));
  /** The shell on its way into the gun. */
  readonly ball = group(shell('dark'));
  readonly root = group(this.cup.o, this.ball);
  /** The gun jolts at each shell. */
  jolt = 0;
  private readonly mouth = v3(0, 1, 0);
  private pulledIn = 0;
  private toHand = false;

  constructor() { this.ball.visible = false; }

  /** The shell is in his hand now. */
  get carried(): boolean { return this.toHand && this.ball.visible; }

  reset(): void {
    this.cup.rest();
    this.ball.visible = this.toHand = false;
    this.jolt = this.pulledIn = 0;
  }

  /** Belly up in his right hand, its muzzle up to his right; `way`: along the barrel, `belly`: up out of it. */
  private open(): Lie & { way: Vector3; belly: Vector3 } {
    const up = 0.36 + this.jolt * 0.05;
    const way = v3(Math.cos(up), Math.sin(up), -0.12).normalize();
    const belly = v3(-Math.sin(up), Math.cos(up), -0.42);
    belly.addScaledVector(way, -belly.dot(way)).normalize();
    const [y, z] = [belly.clone().negate(), way.clone().negate()];
    return { at: v3(0.035 + this.jolt * 0.012, 1.02, -0.44), q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z)), way, belly };
  }

  /** Where the gun lies while it is loaded, in the room. */
  get lie(): Lie {
    const { at, q } = this.open();
    return { at: world(HIM, at), q: new Quaternion().setFromAxisAngle(UP, Math.PI).multiply(q) };
  }

  /** Before the figures move: what his hands are to do. */
  before(v: ShellView, p: Plan, him: Sitter, loose: Loose, gun: Object3D, hold: HeldGun, dt: number): void {
    this.ball.visible = this.toHand = him.wing = false;
    this.jolt *= Math.exp(-dt * 14);
    const { t } = v.phase;
    const taken = (p.cup === 'catch' && t >= CUP.taken) || p.cup === 'shake' || (p.cup === 'put' && t <= CUP.down);
    if (taken) this.cup.state = 'held';
    else if (this.cup.state === 'held') this.cup.state = 'home';
    if (p.cup) this.withCup(p.cup, t, him);
    else if (p.held?.how === 'loading') this.push(v, him, gun, hold);
    if (p.cup === 'catch' && t >= CUP.from && this.pulledIn !== v.load) {
      this.pulledIn = v.load;
      loose.pull(() => this.mouth);
    }
  }

  private rod(him: Sitter, S: 'R' | 'L', at: Vector3, thumb: Vector3, r: number, rate: number, fingers?: Vector3): Hand {
    return { at: local(HIM, palmFor(him, S, world(HIM, at), r)), thumb, grip: grasp(r).grip, rate, ...(fingers ? { fingers } : {}) };
  }

  /** His left hand has the cup by its side the whole time; the right one is the lid while he shakes. */
  private withCup(does: 'catch' | 'shake' | 'put', t: number, him: Sitter): void {
    const beat = Math.sin(t * 23);
    const onTable = HOME.clone().add(v3(0, CUP.y, 0));
    const taking = does === 'catch' && t < CUP.taken;
    const [at, up] = does === 'put' || taking ? [onTable, UP.clone()]
      : does === 'catch' ? [v3(-0.1, 0.96, -0.5), v3(0.08, 1, -0.55).normalize()]
        : [v3(-0.03, 1.02 + beat * 0.055, -0.44), v3(0.12 + beat * 0.16, 1, -0.1).normalize()];
    if (does === 'put' && t > CUP.down) him.goal.L = rest('L');
    else him.goal.L = this.rod(him, 'L', at, up, CUP.r, does === 'shake' ? 34 : 13, v3(0.55, 0, -0.85));
    if (does === 'shake') him.goal.R = { at: at.clone().addScaledVector(up, 0.079).add(v3(0.055, 0, 0.03)), thumb: v3(-0.35, 0.1, 1).normalize(), fingers: v3(-1, 0, -0.1), grip: 0.02, rate: 34 };
    him.look = does === 'shake' ? v3(0, 1.4, -2) : local(HIM, this.mouth).add(v3(0, 0.08, -0.12)); // he looks at you while he shakes
  }

  /** How far the shell is that goes in now, 0..1. Before the first one the hand waits over the cup. */
  private static along(v: ShellView): number {
    const now = pushes(loaded(v.told)).find(({ from, sec }) => v.phase.t >= from && v.phase.t < from + sec);
    return now ? (v.phase.t - now.from) / now.sec : 1;
  }

  /** The gun lies in his right hand; the left one brings the shells from the cup, one after the other. */
  private push(v: ShellView, him: Sitter, gun: Object3D, hold: HeldGun): void {
    const g = this.open();
    const k = Loading.along(v);
    const part = (a: number, b: number): number => smooth((k - a) / (b - a));
    const spot = (y: number, z: number): Vector3 => v3(0, y, z).applyQuaternion(g.q).add(g.at);
    // He lets the gun come to his hand: bowing over the table for it, his hat would be all there is to see.
    const under = v3(0, 0.006, GUN.slide(0)).applyQuaternion(gun.quaternion).add(gun.position);
    him.goal.R = this.rod(him, 'R', spot(0.006, GUN.slide(0)).lerp(local(HIM, under), smooth(hold.k * 2 - 1)), g.way.clone(), 0.038, hold.k > 0.05 ? 70 : 13);

    const over = HOME.clone().add(v3(-0.02, 0.215, -0.04));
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
    him.goal.L = this.rod(him, 'L', palm, back > 0 ? axis.clone().lerp(dip, back).normalize() : axis, SHELL.r, 30);
    him.look = k > 0.72 || k < 0.2 ? HOME.clone().add(v3(0.1, 0.28, -0.12)) : spot(-0.12, 0).add(v3(0, 0.04, -0.16));

    if (k <= 0.02 || k >= IN + 0.02 || shove >= 1) return;
    this.ball.visible = true;
    this.toHand = shove === 0;
    const thin = SHELL_SIZE - 0.4 * shove; // so that it fits
    this.ball.scale.set(thin, SHELL_SIZE, thin);
    if (this.toHand) return;
    this.ball.position.copy(world(HIM, middle));
    this.ball.quaternion.setFromUnitVectors(UP, turned(HIM, axis));
  }

  /** After the figures have moved: what they hold goes into the palm as it is now. */
  after(him: Sitter, dt: number): void {
    if (this.cup.state === 'held') {
      putInHand(him, 'L', this.cup.o, CUP.r, CUP.y);
      this.mouth.copy(v3(0, 0.12, 0).applyQuaternion(this.cup.o.quaternion).add(this.cup.o.position));
    } else this.cup.update(dt);
    if (this.toHand) putInHand(him, 'L', this.ball, SHELL.r, -SHELL.half);
    this.jolt = clamp(this.jolt, 0, 1);
  }
}
