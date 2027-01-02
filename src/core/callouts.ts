import type { View } from './follow.ts';
import { TEAM_NAME, type GameEvent } from './game.ts';

/** A rally of this many hits is celebrated when it ends. */
export const LONG_RALLY = 8;

/** A big message, and the team it is good news for: who won the point, if one was won. `other`: what the other team reads instead. `note`: smaller, below it. `big`: a great moment. */
export interface Callout { text: string; team: 0 | 1 | null; other?: string; /** each half of a split screen has its own */ each?: true; note?: string; big?: boolean }

/** The words of `c` for a screen that shows `views`: `other` is for one that shows only the other team's. */
export const calloutFor = ({ text, team, other }: Callout, views: readonly View[]): string =>
  (other !== undefined && views.length === 1 && views[0]!.camera === 'solo' && views[0]!.side !== team ? other : text);

/** ... and for each half of a screen that is split between the two teams; null where one message is for all of it. */
export const halvesFor = ({ text, team, other, each }: Callout, views: readonly View[]): readonly string[] | null =>
  (each && other !== undefined && views.length === 2 && views[0]!.side !== views[1]!.side ? views.map((v) => (v.side === team ? text : other)) : null);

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
  take(events: readonly GameEvent[], atServe: boolean, solo: boolean): Callout | null {
    let toast: Callout | null = null;
    let point: Callout | null = null;
    for (const e of events) {
      if (e.type === 'hit') this.hits++;
      else if (e.type === 'toast') toast = { text: e.text, team: e.team ?? null, ...(e.other === undefined ? {} : { other: e.other }), ...(e.each ? { each: true as const } : {}), ...(e.note === undefined ? {} : { note: e.note }), ...(e.big ? { big: true } : {}) };
      else if (e.type === 'point') point = { text: this.pointText(e.team, solo), team: e.team };
    }
    if (atServe) this.hits = 0;
    return toast === null ? point : { ...toast, team: point?.team ?? toast.team };
  }

  private pointText(team: 0 | 1, solo: boolean): string {
    if (this.hits >= LONG_RALLY) return `${this.hits}-shot rally!`;
    if (!solo) return `Point, ${TEAM_NAME[team]}`;
    return team === 0 ? 'Your point!' : 'Rival scores';
  }
}
