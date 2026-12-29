import { Group } from 'three';
import type { Desk } from '../../../core/audio.ts';
import type { CourtScene, ItemKind } from '../../../core/game.ts';
import type { SceneBlend } from '../../../core/online/blend.ts';
import { mix } from '../../../core/render/ease.ts';
import { outBy } from '../../../core/render/fans.ts';
import { CATCH_UP, SERVE, STANDS } from '../../../core/render/person/swingTrack.ts';
import { v3, type Vec3 } from '../../../core/vec.ts';
import { blendBadminton } from '../blend.ts';
import { BCOURT } from '../court.ts';
import type { BadmintonSceneView } from '../match.ts';
import type { Shuttle } from '../shuttle.ts';
import { buildCourt } from './court.ts';
import { Feathers } from './feathers.ts';
import { Hall, HALL_SKY } from './hall.ts';
import { ItemsLook } from './items.ts';
import { buildRacket } from './racket.ts';
import { ShuttleMesh } from './shuttle.ts';

/** Once it is hit, a served shuttle joins the way the match has it on in this time, s. */
const JOIN_SEC = 0.2;

/** Before the serve the match keeps the shuttle at the server's centre; draw it in the free hand instead. */
function held({ pos, vel }: Shuttle): Shuttle {
  const face = pos.z >= 0 ? 1 : -1;
  return { pos: v3(pos.x - 0.42 * face, pos.y, pos.z - 0.25 * face), vel };
}

const between = (a: Vec3, b: Vec3, k: number): Vec3 => v3(mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k));

/** Something won: three notes up. */
const got = (d: Desk): void => [660, 880, 1320].forEach((hz, i) => d.tone(hz, hz, 0.16 + i * 0.07, 0.22, i * 0.07, 'triangle'));
/** Fire catches, and rushes off. */
function burns(d: Desk): void {
  d.noise(0.5, 500, 0.5, 0.8, 0, 2600);
  d.tone(130, 60, 0.4, 0.4);
}

/** Of the event `used`. */
interface Used { items: readonly ItemKind[]; great?: 'shot' | 'back' }
const full = (d: Desk): void => [523, 659, 784, 1047].forEach((hz, i) => d.tone(hz, hz, 0.3 + i * 0.1, 0.22, i * 0.09, 'triangle'));
/** A deep blow, and then the air held back. */
function greatShot(d: Desk): void {
  d.tone(110, 38, 0.9, 0.7);
  d.noise(0.12, 1800, 0.5);
  d.noise(1.1, 240, 0.35, 1.2, 0.1, 900);
}
function sentBack(d: Desk): void {
  d.tone(1400, 1250, 0.7, 0.3, 0, 'triangle');
  d.tone(2100, 1950, 0.5, 0.15);
  burns(d);
}
const SOUND: Record<ItemKind, (d: Desk) => void> = {
  fire: burns,
  wind: (d) => { d.noise(0.8, 700, 0.45, 2.5, 0, 1500); d.noise(0.6, 1500, 0.3, 2.5, 0.35, 600); },
  twin: (d) => { d.tone(520, 1040, 0.16, 0.25, 0, 'triangle'); d.tone(520, 1040, 0.16, 0.25, 0.11, 'triangle'); },
  glue: (d) => { d.tone(260, 70, 0.3, 0.45); d.noise(0.18, 380, 0.4, 1.5, 0.05, 160); },
};

