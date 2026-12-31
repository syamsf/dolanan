import type { Game, GameRules } from '../../core/game.ts';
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
import { CLUB, HAND, HOLES, LEVELS } from './rules.ts';

/** Everything but the scene. `cfg.length` is how many balls each has at nearest the pin, or how many holes. */
export const golfRules: GameRules = {
  id: 'golf',
  name: 'Golf',
  kind: 'sports',
  line: 'Read the wind, swing back, swing through.',
  indonesian: {
    name: 'Golf', line: 'Baca angin, ayun ke belakang, lalu pukul.', keys: 'kiri dan kanan membidik, atas dan bawah mengganti stik, tahan Spasi lalu lepas untuk memukul, S untuk putaran balik',
    guide: ['Putar badan dengan HP untuk membidik. Ayun HP ke belakang sampai bar mencapai garis, lalu ayun kembali dengan cepat untuk memukul.', 'Dorong HP ke depan untuk mengganti stik. Garis di bar adalah tenaga yang pas tanpa angin.'],
    special: { title: 'Main', off: 'Terdekat ke bendera', on: 'Tiga hole' },
  },
  lengths: [{ value: 3, label: '3 balls' }, { value: 5, label: '5 balls' }, { value: 8, label: '8 balls' }],
  defaultLength: 5,
  lengthTitle: 'Balls each',
  special: { title: 'Play', off: 'Nearest the pin', on: 'Three holes', length: HOLES.length },
  serve: 'swing',
  each: true,
  full: 'usual',
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Turn to aim. Swing back until the bar is at the line, then swing through. Push ahead for another club.', 'Putar untuk membidik. Ayun ke belakang sampai bar di garis, lalu pukul. Dorong ke depan untuk ganti stik.'], leans: true },
  keys: 'left and right aim, up and down change the club, hold Space and let go to hit; S for back spin',
  guide: [
    { clip: 'forehand', text: 'Turn with the phone to aim. Swing it back until the bar is at the line, then quickly through.' },
    { clip: 'sword', text: 'Push the phone ahead for another club. The line on the bar is how hard it takes without wind.' },
  ],
  createMatch: (c) => (c.special ? new HolesMatch(c) : new PinsMatch(c)),
  blend: blendGolf as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], clubs: CLUB, hand: HAND }),
};

export const golf: Game = {
  ...golfRules,
  load: () => loadPeople('court'),
  createScene: createGolfScene,
  createBoard: () => createStageBoard<GolfView>((v) => {
    const best = Math.max(...v.golfers.map((o) => o.points));
    return {
      rows: v.golfers.map((o) => ({ slot: o.slot, color: PLAYER_COLORS[o.slot]!, points: String(o.points), on: v.who === o.slot, hot: v.way === 'pins' && best > 0 && o.points === best })),
      middle: v.left === null || v.phase !== 'aim' ? '' : String(Math.ceil(v.left)), soon: v.left !== null && v.left < 5,
    };
  }, createGolfPanel()),
};
