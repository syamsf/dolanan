import { describe, expect, it, vi } from 'vitest';
import { FriendLine } from '../../src/host/friendLine.ts';
import { ScreenLines } from '../../src/host/screenLines.ts';
import type { RtcEvents } from '../../src/host/lines.ts';
import { squeeze, unsqueeze } from '../../src/core/online/squeeze.ts';
import type { Got } from '../../src/shared/protocol.ts';

const ASKS = { type: 'direct', id: 0, sdp: 'again' } as const;
const settle = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

describe('the lines to the other screens', () => {
  function set(on = true) {
    const lines: { on: RtcEvents; sent: (string | ArrayBuffer)[]; shut: boolean }[] = [];
    const offers: { screen: string; id: number }[] = [];
    const heard: [string, Got][] = [];
    const s = new ScreenLines({
      open: (e) => { const l = { on: e, sent: [] as (string | ArrayBuffer)[], shut: false }; lines.push(l); return { offer: () => Promise.resolve('sdp'), answer: () => Promise.resolve(), send: (r) => { l.sent.push(r); }, close: () => { l.shut = true; } }; },
      offer: (screen, m) => { offers.push({ screen, id: m.id }); },
      got: (screen, m) => { heard.push([screen, m]); },
    }, on);
    return { s, lines, offers, heard };
  }

  it('are offered to each, and take nothing but what a screen says', async () => {
    const { s, lines, offers, heard } = set();
    s.joined('tv');
    await settle();
    expect(offers, 'nobody is told an address who has not asked').toEqual([]);
    s.said('tv', ASKS, 0);
    await settle();
    expect(offers.map((o) => o.screen)).toEqual(['tv']);
    expect(s.send('tv', { type: 'clock', s: 1, h: 2 }), 'not open yet').toBe(false);
    lines[0]!.on.open();
    vi.spyOn(performance, 'now').mockReturnValue(100);
    for (const raw of ['nonsense', '{"type":"swing"}', '{"type":"got","s":5,"at":null,"late":100}']) lines[0]!.on.message(raw);
    expect(heard).toEqual([['tv', { type: 'got', s: 5, at: null, late: 100 }]]);
    expect(s.send('tv', { type: 'clock', s: 1, h: 2 })).toBe(true);
    expect(lines[0]!.sent.at(-1)).toBe('{"type":"clock","s":1,"h":2}');
    vi.spyOn(performance, 'now').mockReturnValue(1700);
    vi.restoreAllMocks();
  });

  it('carry small moments to a screen that can take them, and all else as it is', () => {
    const { s, lines } = set();
    const moment = { type: 'moment', at: 5.123456, view: { x: 1.23456789, y: 'z'.repeat(1200) } } as never;
    s.joined('tv');
    s.said('tv', ASKS, 0);
    const { on, sent } = lines[0]!;
    on.open();
    on.message('{"type":"got","s":5,"at":null,"late":100}');
    s.send('tv', moment);
    expect(typeof sent.at(-1), 'it has not said that it can').toBe('string');
    on.message('{"type":"got","s":5,"at":null,"late":100,"z":true}');
    s.send('tv', moment);
    expect(JSON.parse(unsqueeze(sent.at(-1) as ArrayBuffer))).toEqual({ type: 'moment', at: 5.123456, view: { x: 1.2346, y: 'z'.repeat(1200) } });
    s.send('tv', { type: 'clock', s: 1, h: 2 });
    s.send('tv', { type: 'moment', at: 6, view: {} } as never);
    expect(sent.slice(-2)).toEqual(['{"type":"clock","s":1,"h":2}', '{"type":"moment","at":6,"view":{}}']);
  });

  it('are none when they are turned off, end when that happens, and come when they are turned on', async () => {
    const { s, lines } = set(false);
    s.joined('tv');
    s.joined('silent');
    s.said('tv', ASKS, 1);
    await settle();
    expect(lines).toHaveLength(0);
    s.turn(true, 10);
    await settle();
    expect(lines).toHaveLength(1);
    s.turn(false, 20);
    expect(lines[0]!.shut).toBe(true);
    s.left('tv');
    s.turn(true, 30);
    expect(lines).toHaveLength(1);
  });

  it('are offered anew when the screen asks, but not all the time', async () => {
    const { s, lines } = set();
    s.joined('tv');
    for (const t of [0, 1000, 2000, 6000, 6100, 7000]) s.said('tv', ASKS, t);
    await settle();
    expect(lines).toHaveLength(2);
  });

  it('end, and are offered no more, when the screen turns them off', async () => {
    const { s, lines } = set();
    s.joined('tv');
    s.said('tv', ASKS, 0);
    await settle();
    s.said('tv', { type: 'direct', id: 0, sdp: 'off' }, 10);
    expect(lines[0]!.shut).toBe(true);
    for (let t = 0; t < 200_000; t += 500) s.tick(t);
    s.turn(false, 1);
    s.turn(true, 2);
    await settle();
    expect(lines).toHaveLength(1);
  });
});

