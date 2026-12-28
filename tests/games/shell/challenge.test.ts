import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { pack } from '../../../src/core/online/wire.ts';
import type { Charm, CharmId } from '../../../src/games/shell/charms.ts';
import { TIMES, type ShellMatch, type ShellView } from '../../../src/games/shell/match.ts';
import { MASKS, type ItemKind, type ShellKind } from '../../../src/games/shell/rules.ts';
import { PHONE_KEYS, WORDS } from '../../../src/games/shell/words.ts';
import { buzzes, choose, fx, key, night, phase, phone, player, run, sawing, see, turnOf, until, whole } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
const hung = (...ids: CharmId[]): Charm[] => ids.map((id) => ({ id, grown: 0 }));
const NOTHING: [ItemKind[], ItemKind[]][] = [[[], []]];
/** One hit ends a round, and the player has the first shot. */
const quick = (o: Parameters<typeof night>[0] = {}): ShellMatch => night({ lamps: 1, load: [[L, B]], things: NOTHING, ...o });
/** Shoots Dalang, and goes on until `of`. */
function shoot(m: ShellMatch, of: (v: ShellView) => boolean, at = 'at:2'): GameEvent[] {
  until(m, turnOf(0));
  choose(m, at);
  return until(m, of, 30);
}
const uses = (m: ShellMatch, kind: ItemKind): void => {
  until(m, turnOf(0));
  choose(m, `item:${see(m).seats[0]!.items.find((x) => x.kind === kind)!.id}`);
  choose(m, 'use');
  key(m, 'act');
};
const SETTLED = 0.7;
const toStall = (o: Parameters<typeof night>[0] = {}): ShellMatch => { const m = quick(o); shoot(m, phase('stall')); run(m, SETTLED); return m; };
const toAsk = (o: Parameters<typeof night>[0] = {}): ShellMatch => { const m = quick({ run: { round: 3, masks: ['thunder'] }, ...o }); shoot(m, phase('ask')); run(m, SETTLED); return m; };
const overs = (all: readonly GameEvent[]): GameEvent[] => all.filter((e) => e.type === 'match');

