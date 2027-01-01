import { describe, expect, it } from 'vitest';
import type { GameEvent, MoveFacts } from '../../../src/core/game.ts';
import { blendBatting } from '../../../src/games/batting/blend.ts';
import { BattingMatch } from '../../../src/games/batting/match.ts';
import { runnerAt } from '../../../src/games/batting/field.ts';
import { B } from '../../../src/games/batting/rules.ts';
import { choose, due, inside, play, pump, run, see, setup, SKILLS, swing, TWO, until } from './play.ts';

const moves = (all: readonly GameEvent[]): MoveFacts[] => all.flatMap((e) => (e.type === 'moved' ? [e.move] : []));
/** A match in which the person in the first seat is at bat, and a pitch of that kind is on its way. */
function atBat(kind: string, o = {}): BattingMatch {
  const m = new BattingMatch(setup(o));
  const q = inside(m) as unknown as { half: number; next(first: boolean): void; kind: string };
  q.half = 0;
  q.next(true);
  if (see(m).phase === 'pick') m.input(2, choose(kind));
  q.kind = kind;
  until(m, (v) => v.phase === 'pitch');
  return m;
}
const swings = (m: BattingMatch, way: 'up' | 'left' | 'down', off = 0, strength = 0.9): GameEvent[] => { const all = until(m, (v) => -due(v) >= off + 0.03); m.input(0, swing(way, strength)); return all.concat(run(m, 0.15)); };

describe('pitching', () => {
  it('is chosen with the phone\u2019s buttons, and nobody else is shown it', () => {
    const m = new BattingMatch(setup(TWO));
    run(m, 0.5);
    expect(see(m)).toMatchObject({ phase: 'pick', half: 1, kind: null });
    expect(m.view.pads!.get(0)!.buttons!.map((b) => b.id)).toEqual(['fast', 'slow', 'curve', 'bad']);
    expect(m.view.pads!.has(2)).toBe(false);
    m.input(2, choose('fast')); // not theirs to choose
    run(m, 0.1);
    expect(see(m).phase).toBe('pick');
    m.input(0, choose('curve'));
    run(m, 0.1);
    expect(see(m)).toMatchObject({ phase: 'wind', kind: 'curve' });
    expect(m.view.pads!.has(0)).toBe(false);
  });
  it('is chosen with a card that is clicked, or an arrow; a phone that is moved about chooses nothing', () => {
    for (const [i, kind] of [[choose('card:1'), 'slow'], [{ kind: 'cut', x: 1, y: 0, strength: 0.6 }, 'curve'], [{ kind: 'cut', x: 0, y: -1, strength: 0.6 }, 'bad'], [swing('right'), null]] as const) {
      const m = new BattingMatch(setup());
      run(m, 0.5);
      m.input(0, i);
      run(m, 0.1);
      expect(see(m).kind).toBe(kind);
    }
  });
  it('goes on by itself when nobody chooses', () => {
    const m = new BattingMatch(setup());
    until(m, (v) => v.phase === 'pitch', B.picks + 3);
  });
  it('is better on the ring: it says so, and it comes sooner', () => {
    const thrown = (at: number | null): { fly: number; all: GameEvent[] } => {
      const m = new BattingMatch(setup());
      run(m, 0.3);
      m.input(0, choose('fast'));
      const all: GameEvent[] = [];
      if (at !== null) { all.push(...until(m, (v) => v.phase === 'wind' && v.since >= B.wind - B.closes + at + 0.03)); m.input(0, swing('down')); }
      all.push(...until(m, (v) => v.phase === 'pitch'));
      return { fly: see(m).fly, all };
    };
    const [well, badly, not] = [thrown(0), thrown(-0.3), thrown(null)];
    expect(moves(well.all)).toContainEqual(expect.objectContaining({ slot: 0, what: 'pitch', came: 'perfect', faced: 'fast' }));
    expect(moves(badly.all).at(-1)).toMatchObject({ came: 'weak' });
    expect(well.fly).toBeLessThan(badly.fly);
    expect(not.fly).toBe(badly.fly);
  });
});

