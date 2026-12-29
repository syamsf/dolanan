import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView } from '../../../src/core/game.ts';
import type { ToScreen } from '../../../src/core/online/messages.ts';
import { Playback } from '../../../src/core/online/playback.ts';
import { ScreenLink } from '../../../src/core/online/sender.ts';
import { createRng } from '../../../src/core/rng.ts';
import type { Got } from '../../../src/shared/protocol.ts';

/** A match in which the ball moves 1 m a second. */
const view = (at: number): GameView => ({
  phase: 'rally', serveWaitSlot: null, atServeBoundary: false, paused: false, players: [], scoreLabel: '', hudScore: { games: null, points: ['', ''], serving: 0 },
  resultLabel: '', winner: null, ball: { x: at / 1000, y: 0, z: 0 }, contact: null, landing: null, threat: null, scene: null,
});
const toast = (n: number): GameEvent => ({ type: 'toast', text: String(n) });

interface Line { least: number; most: number; gap?: number }

/** `sec` of a match sent over `line`, an event every 0.2 s. */
function watch(line: Line, sec: number, o: { hidden?: [number, number] } = {}) {
  const rng = createRng(5);
  const play = new Playback();
  const down: { at: number; m: ToScreen }[] = [];
  const up: { at: number; m: Got }[] = [];
  let now = 0;
  let freeDown = 0;
  let freeUp = 0;
  const late = (): number => line.least + rng() * (line.most - line.least) + (line.gap && rng() < 0.002 ? line.gap : 0);
  const link = new ScreenLink((m) => { freeDown = Math.max(freeDown, now + late()); down.push({ at: freeDown, m }); }, 0);
  const seen: { now: number; x: number; stalled: boolean; past: number }[] = [];
  const events: { n: number; now: number }[] = [];
  let told = 0;
  let sent = 0;
  for (let i = 0; now < sec * 1000; i++) {
    now = (i * 1000) / 60;
    const hidden = o.hidden && now >= o.hidden[0] && now < o.hidden[1];
    if (!hidden) {
      const ev = now >= told * 200 ? [toast(told)] : [];
      if (ev.length > 0) told = Math.floor(now / 200) + 1;
      link.frame(now, () => { sent++; return view(now); }, ev);
    }
    while (up[0] && up[0].at <= now) link.got(up.shift()!.m, now);
    while (down[0] && down[0].at <= now) {
      const { m, at } = down.shift()!;
      if (m.type === 'moment') play.moment(m.at, m.view, at);
      if (m.type === 'events') play.events(m.at, m.events);
    }
    const f = play.frame(now);
    if (f.view) seen.push({ now, x: f.view.ball!.x * 1000, stalled: f.stalled, past: play.past });
    for (const e of f.events) if (e.type === 'toast') events.push({ n: Number(e.text), now });
    if (i % 12 === 0) { freeUp = Math.max(freeUp, now + late()); up.push({ at: freeUp, m: { type: 'got', s: now, at: play.newest, late: play.past } }); }
  }
  return { seen, events, told, sent, link };
}

const GOOD: Line = { least: 2, most: 8 };
const BAD: Line = { least: 30, most: 150, gap: 300 };

describe('a match shown at another screen', () => {
  it('never runs backwards, and shows every event once, in order and not before its time', () => {
    for (const line of [GOOD, BAD]) {
      const { seen, events, told } = watch(line, 40);
      seen.reduce((a, b) => { expect(b.x).toBeGreaterThanOrEqual(a.x); return b; });
      expect(events.map((e) => e.n)).toEqual(events.map((_, i) => i));
      expect(events.length).toBeGreaterThan(told - 4);
      for (const { n, now } of events) expect(now - n * 200).toBeGreaterThanOrEqual(99);
    }
  });

  it('is 0.1 s in the past on a good line, and never more than 0.3', () => {
    expect(watch(GOOD, 10).seen.at(-1)!.past).toBe(100);
    const bad = watch(BAD, 40).seen;
    expect(Math.max(...bad.map((s) => s.past))).toBeLessThanOrEqual(300);
    expect(bad.at(-1)!.past).toBeGreaterThan(140);
  });

  it('moves evenly, also over a bad line', () => {
    const { seen } = watch({ ...BAD, gap: 0 }, 40);
    const steps = seen.slice(600).map((s, i, all) => (i === 0 ? 1000 / 60 : s.x - all[i - 1]!.x));
    const odd = steps.filter((d) => d < 12 || d > 22).length; // a picture is 16.7 ms
    expect(odd / steps.length).toBeLessThan(0.02);
  });

  it('goes on with the newest after the laptop was hidden, and does not play all it missed', () => {
    const { seen, events } = watch(GOOD, 90, { hidden: [10_000, 70_000] });
    expect(seen.find((s) => s.now > 15_000)!.stalled).toBe(true);
    const back = seen.find((s) => s.now > 70_300)!;
    expect(back.stalled).toBe(false);
    expect(back.now - back.x).toBeLessThan(140);
    expect(events.filter((e) => e.now > 70_000 && e.now < 70_300).length).toBeLessThan(4);
  });
});

