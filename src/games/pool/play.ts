import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { createCards } from '../../core/stage/cards.ts';
import { PICKING } from '../../core/stage/pick.ts';
import { blendPool } from './blend.ts';
import { PoolMatch, type PoolView } from './match.ts';
import { createPoolScene } from './render/scene.ts';
import { AIM, CHARMS, LEVELS, type Charm } from './rules.ts';

const card = (key: Charm): { key: string; name: string; what: string } => ({ key, ...CHARMS[key] });
/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new PoolMatch(c),
  createScene: createPoolScene,
  createBoard: () => createStageBoard<PoolView>((v) => ({
    rows: ([0, 1] as const).map((t) => ({ slot: t * 2, color: TEAM_COLORS[t], points: `${v.of - v.left[t]}/${v.of}`, on: v.turn === t && v.phase !== 'over' && v.phase !== 'pick' })),
  }), createCards<PoolView>((v) => {
    const aims = v.people[v.turn] && (v.phase === 'aim' || v.phase === 'strike');
    return {
      title: 'Choose a charm',
      left: Math.max(0, Math.ceil(PICKING.sec - v.since)),
      offers: v.offers.flatMap((o, t) => (o && v.people[t] ? [{ slot: t * 2, color: TEAM_COLORS[t as 0 | 1], cards: o.map(card), at: v.at[t]! }] : [])),
      hands: v.phase === 'pick' || v.phase === 'over' ? [] : v.held.map((own, t) => ({ slot: t * 2, color: TEAM_COLORS[t as 0 | 1], mine: v.turn === t && v.phase !== 'show', cards: own.map((c) => ({ ...card(c), on: v.used === c && v.turn === t })) })),
      spin: aims ? { x: v.shot.side, y: v.shot.top } : null,
      power: aims ? v.shot.power : null,
    };
  })),
  blend: blendPool as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], aim: AIM }),
};
