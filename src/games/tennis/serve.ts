import { planAiServe } from './ai.ts';
import { PHYS, type Ball } from './ball.ts';
import { isInServiceBox, type ServeSide } from './court.ts';
import { homePosition, servePosition, type Player } from './players.ts';
import type { Rng } from '../../core/rng.ts';
import type { Difficulty } from '../../core/types.ts';
import { v3, type Vec3 } from '../../core/vec.ts';

/** Toss: leaves the hand at `height` going up at `vy`; re-toss once it falls below `retossBelow`. */
export const TOSS = { height: 1.2, vy: 5.5, retossBelow: 1.0, forward: 0.3 } as const;

/** Seconds from the start of the toss to its apex. */
export const TOSS_APEX = TOSS.vy / PHYS.g;

/** Ball in the server's hand, `tau` seconds into the toss (closed form, no drag). */
export function tossBall(server: Player, tau: number): Ball {
  const toNet = server.team === 0 ? -1 : 1;
  const y = TOSS.height + TOSS.vy * tau - 0.5 * PHYS.g * tau * tau;
  const pos = v3(server.pos.x, y, server.pos.z + toNet * TOSS.forward);
  return { pos, vel: v3(0, TOSS.vy - PHYS.g * tau, 0), spin: 0 };
}

/** The toss fell back below hand height without a serve. */
export const tossDropped = (b: Ball): boolean => b.vel.y < 0 && b.pos.y < TOSS.retossBelow;

/** Teleport the server to its serve position and everyone else home. */
export function placeForServe(players: Player[], serverSlot: number, side: ServeSide): void {
  const serving = players.find((p) => p.slot === serverSlot)?.team;
  for (const p of players) {
    const at = p.slot === serverSlot ? servePosition(p, side) : homePosition(p);
    // A pair changes sides for a serve to the other one: the player at the back is there to return it.
    if (p.team !== serving && side === 'ad') at.x = -at.x;
    p.pos = { ...at };
    p.target = { ...at };
  }
}

/** First bounce of a serve: in the box is good (a let after a net touch), anything else a fault. */
export function serveOutcome(pos: Vec3, receiver: 0 | 1, side: ServeSide, netTouched: boolean): 'in' | 'let' | 'fault' {
  if (!isInServiceBox(pos, receiver, side)) return 'fault';
  return netTouched ? 'let' : 'in';
}

/**
 * The AI server's plan for one toss: wait `delay`, toss, swing at apex + `dtFromApex`.
 * Planned lazily, so it also covers taking over a human server mid-serve.
 */
export class AiServer {
  private plan: { tossAt: number; dtFromApex: number; power: number; swung: boolean } | null = null;

  constructor(
    private readonly difficulty: Difficulty,
    private readonly rng: Rng,
  ) {}

  clear(): void {
    this.plan = null;
  }

  private get(t: number) {
    if (!this.plan) {
      const p = planAiServe(this.difficulty, this.rng);
      this.plan = { tossAt: t + p.delay, dtFromApex: p.dtFromApex, power: p.power, swung: false };
    }
    return this.plan;
  }

  /** serveWait: whether the pre-toss delay has passed. */
  readyToToss(t: number): boolean {
    return t >= this.get(t).tossAt;
  }

  /** toss: when it will swing; null if it has, or has made no plan yet. */
  swingAt(apexTime: number): number | null {
    return this.plan && !this.plan.swung ? apexTime + this.plan.dtFromApex : null;
  }

  /** toss: the swing power once the planned swing time arrives (once per toss), else null. */
  swingDue(t: number, apexTime: number): number | null {
    const p = this.get(t);
    if (p.swung || t < apexTime + p.dtFromApex) return null;
    p.swung = true;
    return p.power;
  }
}
