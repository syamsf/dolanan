import type { Game, GameRules } from '../../core/game.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { B_AI } from './ai.ts';
import { blendBadminton } from './blend.ts';
import { badmintonCalibration } from './calibration.ts';
import { AI_AIM, BadmintonMatch } from './match.ts';
import { BMOVE, COMFORT } from './players.ts';
import { DROPS, OFF_BALANCE } from './pressure.ts';
import { BHIT, CAP, HEIGHT, POWER, TIP, ZONE } from './shots.ts';
import { SHUTTLE } from './shuttle.ts';
import { createBadmintonScene } from './render/scene.ts';

/** Everything but the scene. `cfg.length` is the points to win (rally scoring, win by 2). */
export const badmintonRules: GameRules = {
  id: 'badminton',
  name: 'Badminton',
  kind: 'sports',
  line: 'Hard smashes and soft drops.',
  indonesian: { name: 'Bulu tangkis', line: 'Smes keras dan drop shot halus.' },
  lengths: [{ value: 5, label: '5 points' }, { value: 11, label: '11 points' }, { value: 15, label: '15 points' }, { value: 21, label: '21 points' }],
  defaultLength: 21,
  lengthTitle: 'Points',
  serve: 'swing',
  dropShot: true,
  createMatch: (c) => new BadmintonMatch(c),
  blend: blendBadminton as SceneBlend,
  guide: [
    { clip: 'still', text: 'To set up: top edge up, its screen to this screen, its camera to you. Keep still until it buzzes, then do what it says.' },
    { clip: 'grip', text: 'The bottom end is the handle. The top edge, by the camera, is the racket\u2019s head.' },
    { clip: 'sides', text: 'A racket has two sides: the screen or the back may face the ball.' },
    { clip: 'overhead', text: 'Hit it high for a smash. It goes to the side where the racket points.' },
  ],
  calibration: badmintonCalibration,
  tuning: (d) => ({
    ai: B_AI[d], aim: { prob: AI_AIM.prob[d], offset: AI_AIM.offset }, hit: BHIT, offBalance: OFF_BALANCE, drops: DROPS,
    power: POWER, height: HEIGHT, tip: TIP, cap: CAP, zone: ZONE, move: BMOVE, comfort: COMFORT, flight: { g: SHUTTLE.g, k: SHUTTLE.k },
  }),
};

export const badminton: Game = { ...badmintonRules, load: () => loadPeople('court'), createScene: createBadmintonScene };
