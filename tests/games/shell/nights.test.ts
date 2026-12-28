import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import { wayOf } from '../../../src/games/shell/dealer.ts';
import { chance, learns, Memory, settled } from '../../../src/games/shell/mind.ts';
import {
  alive, beginner, COUNTS, countsAs, deal, eject, FULL, ITEMS, loadGun, MASKS, newTable, nextUp, ruled, shoot, startRound, steal, takeable, use, whyNot, windy, type ItemKind, type MaskId, type RoundRules, type Shell, type ShellKind, type Special,
} from '../../../src/games/shell/rules.ts';
import { DAWN, endRound, goOn, isDawn, lose, newRun, nextRound, roundCount, rounds, usedBy, type Run } from '../../../src/games/shell/run.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
const start = (seed = 1): Run => newRun(createRng(seed));
/** Wins all rounds of this night; what they were played by. */
function night(r: Run, seed = 5): RoundRules[] {
  const rng = createRng(seed);
  const all: RoundRules[] = [];
  for (let end = false; !end;) {
    all.push(nextRound(r, rng).rules);
    end = endRound(r, roundCount(r, 0), { left: 0, saved: false });
  }
  return all;
}
const RULES: RoundRules = { lamps: 3, given: 3, kinds: ITEMS, loads: [], dark: false, masks: [], wants: null, keep: true, gold: true };

describe('masks', () => {
  it('one a night, two in nights 6 and 7 and after dawn, none at dawn', () => {
    for (let seed = 0; seed < 60; seed++) {
      const [r, rng] = [start(seed), createRng(seed + 100)];
      const all: (readonly MaskId[])[] = [];
      for (let n = 1; n <= 40; n++) {
        expect(r.night).toBe(n);
        all.push(r.masks);
        const played = night(r);
        expect(played.map((x) => x.masks)).toEqual(n === DAWN ? [[]] : [[], [], r.masks]);
        goOn(r, rng);
      }
      expect(all.map((m) => m.length)).toEqual(all.map((_, i) => (i + 1 === DAWN ? 0 : i + 1 >= 6 ? 2 : 1)));
      for (const m of all) expect(new Set(m).size).toBe(m.length);
      const row = all.flat();
      for (let i = 0; i + 7 <= row.length; i += 7) expect(new Set(row.slice(i, i + 7)).size, `seed ${seed}, from ${i}`).toBe(7);
    }
  });
  const pairs = MASKS.flatMap((a, i) => MASKS.slice(i + 1).map((b) => [a, b] as const));
  it.each(pairs)('%s and %s together: both hold, and all adds up', (a, b) => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = createRng(seed);
      const pick = <T>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!;
      const t = newTable([0, 2], { ...RULES, masks: seed % 2 ? [a, b] : [b, a] });
      const has = (id: MaskId): boolean => id === a || id === b;
      let [up, acts, fresh, was] = [0, 0, true, [0, 0]];
      while (t.seats.every(alive)) {
        expect(++acts, `seed ${seed}`).toBeLessThan(900);
        if (t.shells.length === 0) {
          deal(t, rng);
          const n = t.seats[0]!.items.length;
          if (has('fingers')) { steal(t, rng); expect(t.seats[0]!.items.length).toBe(Math.max(0, n - 1)); }
          t.own = pick([null, 'salt', 'honey', 'echo'] as const);
          loadGun(t, rng);
          up = beginner(t);
          expect(up).toBe(has('word') ? 2 : 0);
          expect(t.thunder).toBe(has('thunder'));
          fresh = true;
        }
        was = t.seats.map((s) => s.lamps);
        const me = t.seats.find((s) => s.slot === up)!;
        const can = me.items.filter((x) => !['glove', 'carbon'].includes(x.kind) && whyNot(t, up, x.kind, new Set()) === null);
        if (has('quiet') && !fresh) expect(can).toEqual([]);
        if (can.length > 0 && rng() < 0.6) {
          const thing = pick(can);
          const gives = me.items.find((x) => x !== thing)?.id;
          const did = use(t, up, thing.id, new Set(), rng, { kind: pick([L, B]), ...(gives === undefined ? {} : { gives }) });
          expect(did).not.toBeNull();
          fresh = false;
          if (did!.kind === 'tea') { eject(t, false); if (t.shells.length === 0) nextUp(t, up); }
        } else {
          const s = shoot(t, up, pick([0, 2]), rng);
          eject(t, true);
          if (!s.again) { up = nextUp(t, up); fresh = true; }
        }
        if (has('wind')) t.seats.forEach((s, i) => expect(s.lamps).toBeLessThanOrEqual(was[i]!));
        for (const s of t.seats) { expect(s.lamps).toBeGreaterThanOrEqual(0); expect(s.lamps).toBeLessThanOrEqual(s.max); expect(s.items.length).toBeLessThanOrEqual(FULL); }
      }
      expect(t.seats.filter(alive)).toHaveLength(1);
      expect([windy(t), ruled(t.rules, a), ruled(t.rules, b)]).toEqual([has('wind'), true, true]);
    }
  });
});

