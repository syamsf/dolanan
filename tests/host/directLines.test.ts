import { describe, expect, it, vi } from 'vitest';
import { DirectLines, homeOnly, speaksDirect, type Rtc } from '../../src/host/directLines.ts';
import type { PhoneMsg } from '../../src/shared/protocol.ts';

interface Line extends Rtc { on: { open(): void; message(raw: string): void; closed(): void }; sent: string[]; answers: string[]; shut: boolean }
function set(more: { quick?(id: string): boolean } = {}) {
  const lines: Line[] = [];
  const offers: { id: string; m: { id: number; sdp: string } }[] = [];
  const heard: [string, PhoneMsg][] = [];
  const d = new DirectLines({
    open: (on) => {
      const l: Line = { on, sent: [], answers: [], shut: false, offer: () => Promise.resolve(`offer ${lines.length}`), answer: (s) => { l.answers.push(s); return Promise.resolve(); }, send: (r) => { l.sent.push(r as string); }, close: () => { l.shut = true; } };
      lines.push(l);
      return l;
    },
    offer: (id, m) => { offers.push({ id, m }); },
    heard: (id, m) => { heard.push([id, m]); }, ...more,
  });
  return { d, lines, offers, heard };
}
const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const pong = '{"type":"pong","id":1,"h0":1,"p":2}';
/** A line that is up, at time 0. */
async function up() {
  const s = set();
  s.d.joined('a', '1.20', 0);
  await settle();
  s.d.answered('a', { type: 'direct', id: s.offers[0]!.m.id, sdp: 'yes' });
  s.lines[0]!.on.open();
  return s;
}

describe('which phones are offered a line', () => {
  it('are those with app 1.20 and newer', async () => {
    expect(['1.20', '1.21.3', '2.0', '10.1'].map(speaksDirect)).toEqual([true, true, true, true]);
    expect([undefined, '', '1.19', '1.9', 'unknown', '0.99'].map(speaksDirect)).toEqual([false, false, false, false, false, false]);
    const { d, lines, offers } = set();
    d.joined('old', '1.19', 0);
    d.joined('new', '1.20', 0);
    await settle();
    expect([lines.length, offers.map((o) => o.id)]).toEqual([1, ['new']]);
  });
});

describe('the addresses in an answer', () => {
  it('are only used when they are on a home network', () => {
    const c = (a: string, more = 'typ host generation 0'): string => `a=candidate:1 1 udp 2113937151 ${a} 5000 ${more}`;
    const kept = ['192.168.1.34', '10.0.0.7', '172.16.0.2', '172.31.255.1'].map((a) => c(a));
    const gone = [c('8.8.8.8'), c('172.32.0.1'), c('192.169.1.1'), c('2001:db8::1'), c('abc.local'), c('192.168.1.34', 'typ srflx raddr 1.2.3.4'), c('8.8.8.8 192.168.1.1'), 'a=candidate:1 1 tcp 1 192.168.1.1 9 typ host'];
    expect(homeOnly(['v=0', ...gone, ...kept, 'a=mid:0', ''].join('\r\n')).split('\r\n')).toEqual(['v=0', ...kept, 'a=mid:0', '']);
  });
});

