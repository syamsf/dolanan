import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import type { Dare } from '../../../src/games/shell/dares.ts';
import { TIMES, type ShellMatch, type ShellView } from '../../../src/games/shell/match.ts';
import { byItself } from '../../../src/games/shell/moves.ts';
import type { ItemKind, Look, ShellKind, Sort, Table } from '../../../src/games/shell/rules.ts';
import { choose, fx, key, night, phase, phone, player, run, see, turnOf, until, whole } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
type Setup = Parameters<typeof night>[0] & object;
const hidden = (m: ShellMatch): Table => (m as unknown as { table: Table }).table;
const set = (o: Setup): ShellMatch => night({ lamps: 4, load: [[L, B, L, B]], things: [[[], []]], ...o });
const free = (slot: 0 | 2 = 0) => (v: ShellView): boolean => v.phase.name === 'turn' && v.up === slot && !v.move && !v.taking && !v.asking;
const kinds = (m: ShellMatch, seat: 0 | 1 = 0): ItemKind[] => see(m).seats[seat]!.items.map((x) => x.kind);
const lampsOf = (m: ShellMatch): number[] => see(m).seats.map((s) => s.lamps);
/** The hand does what is asked of it. */
function hand(m: ShellMatch): () => void {
  let [part, t]: [string | null, number] = [null, 0];
  return () => {
    const { move } = see(m);
    if (move?.by !== 0) return;
    if (part !== move.part) [part, t] = [move.part, 0];
    m.input(0, { kind: 'reach', along: byItself(move.part, Math.max(0, (t += 1 / 120) - 0.7)) });
  };
}
const pick = (m: ShellMatch, kind: ItemKind): void => { choose(m, `item:${see(m).seats[0]!.items.find((x) => x.kind === kind)!.id}`); choose(m, 'use'); };
/** Fires and goes on until the shell is out. */
const fires = (m: ShellMatch, at: 0 | 2): GameEvent[] => { choose(m, `at:${at}`); return until(m, (v) => v.phase.name === 'pump' || v.phase.name === 'count', 20); };
const said = (all: { m: ShellMatch; until: (v: ShellView) => boolean }): string[] => { const s = new Set<string>(); until(all.m, all.until, 30, () => { s.add(see(all.m).say.key); const c = see(all.m).call; if (c) s.add(`!${c.key}`); }); return [...s]; };

