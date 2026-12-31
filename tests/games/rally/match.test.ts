import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { RallyMatch, type RallyView } from '../../../src/core/rally/match.ts';
import { flick, PADEL, PICKLE, play, see, setup } from './play.ts';

const FPS = 60;
/** On until something is so, 60 s at most. */
function until(m: RallyMatch, is: (v: RallyView) => boolean, each: (v: RallyView) => void = () => {}): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < 60 * FPS; i++) {
    if (is(see(m))) return all;
    each(see(m));
    all.push(...m.step(1 / FPS));
  }
  throw new Error(`never: ${JSON.stringify(see(m)).slice(0, 300)}`);
}
/** Serves and gives back whatever comes to slot 0 in time, until `is`. */
const rallies = (m: RallyMatch, is: (v: RallyView) => boolean, x = 0, y = 1): GameEvent[] => until(m, is, (v) => {
  const r = v.rings.find((q) => q.slot === 0);
  if (r && (v.phase === 'serve' ? v.since > 0.7 : r.in <= 0)) m.input(0, flick(x, y));
});
const texts = (e: readonly GameEvent[]): string[] => e.flatMap((q) => (q.type === 'toast' ? [q.text] : q.type === 'hit' && q.label ? [q.label] : []));

for (const [name, court] of [['pickleball', PICKLE], ['padel', PADEL]] as const) {
  describe(name, () => {
    it('is played to its end by four computers, the same way for the same seed', () => {
      const run = (seed: number): string => { const { m, sec } = play(court, setup({ controllers: {}, seed, length: 5 }), { off: 0, wrong: 0, slots: [] }); return `${m.view.winner} ${m.view.resultLabel} ${sec.toFixed(2)}`; };
      for (const seed of [1, 2, 3]) {
        expect(run(seed)).toBe(run(seed));
        expect(run(seed)).toMatch(/^[01] (5\u2013[0-4]|[0-4]\u20135) /);
      }
      expect(new Set([1, 2, 3, 4].map(run)).size).toBeGreaterThan(1);
    });

    it('waits for a person to serve, and begins with their flick', () => {
      const m = new RallyMatch(setup(), court);
      for (let i = 0; i < 10 * FPS; i++) m.step(1 / FPS);
      expect(m.view).toMatchObject({ phase: 'serve', serveWaitSlot: 0, atServeBoundary: true });
      m.input(0, flick(0, 1));
      const e = until(m, (v) => v.phase === 'rally');
      expect(e.some((q) => q.type === 'hit' && q.slot === 0)).toBe(true);
      expect(m.view.serveWaitSlot).toBeNull();
    });

    it('loses the point for whoever never swings', () => {
      const m = new RallyMatch(setup(), court);
      until(m, (v) => v.phase === 'point', (v) => { if (v.phase === 'serve' && v.since > 0.7) m.input(0, flick(0, 1)); });
      const { points } = see(m);
      expect(points[0] + points[1]).toBe(1);
    });

    it('sends the ball to the side the player swings to, as they see it, on both halves', () => {
      for (const slot of [0, 2]) for (const x of [-1, 1]) {
        const m = new RallyMatch(setup({ controllers: { 0: 'human', 2: 'human' }, seed: 5 }), court);
        const half = slot === 0 ? 1 : -1;
        let went: number | null = null;
        until(m, () => went !== null, (v) => {
          for (const r of v.rings) if (v.phase === 'serve' ? v.since > 0.7 : r.in <= 0) m.input(r.slot, r.slot === slot && v.phase === 'rally' && v.hit > 2 ? flick(x, 0) : flick(0, 1));
          if (v.by === slot && v.shot !== null && ['wide', 'drive', 'corner', 'tray', 'smash'].includes(v.shot)) went = (m as unknown as { ball: { f: { met: { is: string; p: { x: number } }[] } } }).ball.f.met.find((q) => q.is === 'floor')!.p.x;
        });
        expect(Math.sign(went!), `slot ${slot} to ${x}`).toBe(x * half);
      }
    });

    it('counts a swing by when it was made, and not by when it came', () => {
      /** What becomes of the first ball that comes to the player, for a swing that arrives 0.12 s late. */
      const late = (age: number): string => {
        for (let seed = 1; seed < 20; seed++) {
          const m = new RallyMatch(setup({ seed }), court);
          let swung = false;
          const e = until(m, (v) => v.phase === 'point' || (swung && v.by === 0 && v.phase === 'rally'), (v) => {
            const r = v.rings.find((q) => q.slot === 0);
            if (!r || swung) return;
            if (v.phase === 'serve') { if (v.since > 0.7) m.input(0, flick(0, 1)); return; }
            if (r.in <= -0.12 && v.rings.length === 1) { m.input(0, flick(0, 1, age)); swung = true; }
          });
          const hit = e.findLast((q) => q.type === 'hit' && q.slot === 0);
          if (swung && hit?.type === 'hit') return hit.quality;
        }
        return 'never';
      };
      expect(late(0.12)).toBe('perfect');
      expect(late(0)).toBe('good');
    });

    it('pops the ball up for a swing that is too early, and says so', () => {
      const m = new RallyMatch(setup({ seed: 3 }), court);
      const e = until(m, (v) => v.hit > 1 && v.by === 0 && v.shot === 'pop', (v) => {
        const r = v.rings.find((q) => q.slot === 0);
        if (r && (v.phase === 'serve' ? v.since > 0.7 : r.in <= 0.25)) m.input(0, flick(0, 1));
      });
      expect(texts(e)).toContain('Too early');
    });

    it('makes one hit of two quick flicks', () => {
      const m = new RallyMatch(setup({ seed: 3 }), court);
      const e = until(m, (v) => v.hit > 3 || v.phase === 'point', (v) => {
        const r = v.rings.find((q) => q.slot === 0);
        if (r && (v.phase === 'serve' ? v.since > 0.7 : r.in <= 0.05)) { m.input(0, flick(0, 1)); m.input(0, flick(0, -1)); }
      });
      const hits = e.filter((q) => q.type === 'hit').map((q) => (q as { slot: number }).slot);
      for (let i = 1; i < hits.length; i++) expect(hits[i]! < 2).not.toBe(hits[i - 1]! < 2);
    });

    it('goes on with the computer in a seat that is left, and gives it back', () => {
      const m = new RallyMatch(setup({ seed: 2 }), court);
      rallies(m, (v) => v.hit === 2);
      m.setController(0, 'ai');
      until(m, (v) => v.phase === 'serve' && v.since === 0 || v.points[0] + v.points[1] > 1);
      m.setController(0, 'human');
      until(m, () => m.view.serveWaitSlot === 0);
    });

    it('stands still while it is paused, and hears nobody then', () => {
      const m = new RallyMatch(setup(), court);
      m.setPaused(true);
      const before = JSON.stringify(m.view.scene);
      m.input(0, flick(0, 1));
      m.step(1);
      expect(JSON.stringify(m.view.scene)).toBe(before);
    });

    it('shows nothing that a friend\u2019s screen could not be sent', () => {
      const m = new RallyMatch(setup({ seed: 4 }), court);
      rallies(m, (v) => v.hit === 3);
      expect(JSON.parse(JSON.stringify(m.view.scene))).toEqual(m.view.scene);
    });
  });
}

