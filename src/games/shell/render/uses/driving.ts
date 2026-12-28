import type { Object3D } from 'three';
import { clamp, smooth } from '../../../../core/render/ease.ts';
import type { Air } from '../air.ts';
import { SCREW, type Gun } from '../gun.ts';
import { HIGH } from '../items12.ts';
import type { Thing } from '../loose.ts';
import { turned, type Player } from '../seats.ts';
import type { Hand, Sitter } from '../sitter.ts';
import { group, shell } from '../things.ts';
import { alongGun, AtGun, basis, inPalm, lengthwise, onGun, v3, type DrawnMove } from './use.ts';

const BIG = 1.4;
/** The handle lies across the palm, so far from it and from the fingers, m; the forearm is behind it, at this angle, rad. */
const LIES = { out: 0.018, on: -0.012 } as const;
const [C, S] = [Math.cos(0.75), Math.sin(0.75)];
/** From the middle of the driver to its tip, and to where the hand has it, m. */
const LONG = 0.1025 * BIG;
const GRIP = 0.034;
/** A full reach of the hand turns the wrist so far, and the screw comes out by so much, m. */
const TURN = 0.62;
const OUT = 0.012;
/** The screw turns so much more than the wrist. */
const GEAR = 1.6;
/** Out of the gun's side goes the shell of the chamber, round, and in below, from so long after the last turn, s, for so long. */
const ROUND = { from: 0.05, sec: 1 } as const;
/** Then the screw goes in again. */
const BACK = { from: 0.75, sec: 0.35 } as const;

/** The side plate is unscrewed, and the shell in the chamber goes to the end. */
export class Driving extends AtGun {
  protected readonly laid = { at: v3(-0.13, 0.94, -0.47), yaw: -0.9, roll: 0.55 } as const;
  private readonly ball = shell('dark');
  /** Follows the gun. */
  readonly props = group(this.ball);
  /** How far the screw was turned in all, and the wrist now, rad. */
  private spin = 0;
  private wrist = 0;
  private gun: Gun | null = null;

  constructor() {
    super('R', BIG);
    this.ball.name = 'goes round';
    this.ball.visible = false;
  }

  override reset(): void {
    super.reset();
    this.spin = this.wrist = 0;
    this.ball.visible = false;
  }

  /** The tip's way is `way`; the hand has it at `at` and is turned by `turn` about it. */
  private hand(w: Player, a: Sitter, at: ReturnType<typeof v3>, way: ReturnType<typeof v3>, turn: number, rate: number): Hand {
    const across = v3(0, 1, 0).addScaledVector(way, -way.y).normalize().applyAxisAngle(way, turn - 0.15);
    return {
      at: inPalm(w, a, 'R', at, LIES), thumb: way.clone().multiplyScalar(S).addScaledVector(across, C), fingers: way.clone().multiplyScalar(C).addScaledVector(across, -S),
      grip: 0.5, curl: [1.25, 0.8, 0.45, 0.25], rate, elbow: v3(0.75, -0.45, 0.6),
    };
  }

  protected waits(w: Player, a: Sitter): Hand { return this.hand(w, a, v3(0.17, 1.02, -0.36), v3(-0.15, -0.45, -1).normalize(), 0, 15); }

  protected works(w: Player, a: Sitter, m: DrawnMove): Hand {
    const turn = clamp(m.along, -1.2, 1.2) * TURN;
    if (m.k < 1) this.spin += Math.max(0, turn - this.wrist); // to the right it turns the screw, back it slips
    this.wrist = turn;
    const way = alongGun(w, m, v3(-1, 0, 0));
    const tip = onGun(w, m, SCREW.clone().add(v3(0.0025 + OUT * m.k, 0, 0)));
    return this.hand(w, a, tip.addScaledVector(way, -LONG), way, turn, 45);
  }

  protected hold(w: Player, a: Sitter, o: Object3D): void {
    const p = a.palm('R');
    const y = p.fingers.clone().multiplyScalar(C).addScaledVector(p.up, S).negate();
    const x = turned(w, v3(0, 1, 0)).addScaledVector(y, -y.y).normalize().applyAxisAngle(y, -this.spin * GEAR);
    const at = p.at.clone().addScaledVector(p.out, LIES.out).addScaledVector(p.fingers, LIES.on).addScaledVector(y, -GRIP * o.scale.y);
    lengthwise(o, at, basis(x, y, x.clone().cross(y)), HIGH.driver);
  }

  override follow(w: Player, a: Sitter, thing: Thing, m: DrawnMove, air: Air): void {
    super.follow(w, a, thing, m, air);
    const { screw, root } = this.gun = m.gun;
    screw.position.x = SCREW.x + OUT * m.k * (1 - smooth((this.over - BACK.from) / BACK.sec));
    screw.rotation.x = this.spin * GEAR;
    this.props.position.copy(root.position);
    this.props.quaternion.copy(root.quaternion);
    const k = clamp((this.over - ROUND.from) / ROUND.sec, 0, 1);
    const part = (from: number, sec: number): number => smooth((k - from) / sec);
    const [out, way, home] = [part(0, 0.22), part(0.2, 0.5), part(0.74, 0.22)];
    this.ball.visible = k > 0.02 && home < 0.95;
    const far = 0.012 + 0.052 * out; // beside it, then below it
    const turn = (way * Math.PI) / 2;
    this.ball.position.set(Math.cos(turn) * far, 0.012 - (0.012 + Math.sin(turn) * 0.02) * way - Math.sin(turn) * far + home * 0.05, 0.012 + 0.04 * way - 0.075 * home);
    this.ball.rotation.x = -Math.PI / 2 + 0.22 * (way - home);
    this.ball.scale.setScalar(1.05 - 0.2 * home);
  }

  leave(): void {
    this.ball.visible = false;
    this.gun?.screw.position.copy(SCREW);
  }
}
