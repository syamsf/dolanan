import { createSocket, type Socket } from 'node:dgram';
import { isIPv4, type AddressInfo } from 'node:net';

/** "From where do you see me?" (STUN, RFC 8489): by it two browsers in two homes can find each other. It says nothing else, and keeps nothing. */
const COOKIE = 0x2112a442;
const [ASKED, ANSWERED, MAPPED] = [0x0001, 0x0101, 0x0020];
/** A second, for everyone together: a line asks a few times when it begins. */
const MOST = 500;

/** The answer to a question from there, or null when it was none. */
export function reply(q: Buffer, address: string, port: number): Buffer | null {
  if (q.length < 20 || q.length > 512 || q.readUInt16BE(0) !== ASKED || q.readUInt32BE(4) !== COOKIE || q.readUInt16BE(2) !== q.length - 20 || !isIPv4(address) || !(port > 0 && port < 65_536)) return null;
  const a = Buffer.alloc(32);
  a.writeUInt16BE(ANSWERED, 0);
  a.writeUInt16BE(12, 2);
  q.copy(a, 4, 4, 20);
  a.writeUInt16BE(MAPPED, 20);
  a.writeUInt16BE(8, 22);
  a.writeUInt8(1, 25);
  a.writeUInt16BE(port ^ (COOKIE >>> 16), 26);
  address.split('.').forEach((n, i) => a.writeUInt8(Number(n) ^ a[4 + i]!, 28 + i));
  return a;
}

/** `socket`: for the tests. */
export interface Stun { port: number; socket: Socket; close(): Promise<void> }

export async function openStun(port: number, address: string, most = MOST): Promise<Stun> {
  const s = createSocket('udp4');
  let [second, n] = [0, 0];
  s.on('message', (q, from) => {
    const now = Math.floor(Date.now() / 1000);
    if (now !== second) [second, n] = [now, 0];
    // Whatever a stranger sends, the matches go on: a throw in here would end the whole server.
    try {
      const a = n < most ? reply(q, from.address, from.port) : null;
      if (!a) return;
      n++;
      s.send(a, from.port, from.address, () => {}); // one that cannot be reached is its own affair
    } catch { /* a sender that nobody can be */ }
  });
  await new Promise<void>((done, fail) => {
    s.once('error', fail);
    s.bind(port, address, () => { s.off('error', fail); s.on('error', () => {}); done(); });
  });
  return { port: (s.address() as AddressInfo).port, socket: s, close: () => new Promise((done) => { s.close(() => done()); }) };
}
