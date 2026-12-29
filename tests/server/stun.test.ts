import { createSocket } from 'node:dgram';
import { afterEach, describe, expect, it } from 'vitest';
import { openStun, reply, type Stun } from '../../server/stun.ts';

const ID = Buffer.from('0102030405060708090a0b0c', 'hex');
const request = (more = Buffer.alloc(0), type = 1, cookie = 0x2112a442): Buffer => {
  const head = Buffer.alloc(8);
  head.writeUInt16BE(type, 0);
  head.writeUInt16BE(more.length, 2);
  head.writeUInt32BE(cookie, 4);
  return Buffer.concat([head, ID, more]);
};

describe('the helper by which two homes find each other', () => {
  let open: Stun | null = null;
  afterEach(async () => { await open?.close(); open = null; });

  it('says from where it was asked, as RFC 5769 has it', () => {
    // The address of the RFC's sample answer: 192.0.2.1, port 32853.
    const r = reply(request(), '192.0.2.1', 32853)!;
    expect(r.readUInt16BE(0)).toBe(0x0101);
    expect(r.subarray(8, 20)).toEqual(ID);
    expect(r.subarray(20).toString('hex')).toBe('002000080001a147e112a643');
  });
  it('answers questions only, and with little more than was asked', () => {
    expect(reply(request(Buffer.from('80220004abcdabcd', 'hex')), '192.0.2.1', 1)).not.toBeNull();
    for (const bad of [Buffer.alloc(0), Buffer.from('hello'), request(undefined, 0x0101), request(undefined, 0x0003), request(undefined, 1, 5), request().subarray(0, 19), Buffer.concat([request(), Buffer.alloc(3)])]) expect(reply(bad, '192.0.2.1', 1)).toBeNull();
    expect(reply(request(), '2001:db8::1', 1)).toBeNull();
    expect(reply(request(), '192.0.2.1', 1)!.length).toBe(32);
  });
  it('stays up whatever comes, also from a port that nobody can have', async () => {
    open = await openStun(0, '127.0.0.1');
    for (const from of [{ address: '192.0.2.1', port: 0 }, { address: 'nonsense', port: 5 }, { address: '192.0.2.1', port: 70_000 }, {}]) {
      expect(() => open!.socket.emit('message', request(), from), JSON.stringify(from)).not.toThrow();
    }
    const s = createSocket('udp4');
    const answer = new Promise<Buffer>((r) => { s.once('message', r); });
    s.send(request(), open.port, '127.0.0.1');
    expect((await answer).length).toBe(32);
    await new Promise<void>((r) => { s.close(() => r()); });
  });
  it('does so over the network, and not without end', async () => {
    open = await openStun(0, '127.0.0.1', 5);
    const s = createSocket('udp4');
    let n = 0;
    let first: Buffer | null = null;
    s.on('message', (m) => { n++; first ??= m; });
    await new Promise<void>((r) => { s.bind(0, '127.0.0.1', r); });
    for (let i = 0; i < 40; i++) s.send(request(), open.port, '127.0.0.1');
    await new Promise((r) => { setTimeout(r, 200); });
    expect(n).toBe(5);
    expect(first!.readUInt16BE(26) ^ 0x2112).toBe(s.address().port);
    await new Promise<void>((r) => { s.close(() => r()); });
  });
});
