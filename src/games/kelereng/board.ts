import type { GameBoard } from '../../core/game.ts';
import { tongue, type Say } from '../../core/lang.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { createCards } from '../../core/stage/cards.ts';
import { createTellingBoard } from '../../core/stage/panel.ts';
import type { Word } from '../../core/words.ts';
import type { KelerengView } from './match.ts';
import { SUIT, TIMES } from './rules.ts';

type Names = ReadonlyMap<number, string>;
/** So many at once are a great throw. */
const GREAT = 6;

/** What to say of the last thing that happened. `seat`: who alone sits here, and is "you"; with several people there is only who did it. */
export function newsOf(p: KelerengView, names: Names, seat: number | null): { say: Say; good: boolean | null } | null {
  const e = p.news;
  if (!e) return null;
  const [mine, me] = [e.by === seat, e.whose === seat && seat !== null];
  const parts = { name: names.get(e.by) ?? '', name2: e.whose === null ? '' : names.get(e.whose) ?? '', n: e.n };
  const say = (key: Word, good: boolean | null = null): { say: Say; good: boolean | null } => ({ say: { key, parts }, good });
  switch (e.is) {
    case 'first': return mine ? say('klFirst', true) : say('klFirstBy');
    case 'again': return mine ? say('klHead', false) : say('klHeadBy');
    case 'thrice': return mine ? say('klThrice', false) : say('klThriceBy');
    case 'row': return mine ? say(e.n >= GREAT ? 'klGreat' : 'klRow', true) : say('klRowBy');
    case 'head': return mine ? say('klAll', true) : say('klAllBy', seat === null ? null : false);
    case 'rest': return mine ? say('klRest', true) : say('klRestBy');
    case 'steal': return mine ? say('klSteal', true) : me ? say('klStolen', false) : say('klStealBy');
    case 'out': return me ? say('klOut', false) : say('klOutBy', mine ? true : null);
    case 'safe': return mine ? say('klSafe', true) : say('klSafeBy', true);
    case 'hunt': return say('klHunt', true);
    case 'round': return say(p.shown < 1 && e.n >= p.rounds ? 'klLast' : 'klRound', true);
    case 'missed': return mine ? say('klMissed', false) : say('klMissedBy');
    default: return null;
  }
}

/** What to do at this moment, for whoever throws here; or whose turn it is. */
export function tipOf(p: KelerengView, names: Names, seat: number | null): Say | null {
  if (p.phase === 'suit' || p.phase === 'show' || p.phase === 'over') return null;
  const parts = { name: names.get(p.turn) ?? '' };
  if (!p.people[p.turn] || (seat !== null && seat !== p.turn)) return { key: 'klTipWait', parts };
  if (p.phase !== 'aim') return null;
  const key: Word = p.power !== null ? (!p.throws || p.keys.includes(p.turn) ? 'klTipHard' : p.shown < 1 ? 'klTipBlind' : 'klTipFar') : p.throws ? (p.last ? 'klTipLast' : 'klTipThrow') : p.hunt ? 'klTipHunt' : p.prey ? 'klTipPrey' : 'klTipFlick';
  return { key };
}

export function createKelerengBoard(): GameBoard {
  const cards = createCards<KelerengView>((p) => {
    const t = tongue();
    return {
      title: t.say('klSuit'), how: 'klSuitHow', left: Math.max(0, Math.ceil(TIMES.suit - p.since)),
      offers: p.phase !== 'suit' ? [] : p.people.flatMap((person, slot) => (person && !p.picked[slot] ? [{ slot, color: PLAYER_COLORS[slot]!, at: -1, cards: SUIT.map((key) => ({ key, name: t.say(key), what: t.say(`${key}Beats`) })) }] : [])),
      power: p.people[p.turn] ? p.power : null,
    };
  });
  return createTellingBoard<KelerengView>((p) => {
    const most = Math.max(...p.hands);
    return {
      rows: p.points.map((n, slot) => ({ slot, color: PLAYER_COLORS[slot]!, points: String(n), on: slot === p.turn && ['aim', 'swing', 'roll'].includes(p.phase), hot: most > 0 && p.hands[slot] === most })),
      middle: `${p.round}/${p.rounds}`,
    };
  }, (p, names, seat) => {
    const news = newsOf(p, names, seat);
    const begun = p.phase !== 'suit' && p.phase !== 'show' && p.phase !== 'over';
    return { news: news && { no: p.news!.no, ...news }, tip: tipOf(p, names, seat), up: p.power !== null, rule: p.round === 1 && begun ? 'klRule' : null };
  }, cards);
}
