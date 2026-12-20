import { describe, it, expect } from 'vitest';
import { CalibrationFullError, Relay, SAVE_INTERVAL_MS, makeRoomCode, type Conn } from '../../server/relay';

class FakeConn implements Conn {
  sent: any[] = [];
  closed = false;
  constructor(public id: string) {}
  send(data: string) { this.sent.push(JSON.parse(data)); }
  close() { this.closed = true; }
  last() { return this.sent[this.sent.length - 1]; }
}

const join = (r: Relay, c: Conn, room: string, clientId: string, name = 'Ann') =>
  r.onMessage(c, JSON.stringify({ type: 'join', v: 4, room, name, clientId }));

function makeCodes(...codes: string[]) {
  let i = 0;
  return () => codes[i++ % codes.length]!;
}

function setup() {
  const relay = new Relay({ makeCode: () => 'ABCD' });
  const host = new FakeConn('h');
  relay.onConnect(host);
  relay.onMessage(host, JSON.stringify({ type: 'host' }));
  return { relay, host };
}

describe('Relay', () => {
  it('host gets a room code', () => {
    const relay = new Relay();
    const host = new FakeConn('h');
    relay.onConnect(host);
    relay.onMessage(host, '{"type":"host"}');
    expect(host.last().type).toBe('roomCreated');
    expect(host.last().room).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(makeRoomCode()).toMatch(/^[A-HJ-NP-Z]{4}$/);
  });

  it('phone joins and host is told', () => {
    const { relay, host } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ABCD', 'c1');
    expect(p.last()).toEqual({ type: 'joined', room: 'ABCD' });
    expect(host.last()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann' });
  });

  it('a clientId of * is a badMessage', () => {
    const { relay } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ABCD', '*');
    expect(p.last()).toEqual({ type: 'error', reason: 'badMessage' });
  });

  it('a disconnected phone stops counting toward the limit; its clientId can rejoin normally', () => {
    const { relay, host } = setup();
    const ps = [1, 2, 3, 4].map((i) => new FakeConn('p' + i));
    ps.forEach((p, i) => { relay.onConnect(p); join(relay, p, 'ABCD', 'c' + (i + 1)); });
    relay.onClose(ps[0]);
    expect(host.last()).toEqual({ type: 'phoneLeft', clientId: 'c1' });
    const fresh = new FakeConn('p5');
    relay.onConnect(fresh);
    join(relay, fresh, 'ABCD', 'c5');
    expect(fresh.last()).toEqual({ type: 'joined', room: 'ABCD' });
    relay.onClose(fresh);
    const back = new FakeConn('p1b');
    relay.onConnect(back);
    join(relay, back, 'ABCD', 'c1');
    expect(back.last()).toEqual({ type: 'joined', room: 'ABCD' });
    expect(host.last()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann' });
    // host messages to the departed phone are dropped, not delivered to a stale connection
    relay.onMessage(host, JSON.stringify({ type: 'toPhone', clientId: 'c5', msg: { type: 'hit', quality: 'good' } }));
    expect(fresh.sent.filter((m) => m.type === 'hit')).toHaveLength(0);
  });

  it('wrong room code', () => {
    const { relay } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ZZZZ', 'c1');
    expect(p.last()).toEqual({ type: 'error', reason: 'noRoom' });
  });

  it('fifth distinct phone is refused but a rejoin is not', () => {
    const { relay, host } = setup();
    const ps = [1, 2, 3, 4, 5].map((i) => new FakeConn('p' + i));
    ps.forEach((p, i) => { relay.onConnect(p); join(relay, p, 'ABCD', 'c' + (i + 1)); });
    for (let i = 0; i < 4; i++) expect(ps[i].last().type).toBe('joined');
    expect(ps[4].last()).toEqual({ type: 'error', reason: 'full' });
    const before = host.sent.length;
    const again = new FakeConn('p1b');
    relay.onConnect(again);
    join(relay, again, 'ABCD', 'c1');
    expect(again.last()).toEqual({ type: 'joined', room: 'ABCD' });
    expect(host.sent.length).toBe(before + 1);
    expect(host.last()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann' });
    expect(ps[0].closed).toBe(true);
    // old connection closing does not announce phoneLeft
    relay.onClose(ps[0]);
    expect(host.sent.length).toBe(before + 1);
  });

  it('swing forwarded to host', () => {
    const { relay, host } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ABCD', 'c1');
    const swing = { type: 'swing', t: 5, power: 0.5, side: 'fore', shot: 'flat' };
    relay.onMessage(p, JSON.stringify(swing));
    expect(host.last()).toEqual({ type: 'fromPhone', clientId: 'c1', msg: swing });
  });

  it("toPhone '*' reaches every phone unwrapped", () => {
    const { relay, host } = setup();
    const a = new FakeConn('a'), b = new FakeConn('b');
    [a, b].forEach((p, i) => { relay.onConnect(p); join(relay, p, 'ABCD', 'c' + i); });
    const msg = { type: 'hit', quality: 'good' };
    relay.onMessage(host, JSON.stringify({ type: 'toPhone', clientId: '*', msg }));
    expect(a.last()).toEqual(msg);
    expect(b.last()).toEqual(msg);
    relay.onMessage(host, JSON.stringify({ type: 'toPhone', clientId: 'c1', msg: { type: 'hit', quality: 'weak' } }));
    expect(b.last()).toEqual({ type: 'hit', quality: 'weak' });
    expect(a.last()).toEqual(msg);
  });

  it('phone close -> phoneLeft; host close -> hostLeft to phones and room deleted', () => {
    const { relay, host } = setup();
    const a = new FakeConn('a'), b = new FakeConn('b');
    [a, b].forEach((p, i) => { relay.onConnect(p); join(relay, p, 'ABCD', 'c' + i); });
    relay.onClose(a);
    expect(host.last()).toEqual({ type: 'phoneLeft', clientId: 'c0' });
    relay.onClose(host);
    expect(b.last()).toEqual({ type: 'error', reason: 'hostLeft' });
    expect(relay.roomCount()).toBe(0);
  });

  it('garbage -> badMessage, relay keeps working', () => {
    const { relay, host } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    relay.onMessage(p, 'not json');
    expect(p.last()).toEqual({ type: 'error', reason: 'badMessage' });
    join(relay, p, 'ABCD', 'c1');
    expect(p.last().type).toBe('joined');
    expect(host.last().type).toBe('phoneJoined');
  });

  it('answers an unassigned join with a missing or wrong version with outdated', () => {
    const { relay } = setup();
    for (const v of [undefined, 1, 2, 3]) {
      const p = new FakeConn('p' + v);
      relay.onConnect(p);
      relay.onMessage(p, JSON.stringify({ type: 'join', v, room: 'ABCD', name: 'A', clientId: 'c1' }));
      expect(p.sent).toEqual([{ type: 'error', reason: 'outdated', v: 4 }]);
    }
  });

  it('a v4 join to an unknown room is still noRoom', () => {
    const { relay } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ZZZZ', 'c1');
    expect(p.last()).toEqual({ type: 'error', reason: 'noRoom' });
  });

  it('a member phone join is badMessage and ready is forwarded', () => {
    const { relay, host } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ABCD', 'c1');
    join(relay, p, 'ABCD', 'c1');
    expect(p.last()).toEqual({ type: 'error', reason: 'badMessage' });
    relay.onMessage(p, '{"type":"ready"}');
    expect(host.last()).toEqual({ type: 'fromPhone', clientId: 'c1', msg: { type: 'ready' } });
  });

  describe('saveCalibration', () => {
    const flush = () => new Promise((r) => setTimeout(r, 0));
    const save = (data: unknown, game = 'badminton') =>
      JSON.stringify({ type: 'saveCalibration', game, data });
    const PATH = 'calibration/badminton-20261220-071500.json';

    function withSave(fn: (g: string, j: string) => Promise<string>, now?: () => number) {
      const relay = new Relay({ makeCode: () => 'ABCD', save: fn, ...(now ? { now } : {}) });
      const host = new FakeConn('h');
      relay.onConnect(host);
      relay.onMessage(host, '{"type":"host"}');
      return { relay, host };
    }

    it('saves for the host and replies calibrationSaved', async () => {
      const calls: [string, string][] = [];
      const { relay, host } = withSave(async (g, j) => { calls.push([g, j]); return PATH; });
      relay.onMessage(host, save({ a: 1 }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationSaved', path: PATH });
      expect(calls).toEqual([['badminton', '{"a":1}']]);
    });

    it('refuses saveCalibration from a phone', async () => {
      let called = false;
      const { relay } = withSave(async () => { called = true; return PATH; });
      const p = new FakeConn('p1');
      relay.onConnect(p);
      join(relay, p, 'ABCD', 'c1');
      relay.onMessage(p, save({ a: 1 }));
      await flush();
      expect(p.last()).toEqual({ type: 'error', reason: 'badMessage' });
      expect(called).toBe(false);
    });

    it('replies tooBig over 256 KB', async () => {
      let called = false;
      const { relay, host } = withSave(async () => { called = true; return PATH; });
      relay.onMessage(host, save({ blob: 'x'.repeat(300 * 1024) }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationError', reason: 'tooBig' });
      expect(called).toBe(false);
    });

    it('replies unavailable without a save function', () => {
      const { relay, host } = setup();
      relay.onMessage(host, save({ a: 1 }));
      expect(host.last()).toEqual({ type: 'calibrationError', reason: 'unavailable' });
    });

    it('replies writeFailed when save rejects', async () => {
      const { relay, host } = withSave(async () => { throw new Error('disk'); });
      relay.onMessage(host, save({ a: 1 }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationError', reason: 'writeFailed' });
    });

    it('rejects a phone message over 4096 bytes', () => {
      const { relay, host } = setup();
      const p = new FakeConn('p1');
      relay.onConnect(p);
      join(relay, p, 'ABCD', 'c1');
      const before = host.sent.length;
      relay.onMessage(p, JSON.stringify({ type: 'swing', pad: 'x'.repeat(5000) }));
      expect(p.last()).toEqual({ type: 'error', reason: 'badMessage' });
      expect(host.sent.length).toBe(before);
    });

    it('replies tooSoon to a second save within SAVE_INTERVAL_MS on the same connection', async () => {
      expect(SAVE_INTERVAL_MS).toBe(5000);
      let t = 1_000_000;
      let calls = 0;
      const { relay, host } = withSave(async () => { calls++; return PATH; }, () => t);
      relay.onMessage(host, save({ a: 1 }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationSaved', path: PATH });
      t += SAVE_INTERVAL_MS - 1;
      relay.onMessage(host, save({ a: 2 }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationError', reason: 'tooSoon' });
      expect(calls).toBe(1);
      t += 1;
      relay.onMessage(host, save({ a: 3 }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationSaved', path: PATH });
      expect(calls).toBe(2);
    });

    it('counts the save interval per host connection', async () => {
      let calls = 0;
      const relay = new Relay({ makeCode: makeCodes('ABCD', 'EFGH'), save: async () => { calls++; return PATH; }, now: () => 0 });
      const h1 = new FakeConn('h1');
      const h2 = new FakeConn('h2');
      relay.onMessage(h1, '{"type":"host"}');
      relay.onMessage(h2, '{"type":"host"}');
      relay.onMessage(h1, save({ a: 1 }));
      relay.onMessage(h2, save({ a: 1 }));
      await flush();
      expect(h1.last()).toEqual({ type: 'calibrationSaved', path: PATH });
      expect(h2.last()).toEqual({ type: 'calibrationSaved', path: PATH });
      expect(calls).toBe(2);
    });

    it('replies full when the save reports the folder is full', async () => {
      const { relay, host } = withSave(async () => { throw new CalibrationFullError(); });
      relay.onMessage(host, save({ a: 1 }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationError', reason: 'full' });
    });

    it('rejects an oversized message from a connection with no role yet', () => {
      const { relay, host } = setup();
      const c = new FakeConn('x');
      relay.onConnect(c);
      const before = host.sent.length;
      relay.onMessage(c, JSON.stringify({ type: 'join', v: 4, room: 'ABCD', name: 'Ann', clientId: 'c1', pad: 'x'.repeat(5000) }));
      expect(c.last()).toEqual({ type: 'error', reason: 'badMessage' });
      expect(host.sent.length).toBe(before);
      // a host message that big is refused too: the connection does not become a host
      relay.onMessage(c, JSON.stringify({ type: 'host', pad: 'x'.repeat(5000) }));
      expect(c.last()).toEqual({ type: 'error', reason: 'badMessage' });
      expect(relay.roomCount()).toBe(1);
    });

    it('caps host toPhone messages at 4096 bytes', () => {
      const { relay, host } = setup();
      const p = new FakeConn('p1');
      relay.onConnect(p);
      join(relay, p, 'ABCD', 'c1');
      const state = (banner: string) => JSON.stringify({
        type: 'toPhone', clientId: 'c1', msg: { type: 'state', screen: 'lobby', slot: null, team: null, score: '', prompt: null, banner, debug: false },
      });
      relay.onMessage(host, state('ok'));
      expect(p.last()).toMatchObject({ type: 'state', banner: 'ok' });
      const before = p.sent.length;
      relay.onMessage(host, state('x'.repeat(5000)));
      expect(host.last()).toEqual({ type: 'error', reason: 'badMessage' });
      expect(p.sent.length).toBe(before);
    });

    it('lets the host send messages over 4096 bytes', async () => {
      const { relay, host } = withSave(async () => PATH);
      relay.onMessage(host, save({ blob: 'x'.repeat(10 * 1024) }));
      await flush();
      expect(host.last()).toEqual({ type: 'calibrationSaved', path: PATH });
    });
  });
});
