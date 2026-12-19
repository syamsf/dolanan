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
