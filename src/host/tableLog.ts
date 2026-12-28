import type { GameEvent } from '../core/game.ts';
import type { Blade, PhoneMsg, TableState } from '../shared/protocol.ts';

/** The server takes one calibration save in 5 s (SAVE_INTERVAL_MS in server/relay.ts). */
const BETWEEN_MS = 5500;
/** Movements that wait to be sent. */
const WAIT = 20;
/** Numbers kept of one movement, so that it fits into a save (256 KB) whatever they are: some 15 s with 200 readings a second. */
const MOST = 26_000;

/** `moved`: with the phone; `touch`: with a finger; `back`: put back; `alone`: it went on by itself. */
export type How = 'moved' | 'touch' | 'back' | 'alone';
interface Making { job: string; from: number; step: number; count: number; moves: number[][] }

const to = (digits: number) => (v: number): number => Number(v.toFixed(digits));

/** Each movement made with a phone, for fitting; one is sent every 5.5 s at most, the newest 20 wait. */
export class TableLog {
  private readonly making = new Map<string, Making>();
  private waiting: { phoneId: string; data: object }[] = [];
  private sent = -Infinity;

  /** `job`: what is being done now, null for nothing. */
  heard(phoneId: string, { t, q, step, g }: Blade, job: string | null): void {
    if (job === null) {
      this.making.delete(phoneId);
      return;
    }
    let now = this.making.get(phoneId);
    if (now?.job !== job) this.making.set(phoneId, now = { job, from: t, step, count: 0, moves: [] });
    if (now.count + 5 + g.length > MOST) return;
    now.count += 5 + g.length;
    now.moves.push([to(1)(t - now.from), ...q.map(to(4)), ...g.map(to(0))]);
  }

  done(phoneId: string, job: string, how: How): void {
    const made = this.making.get(phoneId);
    this.making.delete(phoneId);
    if (made?.job !== job) return;
    this.waiting = [...this.waiting, { phoneId, data: { kind: 'table', job, how, step: made.step, moves: made.moves } }].slice(-WAIT);
  }

  /** What is to be sent now, if anything. */
  next(now: number): { phoneId: string; data: object } | null {
    if (now - this.sent < BETWEEN_MS) return null;
    const first = this.waiting.shift();
    if (first) this.sent = now;
    return first ?? null;
  }
}

interface Hand { feed(m: Blade, job: string | null): number | null }
type Moved = Extract<PhoneMsg, { type: 'blade' | 'slide' }>;

/** The phones at a table: where the hand of each one is. */
export class TablePhones {
  readonly log = new TableLog();
  private readonly hands = new Map<string, Hand>();
  /** Whoever helps with a finger, and what with: the phone does not count until that is done. */
  private readonly fingers = new Map<string, string>();

  constructor(private readonly make: () => Hand) {}

  /** `state`: what the phone shows now. Returns where its hand is, or null for no news of it. */
  heard(phoneId: string, m: Moved, state: Pick<TableState, 'move'> | undefined): number | null {
    const job = state?.move?.job ?? null;
    if (this.fingers.get(phoneId) !== job) this.fingers.delete(phoneId);
    if (m.type === 'slide') {
      if (job === null) return null;
      this.fingers.set(phoneId, job);
      return m.x;
    }
    this.log.heard(phoneId, m, job);
    let hand = this.hands.get(phoneId);
    if (!hand) this.hands.set(phoneId, hand = this.make());
    const along = hand.feed(m, job);
    return this.fingers.has(phoneId) ? null : along;
  }

  /** `slot`: where that phone's player sits. */
  happened(phoneId: string, slot: number, e: GameEvent): void {
    if (e.type !== 'fx') return;
    const { by, alone } = (e.data ?? {}) as { by?: number; alone?: boolean };
    const job = e.name === 'sawn' || e.name === 'back' ? 'saw' : e.name === 'shut' ? 'pump' : null;
    if (job === null || by !== slot) return;
    const touched = this.fingers.delete(phoneId);
    this.log.done(phoneId, job, e.name === 'back' ? 'back' : touched ? 'touch' : alone ? 'alone' : 'moved');
  }

  /** It joins anew, or another match begins. */
  forget(phoneId: string): void {
    this.hands.delete(phoneId);
    this.fingers.delete(phoneId);
  }
}
