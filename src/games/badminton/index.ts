import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { B_AI } from './ai.ts';
import { blendBadminton } from './blend.ts';
import { badmintonCalibration } from './calibration.ts';
import { ITEMS } from './items.ts';
import { AI_AIM, BadmintonMatch } from './match.ts';
import { BMOVE, COMFORT } from './players.ts';
import { DROPS, OFF_BALANCE } from './pressure.ts';
import { BHIT, CAP, HEIGHT, POWER, TIP, ZONE } from './shots.ts';
import { SHUTTLE } from './shuttle.ts';
import { createBadmintonScene } from './render/scene.ts';
import { WORDS } from '../../core/words.ts';

/** Everything but the scene. `cfg.length` is the points to win (rally scoring, win by 2). */
export const badmintonRules: GameRules = {
  id: 'badminton',
  name: 'Badminton',
  kind: 'sports',
  line: 'Hard smashes and soft drops.',
  indonesian: { name: 'Bulu tangkis', line: 'Smes keras dan drop shot halus.', keys: 'Spasi / Enter mengayun, E / P untuk item, R / O untuk pukulan dahsyat', special: { title: 'Item', off: 'Mati', on: 'Nyala' } },
  lengths: [{ value: 5, label: '5 points' }, { value: 11, label: '11 points' }, { value: 15, label: '15 points' }, { value: 21, label: '21 points' }],
  defaultLength: 21,
  lengthTitle: 'Points',
  special: { title: 'Items', off: 'Off', on: 'On', hint: 'itemsHint' },
  keys: 'Space / Enter to swing, E / P for items, R / O for the great shot',
  serve: 'swing',
  dropShot: true,
  createMatch: (c) => new BadmintonMatch(c),
  blend: blendBadminton as SceneBlend,
  guide: [
    { clip: 'still', text: WORDS.setUp[0] },
    { clip: 'grip', text: 'The bottom end is the handle. The top edge, by the camera, is the racket\u2019s head.' },
    { clip: 'sides', text: 'A racket has two sides: the screen or the back may face the ball.' },
    { clip: 'overhead', text: 'Hit it high for a smash. It goes to the side where the racket points.' },
  ],
  calibration: badmintonCalibration,
  tuning: (d, special) => ({
    ai: B_AI[d], aim: { prob: AI_AIM.prob[d], offset: AI_AIM.offset }, hit: BHIT, offBalance: OFF_BALANCE, drops: DROPS,
    power: POWER, height: HEIGHT, tip: TIP, cap: CAP, zone: ZONE, move: BMOVE, comfort: COMFORT, flight: { g: SHUTTLE.g, k: SHUTTLE.k },
    ...(special ? { items: { ...ITEMS, wants: ITEMS.wants[d] } } : {}),
  }),
};

export const badminton: Game = { ...badmintonRules, load: () => loadPeople('court'), createScene: createBadmintonScene };