describe('what he goes for', () => {
  it('is what the player used most, in nights 3 to 5, of equal ones the first in the list', () => {
    const [r, rng] = [start(), createRng(2)];
    for (const k of ['saw', 'tea', 'tea', 'saw', 'coin'] as ItemKind[]) usedBy(r, k);
    const wants: (ItemKind | null)[] = [];
    for (let n = 1; n <= 9; n++) {
      wants.push(r.wants);
      for (const x of night(r)) expect(x.wants).toBe(r.wants);
      if (n === 3) usedBy(r, 'coin');
      if (n === 3) usedBy(r, 'coin');
      goOn(r, rng);
    }
    expect(wants).toEqual([null, null, 'tea', 'coin', 'coin', null, null, null, null]);
  });
  it('is nothing when nothing was used', () => {
    const [r, rng] = [start(), createRng(2)];
    for (let n = 1; n < 3; n++) { night(r); goOn(r, rng); }
    expect([r.night, r.wants]).toEqual([3, null]);
  });
  it('is one of his things at each load, not one more, and never one of the player\u2019s for that', () => {
    let mine = 0;
    for (let seed = 0; seed < 300; seed++) {
      const t = newTable([0, 2], { ...RULES, given: 1 + (seed % 5), wants: 'chalk' });
      const [me, him] = deal(t, createRng(seed));
      expect([me!.got.length, him!.got.length]).toEqual([1 + (seed % 5), 1 + (seed % 5)]);
      expect(him!.got.some((x) => x.kind === 'chalk')).toBe(true);
      expect(him!.got.filter((x) => x.kind === 'chalk').length).toBeLessThanOrEqual(2);
      mine += Number(me!.got.some((x) => x.kind === 'chalk'));
    }
    expect(mine).toBeLessThan(90);
  });
});

describe('dawn', () => {
  const dawn = (o: Partial<Run> = {}): Run => Object.assign(start(), { night: DAWN, masks: [], shadow: 3, pot: 1000 }, o);
  it('is one round with four lamps, no mask, all his memory, and doubles', () => {
    const r = dawn();
    expect([isDawn(r), rounds(r), rounds(start())]).toEqual([true, 1, 3]);
    for (let i = 0; i < 50; i++) expect(nextRound(r, createRng(i)).rules).toMatchObject({ lamps: 4, masks: [], wants: null, gold: true });
    for (const level of ['easy', 'normal', 'hard'] as const) expect(wayOf(level, DAWN)).toMatchObject({ keeps: 1, care: 1 });
    expect(endRound(r, roundCount(r, 2), { left: 0, saved: false })).toBe(true);
    expect([r.pot, r.won, r.night, r.seat]).toEqual([(1000 + 200 + 200) * 2, 1, DAWN, false]);
  });
  it('counts a lamp that is owed and one that was bought', () => {
    const lamps = (o: Partial<Run>): number[] => { const { rules, more } = nextRound(dawn(o), createRng(1)); const t = newTable([0, 2], rules); startRound(t, rules, more); return t.seats.map((s) => s.max); };
    expect([lamps({}), lamps({ debt: 1 }), lamps({ bought: { things: [], lamp: true } })]).toEqual([[4, 4], [3, 4], [5, 4]]);
  });
  it('and after it one sits in his seat, night after night', () => {
    const [r, rng] = [dawn(), createRng(3)];
    night(r);
    for (let n = 9; n < 19; n++) {
      goOn(r, rng);
      expect([r.night, r.round, r.seat, r.masks.length, rounds(r)]).toEqual([n, 1, true, 2, 3]);
      night(r);
    }
    expect(Number.isSafeInteger(r.pot)).toBe(true);
  });
});

