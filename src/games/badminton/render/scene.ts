import { DirectionalLight, Group, HemisphereLight, type Object3D } from 'three';
import type { GameScene } from '../../../core/game.ts';
import { v3 } from '../../../core/vec.ts';
import type { BadmintonSceneView } from '../match.ts';
import { buildCourt } from './court.ts';
import { buildRacket } from './racket.ts';
import { ShuttleMesh } from './shuttle.ts';

export function createBadmintonScene(): GameScene {
  const root = new Group();
  root.add(new HemisphereLight('#f3f6ff', '#8a6a4c', 1.7));
  const lamp = new DirectionalLight('#fff6e8', 1.8);
  lamp.position.set(3, 12, 5);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  const sc = lamp.shadow.camera;
  sc.left = -10;
  sc.right = 10;
  sc.top = 10;
  sc.bottom = -10;
  sc.near = 1;
  sc.far = 35;
  const shuttle = new ShuttleMesh();
  root.add(lamp, buildCourt(), shuttle.group);

  return {
    root: root as Object3D,
    racket: buildRacket,
    cameras: {
      solo: (at) => ({ pos: v3(0.4 * at.x, 3.5, 11.3), look: v3(0.2 * at.x, 1.05, -1), fov: 46 }),
      broadcast: { pos: v3(0, 13, 10.5), look: v3(0, 0, -0.5), fov: 60 },
    },
    update(view, dt) {
      const v = view as BadmintonSceneView;
      shuttle.update(v.shuttle, v.phase === 'pointOver' || v.phase === 'matchOver', dt);
    },
    onEvent(e) {
      if (e.type === 'fx' && e.name === 'floor' && e.pos) shuttle.showFloorMark(e.pos);
    },
    sound(e) {
      if (e.type !== 'fx') return null;
      return e.name === 'floor' ? 'bounce' : e.name === 'net' ? 'net' : null;
    },
  };
}