describe('the other end, at the friend\u2019s screen', () => {
  function set(on = true, gone = (): void => {}) {
    const ends: { offer: string; on: RtcEvents; sent: string[]; shut: boolean }[] = [];
    const said: { id: number; sdp: string }[] = [];
    const heard: unknown[] = [];
    const f = new FriendLine({
      answer: (offer, e) => { const l = { offer, on: e, sent: [] as string[], shut: false }; ends.push(l); return { answer: Promise.resolve(`to ${offer}`), send: (r) => { l.sent.push(r); }, close: () => { l.shut = true; } }; },
      say: (m) => { said.push({ id: m.id, sdp: m.sdp }); },
      heard: (m) => { heard.push(m); },
      gone,
    }, on);
    return { f, ends, said, heard };
  }

  it('answers each offer, and a new one takes the place of the last', async () => {
    const { f, ends, said } = set();
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    await settle();
    f.offered({ type: 'direct', id: 4, sdp: 'b' });
    await settle();
    expect(said).toEqual([{ id: 3, sdp: 'to a' }, { id: 4, sdp: 'to b' }]);
    expect(ends.map((e) => e.shut)).toEqual([true, false]);
  });

  it('knows by which way it goes, for as long as it lives', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const { f, ends } = set();
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    ends[0]!.on.way!('relay');
    expect(f.way(1000), 'nothing heard yet').toBeNull();
    ends[0]!.on.message('{"type":"clock","s":1,"h":2}');
    expect([f.way(1000), f.way(9000)]).toEqual(['relay', null]);
    f.offered({ type: 'direct', id: 4, sdp: 'b' });
    ends[1]!.on.message('{"type":"clock","s":1,"h":2}');
    expect(f.way(1000), 'of the one before').toBeNull();
    now.mockRestore();
  });

  it('hears moments, events and clocks there, and nothing else', () => {
    const { f, ends, heard } = set();
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    const say = (m: object): void => ends[0]!.on.message(JSON.stringify(m));
    say({ type: 'ended' });
    say({ type: 'about', about: {} });
    say({ type: 'moment', at: 1, view: { names: { $map: [[1, 2]] } } });
    say({ type: 'clock', s: 1, h: 2 });
    ends[0]!.on.message('nonsense');
    expect(heard).toEqual([{ type: 'moment', at: 1, view: { names: new Map([[1, 2]]) } }, { type: 'clock', s: 1, h: 2 }]);
  });

  it('unpacks a small moment, and says in its first word that it can', () => {
    const { f, ends, heard } = set();
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    ends[0]!.on.open();
    f.send({ type: 'got', s: 1, at: null, late: 100 });
    expect(JSON.parse(ends[0]!.sent[0]!)).toEqual({ type: 'got', s: 1, at: null, late: 100, z: true });
    for (const data of [squeeze('{"type":"moment","at":1,"view":{}}').buffer, new ArrayBuffer(9), squeeze('{"type":"ended"}').buffer]) ends[0]!.on.packed!(data);
    expect(heard).toEqual([{ type: 'moment', at: 1, view: {} }]);
    expect(f.alive(performance.now())).toBe(true);
    f.close();
    ends[0]!.on.packed!(squeeze('{"type":"moment","at":2,"view":{}}').buffer);
    expect(heard, 'of a line that is gone').toHaveLength(1);
  });

  it('lives while something is heard, and speaks once it is open', () => {
    const { f, ends } = set();
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    f.send({ type: 'got', s: 1, at: null, late: 100 });
    expect(ends[0]!.sent).toHaveLength(0);
    ends[0]!.on.open();
    f.send({ type: 'got', s: 1, at: null, late: 100 });
    expect(ends[0]!.sent).toHaveLength(1);
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    ends[0]!.on.message('{"type":"clock","s":1,"h":2}');
    expect([f.alive(1000), f.alive(2500), f.alive(2501)]).toEqual([true, true, false]);
    ends[0]!.on.closed();
    expect(f.alive(1000)).toBe(false);
    vi.restoreAllMocks();
  });

  it('asks for a line once a match is on: by then its people have seen the lobby, where it can be turned off', () => {
    const { f, said } = set();
    expect(said).toEqual([]);
    f.want();
    f.want();
    expect(said).toEqual([{ id: 0, sdp: 'again' }]);
    f.anew(); // the page of the match was reloaded
    f.want();
    expect(said).toHaveLength(2);
  });

  it('asks and answers nothing while it is turned off, and says so to the page of the match', async () => {
    const { f, ends, said } = set(false);
    f.want();
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    await settle();
    expect([ends.length, said.length]).toEqual([0, 0]);
    f.turn(true);
    expect(said).toEqual([{ id: 0, sdp: 'again' }]);
    f.offered({ type: 'direct', id: 4, sdp: 'b' });
    f.turn(false);
    await settle();
    expect(ends[0]!.shut).toBe(true);
    expect(said.slice(1), 'and what was being answered is not said any more').toEqual([{ id: 0, sdp: 'off' }]);
  });

  it('turned on in the lobby it waits for the match', () => {
    const { f, said } = set(false);
    f.turn(true);
    expect(said).toEqual([]);
  });

  it('says when it is gone, so that the phones here go by the server at once', () => {
    const gone = vi.fn();
    const { f, ends } = set(true, gone);
    f.offered({ type: 'direct', id: 3, sdp: 'a' });
    expect(gone).not.toHaveBeenCalled();
    ends[0]!.on.closed();
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('does not send an answer that the server would refuse', async () => {
    const { f, ends, said } = set();
    f.offered({ type: 'direct', id: 3, sdp: 'x'.repeat(3500) }); // answered with some more
    await settle();
    expect([said.length, ends[0]!.shut]).toEqual([0, true]);
  });
});