describe('the shadow', () => {
  it('comes back with each round of the first night, stays, and is lost with the run', () => {
    const [r, rng] = [start(), createRng(1)];
    const pieces = [r.shadow];
    for (let i = 0; i < 6; i++) {
      nextRound(r, rng);
      const end = endRound(r, roundCount(r, 0), { left: 0, saved: false });
      pieces.push(r.shadow);
      if (end) goOn(r, rng);
    }
    expect(pieces).toEqual([0, 1, 2, 3, 3, 3, 3]);
    lose(r);
    expect([r.shadow, r.pot]).toEqual([0, 0]);
    const early = start();
    endRound(early, roundCount(early, 0), { left: 0, saved: false });
    expect(early.shadow).toBe(1);
    lose(early);
    expect(early.shadow).toBe(0);
  });
});

describe('the count with an own shell', () => {
  const COUNT = (n: number): number[] => (n % 2 ? [(n - 1) / 2, (n + 1) / 2] : [n / 2]);
  /** All rows there may be, each with how likely it is, that begin with what came out. An own shell is told by its looks. */
  function exact(n: number, own: Special, out: readonly (ShellKind | Special)[], told: number | null): number {
    let [all, live] = [0, 0];
    const lives = told === null ? COUNT(n) : [told];
    for (const l of lives) {
      const others: ShellKind[] = [...Array<ShellKind>(l).fill(L), ...Array<ShellKind>(n - l).fill(B)];
      // Orders of the others by which places are live.
      const rows: ShellKind[][] = [];
      const go = (row: ShellKind[], a: number, b: number): void => { if (a + b === 0) { rows.push(row); return; } if (a) go([...row, L], a - 1, b); if (b) go([...row, B], a, b - 1); };
      go([], l, others.length - l);
      for (const row of rows) for (let at = 0; at <= n; at++) {
        const whole = [...row.slice(0, at), own, ...row.slice(at)];
        if (!out.every((k, i) => whole[i] === k)) continue;
        const p = 1 / rows.length;
        all += p;
        if (countsAs(whole[out.length]!) === L) live += p;
      }
    }
    return live / all;
  }
  it.each([['fog', true], ['told', false]] as const)('is what somebody who sees which one it is would say: %s', (_, fog) => {
    let most = 0;
    for (let seed = 0; seed < 400; seed++) {
      const rng = createRng(seed);
      const own = (['salt', 'honey', 'echo'] as const)[seed % 3]!;
      const t = newTable([0, 2], { ...RULES, gold: false, masks: fog ? ['fog'] : [] });
      t.own = own;
      loadGun(t, rng);
      const n = t.told.live + t.told.blank;
      if (n > 6) continue;
      const m = new Memory(1, rng);
      m.newLoad(fog ? { all: n } : t.told);
      m.owns(COUNTS[own]);
      const out: (ShellKind | Special)[] = [];
      while (t.shells.length > 0) {
        const want = exact(n, own, out, fog ? null : t.told.live);
        most = Math.max(most, Math.abs(chance(m.mind) - want));
        const s = eject(t, true);
        m.out(s);
        out.push((s.sort as Special | null) ?? s.kind);
      }
    }
    expect(most).toBeLessThan(1e-9);
  });
  const own = (sort: Special, turned = false): Shell => ({ id: 1, kind: turned ? (COUNTS[sort] === L ? B : L) : COUNTS[sort], turned, spare: null, sort });
  it('stays whole when it is looked at, mixed, turned, or gone before a spare one comes', () => {
    const m = new Memory(1, createRng(1));
    const load = (): void => { m.newLoad({ live: 1, blank: 2 }); m.owns(L); };
    load();
    m.sees(1, own('salt'));
    expect([chance(m.mind), m.mind.salt]).toEqual([1, true]);
    m.out(own('salt'));
    expect([chance(m.mind), m.rest]).toEqual([1 / 3, { live: 1, blank: 2 }]);
    load();
    m.sees(2, own('salt'));
    expect(chance(m.mind)).toBeCloseTo(1 / 3);
    m.mixes();
    expect([chance(m.mind), m.rest]).toEqual([0.5, { live: 2, blank: 2 }]);
    load();
    m.turns();
    m.out(own('salt', true));
    expect([chance(m.mind), m.rest]).toEqual([1 / 3, { live: 1, blank: 2 }]);
    load();
    for (const x of [own('salt'), { kind: L, turned: false }]) m.out(x);
    m.adds(B);
    expect([chance(m.mind), m.rest]).toEqual([0, { live: 0, blank: 3 }]);
  });
  it('a shell whose looks were known before the coin is not taken for it', () => {
    const m = new Memory(1, createRng(1));
    const plain = (id: number, kind: ShellKind, turned = false): Shell => ({ id, kind, turned, spare: null, sort: null });
    m.newLoad({ all: 3 });
    m.owns(B); // an echo
    m.out(plain(1, B));
    m.sees(2, plain(3, B));
    m.out(plain(2, L));
    m.turns();
    m.sees(1, plain(3, L, true));
    m.out(plain(3, L, true));
    expect(chance(m.mind), 'only the echo is left').toBe(0);
  });
  it('a forgetful one may think it is still in there, and nothing breaks', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rng = createRng(seed);
      const t = newTable([0, 2], { ...RULES, masks: seed % 2 ? ['fog'] : [] });
      const minds = new Map([[0, new Memory(1, rng)], [2, new Memory(0.5, rng)]]);
      t.own = (['salt', 'honey', 'echo'] as const)[seed % 3]!;
      loadGun(t, rng);
      for (const m of minds.values()) { m.newLoad(seed % 2 ? { all: t.told.live + t.told.blank } : t.told); m.owns(COUNTS[t.own]); }
      while (t.shells.length > 0) {
        const kind = (['coin', 'shaker', 'spare', 'driver', 'magnifier', 'oil', 'dice'] as const)[Math.floor(rng() * 14)];
        const by = rng() < 0.5 ? 0 : 2;
        if (kind) {
          const seat = t.seats.find((s) => s.slot === by)!;
          seat.items = [{ id: ++t.made, kind }];
          seat.lamps = 3;
          const did = use(t, by, t.made, minds.get(by)!.ids, rng, { kind: rng() < 0.5 ? L : B }, settled(t.shells, minds.values()));
          if (did) learns(did, by, minds);
        } else { const s = eject(t, true); for (const m of minds.values()) m.out(s); }
        for (const m of minds.values()) {
          expect(chance(m.mind)).toBeGreaterThanOrEqual(0);
          expect(chance(m.mind)).toBeLessThanOrEqual(1);
          expect(m.mind.left).toBe(t.shells.length);
        }
        const { rest } = minds.get(0)!;
        if (rest) expect(rest.live + rest.blank, `seed ${seed}`).toBe(t.shells.length);
      }
      expect(takeable(t, 0, new Set())).toBeDefined();
    }
  });
});
