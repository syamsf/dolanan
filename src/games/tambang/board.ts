import type { GameBoard } from '../../core/game.ts';
import { sideOf } from '../../core/follow.ts';
import { tongue } from '../../core/lang.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createTellingBoard, type Line } from '../../core/stage/panel.ts';
import type { Word } from '../../core/words.ts';
import type { TambangView } from './match.ts';
import { T } from './rules.ts';
import type { Side } from './tug.ts';

type Names = ReadonlyMap<number, string>;
/** A side: its player, or its colour when there are two. */
const called = (p: TambangView, side: Side, names: Names): string => (p.men.length > 2 ? tongue().say(side ? 'sideBlue' : 'sideOrange') : names.get(side * 2) ?? '');

/** What to say of the last thing that happened. `seat`: who alone sits here, and is "you"; with several people there is only who it was. */
export function newsOf(p: TambangView, names: Names, seat: number | null): { say: Line; good: boolean | null } | null {
  const e = p.news;
  if (!e) return null;
  const mine = seat === null ? null : sideOf(seat) === e.side;
  const parts = { name: called(p, e.side, names) };
  const say = (ours: Word, theirs: Word | null, by: Word, good: boolean): { say: Line; good: boolean | null } | null => {
    const key = mine === null ? by : mine ? ours : theirs;
    return key && { say: { key, parts }, good: mine === null ? null : mine === good };
  };
  switch (e.is) {
    case 'go': return { say: 'ttGo', good: true };
    case 'held': return say('ttHeld', 'ttHeldThem', 'ttHeldBy', true);
    case 'slip': return say('ttSlipMe', 'ttSlip', 'ttSlipBy', false);
    case 'caught': return mine ? { say: 'ttCaught', good: true } : null;
    case 'edge': return say('ttEdgeMe', 'ttEdge', 'ttEdgeBy', false);
    case 'won': return say('ttWon', 'ttLost', 'ttWonBy', true);
    case 'tired': return e.slot === seat ? { say: 'ttTired', good: false } : null;
  }
}

/** What to do at this moment, for whoever sits here. */
export function tipOf(p: TambangView, seat: number | null): Line | null {
  if (p.phase === 'ready') return 'ttTipReady';
  if (p.phase !== 'pull') return null;
  const me = p.men.find((m) => m.slot === seat);
  if (!me) return 'ttTipAll';
  const them = (1 - sideOf(me.slot)) as Side;
  const open = p.opens[them];
  const keys = p.keys.includes(me.slot);
  if (me.does === 'slide') return keys ? 'ttTipSlideKeys' : 'ttTipSlide';
  if (open !== null && open <= 0 && me.does !== 'open') return 'ttTipNow';
  if (me.does === 'brace') return 'ttTipBrace';
  if (p.comes[them] && me.does !== 'heave') return keys ? 'ttTipComeKeys' : 'ttTipCome';
  if (me.does === 'open') return 'ttTipOpen';
  if (me.tired) return 'ttTipRest';
  return p.men.filter((m) => sideOf(m.slot) === them).every((m) => m.tired) ? 'ttTipTired' : 'ttTipStill';
}

export const createTambangBoard = (): GameBoard => createTellingBoard<TambangView>((p, here) => {
  const seat = here ?? p.alone;
  const home = seat === null ? 0 : sideOf(seat);
  const breath = (side: Side): number => {
    const own = p.men.find((m) => m.slot === seat);
    if (own && side === home) return own.breath;
    const all = p.men.filter((m) => sideOf(m.slot) === side);
    return all.reduce((n, m) => n + m.breath, 0) / all.length;
  };
  const left = Math.max(0, Math.ceil(T.sec - p.t));
  return {
    rows: ([home, 1 - home] as Side[]).map((s) => ({
      slot: s * 2, ...(p.men.length > 2 ? { name: s ? 'sideBlue' as const : 'sideOrange' as const } : {}), color: TEAM_COLORS[s], points: String(p.wins[s]),
      bars: [{ k: breath(s), color: breath(s) < T.tired ? '#ff5a3c' : '#5fd08a', label: 'breath' as const }],
    })),
    middle: p.phase === 'pull' ? String(left) : `${p.pull}/${p.pulls}`, soon: p.phase === 'pull' && left <= 10,
  };
}, (p, names, here) => {
  const seat = here ?? p.alone;
  const news = newsOf(p, names, seat);
  return { news: news && { no: p.news!.no, ...news }, tip: tipOf(p, seat), rule: p.pull === 1 && p.phase !== 'over' ? 'ttRule' : null, low: true };
});
