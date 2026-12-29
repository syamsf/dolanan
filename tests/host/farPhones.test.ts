import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectLines } from '../../src/host/directLines.ts';
import { FarPhones } from '../../src/host/farPhones.ts';
import type { RtcEvents } from '../../src/host/lines.ts';
import { PhonePipes } from '../../src/host/phonePipes.ts';
import type { ToScreen } from '../../src/core/online/messages.ts';
import { parseScreenMsg, type PhoneLine, type PhoneMsg, type PhoneSay } from '../../src/shared/protocol.ts';

const settle = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const PONG = '{"type":"pong","id":1,"h0":1,"p":2}';
afterEach(() => { vi.restoreAllMocks(); });

/** The page of a match, and a friend's screen `tv` with a phone before it, joined by lines that lose nothing. */
function set() {
  const rtcs: { on: RtcEvents; answers: string[]; sent: string[]; shut: boolean }[] = [];
  const offers: { id: string; m: { id: number; sdp: string } }[] = [];
  const heard: [string, PhoneMsg][] = [];
  const toTv: ToScreen[] = [];
  let direct = true;
  const pipes: PhonePipes = new PhonePipes({
    open: (on) => { const r = { on, answers: [] as string[], sent: [] as string[], shut: false }; rtcs.push(r); return { offer: () => Promise.resolve(`offer ${rtcs.length}`), answer: (s) => { r.answers.push(s); return Promise.resolve(); }, send: (x) => { r.sent.push(x); }, close: () => { r.shut = true; } }; },
    tell: (m) => { far.told('tv', parseScreenMsg(JSON.stringify(m)) as PhoneLine); },
    say: (m) => { if (direct) far.said('tv', m); },
  });
  const far: FarPhones = new FarPhones({
    tell: (_, m) => { toTv.push(m); pipes.told(m); },
    say: (_, m) => { if (direct) pipes.said(m); },
  });
  const lines = new DirectLines({ open: (on) => far.open('tv', on), offer: (id, m) => { offers.push({ id, m }); }, heard: (id, m) => { heard.push([id, m]); } });
  return { rtcs, offers, heard, toTv, pipes, far, lines, cut: () => { direct = false; } };
}
async function up() {
  const s = set();
  s.lines.joined('the-phones-secret-id', '1.20', 0);
  await settle();
  s.lines.answered('the-phones-secret-id', { type: 'direct', id: s.offers[0]!.m.id, sdp: 'v=0\r\na=candidate:1 1 udp 1 192.168.1.5 9 typ host\r\na=candidate:1 1 udp 1 203.0.113.5 9 typ host' });
  s.rtcs[0]!.on.open();
  await settle();
  return s;
}