describe('a night', () => {
  it('begins with its mask named, and nothing in the pot', () => {
    const m = night({ run: { masks: ['fog'] } });
    expect(see(m)).toMatchObject({ night: 1, round: 1, points: 0, charms: [], masks: { ids: ['fog'], on: false }, call: { key: 'nightCall', parts: { n: 1, r: 1 } }, say: { key: 'maskTonight', parts: { m: 'fog' } }, clock: null, stall: null, ask: null });
    expect(see(whole())).toMatchObject({ night: null, masks: null });
  });
  it('counts a shot that goes well, and no other', () => {
    const m = night({ lamps: 3, load: [[L, B, B, L]], things: NOTHING });
    shoot(m, phase('count'));
    expect(see(m)).toMatchObject({ points: 0, count: { base: 50, mul: 2, total: 100 } });
    until(m, turnOf(2));
    expect(see(m).points).toBe(100);
    const bad = night({ lamps: 3, load: [[B, L, B]], things: NOTHING });
    const all = shoot(bad, turnOf(2));
    expect([see(bad).points, fx(all, 'total')]).toEqual([0, []]);
  });
  it('gives 200 for a round and 100 a lamp, and then the stall opens', () => {
    const m = quick();
    const all = shoot(m, phase('stall'));
    expect(fx(all, 'total').map((d) => d.total)).toEqual([100, 400]);
    expect(see(m)).toMatchObject({ points: 400, round: 2, up: 0, stall: { fresh: 50, goods: { length: 6 } } });
    expect(phone(m)).toMatchObject({ do: 'stall', stall: { points: 400, own: [], fresh: 50 }, aims: [] });
  });
  it('puts the mask on for its last round, and takes it off', () => {
    const m = quick({ run: { round: 3, masks: ['quiet'] } });
    expect(see(m).masks).toEqual({ ids: ['quiet'], on: false });
    until(m, phase('mask'));
    expect(see(m)).toMatchObject({ masks: { ids: ['quiet'], on: true }, say: { key: 'putOn' }, call: { key: 'quiet' } });
    shoot(m, phase('ask'));
    expect(see(m).masks).toEqual({ ids: ['quiet'], on: false });
    const first = quick();
    let seen = false;
    until(first, turnOf(0), 60, () => { seen ||= phase('mask')(see(first)); });
    expect(seen).toBe(false);
  });
  it('that is won: home, or on', () => {
    const m = toAsk({ run: { round: 3, masks: ['thunder'], pot: 1000 } });
    expect(see(m)).toMatchObject({ points: 1400, ask: { night: 1, points: 1400 } });
    expect(phone(m)).toMatchObject({ do: 'ask', ask: { night: 1, points: 1400 } });
    choose(m, 'home');
    const all = run(m, 2);
    expect(overs(all)).toEqual([{ type: 'match', team: 0 }]);
    expect(m.view).toMatchObject({ winner: 0, best: [{ key: 'points', value: 1400 }, { key: 'night', value: 1 }], ending: { title: { key: 'homeTitle' }, lines: [{ key: 'keptPoints', parts: { n: 1400 } }, { key: 'nightsWon', parts: { n: 1 } }] } });
  });
  it('and the next one doubles, after a visit to the stall with a gift', () => {
    const m = toAsk();
    const { points } = see(m);
    choose(m, 'on');
    until(m, phase('stall'));
    expect(see(m)).toMatchObject({ night: 2, round: 1, points });
    expect(see(m).stall!.goods.filter((g) => g.price === 0)).toHaveLength(1);
    run(m, SETTLED);
    choose(m, 'leave');
    until(m, phase('round'));
    expect(see(m)).toMatchObject({ night: 2, round: 1, call: { key: 'nightCall', parts: { n: 2, r: 1 } } });
    const second = toAsk({ run: { night: 2, round: 3, masks: ['wind'], pot: 1000 } });
    expect(see(second).points).toBe((1000 + 100 + 300) * 2);
  });
  it('that is lost takes everything', () => {
    const m = quick({ run: { night: 2, round: 2, won: 1, pot: 5000 } });
    const all = shoot(m, phase('over'), 'at:0');
    expect(m.view).toMatchObject({ winner: 1, best: [{ key: 'points', value: 0 }, { key: 'night', value: 1 }], ending: { title: { key: 'loseMatch' }, lines: [{ key: 'lostPoints' }, { key: 'nightsWon', parts: { n: 1 } }] } });
    expect(see(m).points).toBe(0);
    expect(overs(all)).toHaveLength(1);
  });
  it('without a win has nothing to count', () => {
    const m = quick();
    shoot(m, phase('over'), 'at:0');
    expect(m.view.ending!.lines).toEqual([{ key: 'lostPoints' }]);
  });
});

