import { byItself, Move, type Job, type What } from './moves.ts';

/** The hand takes hold of a thing first, and puts it away afterwards, s; the computer takes a little longer. */
const READY = { thing: 0.54, pump: 0.42 };
/** A card is read. */
const AFTER = { thing: 0.5, card: 1.3, pump: 0.26 };
/** What is shaken is then drunk, and only then does it do something, s. */
export const DRINK = 0.9;
const SLOWER = 0.25;
/** The computer's hand is so much slower. */
const CALM = 0.85;
/** A movement that got so much further made progress. */
const PROGRESS = 0.08;
/** Without progress for so long a finger may do it, and the pump works by itself, s. */
export const STUCK = 4;
export const PUMP_ALONE = 3;
/** To be pumped without a shot the gun has to come from its stand first, s. */
export const FROM_STAND = 0.3;
/** With keys: held for longer than this it goes on by itself, s, and so fast the hand goes at most, reaches a second. */
const HELD = 0.2;
const QUICK = 20;
const MOST = 1.25;
/** Made of strokes: one tap of the key is one of them. All others are done by a tap. */
const STROKES: ReadonlySet<Job> = new Set<Job>(['saw', 'remedy', 'bell', 'driver', 'shaker', 'carbon', 'chalk']);
/** No phone can feel it: always by finger. */
const PRESSED: ReadonlySet<Job> = new Set<Job>(['doll']);

const clamp = (v: number, most: number): number => Math.min(most, Math.max(-most, v));

/** A thing in somebody's hand, or the gun to be pumped: from reaching for it until the hand is free again. */
export class Work {
  readonly move: Move;
  /** A finger may do it. */
  touch = false;
  /** Without progress for so long, s. */
  still = 0;
  private t = 0;
  /** By so much later than others the hand has hold of it, s. */
  private lead = 0;
  private past = 0;
  private mark = 0;
  /** Where the player's hand is. */
  private hand = 0;
  /** For how long it goes on by itself, s; null when it does not. */
  private auto: number | null = null;
  /** By key: where the last tap sends the hand, and how long the key is held. */
  private goal: number | null = null;
  private held: number | null = null;
  /** Until it does something, once the hand has done its part, s. */
  private drink: number;
  /** Until the hand is free, once it is done, s. */
  private left: number;

  /** `id`: the thing; `take`: what the glove is to bring; `bound`: it cannot be put back. */
  constructor(readonly by: number, job: Job, readonly id: number | null, readonly take: number | null = null, readonly bound = false) {
    this.move = new Move(job);
    this.left = job === 'pump' || job === 'card' ? AFTER[job] : AFTER.thing;
    this.drink = job === 'remedy' ? DRINK : 0;
    this.touch = PRESSED.has(job);
  }

  get alone(): boolean { return this.auto !== null; }
  /** Since the hand began to reach for it, and since it was done, s. */
  get age(): number { return this.t + this.lead; }
  get over(): number { return this.past; }
  /** The hand has hold of it. */
  get got(): boolean { return this.t >= READY.thing; }
  /** It may still be put back, unused. */
  get back(): boolean { return this.id !== null && !this.bound && !this.move.done; }

  /** It takes so much longer until the hand has hold of it, s. */
  later(sec: number): this {
    this.t -= sec;
    this.lead += sec;
    return this;
  }

  /** Once it is done the hand is busy for so much longer, s. */
  stays(sec: number): this {
    this.left += sec;
    return this;
  }

  /** Another one has it now, and goes on from where it is. */
  handOver(): void {
    this.hand = this.move.along;
    this.auto = this.goal = this.held = null;
    this.still = 0;
  }

  reach(along: number): void {
    if (!Number.isFinite(along)) return;
    this.hand = clamp(along, MOST);
    this.goal = null;
  }

  press(): void {
    if (this.held !== null) return;
    this.held = 0;
    if (STROKES.has(this.move.job)) this.goal = this.goal === 1 ? -1 : 1;
    else this.auto ??= 0;
  }

  letGo(): void {
    if (this.held === null) return;
    // After a tap the hand still goes to its end; after holding it stays where it is.
    if (this.held > HELD) {
      this.hand = this.move.along;
      this.goal = null;
    }
    this.held = null;
  }

  /** `human`: a person's hand moves it. Says what happened, and `free` once the hand is. */
  step(sec: number, human: boolean): What | 'free' | null {
    const { move } = this;
    if (move.done) this.past += sec;
    if (this.drink > 0 && move.done) {
      this.drink -= sec;
      if (this.drink > 1e-9) return null;
      this.drink = 0;
      return 'done';
    }
    if (move.done) return (this.left -= sec) > 1e-9 ? null : 'free';
    this.t += sec;
    this.still += sec;
    if (this.t < (move.job === 'pump' ? READY.pump : READY.thing) + (human ? 0 : SLOWER)) return null;
    const { part } = move;
    const did = move.to(this.where(sec, human), sec);
    if (move.part !== part) { // the hand has another way to go now
      this.hand = 0;
      this.goal = null;
      if (this.auto !== null) this.auto = 0;
    }
    if (Math.abs(move.k - this.mark) > PROGRESS) {
      this.mark = move.k;
      this.still = 0;
    }
    if (this.still >= STUCK) this.touch = true;
    return did === 'done' && this.drink > 0 ? 'stroke' : did;
  }

  /** Where the hand is now: as the phone or the keys say, or by itself. */
  private where(sec: number, human: boolean): number {
    const { move } = this;
    if (!human || (move.job === 'pump' && this.still >= PUMP_ALONE)) this.auto ??= 0;
    if (this.held !== null) this.held += sec;
    let to = this.goal ?? this.hand;
    if (this.auto !== null) to = byItself(move.part, (this.auto += sec * (human ? 1 : CALM)));
    else if (this.held !== null && this.held > HELD) to = byItself(move.part, this.held - HELD);
    else if (this.goal === null) return this.hand;
    return move.along + clamp(to - move.along, QUICK * sec);
  }
}
