import { Group } from 'three';
import type { CourtScene } from '../../../core/game.ts';
import { COMPLEX_SKY, buildComplex } from '../../../core/render/complex.ts';
import { v3 } from '../../../core/vec.ts';
import { COURT } from '../court.ts';
import type { MatchView } from '../match.ts';
import { BallMesh } from './ball.ts';
import { buildCourt } from './court.ts';
import { buildRacket } from './racket.ts';
import { buildUmpire } from './umpire.ts';

/** Hard hitting pushes players up to 23.3 m from the net: they need room before the boards, and a shadow. */
const DEEPEST = 24;

export function createTennisScene(): CourtScene {
  const root = new Group();
  const { group, stands } = buildComplex({
    indoor: false,
    boardZ: DEEPEST + 0.5,
    boardX: COURT.doublesHalfWidth + 6,
    rows: 5,
    words: 'DOLANAN TENNIS',
    benchX: COURT.doublesHalfWidth + 3.4,
    shadow: { x: 15, z: DEEPEST },
  });
  const ball = new BallMesh();
  root.add(group, buildCourt(), buildUmpire(), ball.group);

  return {
    root,
    surroundings: group,
    sky: COMPLEX_SKY,
    trail: '#f2ff9a',
    racket: buildRacket,
    style: 'tennis',
    serve: 'toss',
    held: (view) => {
      const { ball: b, phase } = view as MatchView;
      return b && phase === 'serveWait' ? b.pos : null;
    },
    cameras: {
      // Backs off with a player pushed deep behind the baseline, so the whole figure stays in view.
      solo: (at) => ({
        pos: v3(0.45 * at.x, 4.7, Math.max(20.4, at.z + 9)),
        look: v3(0.25 * at.x, 0.2, 0.5 + 1.2 * Math.max(0, at.z - 11.4)),
        fov: 38,
      }),
      // A long lens from far back, as on TV: it has to show players from 21 m behind the net to 23 m beyond it.
      broadcast: { pos: v3(0, 12.5, 39), look: v3(0, 0, 8.5), fov: 28 },
      half: {
        one: (at) => ({
          pos: v3(0.65 * at.x, 4.7, Math.max(20.4, at.z + 9)),
          look: v3(0.45 * at.x, 0.2, 0.5 + 1.2 * Math.max(0, at.z - 11.4)),
          fov: 52,
        }),
        two: (at) => ({
          pos: v3(0.8 * at.x, 4.7, Math.max(20.4, at.z + 11)),
          look: v3(0.55 * at.x, 0.2, 0.5 + 1.2 * Math.max(0, at.z - 11.4)),
          fov: 58,
        }),
      },
    },
    update(view, dt, inHand = true) {
      const v = view as MatchView;
      const there = v.ballVisible && (inHand || v.phase !== 'serveWait');
      ball.update(there && v.ball ? v.ball.pos : null, dt);
      stands.update(dt);
    },
    cut() {},
    onEvent(e) {
      stands.onEvent(e);
      if (e.type === 'fx' && e.name === 'bounce' && e.pos) ball.showBounce(e.pos);
    },
    sound(e) {
      if (e.type !== 'fx') return null;
      return e.name === 'bounce' ? 'bounce' : e.name === 'net' ? 'net' : null;
    },
  };
}
