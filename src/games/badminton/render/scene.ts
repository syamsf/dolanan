import { Group } from 'three';
import type { CourtScene } from '../../../core/game.ts';
import { COMPLEX_SKY, buildComplex } from '../../../core/render/complex.ts';
import { v3 } from '../../../core/vec.ts';
import { BCOURT } from '../court.ts';
import type { BadmintonSceneView } from '../match.ts';
import type { Shuttle } from '../shuttle.ts';
import { buildCourt } from './court.ts';
import { buildRacket } from './racket.ts';
import { ShuttleMesh } from './shuttle.ts';

/** Before the serve the match keeps the shuttle at the server's centre; draw it in the free hand instead. */
function inHand({ pos, vel }: Shuttle): Shuttle {
  const face = pos.z >= 0 ? 1 : -1;
  return { pos: v3(pos.x - 0.42 * face, pos.y, pos.z - 0.25 * face), vel };
}

export function createBadmintonScene(): CourtScene {
  const root = new Group();
  const { group, stands } = buildComplex({
    indoor: true,
    boardZ: BCOURT.halfLength + 4,
    boardX: BCOURT.doublesHalfWidth + 4,
    rows: 4,
    words: 'DOLANAN BADMINTON',
    benchX: BCOURT.doublesHalfWidth + 2.3,
    shadow: { x: 9.5, z: 11 },
  });
  const shuttle = new ShuttleMesh();
  root.add(group, buildCourt(), shuttle.group);

  return {
    root,
    surroundings: group,
    sky: COMPLEX_SKY,
    trail: '#ffffff',
    racket: buildRacket,
    serve: 'hand',
    held: (view) => {
      const { shuttle: s, phase } = view as BadmintonSceneView;
      return s && phase === 'serveWait' ? inHand(s).pos : null;
    },
    cameras: {
      // It steps back with a player near the back line, whose feet would leave the screen.
      solo: (at) => ({ pos: v3(0.4 * at.x, 3.5, 11.3 + Math.max(0, at.z - 5.2)), look: v3(0.2 * at.x, 1.05, -1), fov: 46 }),
      broadcast: { pos: v3(0, 7.8, 13.6), look: v3(0, 0.4, 0.5), fov: 41 },
      half: {
        one: (at) => ({ pos: v3(0.4 * at.x, 3.5, 11.3 + Math.max(0, at.z - 5.2)), look: v3(0.2 * at.x, 1.05, -1), fov: 61 }),
        two: (at) => ({ pos: v3(0.8 * at.x, 3.5, 11.3 + Math.max(0, at.z - 5.2)), look: v3(0.55 * at.x, 1.05, -1), fov: 62 }),
      },
    },
    update(view, dt) {
      const v = view as BadmintonSceneView;
      shuttle.update(v.shuttle && v.phase === 'serveWait' ? inHand(v.shuttle) : v.shuttle, v.phase === 'pointOver' || v.phase === 'matchOver', dt);
      stands.update(dt);
    },
    onEvent(e) {
      stands.onEvent(e);
      if (e.type === 'fx' && e.name === 'floor' && e.pos) shuttle.showFloorMark(e.pos);
    },
    sound(e) {
      if (e.type !== 'fx') return null;
      return e.name === 'floor' ? 'bounce' : e.name === 'net' ? 'net' : null;
    },
  };
}
