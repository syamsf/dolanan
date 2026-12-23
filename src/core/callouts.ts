import { TEAM_NAME, type GameEvent } from './game.ts';

/** A rally of this many hits is celebrated when it ends. */
export const LONG_RALLY = 8;

/** Counts the rally and picks the big message for each point. */
export class Callouts {
  private hits = 0;

  /** Hits since the serve, the serve included. Stays through the point, until the next serve is due. */
  get rally(): number {
    return this.hits;
  }

  /**
   * One frame's events: the message to show, or null. `atServe`: the match now waits for a serve.
   * `solo`: one player against the AI, so points are told from their side (team A).
   */
  take(events: GameEvent[], atServe: boolean, solo: boolean): string | null {
    let toast: string | null = null;
    let point: string | null = null;
    for (const e of events) {
      if (e.type === 'hit') this.hits++;
      else if (e.type === 'toast') toast = e.text;
      else if (e.type === 'point') point = this.pointText(e.team, solo);
    }
    if (atServe) this.hits = 0;
    return toast ?? point;
  }

  private pointText(team: 0 | 1, solo: boolean): string {
    if (this.hits >= LONG_RALLY) return `${this.hits}-shot rally!`;
    if (!solo) return `Point, ${TEAM_NAME[team]}`;
    return team === 0 ? 'Your point!' : 'Rival scores';
  }
}
