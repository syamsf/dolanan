import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { TEAM_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { createCards } from '../../core/stage/cards.ts';
import { blendPool } from './blend.ts';
import { PoolMatch, type PoolView } from './match.ts';
import { createPoolScene } from './render/scene.ts';
import { AIM, CHARMS, LEVELS, type Charm } from './rules.ts';

/** Everything but the scene. `cfg.length` is how many balls each has to put in before the black one. */
export const poolRules: GameRules = {
  id: 'pool',
  name: 'Billiards',
  kind: 'table',
  line: 'Your balls first, then the black one.',
  indonesian: {
    name: 'Biliar', line: 'Bolamu dulu, lalu bola hitam.', keys: 'kiri dan kanan membidik, atas dan bawah untuk putaran, tahan Spasi untuk tenaga; A dan D putaran samping, S memilih jimat',
    guide: ['Pegang HP seperti tongkat biliar, ujung atasnya ke layar. Putar untuk membidik, lalu dorong lurus ke depan: makin cepat makin keras.', 'Ayun ke atas atau ke bawah untuk memutar bola putih, ke samping untuk memilih jimat.'],
    special: { title: 'Main', off: 'Dengan jimat', on: 'Klasik' },
  },
  lengths: [{ value: 4, label: '4 balls' }, { value: 7, label: '7 balls' }],
  defaultLength: 4,
  lengthTitle: 'Balls each',
  special: { title: 'Play', off: 'With charms', on: 'Classic' },
  serve: 'swing',
  two: true,
  whole: true,
  moves: { how: ['Hold it like a cue. Turn to aim, push ahead to strike. Flick up or down for spin, sideways for a charm.', 'Pegang seperti tongkat biliar. Putar untuk membidik, dorong untuk menyodok. Ayun naik atau turun untuk putaran, ke samping untuk jimat.'], leans: true },
  keys: 'left and right aim, up and down set the spin, hold Space for power; A and D spin it sideways, S picks a charm',
  guide: [
    { clip: 'sword', text: 'Hold the phone like a cue, its top to the screen. Turn to aim, then push straight ahead: the quicker, the harder.' },
    { clip: 'forehand', text: 'Flick up or down to spin the white ball, and sideways to pick a charm.' },
  ],
  createMatch: (c) => new PoolMatch(c),
  blend: blendPool as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], aim: AIM }),
};

const card = (key: Charm): { key: string; name: string; what: string } => ({ key, ...CHARMS[key] });
export const pool: Game = {
  ...poolRules,
  load: () => loadPeople('court'),
  createScene: createPoolScene,
  createBoard: () => createStageBoard<PoolView>((v) => ({
    rows: ([0, 1] as const).map((t) => ({ slot: t * 2, color: TEAM_COLORS[t], points: `${v.of - v.left[t]}/${v.of}`, on: v.turn === t && v.phase !== 'over' && v.phase !== 'pick' })),
  }), createCards<PoolView>((v) => {
    const aims = v.people[v.turn] && (v.phase === 'aim' || v.phase === 'strike');
    return {
      title: 'Choose a charm',
      offers: v.offers.flatMap((o, t) => (o && v.people[t] ? [{ slot: t * 2, color: TEAM_COLORS[t as 0 | 1], cards: o.map(card), at: v.at[t]! }] : [])),
      hands: v.phase === 'pick' || v.phase === 'over' ? [] : v.held.map((own, t) => ({ slot: t * 2, color: TEAM_COLORS[t as 0 | 1], mine: v.turn === t && v.phase !== 'show', cards: own.map((c) => ({ ...card(c), on: v.used === c && v.turn === t })) })),
      spin: aims ? { x: v.shot.side, y: v.shot.top } : null,
      power: aims ? v.shot.power : null,
    };
  })),
};