describe('the stall', () => {
  const first = (m: ShellMatch, kind: string) => see(m).stall!.goods.find((g) => g.ware.kind === kind)!;
  it('sells by phone', () => {
    const m = toStall({ run: { pot: 5000 } });
    const { points } = see(m);
    const charm = first(m, 'charm');
    choose(m, `good:${charm.id}`);
    expect(see(m).focus).toBe(`good:${charm.id}`);
    choose(m, 'buy');
    choose(m, 'buy'); // two taps
    const all = run(m, 0.1);
    expect(fx(all, 'bought')).toMatchObject([{ id: charm.id, price: charm.price }]);
    expect(see(m)).toMatchObject({ points: points - charm.price, charms: [{ id: charm.ware.what }] });
    expect(first(m, 'charm').sold).toBe(true);
    for (const kind of ['item', 'lamp']) { choose(m, `good:${first(m, kind).id}`); choose(m, 'buy'); }
    const item = first(m, 'item').ware.what;
    expect(see(m).stall!.bought).toEqual({ things: [item], lamp: true });
    choose(m, 'leave');
    until(m, phase('round'));
    expect(see(m).seats).toMatchObject([{ lamps: 2, max: 2, items: [{ kind: item }] }, { lamps: 1, items: [] }]);
    expect(see(m).stall).toBeNull();
  });
  it('changes what is there, and moves and sells what one has', () => {
    const m = toStall({ run: { pot: 5000, charms: hung('kendang', 'gong') } });
    const ids = see(m).stall!.goods.map((g) => g.id);
    choose(m, 'fresh');
    expect(see(m).stall!.goods.map((g) => g.id)).not.toEqual(ids);
    expect(see(m).stall!.fresh).toBe(100);
    choose(m, 'own:1');
    choose(m, 'left');
    expect([see(m).charms.map((c) => c.id), see(m).focus]).toEqual([['gong', 'kendang'], 'own:0']);
    choose(m, 'left'); // over the end: nothing
    expect(see(m).charms.map((c) => c.id)).toEqual(['gong', 'kendang']);
    const { points } = see(m);
    choose(m, 'sell');
    expect(see(m)).toMatchObject({ points: points + 150, charms: [{ id: 'kendang' }], focus: null });
  });
  it('does all of it by keys', () => {
    const m = toStall({ run: { pot: 5000, charms: hung('kendang', 'gong') } });
    const tap = (...all: Parameters<typeof key>[1][]): void => { for (const k of all) { key(m, k); key(m, k, false); } };
    tap('right');
    expect(see(m).focus).toBe(`good:${see(m).stall!.goods[0]!.id}`);
    tap('act');
    expect(see(m).charms).toHaveLength(3);
    tap('tab');
    expect(see(m).focus).toBe('own:0');
    tap('act', 'right');
    expect(see(m).stall!.menu).toBe('right');
    tap('act');
    expect([see(m).charms.map((c) => c.id).slice(0, 2), see(m).focus]).toEqual([['gong', 'kendang'], 'own:1']);
    tap('back');
    expect([see(m).stall!.menu, see(m).focus]).toEqual([null, 'own:1']);
    tap('act', 'left', 'act'); // the one before the first is the last: sell
    expect(see(m).charms).toHaveLength(2);
    tap('tab', 'tab');
    const seen = new Set<string | null>();
    for (let i = 0; i < 12; i++) { seen.add(see(m).focus); tap('right'); }
    for (const what of ['fresh', 'leave', 'own:0', 'own:1', ...see(m).stall!.goods.map((g) => `good:${g.id}`)]) expect(seen).toContain(what);
    while (see(m).focus !== 'fresh') tap('right');
    tap('act');
    expect(see(m).stall!.fresh).toBe(100);
    while (see(m).focus !== 'leave') tap('right');
    tap('act');
    until(m, phase('round'));
  });
  it('says why something cannot be bought, and then does not sell it', () => {
    const m = toStall();
    const dear = see(m).stall!.goods.map((g) => ({ g, no: phone(m).stall!.goods.find((x) => x.id === g.id)!.no }));
    expect(dear.every(({ g, no }) => (g.price > 400) === (no === 'no_points'))).toBe(true);
    choose(m, `good:${first(m, 'lamp').id}`);
    choose(m, 'buy');
    expect(see(m).points).toBe(100);
    const was = see(m);
    choose(m, `good:${first(m, 'charm').id}`);
    choose(m, 'buy');
    expect(see(m)).toMatchObject({ points: 100, charms: [], say: { key: 'no_points' } });
    expect(see(m).stall!.goods.map((g) => g.sold)).toEqual(was.stall!.goods.map((g) => g.sold));
  });
  it('hears nothing that does not belong there, and nobody else does', () => {
    const m = toStall({ run: { pot: 5000 } });
    const was = pack([see(m).stall, see(m).points, see(m).charms]);
    for (const what of ['buy', 'sell', 'left', 'on', 'home', 'good:99999', 'own:3', 'at:2', 'use', 'take:1']) choose(m, what);
    run(m, 0.5);
    expect(pack([see(m).stall, see(m).points, see(m).charms])).toBe(was);
    expect(phase('stall')(see(m))).toBe(true);
    const turn = quick({ run: { charms: hung('gong') } });
    until(turn, turnOf(0));
    for (const what of ['buy', 'sell', 'leave', 'fresh', 'on', 'home', 'own:0']) choose(turn, what);
    run(turn, 0.5);
    expect([turnOf(0)(see(turn)), see(turn).charms.length]).toEqual([true, 1]);
  });
});

