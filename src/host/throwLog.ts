import type { PhoneMsg } from '../shared/protocol.ts';

type Throw = Extract<PhoneMsg, { type: 'throw' }>;
type Trace = Extract<PhoneMsg, { type: 'throwTrace' }>;

/** Throws kept for a phone: a whole game of ten frames, and what a save may hold. */
const MOST = 60;

/** One throw or arrow as the phone measured it, with whatever is to be known about the moment. */
export interface Logged { t?: number; trace?: unknown; [about: string]: unknown }

/** The throws or arrows of a game, for fitting how they are read (src/games/bowling/arm.ts, src/core/bowHand.ts). */
export class ThrowLog {
  private byPhone = new Map<string, Logged[]>();

  constructor(private readonly kind: 'throws' | 'arrows' = 'throws') {}

  add(phoneId: string, measured: object, about: Record<string, unknown>): void {
    const all = this.byPhone.get(phoneId) ?? [];
    this.byPhone.set(phoneId, [...all, { ...measured, ...about }].slice(-MOST));
  }

  thrown(phoneId: string, { type: _, ...measured }: Throw, about: Record<string, unknown>): void {
    this.add(phoneId, measured, about);
  }

  /** The trace comes a moment after its throw. */
  trace(phoneId: string, { type: _, t, ...trace }: Trace): void {
    const of = this.byPhone.get(phoneId)?.find((x) => x.t === t);
    if (of) of.trace = trace;
  }

  /** Everything so far, which is then forgotten here. */
  take(): { phoneId: string; data: Record<string, unknown> }[] {
    const all = [...this.byPhone].map(([phoneId, list]) => ({ phoneId, data: { kind: this.kind, [this.kind]: list } }));
    this.byPhone = new Map();
    return all;
  }
}
