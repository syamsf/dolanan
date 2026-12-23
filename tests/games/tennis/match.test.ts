import { describe, expect, it } from 'vitest';
import { Match, TOSS_BACKDATE_MAX, type MatchConfig, type MatchEvent } from '../../../src/games/tennis/match.ts';
import { TOSS } from '../../../src/games/tennis/serve.ts';
import { PHYS, simulate } from '../../../src/games/tennis/ball.ts';
import { MOVE, predictContact, type Contact } from '../../../src/games/tennis/players.ts';
import { AIM, SPEED_CAP } from '../../../src/games/tennis/shot.ts';
import { dist2D } from '../../../src/core/vec.ts';

const STEP = 1 / 60;

/** Step at 1/60 for up to `seconds`, collecting events; stop early once `until` matches an event. */
function run(m: Match, seconds: number, until?: (e: MatchEvent) => boolean): MatchEvent[] {
  const out: MatchEvent[] = [];
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    const ev = m.step(STEP);
    out.push(...ev);
    if (until && ev.some(until)) break;
  }
  return out;
}

function match(over: Partial<MatchConfig>): Match {
  return new Match({
    mode: 'singles',
    gamesToWin: 1,
    controllers: { 0: 'ai', 2: 'ai' },
    difficulty: 'hard',
    seed: 1,
    ...over,
  });
}

/**
 * Human serve: serveReady, then a swing near the toss apex (ball vertical velocity crosses zero).
 * `ageSec` makes it a slightly early swing ('good' band): a perfect serve is fast enough to be an ace.
 */
function humanServe(m: Match, slot: number, power = 0.6, ageSec = 0.12): MatchEvent[] {
  m.input(slot, { kind: 'serveReady' });
  const ev = run(m, STEP);
  expect(m.view.phase).toBe('toss');
  while (m.view.ball!.vel.y > 0) ev.push(...m.step(STEP));
  m.input(slot, { kind: 'swing', ageSec, power, side: 'auto', shot: 'flat' });
  ev.push(...run(m, STEP));
  return ev;
}

const isPoint = (e: MatchEvent): boolean => e.type === 'point';
const hitsFrom = (ev: MatchEvent[], slot: number) => ev.filter((e) => e.type === 'hit' && e.slot === slot);

/** Step until `slot` owns the ball during a rally; false if the point ends first (unless `acrossPoints`). */
function untilOwner(m: Match, slot: number, ev: MatchEvent[], maxSec = 10, acrossPoints = false): boolean {
  for (let i = 0; i < maxSec / STEP; i++) {
    const v = m.view;
    if (v.phase === 'rally' && v.players.find((p) => p.slot === slot)!.owner) return true;
    const e = m.step(STEP);
    ev.push(...e);
    if (!acrossPoints && e.some(isPoint)) return false;
  }
  return false;
}

/** `slot`'s expected contact (same prediction the match latched), with its absolute sim time. */
function contact(m: Match, slot: number): Contact & { at: number } {
  const v = m.view;
  const c = predictContact(v.ball!, v.players.find((p) => p.slot === slot)!);
  expect(c).not.toBeNull();
  return { ...c!, at: m.time + c!.time };
}
const contactTime = (m: Match, slot: number): number => contact(m, slot).at;

