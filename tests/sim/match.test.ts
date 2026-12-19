import { describe, expect, it } from 'vitest';
import { Match, type MatchConfig, type MatchEvent } from '../../src/sim/match.ts';
import { predictContact } from '../../src/sim/players.ts';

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

/** Human serve: serveReady, then a swing at the toss apex (ball vertical velocity crosses zero). */
function humanServe(m: Match, slot: number, power = 0.6): MatchEvent[] {
  m.input(slot, { kind: 'serveReady' });
  const ev = run(m, STEP);
  expect(m.view.phase).toBe('toss');
  while (m.view.ball!.vel.y > 0) ev.push(...m.step(STEP));
  m.input(slot, { kind: 'swing', ageSec: 0, power, side: 'auto', shot: 'flat' });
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

/** Absolute sim time at which `slot` is expected to make contact (same prediction the match latched). */
function contactTime(m: Match, slot: number): number {
  const v = m.view;
  const c = predictContact(v.ball!, v.players.find((p) => p.slot === slot)!);
  expect(c).not.toBeNull();
  return m.time + c!.time;
}

describe('match', () => {
  it('AI vs AI singles match finishes', () => {
    const m = match({ seed: 1 });
    const ev = run(m, 600, (e) => e.type === 'match');
    expect(ev.some((e) => e.type === 'match')).toBe(true);
    const points = ev.filter((e) => e.type === 'point');
    expect(points.length).toBeGreaterThanOrEqual(4);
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
    expect(['doubleBounce', 'out']).toContain(point?.type === 'point' && point.reason);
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
    for (let i = 0; i < 1800 / STEP && m.view.phase !== 'matchOver'; i++) {
      for (const e of m.step(STEP)) {
        if (e.type === 'game') {
          games++;
          if (m.view.score.winner === null) servers.push(m.view.serverSlot);
        }
      }
    }
    expect(m.view.phase).toBe('matchOver');
    expect(games).toBeGreaterThanOrEqual(3);
    expect(servers.slice(0, 3)).toEqual([0, 2, 1]);
    if (games >= 4) expect(servers[3]).toBe(3);
  });
});
