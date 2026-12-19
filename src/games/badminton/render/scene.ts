import { DirectionalLight, Group, HemisphereLight, Vector3, type Object3D } from 'three';
import type { GameScene } from '../../../core/game.ts';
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
      solo: { pos: new Vector3(0, 3.4, 11.2), look: new Vector3(0, 0.8, -2.5), fov: 55 },
      broadcast: { pos: new Vector3(0, 13, 10.5), look: new Vector3(0, 0, -0.5), fov: 60 },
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
