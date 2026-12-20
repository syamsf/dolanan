import type { CalSwing } from '../core/calibration.ts';
import type { PlayerInput } from '../core/game.ts';
import type { PhoneMsg } from '../shared/protocol.ts';

/**
 * The match input for a phone `swing` or `serveReady` message (null for any other message).
 * `ageSec` is the message's age on the host clock, `arrivedMs` the host time it arrived.
 */
export function phoneInput(msg: PhoneMsg, ageSec: number, arrivedMs: number): PlayerInput | null {
  if (msg.type === 'swing') {
    return { kind: 'swing', ageSec, arrivedMs, power: msg.power, side: msg.side, shot: msg.shot, aim: msg.aim, tip: msg.tip };
  }
  if (msg.type === 'serveReady') return { kind: 'serveReady', ageSec, arrivedMs };
  return null;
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
