import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { blendRally } from '../../core/rally/blend.ts';
import { LEVELS } from '../../core/rally/brain.ts';
import { RallyMatch } from '../../core/rally/match.ts';
import { RallyScene } from '../../core/rally/render/scene.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { COURT } from './court.ts';
import { PICKLE_SKY, terrace } from './render/place.ts';

/** Everything but the scene. `cfg.length` is the number of points to win. */
export const pickleRules: GameRules = {
  id: 'pickle',
  name: 'Pickleball',
  kind: 'sports',
  line: 'Soft at the net, until one pops up. Then smash.',
  indonesian: {
    name: 'Pickleball', line: 'Pelan di net, sampai ada yang melambung. Lalu smes.', keys: 'panah: atas pelan, kiri dan kanan melebar, bawah keras',
    guide: ['Pegang seperti bet: ujung atas HP adalah betnya. Angkat untuk bola pelan, atau ayun ke samping untuk membuat lawan berlari.', 'Ayun ke bawah untuk smes bola yang melambung.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Hold it like a paddle. Lift for a soft ball, swing down to smash.', 'Pegang seperti bet. Angkat untuk bola pelan, ayun ke bawah untuk smes.'] },
  keys: 'arrows: up is soft, left and right go wide, down is hard',
  guide: [
    { clip: 'forehand', text: 'Hold it like a paddle: the top end is its face. Lift it for a soft ball, or swing it sideways to make them run.' },
    { clip: 'overhead', text: 'Swing it down to smash a ball that pops up.' },
  ],
  createMatch: (c) => new RallyMatch(c, COURT),
  blend: blendRally as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], court: COURT }),
};

export const pickle: Game = { ...pickleRules, load: () => loadPeople('court'), createScene: () => new RallyScene(PICKLE_SKY, terrace(), COURT) };
