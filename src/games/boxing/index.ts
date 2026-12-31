import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { blendBoxing } from './blend.ts';
import { BoxMatch, type BoxView } from './match.ts';
import { createBoxScene } from './render/scene.ts';
import { LEVELS, PUNCHES, ROUND } from './rules.ts';

/** Everything but the scene. `cfg.length` is the number of rounds. */
export const boxingRules: GameRules = {
  id: 'boxing',
  name: 'Boxing',
  kind: 'sports',
  line: 'Soft gloves. Lean away, then hit back.',
  indonesian: {
    name: 'Tinju', line: 'Sarung tinju empuk. Menghindar, lalu balas.', keys: 'panah untuk hook, uppercut, dan pukulan badan, Spasi lurus; A dan D menghindar, S bertahan',
    guide: ['Genggam HP seperti tinju. Dorong ke depan untuk pukulan lurus, ayun ke samping untuk hook, naik untuk uppercut, turun untuk badan. Miringkan untuk menghindar, tegakkan untuk bertahan.'],
  },
  lengths: [{ value: 1, label: '1 round' }, { value: 3, label: '3 rounds' }],
  defaultLength: 3,
  lengthTitle: 'Rounds',
  serve: 'swing',
  two: true,
  moves: { how: ['Hold it like a fist. Punch, swing, lift. Tilt it to lean, hold it upright to guard.', 'Genggam seperti tinju. Pukul, ayun, angkat. Miringkan untuk menghindar, tegakkan untuk bertahan.'], leans: true },
  keys: 'arrows for hooks, uppercut and body, Space straight; A and D lean, S guards',
  guide: [{ clip: 'sword', text: 'Hold the phone like a fist. Push ahead for a straight, swing sideways for a hook, up or down for an uppercut or the body. Tilt it to lean away, upright to guard.' }],
  createMatch: (c) => new BoxMatch(c),
  blend: blendBoxing as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], punches: PUNCHES, round: ROUND }),
};

export const boxing: Game = {
  ...boxingRules,
  load: () => loadPeople('court'),
  createScene: createBoxScene,
  createBoard: () => createStageBoard<BoxView>((v) => ({
    rows: v.boxers.map((b, i) => ({ slot: b.slot, color: TEAM_COLORS[i as 0 | 1], points: '\u2605'.repeat(v.boxers[1 - i]!.downs), bars: [{ k: b.life / 100, color: b.life < 30 ? '#e0311f' : '#1f9d57' }, { k: b.breath / 100, color: '#f0a81c' }] })),
    middle: String(Math.max(0, Math.ceil(v.left))), soon: v.phase === 'fight' && v.left < 10,
  })),
};