describe('the masks', () => {
  const boss = (mask: (typeof MASKS)[number], o: Parameters<typeof night>[0] = {}): ShellMatch => night({ things: NOTHING, lamps: 4, ...o, run: { round: 3, masks: [mask], ...o.run } });
  it.each(MASKS)('%s: a whole round is played, with words for everything', (mask) => {
    for (const seed of [1, 2, 3]) {
      const m = night({ seed, run: { round: 3, masks: [mask] } });
      const act = player(m, 0.5, 30);
      let heard: GameEvent[] = [];
      for (let i = 0; i < 30 * 900 && !['ask', 'over'].includes(see(m).phase.name); i++) {
        act(heard);
        heard = m.step(1 / 30);
        const { say, call } = see(m);
        for (const s of [say, call]) if (s) expect(WORDS).toHaveProperty(s.key);
      }
      expect(['ask', 'over']).toContain(see(m).phase.name);
    }
  }, 30_000);
  it('fog: only how many there are is told', () => {
    const m = boss('fog', { load: [[L, B, L]] });
    until(m, phase('drop'));
    expect(see(m)).toMatchObject({ told: { all: 3 }, shown: ['hidden', 'hidden', 'hidden'], rest: null, say: { key: 'fogLoaded', parts: { n: 3 } } });
  });
  it('fog: nothing that goes out tells how many are live', () => {
    const look = (load: ShellKind[]): string[] => {
      const m = boss('fog', { load: [load], level: 'easy' });
      const all: string[] = [];
      const note = (e: GameEvent[]): void => { all.push(pack([m.view, [...m.view.phones!], e])); };
      until(m, turnOf(0), 60, note);
      choose(m, 'at:2');
      while (see(m).phase.name === 'aim') { note([]); m.step(1 / 120); }
      return all;
    };
    const at = look([L, B, L]);
    expect(at.length).toBeGreaterThan(1000);
    expect(look([B, L, B])).toEqual(at);
  });
  it('wind: no lamp can be lit', () => {
    const m = boss('wind', { load: [[B, L]], things: [[['matches'], []]] });
    until(m, turnOf(0));
    expect(phone(m).items).toMatchObject([{ kind: 'matches', no: 'no_wind' }]);
  });
  it('long fingers: he takes one after each hand-out', () => {
    const m = boss('fingers', { load: [[L, B]], things: [[['saw', 'tea'], []]] });
    const all = until(m, phase('drop'));
    expect(fx(all, 'steal')).toMatchObject([{ kept: true }]);
    expect(see(m).seats.map((s) => s.items.length)).toEqual([1, 1]);
    const none = boss('fingers', { load: [[L, B]] });
    expect(fx(until(none, phase('drop')), 'steal')).toEqual([]);
  });
  it('thunder: the first live shell takes two', () => {
    const m = boss('thunder', { load: [[L, L, B]] });
    const all = shoot(m, phase('pump'));
    expect(see(m).seats[1]!.lamps).toBe(2);
    expect(fx(all, 'shot')).toMatchObject([{ heavy: true }]);
  });
  it('first word: he begins', () => {
    const m = boss('word', { load: [[L, B]] });
    until(m, (v) => v.phase.name === 'turn');
    expect(see(m).up).toBe(2);
  });
  it('quiet: one thing a turn', () => {
    const m = boss('quiet', { load: [[B, L]], things: [[['magnifier', 'saw'], []]] });
    uses(m, 'magnifier');
    until(m, turnOf(0));
    key(m, 'act', false);
    expect(phone(m).items).toMatchObject([{ kind: 'saw', no: 'no_quiet' }]);
  });
  describe('haste', () => {
    it('after 20 s the gun goes off at the player', () => {
      const m = boss('haste', { load: [[L, B]] });
      until(m, turnOf(0));
      expect(see(m).clock).toBeCloseTo(20, 1);
      const all = run(m, 19.9);
      expect([see(m).phase.name, fx(all, 'clock').map((d) => d.left)]).toEqual(['turn', [5, 4, 3, 2, 1]]);
      expect(phone(m).clock).toBe(1);
      run(m, 0.2);
      expect(see(m)).toMatchObject({ phase: { name: 'aim' }, aim: { by: 0, at: 0 }, say: { key: 'timeUp' }, clock: null });
      until(m, phase('pump'));
      expect(see(m)).toMatchObject({ points: 0, seats: [{ lamps: 3 }, { lamps: 4 }] });
    });
    it('stands still while a movement gets on, not while a thing is only held, and puts it back at the end', () => {
      const m = boss('haste', { load: [[B, L]], things: [[['saw'], []]] });
      until(m, turnOf(0));
      choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
      choose(m, 'use');
      const from = see(m).clock!;
      for (let i = 0; i < 6; i++) { m.input(0, { kind: 'reach', along: i % 2 ? -1 : 1 }); run(m, 0.25); }
      const moving = see(m).clock!;
      expect(from - moving).toBeLessThan(0.7);
      run(m, 5);
      expect(moving - see(m).clock!).toBeGreaterThan(4);
      const all = run(m, 16);
      expect(fx(all, 'back')).toHaveLength(1);
      expect(see(m).seats[0]!.items).toHaveLength(1);
      expect(fx(all, 'use')).toEqual([]);
      expect(see(m).aim ?? { by: 0, at: 0 }).toEqual({ by: 0, at: 0 });
    });
    it('begins anew with each turn, and is not there for him', () => {
      const m = boss('haste', { load: [[B, B, L, B]] });
      until(m, turnOf(0));
      run(m, 10);
      shoot(m, (v) => v.phase.name === 'pump', 'at:0');
      expect(see(m).clock).toBeNull();
      until(m, turnOf(0));
      expect(see(m).clock).toBeGreaterThan(19.9);
      shoot(m, turnOf(2));
      expect(see(m).clock).toBeNull();
    });
  });
});