it('pickleball: a flick before the ball has bounced in the kitchen is a fault', () => {
  for (let seed = 1; seed < 30; seed++) {
    const m = new RallyMatch(setup({ seed }), PICKLE);
    let done = false;
    const e = until(m, (v) => v.phase === 'point', (v) => {
      const r = v.rings.find((q) => q.slot === 0);
      if (!r || done) return;
      if (v.phase === 'serve') { if (v.since > 0.7) m.input(0, flick(0, 1)); return; }
      const near = Math.abs(r.at.z) < PICKLE.kitchen && v.hit > 3;
      if (near && r.in > 0.2 && r.in < 0.38 && v.ball.y > 0.5) { m.input(0, flick(0, 1)); done = true; } else if (!near && r.in <= 0) m.input(0, flick(0, 1));
    });
    if (!texts(e).includes('Kitchen! Let it bounce first')) continue;
    expect(see(m).points).toEqual([0, 1]);
    return;
  }
  throw new Error('nobody was ever in the kitchen');
});

describe('padel', () => {
  it('a lob brings its pair to the net and the others back', () => {
    const m = new RallyMatch(setup({ seed: 6 }), PADEL);
    rallies(m, (v) => v.shot === 'lob' && v.by < 2);
    expect(see(m).posts).toEqual(['net', 'back']);
  });

  it('gives a second chance off the glass to whoever lets the first one go', () => {
    let after = 0;
    for (let seed = 1; seed < 12 && !after; seed++) {
      const m = new RallyMatch(setup({ seed }), PADEL);
      until(m, (v) => v.phase === 'point', (v) => {
        const mine = v.rings.filter((q) => q.slot === 0);
        if (v.phase === 'serve') { if (mine[0] && v.since > 0.7) m.input(0, flick(0, 1)); return; }
        if (mine.length === 1 && mine[0]!.in <= 0) m.input(0, flick(0, 1));
        if (mine.length === 2) after++;
      });
    }
    expect(after).toBeGreaterThan(0);
  });
});

