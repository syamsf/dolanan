import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { blendBasket } from './blend.ts';
import { BasketMatch, type BasketView } from './match.ts';
import { createBasketScene } from './render/scene.ts';
import { LEVELS, SHOT, STEER } from './rules.ts';

/** Everything but the scene. `cfg.length` is the number of points to win. */
export const basketRules: GameRules = {
  id: 'basket',
  name: 'Basketball',
  kind: 'sports',
  line: 'Two against two: steal, pass, shoot, dunk.',
  indonesian: {
    name: 'Basket', line: 'Dua lawan dua: rebut, oper, tembak, dunk.', keys: 'panah untuk lari; tahan Spasi dan lepas di puncak untuk menembak, Spasi memblok; A dan D mengecoh atau merebut, S mengoper',
    guide: ['Miringkan HP untuk berlari, atau biarkan pemainmu berlari sendiri. Angkat untuk melompat, ayun ke bawah saat lingkaran menutup untuk menembak.', 'Ayun ke samping untuk mengecoh atau merebut bola, ke bawah untuk mengoper. Angkat saat lawan menembak untuk memblok.'],
  },
  lengths: [{ value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }, { value: 21, label: 'To 21' }],
  defaultLength: 11,
  lengthTitle: 'Points',
  serve: 'swing',
  whole: true,
  moves: { how: ['Tilt to run. Lift to jump, swing down to shoot. Sideways to cross over or steal, down to pass.', 'Miringkan untuk lari. Angkat untuk lompat, ayun turun untuk menembak. Ke samping mengecoh atau merebut, turun mengoper.'], leans: true },
  keys: 'arrows run; hold Space and let go at the top to shoot, Space blocks; A and D cross over or steal, S passes',
  guide: [
    { clip: 'overhead', text: 'Tilt to run, or let your player run alone. Lift to jump, then swing down as the ring closes to shoot. Near the hoop it is a dunk.' },
    { clip: 'forehand', text: 'Swing sideways to cross over or to steal, down to pass. Lift when they shoot, to block.' },
  ],
  createMatch: (c) => new BasketMatch(c),
  blend: blendBasket as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], shot: SHOT, steer: STEER }),
};

export const basket: Game = {
  ...basketRules,
  load: () => loadPeople('court'),
  createScene: createBasketScene,
  createBoard: () => createStageBoard<BasketView>((v) => ({
    rows: ([0, 1] as const).map((t) => ({ slot: t * 2, color: TEAM_COLORS[t], points: String(v.points[t]), on: v.phase !== 'over' && (v.ball.by < 2 ? 0 : 1) === t })),
    middle: v.phase === 'over' ? '' : String(Math.ceil(v.left)), soon: v.phase === 'play' && (v.left < 10 || v.clock < 4),
  })),
};
