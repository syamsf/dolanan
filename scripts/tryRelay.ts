import { readFileSync } from 'node:fs';
import type { RelayAt } from '../server/relayPass.ts';

/** `RELAY=<ip>:<port> RELAY_SECRET_FILE=<file>`: a check then goes by that relay, with every other way shut. With `RELAY_ALL=1` the other ways stay open, as for a player: with a port where nothing is, the relay is down. Also one on this computer, which the settings of a site would not take. */
const [ip, port] = (process.env.RELAY ?? '').split(':');
export const relayAt: RelayAt | null = ip && port ? { ip, port: Number(port), secret: readFileSync(process.env.RELAY_SECRET_FILE ?? '', 'utf8').trim() } : null;
export const onlyRelay = relayAt !== null && !process.env.RELAY_ALL;
/** The word that the label has to say. */
export const WAY = onlyRelay ? /relay/ : /direct/;
/** For a page, before it opens a line. */
export const ONLY_RELAY = "(() => { const R = RTCPeerConnection; window.RTCPeerConnection = class extends R { constructor(c) { super({ ...c, iceTransportPolicy: 'relay' }); } }; })()";
