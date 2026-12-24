import type { HostToPhone, LaneTurn } from '../shared/protocol.ts';
import { TEAM_NAME, type GameConfig, type GameEvent, type GameMatch, type GameRules, type GameView, type PlayerInput } from './game.ts';
import { Takeover } from './takeover.ts';

export type PhoneState = Extract<HostToPhone, { type: 'state' }>;

export { TEAM_NAME };

const teamOf = (slot: number): 0 | 1 => (slot < 2 ? 0 : 1);

/**
 * One match and the humans playing it: routes inputs by slot, runs the disconnect →
 * pause → AI takeover → rejoin flow, and says what each phone should show.
 */
export class MatchSession {
  private readonly match: GameMatch;
  private readonly takeover: Takeover;
  private readonly slots: number[];
  private readonly names = new Map<number, string>();
  private current: GameView;
  /** Match time in ms: advances only while the loop runs, so a hidden tab doesn't burn the takeover wait. */
  private clock = 0;
  /** Solo 2v2: which of the two players the phone last swung for, or is about to. */
  private acting = 0;

  /** `names`: the human player in each slot. */
  constructor(private readonly game: Pick<GameRules, 'serve' | 'dropShot' | 'each' | 'throws' | 'createMatch'>, readonly cfg: GameConfig, names: Record<number, string>) {
    this.match = game.createMatch(cfg);
    this.slots = cfg.mode === 'doubles' ? [0, 1, 2, 3] : [0, 2];
    // In solo 2v2 the phone in slot 0 also plays slot 1: it leaves, returns and is asked to serve for both.
    const humans = this.slots.filter((s) => cfg.controllers[s] === 'human' && this.phoneSlot(s) === s);
    this.takeover = new Takeover(humans);
    for (const s of humans) this.names.set(s, names[s] ?? `Player ${s + 1}`);
    this.current = this.match.view;
    this.acting = this.current.serveWaitSlot === 1 ? 1 : 0;
  }

  get view(): GameView {
    return this.current;
  }

  /** Who won, once the match is over. */
  title(): string {
    const { winner, winners } = this.current;
    if (winners && winners.length > 1) return 'It\u2019s a draw!';
    if (winners) return `${this.names.get(winners[0]!) ?? 'The computer'} wins!`;
    return `${TEAM_NAME[winner ?? 0]} wins!`;
  }

  /** What to call the player in each slot. */
  playerNames(): Map<number, string> {
    const computers = this.slots.filter((s) => !this.names.has(s));
    return new Map(this.slots.map((s) => [
      s, this.names.get(s) ?? (computers.length > 1 ? `Computer ${computers.indexOf(s) + 1}` : 'Computer'),
    ]));
  }

  /** The match is not needed any more. */
  dispose(): void {
    this.match.dispose?.();
  }

  inMatch(slot: number): boolean {
    return this.slots.includes(slot);
  }

  isHuman(slot: number): boolean {
    return this.takeover.isHuman(this.phoneSlot(slot));
  }

  /** The slot of the phone that plays `slot`. */
  phoneSlot(slot: number): number {
    return this.cfg.pair && slot === 1 ? 0 : slot;
  }

  input(slot: number, i: PlayerInput): void {
    if (this.inMatch(slot)) this.match.input(this.cfg.pair && slot === 0 ? this.acting : slot, i);
  }

  private setController(slot: number, c: 'human' | 'ai'): void {
    for (const s of this.slots) if (this.phoneSlot(s) === slot) this.match.setController(s, c);
  }

  /** The phone holding `slot` disconnected. */
  left(slot: number): void {
    if (!this.inMatch(slot)) return;
    this.takeover.leave(slot, this.clock);
    this.match.setPaused(this.takeover.paused);
  }

  /** A phone (re)joined into `slot`: resumes a pause it caused, or takes the slot back at the next serve. */
  joined(slot: number, name: string): void {
    if (!this.inMatch(slot)) return;
    this.names.set(slot, name);
    this.takeover.rejoin(slot);
    this.match.setPaused(this.takeover.paused);
  }

  step(dt: number, nowMs?: number): GameEvent[] {
    this.clock += dt * 1000;
    for (const s of this.takeover.tick(this.clock)) this.setController(s, 'ai');
    this.match.setPaused(this.takeover.paused);
    for (const s of this.takeover.promote(this.current.atServeBoundary)) this.setController(s, 'human');
    const events = this.match.step(dt, nowMs);
    this.current = this.match.view;
    // Kept while the ball is with the other side, for a swing still on its way.
    const next = this.current.serveWaitSlot ?? this.current.contact?.slot;
    if (next === 0 || next === 1) this.acting = next;
    return events;
  }

  /** The first player the match is paused for, and the seconds until the AI takes over. */
  waitingFor(): { name: string; secondsLeft: number } | null {
    const w = this.takeover.waiting()[0];
    if (!w) return null;
    return { name: this.names.get(w.slot) ?? 'player', secondsLeft: Math.max(0, Math.ceil((w.deadline - this.clock) / 1000)) };
  }

  /** The `state` for the phone in `slot` (null: benched). */
  phoneState(slot: number | null): PhoneState {
    const v = this.current;
    const mine = slot !== null && this.inMatch(slot) ? slot : null;
    const team = mine === null ? null : teamOf(mine);
    if (v.winner !== null) {
      return {
        type: 'state', screen: 'results', slot: mine, team, score: v.resultLabel,
        prompt: null, banner: this.title(),
        debug: false,
        ...(!this.game.each && mine !== null && this.cfg.controllers[mine] === 'human' && this.slots.every((s) => teamOf(s) === team || this.cfg.controllers[s] !== 'human') ? { ask: true } : {}),
      };
    }
    const wait = this.waitingFor();
    const serve = !wait && mine !== null && v.serveWaitSlot !== null && this.phoneSlot(v.serveWaitSlot) === mine && this.isHuman(mine);
    const skip = !wait && mine !== null && v.skippable === true && this.isHuman(mine);
    const lane: LaneTurn = serve ? 'throw' : skip ? 'skip' : 'watch';
    const prompt = !serve || this.game.throws ? null : this.game.serve === 'toss' ? 'serve' : 'serveSwing';
    let banner: string | null = null;
    if (wait) banner = `Waiting for ${wait.name}\u2026`;
    else if (mine === null) banner = 'Watching';
    else if (this.takeover.isPending(mine)) banner = `You\u2019re back in at the next ${this.game.each ? 'turn' : 'serve'}`;
    return {
      type: 'state', screen: wait ? 'paused' : 'match', slot: mine, team,
      score: v.scoreLabel, prompt, banner,
      // For now, so that the numbers a throw is judged by can be fitted to real ones.
      debug: this.game.throws === true,
      ...(this.game.throws ? { lane } : {}),
      ...(this.game.dropShot && !wait && mine !== null && this.isHuman(mine) ? { drop: true } : {}),
    };
  }
}
