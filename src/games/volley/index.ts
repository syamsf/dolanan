import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { blendVolley } from './blend.ts';
import { VolleyMatch } from './match.ts';
import { createVolleyScene } from './render/scene.ts';
import { LEVELS, TIMING } from './rules.ts';

/** Everything but the scene. `cfg.length` is the number of points to win. */
export const volleyRules: GameRules = {
  id: 'volley',
  name: 'Volleyball',
  kind: 'sports',
  line: 'By the sea: receive, set, jump and spike.',
  indonesian: {
    name: 'Voli', line: 'Di tepi laut: terima, umpan, lompat, smes.', keys: 'panah atas menerima, mengumpan, dan melompat; lalu bawah atau samping untuk smes',
    guide: ['Angkat HP untuk melambungkan, menerima, dan mengumpan. Ayun lagi untuk memukul servis.', 'Untuk smes: angkat untuk melompat, lalu ayun ke bawah. Angkat saat lawan smes untuk memblok.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Lift to receive and set. To spike: lift to jump, then swing down.', 'Angkat untuk menerima dan mengumpan. Untuk smes: angkat untuk melompat, lalu ayun ke bawah.'] },
  keys: 'up receives, sets and jumps; then down or sideways to spike',
  guide: [
    { clip: 'forehand', text: 'Lift the phone to toss, to receive and to set. Swing again to hit a serve.' },
    { clip: 'overhead', text: 'To spike, lift to jump, then swing down. Lift as they spike to block.' },
  ],
  createMatch: (c) => new VolleyMatch(c),
  blend: blendVolley as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], timing: TIMING }),
};

export const volley: Game = { ...volleyRules, load: () => loadPeople('court'), createScene: createVolleyScene };