describe('match', () => {
  it('a phone swing\u2019s face aim no longer steers the ball: timing does', () => {
    const vx = (aim: number): number => {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed: 6 }); // slot 2 is team 1
      const ev: MatchEvent[] = [];
      expect(untilOwner(m, 2, ev)).toBe(true);
      // Right after the serve the receiver's contact isn't predictable yet: let the ball bounce in.
      while (predictContact(m.view.ball!, m.view.players.find((p) => p.slot === 2)!) === null) ev.push(...m.step(STEP));
      const tc = contactTime(m, 2);
      while (m.time < tc - 0.01) ev.push(...m.step(STEP));
      // A phone still sends its face angle; the match ignores it (calibration still records it).
      const swing = { kind: 'swing', ageSec: m.time - tc, power: 0.7, side: 'auto', shot: 'flat', aim } as const;
      m.input(2, swing);
      const out = run(m, 0.2, (e) => e.type === 'hit' && e.slot === 2);
      expect(hitsFrom(out, 2)).toHaveLength(1);
      return m.view.ball!.vel.x;
    };
    expect(vx(AIM.fullDeg)).toBeCloseTo(vx(-AIM.fullDeg), 9);
  });

  it('a phone forehand with a learned lane goes there: the hitter\u2019s left', () => {
    const vx = (lane: 'left' | 'right'): number => {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed: 6 }); // slot 2 is team 1: its left is +x
      const ev: MatchEvent[] = [];
      expect(untilOwner(m, 2, ev)).toBe(true);
      while (predictContact(m.view.ball!, m.view.players.find((p) => p.slot === 2)!) === null) ev.push(...m.step(STEP));
      const tc = contactTime(m, 2);
      while (m.time < tc - 0.01) ev.push(...m.step(STEP));
      m.input(2, { kind: 'swing', ageSec: m.time - tc, power: 1, side: 'fore', shot: 'flat', lane });
      const out = run(m, 0.4, (e) => e.type === 'hit' && e.slot === 2);
      expect(hitsFrom(out, 2)).toHaveLength(1);
      return m.view.ball!.vel.x;
    };
    expect(vx('left')).toBeGreaterThan(0);
    expect(vx('right')).toBeLessThan(0);
  });

  it('AI vs AI singles match finishes', () => {
    const m = match({ seed: 1 });
    const ev = run(m, 600, (e) => e.type === 'match');
    expect(ev.some((e) => e.type === 'match')).toBe(true);
    const points = ev.filter((e) => e.type === 'point');
    expect(points.length).toBeGreaterThanOrEqual(4);
    // AI reaction, run speed and the reach guard make the AI err: rallies stay short of endless.
    expect(ev.filter((e) => e.type === 'hit').length / points.length).toBeLessThan(20);
    for (const p of points) expect(p.type === 'point' && p.reason).toBeTruthy();
    expect(m.view.score.winner).not.toBeNull();
    expect(m.view.phase).toBe('matchOver');
  });

  it('human server with no input stays in serveWait', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = run(m, 10);
    expect(m.view.phase).toBe('serveWait');
    expect(ev).toEqual([]);
  });

  it('human serve: serveReady then a well-timed swing starts a rally', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    run(m, 1);
    const ev = humanServe(m, 0);
    ev.push(...run(m, 2, (e) => e.type === 'bounce'));
    const hit = ev.findIndex((e) => e.type === 'hit' && e.slot === 0);
    const bounce = ev.findIndex((e) => e.type === 'bounce');
    expect(hit).toBeGreaterThanOrEqual(0);
    expect(bounce).toBeGreaterThan(hit);
    expect(ev[bounce]).toMatchObject({ type: 'bounce', inside: true });
    expect(m.view.phase).toBe('rally');
  });

  it('swing outside the window is ignored', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const tc = contactTime(m, 0);
    const swingAt = tc - 0.6;
    while (m.time < swingAt) ev.push(...m.step(STEP));
    const before = hitsFrom(ev, 0).length;
    m.input(0, { kind: 'swing', ageSec: m.time - swingAt, power: 0.7, side: 'auto', shot: 'flat' });
    const rest = run(m, 10, isPoint);
    expect(hitsFrom(rest, 0)).toHaveLength(0);
    expect(hitsFrom(ev, 0)).toHaveLength(before);
    const point = rest.find(isPoint);
    expect(point).toMatchObject({ type: 'point', team: 1 });
    // An unreturned ball that bounced in usually reaches the world edge (|z| > 30) before its
    // second bounce, which the rules score as 'dead' (same winner).
    expect(['doubleBounce', 'out', 'dead']).toContain(point?.type === 'point' && point.reason);
  });

  it('a late or stale swing (past the window) is ignored too', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const tc = contactTime(m, 0);
    while (m.time < tc + 0.5) ev.push(...m.step(STEP));
    // Swung exactly on time, but the message arrives 0.5 s later: past window + transit grace.
    m.input(0, { kind: 'swing', ageSec: m.time - tc, power: 0.7, side: 'auto', shot: 'flat' });
    const rest = run(m, 10, isPoint);
    expect(hitsFrom(rest, 0)).toHaveLength(0);
    expect(rest.find(isPoint)).toMatchObject({ type: 'point', team: 1 });
  });

  it('a swing dropped for arriving late is reported, as lag when it was on time on the phone', () => {
    const late = (swungAt: (tc: number, now: number) => number) => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const tc = contactTime(m, 0);
      while (m.time < tc + 0.5) m.step(STEP);
      const swing = { kind: 'swing', ageSec: m.time - swungAt(tc, m.time), power: 0.7, side: 'auto', shot: 'flat' } as const;
      m.input(0, swing);
      const out = run(m, STEP);
      m.input(0, swing); // a second late swing for the same ball says nothing more
      out.push(...run(m, STEP));
      return out.filter((e) => e.type === 'swingMissed');
    };
    expect(late((tc) => tc)).toEqual([{ type: 'swingMissed', slot: 0, why: 'lag' }]); // on time, delivered late
    expect(late((_, now) => now)).toEqual([{ type: 'swingMissed', slot: 0, why: 'late' }]); // really swung late
  });

  it('on a late screen a swing in time with the picture is on time, and so is a serve', () => {
    const D = 0.15;
    const outcome = (after: number, screenDelay?: number): string => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' }, screenDelay });
      const ev = humanServe(m, 0, 0.6, screenDelay ? 0.12 - screenDelay : 0.12); // struck at the same moment either way
      expect(untilOwner(m, 0, ev)).toBe(true);
      const tc = contactTime(m, 0);
      while (m.time < tc + after + 0.06) m.step(STEP);
      m.input(0, { kind: 'swing', ageSec: 0.06, power: 0.7, side: 'auto', shot: 'flat' });
      const e = run(m, 0.3).find((x) => (x.type === 'hit' && x.slot === 0) || x.type === 'swingMissed');
      return e?.type === 'hit' ? `hit ${e.timing}` : e?.type === 'swingMissed' ? `missed ${e.why}` : 'none';
    };
    expect(outcome(D)).toBe('hit late');
    expect(outcome(D, D)).toBe('hit ontime');
    expect(outcome(0.38)).toBe('missed late');
    expect(outcome(0.38, D)).toBe('hit late'); // 0.23 s after the picture

    const serve = (screenDelay?: number): boolean => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' }, screenDelay });
      m.input(0, { kind: 'serveReady' });
      m.step(STEP);
      const apex = m.time + m.view.contact!.inSec;
      while (m.time < apex + D) m.step(STEP);
      m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', shot: 'flat' });
      return run(m, 0.2).some((e) => e.type === 'hit' && e.quality === 'perfect');
    };
    expect(serve()).toBe(false);
    expect(serve(D)).toBe(true);

    // 0.2 s after the top of the toss they see, on a very late screen: still served, not tossed again.
    const slow = match({ controllers: { 0: 'human', 2: 'ai' }, screenDelay: 0.2 });
    slow.input(0, { kind: 'serveReady' });
    slow.step(STEP);
    const top = slow.time + slow.view.contact!.inSec;
    while (slow.time < top + 0.2 + 0.2 + 0.06) slow.step(STEP);
    slow.input(0, { kind: 'swing', ageSec: 0.06, power: 0.7, side: 'fore', shot: 'flat' });
    expect(run(slow, 0.3).some((e) => e.type === 'hit')).toBe(true);
  });

  it('a late swing arriving after the point ended is still reported', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const tc = contactTime(m, 0);
    ev.push(...run(m, 10, isPoint));
    expect(m.view.phase).toBe('pointOver');
    m.input(0, { kind: 'swing', ageSec: m.time - tc, power: 0.7, side: 'auto', shot: 'flat' });
    expect(run(m, STEP).filter((e) => e.type === 'swingMissed')).toEqual([{ type: 'swingMissed', slot: 0, why: 'lag' }]);
  });

  it('a lagging serveReady back-dates the toss to the flick, capped at TOSS_BACKDATE_MAX', () => {
    const tossAge = (ageSec?: number) => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      run(m, 1);
      m.input(0, { kind: 'serveReady', ageSec });
      m.step(STEP);
      expect(m.view.phase).toBe('toss');
      return (TOSS.vy - m.view.ball!.vel.y) / PHYS.g; // seconds since the toss left the hand
    };
    const base = tossAge();
    expect(tossAge(0.2) - base).toBeCloseTo(0.2, 2);
    expect(tossAge(2) - base).toBeCloseTo(TOSS_BACKDATE_MAX, 2);
  });

  it('a back-dated toss judges the serve swing against the earlier apex', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    run(m, 1);
    m.input(0, { kind: 'serveReady', ageSec: 0.2 });
    m.step(STEP);
    // The apex now comes 0.2 s sooner: swinging when the ball tops out is still a perfect serve.
    while (m.view.ball!.vel.y > 0) m.step(STEP);
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.6, side: 'auto', shot: 'flat' });
    const hit = run(m, STEP).find((e) => e.type === 'hit');
    expect(hit).toMatchObject({ type: 'hit', slot: 0, serve: true, quality: 'perfect' });
  });

  it('an input is aged by the time between its arrival and the step it is applied in', () => {
    const outcome = (age: number, arrivedMs?: number, nowMs?: number) => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const c = contact(m, 0);
      while (m.time < c.at + 0.05) ev.push(...m.step(STEP));
      m.input(0, { kind: 'swing', ageSec: age, arrivedMs, power: 0.7, side: 'auto', shot: 'flat' });
      const out = m.step(STEP, nowMs);
      return JSON.stringify(out.filter((e) => e.type === 'hit'));
    };
    // Swung 0.10 s before the contact ('good', early); the hit is struck at the contact either way,
    // so only the timing grade tells the ages apart.
    const plain = outcome(0.15);
    expect(outcome(0.12, 1000, 1030)).toBe(plain); // 0.12 + 0.03
    expect(outcome(0.18, 1000, 970)).toBe(plain); // arrived 0.03 s after the sim's time: 0.18 - 0.03
    expect(outcome(0.05, 1000, 1000)).not.toBe(plain); // 0.05: on the contact, 'perfect'
  });

  it('a human swing arriving within transitGrace is judged where the ball was when swung', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const c = contact(m, 0);
    while (m.time < c.at + 0.12) ev.push(...m.step(STEP));
    // Swung exactly at contact; the message arrives 0.12 s (or a frame more) later.
    m.input(0, { kind: 'swing', ageSec: m.time - c.at, power: 0.7, side: 'auto', shot: 'flat' });
    const after = run(m, STEP);
    const hit = after.find((e) => e.type === 'hit' && e.slot === 0);
    expect(hit).toBeDefined();
    if (hit?.type !== 'hit') return;
    expect(hit.quality).toBe('perfect');
    expect(dist2D(hit.pos, c.pos)).toBeLessThan(1.5);
    expect(Math.abs(hit.pos.y - c.pos.y)).toBeLessThan(0.5);
    // Fast-forwarded to now: the ball is already well along its new flight, not back at the racket.
    expect(dist2D(m.view.ball!.pos, hit.pos)).toBeGreaterThan(1);
  });

  it('an in-window swing strikes at the contact even when the ball was metres away when swung', () => {
    for (const offset of [-0.2, 0.2]) {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const c = contact(m, 0);
      const me = m.view.players[0]!;
      const swingAt = c.at + offset;
      let ballThen = { ...m.view.ball!.pos };
      simulate(m.view.ball!, swingAt - m.time, (b) => void (ballThen = { ...b.pos }));
      // Under the old rule this ball was out of reach when swung: a whiff.
      expect(dist2D(ballThen, me.target)).toBeGreaterThan(MOVE.reach + 2.0);
      while (m.time < swingAt) m.step(STEP);
      m.input(0, { kind: 'swing', ageSec: m.time - swingAt, power: 0.7, side: 'auto', shot: 'flat' });
      const out = run(m, 0.5, (e) => e.type === 'hit');
      const hit = out.find((e) => e.type === 'hit' && e.slot === 0);
      expect(hit).toMatchObject({ type: 'hit', slot: 0, quality: 'weak', timing: offset < 0 ? 'early' : 'late' });
      if (hit?.type === 'hit') expect(dist2D(hit.pos, c.pos)).toBeLessThan(0.5); // struck where the ball was met
    }
  });

  it('an early in-window swing waits for the ball: struck at the contact time, not before', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const c = contact(m, 0);
    while (m.time < c.at - 0.2) m.step(STEP);
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', shot: 'flat' });
    let hitAt = -1;
    for (let i = 0; i < 60 && hitAt < 0; i++) if (m.step(STEP).some((e) => e.type === 'hit' && e.slot === 0)) hitAt = m.time;
    expect(hitAt).toBeGreaterThanOrEqual(c.at - STEP);
    expect(hitAt).toBeLessThan(c.at + 2 * STEP);
  });

  describe('a wind-up followed by the real swing', () => {
    /** Slot 0 owns the ball; swings at `firstAt` and `secondAt` s before the contact; returns the hit. */
    type Sw = { power: number; same: boolean; before: number; /** delivered this long after the contact (phone + network delay) */ arrivesAfter?: number };
    const twoSwings = (first: Sw, second: Sw) => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const c = contact(m, 0);
      const side = (same: boolean) => (same ? c.expectedSide : c.expectedSide === 'fore' ? 'back' : 'fore');
      while (m.time < c.at - first.before) m.step(STEP);
      m.input(0, { kind: 'swing', ageSec: 0, power: first.power, side: side(first.same), shot: 'flat' });
      const deliverAt = second.arrivesAfter === undefined ? c.at - second.before : c.at + second.arrivesAfter;
      while (m.time < deliverAt) m.step(STEP);
      const ageSec = second.arrivesAfter === undefined ? 0 : m.time - (c.at - second.before);
      m.input(0, { kind: 'swing', ageSec, power: second.power, side: side(second.same), shot: 'flat' });
      return run(m, 0.5, (e) => e.type === 'hit').find((e) => e.type === 'hit' && e.slot === 0);
    };

    it('the stronger swing replaces a weak wind-up still waiting for the ball', () => {
      const hit = twoSwings({ power: 0.3, same: false, before: 0.2 }, { power: 0.9, same: true, before: 0.04 });
      expect(hit).toBeDefined();
      expect(hit).not.toMatchObject({ quality: 'weak' });
    });

    it('the real swing still replaces it when it arrives after the contact', () => {
      const hit = twoSwings({ power: 0.3, same: false, before: 0.2 }, { power: 0.9, same: true, before: 0.04, arrivesAfter: 0.08 });
      expect(hit).toBeDefined();
      expect(hit).not.toMatchObject({ quality: 'weak' });
    });

    it('a full-power phone swing is not held: struck at the contact', () => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const c = contact(m, 0);
      while (m.time < c.at - 0.05) m.step(STEP);
      m.input(0, { kind: 'swing', ageSec: 0, power: 1, side: c.expectedSide, shot: 'flat' });
      let hitAt = -1;
      for (let i = 0; i < 60 && hitAt < 0; i++) if (m.step(STEP).some((e) => e.type === 'hit' && e.slot === 0)) hitAt = m.time;
      expect(hitAt).toBeLessThan(c.at + 2 * STEP);
    });

    it('a wind-up during the toss does not serve: the real swing does', () => {
      const serveSpeed = (withWindUp: boolean): number => {
        const m = match({ controllers: { 0: 'human', 2: 'ai' } });
        m.input(0, { kind: 'serveReady' });
        run(m, STEP);
        while (m.view.ball!.vel.y > 0) m.step(STEP);
        if (withWindUp) m.input(0, { kind: 'swing', ageSec: 0.1, power: 0.2, side: 'back', shot: 'flat' });
        const ev: MatchEvent[] = [];
        for (let i = 0; i < 5; i++) ev.push(...m.step(STEP));
        m.input(0, { kind: 'swing', ageSec: 0, power: 1, side: 'fore', shot: 'flat' });
        ev.push(...run(m, 0.3));
        expect(ev.filter((e) => e.type === 'hit')).toHaveLength(1);
        const v = m.view.ball!.vel;
        return Math.hypot(v.x, v.y, v.z);
      };
      expect(serveSpeed(true)).toBeCloseTo(serveSpeed(false), 1);
    });

    it('a weaker swing after it changes nothing: that is the arm coming back', () => {
      const hit = twoSwings({ power: 0.9, same: true, before: 0.1 }, { power: 0.3, same: false, before: 0.05 });
      expect(hit).toMatchObject({ type: 'hit', slot: 0, quality: 'good' });
    });
  });

  it('a swing before the window says "early" once and keeps the attempt; one after it says "late"', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const c = contact(m, 0);
    while (m.time < c.at - 0.5) m.step(STEP);
    const swing = { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', shot: 'flat' } as const;
    m.input(0, swing);
    const early = run(m, STEP);
    m.input(0, swing);
    early.push(...run(m, STEP));
    expect(early.filter((e) => e.type === 'swingMissed')).toEqual([{ type: 'swingMissed', slot: 0, why: 'early' }]);
    while (m.time < c.at) m.step(STEP);
    m.input(0, swing);
    expect(run(m, STEP).some((e) => e.type === 'hit' && e.slot === 0)).toBe(true); // the attempt was kept

    const m2 = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev2 = humanServe(m2, 0);
    expect(untilOwner(m2, 0, ev2)).toBe(true);
    const c2 = contact(m2, 0);
    while (m2.time < c2.at + 0.3) m2.step(STEP);
    m2.input(0, swing); // 0.3 s late, arriving at once (within the transit grace)
    const late = run(m2, STEP);
    expect(late.filter((e) => e.type === 'swingMissed')).toEqual([{ type: 'swingMissed', slot: 0, why: 'late' }]);
    expect(hitsFrom(late, 0)).toHaveLength(0);
  });

  it('a human hits 0.14 s early a ball that was 2–3 m away when swung (struck when it arrives)', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' }, seed: 3 });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const c = contact(m, 0);
    const swingAt = c.at - 0.14;
    let ballThen = { ...m.view.ball!.pos };
    let velThen = { ...m.view.ball!.vel };
    simulate(m.view.ball!, swingAt - m.time, (b) => {
      ballThen = { ...b.pos };
      velThen = { ...b.vel };
    });
    // A normal-speed rally ball (~20 m/s), 2–3 m from the hitter: out of an AI's reach, in a human's.
    expect(Math.hypot(velThen.x, velThen.z)).toBeGreaterThan(15);
    expect(Math.hypot(velThen.x, velThen.z)).toBeLessThan(25);
    const d = dist2D(ballThen, m.view.players[0]!.target);
    expect(d).toBeGreaterThan(MOVE.reach + 1.0);
    expect(d).toBeLessThan(MOVE.reach + 2.0);
    while (m.time < swingAt) ev.push(...m.step(STEP));
    m.input(0, { kind: 'swing', ageSec: m.time - swingAt, power: 0.7, side: 'auto', shot: 'flat' });
    const hit = run(m, 0.3, (e) => e.type === 'hit').find((e) => e.type === 'hit' && e.slot === 0);
    expect(hit).toMatchObject({ type: 'hit', slot: 0, timing: 'early' });
  });

  it('swing after the point is over does nothing and does not throw', () => {
    const m = match({ controllers: { 0: 'human', 2: 'human' } });
    const ev = humanServe(m, 0);
    ev.push(...run(m, 10, isPoint));
    expect(ev.some(isPoint)).toBe(true);
    expect(m.view.phase).toBe('pointOver');
    const score = m.view.score;
    for (const slot of [0, 2, 1, 3, 99]) {
      for (const ageSec of [0, 0.3, 100, -1]) {
        expect(() => m.input(slot, { kind: 'swing', ageSec, power: 1, side: 'fore', shot: 'topspin' })).not.toThrow();
      }
    }
    let after: MatchEvent[] = [];
    expect(() => (after = run(m, 0.5))).not.toThrow();
    expect(after.filter((e) => e.type === 'hit')).toEqual([]);
    expect(m.view.phase).toBe('pointOver');
    expect(m.view.score).toEqual(score);
  });

  it('swing from a non-owner does nothing', () => {
    const m = match({ mode: 'doubles', gamesToWin: 3, controllers: { 0: 'ai', 1: 'ai', 2: 'ai', 3: 'ai' } });
    const ev: MatchEvent[] = [];
    let sent = false;
    // The front partner (slot 1) wins most balls, so wait for one the back player (slot 0) owns.
    while (!sent && m.view.phase !== 'matchOver') {
      expect(untilOwner(m, 0, ev, 120, true)).toBe(true);
      const tc = contactTime(m, 0);
      while (m.time < tc - 0.05 && m.view.players[0]!.owner) ev.push(...m.step(STEP));
      if (m.view.phase !== 'rally' || !m.view.players[0]!.owner) continue; // slot 0 already swung
      // The partner, now human, swings 0.05 s before slot 0's contact: in the window, but not the owner.
      m.setController(1, 'human');
      m.input(1, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto', shot: 'flat' });
      sent = true;
    }
    expect(sent).toBe(true);
    const rest = run(m, 10, isPoint);
    expect(hitsFrom(rest, 1)).toHaveLength(0);
    expect(rest.some(isPoint)).toBe(true);
  });

  it("setController(slot,'ai') mid-rally lets the AI play that slot", () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    const ev = humanServe(m, 0);
    expect(untilOwner(m, 0, ev)).toBe(true);
    const before = hitsFrom(ev, 0).length;
    m.setController(0, 'ai');
    const rest = run(m, 10, isPoint);
    const rally = rest.slice(0, rest.findIndex(isPoint) + 1 || rest.length);
    expect(hitsFrom(rally, 0).length).toBeGreaterThanOrEqual(1);
    expect(before).toBe(1); // only the serve came from slot 0 before the takeover
  });

  it("setController(slot,'human') cancels a pending AI swing", () => {
    const m = match({ controllers: { 0: 'ai', 2: 'ai' } });
    const ev: MatchEvent[] = [];
    expect(untilOwner(m, 2, ev, 20)).toBe(true);
    m.setController(2, 'human');
    const rest = run(m, 10, isPoint);
    expect(hitsFrom(rest, 2)).toHaveLength(0);
    expect(rest.find(isPoint)).toMatchObject({ type: 'point', team: 0 });
  });

  it('paused match does not advance', () => {
    const m = match({});
    run(m, 2);
    m.setPaused(true);
    const t = m.time;
    const pos = { ...m.view.ball!.pos };
    m.input(0, { kind: 'swing', ageSec: 0, power: 1, side: 'auto', shot: 'flat' });
    const ev = run(m, 5);
    expect(ev).toEqual([]);
    expect(m.time).toBe(t);
    expect(m.view.ball!.pos).toEqual(pos);
    expect(m.view.paused).toBe(true);
    m.setPaused(false);
    run(m, 0.1);
    expect(m.time).toBeGreaterThan(t);
  });

  it('doubles AI match rotates servers', () => {
    const m = match({
      mode: 'doubles',
      gamesToWin: 3,
      controllers: { 0: 'ai', 1: 'ai', 2: 'ai', 3: 'ai' },
      seed: 7,
    });
    const servers = [m.view.serverSlot];
    let games = 0;
    let hitsInPoint = 0;
    let fastest = 0;
    for (let i = 0; i < 1800 / STEP && m.view.phase !== 'matchOver'; i++) {
      for (const e of m.step(STEP)) {
        if (e.type === 'point') hitsInPoint = 0;
        if (e.type === 'hit' && hitsInPoint++ > 0) {
          const v = m.view.ball!.vel;
          fastest = Math.max(fastest, Math.hypot(v.x, v.y, v.z));
        }
        if (e.type === 'game') {
          games++;
          if (m.view.score.winner === null) servers.push(m.view.serverSlot);
        }
      }
    }
    expect(m.view.phase).toBe('matchOver');
    expect(games).toBeGreaterThanOrEqual(3);
    expect(servers.slice(0, 3)).toEqual([0, 2, 1]);
    expect(fastest).toBeGreaterThan(0);
    expect(fastest).toBeLessThanOrEqual(SPEED_CAP.rally + 1e-9); // no net-volley rockets
    if (games >= 4) expect(servers[3]).toBe(3);
  });

  describe('one swing per ball', () => {
    const swing = (m: Match, slot: number, ageSec = 0) =>
      m.input(slot, { kind: 'swing', ageSec, power: 0.7, side: 'auto', shot: 'flat' });
    /** Server (slot 0, already readied and tossing) swings well before the apex (weak, slow serve a human receiver can reach). */
    const humanServe2 = (m: Match, power = 0.3): MatchEvent[] => {
      const ev: MatchEvent[] = [];
      while (m.view.ball!.vel.y > 0) ev.push(...m.step(STEP));
      m.input(0, { kind: 'swing', ageSec: 0.25, power, side: 'auto', shot: 'flat' });
      ev.push(...run(m, STEP));
      return ev;
    };

    it('a swing before the hit window is ignored and the on-time swing still hits', () => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const tc = contactTime(m, 0);
      while (m.time < tc - 0.6) ev.push(...m.step(STEP));
      const before = hitsFrom(ev, 0).length; // the serve
      swing(m, 0); // 0.6 s early: outside the window
      ev.push(...run(m, STEP));
      expect(hitsFrom(ev, 0)).toHaveLength(before);
      while (m.time < tc) ev.push(...m.step(STEP));
      swing(m, 0);
      expect(hitsFrom(run(m, STEP), 0)).toHaveLength(1);
    });

    it('an in-window swing that misses uses up the attempt for that ball', () => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const c = contact(m, 0);
      const swingAt = c.at - 0.2; // inside the window, but the ball is out of reach then
      let ballThen = { ...m.view.ball!.pos };
      simulate(m.view.ball!, swingAt - m.time, (b) => void (ballThen = { ...b.pos }));
      expect(dist2D(ballThen, m.view.players[0]!.target)).toBeGreaterThan(MOVE.reach + 2.5);
      while (m.time < swingAt) ev.push(...m.step(STEP));
      swing(m, 0, m.time - swingAt);
      ev.push(...run(m, STEP));
      expect(hitsFrom(ev, 0)).toHaveLength(1); // only the serve
      while (m.time < c.at) ev.push(...m.step(STEP));
      swing(m, 0); // on time, but the attempt is spent
      expect(hitsFrom(run(m, 1), 0)).toHaveLength(0);
    });

    it('resets after a hit: the same player can swing at the return', () => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      let returns = 0;
      for (let k = 0; k < 2; k++) {
        if (!untilOwner(m, 0, ev)) break;
        const tc = contactTime(m, 0);
        while (m.time < tc) ev.push(...m.step(STEP));
        swing(m, 0);
        const e = run(m, STEP);
        ev.push(...e);
        if (hitsFrom(e, 0).length > 0) returns++;
      }
      expect(returns).toBe(2);
    });

    it('an owner swing before contact - window does not use up the attempt', () => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(untilOwner(m, 0, ev)).toBe(true);
      const tc = contactTime(m, 0);
      while (m.time < tc - 0.3) ev.push(...m.step(STEP));
      swing(m, 0); // just before the window opens
      ev.push(...run(m, STEP));
      while (m.time < tc) ev.push(...m.step(STEP));
      swing(m, 0);
      expect(hitsFrom(run(m, STEP), 0)).toHaveLength(1);
    });

    /** The AI serves to a human, who swings `early` s before the ideal contact; whether the serve had bounced by then. */
    const returnServe = (early: number, seed: number) => {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed, difficulty: 'normal' });
      const ev = run(m, 6, (e) => e.type === 'hit');
      while (m.view.contact && m.view.contact.inSec > early) ev.push(...m.step(STEP));
      const flying = m.view.phase === 'toss';
      m.input(2, { kind: 'swing', ageSec: 0, power: 0.6, side: 'auto', shot: 'flat' });
      ev.push(...run(m, 1, (e) => e.type === 'point' || e.type === 'fault' || hitsFrom([e], 2).length > 0));
      return { flying, ev };
    };

    it('returns a serve swung at before it has bounced, when the timing is good enough', () => {
      let before = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const { flying, ev } = returnServe(0.2, seed);
        if (!flying || ev.some((e) => e.type === 'fault' || e.type === 'let')) continue;
        before++;
        expect(hitsFrom(ev, 2), `seed ${seed}`).toMatchObject([{ timing: 'early' }]);
      }
      expect(before).toBeGreaterThan(5);
    });

    it('says so when a serve return is swung far too early, and still takes the real swing', () => {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed: 1, difficulty: 'normal' });
      run(m, 6, (e) => e.type === 'hit');
      const swing = { kind: 'swing', ageSec: 0, power: 0.6, side: 'auto', shot: 'flat' } as const;
      m.input(2, swing);
      expect(m.step(STEP)).toContainEqual({ type: 'swingMissed', slot: 2, why: 'early' });
      while (m.view.contact!.inSec > 0) m.step(STEP);
      m.input(2, swing);
      expect(hitsFrom(run(m, 0.1), 2)).toHaveLength(1);
    });

    it('a swing at a serve that turns out to be a fault does nothing', () => {
      // Doubles: in singles a serve going out is still half a second from the receiver when it lands.
      let faults = 0;
      for (let seed = 1; seed <= 60 && faults < 3; seed++) {
        const m = match({ mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' }, seed });
        humanServe(m, 0, 1, 0.27); // badly timed: it can go anywhere
        while (m.view.phase === 'toss' && m.view.contact && m.view.contact.inSec > 0.24) m.step(STEP);
        if (m.view.phase !== 'toss' || !m.view.contact) continue;
        const slot = m.view.contact.slot;
        m.input(slot, { kind: 'swing', ageSec: 0, power: 0.6, side: 'auto', shot: 'flat' });
        const ev = run(m, 0.6);
        if (!ev.some((e) => e.type === 'fault')) continue;
        faults++;
        expect(hitsFrom(ev, slot)).toEqual([]);
        expect(m.view.phase).toBe('serveWait');
      }
      expect(faults).toBeGreaterThan(0);
    });

    it('a receiver swing during the serve (not the owner) does not block the return', () => {
      const m = match({ controllers: { 0: 'human', 2: 'human' } });
      m.input(0, { kind: 'serveReady' });
      run(m, STEP);
      swing(m, 2); // receiver swings during the toss: ignored
      const ev = humanServe2(m);
      swing(m, 2); // and again during the serve flight, before it owns the ball
      ev.push(...run(m, STEP));
      const c = predictContact(m.view.ball!, m.view.players.find((p) => p.slot === 2)!, true); // a serve return: no volley
      expect(c).not.toBeNull();
      const tc = m.time + c!.time;
      while (m.time < tc) ev.push(...m.step(STEP));
      swing(m, 2);
      expect(hitsFrom(run(m, STEP), 2)).toHaveLength(1);
    });

    it('hit events carry the serve flag', () => {
      const m = match({ controllers: { 0: 'human', 2: 'ai' } });
      const ev = humanServe(m, 0);
      expect(ev.find((e) => e.type === 'hit' && e.slot === 0)).toMatchObject({ serve: true });
      ev.push(...run(m, 6, (e) => e.type === 'hit' && e.slot === 2));
      expect(ev.find((e) => e.type === 'hit' && e.slot === 2)).toMatchObject({ serve: false });
    });
  });
});
