import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { blendHoops } from './blend.ts';
import { HoopsMatch, type HoopsView } from './match.ts';
import { createHoopsScene } from './render/scene.ts';
import { FIRE, LEVELS, SHOT } from './rules.ts';

/** Everything but the scene. `cfg.length` is how long everyone stays at one place, s. */
export const hoopsRules: GameRules = {
  id: 'hoops',
  name: 'Hoop shoot-out',
  kind: 'sports',
  line: 'Four at one hoop, against the clock.',
  indonesian: {
    name: 'Adu Lempar Basket', line: 'Berempat di satu ring, melawan waktu.', keys: 'tahan Spasi (atau panah bawah), lepas di puncak lompatan',
    guide: ['Turunkan HP untuk ancang-ancang, lalu ayun ke atas saat lingkaran menutup.', 'Bola emas bernilai dua kali. Tiga masuk berturut-turut, dan kamu membara.'],
  },
  lengths: [{ value: 10, label: '10 s' }, { value: 15, label: '15 s' }, { value: 25, label: '25 s' }],
  defaultLength: 15,
  lengthTitle: 'Time at each place',
  serve: 'swing',
  each: true,
  full: true,
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Lower the phone to gather, then flick it up when the ring closes.', 'Turunkan HP untuk ancang-ancang, lalu ayun ke atas saat lingkaran menutup.'] },
  keys: 'hold Space (or the down arrow), and let go at the top of the jump',
  guide: [
    { clip: 'forehand', text: 'Lower the phone to gather, then flick it up as the ring closes.' },
    { clip: 'overhead', text: 'A golden ball counts double. Three in a row, and you are on fire.' },
  ],
  createMatch: (c) => new HoopsMatch(c),
  blend: blendHoops as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], shot: SHOT }),
};

export const hoops: Game = {
  ...hoopsRules,
  load: () => loadPeople('court'),
  createScene: createHoopsScene,
  createBoard: () => createStageBoard<HoopsView>((v) => ({
    rows: v.shooters.map((s) => ({ slot: s.slot, color: PLAYER_COLORS[s.slot]!, points: String(s.points), hot: s.streak >= FIRE })),
    middle: v.phase === 'over' ? '' : String(Math.ceil(v.left)), soon: v.phase === 'play' && v.left < 4,
  })),
};