describe('each shell, by either at either', () => {
  /** He shoots by himself: the first match in which he does it so. */
  function shot(sort: Sort, by: 0 | 2, at: 0 | 2, how: 'phone' | 'keys' = 'phone', o: Setup = {}): { m: ShellMatch; all: GameEvent[]; words: string[] } {
    for (let seed = 1; seed < 80; seed++) {
      const more = by === 0 ? [B, L, B, L] : at === 0 ? [L, L, L, B] : [B, B, B, L];
      const m = set({ seed, load: [[sort, ...more]], things: [[['tea', 'saw'], ['coin', 'chalk']]], seats: [{ lamps: 2 }, { lamps: 2 }], ...(by === 2 ? { run: { round: 3, masks: ['word'] } } : {}), ...o });
      const all: GameEvent[] = [];
      if (by === 0) {
        until(m, turnOf(0));
        if (how === 'phone') choose(m, `at:${at}`);
        else {
          while (see(m).focus !== `at:${at}`) key(m, 'right');
          key(m, 'act');
        }
      } else all.push(...until(m, (v) => v.phase.name === 'aim', 60));
      const words = new Set<string>();
      all.push(...until(m, (v) => v.phase.name === 'pump' || v.phase.name === 'count', 30, () => { const v = see(m); words.add(v.say.key); if (v.call) words.add(`!${v.call.key}`); }));
      const [e] = fx(all, 'shot');
      if (e!.by === by && e!.at === at && hidden(m).used === 0) return { m, all, words: [...words] };
    }
    throw new Error('he never did that');
  }
  const CASES = ([[0, 2], [0, 0], [2, 0], [2, 2]] as const).flatMap(([by, at]) => (['gold', 'salt', 'honey', 'echo'] as const).map((sort) => [sort, by, at] as const));
  it.each(CASES)('%s, slot %i at slot %i', (sort, by, at) => {
    for (const how of by === 0 ? (['phone', 'keys'] as const) : (['phone'] as const)) {
      const { m, all, words } = shot(sort, by, at, how);
      const kind = sort === 'gold' || sort === 'salt' ? L : B;
      expect(fx(all, 'shot')).toMatchObject([{ by, at, kind, sort, echoed: false, heavy: sort === 'gold' }]);
      expect(words).toContain(`!${sort}`);
      const has = (seat: 0 | 1): number => see(m).seats[seat]!.items.length;
      const [hit, not] = at === 0 ? [0, 1] as const : [1, 0] as const;
      const seat = see(m).seats[hit]!;
      const him = at === 2;
      if (sort === 'gold') expect([seat.lamps, has(0), has(1)]).toEqual([0, 2, 2]);
      if (sort === 'salt') {
        expect([seat.lamps, has(hit), has(not)]).toEqual([2, 1, 3]);
        const [e] = fx(all, 'salted');
        expect(e).toMatchObject({ from: at, to: at === 0 ? 2 : 0 });
        expect((e!.ids as number[]).every((id) => see(m).seats[not]!.items.some((x) => x.id === id))).toBe(true);
        expect(words).toContain(him ? 'saltHim' : 'saltYou');
      }
      if (sort === 'honey') {
        expect([seat.lamps, fx(all, 'honeyed')]).toEqual([3, [{ slot: at, lit: 1 }]]);
        expect(words).toContain(him ? 'honeyHim' : 'honeyYou');
      }
      const mine = (at === 0); // the next shell is the player's
      if (sort === 'echo') expect([see(m).echo, fx(all, 'echo'), words.includes('echoOn'), words.includes('echoLost'), lampsOf(m)]).toEqual([mine, [{ on: mine }], mine, !mine, [2, 2]]);
      else expect([see(m).echo, fx(all, 'echo')]).toEqual([false, []]);
    }
  });
  it('salt with nothing to take, honey with all lamps lit: they say so', () => {
    expect(shot('salt', 0, 2, 'phone', { things: [[[], []]] }).words).toContain('saltNone');
    expect(shot('honey', 0, 0, 'phone', { seats: [{ lamps: 4 }] }).words).toContain('honeyFull');
    const full = shot('salt', 0, 2, 'phone', { things: [[Array<ItemKind>(20).fill('tea'), ['coin']]] });
    expect([kinds(full.m).length, kinds(full.m, 1), full.words.includes('saltGone')]).toEqual([20, [], true]);
  });
  it('after an echo: twice, and it says so', () => {
    const twice = (sort: Look): ReturnType<typeof said> & { m?: ShellMatch } => {
      const m = set({ load: [['echo', sort, B, L, L]], things: [[['tea'], ['coin', 'chalk', 'saw']]], seats: [{ lamps: 2 }, { lamps: 4 }] });
      until(m, turnOf(0));
      fires(m, 0);
      until(m, free());
      choose(m, 'at:2');
      return Object.assign(said({ m, until: (v) => v.phase.name === 'pump' || v.phase.name === 'count' }), { m });
    };
    const live = twice(L);
    expect([lampsOf(live.m!)[1], live.includes('echoed'), see(live.m!).echo]).toEqual([2, true, false]);
    const gold = twice('gold');
    expect(lampsOf(gold.m!)[1]).toBe(0);
    const salt = twice('salt');
    expect([kinds(salt.m!).length, salt.includes('saltHim2')]).toEqual([3, true]);
    const blank = twice(B);
    expect([see(blank.m!).echo, blank.includes('echoLost'), blank.includes('echoed')]).toEqual([false, true, false]);
  });
  it('a good shot after an echo counts double points, also a blank at oneself, and says so', () => {
    for (const [sort, at] of [[L, 2], [B, 0]] as const) {
      const m = set({ load: [['echo', sort, B, L]], seats: [{ lamps: 4 }, { lamps: 4 }] });
      until(m, turnOf(0));
      fires(m, 0);
      until(m, free());
      choose(m, `at:${at}`);
      const words = said({ m, until: phase('count') });
      expect(see(m).count!.steps).toEqual([{ charm: 'echoBonus', times: 2 }]);
      expect([words.includes('echoed'), words.includes('echoLost')]).toEqual([true, false]);
    }
  });
  it('that it was twice can be read, also before honey, and then what it did', () => {
    for (const sort of ['honey', 'salt', 'gold'] as const) {
      const m = set({ load: [['echo', sort, B, L]], things: [[['tea'], ['coin', 'saw']]], seats: [{ lamps: 1 }, { lamps: 4 }] });
      until(m, turnOf(0));
      fires(m, 0);
      until(m, free());
      choose(m, sort === 'honey' ? 'at:0' : 'at:2');
      const said: Record<string, number> = {};
      until(m, (v) => v.phase.name === 'pump' || v.phase.name === 'count', 20, () => { const k = see(m).say.key; said[k] = (said[k] ?? 0) + 1 / 120; });
      expect(said.echoed, sort).toBeGreaterThan(0.9);
      expect(said[sort === 'honey' ? 'honeyYou2' : sort === 'salt' ? 'saltHim2' : 'lampsHim'], sort).toBeGreaterThan(0.6);
    }
  });
  it('gold at Dalang counts three times, and a turned one is only a blank', () => {
    const m = set({ load: [['gold', B, L, B]] });
    until(m, turnOf(0));
    fires(m, 2);
    expect(see(m).count!.steps).toEqual([{ charm: 'goldBonus', times: 3 }]);
    const n = set({ load: [['gold', B, L, B]], things: [[['coin'], []]] });
    until(n, turnOf(0));
    pick(n, 'coin');
    until(n, free(), 20, hand(n));
    const all = fires(n, 0);
    expect(fx(all, 'shot')).toMatchObject([{ kind: B, sort: null, heavy: false }]);
    expect(see(n).count!.steps).toEqual([]);
  });
  it('the last lamp with everything at once: the round ends once', () => {
    const m = set({ lamps: 3, load: [['echo', 'gold', B]], seats: [{}, { umbrella: false }] });
    until(m, turnOf(0));
    fires(m, 0);
    until(m, free());
    Object.assign(hidden(m), { sawn: true, thunder: true });
    const all = [...fires(m, 2), ...until(m, phase('stall'), 40)];
    expect([fx(all, 'won').length, fx(all, 'lamp').filter((e) => e.slot === 2)]).toEqual([1, [{ slot: 2, lamps: 0 }]]);
  });
  it('in the wind honey and the leech light nothing, and it says why', () => {
    const wind = { round: 3, masks: ['wind'], charms: [{ id: 'lintah', grown: 0 }] } as const;
    for (const [sort, at] of [['honey', 0], ['honey', 2], [L, 2]] as const) {
      const m = set({ load: [[sort, B, L, B]], run: { ...wind, charms: [...wind.charms] }, seats: [{ lamps: 2 }, { lamps: 3 }] });
      until(m, turnOf(0));
      choose(m, `at:${at}`);
      const heard: GameEvent[] = [];
      const words = new Set<string>();
      until(m, (v) => v.phase.name === 'pump' || v.phase.name === 'count', 30, (e) => { heard.push(...e); words.add(see(m).say.key); });
      expect([lampsOf(m), fx(heard, 'leech'), words.has('leech'), words.has('no_wind')]).toEqual([sort === L ? [2, 2] : [2, 3], [], false, sort === 'honey']);
    }
  });
  it('a leech gives two lamps for a live shot at him, after the lamps are told, up to five', () => {
    const leech = (lamps: number, sort: Look, at: 0 | 2 = 2) => {
      const m = set({ load: [[sort, B, L, B]], things: [[[], ['tea']]], run: { charms: [{ id: 'lintah', grown: 0 }] }, seats: [{ lamps }] });
      until(m, turnOf(0));
      const all = fires(m, at);
      return [lampsOf(m)[0], ...fx(all, 'leech').map((e) => e.lit), see(m).say.key];
    };
    expect([leech(2, L), leech(2, 'salt'), leech(4, L), leech(5, L).slice(0, 2)]).toEqual([[4, 2, 'leech2'], [4, 2, 'leech2'], [5, 1, 'leech'], [5, 'lampsHim']]);
    expect([leech(2, B), leech(3, L, 0)].map((x) => x[0])).toEqual([2, 2]);
  });
});

