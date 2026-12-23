import { describe, expect, it } from 'vitest';
import type { Difficulty, GameConfig, GameEvent } from '../../../src/core/game.ts';
import { v3 } from '../../../src/core/vec.ts';
import { courtSign } from '../../../src/games/badminton/court.ts';
import { predictContact } from '../../../src/games/badminton/players.ts';
import { solveShuttle } from '../../../src/games/badminton/shots.ts';
import { SHUTTLE, simulateShuttle } from '../../../src/games/badminton/shuttle.ts';
import { BadmintonMatch, type BadmintonSceneView } from '../../../src/games/badminton/match.ts';
import { badmintonRules } from '../../../src/games/badminton/index.ts';

const STEP = 1 / 240;

function match(over: Partial<GameConfig> = {}): BadmintonMatch {
  return new BadmintonMatch({
    mode: 'singles',
    length: 11,
    controllers: { 0: 'ai', 2: 'ai' },
    difficulty: 'normal',
    seed: 3,
    ...over,
  });
}

/** Step at 1/240 for up to `seconds`, collecting events; stop once `until` matches an event. */
function run(m: BadmintonMatch, seconds: number, until?: (e: GameEvent) => boolean): GameEvent[] {
  const out: GameEvent[] = [];
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    const ev = m.step(STEP);
    out.push(...ev);
    if (until && ev.some(until)) break;
  }
  return out;
}

/** Step until the phase is `phase` (or `seconds` pass). */
function runUntilPhase(m: BadmintonMatch, phase: string, seconds = 5): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < seconds / STEP && m.view.phase !== phase; i++) out.push(...m.step(STEP));
  return out;
}

const scene = (m: BadmintonMatch): BadmintonSceneView => m.view.scene as BadmintonSceneView;
const isPoint = (e: GameEvent): boolean => e.type === 'point';

