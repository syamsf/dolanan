import { PerspectiveCamera, Vector3 } from 'three';
import { easePose, soloFocus } from '../../src/core/follow.ts';
import type { CameraPose, GameMatch, CourtScene } from '../../src/core/game.ts';
import type { Vec3 } from '../../src/core/vec.ts';

export interface Framing { frames: number; feet: number; head: number; contacts: number; contact: number }

/**
 * Play solo matches at 60 fps with the scene's solo camera easing after the player in slot 0, who swings
 * when the contact comes. Counts the frames with the player's feet, head and, from 0.9 s before it, the
 * next contact on a 16:9 screen (the timing ring is still fading in before that).
 */
export function soloFraming(scene: CourtScene, matches: GameMatch[], seconds: number): Framing {
  const cam = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
  const v = new Vector3();
  const visible = (p: Vec3, y: number): boolean => {
    v.set(p.x, y, p.z).project(cam);
    return Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1;
  };
  const f: Framing = { frames: 0, feet: 0, head: 0, contacts: 0, contact: 0 };
  for (const m of matches) {
    let pose: CameraPose | null = null;
    for (let i = 0; i < 60 * seconds && m.view.winner === null; i++) {
      const before = m.view;
      const c = before.contact;
      if (before.serveWaitSlot === 0) {
        m.input(0, { kind: 'serveReady' });
        m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
      }
      if (c?.slot === 0 && !c.swung && c.inSec <= 0) m.input(0, { kind: 'swing', ageSec: -c.inSec, power: 0.7, side: 'auto' });
      m.step(1 / 60);
      const view = m.view;
      const me = view.players.find((p) => p.slot === 0)!.pos;
      const target = scene.cameras.solo(soloFocus(view));
      pose = pose ? easePose(pose, target, 1 / 60) : target;
      cam.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
      cam.fov = pose.fov;
      cam.updateProjectionMatrix();
      cam.lookAt(pose.look.x, pose.look.y, pose.look.z);
      cam.updateMatrixWorld();
      f.frames++;
      f.feet += Number(visible(me, 0.05));
      f.head += Number(visible(me, 1.98));
      const next = view.contact;
      if (next?.slot === 0 && !next.swung && next.inSec <= 0.9 && next.inSec >= -0.1) {
        f.contacts++;
        f.contact += Number(visible(next.pos, next.pos.y));
      }
    }
  }
  return f;
}

/** Doubles matches seen by the fixed camera: the share of frames with all four players on screen, head to feet. */
export function doublesFraming(scene: CourtScene, matches: GameMatch[], seconds: number): number {
  const { pos, look, fov } = scene.cameras.broadcast;
  const cam = new PerspectiveCamera(fov, 16 / 9, 0.1, 200);
  cam.position.set(pos.x, pos.y, pos.z);
  cam.lookAt(look.x, look.y, look.z);
  cam.updateMatrixWorld();
  const v = new Vector3();
  const visible = (p: Vec3, y: number): boolean => {
    v.set(p.x, y, p.z).project(cam);
    return Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
  };
  let frames = 0;
  let good = 0;
  for (const m of matches) {
    for (let i = 0; i < 60 * seconds && m.view.winner === null; i++) {
      const { contact: c, serveWaitSlot } = m.view;
      if (serveWaitSlot === 0) {
        m.input(0, { kind: 'serveReady' });
        m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
      }
      if (c?.slot === 0 && !c.swung && c.inSec <= 0) m.input(0, { kind: 'swing', ageSec: -c.inSec, power: 0.7, side: 'auto' });
      m.step(1 / 60);
      frames++;
      good += Number(m.view.players.every((p) => visible(p.pos, 0) && visible(p.pos, 1.98)));
    }
  }
  return good / frames;
}

/** Play solo matches with a hard-hitting human; the furthest any player gets from the court's centre. */
export function furthest(matches: GameMatch[], seconds: number): { x: number; far: number } {
  const out = { x: 0, far: 0 };
  for (const m of matches) {
    for (let i = 0; i < 60 * seconds && m.view.winner === null; i++) {
      const { contact: c, serveWaitSlot } = m.view;
      if (serveWaitSlot === 0) {
        m.input(0, { kind: 'serveReady' });
        m.input(0, { kind: 'swing', ageSec: 0, power: 1, side: 'auto' });
      }
      if (c?.slot === 0 && !c.swung && c.inSec <= 0) m.input(0, { kind: 'swing', ageSec: -c.inSec, power: 1, side: 'auto', shot: 'topspin' });
      m.step(1 / 60);
      for (const p of m.view.players) {
        out.x = Math.max(out.x, Math.abs(p.pos.x));
        out.far = Math.max(out.far, -p.pos.z);
      }
    }
  }
  return out;
}
