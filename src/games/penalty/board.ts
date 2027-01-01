import { sideOf } from '../../core/follow.ts';
import type { GameBoard } from '../../core/game.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createTellingBoard, type Line } from '../../core/stage/panel.ts';
import type { Word } from '../../core/words.ts';
import type { PenaltyView, Side } from './match.ts';
import { P } from './rules.ts';

type Names = ReadonlyMap<number, string>;

/** What to say of the last thing that happened. `seat`: who alone sits here, and is "you"; with several people there is only who it was. */
export function newsOf(p: PenaltyView, names: Names, seat: number | null): { say: Line; good: boolean | null } | null {
  const e = p.news;
  if (!e) return null;
  const mine = seat === null ? null : sideOf(seat) === e.side;
  const parts = { name: names.get(e.side * 2) ?? '', name2: names.get((1 - e.side) * 2) ?? '' };
  const say = (key: Word, good: boolean): { say: Line; good: boolean | null } => ({ say: { key, parts }, good: mine === null ? null : mine === good });
  switch (e.is) {
    case 'goal': return say(mine ? 'pnGoal' : 'pnGoalBy', true);
    case 'rocket': return say(mine ? 'pnRocket' : 'pnRocketBy', true);
    case 'corner': return say(mine ? 'pnCorner' : 'pnGoalBy', true);
    case 'saved': return say(mine === null ? 'pnSavedBy' : mine ? 'pnSaved' : 'pnYouSave', false);
    case 'tip': return say('pnTip', false);
    case 'post': return say('pnPost', false);
    case 'wide': return say('pnWide', false);
    case 'over': return say('pnOver', false);
    case 'bent': return say(mine ? 'pnBent' : 'pnBentBy', true);
    case 'early': return say('pnEarly', true);
    case 'sudden': return { say: 'pnSudden', good: true };
  }
}
/** What to do at this moment, for whoever sits here. */
export function tipOf(p: PenaltyView, names: Names, seat: number | null): Line | null {
  if (p.phase === 'after' || p.phase === 'over') return null;
  if (seat === null) return { key: 'pnTipBy', parts: { name: names.get(p.who * 2) ?? '', name2: names.get((1 - p.who) * 2) ?? '' } };
  if (sideOf(seat) !== p.who) return p.phase === 'fly' ? (p.dive ? null : 'pnTipDive') : 'pnTipKeep';
  if (p.phase === 'aim') return p.keys.includes(seat) ? 'pnTipAimKeys' : 'pnTipAim';
  if (p.phase === 'fly' || p.set) return p.bent || p.goal !== null ? null : p.keys.includes(seat) ? 'pnTipBendKeys' : 'pnTipBend';
  return p.phase !== 'run' ? null : p.held > P.shaky - 0.2 ? 'pnTipShaky' : 'pnTipHold';
}

export const createPenaltyBoard = (): GameBoard => createTellingBoard<PenaltyView>((p) => {
  // One by one there are only the lamps of these.
  const tries = Math.max(p.each, p.kicks[0].length, p.kicks[1].length);
  const from = tries > p.each ? p.each : 0;
  const n = p.kicks[p.who].length + (p.phase === 'after' || p.phase === 'over' ? 0 : 1);
  return {
    rows: ([0, 1] as Side[]).map((s) => ({
      slot: s * 2, color: TEAM_COLORS[s], points: String(p.kicks[s].filter(Boolean).length), on: p.phase !== 'over' && p.who === s,
      lamps: Array.from({ length: Math.min(8, tries - from) }, (_, i) => p.kicks[s][from + i] ?? null),
    })),
    middle: n > p.each ? `+${n - p.each}` : `${Math.max(1, n)}/${p.each}`,
  };
}, (p, names, here) => {
  const seat = here ?? p.alone;
  const news = newsOf(p, names, seat);
  return { news: news && { no: p.news!.no, ...news }, tip: tipOf(p, names, seat), rule: p.kick <= 2 && p.phase !== 'over' ? 'pnRule' : null, low: true };
});
