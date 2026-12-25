import type { CameraPose } from '../../../core/game.ts';
import { ease, mix } from '../../../core/render/figure/pose.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import type { SwordView } from '../match.ts';
import { reducedMotion } from '../../../core/motion.ts';
import { Shake } from '../../../core/shake.ts';
import { DECK, MEET } from '../rules.ts';

/** Over the right shoulder of whoever plays, from the middle between the two, m. */
const DUEL = { x: 2, y: 2.75, back: 3.7, look: { x: 0.2, y: 1.05, ahead: 0.55 }, fov: 46 } as const;
/** From the side: a fall into the water. */
const SIDE = { x: 9.4, y: 2.3, fov: 44, look: 0.75, out: 0.1, far: 6.2 } as const;
/** Nobody plays: slowly to and fro beside the deck. */
const WATCH = { x: 5.4, y: 2.1, swing: 3.2, rate: 0.22, fov: 42 } as const;
/** In front of the winner, who is beside the results. */
const WINNER = { front: 4.6, aside: 1.5, y: 1.5, fov: 40 } as const;
/** The same three on half a screen, which is higher than it is wide. The winner stands beside the results in the middle of the whole screen. */
const HALF = {
  duel: { x: 1.75, y: 2.85, back: 4.5, look: { x: 0.12, y: 1.0, ahead: 0.4 }, fov: 52 },
  side: { fov: 53, out: 1.3 },
  winner: { front: 5.2, aside: 1.05, y: 1.5, fov: 46 },
} as const;
/** The winning blow once more: low beside the two, a little further out than where it fell, going slowly along with whoever flies. */
const AGAIN = { x: 4.3, y: 1.15, look: 1.1, /** as they fly: so far back for each m */ back: 0.45, fov: 40, half: 58 } as const;
/** A new opponent in the challenge, as they come onto the deck: from beside the player, who is out of the picture; their card is on the left. */
const NEW = { x: 2.5, y: 1.35, z: 1.5, look: { x: -1.16, y: 1.1, z: -1.2 }, fov: 41 } as const;
/** A hard hit or a perfect block: closer by so much of the picture, for about so long, s; and how far it shakes, times the usual. */
const KICK = { closer: 0.13, sec: 0.32, shake: 1.1 } as const;
const RATE = { duel: 9, turn: 4.5 } as const;

const near = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** `mid`: the middle between the two as they are drawn; `z`: where each of them is; `again`: in the replay, how far it is, and where the blow fell. */
export interface Drawn { mid: number; z: readonly [number, number]; again?: { k: number; z: number } | null }

export class DuelCamera {
  private pose: CameraPose | null = null;
  private time = 0;
  private readonly shake = new Shake();
  /** How hard the last kick was, 0..1, and how long ago, s. */
  private kicked = { k: 0, closer: true, ago: Infinity };
  private again = false;

  constructor(private readonly half = false) {}

  cut(): void {
    this.pose = null;
    this.shake.stop();
    this.kicked.ago = Infinity;
  }

  /** Something was hit so hard, 0..1. `closer`: it also goes a little nearer for a moment. */
  kick(k: number, closer = true): void {
    if (reducedMotion()) return;
    this.kicked = { k, closer, ago: 0 };
    this.shake.hit();
  }

  update(v: SwordView, side: 0 | 1 | null, at: Drawn, dt: number): CameraPose {
    this.time += dt;
    if (this.again !== !!at.again) this.pose = null; // there and back in one cut
    this.again = !!at.again;
    const to = this.target(v, side, at);
    const k = this.pose ? ease(v.phase === 'fight' ? RATE.duel : RATE.turn, dt) : 1;
    const from = this.pose ?? to;
    this.pose = { pos: near(from.pos, to.pos, k), look: near(from.look, to.look, k), fov: mix(from.fov, to.fov, k) };
    return this.shaken(this.pose, dt);
  }

  private shaken(pose: CameraPose, dt: number): CameraPose {
    const { x, y } = this.shake.step(dt);
    const { k, closer, ago } = this.kicked;
    this.kicked.ago += dt;
    if (ago > 4 * KICK.sec) return pose;
    const { pos, look, fov } = pose;
    // To the side as this camera sees it, so that both sides are shaken alike.
    const flat = Math.hypot(look.x - pos.x, look.z - pos.z) || 1;
    const [side, far] = [{ x: -(look.z - pos.z) / flat, z: (look.x - pos.x) / flat }, k * KICK.shake * x];
    const by = (p: Vec3): Vec3 => v3(p.x + side.x * far, p.y + k * KICK.shake * y, p.z + side.z * far);
    const close = !closer ? 0 : Math.min(1, ago / 0.04) * Math.exp(-((ago / KICK.sec) ** 2));
    return { pos: by(pos), look: by(look), fov: fov * (1 - KICK.closer * k * close) };
  }

  private target(v: SwordView, side: 0 | 1 | null, { mid, z, again }: Drawn): CameraPose {
    const down = v.fighters.findIndex((f) => f.fallen);
    if (again) {
      const [s, out] = [side === 1 ? -1 : 1, Math.sign(again.z)];
      const flown = down < 0 ? 0 : Math.max(0, Math.abs(z[down]!) - Math.abs(again.z));
      const far = Math.min(1, flown / 2.5);
      // At first both are in the picture, then only the one who flies.
      const { x, y: high } = v.fighters[down < 0 ? 0 : down]!.pos;
      const [aside, y] = [down < 0 ? 0 : x * far, Math.max(-1, high)];
      return {
        pos: v3(s * (AGAIN.x + AGAIN.back * flown) + aside, AGAIN.y + 0.4 * far, again.z + out * (0.7 + 0.75 * flown)),
        look: v3(aside, AGAIN.look + 0.95 * y * far, again.z + out * (flown - 0.45 * (1 - far))), fov: this.half ? AGAIN.half : AGAIN.fov,
      };
    }
    if (v.phase === 'over' && down >= 0) {
      const up = 1 - down;
      const s = up === 0 ? -1 : 1; // they look this way along z
      const { front, aside, y, fov } = this.half ? HALF.winner : WINNER;
      const to = this.half && side === 1 ? -s : s; // on the outer side of each half
      return { pos: v3(-to * 0.4, y, z[up]! + s * front), look: v3(to * aside, 1.15, z[up]!), fov };
    }
    if (v.phase === 'salute' && v.ladder?.meets && v.t < MEET.near) return { pos: v3(NEW.x, NEW.y, NEW.z), look: v3(NEW.look.x, NEW.look.y, NEW.look.z), fov: NEW.fov };
    const s = side === 1 ? -1 : 1;
    if (v.phase === 'fall' && down >= 0) {
      const out = down === 0 ? 1 : -1;
      const { fov, out: least } = this.half ? HALF.side : SIDE;
      const further = least + 0.6 * Math.max(0, Math.abs(z[down]!) - SIDE.far); // after someone who flies far
      return { pos: v3(s * SIDE.x, SIDE.y, out * (DECK.reach[0] - 0.7 + further)), look: v3(0, SIDE.look, out * (DECK.reach[0] + further)), fov };
    }
    if (side === null) {
      return { pos: v3(WATCH.x, WATCH.y, mid + WATCH.swing * Math.sin(this.time * WATCH.rate)), look: v3(0, 0.95, mid), fov: WATCH.fov };
    }
    const { x, y, back, look, fov } = this.half ? HALF.duel : DUEL;
    return { pos: v3(s * x, y, mid + s * back), look: v3(s * look.x, look.y, mid - s * look.ahead), fov };
  }
}
