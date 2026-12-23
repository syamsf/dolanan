import { DirectionalLight, Group, HemisphereLight, type Object3D } from 'three';
import type { GameScene } from '../../../core/game.ts';
import { v3 } from '../../../core/vec.ts';
import type { MatchView } from '../match.ts';
import { BallMesh } from './ball.ts';
import { buildCourt } from './court.ts';
import { buildRacket } from './racket.ts';

export function createTennisScene(): GameScene {
  const root = new Group();
  root.add(new HemisphereLight('#dfeaff', '#7a5a48', 1.6));
  const sun = new DirectionalLight('#ffffff', 2.2);
  sun.position.set(6, 16, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -16;
  sc.right = 16;
  sc.top = 16;
  sc.bottom = -16;
  sc.near = 1;
  sc.far = 50;
  const ball = new BallMesh();
  root.add(sun, buildCourt(), ball.group);

  return {
    root: root as Object3D,
    racket: buildRacket,
    cameras: {
      // Backs off with a player pushed deep behind the baseline, so the whole figure stays in view.
      solo: (at) => ({
        pos: v3(0.45 * at.x, 4.7, Math.max(20.4, at.z + 9)),
        look: v3(0.25 * at.x, 0.2, 0.5 + 1.2 * Math.max(0, at.z - 11.4)),
        fov: 38,
      }),
      broadcast: { pos: v3(0, 22, 16), look: v3(0, 0, -1), fov: 62 },
    },
    update(view, dt) {
      const v = view as MatchView;
      ball.update(v.ballVisible && v.ball ? v.ball.pos : null, dt);
    },
    onEvent(e) {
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
