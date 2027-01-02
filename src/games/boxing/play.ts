import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { FOES, levelOf } from './foes.ts';
import { blendBoxing } from './blend.ts';
import { BoxMatch, type BoxView } from './match.ts';
import { loadPhysics } from './render/ragdoll.ts';
import { createBoxScene } from './render/scene.ts';
import { LEVELS, PUNCHES, ROUND, UP } from './rules.ts';
import { PUSH_MOST } from './strength.ts';

/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => Promise.all([loadPhysics(), loadPeople('boxer')]).then(() => {}),
  createMatch: (c) => new BoxMatch(c),
  createScene: createBoxScene,
  createBoard: () => createStageBoard<BoxView>((v) => ({
    rows: v.boxers.map((b, i) => ({ slot: b.slot, ...(i && v.foe ? { text: `${FOES[v.foe.no]!.name}${v.foe.of ? ` ${v.foe.no + 1}/${v.foe.of}` : ''}`, color: FOES[v.foe.no]!.color } : { color: TEAM_COLORS[i as 0 | 1] }), points: '\u2605'.repeat(v.boxers[1 - i]!.downs), bars: [b.beats === null ? { k: b.life, color: b.life < 0.3 ? '#e0311f' : '#1f9d57', label: 'life' } : { k: b.beats, color: '#ffd21f', label: 'up' }, { k: b.breath, color: b.tired ? '#b9bfca' : '#f0a81c', label: 'breath' }] })),
    middle: String(Math.max(0, Math.ceil(v.left))), soon: v.phase === 'fight' && v.left < 10,
  })),
  blend: blendBoxing as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], foes: Object.fromEntries(FOES.map((f) => [f.id, levelOf(f, d)])), punches: PUNCHES, round: ROUND, push: PUSH_MOST, up: UP }),
};
