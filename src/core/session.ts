import type { BowTurn, HostToPhone, LaneTurn, SwordTurn } from '../shared/protocol.ts';
import { slotsOf, TEAM_NAME, type GameConfig, type GameEvent, type GameMatch, type GameRules, type GameView, type PlayerInput } from './game.ts';
import { mixOf } from './items.ts';
import type { Reach } from './reach.ts';
import { Takeover } from './takeover.ts';

export type PhoneState = Extract<HostToPhone, { type: 'state' }>;

export { TEAM_NAME };

const teamOf = (slot: number): 0 | 1 => (slot < 2 ? 0 : 1);
const PLACES = ['1st', '2nd', '3rd', '4th'] as const;

/** Someone's result in a sport played each for themselves. `place`: from 1; the same for equal totals. */
export interface Standing { slot: number; name: string; total: number; place: number }

/**
 * One match and the humans playing it: routes inputs by slot, runs the disconnect →
 * pause → AI takeover → rejoin flow, and says what each phone should show.
 */
export class MatchSession {
  private readonly match: GameMatch;
  private readonly takeover: Takeover;
  private readonly slots: readonly number[];
  private readonly names = new Map<number, string>();
  private current: GameView;
  /** Match time in ms: advances only while the loop runs, so a hidden tab doesn't burn the takeover wait. */
  private clock = 0;
  /** Solo 2v2: which of the two players the phone last swung for, or is about to. */
  private acting = 0;
  /** What it stands still for: a phone that is there but too late, or the line of this page. */
  private readonly held = new Set<'sword' | 'line'>();