describe('at bat', () => {
  it('a swing in time meets it, and up sends it higher than down', () => {
    const up = (way: 'up' | 'down'): number => { const m = atBat('fast'); swings(m, way); expect(see(m).phase).toBe('play'); return see(m).hit!.l.up; };
    expect(up('up')).toBeGreaterThan(up('down') + 0.3);
  });
  it('the way of the news is taken off: a swing that comes late was made in time', () => {
    const m = atBat('slow');
    until(m, (v) => -due(v) >= 0.1);
    m.input(0, swing('left', 0.8, 0.1));
    run(m, 0.15);
    expect(see(m).hit!.l.q).toBe(1);
  });
  it('too early or too late is a strike, and three of them are out', () => {
    const m = atBat('fast');
    for (let i = 1; i <= 3; i++) {
      (inside(m) as { kind: string }).kind = 'fast';
      until(m, (v) => v.phase === 'pitch' && due(v) < 0.3);
      m.input(0, swing('left'));
      until(m, (v) => v.phase === 'gone');
      expect([see(m).strikes, see(m).outs]).toEqual(i < 3 ? [i, 0] : [0, 1]);
      if (i < 3) { until(m, (v) => v.phase === 'wind'); (inside(m) as { kind: string }).kind = 'fast'; }
    }
  });
  it('a bad one that is let go by is a ball, and three of them a walk to first', () => {
    const m = atBat('bad');
    for (let i = 1; i <= 3; i++) {
      until(m, (v) => v.phase === 'gone');
      if (i < 3) { expect(see(m).balls).toBe(i); until(m, (v) => v.phase === 'wind'); (inside(m) as { kind: string }).kind = 'bad'; }
    }
    expect(see(m)).toMatchObject({ balls: 0, outs: 0, runners: [{ to: 1, out: false }] });
    until(m, (v) => v.phase === 'wind');
    expect(see(m).runners).toMatchObject([{ m: 0, at: 1, to: 1, home: false, out: false }]);
    expect(see(m).up).toBe(1); // another one is at bat
  });
  it('a home run brings everybody home, one after the other', () => {
    const m = atBat('fast');
    inside(m).runners.push(runnerAt(3, 3), runnerAt(2, 1));
    swings(m, 'up', 0, 1);
    expect(see(m).hit).not.toBe(null);
    const all = until(m, (v) => v.phase !== 'play');
    expect(see(m).points[0]).toBe(3);
    expect(all.filter((e) => e.type === 'fx' && e.name === 'run')).toHaveLength(3);
    expect(see(m).runners).toEqual([]);
  });
});

describe('a match', () => {
  it('has three outs for each side, and whoever is at home bats last', () => {
    const m = new BattingMatch(setup({ controllers: {}, seed: 7 }));
    const halves: string[] = [];
    for (let i = 0; i < 60 * 900 && m.view.winner === null; i++) { m.step(1 / 60); const v = see(m); const now = `${v.inning}${v.half}`; if (v.phase !== 'over' && halves.at(-1) !== now) halves.push(now); expect(v.outs).toBeLessThanOrEqual(3); }
    expect(halves.slice(0, 4)).toEqual(['11', '10', '21', '20'].slice(0, halves.length));
    expect(m.view.winner).not.toBe(null);
  });
  it('that is level goes on for one more inning, with a runner on second', () => {
    const m = atBat('fast', { length: 1 });
    Object.assign(inside(m), { outs: 2 });
    inside(m).points[0] = inside(m).points[1] = 2;
    for (let i = 0; i < 3; i++) { until(m, (v) => v.phase === 'pitch' || v.phase === 'swap'); (inside(m) as { kind: string }).kind = 'fast'; until(m, (v) => v.phase !== 'pitch'); until(m, (v) => v.phase !== 'gone'); }
    expect(see(m)).toMatchObject({ phase: 'swap', inning: 2, half: 1, innings: 2, runners: [{ at: 2, to: 2 }], news: { is: 'extra' } });
  });
  it('changes the sides after five runs: nobody stands in the field for ever', () => {
    const m = atBat('fast', { length: 2 });
    (m as unknown as { gained: number }).gained = 4;
    swings(m, 'up', 0, 1);
    until(m, (v) => v.phase === 'swap');
    expect(see(m)).toMatchObject({ outs: 0, half: 1, news: { is: 'most' } });
  });
  it('ends as soon as the home side is ahead in the last inning', () => {
    const m = atBat('fast', { length: 1 });
    swings(m, 'up', 0, 1);
    until(m, (v) => v.phase === 'over');
    run(m, 2);
    expect(m.view.winner).toBe(0);
  });
  it('is won more often by a good player than by a careless one', () => {
    const won = (k: keyof typeof SKILLS): number => Array.from({ length: 16 }, (_, i) => play(setup({ seed: i + 1, length: 1 }), SKILLS[k]).m.view.winner === 0).filter(Boolean).length;
    expect(won('good')).toBeGreaterThan(won('careless') + 3);
  }, 30_000);
  it('gives the turn of somebody who leaves to the computer, also when they were choosing', () => {
    const m = new BattingMatch(setup());
    run(m, 0.5);
    m.setController(0, 'ai');
    until(m, (v) => v.phase === 'pitch');
    m.setController(0, 'human');
    until(m, (v) => v.phase === 'pick');
  });
});

