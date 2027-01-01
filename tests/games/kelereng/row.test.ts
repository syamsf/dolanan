import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { beats, flick, laysFor, placeAt, reach, rolls, RowGame, strength, suitOrder, turnTo, type Ev } from '../../../src/games/kelereng/row.ts';
import { K, TAIL, type Lay } from '../../../src/games/kelereng/rules.ts';

/** The strength of a throw that lands on a place of the row. */
const place = (k: number): number => strength(K.line - K.ahead - (K.head - k * K.gap));
const lay2 = (g: RowGame, at: readonly (readonly [x: number, z: number])[]): void => lay(g, at);
/** Until it all lies still. */
function done(g: RowGame): Ev[] { for (let i = 0; i < 1200 && g.phase === 'roll'; i++) g.step(1 / 60); return g.events.splice(0); }
const kinds = (all: readonly Ev[]): string[] => all.map((e) => e.is);
const game = (rounds = 3): RowGame => new RowGame(rounds);
/** Marbles that lie there already, by player. */
function lay(g: RowGame, at: readonly (readonly [x: number, z: number])[]): void { at.forEach(([x, z], i) => { Object.assign(g.shooters[i]!, { x, z, gone: false }); }); }
function gives(g: RowGame, who: number, places: readonly number[]): void { for (const k of places) Object.assign(g.marbles[k]!, { won: who, gone: true }); g.armed[who] = true; }