describe('alone in a run', () => {
  it('is asked after 45 s, and then nobody plays for them', () => {
    const m = night({ load: [[L, B]], things: NOTHING, lamps: 3 });
    until(m, turnOf(0));
    const all = run(m, TIMES.ask + 0.1);
    expect([see(m).say.key, buzzes(all)]).toEqual(['still', ['0 bang']]);
    run(m, 600, 30);
    expect(turnOf(0)(see(m))).toBe(true);
  });
  it.each<[string, () => ShellMatch]>([
    ['in a turn', () => { const m = quick(); until(m, turnOf(0)); return m; }],
    ['with a thing in the hand', () => { const m = quick({ things: [[['saw'], []]] }); until(m, turnOf(0)); choose(m, `item:${see(m).seats[0]!.items[0]!.id}`); choose(m, 'use'); run(m, 0.5); return m; }],
    ['at the stall', () => toStall()],
    ['at the question', () => toAsk()],
    ['while he plays', () => { const m = night({ lamps: 4, load: [[B, L, B, B]], things: NOTHING }); shoot(m, turnOf(2)); return m; }],
  ])('leaves %s: everything stands still until they are back', (_, at) => {
    const m = at();
    const all = (): string => { const { t, say, call, ...v } = see(m); return pack(v); };
    m.setController(0, 'ai');
    const was = all();
    expect(run(m, 120, 30)).toEqual([]);
    expect(all()).toBe(was);
    expect(see(m).say.key).toBe('away');
    expect(m.view.atServeBoundary).toBe(true);
    m.setController(0, 'human');
    run(m, 0.5);
    expect(see(m).say.key).not.toBe('away');
    expect(see(m).human).toBe(true);
  });
  it('is played for as before in the normal match', () => {
    const m = whole({ round: 2, lamps: 4, load: [[B, L, L, B]], things: NOTHING });
    until(m, turnOf(0));
    m.setController(0, 'ai');
    until(m, phase('aim'), 10);
  });
});