export function createBadmintonScene(): CourtScene {
  const root = new Group();
  const hall = new Hall();
  const shuttle = new ShuttleMesh();
  const feathers = new Feathers();
  /** Seen only in a match with items, but there from the start: what is not there before a match is made ready in the middle of it, and that can be seen. */
  const items = new ItemsLook();
  root.add(items.group);
  root.add(hall.group, buildCourt(), shuttle.group, feathers.mesh);
  /** The serve in the picture: from which hand, where it is met, and how long ago it went, s. The match has it go from the server's middle. */
  let serve: { hand: Vec3; met: Vec3; age: number } | null = null;
  /** How many play. */
  let players = 0;
  /** Where it leaves a trail, which begins at the racket; undefined for where the match has it. */
  let trailed: Vec3 | null | undefined;

  /** Where the shuttle is to be seen: dropped from the hand, met by the racket, and then on its way. */
  function drawn(s: Shuttle, waiting: boolean, dt: number): Shuttle {
    if (waiting) {
      const h = held(s);
      const face = s.pos.z >= 0 ? 1 : -1;
      const { x, z } = STANDS.badminton.serve;
      serve = { hand: h.pos, met: v3(s.pos.x + x * face, SERVE.y, s.pos.z + z * face), age: 0 };
      return h;
    }
    if (!serve) return s;
    serve.age += dt;
    const { hand, met, age } = serve;
    const k = (age - CATCH_UP) / JOIN_SEC;
    if (k >= 1) serve = null;
    return { pos: k < 0 ? between(hand, met, age / CATCH_UP) : between(met, s.pos, 1 - (1 - Math.min(1, k)) ** 2), vel: s.vel };
  }

  return {
    root,
    surroundings: hall.group,
    sky: HALL_SKY,
    trail: '#ffffff',
    get ball() { return trailed; },
    racket: buildRacket,
    style: 'badminton',
    serve: 'hand',
    again: {
      blend: blendBadminton as SceneBlend,
      ball: (view, pos) => {
        const v = view as BadmintonSceneView;
        // At the hit the false ones are at the racket too: else they would hang in the other court while a late swing is caught up with.
        return v.shuttle ? { ...v, shuttle: { ...v.shuttle, pos }, ...(v.decoys ? { decoys: v.decoys.map((d) => ({ ...d, pos })) } : {}) } : v;
      },
    },
    held: (view) => {
      const { shuttle: s, phase } = view as BadmintonSceneView;
      return s && phase === 'serveWait' ? held(s).pos : null;
    },
    cameras: {
      // It steps back with a player near the back line, whose feet would leave the screen.
      solo: (at) => ({ pos: v3(0.4 * at.x, 3.5, 11.3 + Math.max(0, at.z - 5.2)), look: v3(0.2 * at.x, 1.05, -1), fov: 46 }),
      broadcast: { pos: v3(0, 7.8, 13.6), look: v3(0, 0.4, 0.5), fov: 41 },
      low: { x: 4.6, back: 2.6 },
      half: {
        one: (at) => ({ pos: v3(0.4 * at.x, 3.5, 11.3 + Math.max(0, at.z - 5.2)), look: v3(0.2 * at.x, 1.05, -1), fov: 61 }),
        two: (at) => ({ pos: v3(0.8 * at.x, 3.5, 11.3 + Math.max(0, at.z - 5.2)), look: v3(0.55 * at.x, 1.05, -1), fov: 62 }),
      },
    },
    update(view, dt, inHand = true) {
      const v = view as BadmintonSceneView;
      const waiting = v.phase === 'serveWait';
      players = v.players.length;
      const s = v.shuttle && (inHand || !waiting) ? drawn(v.shuttle, waiting, dt) : null;
      if (waiting && !inHand) serve = null;
      // A trail would tell the real one from the false ones.
      trailed = v.decoys ? null : serve ? (serve.age < CATCH_UP ? null : s?.pos ?? null) : undefined;
      shuttle.update(s, v.phase === 'pointOver' || v.phase === 'matchOver', dt);
      items.group.visible = v.box !== undefined;
      items.update(v, s && !waiting && s.pos.y > 0.05 && v.phase !== 'matchOver' ? { ...v.shuttle!, pos: s.pos } : null, dt);
      feathers.update(dt);
      hall.update(v.phase, dt);
    },
    cut() {
      serve = null;
      feathers.clear();
      items.cut();
      hall.fans.cut();
    },
    onEvent(e) {
      if (e.type === 'hit' && e.hard) feathers.at(e.pos);
      if (e.type === 'fx' && e.name === 'box' && e.pos) items.taken(e.pos);
      if (e.type === 'fx' && e.name === 'used' && e.pos) items.used(e.pos, (e.data as Used).items, (e.data as Used).great !== undefined);
      if (e.type === 'fx' && e.name === 'floor' && e.pos) {
        shuttle.showFloorMark(e.pos);
        const out = (e.data as { inside?: boolean } | undefined)?.inside === false;
        hall.fans.landed(e.pos.z, !out ? null : outBy(e.pos, players > 2 ? BCOURT.doublesHalfWidth : BCOURT.singlesHalfWidth, BCOURT.halfLength));
      }
      hall.fans.onEvent(e);
    },
    sound(e) {
      if (e.type !== 'fx') return null;
      if (e.name === 'box') return { own: got };
      if (e.name === 'full') return { own: full };
      if (e.name === 'used') {
        const { items: used, great } = e.data as Used;
        return { own: great === 'back' ? sentBack : great ? greatShot : SOUND[used.at(-1)!] };
      }
      return e.name === 'floor' ? 'bounce' : e.name === 'net' ? 'net' : null;
    },
  };
}
