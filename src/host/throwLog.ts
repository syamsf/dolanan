import type { PhoneMsg } from '../shared/protocol.ts';

type Throw = Extract<PhoneMsg, { type: 'throw' }>;
type Trace = Extract<PhoneMsg, { type: 'throwTrace' }>;

/** Throws kept for a phone: a whole game of ten frames, and what a save may hold. */
const MOST = 60;

/** One throw as the phone measured it, with whatever is to be known about the moment. */
export interface LoggedThrow extends Omit<Throw, 'type'> { trace?: Omit<Trace, 'type' | 't'>; [about: string]: unknown }

/** The throws of a game, for fitting how they become a ball (src/games/bowling/arm.ts). */
export class ThrowLog {
  private byPhone = new Map<string, LoggedThrow[]>();

  thrown(phoneId: string, { type: _, ...measured }: Throw, about: Record<string, unknown>): void {
    const throws = this.byPhone.get(phoneId) ?? [];
    this.byPhone.set(phoneId, [...throws, { ...measured, ...about }].slice(-MOST));
  }

  /** The trace comes a moment after its throw. */
  trace(phoneId: string, { type: _, t, ...trace }: Trace): void {
    const of = this.byPhone.get(phoneId)?.find((x) => x.t === t);
    if (of) of.trace = trace;
  }

  /** Everything so far, which is then forgotten here. */
  take(): { phoneId: string; data: { kind: 'throws'; throws: LoggedThrow[] } }[] {
    const all = [...this.byPhone].map(([phoneId, throws]) => ({ phoneId, data: { kind: 'throws' as const, throws } }));
    this.byPhone = new Map();
    return all;
  }
}
