import { Group } from 'three';
import type { GameScene } from '../../../core/game.ts';
import { v3 } from '../../../core/vec.ts';
import type { MatchView } from '../match.ts';
import { BallMesh } from './ball.ts';
import { buildCourt } from './court.ts';
import { buildRacket } from './racket.ts';
import { buildStadium } from './stadium.ts';

export function createTennisScene(): GameScene {
  const root = new Group();
  const { group, stands } = buildStadium();
  const ball = new BallMesh();
  root.add(group, buildCourt(), ball.group);

  return {
    root,
    sky: { background: '#bfe3f2', fogNear: 65, fogFar: 150 },
    racket: buildRacket,
    cameras: {
      // Backs off with a player pushed deep behind the baseline, so the whole figure stays in view.
      solo: (at) => ({
        pos: v3(0.45 * at.x, 4.7, Math.max(20.4, at.z + 9)),
        look: v3(0.25 * at.x, 0.2, 0.5 + 1.2 * Math.max(0, at.z - 11.4)),
        fov: 38,
      }),
      // A long lens from far back, as on TV: it has to show players from 21 m behind the net to 23 m beyond it.
      broadcast: { pos: v3(0, 12.5, 39), look: v3(0, 0, 8.5), fov: 28 },
    },
    update(view, dt) {
      const v = view as MatchView;
      ball.update(v.ballVisible && v.ball ? v.ball.pos : null, dt);
      stands.update(dt);
    },
    onEvent(e) {
      stands.onEvent(e);
      if (e.type !== 'fx') return;
      if (e.name === 'bounce' && e.pos) ball.showBounce(e.pos);
      else if (e.name === 'powerServe') ball.powerServe();
    },
    sound(e) {
      if (e.type !== 'fx') return null;
      return e.name === 'bounce' ? 'bounce' : e.name === 'net' ? 'net' : null;
    },
  };
}
