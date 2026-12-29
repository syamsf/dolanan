import { describe, expect, it } from 'vitest';
import { HostLine, LINE, Quiet, type Socket } from '../../src/core/hostLine.ts';
import type { HostMsg, ServerToHost } from '../../src/shared/protocol.ts';

/** A socket whose other end is this test. */
class Wire implements Socket {
  readyState = 0;
  sent: any[] = [];
  closed = false;
  private heard: Record<string, ((e: any) => void)[]> = {};
  addEventListener(type: string, f: (e: any) => void): void { (this.heard[type] ??= []).push(f); }
  send(raw: string): void { this.sent.push(JSON.parse(raw)); }
  close(): void { this.closed = true; }
  opens(): void { this.readyState = 1; for (const f of this.heard.open ?? []) f({}); }
  says(m: ServerToHost): void { for (const f of this.heard.message ?? []) f({ data: JSON.stringify(m) }); }
  drops(): void { this.readyState = 3; for (const f of this.heard.close ?? []) f({}); }
}

function line(site = false) {
  let now = 1000;
  const wires: Wire[] = [];
  const told: string[] = [];
  const l = new HostLine({
    site,
    open: () => { const w = new Wire(); wires.push(w); return w; },
    hello: (back) => ({ type: 'host', key: 'secret', ...(back ? { back: true } : {}) }),
    onMsg: (m) => told.push(m.type), onLost: () => told.push('LOST'), onEnd: (why) => told.push(`END ${why}`), now: () => now,
  });
  /** Time goes by, looked at four times a second. */
  const wait = (ms: number, each: () => void = () => {}): void => { for (const end = now + ms; now < end;) { now += 250; each(); l.tick(); } };
  l.connect();
  return { l, wires, told, wait, last: () => wires.at(-1)! };
}
const HOME: ServerToHost = { type: 'roomCreated', room: 'ABCD' };
const SITE: ServerToHost = { ...HOME, key: 'key-of-the-room-01' };
const online: HostMsg = { type: 'online', on: true };

/** On the site, in its room. */
function there() {
  const s = line(true);
  s.last().opens();
  s.last().says(SITE);
  return s;
}

describe('the line of the page that runs the match', () => {
  it('says who it is first, and then what waited', () => {
    const { l, last } = line();
    l.send(online);
    last().opens();
    l.send(online);
    expect(last().sent).toEqual([{ type: 'host', key: 'secret' }, online, online]);
  });

  it('at home it does not come back: the room is gone with it', () => {
    const { l, wires, told, wait, last } = line();
    last().opens();
    last().says(HOME);
    wait(60_000);
    expect(told, 'a server at home is silent for as long as it likes').toEqual(['roomCreated']);
    last().drops();
    wait(5000);
    l.send(online);
    expect(told).toEqual(['roomCreated', 'END noServer']);
    expect(wires.length).toBe(1);
  });

  it('that never came about is no line either: at home it is told at once', () => {
    const { told, wires, wait, last } = line();
    last().drops();
    wait(5000);
    expect([told, wires.length]).toEqual([['END noServer'], 1]);
  });

  it('on the site it is tried four times first', () => {
    const { told, wires, wait, last } = line(true);
    for (let i = 0; i < 3; i++) {
      last().drops();
      expect(told).toEqual([]);
      wait(1250);
      expect(wires.length).toBe(i + 2);
    }
    last().opens();
    expect(last().sent, 'it has no room to come back to').toEqual([{ type: 'host', key: 'secret' }]);
    last().says(SITE);
    expect(told).toEqual(['roomCreated']);
    const never = line(true);
    for (let i = 0; i < 4; i++) { never.last().drops(); never.wait(1250); }
    never.wait(5000);
    expect([never.told, never.wires.length]).toEqual([['END noSite'], 4]);
  });

  it('gets its time for the first answer, also on a computer that is slow to begin', () => {
    const { l, told, wires, wait, last } = line(true);
    l.send(online);
    last().opens();
    wait(9000);
    expect([told, wires.length]).toEqual([[], 1]);
    last().says(SITE);
    expect(told).toEqual(['roomCreated']);
    const deaf = line(true);
    deaf.last().opens();
    deaf.wait(60_000);
    expect(deaf.told, 'but not for ever').toEqual(['END noSite']);
  });

  it('on the site it is opened again after a second, and nothing is saved up meanwhile', () => {
    const { l, wires, told, wait, last } = there();
    last().drops();
    expect(told).toEqual(['roomCreated', 'LOST']);
    l.send(online);
    wait(750);
    expect(wires.length).toBe(1);
    wait(250);
    expect(wires.length).toBe(2);
    l.send(online);
    last().opens();
    expect(last().sent).toEqual([{ type: 'host', key: 'secret', back: true }]);
    last().says({ ...SITE, here: ['c1'] } as ServerToHost);
    l.send(online);
    expect(last().sent.at(-1)).toEqual(online);
    expect(told).toEqual(['roomCreated', 'LOST', 'roomCreated']);
  });

  it('is found dead when nothing is heard for 5 s, though nobody closed it', () => {
    const { wires, told, wait, last } = there();
    const old = last();
    wait(LINE.quietMs);
    expect(told).toEqual(['roomCreated']);
    wait(500);
    expect(told).toEqual(['roomCreated', 'LOST']);
    wait(LINE.againMs);
    expect(wires.length).toBe(2);
    old.says({ type: 'phoneLeft', clientId: 'c1' });
    old.drops();
    wait(500);
    expect(told).toEqual(['roomCreated', 'LOST']);
    expect(wires.length).toBe(2);
  });

  it('stays while there is a beat, of which nobody hears', () => {
    const { told, wait, last } = there();
    wait(60_000, () => last().says({ type: 'beat' }));
    expect(told).toEqual(['roomCreated']);
  });

  it('gives each try 5 s, tells once that it is lost, and gives up after 75 s', () => {
    const { wires, told, wait, last } = there();
    last().drops();
    wait(LINE.giveUpMs - 500);
    expect(told).toEqual(['roomCreated', 'LOST']);
    expect(wires.length).toBeGreaterThan(10);
    wait(1000);
    expect(told).toEqual(['roomCreated', 'LOST', 'END gone']);
    const n = wires.length;
    wait(10_000);
    expect(wires.length).toBe(n);
  });

  it.each(['closed', 'gone', 'replaced', 'busy', 'idle', 'updating'] as const)('is over when it is refused: %s', (why) => {
    const { wires, told, wait, last } = line(true);
    last().opens();
    last().says({ type: 'refused', why });
    last().drops();
    wait(5000);
    expect([told, wires.length]).toEqual([[`END ${why}`], 1]);
  });
});

describe('a silence', () => {
  it('is not one when it was the page itself that stood still', () => {
    const q = new Quiet(0);
    for (let t = 0; t <= 2000; t += 250) expect(q.over(t)).toBe(false);
    expect(q.over(9000), 'nobody looked: what has come is not read yet').toBe(false);
    q.heard(9100);
    for (let t = 9250; t <= 9000 + LINE.quietMs; t += 250) expect(q.over(t)).toBe(false);
  });
  it('is one soon after that when there was nothing to read', () => {
    const q = new Quiet(0);
    expect(q.over(9000)).toBe(false);
    expect(q.over(9500)).toBe(false);
    expect(q.over(10_250)).toBe(true);
    const slow = new Quiet(0); // a page that is always slow finds it as well
    expect([3000, 6000, 9000, 12_000].map((t) => slow.over(t))).toEqual([false, false, false, false]);
    expect(slow.over(13_500)).toBe(true);
  });
});