describe('a direct line', () => {
  it('begins with one offer and its answer, and lives while something is heard', async () => {
    const { d, lines, heard } = await up();
    expect(lines[0]!.answers).toEqual(['yes']);
    expect(d.alive('a', 0), 'nothing heard yet').toBe(false);
    d.tick(100);
    expect(JSON.parse(lines[0]!.sent[0]!)).toMatchObject({ type: 'ping' });
    vi.spyOn(performance, 'now').mockReturnValue(200);
    lines[0]!.on.message(pong);
    expect(heard).toEqual([['a', { type: 'pong', id: 1, h0: 1, p: 2 }]]);
    expect([d.alive('a', 200), d.alive('a', 1700), d.alive('a', 1701)]).toEqual([true, true, false]);
    vi.restoreAllMocks();
  });

  it('is asked for a sign every 400 ms, also while it is silent', async () => {
    const { d, lines } = await up();
    for (let t = 0; t <= 2000; t += 16) d.tick(t);
    expect(lines[0]!.sent).toHaveLength(6);
  });

  it('takes no answer that belongs to another try, and only one', async () => {
    const { d, lines, offers } = set();
    d.joined('a', '1.20', 0);
    await settle();
    const { id } = offers[0]!.m;
    d.answered('a', { type: 'direct', id: id + 1, sdp: 'stray' });
    d.answered('nobody', { type: 'direct', id, sdp: 'stray' });
    d.answered('a', { type: 'direct', id, sdp: 'yes' });
    d.answered('a', { type: 'direct', id, sdp: 'again' });
    expect(lines[0]!.answers).toEqual(['yes']);
  });

  it('is offered again after 5, 15, 30 and 60 s when it does not come up, and then no more', async () => {
    const { d, lines, offers } = set();
    d.joined('a', '1.20', 0);
    const at: number[] = [];
    for (let t = 0; t <= 400_000; t += 500) { const n = lines.length; d.tick(t); await settle(); if (lines.length > n) at.push(t); }
    // Each try is given up after 8 s.
    expect(at).toEqual([13_000, 36_000, 74_000, 142_000]);
    expect(offers).toHaveLength(5);
    expect(new Set(offers.map((o) => o.m.id)).size, 'each has an id of its own').toBe(5);
    expect(lines.every((l) => l.shut)).toBe(true);
  });

  it('is offered again when it breaks, soon after a good one', async () => {
    const { d, lines } = await up();
    for (let t = 0; t <= 60_000; t += 500) { vi.spyOn(performance, 'now').mockReturnValue(t); lines[0]!.on.message(pong); d.tick(t); }
    lines[0]!.on.closed();
    expect(d.alive('a', 60_000)).toBe(false);
    d.tick(64_000);
    await settle();
    expect(lines).toHaveLength(1);
    d.tick(65_500);
    await settle();
    expect(lines).toHaveLength(2);
    vi.restoreAllMocks();
  });

  it('that has been silent for 8 s is given up', async () => {
    const { d, lines } = await up();
    for (let t = 0; t <= 9000; t += 500) d.tick(t);
    expect(lines[0]!.shut).toBe(true);
  });

  it('says in each ping whether the phone was heard just now: a line may work one way only', async () => {
    const { d, lines } = await up();
    const ok = (): unknown[] => lines[0]!.sent.map((x) => JSON.parse(x).ok ?? false);
    d.tick(0);
    for (let t = 400; t <= 2000; t += 400) { vi.spyOn(performance, 'now').mockReturnValue(t - 300); lines[0]!.on.message(pong); d.tick(t); }
    expect(ok()).toEqual([false, true, true, true, true, true]);
    // It says nothing any more. The app goes by the last `ok` for 1.5 s, and a sword is given up after 2.6: so not one too many.
    for (let t = 2400; t <= 3600; t += 400) d.tick(t);
    expect(ok().slice(6)).toEqual([false, false, false, false]);
    vi.restoreAllMocks();
  });

  it('is not to be streamed into while the server is quicker', async () => {
    let quick = true;
    const s = set({ quick: () => quick });
    s.d.joined('a', '1.20', 0);
    await settle();
    s.lines[0]!.on.open();
    vi.spyOn(performance, 'now').mockReturnValue(100);
    s.lines[0]!.on.message(pong);
    s.d.tick(100);
    quick = false;
    s.d.tick(500);
    expect(s.lines[0]!.sent.map((x) => JSON.parse(x).ok ?? false)).toEqual([true, false]);
    vi.restoreAllMocks();
  });

  it('outlives a page that was hidden for a while', async () => {
    const { d, lines } = await up();
    d.tick(0);
    d.tick(60_000);
    expect([lines[0]!.shut, lines[0]!.sent.length]).toEqual([false, 2]);
    for (let t = 60_500; t <= 69_000; t += 500) d.tick(t);
    expect(lines[0]!.shut, 'silent since it is looked at again').toBe(true);
  });

  it('makes no offer any more for a phone that has left or joined anew meanwhile', async () => {
    const { d, offers } = set();
    d.joined('a', '1.20', 0);
    d.joined('a', '1.20', 0);
    d.joined('b', '1.20', 0);
    d.left('b');
    await settle();
    expect(offers.map((o) => o.id)).toEqual(['a']);
  });

  it('ends with its phone, and begins anew when it joins again', async () => {
    const { d, lines, offers } = await up();
    d.left('a');
    expect([lines[0]!.shut, d.alive('a', 0)]).toEqual([true, false]);
    d.joined('a', '1.20', 0);
    d.joined('a', '1.20', 0);
    await settle();
    expect([lines.length, lines[1]!.shut, lines[2]!.shut]).toEqual([3, true, false]);
    expect(offers.at(-1)!.id).toBe('a');
  });

  it('lets nothing through that is no message of a match', async () => {
    const { lines, heard } = await up();
    const say = (x: unknown): void => lines[0]!.on.message(typeof x === 'string' ? x : JSON.stringify(x));
    say('nonsense');
    say({ type: 'join', v: 4, room: 'ABCD', name: 'x', clientId: 'x' });
    say({ type: 'direct', id: 1, sdp: 'v=0' });
    say(`${JSON.stringify({ type: 'skip' })}${' '.repeat(4100)}`);
    expect(heard).toEqual([]);
    say({ type: 'skip' });
    expect(heard).toHaveLength(1);
  });

  it('hears at most 500 messages in a second', async () => {
    const { lines, heard } = await up();
    vi.spyOn(performance, 'now').mockReturnValue(5000);
    for (let i = 0; i < 2000; i++) lines[0]!.on.message('{"type":"skip"}');
    expect(heard).toHaveLength(500);
    vi.spyOn(performance, 'now').mockReturnValue(6001);
    lines[0]!.on.message('{"type":"skip"}');
    expect(heard).toHaveLength(501);
    vi.restoreAllMocks();
  });

  it('sends only once it is open, and a browser without them has none', async () => {
    const { d, lines } = set();
    d.joined('a', '1.20', 0);
    await settle();
    expect(d.send('a', { type: 'hit', quality: 'good', n: 1 })).toBe(false);
    lines[0]!.on.open();
    expect(d.send('a', { type: 'hit', quality: 'good', n: 1 })).toBe(true);
    expect(lines[0]!.sent).toEqual(['{"type":"hit","quality":"good","n":1}']);
    const none = new DirectLines({ open: () => { throw new Error('no such thing'); }, offer: () => {}, heard: () => {} });
    expect(() => { none.joined('a', '1.20', 0); none.tick(100_000); }).not.toThrow();
  });
});