it.each([['pickleball', PICKLE, 7], ['padel', PADEL, 5]] as const)('%s: each level is harder than the one before, and none is out of reach', (_n, court, length) => {
  const won = (['easy', 'normal', 'hard'] as const).map((difficulty) => Array.from({ length: 30 }, (_, i) => play(court, setup({ difficulty, length, seed: i + 1 }), { off: 0.13, wrong: 0.12 }).m.view.winner === 0 ? 1 : 0).reduce((a: number, b) => a + b, 0) / 30);
  expect(won[0]).toBeGreaterThan(0.6);
  expect(won[1]).toBeGreaterThan(0.25);
  expect(won[1]).toBeLessThan(0.96);
  expect(won[2]).toBeGreaterThan(0.08);
  expect(won[0]! - won[2]!).toBeGreaterThan(0.3);
}, 60_000);

it('takes no move for the next ball that was made after the last one', () => {
  for (const court of [PICKLE, PADEL]) {
    let judged = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const m = new RallyMatch(setup({ difficulty: 'hard', seed }), court);
      let [since, last, moved] = [9, -1, 9];
      for (let i = 0; i < 60 * 60 && m.view.winner === null; i++) {
        const v = see(m);
        const r = v.rings.find((q) => q.slot === 0);
        [since, moved] = [since + 1, moved + 1];
        if (r && v.hit !== last && (v.phase === 'serve' ? v.since > 0.9 : r.in <= 0)) { m.input(0, flick(0, 1)); [last, since, moved] = [v.hit, 0, 0]; }
        if (since === 18) { m.input(0, flick(0, 1)); moved = 0; } // the hand comes up again
        for (const e of m.step(1 / 60)) if (e.type === 'hit' && e.slot === 0 && e.label === 'Too early' && moved > 30) judged++;
      }
    }
    expect(judged).toBe(0);
  }
});

describe.each([['pickleball', PICKLE], ['padel', PADEL]] as const)('%s, one against one', (_name, court) => {
  const alone = (o: Parameters<typeof setup>[0] = {}): RallyMatch => new RallyMatch(setup({ mode: 'singles', controllers: { 0: 'human', 2: 'ai' }, ...o }), court);
  it('has two on the court, who take every ball themselves', () => {
    for (let seed = 1; seed < 6; seed++) {
      const m = alone({ controllers: {}, seed });
      expect(see(m).there).toEqual([0, 2]);
      expect(m.view.players.map((p) => p.slot)).toEqual([0, 2]);
      const by = new Set<number>();
      let far = 0;
      for (let i = 0; i < 400 * FPS && m.view.winner === null; i++) for (const e of m.step(1 / FPS)) if (e.type === 'hit') { by.add(e.slot); const b = see(m).bodies[e.slot]!; far = Math.max(far, Math.hypot(b.x - e.pos.x, b.z - e.pos.z)); }
      expect(m.view.winner).not.toBeNull();
      expect([...by].sort()).toEqual([0, 2]);
      expect(far).toBeLessThan(1.6); // nobody hits a ball they are not at
    }
  });
  it('is served by turns, and by two people too', () => {
    const m = alone({ controllers: { 0: 'human', 2: 'human' } });
    const served = new Set<number>();
    for (let i = 0; i < 200 * FPS && m.view.winner === null; i++) {
      const v = see(m);
      if (v.phase === 'serve') served.add(v.server);
      for (const r of v.rings) if (v.phase === 'serve' && v.since > 0.7) m.input(r.slot, flick(0, 1));
      m.step(1 / FPS);
    }
    expect([...served].sort()).toEqual([0, 2]);
  });
});