describe('the first throw', () => {
  it.each([1, 3, 6, 11])('that meets marble %i wins it and all down to the tail, and the rest stays in its place', (k) => {
    const g = game();
    g.shoot(0, place(k));
    const e = done(g);
    expect(e.find((x) => x.is === 'row')).toMatchObject({ by: 0, place: k, n: K.n - k });
    expect(g.hand(0)).toBe(K.n - k);
    expect(g.row().map((m) => [m.place, m.x, m.z])).toEqual(Array.from({ length: k }, (_, i) => [i, 0, K.head - i * K.gap]));
    expect(g.turn).toBe(1);
  });
  it('on the head does not count: again, and after the second time it is the next one', () => {
    const g = game();
    for (let i = 0; i < K.tries; i++) {
      expect([g.turn, g.throws]).toEqual([0, true]);
      g.shoot(0, place(0));
      expect(done(g).find((e) => e.is === 'head')).toMatchObject({ over: i === K.tries - 1 });
      expect(g.row()).toHaveLength(K.n);
    }
    expect(g.turn).toBe(1);
  });
  it('wins the head when nothing else is left of the row', () => {
    const g = game();
    lay(g, [[9, 9], [2, -3]]);
    g.shooters[0]!.gone = true;
    gives(g, 1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    g.shoot(0, place(0));
    expect(done(g).find((e) => e.is === 'row')).toMatchObject({ place: 0, n: 1 });
    expect(g.points(0)).toBe(1);
  });
  it('can be too short for the head, and longer than the row', () => {
    expect(K.line - K.ahead - reach(0)).toBeGreaterThan(K.head + 0.5);
    expect(K.line - K.ahead - reach(1)).toBeLessThan(TAIL);
  });
  it('lands where it was meant to', () => {
    for (const far of [2.4, 4, 6.6]) {
      const g = game();
      g.move(1.2);
      g.shoot(0, strength(far));
      const land = done(g).find((e) => e.is === 'land') as Extract<Ev, { is: 'land' }>;
      expect(Math.abs(K.line - K.ahead - land.z - far)).toBeLessThan(0.06);
    }
  });
  it('takes nothing from another player, whom it may roll into', () => {
    const g = game();
    lay(g, [[9, 9], [1, -1]]);
    g.shooters[0]!.gone = true;
    gives(g, 1, [11]);
    g.move(1);
    g.shoot(0, strength(K.line - K.ahead - -1));
    expect(kinds(done(g))).not.toContain('steal');
    expect(g.points(1)).toBe(1);
  });
});

describe('a flick from where one\u2019s marble lies', () => {
  it('on the head wins all that is left, and then the hunt begins', () => {
    const g = game();
    lay(g, [[0, 2.4]]);
    g.shoot(0, flick(1.5, 1.5));
    const e = done(g);
    expect(e.find((x) => x.is === 'row')).toMatchObject({ place: 0, n: K.n });
    expect(kinds(e)).toContain('hunt');
  });
  it('rolls as far as its strength says', () => {
    for (const far of [1, 2.5, 5]) expect(rolls(flick(far))).toBeCloseTo(far, 6);
  });
  it('steals all that another one has won, and they are out until the next round', () => {
    const g = game();
    lay(g, [[1.2, 2.2], [1.2, 1]]);
    gives(g, 0, [11]);
    gives(g, 1, [8, 9, 10]);
    g.shoot(0, flick(1.2, 1.7));
    expect(done(g).find((e) => e.is === 'steal')).toMatchObject({ by: 0, whose: 1, n: 3 });
    expect([g.hand(0), g.hand(1), g.out[1], g.shooters[1]!.gone, g.turn]).toEqual([4, 0, true, true, 2]);
  });
  it('steals nothing for someone who has won nothing from the row yet', () => {
    const g = game();
    lay(g, [[1.2, 2.2], [1.2, 1]]);
    gives(g, 1, [8, 9, 10]);
    expect(g.prey()).toEqual([]);
    g.shoot(0, flick(1.2, 1.7));
    expect(kinds(done(g))).not.toContain('steal');
    expect(g.points(1)).toBe(3);
  });
});

describe('the rounds', () => {
  it('are harder one after the other: straight at first, then askew, further away, and with stones', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const [a, b, c] = laysFor(3, createRng(seed)) as [Lay, Lay, Lay];
      expect([a.turn, a.x, a.z, a.stones.length]).toEqual([0, 0, K.head, 0]);
      expect(Math.abs(b.turn)).toBeGreaterThan(0.19);
      expect(Math.abs(c.turn)).toBeGreaterThan(0.29);
      expect(c.z).toBeLessThan(K.head - 0.2);
      expect([b.stones.length, c.stones.length]).toEqual([2, 4]);
      for (const l of [b, c]) for (let k = 0; k < K.n; k++) {
        const m = placeAt(l, k);
        expect(Math.abs(m.x)).toBeLessThan(K.side - 0.4);
        // Every one can be thrown at from the line, with some of the strength to spare.
        const far = Math.hypot(m.x, K.line - K.ahead - m.z);
        expect(far).toBeGreaterThan(reach(0) + 0.3);
        expect(far).toBeLessThan(reach(1) - 0.05);
        for (const s of l.stones) expect(Math.hypot(s.x - m.x, s.z - m.z)).toBeGreaterThan(s.r + K.r + K.big);
      }
    }
  });
  it('the same throw does not win again in the next one', () => {
    let same = 0;
    for (let seed = 1; seed <= 20; seed++) for (const lay of laysFor(3, createRng(seed)).slice(1)) {
      const g = new RowGame(1, 4, undefined, [lay]);
      g.shoot(0, place(1)); // straight ahead, just behind the head: eleven of twelve, each time (played 2027-01-01)
      if (done(g).some((e) => e.is === 'row' && e.n > 8)) same++;
    }
    expect(same).toBeLessThan(6);
  });
  it('a stone is in the way of what rolls, and not of what flies over it', () => {
    const lay: Lay = { x: 0, z: K.head, turn: 0, stones: [{ x: 1.2, z: 1.4, r: 0.14 }] };
    const g = new RowGame(1, 4, undefined, [lay]);
    lay2(g, [[1.2, 2.2]]);
    g.shoot(0, flick(2, 1));
    const e = done(g);
    expect(kinds(e)).toContain('stone');
    expect(g.shooters[0]!.z).toBeGreaterThan(1.4);
    const f = new RowGame(1, 4, undefined, [lay]);
    f.move(1.2);
    f.shoot(0, strength(K.line - K.ahead - 0.4));
    expect(kinds(done(f)).indexOf('land')).toBe(0);
  });
});