  /** `names`: the human player in each slot. */
  constructor(private readonly game: Pick<GameRules, 'serve' | 'dropShot' | 'each' | 'two' | 'throws' | 'bow' | 'sword' | 'moves' | 'table' | 'createMatch'>, readonly cfg: GameConfig, names: Record<number, string>) {
    this.match = game.createMatch(cfg);
    this.slots = slotsOf(cfg);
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
    const { winner, winners, title } = this.current;
    if (title !== undefined) return title;
    if (!winners && this.game.two) return `${this.playerNames().get(this.slots[winner ?? 0]!)} wins!`;
    if (!winners) return `${TEAM_NAME[winner ?? 0]} wins!`;
    if (winners.length === 1) return `${this.names.get(winners[0]!) ?? 'The computer'} wins!`;
    if (winners.length === this.slots.length) return 'It\u2019s a draw!';
    const names = winners.map((s) => this.names.get(s) ?? 'the computer');
    return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} share the win!`;
  }

  /** Everyone in a sport played each for themselves, the best first. */
  standings(): Standing[] {
    const { totals } = this.current;
    if (!totals) return [];
    const names = this.playerNames();
    const all = this.slots.map((slot) => ({ slot, name: names.get(slot)!, total: totals.get(slot) ?? 0 }));
    return all.map((p) => ({ ...p, place: 1 + all.filter((q) => q.total > p.total).length })).sort((a, b) => a.place - b.place);
  }

  /** The line of score on the phone in `slot`: more than two totals do not fit, so then it is its own. */
  private phoneScore(slot: number | null): string {
    const own = this.slots.length > 2 ? this.standings().find((p) => p.slot === slot) : undefined;
    const over = this.current.winner !== null;
    if (!own) return over ? this.current.resultLabel : this.current.scoreLabel;
    return over ? `${PLACES[own.place - 1]} place \u00b7 ${own.total}` : `You: ${own.total}`;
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

  /** The computer is playing the turn of someone who is back: theirs again in a moment, so it is not to be skipped. */
  private get turnTaken(): boolean {
    const up = this.current.players.find((p) => p.owner)?.slot;
    return this.game.each === true && up !== undefined && this.takeover.isPending(up);
  }

  input(slot: number, i: PlayerInput): void {
    if (this.turnTaken && (i.kind === 'skip' || i.kind === 'swing')) return;
    if ((i.kind === 'use' || i.kind === 'power') && !this.current.hudScore.items && !this.current.bags) return; // no other match knows what that is
    if (this.inMatch(slot)) this.match.input(this.cfg.pair && slot === 0 ? this.acting : slot, i);
  }

  private setController(slot: number, c: 'human' | 'ai'): void {
    for (const s of this.slots) if (this.phoneSlot(s) === slot) this.match.setController(s, c);
  }

  /** Those whose phone has no button for their items (an older app). */
  setButtonless(slots: readonly number[]): void {
    this.match.setButtonless?.(this.slots.filter((s) => slots.includes(this.phoneSlot(s))));
  }

  /** How far the phone in `slot` and its player are from the match. */
  setReach(slot: number, r: Reach): void {
    for (const s of this.slots) if (this.phoneSlot(s) === slot) this.match.setReach?.(s, r);
  }

  /** The phone holding `slot` disconnected. */
  left(slot: number): void {
    if (!this.inMatch(slot)) return;
    this.takeover.leave(slot, this.clock);
    this.pause();
  }

  /** A phone (re)joined into `slot`: resumes a pause it caused, or takes the slot back at the next serve. */
  joined(slot: number, name: string): void {
    if (!this.inMatch(slot)) return;
    this.names.set(slot, name);
    this.takeover.rejoin(slot);
    this.pause();
  }

  private pause(): void {
    this.match.setPaused(this.takeover.paused || this.held.size > 0);
  }

  /** Stand still, or go on once nothing else holds it. */
  hold(on: boolean, why: 'sword' | 'line' = 'sword'): void {
    if (on) this.held.add(why);
    else this.held.delete(why);
    this.pause();
  }

  step(dt: number, nowMs?: number): GameEvent[] {
    if (!this.held.has('line')) this.clock += dt * 1000; // nobody can come back while this page cannot hear them
    for (const s of this.takeover.tick(this.clock)) this.setController(s, 'ai');
    this.pause();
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
    const { each } = this.game;
    const team = mine === null || each ? null : teamOf(mine);
    if (v.winner !== null) {
      const human = (s: number): boolean => this.cfg.controllers[s] === 'human';
      const alone = mine !== null && human(mine) && this.slots.every((s) => s === mine || (!each && teamOf(s) === team) || !human(s));
      const farewell = mine === null ? undefined : v.farewells?.get(mine) ?? v.farewell;
      return {
        type: 'state', screen: 'results', slot: mine, team, score: this.phoneScore(mine),
        prompt: null, banner: this.title(),
        debug: false,
        ...(alone ? { ask: true } : {}),
        ...(this.game.table && farewell ? { table: { do: 'watch' as const, lamps: [], items: [], aims: [], say: farewell } } : {}),
      };
    }
    const wait = this.waitingFor();
    const serve = !wait && mine !== null && v.serveWaitSlot !== null && !v.serveLater && this.phoneSlot(v.serveWaitSlot) === mine && this.isHuman(mine);
    const skip = !wait && mine !== null && v.skippable === true && !this.turnTaken && this.isHuman(mine);
    const steers = !wait && mine !== null && v.steering === mine && this.isHuman(mine);
    const lane: LaneTurn = serve ? 'throw' : steers ? 'steer' : skip ? 'skip' : 'watch';
    const bow: BowTurn = serve ? 'shoot' : lane === 'skip' ? 'skip' : 'watch';
    const sword: SwordTurn = mine !== null && this.isHuman(mine) ? 'fight' : 'watch';
    const prompt = !serve || v.pulls !== undefined || this.game.throws || this.game.bow ? null : this.game.serve === 'toss' ? 'serve' : 'serveSwing';
    const up = each ? v.players.find((p) => p.owner)?.slot : undefined;
    const table = this.game.table && !wait && mine !== null && this.isHuman(mine) ? v.phones?.get(mine) : undefined;
    const holds = mine === null ? undefined : v.bags?.get(mine) ?? v.hudScore.items?.[mine < 2 ? 0 : 1];
    // Where they go to different players only two of the same have a name together.
    const mix = holds && (!v.bags || holds.held[0] === holds.held[1]) && mixOf(holds.held);
    let banner: string | null = null;
    if (wait) banner = `Waiting for ${wait.name}\u2026`;
    else if (mine === null) banner = 'Watching';
    else if (this.takeover.isPending(mine)) banner = `You\u2019re back in at the next ${each || this.game.table ? 'turn' : this.game.sword ? 'round' : 'serve'}`;
    else if (up !== undefined && up !== mine && this.isHuman(up)) banner = `${this.names.get(up)}\u2019s turn`;
    else if (v.unaimed?.includes(mine)) banner = 'Point your sword at the other one';
    /** In their turn the phone is a bow, and not a sword (the app shows the sword first). */
    const pulls = !wait && mine !== null && v.pulls === mine && this.isHuman(mine);
    const how = (mine === null ? undefined : v.hows?.get(mine)) ?? this.game.moves?.how;
    const pad = !wait && mine !== null && this.isHuman(mine) ? v.pads?.get(mine) : undefined;
    return {
      type: 'state', screen: wait ? 'paused' : 'match', slot: mine, team,
      score: this.phoneScore(mine), prompt, banner,
      // For now, so that the numbers a throw is judged by can be fitted to real ones.
      debug: this.game.throws === true,
      ...(this.game.throws ? { lane } : {}),
      ...(this.game.bow ? { bow } : pulls ? { bow: 'shoot' as const } : {}),
      ...(!pulls && (this.game.sword || this.game.moves) ? { sword } : {}),
      ...(how ? { how } : {}),
      ...(pad ? { pad } : {}),
      ...(table ? { table } : {}),
      ...(holds && !wait && this.isHuman(mine!) ? { items: { held: [...holds.held], ...(holds.set ? { set: true as const } : {}), ...(mix ? { mix } : {}), ...(holds.power >= 100 ? { full: true as const } : {}), ...(holds.great ? { great: true as const } : {}), ...(v.sent?.slot === mine ? { sent: [...v.sent.items], from: v.sent.from.map((s) => this.playerNames().get(s) ?? '').join(' & ') } : {}) } } : {}),
      ...(this.game.dropShot && !wait && mine !== null && this.isHuman(mine) ? { drop: true } : {}),
    };
  }
}
