import { MATCH_ID, save, shot, strike, thrown } from '../shared/matchData.ts';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { CalibrationFullError, HOST_BACK_MS, Relay, SAVE_INTERVAL_MS, makeRoomCode, type Conn } from '../../server/relay';
import type { Store } from '../../server/db';

class FakeConn implements Conn {
  guest?: string;
  own = true;
  from?: string;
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

  it('tells the host which app a phone has', () => {
    const { relay, host } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    relay.onMessage(p, JSON.stringify({ type: 'join', v: 4, room: 'ABCD', name: 'Ann', clientId: 'c1', device: { model: 'X', android: '16', app: '1.4' } }));
    expect(host.last()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann', app: '1.4' });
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

  it('passes the offer of a direct line and its answer on, and the number of what goes both ways', () => {
    const { relay, host } = setup();
    const p = new FakeConn('p1');
    relay.onConnect(p);
    join(relay, p, 'ABCD', 'c1');
    const say = (msg: object): void => relay.onMessage(host, JSON.stringify({ type: 'toPhone', clientId: 'c1', msg }));
    say({ type: 'direct', id: 3, sdp: 'v=0' });
    expect(p.last()).toEqual({ type: 'direct', id: 3, sdp: 'v=0' });
    say({ type: 'hit', quality: 'good', n: 8 });
    expect(p.last()).toEqual({ type: 'hit', quality: 'good', n: 8 });
    for (const msg of [{ type: 'direct', id: 3, sdp: 'v=0 too' }, { type: 'skip', n: 4 }]) {
      relay.onMessage(p, JSON.stringify(msg));
      expect(host.last()).toEqual({ type: 'fromPhone', clientId: 'c1', msg });
    }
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

describe('Relay with the database', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const PATH = 'calibration/tennis-20261220-150000.json';
  const AIM = { left: -25, middle: 35, right: 83 };

  function fakeStore(over: Partial<Store> = {}) {
    const calls: unknown[][] = [];
    const store: Store = {
      ready: async () => {},
      saveRun: async (r) => { calls.push(['saveRun', r]); return true; },
      loadAim: async (g, id) => { calls.push(['loadAim', g, id]); return AIM; },
      saveAim: async (g, id, name, prof) => { calls.push(['saveAim', g, id, name, prof]); return true; },
      saveMatch: async (m, seen, version) => { calls.push(['saveMatch', m, [...seen], version]); },
      ...over,
    };
    return { store, calls };
  }

  function room(store: Store | undefined, opts: { save?: () => Promise<string>; now?: () => number; version?: () => Promise<string> } = {}) {
    const relay = new Relay({ ...(opts.version ? { version: opts.version } : {}), makeCode: () => 'ABCD', save: opts.save ?? (async () => PATH), ...(store ? { store } : {}), ...(opts.now ? { now: opts.now } : {}) });
    const host = new FakeConn('h');
    relay.onConnect(host);
    relay.onMessage(host, '{"type":"host"}');
    const phone = new FakeConn('p1');
    relay.onConnect(phone);
    join(relay, phone, 'ABCD', 'c1', 'Ann');
    return { relay, host, phone };
  }
  const send = (r: Relay, c: Conn, m: object) => r.onMessage(c, JSON.stringify(m));

  it('stores a calibration run with its joined phone and the name it joined with', async () => {
    const { store, calls } = fakeStore();
    const { relay, host } = room(store);
    send(relay, host, { type: 'saveCalibration', game: 'tennis', data: { phone: 'Ann', steps: [] }, phoneId: 'c1' });
    await flush();
    expect(host.last()).toEqual({ type: 'calibrationSaved', path: PATH, stored: true });
    expect(calls).toEqual([['saveRun', { game: 'tennis', phoneId: 'c1', name: 'Ann', file: PATH, data: '{"phone":"Ann","steps":[]}' }]]);
  });

  it('stores a run without a player link when the phone is not in the room (a keyboard player)', async () => {
    const { store, calls } = fakeStore();
    const { relay, host } = room(store);
    send(relay, host, { type: 'saveCalibration', game: 'tennis', data: { phone: 'Keys', steps: [] } });
    await flush();
    expect(calls[0]![1]).toMatchObject({ phoneId: null, name: 'Keys' });
    send(relay, host, { type: 'saveCalibration', game: 'tennis', data: { phone: 'X', steps: [] }, phoneId: 'not-here' });
  });

  it('still saves the file, and says so, when the database fails', async () => {
    const { store } = fakeStore({ saveRun: async () => { throw new Error('down'); } });
    const { relay, host } = room(store);
    send(relay, host, { type: 'saveCalibration', game: 'tennis', data: { steps: [] }, phoneId: 'c1' });
    await flush();
    expect(host.last()).toEqual({ type: 'calibrationSaved', path: PATH, stored: false });
  });

  it('keeps the run in the database when the file cannot be written', async () => {
    const { store } = fakeStore();
    const { relay, host } = room(store, { save: async () => { throw new CalibrationFullError(); } });
    send(relay, host, { type: 'saveCalibration', game: 'tennis', data: { steps: [] }, phoneId: 'c1' });
    await flush();
    expect(host.last()).toEqual({ type: 'calibrationError', reason: 'full', stored: true });
  });

  it('stores a match with the phones that joined, also one that has left', async () => {
    const { store, calls } = fakeStore();
    const { relay, host, phone } = room(store, { version: async () => 'abc123' });
    const other = new FakeConn('p2');
    const device = { model: 'Pixel 9', android: '16', app: '1.1' };
    relay.onConnect(other);
    send(relay, other, { type: 'join', v: 4, room: 'ABCD', name: 'Ann', clientId: 'c2', device });
    relay.onClose(phone);
    send(relay, host, { type: 'saveMatch', ...save() });
    await flush();
    expect(host.last()).toEqual({ type: 'matchSaved', id: MATCH_ID, no: 1, ok: true });
    expect(calls).toEqual([['saveMatch', { type: 'saveMatch', ...save() }, [['c1', { name: 'Ann' }], ['c2', { name: 'Ann', device }]], 'abc123']]);
  });

  it('knows whose calibration it is, also once the phone has left', async () => {
    const { store, calls } = fakeStore();
    const { relay, host, phone } = room(store);
    relay.onClose(phone);
    send(relay, host, { type: 'saveCalibration', game: 'bowling', data: { throws: [] }, phoneId: 'c1' });
    await flush();
    expect(calls[0]![1]).toMatchObject({ phoneId: 'c1', name: 'Ann' });
  });

  it.each([['a throw', { throw: thrown(7) }], ['an arrow', { arrow: shot(7) }], ['strikes', { strikes: [strike(7), strike(8)] }]])('answers for %s by its number', async (_, record) => {
    const { store } = fakeStore({});
    const { relay, host } = room(store);
    send(relay, host, { type: 'saveMatch', ...save({ record }) });
    await flush();
    expect(host.last()).toEqual({ type: 'matchSaved', id: MATCH_ID, no: 7, ok: true });
  });

  it('says when a match was not stored: no database, one that fails, or a save still under way', async () => {
    const none = room(undefined);
    send(none.relay, none.host, { type: 'saveMatch', ...save() });
    await flush();
    expect(none.host.last()).toEqual({ type: 'matchSaved', id: MATCH_ID, no: 1, ok: false });
    let fail = (): void => {};
    const { store } = fakeStore({ saveMatch: () => new Promise((_, no) => { fail = () => no(new Error('down')); }) });
    const { relay, host } = room(store);
    send(relay, host, { type: 'saveMatch', ...save() });
    await flush();
    const before = host.sent.length;
    send(relay, host, { type: 'saveMatch', ...save() });
    await flush();
    expect(host.sent.length).toBe(before + 1);
    expect(host.last()).toEqual({ type: 'matchSaved', id: MATCH_ID, no: 1, ok: false });
    fail();
    await flush();
    expect(host.sent.length).toBe(before + 2);
    expect(host.last()).toEqual({ type: 'matchSaved', id: MATCH_ID, no: 1, ok: false });
  });

  it('takes a match only from a host', async () => {
    const { store, calls } = fakeStore();
    const { relay, phone } = room(store);
    send(relay, phone, { type: 'saveMatch', ...save() });
    await flush();
    expect(calls).toEqual([]);
  });

  it('loads a joined phone\u2019s aim for the host', async () => {
    const { store, calls } = fakeStore();
    const { relay, host } = room(store);
    send(relay, host, { type: 'loadAim', game: 'tennis', phoneId: 'c1' });
    await flush();
    expect(host.last()).toEqual({ type: 'aim', game: 'tennis', phoneId: 'c1', profile: AIM });
    expect(calls).toEqual([['loadAim', 'tennis', 'c1']]);
  });

  it('answers nothing about a phone that is not in the host\u2019s room', async () => {
    const { store, calls } = fakeStore();
    const { relay, host } = room(store);
    const before = host.sent.length;
    send(relay, host, { type: 'loadAim', game: 'tennis', phoneId: 'someone-else' });
    send(relay, host, { type: 'saveAim', game: 'tennis', phoneId: 'someone-else', profile: AIM });
    await flush();
    expect(host.sent.length).toBe(before);
    expect(calls).toEqual([]);
  });

  it('a failed or missing database loads no aim', async () => {
    const { store } = fakeStore({ loadAim: async () => { throw new Error('down'); } });
    const a = room(store);
    send(a.relay, a.host, { type: 'loadAim', game: 'tennis', phoneId: 'c1' });
    await flush();
    expect(a.host.last()).toEqual({ type: 'aim', game: 'tennis', phoneId: 'c1', profile: null, failed: true });
    const b = room(undefined);
    send(b.relay, b.host, { type: 'loadAim', game: 'tennis', phoneId: 'c1' });
    await flush();
    expect(b.host.last()).toEqual({ type: 'aim', game: 'tennis', phoneId: 'c1', profile: null });
  });

  it('saves and drops a joined phone\u2019s aim under the name it joined with', async () => {
    let t = 0;
    const { store, calls } = fakeStore();
    const { relay, host } = room(store, { now: () => t });
    send(relay, host, { type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: AIM });
    await flush();
    expect(host.last()).toEqual({ type: 'aimSaved', game: 'tennis', phoneId: 'c1', ok: true });
    t += SAVE_INTERVAL_MS;
    send(relay, host, { type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: null });
    await flush();
    expect(calls).toEqual([['saveAim', 'tennis', 'c1', 'Ann', AIM], ['saveAim', 'tennis', 'c1', 'Ann', null]]);
  });

  it('saves aim at most once per SAVE_INTERVAL_MS, and says when it could not', async () => {
    let t = 0;
    const { store, calls } = fakeStore();
    const { relay, host } = room(store, { now: () => t });
    send(relay, host, { type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: AIM });
    t += SAVE_INTERVAL_MS - 1;
    send(relay, host, { type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: AIM });
    await flush();
    // The refused second save answers at once; the first answers when the database does.
    expect(host.sent.filter((m) => m.type === 'aimSaved').map((m) => m.ok).sort()).toEqual([false, true]);
    expect(calls).toHaveLength(1);
    const down = room(fakeStore({ saveAim: async () => { throw new Error('down'); } }).store);
    send(down.relay, down.host, { type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: AIM });
    await flush();
    expect(down.host.last()).toEqual({ type: 'aimSaved', game: 'tennis', phoneId: 'c1', ok: false });
  });

  it('refuses database requests from a phone', async () => {
    const { store, calls } = fakeStore();
    const { relay, phone } = room(store);
    send(relay, phone, { type: 'loadAim', game: 'tennis', phoneId: 'c1' });
    await flush();
    expect(phone.last()).toEqual({ type: 'error', reason: 'badMessage' });
    expect(calls).toEqual([]);
  });
});

describe('other screens', () => {
  const KEY = 'a-secret-of-this-page';
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  /** A room HOST; other screens get SCRA, SCRB ... */
  function room(key: string | null = KEY) {
    const relay = new Relay({ makeCode: makeCodes('HOST', 'SCRA', 'SCRB', 'SCRC', 'SCRD') });
    const says = (c: Conn, m: object): void => relay.onMessage(c, JSON.stringify(m));
    const host = new FakeConn('h');
    says(host, { type: 'host', ...(key ? { key } : {}) });
    const screen = (id: string, o: object = {}): FakeConn => {
      const c = new FakeConn(`${id}-${Math.random()}`);
      says(c, { type: 'screen', v: 4, room: 'HOST', id, ...o });
      return c;
    };
    const phone = (code: string, clientId: string): FakeConn => {
      const c = new FakeConn(`${clientId}-${Math.random()}`);
      join(relay, c, code, clientId);
      return c;
    };
    return { relay, host, says, screen, phone };
  }

  it('get a code of their own, and the phones that use it play in the same room', () => {
    const { host, says, screen, phone } = room();
    const tv = screen('tv');
    expect(tv.last()).toEqual({ type: 'screenJoined', room: 'SCRA' });
    expect(host.last()).toEqual({ type: 'screenJoined', screen: 'tv', room: 'SCRA' });
    const p = phone('SCRA', 'c1');
    expect(p.last()).toEqual({ type: 'joined', room: 'SCRA' });
    expect(host.last()).toEqual({ type: 'phoneJoined', clientId: 'c1', name: 'Ann', screen: 'tv' });
    says(p, { type: 'swing', t: 1, power: 1, side: 'fore', shot: 'flat' });
    expect(host.last()).toMatchObject({ type: 'fromPhone', clientId: 'c1' });
    says(host, { type: 'toScreen', screen: 'tv', msg: { type: 'moment', at: 5, view: { a: { $map: [[0, 1]] } } } });
    expect(tv.last()).toEqual({ type: 'moment', at: 5, view: { a: { $map: [[0, 1]] } } });
  });

  it('lose nothing by a bad answer to a line they could do without', () => {
    const { host, says, screen } = room();
    const tv = screen('tv');
    const [before, there] = [host.sent.length, tv.sent.length];
    for (const msg of [{ type: 'direct', id: 2, sdp: 'v'.repeat(3501) }, { type: 'direct' }]) says(tv, msg);
    expect([host.sent.length, tv.sent.length]).toEqual([before, there]);
  });

  it('may say what they have got, answer the offer of a line, and nothing else', () => {
    const { host, says, screen } = room();
    const tv = screen('tv');
    says(tv, { type: 'got', s: 1, at: null, late: 120 });
    expect(host.last()).toEqual({ type: 'fromScreen', screen: 'tv', msg: { type: 'got', s: 1, at: null, late: 120 } });
    says(tv, { type: 'direct', id: 2, sdp: 'v=0' });
    expect(host.last()).toEqual({ type: 'fromScreen', screen: 'tv', msg: { type: 'direct', id: 2, sdp: 'v=0' } });
    const n = host.sent.length;
    for (const m of [
      { type: 'host' }, { type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 1 } }, { type: 'loadAim', game: 'tennis', phoneId: 'c1' },
      { type: 'saveCalibration', game: 'tennis', data: {} }, { type: 'toScreen', screen: 'tv', msg: {} }, { type: 'ready' }, { type: 'swing', t: 1, power: 1, side: 'fore', shot: 'flat' },
      { type: 'join', v: 4, room: 'HOST', name: 'x', clientId: 'x' }, { type: 'screen', v: 4, room: 'HOST', id: 'other' }, { type: 'got', s: 'x', at: 1, late: 1 },
    ]) {
      says(tv, m);
      expect(tv.last()).toEqual({ type: 'error', reason: 'badMessage' });
    }
    expect(host.sent.length).toBe(n);
  });

  it('are three at most, and need the right code and version', () => {
    const { relay, screen } = room();
    ['a', 'b', 'c'].forEach((id) => expect(screen(id).last().type).toBe('screenJoined'));
    expect(screen('d').last()).toEqual({ type: 'error', reason: 'full' });
    const c = new FakeConn('x');
    relay.onMessage(c, JSON.stringify({ type: 'screen', v: 4, room: 'NONE', id: 'x' }));
    expect(c.last()).toEqual({ type: 'error', reason: 'noRoom' });
    expect(screen('e', { v: 3 }).last()).toEqual({ type: 'error', reason: 'outdated', v: 4 });
  });

  it('keep their code and their phones when they go and come back', () => {
    const { relay, host, screen, phone, says } = room();
    const tv = screen('tv');
    const p = phone('SCRA', 'c1');
    relay.onClose(tv);
    expect(host.last()).toEqual({ type: 'screenLeft', screen: 'tv' });
    says(p, { type: 'ready' });
    expect(host.last()).toMatchObject({ type: 'fromPhone', clientId: 'c1' });
    expect(screen('tv').last()).toEqual({ type: 'screenJoined', room: 'SCRA' });
    expect(host.last()).toEqual({ type: 'screenJoined', screen: 'tv', room: 'SCRA' });
  });

  it('a page opened twice replaces the first, whose going then means nothing', () => {
    const { relay, host, screen } = room();
    const first = screen('tv');
    screen('tv');
    expect(first.last()).toEqual({ type: 'error', reason: 'replaced' }); // so that it does not come back and throw out the second
    expect(first.closed).toBe(true);
    relay.onClose(first);
    expect(host.last().type).toBe('screenJoined');
  });

  it('stay with their phones when the host\u2019s page is reloaded', () => {
    const { relay, host, says, screen, phone } = room();
    const tv = screen('tv');
    const p = phone('SCRA', 'c1');
    says(p, { type: 'ready' });
    const near = phone('HOST', 'c2');
    relay.onClose(host);
    vi.advanceTimersByTime(HOST_BACK_MS - 1000);
    const again = new FakeConn('h2');
    says(again, { type: 'host', key: KEY });
    expect(again.sent).toEqual([
      { type: 'roomCreated', room: 'HOST' },
      { type: 'screenJoined', screen: 'tv', room: 'SCRA' },
      { type: 'phoneJoined', clientId: 'c1', name: 'Ann', screen: 'tv', ready: true },
      { type: 'phoneJoined', clientId: 'c2', name: 'Ann' },
    ]);
    expect(tv.last()).toEqual({ type: 'screenJoined', room: 'SCRA' });
    vi.advanceTimersByTime(HOST_BACK_MS * 2);
    expect([p, near].some((c) => c.sent.some((m) => m.reason === 'hostLeft'))).toBe(false);
  });

  it('are named to a reloaded host also while they are away, as their phones are', () => {
    const { relay, host, says, screen, phone } = room();
    const tv = screen('tv');
    phone('SCRA', 'c1');
    relay.onClose(tv);
    relay.onClose(host);
    const again = new FakeConn('h2');
    says(again, { type: 'host', key: KEY });
    expect(again.sent.map((m) => m.type)).toEqual(['roomCreated', 'screenJoined', 'screenLeft', 'phoneJoined']);
  });

  it('nor anyone else can bring the server down with a strange message', () => {
    const { relay, host, screen } = room();
    const tv = screen('tv');
    const stranger = new FakeConn('s');
    const deep = '['.repeat(20_000) + ']'.repeat(20_000);
    for (const raw of ['{"type":{"toString":0,"valueOf":0}}', '{"type":["join"]}', 'null', '[]', '7', '"join"', deep, `{"type":"join","v":4,"room":${deep}}`]) {
      expect(() => relay.onMessage(stranger, raw)).not.toThrow();
      expect(stranger.last()).toEqual({ type: 'error', reason: 'badMessage' });
    }
    expect(() => relay.onMessage(host, `{"type":"toScreen","screen":"tv","msg":{"a":${deep}}}`)).not.toThrow();
    expect(() => relay.onMessage(host, `{"type":"saveCalibration","game":"tennis","data":{"a":${deep}}}`)).not.toThrow();
    expect(tv.last().type).toBe('screenJoined');
  });

  it('are told that the game has ended when the host stays away, or comes back as someone else', () => {
    const { relay, host, says, screen, phone } = room();
    const tv = screen('tv');
    const p = phone('SCRA', 'c1');
    relay.onClose(host);
    const other = new FakeConn('h2');
    says(other, { type: 'host', key: 'another-secret-of-a-page' });
    expect(other.last()).toEqual({ type: 'roomCreated', room: 'SCRB' });
    vi.advanceTimersByTime(HOST_BACK_MS + 1);
    expect(tv.last()).toEqual({ type: 'ended' });
    expect(p.last()).toEqual({ type: 'error', reason: 'hostLeft' });
    expect(relay.roomCount()).toBe(1);
    says(host, { type: 'host', key: KEY });
    expect(phone('SCRA', 'c1').last().type).toBe('error');
  });

  it('are what a room waits for: without any it ends at once', () => {
    const { relay, host, phone } = room();
    const p = phone('HOST', 'c1');
    relay.onClose(host);
    expect(p.last()).toEqual({ type: 'error', reason: 'hostLeft' });
    expect(relay.roomCount()).toBe(0);
  });

  it('can be made to look far away, with their phones and nobody else', () => {
    const { host, says, screen, phone } = room();
    const tv = screen('tv', { slow: true });
    expect(tv.sent).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(tv.last()).toEqual({ type: 'screenJoined', room: 'SCRA' });
    const far = phone('SCRA', 'c1');
    const near = phone('HOST', 'c2');
    vi.advanceTimersByTime(200);
    const n = host.sent.length;
    says(near, { type: 'ready' });
    expect(host.sent.length).toBe(n + 1);
    says(far, { type: 'ready' });
    expect(host.sent.length).toBe(n + 1);
    vi.advanceTimersByTime(200);
    expect(host.sent.length).toBe(n + 2);
    says(host, { type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 1 } });
    expect(near.last().type).toBe('ping');
    expect(far.last().type).toBe('joined');
  });
});

describe('friends over the internet', () => {
  const KEY = 'a-secret-of-this-page';
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function setup(o: { dev?: boolean } = {}) {
    const calls: { room: string; tell: (s: any) => void; stopped: number }[] = [];
    const relay = new Relay({
      makeCode: makeCodes('HOST', 'AAAA', 'BBBB', 'CCCC', 'DDDD'),
      ...(o.dev ? {} : { online: (room: string, tell: (s: any) => void) => { const c = { room, tell, stopped: 0 }; calls.push(c); return { stop: () => { c.stopped++; } }; } }),
    });
    const says = (c: Conn, m: object): void => relay.onMessage(c, JSON.stringify(m));
    let n = 0;
    const conn = (guest?: string): FakeConn => { const c = new FakeConn(`n${++n}`); if (guest) { c.guest = guest; c.own = false; } return c; };
    const host = conn();
    says(host, { type: 'host', key: KEY });
    const screen = (guest: string | undefined, id: string, code = 'HOST'): FakeConn => { const c = conn(guest); says(c, { type: 'screen', v: 4, room: code, id }); return c; };
    const phone = (guest: string | undefined, code: string, id: string): FakeConn => { const c = conn(guest); join(relay, c, code, id); return c; };
    return { relay, calls, says, conn, host, screen, phone };
  }
  const on = (s: ReturnType<typeof setup>): void => { s.says(s.host, { type: 'online', on: true }); s.calls.at(-1)!.tell({ state: 'on', url: 'https://x' }); };

  it('a guest cannot be a host, whatever it says', () => {
    const s = setup();
    on(s);
    const all = [
      { type: 'host' }, { type: 'host', key: KEY }, { type: 'online', on: true }, { type: 'online', on: false }, { type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 1 } },
      { type: 'toScreen', screen: 'tv', msg: {} }, { type: 'saveCalibration', game: 'tennis', data: {} }, { type: 'loadAim', game: 'tennis', phoneId: 'c1' },
      { type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: null }, { type: 'saveMatch' },
    ];
    const first = s.conn('HOST');
    const tv = s.screen('HOST', 'tv');
    const p = s.phone('HOST', 'AAAA', 'c1');
    const before = s.host.sent.length;
    for (const m of all) {
      for (const c of [first, tv, p]) {
        s.says(c, m);
        expect(c.last()).toEqual({ type: 'error', reason: 'badMessage' });
      }
    }
    expect(s.host.sent.length).toBe(before);
    expect(s.relay.roomCount()).toBe(1);
    expect(s.calls[0]!.stopped).toBe(0);
  });

  it('a guest comes only to the room that is online', () => {
    const s = setup();
    const other = s.conn();
    s.says(other, { type: 'host' });
    const room = other.last().room;
    on(s);
    expect(s.screen('HOST', 'tv', room).last()).toEqual({ type: 'error', reason: 'noRoom' });
    expect(s.phone('HOST', room, 'c1').last()).toEqual({ type: 'error', reason: 'noRoom' });
    const code = s.screen(undefined, 'tv2', room).last().room;
    expect(s.phone('HOST', code, 'c1').last()).toEqual({ type: 'error', reason: 'noRoom' });
    const tv = s.screen('HOST', 'tv');
    expect(tv.last().type).toBe('screenJoined');
    expect(s.phone('HOST', tv.last().room, 'c1').last().type).toBe('joined');
  });

  it('only the computer that runs the game can go online, and never in npm run dev', () => {
    const s = setup();
    s.host.own = false;
    s.says(s.host, { type: 'online', on: true });
    expect(s.host.last()).toEqual({ type: 'online', state: 'off', why: 'elsewhere' });
    expect(s.calls.length).toBe(0);
    const d = setup({ dev: true });
    d.says(d.host, { type: 'online', on: true });
    expect(d.host.last()).toEqual({ type: 'online', state: 'off', why: 'dev' });
  });

  it('says how it goes, and is stopped when it has failed', () => {
    const s = setup();
    s.says(s.host, { type: 'online', on: true });
    expect(s.host.last()).toEqual({ type: 'online', state: 'starting' });
    s.says(s.host, { type: 'online', on: true });
    expect(s.calls.length).toBe(1);
    expect(s.calls[0]!.room).toBe('HOST');
    s.calls[0]!.tell({ state: 'on', url: 'https://x' });
    expect(s.host.last()).toEqual({ type: 'online', state: 'on', url: 'https://x' });
    s.calls[0]!.tell({ state: 'off', why: 'ended' });
    expect(s.host.last()).toEqual({ type: 'online', state: 'off', why: 'ended' });
    expect(s.calls[0]!.stopped).toBe(1);
    const n = s.host.sent.length;
    s.calls[0]!.tell({ state: 'on', url: 'https://late' });
    expect(s.host.sent.length).toBe(n);
  });

  it('a reload keeps the link, also with nobody there yet, for 60 s', () => {
    const s = setup();
    on(s);
    s.relay.onClose(s.host);
    vi.advanceTimersByTime(HOST_BACK_MS - 1000);
    const again = s.conn();
    s.says(again, { type: 'host', key: KEY });
    expect(again.sent).toEqual([{ type: 'roomCreated', room: 'HOST' }, { type: 'online', state: 'on', url: 'https://x' }]);
    expect(s.calls[0]!.stopped).toBe(0);
    s.relay.onClose(again);
    vi.advanceTimersByTime(HOST_BACK_MS + 1);
    expect(s.calls[0]!.stopped).toBe(1);
    expect(s.relay.roomCount()).toBe(0);
  });

  it('stop sends guests away and leaves the others', () => {
    const s = setup();
    on(s);
    const [near, far, away] = [s.screen(undefined, 'near'), s.screen('HOST', 'far'), s.screen('HOST', 'away')];
    const [p1, p2] = [s.phone(undefined, near.last().room, 'c1'), s.phone('HOST', far.last().room, 'c2')];
    s.relay.onClose(away);
    s.says(s.host, { type: 'online', on: false });
    expect(far.last()).toEqual({ type: 'ended' });
    expect(p2.last()).toEqual({ type: 'error', reason: 'hostLeft' });
    expect(near.last().type).toBe('screenJoined');
    expect(p1.last().type).toBe('joined');
    expect(s.host.sent.slice(-3)).toEqual([{ type: 'phoneLeft', clientId: 'c2' }, { type: 'screenLeft', screen: 'far' }, { type: 'online', state: 'off' }]);
    expect(s.calls[0]!.stopped).toBe(1);
    expect(s.phone(undefined, 'BBBB', 'c3').last().type).toBe('error');
  });

  it('nobody slips in while the door closes', () => {
    const s = setup();
    on(s);
    const late = s.conn('HOST');
    s.says(s.host, { type: 'online', on: false });
    const n = s.host.sent.length;
    join(s.relay, late, 'HOST', 'c1');
    s.says(late, { type: 'screen', v: 4, room: 'HOST', id: 'tv' });
    expect(s.host.sent.length).toBe(n);
    expect(late.sent).toEqual([]);
  });

  it('another page that goes online takes over, and closing the server stops it', () => {
    const s = setup();
    on(s);
    const other = s.conn();
    s.says(other, { type: 'host' });
    s.says(other, { type: 'online', on: true });
    expect(s.host.last()).toEqual({ type: 'online', state: 'off', why: 'ended' });
    expect(s.calls.map((c) => c.stopped)).toEqual([1, 0]);
    s.relay.close();
    expect(s.calls.map((c) => c.stopped)).toEqual([1, 1]);
  });
});

describe('rooms with a key of their own', () => {
  const TAB = 'a-secret-of-this-page';
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  /** The first room is ROOA, with the key 'key-of-room-0-0000'. */
  function site(limits: { rooms?: number; roomsEach?: number } = {}) {
    let keys = 0;
    const relay = new Relay({
      makeCode: makeCodes('ROOA', 'ROOB', 'ROOC', 'ROOD', 'ROOE'),
      links: { makeKey: () => `key-of-room-${keys++}-0000`, mayHost: (p) => p === 'mine', rooms: 100, roomsEach: 100, idleMs: 60_000, ...limits },
    });
    const says = (c: Conn, m: object): void => relay.onMessage(c, JSON.stringify(m));
    let n = 0;
    const conn = (guest?: string): FakeConn => { const c = new FakeConn(`n${++n}`); if (guest) c.guest = guest; c.own = false; return c; };
    const host = (o: object = {}): FakeConn => { const c = conn(); says(c, { type: 'host', key: TAB, pass: 'mine', ...o }); return c; };
    const phone = (key: string | undefined, code: string, id: string): FakeConn => { const c = conn(key); join(relay, c, code, id); return c; };
    const screen = (key: string, code: string, id = 'tv'): FakeConn => { const c = conn(key); says(c, { type: 'screen', v: 4, room: code, id }); return c; };
    return { relay, says, conn, host, phone, screen };
  }
  const A = 'key-of-room-0-0000';
  const B = 'key-of-room-1-0000';

  it('are made for whoever may, each with another key', () => {
    const { relay, host } = site();
    expect(host().sent).toEqual([{ type: 'roomCreated', room: 'ROOA', key: A, echoes: true }]);
    expect(host({ key: 'the-secret-of-another-page' }).sent).toEqual([{ type: 'roomCreated', room: 'ROOB', key: B, echoes: true }]);
    expect([relay.roomByKey(A), relay.roomByKey(B), relay.roomByKey('key-of-room-9-0000')]).toEqual(['ROOA', 'ROOB', null]);
  });

  it('are not made for anyone else', () => {
    const { relay, host } = site();
    for (const pass of ['yours', '', undefined]) {
      const c = host({ pass });
      expect(c.sent).toEqual([{ type: 'refused', why: 'closed' }]);
      expect(c.closed).toBe(true);
    }
    expect(relay.roomCount()).toBe(0);
  });

  it('let in only who has their key: a guest of one is nobody in another, and without a key nobody comes in anywhere', () => {
    const { host, phone, screen } = site();
    const a = host();
    host({ key: 'the-secret-of-another-page' });
    expect(phone(A, 'ROOA', 'c1').last()).toEqual({ type: 'joined', room: 'ROOA' });
    expect(a.last()).toMatchObject({ type: 'phoneJoined', clientId: 'c1' });
    expect(screen(A, 'ROOA').last()).toEqual({ type: 'screenJoined', room: 'ROOC', echoes: true });
    for (const c of [phone(A, 'ROOB', 'c2'), phone(undefined, 'ROOA', 'c3'), screen(A, 'ROOB', 'tw')]) {
      expect(c.last()).toEqual({ type: 'error', reason: 'noRoom' });
      expect(c.closed).toBe(true);
    }
    expect(phone('ROOA', 'ROOA', 'c4').sent, 'its code is no key').toEqual([]);
  });

  it('cannot be made by a guest', () => {
    const { relay, says, conn, host } = site();
    host();
    const g = conn(A);
    says(g, { type: 'host', key: TAB, pass: 'mine' });
    expect(g.last()).toEqual({ type: 'error', reason: 'badMessage' });
    expect(relay.roomCount()).toBe(1);
  });

  it('are not opened through a tunnel as well', () => {
    const { says, host } = site();
    const h = host();
    says(h, { type: 'online', on: true });
    says(h, { type: 'online', on: false });
    expect(h.sent.length).toBe(1);
  });

  it('wait for their host also with only a phone there, and then they and their key are gone', () => {
    const { relay, host, phone, conn } = site();
    const h = host();
    const p = phone(A, 'ROOA', 'c1');
    relay.onClose(h);
    vi.advanceTimersByTime(HOST_BACK_MS - 1000);
    expect(p.last()).toEqual({ type: 'joined', room: 'ROOA' });
    vi.advanceTimersByTime(1001);
    expect(p.last()).toEqual({ type: 'error', reason: 'hostLeft' });
    expect(p.closed).toBe(true);
    expect(relay.roomByKey(A)).toBeNull();
    const late = conn(A);
    join(relay, late, 'ROOA', 'c2');
    expect(late.sent).toEqual([]);
  });

  it('are given back to their host, who hears which phones are still there', () => {
    const { relay, says, host, phone } = site();
    const h = host();
    const p = phone(A, 'ROOA', 'c1');
    phone(A, 'ROOA', 'c2');
    relay.onClose(h);
    says(p, { type: 'swing', t: 1, power: 0.5, side: 'fore', shot: 'flat' }); // to nobody
    says(p, { type: 'ready' });
    relay.onClose(p);
    phone(A, 'ROOA', 'c3');
    expect(host({ back: true, pass: undefined }).sent).toEqual([
      { type: 'roomCreated', room: 'ROOA', key: A, here: ['c2', 'c3'], echoes: true },
      { type: 'phoneJoined', clientId: 'c2', name: 'Ann', no: 2, line: 2 },
      { type: 'phoneJoined', clientId: 'c3', name: 'Ann', no: 3, line: 3 },
    ]);
    vi.advanceTimersByTime(HOST_BACK_MS * 2);
    expect(relay.roomByKey(A)).toBe('ROOA');
  });

  it('are not made anew for a page that only wants its old one back', () => {
    const { relay, host } = site();
    const h = host();
    relay.onClose(h);
    vi.advanceTimersByTime(HOST_BACK_MS + 1);
    const back = host({ back: true });
    expect(back.sent).toEqual([{ type: 'refused', why: 'gone' }]);
    expect(back.closed).toBe(true);
    expect(relay.roomCount()).toBe(0);
    expect(host().last()).toMatchObject({ type: 'roomCreated', room: 'ROOB' });
  });

  it('tell a page that another one with its secret goes on', () => {
    const { host, relay } = site();
    const first = host();
    const second = host();
    expect(first.last()).toEqual({ type: 'refused', why: 'replaced' });
    expect(first.closed).toBe(true);
    expect(second.last()).toMatchObject({ type: 'roomCreated', room: 'ROOA', key: A });
    relay.onClose(first);
    vi.advanceTimersByTime(HOST_BACK_MS * 2);
    expect(relay.roomByKey(A)).toBe('ROOA');
  });

  it('hear a beat, but not their phones', () => {
    const { relay, host, phone, screen } = site();
    const h = host();
    const p = phone(A, 'ROOA', 'c1');
    const tv = screen(A, 'ROOA');
    relay.beat();
    expect([h.last(), tv.last(), p.last()]).toEqual([{ type: 'beat' }, { type: 'beat' }, { type: 'joined', room: 'ROOA' }]);
  });

  it('are only so many, in all and for one address, until one has ended', () => {
    const { relay, says, conn } = site({ rooms: 3, roomsEach: 2 });
    const from = (address: string, key: string): FakeConn => { const c = conn(); c.from = address; says(c, { type: 'host', key: `the-secret-of-page-${key}`, pass: 'mine' }); return c; };
    const [one] = [from('a', '1'), from('a', '2')];
    const third = from('a', '3');
    expect(third.sent).toEqual([{ type: 'refused', why: 'busy' }]);
    expect(third.closed).toBe(true);
    expect(from('b', '4').last().type).toBe('roomCreated');
    expect(from('c', '5').last(), 'full').toEqual({ type: 'refused', why: 'busy' });
    expect(from('c', '1').last(), 'its own room, from anywhere').toMatchObject({ type: 'roomCreated', room: 'ROOA' });
    expect(one!.last()).toEqual({ type: 'refused', why: 'replaced' });
    says(from('c', '2'), { type: 'playing' });
    expect(relay.roomCount()).toBe(3);
    const back = from('b', '4');
    relay.onClose(back);
    vi.advanceTimersByTime(HOST_BACK_MS + 1);
    expect(from('c', '5').last().type).toBe('roomCreated');
  });

  it('end when nobody is there but their page, and no match is on', () => {
    const { relay, says, host, phone, screen } = site();
    const h = host();
    const wait = (ms: number): void => { for (let i = 0; i < ms; i += 10_000) { vi.advanceTimersByTime(10_000); relay.sweep(); } };
    wait(50_000);
    expect(relay.roomByKey(A)).toBe('ROOA');
    says(h, { type: 'playing' }); // two at the keyboard
    wait(50_000);
    const p = phone(A, 'ROOA', 'c1');
    wait(200_000);
    relay.onClose(p);
    wait(50_000);
    const tv = screen(A, 'ROOA');
    wait(200_000);
    relay.onClose(tv);
    wait(50_000);
    expect(relay.roomByKey(A)).toBe('ROOA');
    wait(20_000);
    expect(h.last()).toEqual({ type: 'refused', why: 'idle' });
    expect(h.closed).toBe(true);
    expect(relay.roomByKey(A)).toBeNull();
    expect(relay.isMember(h.id)).toBe(false);
  });

  it('tell a page by which line each phone is there, so that it knows who never went, also when nobody noticed that it was gone', () => {
    const { relay, host, phone } = site();
    const h = host();
    phone(A, 'ROOA', 'c1');
    const p = phone(A, 'ROOA', 'c2');
    const told = (c: FakeConn) => c.sent.filter((m) => m.type === 'phoneJoined').map((m) => [m.clientId, m.line]);
    expect(told(h)).toEqual([['c1', 1], ['c2', 2]]);
    relay.onClose(p); // the page does not hear this any more, though its line still seems to be there
    phone(A, 'ROOA', 'c2');
    expect(told(host({ back: true }))).toEqual([['c1', 1], ['c2', 3]]);
  });

  it('know their phones by a number, the same when one comes back', () => {
    const { relay, host, phone } = site();
    const h = host();
    const p = phone(A, 'ROOA', 'c1');
    phone(A, 'ROOA', 'c2');
    relay.onClose(p);
    phone(A, 'ROOA', 'c1');
    expect(h.sent.filter((m) => m.type === 'phoneJoined').map((m) => [m.clientId, m.no])).toEqual([['c1', 1], ['c2', 2], ['c1', 1]]);
  });

  it('store matches as far as their address may, and are told so when it may not', async () => {
    vi.useRealTimers();
    const asked: [string | undefined, boolean, boolean][] = [];
    let may = true;
    const saved: string[] = [];
    const relay = new Relay({
      store: { saveMatch: async (m: { id: string }) => { saved.push(m.id.slice(-1)); } } as unknown as Store,
      links: { makeKey: () => A, mayHost: () => true, rooms: 9, roomsEach: 9, idleMs: 1e9, mayKeep: (from, begins, bytes) => { asked.push([from, begins, bytes > 500]); return may; } },
    });
    const h = new FakeConn('h');
    h.from = '203.0.113.7';
    relay.onMessage(h, JSON.stringify({ type: 'host', key: TAB }));
    const keep = async (n: number): Promise<boolean> => {
      relay.onMessage(h, JSON.stringify({ type: 'saveMatch', ...save({ id: MATCH_ID.slice(0, -1) + n }) }));
      await new Promise((r) => { setTimeout(r, 0); });
      return h.last().ok;
    };
    expect([await keep(1), await keep(1), await keep(2)]).toEqual([true, true, true]);
    may = false;
    expect(await keep(3)).toBe(false);
    may = true;
    expect(await keep(3)).toBe(true);
    expect(saved.join('')).toBe('1123');
    expect(asked).toEqual([true, false, true, true, true].map((begins) => ['203.0.113.7', begins, true]));
  });

  it('are counted, and in which of them a match is on', () => {
    const { relay, says, host, phone, screen } = site();
    expect(relay.counts()).toEqual({ rooms: 0, matches: 0, phones: 0, screens: 0 });
    const h = host();
    host({ key: 'the-secret-of-another-page' });
    phone(A, 'ROOA', 'c1');
    const tv = screen(A, 'ROOA');
    says(h, { type: 'playing' });
    expect(relay.counts()).toEqual({ rooms: 2, matches: 1, phones: 1, screens: 1 });
    relay.onClose(tv);
    vi.advanceTimersByTime(89_000);
    expect(relay.counts()).toEqual({ rooms: 2, matches: 1, phones: 1, screens: 0 });
    vi.advanceTimersByTime(2000);
    expect(relay.counts().matches, 'its page has fallen silent').toBe(0);
    says(h, { type: 'playing' });
    says(h, { type: 'playing', on: false });
    expect(relay.counts().matches).toBe(0);
    says(h, { type: 'playing' });
    host();
    expect(relay.counts().matches, 'the page was loaded anew: its match is gone').toBe(0);
  });

  it('may finish what they play before an update, and no new one is made', () => {
    const { relay, says, host, phone } = site();
    const h = host();
    const p = phone(A, 'ROOA', 'c1');
    says(h, { type: 'playing' });
    relay.drain();
    expect(h.last()).toEqual({ type: 'updating' });
    const late = host({ key: 'the-secret-of-another-page' });
    expect(late.sent).toEqual([{ type: 'refused', why: 'updating' }]);
    expect(late.closed).toBe(true);
    expect(host({ key: 'the-secret-of-page-three', pass: 'yours' }).last(), 'also to whoever may make none: or a look from outside would find nothing wrong').toEqual({ type: 'refused', why: 'updating' });
    expect(relay.counts()).toMatchObject({ draining: true });
    relay.onClose(h);
    const back = host({ back: true });
    expect(back.sent.map((m) => m.type), 'its own room it gets back').toEqual(['roomCreated', 'updating', 'phoneJoined']);
    expect(relay.counts().matches, 'and its match goes on').toBe(1);
    expect(phone(A, 'ROOA', 'c2').last()).toEqual({ type: 'joined', room: 'ROOA' });
    relay.finish();
    expect(back.last()).toEqual({ type: 'refused', why: 'updating' });
    expect(back.closed).toBe(true);
    expect(p.last()).toEqual({ type: 'error', reason: 'hostLeft' });
    expect(relay.counts()).toEqual({ rooms: 0, matches: 0, phones: 0, screens: 0, draining: true });
  });

  it('are nothing that a server at home knows of', () => {
    const relay = new Relay({ makeCode: () => 'HOST' });
    const h = new FakeConn('h');
    relay.onMessage(h, JSON.stringify({ type: 'host', key: TAB, pass: 'x' }));
    relay.beat();
    expect(h.sent).toEqual([{ type: 'roomCreated', room: 'HOST' }]);
  });
});