it('a marble that is knocked away stays in the yard, and comes to rest by itself', () => {
  const [g, rng] = [game(), createRng(8)];
  let most = 0;
  for (let i = 0; i < 200; i++) {
    const a = rng() * 6.28;
    lay(g, [[0.6, -1], [0.6 + Math.sin(a) * 0.3, -1 - Math.cos(a) * 0.3]]);
    g.shooters[2]!.gone = g.shooters[3]!.gone = true;
    Object.assign(g, { turn: 0, phase: 'aim' });
    g.shoot(a, 1);
    for (let k = 0; k < 600 && g.phase === 'roll'; k++) {
      const was = g.shooters.map((o) => [o.x, o.z] as const);
      g.step(1 / 60);
      // No jump at the end.
      g.shooters.forEach((o, j) => { if (!o.gone) most = Math.max(most, Math.hypot(o.x - was[j]![0], o.z - was[j]![1])); });
    }
    if (g.hunt || g.round > 1) return;
  }
  expect(most).toBeLessThan(0.14);
});

describe('a round', () => {
  it('puts what one has won in the pocket at one\u2019s next turn, and nobody can steal that', () => {
    const g = game();
    g.shoot(0, place(9));
    done(g);
    for (let i = 1; i < 4; i++) { expect(g.hand(0)).toBe(3); g.shoot(0.45, 0.1); done(g); }
    expect([g.turn, g.hand(0), g.bag[0], g.points(0)]).toEqual([0, 0, 3, 3]);
  });
  it('gives the rest of the row to the last one left', () => {
    const g = game();
    lay(g, [[1.2, 2.2], [1.2, 1]]);
    gives(g, 0, [11]);
    gives(g, 1, [10]);
    g.out[2] = g.out[3] = true;
    g.shoot(0, flick(1.2, 1.7));
    expect(done(g).find((e) => e.is === 'rest')).toMatchObject({ by: 0, n: 10 });
    expect([g.bag[0], g.round]).toEqual([12, 2]);
  });
  it('lets the one with the fewest throw first in the next one, and is over after the last', () => {
    for (const rounds of [1, 3, 5]) {
      const [g, rng] = [game(rounds), createRng(rounds)];
      let n = 0;
      while (g.phase !== 'over' && n++ < 400) {
        const p = g.think(0.1, rng);
        g.shoot(p.turn, p.power);
        for (const e of done(g)) if (e.is === 'round') expect(g.bag[g.order[0]!]).toBe(Math.min(...g.bag));
      }
      expect([g.phase, g.round]).toEqual(['over', rounds]);
      expect(g.bag.reduce((a, b) => a + b)).toBeLessThanOrEqual(K.n * rounds);
    }
  });
  it('always ends, however badly it is played', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const [g, rng] = [game(), createRng(seed)];
      let n = 0;
      while (g.phase !== 'over' && n++ < 400) { g.shoot(rng() * 7 - 3.5, rng()); done(g); }
      expect(g.phase).toBe('over');
      for (const m of g.shooters) expect(Number.isFinite(m.x + m.z)).toBe(true);
    }
  });
});

it('nobody who would have to throw from the line gets a last shot in the hunt: a throw steals nothing', () => {
  const g = game();
  lay(g, [[0, 2.4], [9, 9], [2, -2], [-2, -2]]);
  g.shooters[1]!.gone = true; // three times on the head
  g.shoot(0, flick(1.5, 1.5));
  done(g);
  expect([g.hunt, g.turn]).toEqual([true, 2]);
});

describe('suit', () => {
  it('goes round: elephant, person, ant', () => { expect([beats(0, 1), beats(1, 2), beats(2, 0), beats(1, 0), beats(0, 0)]).toEqual([true, true, true, false, false]); });
  it('lets whoever beats all the others throw first', () => {
    for (let seed = 1; seed < 20; seed++) expect(suitOrder([1, 1, 0, 1], createRng(seed))[0]).toBe(2);
    expect([...suitOrder([0, 0, 0, 0], createRng(3))].sort()).toEqual([0, 1, 2, 3]);
  });
});

it('a turn looks the way it says', () => { expect([turnTo(0, -1), turnTo(1, 0)]).toEqual([0, Math.PI / 2]); });
