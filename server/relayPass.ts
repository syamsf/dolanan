import { createHmac } from 'node:crypto';
import type { RelayPass } from '../src/shared/protocol.ts';

/** Where the relay is (deploy/relay.yaml), and the secret that it shares with this server. */
export interface RelayAt { ip: string; port: number; secret: string }

/** How long a password is good for, s: it only has to be when a line begins, and a new one is told every half hour. */
const GOOD_S = 7200;

/** For the members of one room. The relay makes the same out of the name and the secret, and keeps no list (the "TURN REST API" of coturn). `now`: ms. */
export function relayPass({ ip, port, secret }: RelayAt, room: string, now: number): RelayPass {
  const user = `${Math.floor(now / 1000) + GOOD_S}:${room}`;
  return { type: 'relay', ip, port, user, pass: createHmac('sha1', secret).update(user).digest('base64') };
}
