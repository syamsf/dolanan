import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { createCards, type Card } from '../../core/stage/cards.ts';
import { blendGasing } from './blend.ts';
import { GasingMatch, type GasingView } from './match.ts';
import { createGasingScene } from './render/scene.ts';
import { CHARMS, G, KIND, LEVELS, type Charm, type Kind } from './rules.ts';

/** Everything but the scene. `cfg.length` is the number of rounds. */
export const gasingRules: GameRules = {
  id: 'gasing',
  name: 'Gasing',
  kind: 'traditional',
  line: 'Four battle tops in one bowl.',
  indonesian: {
    name: 'Gasing', line: 'Empat gasing beradu di satu arena.', keys: 'tekan-tekan Spasi untuk melilit, Spasi untuk melempar, menyeruduk, dan jurus; panah mengarahkan',
    guide: ['Putar HP membentuk lingkaran kecil untuk melilit tali, lalu ayun ke bawah saat lingkaran menutup.', 'Miringkan untuk mengarahkan, ayun untuk menyeruduk. Saat bar jingga penuh, ayun ke atas untuk jurus.'],
  },
  lengths: [{ value: 1, label: '1 round' }, { value: 3, label: '3 rounds' }, { value: 5, label: '5 rounds' }],
  defaultLength: 3,
  lengthTitle: 'Rounds',
  serve: 'swing',
  each: true,
  full: true,
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Small circles wind the string, flick down to throw. Then tilt to steer, and flick to lunge.', 'Lingkaran kecil melilit tali, ayun ke bawah untuk melempar. Lalu miringkan untuk mengarahkan, ayun untuk menyeruduk.'] },
  keys: 'tap Space to wind, Space throws, lunges and lets the special go; the arrows steer',
  guide: [
    { clip: 'sword', text: 'Draw small circles to wind the string, then flick down as the ring closes.' },
    { clip: 'forehand', text: 'Tilt to steer, flick to lunge. When the orange bar is full, flick up for your special move.' },
  ],
  createMatch: (c) => new GasingMatch(c),
  blend: blendGasing as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], bowl: G }),
};

const card = (key: Kind | Charm): Card => (key in KIND ? { key: `top${key[0]!.toUpperCase()}${key.slice(1)}`, name: KIND[key as Kind].name, what: KIND[key as Kind].what } : { key, ...CHARMS[key as Charm] });
export const gasing: Game = {
  ...gasingRules,
  load: () => loadPeople('court'),
  createScene: createGasingScene,
  createBoard: () => createStageBoard<GasingView>((v) => ({
    rows: v.tops.map((t) => ({
      slot: t.slot, color: PLAYER_COLORS[t.slot]!, points: String(v.points[t.slot]), hot: v.phase === 'play' && t.fury >= 100 && t.out === null,
      bars: [{ k: v.phase !== 'play' ? 0 : t.thrown === null ? t.wound : t.out !== null ? 0 : t.spin, color: '#1f9d57' }, { k: v.phase !== 'play' || t.thrown === null || t.out !== null ? 0 : 1 - t.crack / 100, color: '#2f86ff' }, { k: v.phase !== 'play' || t.out !== null ? 0 : t.fury / 100, color: '#ff7a1a' }],
    })),
    middle: `${v.round + 1}/${v.rounds}`,
  }), createCards<GasingView>((v) => ({
    title: v.phase === 'top' ? 'Choose your top' : 'Choose a charm',
    offers: v.offers.flatMap((o, s) => (o && v.people[s] ? [{ slot: s, color: PLAYER_COLORS[s]!, cards: o.map(card), at: v.at[s]! }] : [])),
  }))),
};
