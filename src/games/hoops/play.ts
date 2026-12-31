import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { blendHoops } from './blend.ts';
import { HoopsMatch, type HoopsView } from './match.ts';
import { createHoopsScene } from './render/scene.ts';
import { FIRE, LEVELS, SHOT } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new HoopsMatch(c),
  createScene: createHoopsScene,
  createBoard: () => createStageBoard<HoopsView>((v) => ({
    rows: v.shooters.map((s) => ({ slot: s.slot, color: PLAYER_COLORS[s.slot]!, points: String(s.points), hot: s.streak >= FIRE })),
    middle: v.phase === 'over' ? '' : String(Math.ceil(v.left)), soon: v.phase === 'play' && v.left < 4,
  })),
  blend: blendHoops as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], shot: SHOT }),
};