describe('a load', () => {
  it('shows gold and the own shell among the others, and the own one in fog too', () => {
    const row = (o: Setup) => { const m = set({ load: [['gold', 'honey', L, B, B]], ...o }); const words = said({ m, until: turnOf(0) }); return { v: see(m), words }; };
    const plain = row({});
    expect([...plain.v.shown].sort()).toEqual([B, B, 'gold', 'honey', L]);
    expect([plain.v.told, plain.words.includes('loadedGold'), plain.words.includes('ownIn')]).toEqual([{ live: 2, blank: 2 }, true, true]);
    const fog = row({ run: { round: 3, masks: ['fog'] } });
    expect([...fog.v.shown].sort()).toEqual(['hidden', 'hidden', 'hidden', 'hidden', 'honey']);
    expect([fog.v.told, fog.words.includes('fogLoaded'), fog.words.includes('ownIn')]).toEqual([{ all: 4 }, true, true]);
    expect(fog.words.join()).not.toMatch(/gold/i);
  });
  it('comes with gold from the second round on, and with one of the own shells', () => {
    const gold = (o: Parameters<typeof night>[0]): Look[] => { const m = night({ things: [[[], []]], ...o }); until(m, phase('drop')); return see(m).shown as Look[]; };
    for (let seed = 1; seed < 20; seed++) {
      expect(gold({ seed }).filter((k) => k === 'gold')).toHaveLength(0);
      expect(gold({ seed, run: { round: 2 } }).filter((k) => k === 'gold')).toHaveLength(1);
      expect(gold({ seed, run: { own: ['salt', 'salt'] } }).filter((k) => k === 'salt')).toHaveLength(1);
    }
  });
  it('the well gives four things more, at every load', () => {
    const m = night({ seed: 3, load: [[B, B], [L, B]], run: { charms: [{ id: 'sumur', grown: 0 }] } });
    const heard = until(m, turnOf(0));
    expect(see(m).dealt[0]!.ids.length - see(m).dealt[1]!.ids.length).toBe(4);
    expect(fx(heard, 'well')).toEqual([{ n: 4 }]);
    const then = until(m, (v) => v.load === 2 && v.phase.name === 'drop', 60, () => { if (free()(see(m))) choose(m, 'at:0'); });
    expect(see(m).dealt[0]!.ids.length - see(m).dealt[1]!.ids.length).toBe(4);
    expect(fx(then, 'well')).toHaveLength(1);
  });
  it('what was seen is known as what it is', () => {
    const m = set({ load: [['honey', B, L, B]], things: [[['magnifier'], []]] });
    until(m, turnOf(0));
    pick(m, 'magnifier');
    until(m, free(), 20, hand(m));
    expect([see(m).known, phone(m).known]).toEqual([[{ place: 1, kind: 'honey' }], [{ place: 1, kind: 'honey' }]]);
  });
  it('the row of seen shells ends with its round', () => {
    const m = set({ lamps: 1, load: [[L, B, B], [B, L]], things: [[['oil'], []], [[], []]], seats: [{ lamps: 2, max: 2 }] });
    until(m, turnOf(0));
    pick(m, 'oil');
    until(m, free(), 20, hand(m));
    expect(see(m).known).toHaveLength(3);
    choose(m, 'at:2');
    until(m, phase('won'), 30);
    expect([see(m).known, phone(m).known]).toEqual([[], undefined]);
    until(m, phase('stall'), 30);
    run(m, 0.7);
    choose(m, 'leave');
    const seen: number[] = [];
    until(m, turnOf(0), 40, () => { seen.push(see(m).known.length); });
    expect(Math.max(...seen)).toBe(0);
  });
});

