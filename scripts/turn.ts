import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { isIPv4 } from 'node:net';

/** A small client of the relay (TURN, RFC 8656), to see what it gives and what it refuses. Browsers and the app have their own. */
const COOKIE = Buffer.from('2112a442', 'hex');
const [ALLOCATE, REFRESH, PERMIT] = [0x003, 0x004, 0x008];
const A = { user: 0x0006, sealed: 0x0008, error: 0x0009, lifetime: 0x000d, peer: 0x0012, realm: 0x0014, nonce: 0x0015, relayed: 0x0016, transport: 0x0019 } as const;
type Attrs = Map<number, Buffer>;

function attr(type: number, value: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(value.length, 2);
  return Buffer.concat([head, value, Buffer.alloc((4 - (value.length % 4)) % 4)]);
}
function message(type: number, id: Buffer, attrs: Buffer[], key?: Buffer): Buffer {
  const body = Buffer.concat(attrs);
  const head = (length: number): Buffer => { const h = Buffer.alloc(4); h.writeUInt16BE(type, 0); h.writeUInt16BE(length, 2); return Buffer.concat([h, COOKIE, id]); };
  if (!key) return Buffer.concat([head(body.length), body]);
  const sealed = Buffer.concat([head(body.length + 24), body]);
  return Buffer.concat([sealed, attr(A.sealed, createHmac('sha1', key).update(sealed).digest())]);
}
function read(m: Buffer): Attrs {
  const all: Attrs = new Map();
  for (let i = 20; i + 4 <= m.length;) {
    const [type, n] = [m.readUInt16BE(i), m.readUInt16BE(i + 2)];
    all.set(type, m.subarray(i + 4, i + 4 + n));
    i += 4 + n + ((4 - (n % 4)) % 4);
  }
  return all;
}
/** Addresses are written turned over, so that no home router changes them on the way. */
const turned = (four: Buffer): Buffer => Buffer.from(four.map((b, i) => b ^ COOKIE[i]!));
const errorOf = (a: Attrs): number | null => { const e = a.get(A.error); return e ? (e[2]! & 7) * 100 + e[3]! : null; };

export interface RelaySaid {
  /** The address of our end of it, or null when it gave none, and then the `error`. */
  relayed: string | null;
  error: number | null;
  /** For each of `peers`: whether we may send there, or the error. */
  peers: ('ok' | number)[];
}

/** Throws when nobody answers. */
export async function askRelay(o: { ip: string; port: number; user: string; pass: string; peers?: string[]; /** Our end is held until this is over. */ hold?: Promise<unknown>; held?(): void }): Promise<RelaySaid> {
  const s = createSocket('udp4');
  s.on('error', () => {});
  const say = (type: number, attrs: Buffer[], key?: Buffer): Promise<Attrs> => new Promise((done, fail) => {
    const id = randomBytes(12);
    const raw = message(type, id, attrs, key);
    const asks = [0, 500, 1200, 2200].map((ms) => setTimeout(() => s.send(raw, o.port, o.ip), ms)); // a packet may be lost
    const end = (): void => { [...asks, late].forEach(clearTimeout); s.off('message', took); };
    const late = setTimeout(() => { end(); fail(new Error(`UDP ${o.port} does not answer: it has to be open at the provider and in the server's own firewall (npm run deploy -- relay-rules)`)); }, 4500);
    const took = (m: Buffer): void => { if (m.length >= 20 && m.subarray(8, 20).equals(id)) { end(); done(read(m)); } };
    s.on('message', took);
  });
  try {
    const udp = attr(A.transport, Buffer.from([17, 0, 0, 0]));
    const first = await say(ALLOCATE, [udp]);
    const [realm, nonce] = [first.get(A.realm), first.get(A.nonce)];
    if (!realm || !nonce) return { relayed: null, error: errorOf(first), peers: [] };
    const who = [attr(A.user, Buffer.from(o.user)), attr(A.realm, realm), attr(A.nonce, nonce)];
    const key = createHash('md5').update(`${o.user}:${realm.toString()}:${o.pass}`).digest();
    const got = await say(ALLOCATE, [udp, ...who], key);
    const at = got.get(A.relayed);
    if (!at) return { relayed: null, error: errorOf(got), peers: [] };
    const peers: RelaySaid['peers'] = [];
    for (const p of o.peers ?? []) {
      if (!isIPv4(p)) throw new Error(`${p} is no address`);
      const there = Buffer.concat([Buffer.from([0, 1, 0x35 ^ 0x21, 0x12]), turned(Buffer.from(p.split('.').map(Number)))]);
      peers.push(errorOf(await say(PERMIT, [attr(A.peer, there), ...who], key)) ?? 'ok');
    }
    o.held?.();
    await o.hold;
    await say(REFRESH, [attr(A.lifetime, Buffer.alloc(4)), ...who], key); // we are done with it
    return { relayed: [...turned(at.subarray(4, 8))].join('.'), error: null, peers };
  } finally {
    s.close();
  }
}