describe('a phone at a friend\u2019s screen', () => {
  it('gets the offer of that screen, by the page of the match, and its answer goes back there', async () => {
    const { rtcs, offers, toTv } = await up();
    expect(offers).toEqual([{ id: 'the-phones-secret-id', m: { type: 'direct', id: expect.any(Number), sdp: 'offer 1' } }]);
    expect(rtcs[0]!.answers).toEqual(['v=0\r\na=candidate:1 1 udp 1 192.168.1.5 9 typ host']);
    expect(JSON.stringify(toTv), 'nobody else is to know by what the phone is known').not.toContain('the-phones-secret-id');
  });

  it('is heard by the page of the match, and hears it', async () => {
    const { rtcs, heard, lines } = await up();
    vi.spyOn(performance, 'now').mockReturnValue(100);
    lines.tick(100);
    expect(JSON.parse(rtcs[0]!.sent[0]!)).toMatchObject({ type: 'ping', h0: 100 });
    rtcs[0]!.on.message(PONG);
    rtcs[0]!.on.message('{"type":"swing","t":5,"power":1,"side":"fore","shot":"flat","n":3}');
    expect(heard.map(([id, m]) => [id, m.type])).toEqual([['the-phones-secret-id', 'pong'], ['the-phones-secret-id', 'swing']]);
    expect(lines.alive('the-phones-secret-id', 100)).toBe(true);
    lines.send('the-phones-secret-id', { type: 'hit', quality: 'good', n: 1 });
    expect(rtcs[0]!.sent.at(-1)).toBe('{"type":"hit","quality":"good","n":1}');
  });

  it('is on the server\u2019s line alone once the computers have no line any more', async () => {
    const { rtcs, lines, cut } = await up();
    vi.spyOn(performance, 'now').mockReturnValue(100);
    rtcs[0]!.on.message(PONG);
    cut();
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    rtcs[0]!.on.message(PONG);
    expect(lines.alive('the-phones-secret-id', 1601)).toBe(false);
  });

  it('has its line closed at both ends when it leaves, when it breaks, and when the screen lets go of all', async () => {
    const a = await up();
    a.lines.left('the-phones-secret-id');
    expect(a.rtcs[0]!.shut).toBe(true);
    const b = await up();
    b.rtcs[0]!.on.closed();
    expect([b.lines.alive('the-phones-secret-id', 0), b.rtcs[0]!.shut]).toEqual([false, true]);
    const c = await up();
    c.pipes.close();
    expect(c.rtcs[0]!.shut).toBe(true);
    c.rtcs[0]!.on.message(PONG);
    expect(c.heard).toEqual([]);
  });

  it('cannot be spoken for by another screen', async () => {
    const { far, heard, toTv, lines } = await up();
    const { phone, id } = toTv[0] as PhoneLine;
    far.said('other', { type: 'phoneSay', phone, raw: '{"type":"skip"}' });
    far.told('other', { type: 'phoneLine', phone, id, state: 'closed' });
    far.said('tv', { type: 'phoneSay', phone: 'made-up', raw: '{"type":"skip"}' });
    expect(heard).toEqual([]);
    expect(lines.send('the-phones-secret-id', { type: 'hit', quality: 'good' })).toBe(true);
  });
});

describe('a friend\u2019s screen', () => {
  it('opens 8 lines at most, however many it is told to, and none twice', async () => {
    const { rtcs, pipes } = set();
    for (let i = 1; i <= 20; i++) pipes.told({ type: 'phoneLine', phone: `p${i}`, id: i, do: 'open' });
    expect(rtcs.filter((r) => !r.shut)).toHaveLength(8);
    pipes.told({ type: 'phoneLine', phone: 'p1', id: 99, do: 'open' });
    expect(rtcs[0]!.shut).toBe(true);
    expect(rtcs.filter((r) => !r.shut)).toHaveLength(8);
  });
  it('takes no answer for another try', async () => {
    const { rtcs, pipes } = set();
    pipes.told({ type: 'phoneLine', phone: 'p1', id: 4, do: 'open' });
    pipes.told({ type: 'phoneLine', phone: 'p1', id: 3, do: 'answer', sdp: 'old' });
    pipes.told({ type: 'phoneLine', phone: 'p1', id: 3, do: 'close' });
    pipes.told({ type: 'phoneLine', phone: 'p1', id: 4, do: 'answer', sdp: 'v=0' });
    expect([rtcs[0]!.answers, rtcs[0]!.shut]).toEqual([['v=0'], false]);
  });
});

it('the server only passes on what such a line needs', () => {
  const ok = [{ type: 'phoneLine', phone: 'p1', id: 2, sdp: 'v=0' }, { type: 'phoneLine', phone: 'p1', id: 2, state: 'open' }, { type: 'phoneLine', phone: 'p1', id: 2, state: 'closed' }];
  for (const m of ok) expect(parseScreenMsg(JSON.stringify({ ...m, more: 1 }))).toEqual(m);
  for (const m of [{ type: 'phoneLine', phone: 'p1', id: 2 }, { type: 'phoneLine', phone: 'a b', id: 2, state: 'open' }, { type: 'phoneLine', phone: 'p1', id: 2.5, state: 'open' }, { type: 'phoneLine', phone: 'p1', id: 2, state: 'x' }, { type: 'phoneLine', phone: 'p1', id: 2, sdp: 'v'.repeat(3501) }, { type: 'phoneSay', phone: 'p1', raw: 'x' } satisfies PhoneSay]) expect(parseScreenMsg(JSON.stringify(m)), JSON.stringify(m).slice(0, 80)).toBeNull();
});