describe('charms that change the rules', () => {
  it('the umbrella keeps the last lamp lit', () => {
    const m = quick({ load: [[L, B, L]], run: { charms: hung('payung') } });
    const all = shoot(m, turnOf(2), 'at:0');
    expect(fx(all, 'saved')).toEqual([{ slot: 0 }]);
    expect(see(m).seats[0]!.lamps).toBe(1);
    expect(fx(all, 'lamp')).toEqual([]);
  });
  it.each([['a sawn shot', { things: [[['saw'], []]] as [ItemKind[], ItemKind[]][] }, 'uses the saw'], ['thunder', { run: { round: 3, masks: ['thunder'] } }, '']] as const)('the umbrella keeps the last lamp lit even before %s, that takes two', (_, o, saw) => {
    const m = night({ lamps: 1, load: [[L, B, L]], things: NOTHING, ...o, run: { pot: 5000, charms: hung('payung'), ...('run' in o ? o.run : {}) } } as Parameters<typeof night>[0]);
    if (saw) {
      until(m, turnOf(0));
      sawing(m, 9);
    }
    const all = shoot(m, (v) => turnOf(2)(v) || v.phase.name === 'over', 'at:0');
    expect(fx(all, 'saved')).toEqual([{ slot: 0 }]);
    expect(fx(all, 'shot')[0]).toMatchObject({ heavy: true });
    expect(see(m)).toMatchObject({ phase: { name: 'turn' }, points: 5000 });
    expect(see(m).seats[0]!.lamps).toBe(1);
  });
  it('the umbrella says so when one of two lamps goes out all the same', () => {
    const m = night({ lamps: 3, load: [[L, B, L]], things: NOTHING, run: { round: 3, masks: ['thunder'], charms: hung('payung') } });
    shoot(m, (v) => v.phase.name === 'shot' && v.phase.t > 0.5, 'at:0');
    expect(see(m).seats[0]!.lamps).toBe(2);
    expect(see(m).say).toEqual({ key: 'umbrellaOne', parts: { n: 2 } });
  });
  it('the lighter lights two', () => {
    const m = night({ lamps: 4, load: [[L, L, L, B]], things: [[['matches'], []]], run: { charms: hung('korek') } });
    shoot(m, turnOf(2), 'at:0'); // 3 lamps; he shoots too
    until(m, turnOf(0));
    const { lamps } = see(m).seats[0]!;
    const all = (uses(m, 'matches'), until(m, (v) => v.used !== null));
    expect(fx(all, 'use')).toMatchObject([{ kind: 'matches', lamps: Math.min(2, 4 - lamps) }]);
  });
  it('the basket: one more thing at each load', () => {
    const m = night({ seed: 3, run: { charms: hung('keranjang') } });
    until(m, phase('deal'));
    const [mine, his] = see(m).dealt.map((d) => d.ids.length);
    expect(mine).toBe(his! + 1);
  });
  it.each([[L, 1], [B, 0]] as const)('the last sip: a %s shell that is tipped out counts %i times', (kind, times) => {
    const m = night({ lamps: 3, load: [[kind, L, B]], things: [[['tea'], []]], run: { charms: hung('sisa', 'kentongan') } });
    until(m, turnOf(0));
    uses(m, 'tea');
    const all = until(m, (v) => v.spent === 1 && v.phase.name === 'turn' && !v.move, 30);
    key(m, 'act', false);
    expect(fx(all, 'total')).toHaveLength(times);
    expect(see(m)).toMatchObject({ up: 0, points: kind === L ? 50 * (2 + 2) : 0, inGun: 2 });
  });
});

