import type { GameBoard } from '../../core/game.ts';
import { tongue } from '../../core/lang.ts';
import { PLAYER_COLORS, TEAM_COLORS } from '../../core/render/player.ts';
import { createTellingBoard, type Line } from '../../core/stage/panel.ts';
import { el } from '../../core/ui.ts';
import type { Word } from '../../core/words.ts';
import type { ManView, SendokView } from './match.ts';
import { gustAt } from './race.ts';
import { S } from './rules.ts';

type Names = ReadonlyMap<number, string>;

/** Whose marble the hand of `seat` carries now. */
function mine(p: SendokView, seat: number): ManView | undefined {
  const all = p.men.filter((m) => m.hand === seat);
  return all.find((m) => m.does !== 'wait' && !(p.relay && m.slot % 2 === 0 && m.does === 'done')) ?? all.at(-1);
}

/** What to say of the last thing that happened. `seat`: who alone sits here, and is "you"; with several people there is only who it was. */
export function newsOf(p: SendokView, names: Names, seat: number | null): { say: Line; good: boolean | null } | null {
  const e = p.news;
  if (!e) return null;
  const parts = { name: names.get(e.slot) ?? '', name2: names.get(e.slot ^ 1) ?? '', n: e.n };
  if (e.is === 'go') return { say: 'sdGo', good: true };
  if (e.is === 'heat') return { say: { key: 'sdHeat', parts }, good: true };
  if (e.is === 'final') return { say: 'sdFinal', good: true };
  const own = seat !== null && p.men[e.slot]!.hand === seat;
  if (e.is === 'done' && e.n === 1 && p.relay && seat !== null && e.slot >> 1 === seat >> 1) return { say: 'sdFirst', good: true };
  if (seat !== null && !own && e.is !== 'done') return null; // that is somebody else's trouble
  const say = (key: Word, by: Word, good: boolean): { say: Line; good: boolean | null } => ({ say: { key: own ? key : by, parts }, good: seat === null ? null : own ? good : false });
  switch (e.is) {
    case 'dropped': return say('sdDropped', 'sdDroppedBy', false);
    case 'edge': return own ? { say: 'sdEdge', good: false } : null;
    case 'again': return own ? { say: 'sdAgain', good: true } : null;
    case 'bounce': return own ? { say: 'sdBounce', good: false } : null;
    case 'close': return own ? { say: 'sdClose', good: true } : null;
    case 'pass': return say('sdPassNow', 'sdPassBy', true);
    case 'over': return say('sdOver', 'sdOverBy', true);
    case 'done': return e.n === 1 ? say('sdFirst', 'sdFirstBy', true) : say('sdDone', 'sdDoneBy', true);
  }
}
/** What to do at this moment, for whoever sits here. */
export function tipOf(p: SendokView, seat: number | null): Line | null {
  const keys = seat !== null && p.keys.includes(seat);
  if (p.phase === 'still') return keys ? 'sdTipReady' : 'sdTipStill';
  if (p.phase !== 'race') return null;
  const m = seat === null ? undefined : mine(p, seat);
  const walks = keys ? 'sdTipKeys' : 'sdTipWalk';
  if (!m) return walks;
  const far = Math.hypot(m.mx, m.my);
  switch (m.does) {
    case 'wait': return 'sdTipWait';
    case 'done': return p.relay ? null : 'sdTipWatch';
    case 'lost': case 'home': case 'put': return keys ? 'sdTipHomeKeys' : 'sdTipHome';
    case 'pass': return 'sdTipPass';
    case 'turn': return 'sdTipTurn';
    default:
  }
  if (far > 0.8) return 'sdTipEdge';
  if (p.way === 'cones' && m.z > 0.6 && m.z < S.long - 1) return 'sdTipCurve';
  if (p.way === 'wild' && m.z > S.plank[0] - 1.2 && m.z < S.plank[1]) return 'sdTipPlank';
  if (gustAt(p.way, m.z + 0.5) > 0) return 'sdTipGust';
  return m.v > S.walk + 0.1 ? 'sdTipRun' : walks;
}

/** The spoon of everyone who plays here, from above: where the marble is, and how near to the rim. */
function createBowls(): { root: HTMLElement; update(p: SendokView, names: Names, seat: number | null): void } {
  const root = el('div', 'sendok-bowls');
  let shape = '';
  let all: { hand: number; bowl: HTMLElement; marble: HTMLElement }[] = [];
  return {
    root,
    update(p, names, seat) {
      const hands = seat !== null ? [seat] : p.men.filter((m) => p.people[m.slot]).map((m) => m.slot);
      const now = JSON.stringify([hands, hands.map((h) => names.get(h)), tongue().lang]);
      if (now !== shape) {
        shape = now;
        all = hands.map((hand) => { const marble = el('i'); return { hand, marble, bowl: el('div', 'sendok-bowl', '', [el('span', '', hands.length > 1 ? names.get(hand) ?? '' : tongue().say('sdSpoon')), el('b', '', '', [marble])]) }; });
        root.replaceChildren(...all.map((b) => b.bowl));
      }
      root.hidden = p.phase === 'over' || p.phase === 'rest';
      for (const { hand, bowl, marble } of all) {
        const m = mine(p, hand);
        const on = m !== undefined && ['go', 'turn', 'pass'].includes(m.does);
        const far = m ? Math.hypot(m.mx, m.my) : 0;
        marble.hidden = !on;
        marble.style.background = PLAYER_COLORS[hand]!;
        if (m) { marble.style.left = `${50 + m.mx * 40}%`; marble.style.top = `${50 - m.my * 40}%`; }
        bowl.classList.toggle('edge', on && far > 0.8);
        bowl.classList.toggle('hangs', on && m.hung > 0 && far > 0.9);
      }
    },
  };
}

export function createSendokBoard(): GameBoard {
  const bowls = createBowls();
  let seated: number | null = null;
  return createTellingBoard<SendokView>((p, here) => {
    seated = here ?? p.alone;
    const middle = `${p.heat}/${p.heats}`;
    if (p.relay) return { rows: [0, 2].map((s) => ({ slot: s, name: s ? 'sideBlue' as const : 'sideOrange' as const, color: TEAM_COLORS[s >> 1]!, points: String(p.points[s]) })), middle };
    const most = Math.max(...p.points);
    return { rows: p.points.map((n, slot) => ({ slot, color: PLAYER_COLORS[slot]!, points: String(n), hot: most > 0 && n === most })), middle };
  }, (p, names, here) => {
    const seat = here ?? p.alone;
    const news = newsOf(p, names, seat);
    return { news: news && { no: p.news!.no, ...news }, tip: tipOf(p, seat), rule: p.heat === 1 && p.phase !== 'over' ? (p.relay ? 'sdRuleRelay' : 'sdRule') : null };
  }, { root: bowls.root, update(p, names) { bowls.update(p, names, seated); } });
}