describe('a dare', () => {
  const dared = (which: Dare, o: Setup = {}): ShellMatch => {
    const m = set({ load: [[B, L, B, L, B, L]], things: [[['tea', 'saw', 'coin'], ['tea']]], dares: [which, null], ...o });
    until(m, phase('dare'), 40);
    return m;
  };
  const answer = (m: ShellMatch, what: 'yes' | 'no'): GameEvent[] => { run(m, 0.65); choose(m, what); return until(m, free()); };
  it('is asked before the player\u2019s first turn, and waits', () => {
    const m = dared('self');
    expect(see(m)).toMatchObject({ dare: { which: 'self', taken: false }, call: { key: 'dare' }, say: { key: 'dare_self' }, up: 0 });
    expect(phone(m)).toMatchObject({ do: 'dare', dare: { which: 'self' }, say: { key: 'dare_self' } });
    run(m, 90);
    expect(see(m).phase.name).toBe('dare');
  });
  it.each([['yes', true], ['no', false]] as const)('%s, by phone and by keys', (what, taken) => {
    for (const how of ['phone', 'keys'] as const) {
      const m = dared('bare');
      run(m, 0.65);
      if (how === 'phone') choose(m, what);
      else {
        key(m, 'act');
        expect(see(m).phase.name, 'nothing was looked at').toBe('dare');
        while (see(m).focus !== what) key(m, 'right');
        key(m, 'act');
      }
      const all = run(m, 0.01);
      expect(fx(all, 'dare')).toEqual([{ which: 'bare', taken }]);
      until(m, free());
      expect([see(m).dare, phone(m).dare, see(m).say.key]).toEqual(taken ? [{ which: 'bare', taken: true }, { which: 'bare', taken: true }, 'dareOn'] : [null, undefined, 'yourTurn']);
      expect(kinds(m)).toHaveLength(3);
    }
  });
  it('takes no answer in the first moment, nor a second one, nor another word', () => {
    const m = dared('self');
    choose(m, 'yes');
    key(m, 'right'); key(m, 'act');
    for (const what of ['on', 'home', 'use', 'at:2', 'live']) choose(m, what);
    expect(see(m).phase.name).toBe('dare');
    run(m, 0.65);
    choose(m, 'no'); choose(m, 'yes');
    until(m, free());
    expect(see(m).dare).toBeNull();
  });
  it('comes after his first turn when he begins the load', () => {
    const m = set({ load: [[B, L, B, L, B, L]], things: [[['tea'], []]], run: { round: 3, masks: ['word'] }, dares: ['bare'] });
    const ups: string[] = [];
    until(m, phase('dare'), 60, () => { const v = see(m); if (v.phase.name === 'aim' && ups.at(-1) !== `${v.aim!.by}`) ups.push(`${v.aim!.by}`); });
    expect([...new Set(ups)]).toEqual(['2']);
    expect(see(m).up).toBe(0);
  });
  it('at oneself, kept: three times; it is over with that shot', () => {
    const m = dared('self');
    answer(m, 'yes');
    fires(m, 0);
    expect(see(m).count!.steps).toEqual([{ charm: 'dareBonus', times: 3 }]);
    expect(see(m).dare).toBeNull();
    expect(kinds(m)).toHaveLength(3);
  });
  it('at oneself, broken: he takes a thing first, then the shot is fired', () => {
    const m = dared('self');
    answer(m, 'yes');
    choose(m, 'at:2');
    const all = until(m, phase('aim'));
    const [backed] = fx(all, 'backed');
    expect([see(m).aim, see(m).dare, kinds(m).length, kinds(m, 1).length]).toEqual([{ by: 0, at: 2 }, null, 2, 2]);
    expect(see(m).seats[1]!.items.map((x) => x.id)).toContain(backed!.id);
  });
  it('without things, kept: each good shot counts twice, until the gun is empty', () => {
    const m = dared('bare', { load: [[B, B, B], [B, L]] });
    answer(m, 'yes');
    for (let i = 0; i < 3; i++) {
      fires(m, 0);
      expect(see(m).count!.steps).toEqual([{ charm: 'dareBonus', times: 2 }]);
      if (i < 2) until(m, free());
    }
    until(m, free(), 60);
    expect([see(m).load, see(m).dare]).toEqual([2, null]);
    fires(m, 0);
    expect(see(m).count!.steps).toEqual([]);
  });
  it('without things, broken: he takes one, then the hand goes on, unless it was that one', () => {
    const got = new Set<string>();
    for (let seed = 1; seed < 40 && got.size < 2; seed++) {
      const m = dared('bare', { seed, things: [[['saw', 'coin'], []]] });
      answer(m, 'yes');
      pick(m, 'saw');
      const all = until(m, (v) => v.move !== null || (free()(v) && v.dare === null && m.view.phones!.get(0)!.do === 'choose'), 10);
      expect([fx(all, 'backed').length, kinds(m).length, kinds(m, 1).length]).toEqual([1, 1, 1]);
      const took = kinds(m, 1)[0] === 'saw';
      expect(see(m).move !== null).toBe(!took);
      if (!took) { until(m, free(), 20, hand(m)); expect(see(m).sawn).toBe(true); } else expect(see(m)).toMatchObject({ up: 0, say: { key: 'yourTurn' } });
      got.add(took ? 'it' : 'other');
    }
    expect(got.size).toBe(2);
  });
  it('with a bag whose other thing he took, the turn goes on', () => {
    const got = new Set<boolean>();
    for (let seed = 1; seed < 40 && got.size < 2; seed++) {
      const m = dared('bare', { seed, things: [[['bag', 'tea'], []]] });
      answer(m, 'yes');
      pick(m, 'bag');
      choose(m, `gives:${see(m).seats[0]!.items.find((x) => x.kind === 'tea')!.id}`);
      until(m, (v) => free()(v) && phone(m).do === 'choose', 20, hand(m));
      expect([see(m).dare, kinds(m).length]).toEqual([null, 1]);
      got.add(kinds(m)[0] === 'tea');
    }
    expect(got.size).toBe(2);
  });
  it('with a firecracker under his cloth: one thing goes to him, one is burnt, and no more', () => {
    let seen = 0;
    for (let seed = 1; seed < 20; seed++) {
      const m = dared('bare', { seed, things: [[['saw', 'coin', 'tea'], []]], seats: [{}, { trap: 'cracker' }] });
      answer(m, 'yes');
      pick(m, 'saw');
      const all = until(m, (v) => free()(v) && phone(m).do === 'choose' && !v.seats[1]!.cloth || (free()(v) && phone(m).do === 'choose' && kinds(m, 1)[0] === 'saw'), 20, hand(m));
      if (fx(all, 'burst').length === 0) continue;
      seen++;
      expect([kinds(m).length, kinds(m, 1).length]).toEqual([1, 1]);
    }
    expect(seen).toBeGreaterThan(5);
  });
  it('with a glove: choosing costs nothing, taking does', () => {
    const m = dared('bare', { things: [[['glove', 'coin', 'tea'], ['magnifier']]] });
    answer(m, 'yes');
    pick(m, 'glove');
    run(m, 1);
    expect([see(m).dare, kinds(m).length]).toEqual([{ which: 'bare', taken: true }, 3]);
    choose(m, `take:${see(m).seats[1]!.items[0]!.id}`);
    until(m, (v) => v.dare === null, 5);
    until(m, (v) => free()(v) && phone(m).do === 'choose', 20, hand(m));
    expect(kinds(m).length + kinds(m, 1).length).toBeGreaterThanOrEqual(2);
  });
  it('is over with the load, and costs nothing', () => {
    const m = dared('self', { load: [[B], [B, L]], things: [[['tea', 'coin'], []], [[], []]] });
    answer(m, 'yes');
    pick(m, 'tea');
    const all = until(m, (v) => v.load === 2 && free()(v), 60, hand(m));
    expect([fx(all, 'backed'), see(m).dare, kinds(m)]).toEqual([[], null, ['coin']]);
  });
  it('in Haste: the clock waits for the answer, and the shot it fires is the one that was dared', () => {
    const m = dared('self', { run: { round: 3, masks: ['haste'] } });
    run(m, 40);
    answer(m, 'yes');
    expect(see(m).clock).toBeGreaterThan(TIMES.haste - 0.5);
    const all = until(m, (v) => v.phase.name === 'count', 40);
    expect([fx(all, 'backed'), see(m).count!.steps]).toEqual([[], [{ charm: 'dareBonus', times: 3 }]]);
  });
  it('waits when the phone is gone or the game is paused', () => {
    const m = dared('self');
    m.setController(0, 'ai');
    run(m, 5);
    m.input(0, { kind: 'choose', what: 'yes' });
    m.setController(0, 'human');
    m.setPaused(true);
    choose(m, 'yes');
    run(m, 5);
    m.setPaused(false);
    expect([see(m).phase.name, phone(m).do]).toEqual(['dare', 'dare']);
    answer(m, 'yes');
    expect(see(m).dare).toEqual({ which: 'self', taken: true });
  });
  it('is not for the normal match, nor in the first load, nor for who has nothing', () => {
    let later = 0;
    const plays = (m: ShellMatch): number[] => {
      const p = player(m, 0.5, 30);
      const loads: number[] = [];
      let [heard, round, first]: [GameEvent[], number, number] = [[], 0, 0];
      for (let i = 0; i < 90 * 30 && see(m).phase.name !== 'over'; i++) {
        p(heard);
        heard = m.step(1 / 30);
        const v = see(m);
        if (v.phase.name === 'round') [round, first] = [v.round, v.load + 1];
        if (v.phase.name === 'dare') loads.push(v.load - first);
        if (round && v.load - first >= 1) later++;
      }
      return loads;
    };
    for (let seed = 1; seed < 12; seed++) {
      expect(plays(night({ seed, things: [[[], []]] }))).toEqual([]);
      expect(plays(whole({ seed }))).toEqual([]);
      expect(plays(night({ seed })).every((n) => n >= 1)).toBe(true);
    }
    expect(later).toBeGreaterThan(250);
  });
});