it('shows on Easy what a shot would count, and never else', () => {
  for (const level of ['easy', 'normal', 'hard'] as const) {
    const m = night({ level, lamps: 3, load: [[L, B, B]], things: NOTHING });
    expect(see(m).odds).toBeNull();
    until(m, turnOf(0));
    expect(see(m).odds).toEqual(level === 'easy' ? { self: 2, other: 3 } : null);
  }
  const m = whole({ level: 'easy' });
  until(m, turnOf(0));
  expect(see(m).odds).toBeNull();
});

describe('a run of nights', () => {
  /** Whatever fits, every half a second. */
  const plays = (seed: number, fps: number, sec: number, each: (m: ShellMatch, e: GameEvent[]) => void = () => {}): ShellMatch => {
    const m = night({ seed, level: 'easy', lamps: 4, run: { round: 3, pot: 2000, charms: hung('payung', 'kendang') } });
    for (let i = 0; i < sec * fps && see(m).phase.name !== 'over'; i++) {
      if (i % (fps / 2) === 0) {
        const half = i / (fps / 2);
        const p = phone(m);
        if (p.do === 'take') choose(m, `take:${p.others![0]!.id}`);
        if (p.do === 'choose') choose(m, half % 4 === 3 ? 'at:2' : half % 2 ? 'use' : `item:${p.items.filter((x) => !x.no).at(-1)?.id ?? 0}`);
        if (p.do === 'move') choose(m, 'touch');
        if (p.do === 'stall') choose(m, half % 5 === 4 ? 'leave' : half % 2 ? 'buy' : `good:${p.stall!.goods[half % 3]!.id}`);
        if (p.do === 'ask') choose(m, 'on');
        m.input(0, { kind: 'reach', along: [1, -1, 0.2, -0.8][half % 4]! });
      }
      each(m, m.step(1 / fps));
    }
    return m;
  };
  it('is the same at 30, 60 and 144 frames a second', () => {
    const at = (seed: number, fps: number): string => {
      const all: string[] = [];
      const m = plays(seed, fps, 300, (_, e) => { all.push(...e.map(pack)); });
      return pack([all, see(m).night, see(m).seats, see(m).points, see(m).charms, see(m).phase.name]);
    };
    let far = 0;
    for (const seed of [2, 5, 8]) {
      const at60 = at(seed, 60);
      expect(at(seed, 30)).toBe(at60);
      expect(at(seed, 144)).toBe(at60);
      far = Math.max(far, JSON.parse(at60)[1] as number);
    }
    expect(far, 'one of them came to the second night').toBeGreaterThan(1);
  }, 60_000);
  it('ends once, with words for everything on both screens', () => {
    for (const seed of [1, 2, 3]) {
      const m = night({ seed, level: 'easy' });
      const act = player(m, 0.4, 30);
      const ends: GameEvent[] = [];
      let heard: GameEvent[] = [];
      for (let i = 0; i < 30 * 3600 && see(m).phase.name !== 'over'; i++) {
        act(heard);
        heard = m.step(1 / 30);
        ends.push(...overs(heard));
        const p = phone(m);
        const goods = p.stall ? [...p.stall.goods.flatMap((g) => [g.what === 'lamp' ? 'lampGood' : g.what, ...(g.no ? [g.no] : [])]), ...p.stall.own.map((c) => c.what)] : [];
        for (const k of [p.say!.key, ...goods, ...p.items.flatMap((x) => (x.no ? [x.no] : []))]) expect(PHONE_KEYS).toContain(k);
        const { say, call } = see(m);
        for (const s of [say, call]) if (s) expect(WORDS).toHaveProperty(s.key);
      }
      for (let i = 0; i < 90; i++) ends.push(...overs(m.step(1 / 30)));
      expect(ends).toHaveLength(1);
      expect(Object.keys(m.view.ending!)).toEqual(['title', 'lines']);
    }
  }, 60_000);
  it('tells nobody the order', () => {
    const look = (load: ShellKind[]): string[] => {
      const m = night({ lamps: 4, load: [load], things: NOTHING, level: 'easy', run: { charms: hung('sisa', 'payon') } });
      const all: string[] = [];
      const note = (e: GameEvent[]): void => { all.push(pack([m.view, [...m.view.phones!], e])); };
      until(m, turnOf(0), 60, note);
      choose(m, 'at:2');
      while (see(m).phase.name === 'aim') { note([]); m.step(1 / 120); }
      return all;
    };
    const at = look([L, B, L, B, B]);
    expect(at.length).toBeGreaterThan(1000);
    expect(look([B, B, B, L, L])).toEqual(at);
  });
  it('no movement fires', () => {
    const m = night({ lamps: 4, load: [[L, B]], things: [[['saw'], []]] });
    until(m, turnOf(0));
    for (let i = 0; i < 100; i++) { m.input(0, { kind: 'reach', along: i % 2 ? 1 : -1 }); run(m, 0.1); }
    expect(phase('turn')(see(m))).toBe(true);
  });
});
it('calls out that the stall is open, and then leaves the goods to be seen', () => {
  const m = toStall();
  expect(see(m).call).toEqual({ key: 'stallCall' });
  run(m, TIMES.round + 0.1);
  expect(see(m)).toMatchObject({ phase: { name: 'stall' }, call: null });
});

