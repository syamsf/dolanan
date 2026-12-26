import { aimLane, type AimProfile } from '../core/aim.ts';
import type { CalSwing } from '../core/calibration.ts';
import type { PlayerInput } from '../core/game.ts';
import type { SwingSense } from '../core/steer.ts';
import type { PhoneMsg } from '../shared/protocol.ts';

/**
 * The match input for what a player does with their phone (null for any other message).
 * `ageSec` is the message's age on the host clock, `arrivedMs` the host time it arrived; `profile`
 * is the player's learned aim, which turns a forehand's racket direction into a lane. `sense` knows the phone's last
 * swings: it sets the side right and tells how far to the left or right this one goes.
 */
export function phoneInput(msg: PhoneMsg, ageSec: number, arrivedMs: number, profile: AimProfile | null = null, sense?: SwingSense): PlayerInput | null {
  if (msg.type === 'swing') {
    const { side, steer } = sense?.read(msg) ?? { side: msg.side };
    const lane = aimLane(profile, msg.point, side);
    return { kind: 'swing', ageSec, arrivedMs, power: msg.power, side, shot: msg.shot, aim: msg.aim, tip: msg.tip, ...(msg.point !== undefined ? { point: msg.point } : {}), ...(msg.head !== undefined ? { head: msg.head } : {}), ...(msg.way !== undefined ? { way: msg.way } : {}), ...(steer !== undefined ? { steer } : {}), ...(lane ? { lane } : {}), ...(msg.drop ? { drop: true } : {}) };
  }
  switch (msg.type) {
    case 'serveReady': return { kind: 'serveReady', ageSec, arrivedMs };
    case 'aim': return { kind: 'aim', move: msg.move, turn: msg.turn, ageSec };
    case 'arm': return { kind: 'arm', swing: msg.swing ?? null };
    case 'throw': return { kind: 'release', dps: msg.dps, twist: msg.twist, ...(msg.dir !== undefined ? { dir: msg.dir } : {}), ageSec };
    case 'skip': return { kind: 'skip' };
    default: return null;
  }
}

/** A phone `swing` as a calibration swing: phone time `t` (swingFollow matches on it), host arrival `atMs`. */
export function calSwing(msg: Extract<PhoneMsg, { type: 'swing' }>, atMs: number): CalSwing {
  const s: CalSwing = { t: msg.t, atMs, power: msg.power, side: msg.side, shot: msg.shot };
  if (msg.aim !== undefined) s.aim = msg.aim;
  if (msg.tip !== undefined) s.tip = msg.tip;
  if (msg.point !== undefined) s.point = msg.point;
  if (msg.dbg !== undefined) s.dbg = msg.dbg;
  return s;
}