describe('a bad bargain', () => {
  const tempted = (o: Setup = {}): ShellMatch => {
    const m = set({ lamps: 1, load: [[L, B]], tempt: 'gerhana', ...o });
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, phase('bargain'), 40);
    return m;
  };
  it('comes after a round that was won, and waits for an answer', () => {
    const m = tempted();
    expect(see(m)).toMatchObject({ bargain: { id: 'gerhana', taken: null }, call: { key: 'bargain' }, say: { key: 'bargainSay' }, stall: null });
    expect(phone(m)).toMatchObject({ do: 'bargain', bargain: { what: 'gerhana' } });
    choose(m, 'yes');
    run(m, 60);
    expect([see(m).phase.name, see(m).charms]).toEqual(['bargain', []]);
  });
  it('taken: it hangs there, and a lamp is gone from the next round on; not offered again', () => {
    const m = tempted();
    run(m, 0.65);
    choose(m, 'yes'); choose(m, 'no');
    expect(phone(m).do).toBe('watch');
    const all = until(m, phase('stall'), 10);
    expect([fx(all, 'bargain'), see(m).charms.map((c) => c.id)]).toEqual([[{ id: 'gerhana', taken: true }], ['gerhana']]);
    expect(phone(m).stall!.own).toEqual([{ what: 'gerhana', sell: 0, kept: true }]);
    run(m, 0.65);
    choose(m, 'own:0'); choose(m, 'sell');
    expect(see(m).charms).toHaveLength(1);
    choose(m, 'leave');
    until(m, turnOf(0), 40);
    choose(m, 'at:2');
    until(m, phase('stall'), 40, () => { expect(see(m).phase.name).not.toBe('bargain'); });
  });
  it('refused: nothing changes, and he puts it away', () => {
    const m = tempted();
    run(m, 0.65);
    while (see(m).focus !== 'no') key(m, 'left');
    key(m, 'act');
    const words = said({ m, until: phase('stall') });
    expect([words.includes('bargainLeft'), see(m).charms, see(m).bargain]).toEqual([true, [], null]);
  });
  it('costs the lamp', () => {
    const lamps = (debt: 0 | 1): number[] => { const m = night({ seed: 5, run: { debt } }); until(m, turnOf(0)); return see(m).seats.map((s) => s.max); };
    const [a, b] = [lamps(0), lamps(1)];
    expect([b[0], b[1]]).toEqual([a[0]! - 1, a[1]]);
  });
  it('is not offered after a boss', () => {
    const m = set({ lamps: 1, load: [[L, B]], tempt: 'gerhana', run: { round: 3, masks: ['thunder'] } });
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, phase('ask'), 40, () => { expect(see(m).phase.name).not.toBe('bargain'); });
  });
});

describe('secrets', () => {
  /** All that goes out of the match, up to the first shell that comes out. */
  function out(load: Look[], o: Setup = {}): string {
    const m = night({ lamps: 4, load: [load], things: [[['tea'], ['tea']]], seed: 4, ...o });
    const all: unknown[] = [];
    until(m, turnOf(0), 60, (e) => { all.push(e, m.view.scene, [...m.view.phones!]); });
    choose(m, 'at:0');
    until(m, (v) => v.phase.name === 'aim' && v.phase.t > 2, 10, (e) => { all.push(e, m.view.scene, [...m.view.phones!]); });
    return JSON.stringify(all);
  }
  it('where the gold and the own shell lie does not leave the match until they are fired', () => {
    expect(out([L, 'gold', B, B, 'salt'])).toBe(out(['gold', L, B, 'salt', B]));
    expect(out([B, 'gold', B, 'honey', L])).toBe(out([B, L, 'honey', B, 'gold']));
  });
  it('and in fog nothing says that there is a gold one', () => {
    const fog = { run: { round: 3, masks: ['fog'] } } as const;
    expect(out(['gold', L, B, B], fog)).toBe(out([L, L, B, B], fog));
  });
});
