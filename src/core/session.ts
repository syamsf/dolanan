import type { HostToPhone } from '../shared/protocol.ts';
import { Match, type MatchConfig, type MatchEvent, type MatchView, type PlayerInput } from '../games/tennis/match.ts';
import { TEAM_NAME } from './game.ts';
import { Takeover } from './takeover.ts';

export type PhoneState = Extract<HostToPhone, { type: 'state' }>;

export { TEAM_NAME };

const teamOf = (slot: number): 0 | 1 => (slot < 2 ? 0 : 1);

/**
 * One match and the humans playing it: routes inputs by slot, runs the disconnect →
 * pause → AI takeover → rejoin flow, and says what each phone should show.
 */
export class MatchSession {
  private readonly match: Match;
  private readonly takeover: Takeover;
  private readonly slots: number[];
  private readonly names = new Map<number, string>();
  private current: MatchView;
  /** Match time in ms: advances only while the loop runs, so a hidden tab doesn't burn the takeover wait. */
  private clock = 0;

  /** `names`: the human player in each slot. */
  constructor(readonly cfg: MatchConfig, names: Record<number, string>) {
    this.match = new Match(cfg);
    this.slots = cfg.mode === 'doubles' ? [0, 1, 2, 3] : [0, 2];
    const humans = this.slots.filter((s) => cfg.controllers[s] === 'human');
    this.takeover = new Takeover(humans);
    for (const s of humans) this.names.set(s, names[s] ?? `Player ${s + 1}`);
    this.current = this.match.view;
  }

  get view(): MatchView {
    return this.current;
  }

  inMatch(slot: number): boolean {
    return this.slots.includes(slot);
  }

  isHuman(slot: number): boolean {
    return this.takeover.isHuman(slot);
  }

  input(slot: number, i: PlayerInput): void {
    if (this.inMatch(slot)) this.match.input(slot, i);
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

  step(dt: number, nowMs?: number): MatchEvent[] {
    this.clock += dt * 1000;
    for (const s of this.takeover.tick(this.clock)) this.match.setController(s, 'ai');
    this.match.setPaused(this.takeover.paused);
    for (const s of this.takeover.promote(this.current.phase)) this.match.setController(s, 'human');
    const events = this.match.step(dt, nowMs);
    this.current = this.match.view;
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
    if (v.score.winner !== null) {
      return {
        type: 'state', screen: 'results', slot: mine, team, score: v.gamesLabel,
        prompt: null, banner: `${TEAM_NAME[v.score.winner]} wins!`,
      };
    }
    const wait = this.waitingFor();
    const serve = !wait && mine !== null && v.phase === 'serveWait' && v.serverSlot === mine && this.isHuman(mine);
    let banner: string | null = null;
    if (wait) banner = `Waiting for ${wait.name}\u2026`;
    else if (mine === null) banner = 'Watching';
    else if (this.takeover.isPending(mine)) banner = 'You\u2019re back in at the next serve';
    return {
      type: 'state', screen: wait ? 'paused' : 'match', slot: mine, team,
      score: `${v.gamesLabel}  ${v.pointLabel}`, prompt: serve ? 'serve' : null, banner,
    };
  }
}