describe('a match that comes by two ways', () => {
  it('shows each moment and each event once, whichever copy was first', () => {
    const play = new Playback();
    const heard: string[] = [];
    let last = -1;
    for (let t = 0; t <= 6000; t += 10) {
      const at = t - (t % 30);
      if (t % 30 === 0) {
        if (t % 90 !== 0) play.moment(at, view(at), t); // one of three is lost on the direct line
        if (t % 300 === 0 && t % 600 !== 0) play.events(at, [toast(t)]);
      }
      const old = at - 120; // by the server
      if (t % 30 === 0 && old >= 0) { play.moment(old, view(old), t); if (old % 300 === 0) play.events(old, [toast(old)]); }
      const f = play.frame(t);
      const x = f.view?.ball?.x ?? -1;
      expect(x).toBeGreaterThanOrEqual(last);
      last = x;
      for (const e of f.events) if (e.type === 'toast') heard.push(e.text);
    }
    expect(heard).toEqual(Array.from({ length: 20 }, (_, i) => String(i * 300)).slice(0, heard.length));
    expect(heard.length).toBeGreaterThan(18);
    expect(play.past, 'the server\u2019s late copies do not hold it back').toBe(100);
  });

  it('puts events in their order, and plays none that is long gone', () => {
    const play = new Playback();
    for (let t = 0; t <= 300; t += 30) play.moment(t, view(t), t);
    play.events(200, [toast(2)]);
    play.events(100, [toast(1)]);
    play.events(200, [toast(2)]);
    expect(play.frame(400).events).toEqual([toast(1), toast(2)]);
    play.events(200, [toast(2)]);
    expect(play.frame(410).events).toEqual([]);
  });
});

describe('a screen behind another tab', () => {
  it('keeps only what it may still show', () => {
    const play = new Playback();
    let taken = 0;
    for (let t = 0; t < 600_000; t += 33) {
      const v = view(t);
      Object.defineProperty(v, 'phase', { get: () => { taken++; return 'rally'; } });
      play.moment(t, v, t + 5);
      if (t % 330 === 0) play.events(t, [toast(t)]);
    }
    const kept = play as unknown as { moments: unknown[]; queue: unknown[]; ages: unknown[] };
    expect(kept.moments.length).toBeLessThan(100);
    expect(kept.queue.length).toBeLessThan(10);
    expect(kept.ages.length).toBeLessThan(400);
    const f = play.frame(600_000);
    expect(f.view!.ball!.x).toBeGreaterThan(599.8);
    expect(f.events.length).toBeLessThan(5);
    expect(taken).toBeLessThan(10);
  });
});

describe('sending to another screen', () => {
  const link = (): { out: ToScreen[]; l: ScreenLink } => {
    const out: ToScreen[] = [];
    return { out, l: new ScreenLink((m) => out.push(m), 0) };
  };
  const run = (l: ScreenLink, from: number, to: number, ev: GameEvent[] = []): void => { for (let t = from; t < to; t += 1000 / 60) l.frame(t, () => view(t), ev); };
  const moments = (out: ToScreen[]): number[] => out.flatMap((m) => (m.type === 'moment' ? [m.at] : []));

  it('sends 30 moments a second', () => {
    const { out, l } = link();
    for (let t = 0; t < 1000; t += 100) { run(l, t, t + 99); l.got({ type: 'got', s: 0, at: t, late: 100 }, t); }
    expect(moments(out).length).toBeGreaterThan(27);
    expect(moments(out).length).toBeLessThan(33);
  });

  it('holds back moments, but no events, while half a second is unconfirmed, and goes on with the newest', () => {
    const { out, l } = link();
    run(l, 0, 3000, [toast(1)]);
    expect(moments(out).filter((at) => at > 600).length).toBeLessThan(4); // now and then one
    expect(out.filter((m) => m.type === 'events').length).toBeGreaterThan(170);
    l.got({ type: 'got', s: 7, at: moments(out).at(-1)!, late: 100 }, 3000);
    expect(out.at(-1)).toEqual({ type: 'clock', s: 7, h: 3000 });
    run(l, 3000, 3020);
    expect(moments(out).at(-1)).toBe(3000);
  });

  it('sends fewer moments when it is only the reserve', () => {
    const { out, l } = link();
    for (let t = 0; t < 3000; t += 1000 / 60) { l.frame(t, () => view(t), [], true); if (moments(out).length > 0) l.got({ type: 'got', s: 0, at: moments(out).at(-1)!, late: 100 }, t); }
    expect(moments(out).length).toBeGreaterThan(25);
    expect(moments(out).length).toBeLessThan(35);
  });

  it('gets going again when what it sent was never confirmed', () => {
    const { out, l } = link();
    run(l, 0, 3000);
    const n = moments(out).length;
    l.got({ type: 'got', s: 0, at: null, late: 100 }, 3000); // the other page has let go of the match before
    run(l, 3000, 4100);
    const at = moments(out).at(-1)!;
    expect(moments(out).length).toBeGreaterThan(n);
    l.got({ type: 'got', s: 0, at, late: 100 }, 4100);
    run(l, 4100, 4400);
    expect(moments(out).at(-1)).toBeGreaterThan(4350);
  });

  it('does not take a word from before the page was reloaded for its own', () => {
    const { out, l } = link();
    l.got({ type: 'got', s: 0, at: 900_000, late: 100 }, 0);
    run(l, 0, 200);
    l.got({ type: 'got', s: 0, at: 900_000, late: 100 }, 200);
    run(l, 200, 990);
    expect(moments(out).at(-1)).toBeLessThan(600);
  });

  it('says what the match is about only when that changes', () => {
    const { out, l } = link();
    const about = { game: 'tennis', line: 'a' } as never;
    l.about(about);
    l.about({ game: 'tennis', line: 'a' } as never);
    l.about({ game: 'tennis', line: 'b' } as never);
    expect(out.length).toBe(2);
  });

  it('knows when nothing has been heard for 3 s', () => {
    const { l } = link();
    expect(l.quiet(3000)).toBe(false);
    expect(l.quiet(3001)).toBe(true);
    l.got({ type: 'got', s: 0, at: null, late: 120 }, 3001);
    expect(l.quiet(6001)).toBe(false);
  });
});
