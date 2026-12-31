import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { blendRally } from '../../core/rally/blend.ts';
import { LEVELS } from '../../core/rally/brain.ts';
import { RallyMatch } from '../../core/rally/match.ts';
import { RallyScene } from '../../core/rally/render/scene.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { COURT } from './court.ts';
import { PADEL_SKY, cage } from './render/place.ts';

/** Everything but the scene. `cfg.length` is the number of points to win. */
export const padelRules: GameRules = {
  id: 'padel',
  name: 'Padel',
  kind: 'sports',
  line: 'A glass court: the ball comes back off the walls.',
  indonesian: {
    name: 'Padel', line: 'Lapangan kaca: bola memantul dari dindingnya.', keys: 'panah: atas lob, kiri dan kanan ke sudut, bawah smes',
    guide: ['Pegang seperti bet: ujung atas HP adalah betnya. Angkat untuk lob, atau ayun ke samping ke sudut kaca. Dua lingkaran: pukul sekarang, atau tunggu pantulan kaca.', 'Ayun ke bawah untuk smes bola tinggi.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Hold it like a paddle. Lift for a lob, swing sideways for a corner, down to smash.', 'Pegang seperti bet. Angkat untuk lob, ayun ke samping untuk ke sudut, ke bawah untuk smes.'] },
  keys: 'arrows: up is a lob, left and right the corners, down a smash',
  guide: [
    { clip: 'forehand', text: 'Hold it like a paddle: the top end is its face. Lift it for a lob, or swing it sideways into a corner. Two rings: hit it now, or wait until it comes back off the glass.' },
    { clip: 'overhead', text: 'Swing it down to smash a high ball.' },
  ],
  createMatch: (c) => new RallyMatch(c, COURT),
  blend: blendRally as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], court: COURT }),
};

export const padel: Game = { ...padelRules, load: () => loadPeople('court'), createScene: () => new RallyScene(PADEL_SKY, cage(), COURT) };
