import { MATCH_ID, save, shot, thrown } from '../shared/matchData.ts';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { CalibrationFullError, HOST_BACK_MS, Relay, SAVE_INTERVAL_MS, makeRoomCode, type Conn } from '../../server/relay';
import type { Store } from '../../server/db';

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

  it.each([['a throw', { throw: thrown(7) }], ['an arrow', { arrow: shot(7) }]])('answers for %s by its number', async (_, record) => {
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

  it('may say what they have got, and nothing else', () => {
    const { host, says, screen } = room();
    const tv = screen('tv');
    says(tv, { type: 'got', s: 1, at: null, late: 120 });
    expect(host.last()).toEqual({ type: 'fromScreen', screen: 'tv', msg: { type: 'got', s: 1, at: null, late: 120 } });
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