describe('badminton match', () => {
  const difficulties: Difficulty[] = ['easy', 'normal', 'hard'];
  for (const difficulty of difficulties) {
    for (const mode of ['singles', 'doubles'] as const) {
      it(`AI vs AI reaches a winner (${difficulty}, ${mode})`, () => {
        const controllers: Record<number, 'ai' | 'human'> = mode === 'singles' ? { 0: 'ai', 2: 'ai' } : { 0: 'ai', 1: 'ai', 2: 'ai', 3: 'ai' };
        const m = match({ mode, difficulty, controllers, seed: 3, length: 11 });
        const ev: GameEvent[] = [];
        for (let i = 0; i < 240 * 900 && m.view.winner === null; i++) ev.push(...m.step(STEP));
        expect(m.view.winner).not.toBeNull();
        expect(m.view.phase).toBe('matchOver');
        const hits = ev.filter((e) => e.type === 'hit');
        expect(hits.length).toBeGreaterThan(0);
        for (const h of hits) if (h.type === 'hit') expect(['SERVE', 'SMASH!', 'NICE!', 'EARLY', 'LATE', 'DROP SHOT', 'GREAT SAVE!', 'OFF BALANCE']).toContain(h.label);
        expect(ev.some((e) => e.type === 'fx' && e.name === 'floor')).toBe(true);
        expect(ev.filter((e) => e.type === 'match')).toHaveLength(1);
        // The winner reached the target, or the cap, with the result label to match.
        const [a, b] = m.view.resultLabel.split('\u2013').map(Number);
        expect(Math.max(a!, b!)).toBeGreaterThanOrEqual(11);
      });
    }
  }

  it('is deterministic for a seed', () => {
    const snap = (): string => {
      const m = match({ difficulty: 'hard' });
      run(m, 60);
      return JSON.stringify([m.view.resultLabel, scene(m)]);
    };
    expect(snap()).toBe(snap());
  });

  it('is at a serve boundary only while waiting to serve', () => {
    const m = match();
    expect(m.view.atServeBoundary).toBe(true);
    expect(m.view.serveWaitSlot).toBe(0);
    const ev = run(m, 2, (e) => e.type === 'hit');
    expect(ev.some((e) => e.type === 'hit' && e.slot === 0)).toBe(true);
    expect(m.view.phase).toBe('rally');
    expect(m.view.atServeBoundary).toBe(false);
    expect(m.view.serveWaitSlot).toBeNull();
  });

  it('the AI serves 0.8 s after the wait starts', () => {
    const m = match();
    expect(run(m, 0.79).some((e) => e.type === 'hit')).toBe(false);
    expect(run(m, 0.03).some((e) => e.type === 'hit')).toBe(true);
  });

  it('a human swing serves, but not in the first 0.3 s of the wait', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    m.step(0.4);
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.3, side: 'auto' });
    const ev = m.step(STEP);
    expect(ev.filter((e) => e.type === 'hit').map((e) => e.type === 'hit' && e.slot)).toEqual([0]);
    expect(m.view.phase).toBe('rally');

    const early = match({ controllers: { 0: 'human', 2: 'ai' } });
    early.input(0, { kind: 'swing', ageSec: 0, power: 0.3, side: 'auto' });
    expect(early.step(STEP)).toEqual([]);
    expect(early.view.phase).toBe('serveWait');
  });

  it('a swing made before the guard but arriving after it is still ignored', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' } });
    m.step(0.4);
    m.input(0, { kind: 'swing', ageSec: 0.2, power: 0.3, side: 'auto' });
    expect(m.step(STEP).some((e) => e.type === 'hit')).toBe(false);
    expect(m.view.phase).toBe('serveWait');
  });

  it('a human serve lands in the diagonal service court: short below 0.6 power, long from it', () => {
    const landingDepth = (power: number): number => {
      const m = match({ controllers: { 0: 'human', 2: 'human' } }); // nobody returns it
      m.step(0.4);
      m.input(0, { kind: 'swing', ageSec: 0, power, side: 'auto' });
      const ev = run(m, 6, isPoint);
      expect(ev.filter((e) => e.type === 'hit')).toEqual([{ type: 'hit', slot: 0, quality: 'good', label: 'SERVE', hard: false, pos: expect.any(Object) }]);
      const floor = ev.find((e) => e.type === 'fx' && e.name === 'floor');
      expect(floor).toMatchObject({ data: { inside: true } });
      expect(ev.find(isPoint)).toEqual({ type: 'point', team: 0 });
      return floor && floor.type === 'fx' ? -floor.pos!.z : NaN;
    };
    expect(landingDepth(0.59)).toBeLessThan(3);
    expect(landingDepth(0.6)).toBeGreaterThan(4.5);
  });

  it('a wind-up before the serve swing does not serve: the real swing does', () => {
    const m = match({ controllers: { 0: 'human', 2: 'human' } }); // nobody returns it
    m.step(0.4);
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.2, side: 'back' }); // the wind-up
    const ev = [...m.step(0.08)];
    m.input(0, { kind: 'swing', ageSec: 0, power: 0.9, side: 'fore' });
    ev.push(...run(m, 6, isPoint));
    expect(ev.filter((e) => e.type === 'hit')).toHaveLength(1);
    const floor = ev.find((e) => e.type === 'fx' && e.name === 'floor');
    expect(floor && floor.type === 'fx' ? -floor.pos!.z : NaN).toBeGreaterThan(4.5); // a long serve
  });

  it('a net cord keeps the rally going', () => {
    const m = match({ controllers: { 0: 'ai', 2: 'human' } });
    m.forTest_launch(0, { pos: v3(0, 1.51, 0.01), vel: v3(0, 0, -2) });
    const first = m.step(SHUTTLE.dt);
    expect(first).toContainEqual({ type: 'fx', name: 'netCord' });
    expect(m.view.phase).toBe('rally');
    const ev = run(m, 4, isPoint);
    expect(ev.find((e) => e.type === 'fx' && e.name === 'floor')).toMatchObject({ data: { inside: true } });
    expect(ev.find(isPoint)).toEqual({ type: 'point', team: 0 });
  });

  it('a serve outside the diagonal service court gives the receivers the point, with no second serve', () => {
    const m = match({ controllers: { 0: 'ai', 2: 'human' } }); // the human receiver lets it drop
    // Team 1's straight (non-diagonal) court: inside the court, outside the service court.
    m.forTest_serveTarget = v3(-courtSign(1, 'right') * 1.3, 0, -3.5);
    const ev = run(m, 6, isPoint);
    expect(ev.find((e) => e.type === 'fx' && e.name === 'floor')).toMatchObject({ data: { inside: false } });
    expect(ev.filter((e) => e.type === 'hit')).toHaveLength(1);
    expect(ev.find(isPoint)).toEqual({ type: 'point', team: 1 });
    m.forTest_serveTarget = null;

    runUntilPhase(m, 'serveWait');
    // Team 1 serves on 1 point (odd): from its left court.
    expect(m.view.serveWaitSlot).toBe(2);
    expect(m.view.scoreLabel).toBe('1\u20130');
    expect(m.view.hudScore).toEqual({ games: null, points: ['0', '1'], serving: 1 });
    expect(m.view.resultLabel).toBe('0\u20131');
    const server = scene(m).players.find((p) => p.slot === 2)!;
    expect(Math.sign(server.pos.x)).toBe(courtSign(1, 'left'));
  });

  it('a shuttle into the net gives the point to the other team', () => {
    const m = match();
    m.forTest_launch(0, { pos: v3(0, 1.0, 2.0), vel: v3(0, 0, -15) });
    const ev = run(m, 4, isPoint);
    expect(ev.some((e) => e.type === 'fx' && e.name === 'net')).toBe(true);
    expect(ev.find((e) => e.type === 'fx' && e.name === 'floor')).toMatchObject({ data: { inside: false } });
    expect(ev.find(isPoint)).toEqual({ type: 'point', team: 1 });
    expect(m.view.phase).toBe('pointOver');
    run(m, 1.6);
    expect(m.view.resultLabel).toBe('0\u20131');
  });

  it('a shuttle nobody plays that lands in the receivers\u2019 court scores for the hitter; out scores for the receivers', () => {
    for (const [target, inside, team] of [[v3(1.0, 0, -5.5), true, 0], [v3(1.0, 0, -7.5), false, 1]] as const) {
      const m = match({ controllers: { 0: 'ai', 2: 'human' } });
      m.forTest_launch(0, solveShuttle(v3(0, 2.5, 3), target, 'clear'));
      const ev = run(m, 6, isPoint);
      expect(ev.find((e) => e.type === 'fx' && e.name === 'floor')).toMatchObject({ data: { inside } });
      expect(ev.find(isPoint)).toEqual({ type: 'point', team });
    }
  });

  it('only the diagonal receiver may return a doubles serve', () => {
    const doubles = { mode: 'doubles', controllers: { 0: 'ai', 1: 'ai', 2: 'ai', 3: 'ai' } } as const;
    const m = match(doubles);
    runUntilPhase(m, 'rally');
    expect(m.view.players.filter((p) => p.owner).map((p) => p.slot)).toEqual([2]);

    // Served into the partner's (slot 3's) half: still slot 2's to play.
    const wrong = match(doubles);
    wrong.forTest_serveTarget = v3(courtSign(1, 'left') * 1.5, 0, -3.0);
    runUntilPhase(wrong, 'rally');
    expect(wrong.view.players.filter((p) => p.owner).map((p) => p.slot)).toEqual([2]);
  });

  it('a human receiver has time to return an AI serve, and does not run to the net', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, difficulty: 'normal', seed });
      run(m, 2, (e) => e.type === 'hit');
      const long = scene(m).shuttle!.vel.y > 7;
      seen.add(long ? 'long' : 'short');
      let nearest = Infinity;
      const wait = long ? 0.95 : 0.6; // s from the serve to the swing
      for (let i = 0; i < Math.round(wait / STEP); i++) {
        m.step(STEP);
        nearest = Math.min(nearest, -scene(m).players.find((p) => p.slot === 2)!.pos.z);
      }
      m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'fore' });
      const ev = run(m, 0.4, (e) => e.type === 'hit');
      expect(ev.filter((e) => e.type === 'hit').map((e) => e.type === 'hit' && e.slot), `seed ${seed}`).toEqual([2]);
      expect(nearest, `seed ${seed}`).toBeGreaterThan(1);
    }
    expect([...seen].sort()).toEqual(['long', 'short']);
  });

  describe('a human owner\u2019s swing timing', () => {
    /** Slot 0 (AI) clears to slot 2 (human); returns the match and the human's ideal contact, s from now. */
    function clearToHuman(screenDelay?: number): { m: BadmintonMatch; contact: number } {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, screenDelay });
      m.forTest_launch(0, solveShuttle(v3(0, 2.5, 3), v3(0, 0, -5.0), 'clear'));
      const v = scene(m);
      expect(m.view.players.find((p) => p.slot === 2)!.owner).toBe(true);
      const c = predictContact(v.shuttle!, v.players.find((p) => p.slot === 2)!);
      return { m, contact: c!.time };
    }
    const swing = (ageSec = 0) => ({ kind: 'swing', ageSec, power: 0.5, side: 'auto' }) as const;
    /** Step whole physics steps for `sec`. */
    const stepFor = (m: BadmintonMatch, sec: number): GameEvent[] => {
      const out: GameEvent[] = [];
      for (let i = 0; i < Math.round(sec / SHUTTLE.dt); i++) out.push(...m.step(SHUTTLE.dt));
      return out;
    };

    it('before the window: reported early once, and the swing for this shuttle is still to come', () => {
      const { m, contact } = clearToHuman();
      expect(contact).toBeGreaterThan(0.5);
      m.input(2, swing());
      expect(m.step(SHUTTLE.dt)).toContainEqual({ type: 'swingMissed', slot: 2, why: 'early' });
      m.input(2, swing());
      expect(m.step(SHUTTLE.dt)).toEqual([]);
      // An early in-window swing is held, then struck at the contact.
      stepFor(m, contact - 0.1 - 2 * SHUTTLE.dt);
      m.input(2, swing());
      expect(m.step(SHUTTLE.dt).some((e) => e.type === 'hit')).toBe(false);
      const ev = run(m, 0.3, (e) => e.type === 'hit');
      expect(ev.filter((e) => e.type === 'hit')).toEqual([{ type: 'hit', slot: 2, quality: 'good', label: 'EARLY', hard: false, pos: expect.any(Object) }]);
      // One judged swing per shuttle: the next one belongs to the AI's return.
      expect(m.view.players.find((p) => p.slot === 2)!.owner).toBe(false);
    });

    it('the stronger swing replaces a weak wind-up still waiting for the shuttle', () => {
      const { m, contact } = clearToHuman();
      stepFor(m, contact - 0.2);
      m.input(2, { kind: 'swing', ageSec: 0, power: 0.3, side: 'back' });
      stepFor(m, 0.28); // the real swing came 0.16 s later but arrives 0.08 s after the contact
      m.input(2, { kind: 'swing', ageSec: 0.12, power: 0.9, side: 'fore' });
      const hit = run(m, 0.3, (e) => e.type === 'hit').find((e) => e.type === 'hit');
      expect(hit).toBeDefined();
      expect(hit).not.toMatchObject({ quality: 'weak' });
    });

    describe('the contact height picks the zone; the phone tip only near a boundary', () => {
      /** The ideal contact is at about 3 m, which the height fallback reads as an overhead swing. */
      const hitWith = (tip: number | undefined, power: number): string => {
        const { m, contact } = clearToHuman();
        stepFor(m, contact);
        m.input(2, { kind: 'swing', ageSec: 0, power, side: 'auto', tip });
        const hit = stepFor(m, 0.1).find((e) => e.type === 'hit');
        return hit && hit.type === 'hit' ? hit.label : 'none';
      };

      it('a hard overhead tip smashes', () => expect(hitWith(60, 0.9)).toBe('SMASH!'));
      it('no tip falls back to height: overhead and hard is a smash', () => expect(hitWith(undefined, 0.9)).toBe('SMASH!'));
      it('at overhead height an underhand tip still plays an overhead shot', () => expect(hitWith(-40, 0.9)).toBe('SMASH!'));
    });

    describe('a smash', () => {
      const flight = () => solveShuttle(v3(0.5, 2.6, 4.5), v3(-0.5, 0, -4), 'smash');
      let landsAt = 0;
      simulateShuttle(flight(), 4, (_s, t) => { landsAt = t; });
      /** Smash at slot 2, whose swing `at` s after it arrives `delay` s later. */
      const smashThenSwing = (at: number, delay: number, screenDelay = 0): GameEvent[] => {
        const m = match({ controllers: { 0: 'ai', 2: 'human' }, screenDelay });
        m.forTest_launch(0, flight());
        const ev = stepFor(m, at + delay);
        m.input(2, { kind: 'swing', ageSec: delay, power: 0.6, side: 'fore' });
        return [...ev, ...run(m, 1, (e) => e.type === 'hit' || e.type === 'point')];
      };
      const hits = (ev: GameEvent[]) => ev.filter((e) => e.type === 'hit').map((e) => e.type === 'hit' && e.slot);

      it('can be returned by a swing half a second after it', () => expect(hits(smashThenSwing(0.5, 0.02))).toEqual([2]));

      it('is returned by a swing made before it lands that arrives just after', () => {
        const at = landsAt - 0.03;
        const ev = smashThenSwing(at, 0.08);
        expect(hits(ev)).toEqual([2]);
        expect(ev.some((e) => e.type === 'point')).toBe(false);
      });

      it('on a late screen the landing waits for a swing at the shuttle still seen in the air', () => {
        expect(hits(smashThenSwing(landsAt - 0.03 + 0.15, 0.1))).toEqual([]);
        expect(hits(smashThenSwing(landsAt - 0.03 + 0.15, 0.1, 0.15))).toEqual([2]);
      });

      it('is not returned by a swing made after it lands', () => {
        const ev = smashThenSwing(landsAt + 0.03, 0.02);
        expect(hits(ev)).toEqual([]);
        expect(ev).toContainEqual({ type: 'swingMissed', slot: 2, why: 'late' });
        expect(ev.find(isPoint)).toEqual({ type: 'point', team: 0 });
      });

      it('scores once when nobody swings', () => {
        const m = match({ controllers: { 0: 'ai', 2: 'human' } });
        m.forTest_launch(0, flight());
        expect(run(m, 1.2).filter(isPoint)).toEqual([{ type: 'point', team: 0 }]);
      });
    });

    it('after the window: late', () => {
      const { m, contact } = clearToHuman();
      stepFor(m, contact + 0.3);
      m.input(2, swing());
      expect(m.step(SHUTTLE.dt)).toContainEqual({ type: 'swingMissed', slot: 2, why: 'late' });
    });

    it('on time on the phone but arriving after the shuttle went past: lag', () => {
      const { m, contact } = clearToHuman();
      stepFor(m, contact + 0.5);
      m.input(2, swing(0.5));
      expect(m.step(SHUTTLE.dt)).toContainEqual({ type: 'swingMissed', slot: 2, why: 'lag' });
    });

    describe('on a screen that shows the picture 0.15 s late', () => {
      /** The swing made `after` s past the contact and arriving 0.06 s later: how it was hit, or why not. */
      const outcome = (after: number, screenDelay?: number): string => {
        const { m, contact } = clearToHuman(screenDelay);
        stepFor(m, contact + after + 0.06);
        m.input(2, swing(0.06));
        const e = run(m, 0.3).find((x) => x.type === 'hit' || x.type === 'swingMissed');
        return e?.type === 'hit' ? e.quality : e?.type === 'swingMissed' ? e.why : 'none';
      };

      it('a swing in time with the picture is perfect once the setting says so', () => {
        expect(outcome(0.15)).not.toBe('perfect');
        expect(outcome(0.15, 0.15)).toBe('perfect');
      });
      it('a late one that still counts is not taken for lag', () => {
        expect(outcome(0.38)).toBe('late');
        expect(outcome(0.38, 0.15)).toBe('weak');
      });
      it('the real swing still replaces a wind-up', () => {
        const { m, contact } = clearToHuman(0.2);
        stepFor(m, contact + 0.06); // a wind-up 0.2 s before the contact they see, 60 ms on its way
        m.input(2, { kind: 'swing', ageSec: 0.06, power: 0.3, side: 'back' });
        const ev = stepFor(m, 0.2);
        expect(ev.some((e) => e.type === 'hit')).toBe(false);
        m.input(2, { kind: 'swing', ageSec: 0.06, power: 0.9, side: 'fore' });
        expect(run(m, 0.3).find((e) => e.type === 'hit')).toMatchObject({ slot: 2, quality: 'perfect' });
      });
      it('a swing made before the picture got there is early', () => expect(outcome(-0.15, 0.15)).toBe('early'));
    });
  });

  it('the view and rules match the brief', () => {
    const m = match();
    const v = m.view;
    expect(v.phase).toBe('serveWait');
    expect(v.scoreLabel).toBe('0\u20130');
    expect(v.hudScore).toEqual({ games: null, points: ['0', '0'], serving: 0 });
    expect(v.resultLabel).toBe('0\u20130');
    expect(v.winner).toBeNull();
    expect(scene(m).phase).toBe('serveWait');
    expect(scene(m).players.map((p) => p.slot)).toEqual([0, 2]);
    expect(badmintonRules).toMatchObject({
      id: 'badminton',
      name: 'Badminton',
      lengths: [{ value: 5, label: '5 points' }, { value: 11, label: '11 points' }, { value: 15, label: '15 points' }, { value: 21, label: '21 points' }],
      defaultLength: 21,
      lengthTitle: 'Points',
      serve: 'swing',
    });
  });

  it('a hit is hard when it is a smash, and says where the shuttle was', () => {
    let hard = 0;
    let soft = 0;
    for (const seed of [1, 2, 3]) {
      const m = match({ controllers: {}, seed });
      for (let i = 0; i < 120 * 60 && m.view.winner === null; i++) {
        const before = m.view;
        for (const e of m.step(SHUTTLE.dt)) {
          if (e.type !== 'hit') continue;
          if (e.label === 'SMASH!') expect(e.hard).toBe(true);
          if (e.label === 'NICE!' || e.label === 'SERVE') expect(e.hard).toBe(false);
          e.hard ? hard++ : soft++;
          if (e.label === 'SERVE') continue; // struck at a fixed height, not from where it was held
          // One step of flight at most from where it was last seen.
          expect(Math.hypot(e.pos.x - before.ball!.x, e.pos.y - before.ball!.y, e.pos.z - before.ball!.z)).toBeLessThan(1);
        }
      }
    }
    expect(hard).toBeGreaterThan(5);
    expect(soft).toBeGreaterThan(hard);
  });

  describe('what the view tells the play aids', () => {
    /**
     * The human in slot 2 swings exactly when the view says so; returns what each swing led to. The hit
     * comes in that step or the next (the contact can be a rounding error away).
     */
    function followTheRing(seed: number): string[] {
      const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed });
      const out: string[] = [];
      let swungAt = -1;
      for (let i = 0; i < 120 * 90 && m.view.winner === null; i++) {
        const c = m.view.contact;
        const mine = c !== null && c.slot === 2 && !c.swung && c.inSec <= 1e-6;
        if (mine) m.input(2, { kind: 'swing', ageSec: -c.inSec, power: 0.7, side: 'auto' });
        else if (m.view.serveWaitSlot === 2) m.input(2, { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
        const serving = m.view.serveWaitSlot === 2;
        const hit = m.step(SHUTTLE.dt).find((e) => e.type === 'hit' && e.slot === 2);
        if (mine) swungAt = i;
        if (hit?.type === 'hit' && !serving) {
          expect(swungAt).toBeGreaterThanOrEqual(0);
          out.push(hit.quality);
          swungAt = -1;
        } else if (swungAt >= 0 && i > swungAt) {
          out.push('none');
          swungAt = -1;
        }
      }
      return out;
    }

    it('a swing when the contact reaches 0 is perfect, serve returns and rallies alike', () => {
      for (const seed of [1, 2, 3]) {
        const swings = followTheRing(seed);
        expect(swings.length).toBeGreaterThan(10);
        expect(new Set(swings)).toEqual(new Set(['perfect']));
      }
    });

    it('the contact is marked swung as soon as an early swing counts', () => {
      const m = match({ controllers: { 0: 'ai', 2: 'human' } });
      m.forTest_launch(0, solveShuttle(v3(0, 2.5, 3), v3(0, 0, -5.0), 'clear'));
      expect(m.view.contact).toMatchObject({ slot: 2, swung: false, perfectSec: 0.06 });
      while (m.view.contact!.inSec > 0.15) m.step(SHUTTLE.dt);
      m.input(2, { kind: 'swing', ageSec: 0, power: 0.5, side: 'auto' });
      m.step(SHUTTLE.dt);
      expect(m.view.contact).toMatchObject({ slot: 2, swung: true });
    });

    it('the landing is where the shuttle comes down', () => {
      for (let seed = 1; seed <= 5; seed++) {
        const m = match({ controllers: { 0: 'ai', 2: 'human' }, seed }); // nobody returns the serve
        run(m, 2, (e) => e.type === 'hit');
        const landing = m.view.landing!;
        expect(landing.team).toBe(1);
        const floor = run(m, 5, isPoint).find((e) => e.type === 'fx' && e.name === 'floor');
        const at = floor?.type === 'fx' ? floor.pos! : v3(99, 0, 99);
        expect(Math.hypot(at.x - landing.pos.x, at.z - landing.pos.z)).toBeLessThan(0.01);
        expect(m.view.landing).toBeNull();
      }
    });

    it('a shuttle going into the net has no landing to show', () => {
      const m = match();
      m.forTest_launch(0, { pos: v3(0, 1.0, 2.0), vel: v3(0, 0, -15) });
      expect(m.view.landing).toBeNull();
    });

    it('warns before every AI smash, for that player, and for nothing that is not hit down', () => {
      const m = match({ difficulty: 'hard', length: 21 });
      let smashes = 0;
      for (let i = 0; i < 120 * 240 && m.view.winner === null; i++) {
        const threat = m.view.threat;
        if (threat) expect(threat.inSec).toBeLessThanOrEqual(0.55);
        const hit = m.step(SHUTTLE.dt).find((e) => e.type === 'hit');
        if (hit?.type !== 'hit') continue;
        if (hit.label === 'SMASH!') {
          smashes++;
          expect(threat?.slot).toBe(hit.slot);
        }
        if (threat?.slot === hit.slot) expect(scene(m).shuttle!.vel.y).toBeLessThan(0);
      }
      expect(smashes).toBeGreaterThan(5);
    });
  });
});
