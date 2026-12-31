import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { blendGolf } from './blend.ts';
import { createGolfPanel } from './board.ts';
import { HolesMatch } from './holes.ts';
import type { GolfView } from './links.ts';
import { PinsMatch } from './pins.ts';
import { createGolfScene } from './render/scene.ts';
import { CLUB, HAND, LEVELS } from './rules.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => (c.special ? new HolesMatch(c) : new PinsMatch(c)),
  createScene: createGolfScene,
  createBoard: () => createStageBoard<GolfView>((v) => {
    const best = Math.max(...v.golfers.map((o) => o.points));
    return {
      rows: v.golfers.map((o) => ({ slot: o.slot, color: PLAYER_COLORS[o.slot]!, points: String(o.points), on: v.who === o.slot, hot: v.way === 'pins' && best > 0 && o.points === best })),
      middle: v.left === null || v.phase !== 'aim' ? '' : String(Math.ceil(v.left)), soon: v.left !== null && v.left < 5,
    };
  }, createGolfPanel()),
  blend: blendGolf as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], clubs: CLUB, hand: HAND }),
};