describe('ten pitches', () => {
  it('are batted by the person, and the computer\u2019s are counted beside them', () => {
    const { m, events } = play(setup({ special: true, length: 1, seed: 2 }), SKILLS.good);
    expect(moves(events).filter((x) => x.what === 'bat')).toHaveLength(B.pitches);
    expect(m.view.winner).not.toBe(null);
    expect(see(m).points[1]).toBeGreaterThan(0);
  });
  it('are batted by each of two people in turn, and only three of them may be bad', () => {
    const m = new BattingMatch(setup({ ...TWO, special: true, length: 1 }));
    expect(see(m).half).toBe(0);
    for (let i = 0; i < 20; i++) {
      until(m, (v) => v.phase === 'pick');
      const { half, n, picks } = see(m);
      expect([half, n]).toEqual(i < 10 ? [0, i] : [1, i - 10]);
      expect(picks.includes('bad')).toBe(i % 10 < B.bads);
      m.input(half === 0 ? 2 : 0, choose(picks.at(-1)!));
      until(m, (v) => v.phase === 'pitch');
      until(m, (v) => v.phase !== 'pitch');
    }
    until(m, (v) => v.phase === 'over');
  });
});

it('a view for another screen is small, and between two of them nothing jumps', () => {
  const m = atBat('fast');
  swings(m, 'left');
  const a = see(m);
  run(m, 0.05);
  const b = see(m);
  expect(JSON.stringify(b).length).toBeLessThan(2300);
  expect(blendBatting(a, b, 0.5).run).toBeCloseTo((a.run + b.run) / 2);
});

describe('a ball in play', () => {
  it('is run for by pumping the phone: harder is quicker, and the phone is told so', () => {
    const first = (k: number): number => {
      const m = atBat('fast', { seed: 5 });
      swings(m, 'down', 0, 0.5);
      expect(see(m).phase).toBe('play');
      let t = 0;
      for (; t < 8 && see(m).phase === 'play' && !(see(m).runners.at(-1)?.at! >= 1) && !see(m).runners.at(-1)?.out; t += 1 / 60) { m.input(0, pump(k)); m.step(1 / 60); }
      return see(m).runners.at(-1)!.at / t;
    };
    expect(first(1)).toBeGreaterThan(first(0) * 1.15);
    const m = atBat('fast');
    swings(m, 'down', 0, 0.4);
    expect(m.view.hows!.get(0)![0]).toMatch(/Pump/);
  });
  it('can be run for with a key that is pushed again and again', () => {
    const m = atBat('fast');
    swings(m, 'down', 0, 0.5);
    for (let i = 0; i < 6; i++) { m.input(0, swing('up', 0.5, 0)); run(m, 0.1); }
    expect(see(m).pump).toBeGreaterThan(0.6);
  });
  it('is held by whoever pitched, with a swing on the ring', () => {
    const held = (swingsToo: boolean): number => {
      let [n, of] = [0, 0];
      for (let seed = 1; seed <= 14; seed++) {
        const m = new BattingMatch(setup({ seed, controllers: { 0: 'human', 2: 'ai' } }));
        for (let i = 0; i < 60 * 60 && see(m).half === 1; i++) {
          const v = see(m);
          if (v.phase === 'pick') m.input(0, choose('fast'));
          if (swingsToo && v.grab && v.grab.in < 0.05 && v.grab.in > 0) m.input(0, swing('up', 0.6, 0.02));
          for (const e of m.step(1 / 60)) if (e.type !== 'moved') continue; else if (e.move.what === 'bat' && !['foul', 'home', 'let', 'looked', 'missed'].includes(e.move.came)) { of++; if (e.move.came === 'caught') n++; } else if (e.move.what === 'field') expect(['good', 'early']).toContain(e.move.came);
        }
      }
      return n / of;
    };
    expect(held(true)).toBeGreaterThan(held(false) + 0.1);
  });
});

it('a swing in time counts also when its news is very late', () => {
  const m = atBat('fast');
  until(m, (v) => -due(v) >= 0.26);
  m.input(0, swing('left', 0.8, 0.24));
  run(m, 0.1);
  expect(see(m).phase).toBe('play');
});
it('in ten pitches each side gets ten, also when somebody drops out', () => {
  const fair = (drops: 0 | 2, after: number): void => {
    const m = new BattingMatch(setup({ ...TWO, special: true, length: 1, seed: 3 }));
    let n = 0;
    const batted = (m as unknown as { batted: [number, number] }).batted;
    for (let i = 0; i < 60 * 600 && m.view.winner === null; i++) {
      const v = see(m);
      if (v.phase === 'pick') for (const s of [0, 2]) m.input(s, choose('fast'));
      if (batted[0] + batted[1] >= after && n++ === 0) m.setController(drops, 'ai');
      m.step(1 / 60);
      expect(Math.max(...batted)).toBeLessThanOrEqual(10);
    }
    expect(batted).toEqual([10, 10]);
  };
  fair(0, 13);
  fair(2, 8);
});