describe('a second tap that was meant for the screen before', () => {
  const counted = (o: Parameters<typeof night>[0]): ShellMatch => { const m = quick(o); shoot(m, (v) => v.phase.name === 'count' && v.aim === null, 'at:2'); return m; };
  it('neither ends the run nor leaves the stall', () => {
    const boss = counted({ run: { round: 3, masks: ['thunder'], pot: 5000 } });
    choose(boss, 'skip');
    expect(see(boss).phase.name).toBe('ask');
    run(boss, 0.2);
    choose(boss, 'home');
    expect(see(boss).phase.name).toBe('ask');
    run(boss, 0.5);
    choose(boss, 'on');
    expect(see(boss).phase.name).toBe('stall');
    run(boss, 0.2);
    choose(boss, 'leave');
    expect(see(boss).phase.name, 'the free charm is still there').toBe('stall');
    run(boss, 0.5);
    choose(boss, 'leave');
    expect(see(boss).phase.name).toBe('round');
  });
  it('does not pay for other things twice, by phone or by key', () => {
    const m = toStall({ run: { pot: 5000 } });
    const { points } = see(m);
    const cost = see(m).stall!.fresh;
    choose(m, 'fresh');
    run(m, 0.2);
    choose(m, 'fresh');
    expect(see(m).points).toBe(points - cost);
    run(m, 0.6);
    choose(m, 'fresh');
    expect(see(m).points, 'later it is meant').toBe(points - cost - 2 * cost);
  });
});
it('knows all along what would be kept of a run that is left: the nights, and no points', () => {
  const m = night({ run: { won: 4, night: 5, pot: 9000 } });
  expect(m.view.best).toEqual([{ key: 'points', value: 0 }, { key: 'night', value: 4 }]);
  expect(whole().view).not.toHaveProperty('best');
});
