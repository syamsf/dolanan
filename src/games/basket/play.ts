import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { blendBasket } from './blend.ts';
import { BasketMatch, type BasketView } from './match.ts';
import { createBasketScene } from './render/scene.ts';
import { LEVELS, SHOT } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new BasketMatch(c),
  createScene: createBasketScene,
  createBoard: () => createStageBoard<BasketView>((v) => ({
    rows: ([0, 1] as const).map((t) => ({ slot: t * 2, name: t ? 'sideBlue' as const : 'sideOrange' as const, color: TEAM_COLORS[t], points: String(v.points[t]), on: v.phase !== 'over' && (v.ball.by < 2 ? 0 : 1) === t })),
    middle: v.phase === 'over' ? '' : String(Math.ceil(v.left)), soon: v.phase === 'play' && (v.left < 10 || v.clock < 4),
  })),
  blend: blendBasket as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], shot: SHOT }),
};
