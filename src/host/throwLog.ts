import type { PhoneMsg } from '../shared/protocol.ts';

type Throw = Extract<PhoneMsg, { type: 'throw' }>;
type Trace = Extract<PhoneMsg, { type: 'throwTrace' }>;

/** Throws kept for a phone: a whole game of ten frames, and what a save may hold. */
const MOST = 60;
/** Readings of one steered ball: 6 s, 20 a second. */
const STEERED = 120;

/** One throw or arrow as the phone measured it, with whatever is to be known about the moment. */
export interface Logged { t?: number; trace?: unknown; [about: string]: unknown }

/** The throws, arrows or moves of a sword of a game, for fitting how they are read (src/games/bowling/arm.ts, src/core/bowHand.ts, src/core/swordHand.ts). */
export class ThrowLog {
  private byPhone = new Map<string, Logged[]>();

  constructor(private readonly kind: 'throws' | 'arrows' | 'moves' = 'throws') {}

  add(phoneId: string, measured: object, about: Record<string, unknown>): Logged {
    const all = this.byPhone.get(phoneId) ?? [];
    const entry: Logged = { ...measured, ...about };
    this.byPhone.set(phoneId, [...all, entry].slice(-MOST));
    return entry;
  }

  thrown(phoneId: string, { type: _, ...measured }: Throw, about: Record<string, unknown>): void {
    this.add(phoneId, measured, about);
  }

  /** The trace comes a moment after its throw. */
  trace(phoneId: string, { type: _, t, ...trace }: Trace): void {
    const of = this.byPhone.get(phoneId)?.find((x) => x.t === t);
    if (of) of.trace = trace;
  }

  /** How the last ball was steered: when, degrees to the right, and the turn of the phone. */
  steered(phoneId: string, now: number[]): void {
    const last = this.byPhone.get(phoneId)?.at(-1);
    if (last) (last.steered = (last.steered as number[][] | undefined) ?? []) && (last.steered as number[][]).length < STEERED && (last.steered as number[][]).push(now);
  }

  /** Everything so far, which is then forgotten here. */
  take(): { phoneId: string; data: Record<string, unknown> }[] {
    const all = [...this.byPhone].map(([phoneId, list]) => ({ phoneId, data: { kind: this.kind, [this.kind]: list } }));
    this.byPhone = new Map();
    return all;
  }
}
