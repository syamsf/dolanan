import { sideOf } from '../../core/follow.ts';
import type { GameBoard } from '../../core/game.ts';
import { tongue } from '../../core/lang.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createCards } from '../../core/stage/cards.ts';
import { createTellingBoard, type Line } from '../../core/stage/panel.ts';
import { el } from '../../core/ui.ts';
import type { Word } from '../../core/words.ts';
import { createCount } from './count.ts';
import type { BattingView, Side } from './match.ts';
import { B } from './rules.ts';

type Names = ReadonlyMap<number, string>;
const BASE: readonly Word[] = ['btOut', 'btSingle', 'btDouble', 'btTriple'];

/** What to say of the last thing that happened. `seat`: who alone sits here, and is "you"; with several people there is only who it was. */
export function newsOf(p: BattingView, names: Names, seat: number | null): { say: Line; good: boolean | null } | null {
  const e = p.news;
  if (!e) return null;
  const mine = seat === null ? null : sideOf(seat) === e.side;
  const parts = { name: names.get(e.side * 2) ?? '', name2: names.get((1 - e.side) * 2) ?? '', n: e.n };
  /** `good`: for whoever bats. */
  const say = (key: Word, good: boolean): { say: Line; good: boolean | null } => ({ say: { key, parts }, good: mine === null ? null : mine === good });
  switch (e.is) {
    case 'perfect': return mine === false ? null : say('btPerfect', true);
    case 'miss': return say('btMiss', false);
    case 'strike': return say('btStrike', false);
    case 'looked': return say(mine ? 'btLooked' : 'btStrike', false);
    case 'ball': return say(mine ? 'btBall' : 'btBallBy', true);
    case 'walk': return say(mine ? 'btWalk' : 'btWalkBy', true);
    case 'struck': return say(mine ? 'btStruck' : 'btStruckBy', false);
    case 'foul': return say('btFoul', false);
    case 'caught': return say(mine ? 'btCaught' : 'btCaughtBy', false);
    case 'out': return say(e.n > 1 ? 'btOutOn' : mine ? 'btOut' : 'btOutBy', false);
    case 'dropped': return say(mine ? 'btDropped' : 'btDroppedBy', true);
    case 'two': return say('btTwoOut', false);
    case 'hit': return say(mine ? BASE[e.n]! : 'btHitBy', true);
    case 'home': return say('btHome', true);
    case 'take': return say('btTake', true);
    case 'fooled': return say('btFooled', false);
    case 'let': return say('btLet', false);
    case 'far': return say((['btOne', 'btOne', 'btTwo', 'btThree'] as const)[e.n]!, true);
    case 'short': return say('btShort', false);
    case 'most': return { say: { key: mine === null ? 'btMostBy' : mine ? 'btMostBat' : 'btMostPitch', parts }, good: mine };
    case 'turn': case 'last': case 'extra': {
      const first = e.is === 'extra' && p.half === 1;
      if (first) return { say: 'btExtra', good: true };
      return { say: { key: mine === null ? 'btBatsBy' : !mine ? 'btPitchNow' : e.is === 'last' ? 'btLastBat' : 'btBatNow', parts }, good: true };
    }
    // Of a throw: for whoever pitched.
    case 'threwWell': return mine ? null : { say: 'btThrewWell', good: mine === null ? null : true };
    case 'threw': return mine ? null : { say: 'btThrew', good: mine === null ? null : true };
    case 'threwBadly': return mine ? null : { say: 'btThrewBadly', good: mine === null ? null : false };
  }
}
/** What to do at this moment, for whoever sits here; with several people, who bats and who pitches. */
export function tipOf(p: BattingView, names: Names, seat: number | null): Line | null {
  const pitcher = (1 - p.half) as Side;
  if (p.phase === 'play') {
    const mine = seat === null ? null : sideOf(seat) === p.half;
    const runs = p.pump !== null && p.runners.some((r) => !r.out && !r.home && r.at < r.to);
    const by = (on: Side, one: Word, name: Word): Line | null => (seat === null ? { key: name, parts: { name: names.get(on * 2) ?? '' } } : sideOf(seat) === on ? one : null);
    if (mine !== true && (p.grab || p.throws)) return by(pitcher, p.grab ? 'btTipCatch' : 'btTipOn', p.grab ? 'btTipCatchBy' : 'btTipOnBy');
    return runs && mine !== false ? by(p.half, seat !== null && p.keys.includes(seat) ? 'btTipRunKeys' : 'btTipRun', 'btTipRunBy') : null;
  }
  if (!['pick', 'wind', 'pitch'].includes(p.phase)) return null;
  if (seat === null) return p.people[pitcher] || p.people[p.half] ? { key: p.phase === 'pick' ? 'btTipPicks' : 'btTipBy', parts: { name: names.get(p.half * 2) ?? '', name2: names.get(pitcher * 2) ?? '' } } : null;
  if (sideOf(seat) === p.half) return p.phase === 'pick' ? { key: 'btTipWait', parts: { name2: names.get(pitcher * 2) ?? '' } } : p.contest ? 'btTipFar' : 'btTipBat';
  return p.phase === 'pick' ? 'btTipPick' : p.phase === 'wind' && !p.threw ? 'btTipThrow' : null;
}

export function createBattingBoard(): GameBoard {
  const count = createCount();
  // Only for somebody alone against the computer: whoever bats here must not see what is chosen.
  const cards = createCards<BattingView>((p) => {
    const t = tongue();
    const side = (1 - p.half) as Side;
    return { title: t.say('btPick'), how: 'btPickHow', left: Math.max(0, Math.ceil(B.picks - p.since)), offers: p.phase === 'pick' && p.alone === side * 2 ? [{ slot: side * 2, color: TEAM_COLORS[side], at: -1, cards: p.picks.map((key) => ({ key, name: t.say(key), what: t.say(`${key}Does`) })) }] : [], power: p.pump !== null && p.runners.some((r) => r.v > 0.5) ? p.pump : null };
  });
  return createTellingBoard<BattingView>((p) => ({
    rows: ([0, 1] as Side[]).map((s) => ({ slot: s * 2, color: TEAM_COLORS[s], points: String(p.points[s]), on: p.phase !== 'over' && p.half === s })),
    middle: p.contest ? `${Math.min(p.n + 1, B.pitches)}/${B.pitches}` : `${p.inning}/${p.innings}`,
  }), (p, names, here) => {
    const seat = here ?? p.alone;
    const news = newsOf(p, names, seat);
    const first = p.contest ? p.n < 3 : p.inning === 1;
    return { news: news && { no: p.news!.no, ...news }, tip: tipOf(p, names, seat), rule: first && p.phase !== 'over' && p.phase !== 'pick' ? (p.contest ? 'btRuleFar' : 'btRule') : null, low: true };
  }, { root: el('div', 'stage-both', '', [cards.root, count.root]), update(p, names) { cards.update(p, names); count.update(p); } });
}
