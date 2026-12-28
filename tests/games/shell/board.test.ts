import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Difficulty, GameEvent } from '../../../src/core/game.ts';
import type { View } from '../../../src/core/follow.ts';
import type { Lang } from '../../../src/core/lang.ts';
import { number, tell } from '../../../src/core/lang.ts';
import { createShellBoard } from '../../../src/games/shell/board.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { TOLD, type Kept } from '../../../src/games/shell/first.ts';
import type { Charm, CharmId } from '../../../src/games/shell/charms.ts';
import { FULL, ITEMS, type ItemKind, type ShellKind } from '../../../src/games/shell/rules.ts';
import { countAt, countRound, countSec } from '../../../src/games/shell/score.ts';
import { WORDS } from '../../../src/games/shell/words.ts';
import { page, type Box } from './page.ts';
import { all, both, does, table, two } from './pair.ts';
import { byItself, type Part } from '../../../src/games/shell/moves.ts';
import { choose, key, make, night, phase, player, run, see, turnOf, until, whole } from './play.ts';

beforeEach(page);
afterEach(() => vi.unstubAllGlobals());

const PHONE = new Map([[0, 'Someone'], [2, 'Computer']]);
const KEYS = new Map([[0, 'Keys: Space'], [2, 'Computer']]);
const ALL = JSON.stringify({ met: ITEMS, used: ITEMS, told: TOLD });
/** `seen`: what the browser keeps of the first times. By default nothing is new. */
function start(lang: Lang = 'en', keep: (l: Lang) => void = () => {}, seen: Kept = { get: () => ALL, set: () => {} }) {
  let now = lang;
  const board = createShellBoard({ lang: () => now, keep: (l) => { now = l; keep(l); }, seen });
  const root = board.root as unknown as Box;
  return { root, from: (view: View): void => board.from!(view), show: (v: ShellView, names = PHONE): void => board.update(v, names), read: (cls: string) => root.read(`shell-${cls}`), other: () => root.all('shell-lang')[0]!.click(), button: root.all('shell-lang')[0]! };
}
/** Someone shoots Dalang with a shell of which everybody knew that it might be a blank: it counts 250. */
function counting(): ShellMatch {
  const m = make({ load: [['live', 'blank', 'blank']] });
  until(m, turnOf(0));
  choose(m, 'at:2');
  until(m, phase('count'));
  return m;
}

describe('what can be read', () => {
  it.each(['en', 'id'] as const)('says what the match says, all the time, in %s', (lang) => {
    const [b, m] = [start(lang), make({ a: 'ai', seed: 2 })];
    const said = new Set<string>();
    for (let i = 0; i < 60 * 60; i++) {
      m.step(1 / 60);
      const v = see(m);
      b.show(v);
      expect(b.read('note')).toBe(tell(WORDS, v.say, lang));
      said.add(v.say.key);
    }
    expect(said.size).toBeGreaterThan(9);
  });

  it.each([['en', 'One hit left'], ['id', 'Sisa satu tembakan']] as const)('says as long as it lasts that whoever has no lamp left is still in it, in %s', (lang, text) => {
    const [b, m] = [start(lang), whole({ special: true, lamps: 1, load: [['live', 'blank', 'blank', 'blank']], things: [[[], []]] })];
    until(m, turnOf(0));
    b.show(see(m));
    expect(b.root.all('shell-dark').map((x) => x.hidden)).toEqual([true, true]);
    choose(m, 'at:0');
    until(m, (v) => v.phase.name === 'turn' && v.up === 2);
    b.show(see(m));
    expect(b.root.all('shell-dark').map((x) => [x.hidden, x.textContent])).toEqual([[false, text], [true, '']]);
  });

  it('calls out what was fired, and who has won, but not over the count', () => {
    const [b, m] = [start(), make({ load: [['live', 'blank', 'blank']] })];
    until(m, turnOf(0));
    b.show(see(m));
    expect(b.read('call')).toBeNull();
    choose(m, 'at:2');
    until(m, phase('shot'));
    b.show(see(m));
    expect(b.read('call')).toBe('Live!');
    expect(b.root.all('shell-call')[0]!.classList.contains('good')).toBe(true);
    until(m, phase('count'));
    b.show(see(m));
    expect(b.read('call')).toBeNull();
  });

  it('counts as the match does: what is being added, both numbers, and then what it is worth', () => {
    const [b, m] = [start(), counting()];
    const seen = new Set<string>();
    for (; see(m).phase.name === 'count'; m.step(1 / 120)) {
      const v = see(m);
      b.show(v);
      const { points, mul, total, done } = countAt(v.count!, v.phase.t);
      if (total === null) expect([b.read('pts'), b.read('mul')]).toEqual([String(points), String(mul)]);
      else expect(b.read('total')).toBe(String(total));
      expect(b.read(total === null ? 'total' : 'sum')).toBeNull();
      seen.add(`${done} ${b.read('chip')}`);
    }
    expect([...seen]).toEqual(['0 Shot', '1 Kentongan+2', '1 null']);
    b.show(see(m));
    expect(b.read('count')).toBeNull();
    expect(b.read('pot')).toBe('Points250');
  });

  it('shows the lamps of both, and what is in the gun, with shapes and not only colours', () => {
    const [b, m] = [start(), make({ load: [['live', 'blank', 'live', 'blank', 'blank']] })];
    b.show(see(m));
    expect(b.read('told'), 'not before they lie there').toBeNull();
    until(m, phase('drop'));
    b.show(see(m));
    const lamps = (): number[][] => b.root.all('shell-lamps').map((r) => [r.children.filter((i) => i.classList.contains('lit')).length, r.children.length]);
    expect(lamps()).toEqual([[3, 3], [3, 3]]);
    expect(b.root.all('shell-name').map((n) => n.textContent)).toEqual(['You', 'Dalang']);
    expect(b.read('told')).toBe('2 live, 3 blank');
    const load = b.root.all('shell-load')[0]!;
    expect([load.all('live').length, load.all('blank').length]).toEqual([2, 3]);
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, phase('pump'));
    b.show(see(m));
    expect(lamps()).toEqual([[3, 3], [2, 3]]);
  });

  it('shows what is chosen, what it does, and how far the trigger is', () => {
    const [b, m] = [start(), make()];
    until(m, turnOf(0));
    b.show(see(m), KEYS);
    expect(b.read('does')).toBe(WORDS.keys[0]);
    b.show(see(m), PHONE);
    expect(b.read('focus'), 'the phone shows its own').toBeNull();
    key(m, 'right');
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe('Saw');
    expect(b.read('does')).toBe(WORDS.saw_[0]);
    expect(b.read('how')).toBe('Space: pick it up');
    b.show(see(m), PHONE);
    expect(b.read('how'), 'nothing about keys for a phone').toBeNull();
    key(m, 'right');
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe('Dalang');
    expect(b.read('how')).toBe('Hold Space: shoot');
    key(m, 'right');
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe('Yourself');
    expect(b.read('does')).toBe('a blank: go on');
    const bar = b.root.all('shell-bar')[0]!;
    expect(bar.css['--k']).toBe('0.00');
    key(m, 'act');
    run(m, 0.3);
    b.show(see(m), KEYS);
    expect(Number(bar.css['--k'])).toBeCloseTo(0.5, 1);
  });

  it('shows what the hand is to do, and how far it is', () => {
    const [b, m] = [start(), make()];
    until(m, turnOf(0));
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    run(m, 0.1);
    b.show(see(m), PHONE);
    expect(b.read('what')).toBe('Saw back and forth');
    b.show(see(m), KEYS);
    expect(b.read('how')).toBe('Hold or tap Space');
    choose(m, 'touch');
    b.show(see(m), PHONE);
    expect(b.read('what')).toBe('Slide back and forth');
  });

  it('tells a player at the keyboard to pump, not to pull a phone', () => {
    const [b, m] = [start(), make({ load: [['blank', 'live', 'live']] })];
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, (v) => v.move?.job === 'pump');
    b.show(see(m), PHONE);
    expect(b.read('what')).toBe(WORDS.do_pump[0]);
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe(WORDS.pumpNow[0]);
    expect(b.read('how')).toBe('Hold or tap Space');
  });
});

describe('the other language', () => {
  it('is one click away, is kept, and the button does not hold on to the keys', () => {
    const kept: Lang[] = [];
    const [b, m] = [start('en', (l) => kept.push(l)), make()];
    b.show(see(m));
    b.other();
    expect(kept).toEqual(['id']);
    expect(b.read('note')).toBe(tell(WORDS, see(m).say, 'id'));
    expect(b.button.blurred).toBe(1); // else the next Space would press it again
    b.other();
    expect(kept).toEqual(['id', 'en']);
    expect(b.read('note')).toBe(tell(WORDS, see(m).say, 'en'));
  });

  it('is the one that was kept, or else that of the browser', () => {
    const at = (kept: string | null, language: string): string | null => {
      vi.stubGlobal('localStorage', { getItem: () => kept, setItem: () => {} });
      vi.stubGlobal('navigator', { language });
      const b = createShellBoard();
      b.update(see(make()), PHONE);
      return (b.root as unknown as Box).all('shell-name')[0]!.textContent;
    };
    expect([at('id', 'en-GB'), at(null, 'id-ID'), at(null, 'nl'), at('en', 'id')]).toEqual(['Kamu', 'Kamu', 'You', 'You']);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no storage'); }, setItem: () => { throw new Error('no storage'); } });
    const b = createShellBoard();
    b.update(see(make()), PHONE);
    expect(() => (b.root as unknown as Box).all('shell-lang')[0]!.click()).not.toThrow();
  });

  /** Every text of the board that is to be read now. */
  const texts = (b: ReturnType<typeof start>): Record<string, string | null> => Object.fromEntries(['note', 'call', 'chip', 'pts', 'mul', 'total', 'pot', 'told', 'what', 'does', 'how', 'esc'].map((c) => [c, b.read(c)]));

  it.each([
    ['a count', () => { const m = counting(); run(m, 0.4); return m; }],
    ['a movement', () => { const m = make({ load: [['live', 'blank', 'blank']] }); until(m, turnOf(0)); choose(m, `item:${see(m).seats[0]!.items[0]!.id}`); choose(m, 'use'); run(m, 1); key(m, 'act'); run(m, 0.7); return m; }],
    ['a pull of the trigger', () => { const m = make(); until(m, turnOf(0)); key(m, 'right'); key(m, 'right'); key(m, 'act'); run(m, 0.3); return m; }],
    ['the end', () => { const m = make({ load: [['live', 'live', 'live', 'blank']] }); for (let i = 0; i < 9 && see(m).phase.name !== 'over'; i++) { until(m, (v) => turnOf(0)(v) || v.phase.name === 'over'); choose(m, 'at:0'); m.step(1 / 60); } return m; }],
  ] as const)('in the middle of %s changes every text at once, and nothing else', (_, get) => {
    const m = get();
    const v = see(m);
    const [en, id, b] = [start('en'), start('id'), start('en')];
    for (const x of [en, id, b]) x.show(v, KEYS);
    expect(texts(b)).toEqual(texts(en));
    const css = (): unknown => [b.root.all('shell-bar').map((x) => x.css), b.root.all('shell-count').map((x) => x.className)];
    const [was, before] = [JSON.stringify(v), css()];
    b.other();
    expect(texts(b)).toEqual(texts(id)); // without another picture
    expect(texts(id)).not.toEqual(texts(en));
    expect(css()).toEqual(before);
    expect(JSON.stringify(see(m))).toBe(was);
  });

  it('writes numbers its own way', () => {
    const v = { ...see(make()), points: 1250 };
    const [en, id] = [start('en'), start('id')];
    for (const b of [en, id]) b.show(v);
    expect([en.read('pot'), id.read('pot')]).toEqual([`Points${number(1250, 'en')}`, `Poin${number(1250, 'id')}`]);
  });
});

describe('a whole match', () => {
  it('says which round it is', () => {
    const [b, m] = [start(), whole({ round: 2 })];
    b.show(see(m));
    expect(b.read('round')).toBe('Round 2');
    b.other();
    expect(b.read('round')).toBe('Babak 2');
  });

  it('counts what is left, but only on Easy', () => {
    const load = [['blank', 'live', 'blank', 'live', 'live']] as ShellKind[][];
    const left = (level: Difficulty): (string | null)[] => {
      const [b, m] = [start(), whole({ level, round: 1, load })];
      until(m, turnOf(0));
      b.show(see(m));
      const first = b.read('rest');
      choose(m, 'at:0');
      until(m, phase('pump'));
      until(m, turnOf(0));
      b.show(see(m));
      return [first, b.read('rest')];
    };
    expect(left('easy')).toEqual(['Left: 3 live, 2 blank', 'Left: 3 live, 1 blank']);
    expect(left('normal')).toEqual([null, null]);
  });

  it('shows the shells the player has seen in their places, with letters and not only colours, and none of those they have not', () => {
    const [b, v] = [start(), see(make())];
    b.show({ ...v, known: [] });
    expect(b.read('known')).toBeNull();
    b.show({ ...v, known: [{ place: 2, kind: 'live' }, { place: 4, kind: 'blank' }] });
    const row = (): string[] => b.root.all('shell-known')[0]!.children.map((x) => `${x.className}:${x.textContent}`);
    expect(row()).toEqual([':1', 'live:L', ':3', 'blank:B']);
    b.other();
    expect(row()).toEqual([':1', 'live:T', ':3', 'blank:H']);
  });

  it('says why a thing cannot be used, and nothing about picking it up', () => {
    const [b, m] = [start(), whole({ round: 2, load: [['live', 'blank', 'blank']], things: [[['saw', 'saw'], []]] })];
    until(m, turnOf(0));
    key(m, 'right');
    key(m, 'act');
    until(m, (v) => v.move !== null);
    key(m, 'act');
    until(m, turnOf(0));
    key(m, 'right');
    b.show(see(m), KEYS);
    expect([b.read('what'), b.read('does'), b.read('how')]).toEqual(['Saw', 'Sawn off already', null]);
  });

  it('gives the glove its choice, and says how many seconds are left', () => {
    const [b, m] = [start(), whole({ round: 2, load: [['live', 'blank', 'blank']], things: [[['glove'], ['saw', 'tea']]] })];
    until(m, turnOf(0));
    key(m, 'right');
    key(m, 'act');
    b.show(see(m), KEYS);
    expect([b.read('what'), b.read('secs')]).toEqual(['What do you take?', '10']);
    run(m, 3.5);
    key(m, 'right');
    b.show(see(m), KEYS);
    expect([b.read('what'), b.read('does'), b.read('how'), b.read('secs')]).toEqual(['Saw', WORDS.saw_[0], 'Space: pick it up', '7']);
    b.show(see(m), PHONE);
    expect(b.read('how')).toBeNull();
    key(m, 'back');
    b.show(see(m), KEYS);
    expect(b.read('secs')).toBeNull();
  });

  it('calls out a full side, and says how many did not fit', () => {
    const many = Array.from({ length: FULL - 1 }, (): ItemKind => 'saw');
    const m = whole({ round: 2, load: [['blank']], things: [[many, []]] });
    const b = start();
    until(m, phase('deal'));
    const v = see(m);
    b.show({ ...v, call: { key: 'fullCall', parts: { n: FULL } }, say: { key: 'fullSome', parts: { n: 1, x: 3 } } });
    expect(b.read('call')).toBe('Your side is full: 20');
    expect(b.root.all('shell-call')[0]!.classList.contains('small')).toBe(true);
    expect(b.read('note')).toBe('1 new, 3 did not fit. Use something first.');
  });

  it('counts a round step by step, what it takes away with a minus, and no multiplier', () => {
    const [b, v] = [start(), see(make())];
    const c = countRound({ won: false, pot: 1000, teas: 2, matches: 1 });
    const seen: string[] = [];
    for (let t = 0; t < countSec(c); t += 0.02) {
      b.show({ ...v, points: 1000, count: c, counts: 'round', phase: { name: 'count', t, sec: countSec(c) } });
      const now = `${b.read('chip')} | ${b.read('sum')} | ${b.read('total')}`;
      if (now !== seen.at(-1)) seen.push(now);
    }
    expect(seen).toEqual(['Points | 1,000 | null', 'Round lost\u221260 | 940 | null', 'Iced tea\u221214 | 926 | null', 'Matches\u22123 | 923 | null', 'null | null | 923']);
  });
});

describe('the first time', () => {
  /** A browser that keeps things; `blocked`: that throws when it is touched. */
  const browser = (blocked = false): Kept & { is: string | null } => ({
    is: null,
    get() { if (blocked) throw new Error('no storage'); return this.is; },
    set(s) { if (blocked) throw new Error('no storage'); this.is = s; },
  });
  const dealt = (kinds: ItemKind[], more: ItemKind[] = []): ShellMatch => whole({ round: 2, load: [['blank']], things: [[kinds, ['tea']], [more, []]] });
  const lines = (b: ReturnType<typeof start>): string[] => b.root.all('shell-first').flatMap((x) => (x.hidden ? [] : x.children.map((c) => c.textContent)));

  it('each new kind of the player gets a line with its name and what it does, until the turn begins, and only once', () => {
    const kept = browser();
    const [b, m] = [start('en', undefined, kept), dealt(['saw', 'coin', 'saw'], ['coin', 'card'])];
    b.show(see(m));
    expect(lines(b)).toEqual([]);
    until(m, phase('deal'));
    for (const name of ['deal', 'drop', 'shake', 'fill'] as const) {
      until(m, phase(name));
      b.show(see(m));
      expect(lines(b), name).toEqual([`Saw${WORDS.saw_[0]}`, `Coin${WORDS.coin_[0]}`]);
    }
    until(m, turnOf(0));
    b.show(see(m));
    expect(lines(b)).toEqual([]);
    choose(m, 'at:0');
    until(m, phase('deal'));
    b.show(see(m));
    expect(lines(b), 'the coin is known by now').toEqual([`Fortune card${WORDS.card_[0]}`]);
    const [again, other] = [start('id', undefined, kept), dealt(['saw', 'coin', 'tea'])];
    until(other, phase('deal'));
    again.show(see(other));
    expect(lines(again)).toEqual([`Es teh${WORDS.tea_[1]}`]);
  });

  it('waits while something is called out over it', () => {
    const [b, m] = [start('en', undefined, browser()), dealt(['saw'])];
    until(m, phase('deal'));
    b.show({ ...see(m), call: { key: 'fullCall', parts: { n: FULL } } });
    expect(lines(b)).toEqual([]);
    b.show(see(m));
    expect(lines(b).length).toBe(1);
  });

  it('never more than four together; the others wait for the next load', () => {
    const [b, m] = [start('en', undefined, browser()), dealt(['saw', 'coin', 'tea', 'card', 'matches', 'cuffs'])];
    until(m, phase('deal'));
    b.show(see(m));
    expect(lines(b).length).toBe(4);
    until(m, turnOf(0));
    b.show(see(m));
    choose(m, 'at:0');
    until(m, phase('drop'));
    b.show(see(m));
    expect(lines(b).map((x) => x.slice(0, 4))).toEqual(['Matc', 'Cuff']);
  });

  it('shows how the phone is to be moved while a kind is used for the first time, the flame after the match too', () => {
    const kept = browser();
    const [b, m] = [start('en', undefined, kept), dealt(['matches', 'matches'])];
    const clip = (): string | null => { const x = b.root.all('shell-clip')[0]!; return x.hidden ? null : x.attributes['data-clip']!; };
    const strike = (): Set<string | null> => {
      choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
      choose(m, 'use');
      const all = new Set<string | null>();
      let [part, t]: [Part | null, number] = [null, 0];
      while (see(m).move) {
        const now = see(m).move!.part;
        if (now !== part) [part, t] = [now, 0];
        m.input(0, { kind: 'reach', along: byItself(now, Math.max(0, (t += 1 / 60) - 0.6)) });
        m.step(1 / 60);
        b.show(see(m));
        if (see(m).move) all.add(clip());
      }
      return all;
    };
    until(m, turnOf(0));
    b.show(see(m));
    expect(clip()).toBeNull();
    expect([...strike()]).toEqual(['matches', 'flame']);
    expect(clip()).toBeNull();
    expect([...strike()]).toEqual([null]);
  });

  it('no picture of a phone for someone at the keyboard', () => {
    const [b, m] = [start('en', undefined, browser()), dealt(['coin'])];
    until(m, turnOf(0));
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    b.show(see(m), KEYS);
    expect(b.root.all('shell-clip')[0]!.hidden).toBe(true);
  });

  it('where nothing can be kept, it is told in each match, and nothing breaks', () => {
    const b = start('en', undefined, browser(true));
    for (const n of [1, 2]) {
      const m = dealt(['saw']);
      b.show(see(m));
      until(m, phase('deal'));
      b.show(see(m));
      expect(lines(b).length, `match ${n}`).toBe(1);
      until(m, turnOf(0));
      b.show(see(m));
    }
    for (const is of ['{', '[]', '{"met":3}', 'null']) {
      const [x, m] = [start('en', undefined, { get: () => is, set: () => {} }), dealt(['saw'])];
      until(m, phase('deal'));
      x.show(see(m));
      expect(lines(x).length, is).toBe(1);
    }
  });

  it('is not used up by a match of the computer against itself', () => {
    const kept = browser();
    const [b, m] = [start('en', undefined, kept), whole({ a: 'ai', round: 2, things: [[['saw'], []]] })];
    until(m, phase('deal'));
    b.show(see(m));
    expect(lines(b)).toEqual([]);
    expect(kept.is).toBeNull();
  });
});

describe('a run', () => {
  const hung = (...ids: CharmId[]): Charm[] => ids.map((id) => ({ id, grown: 0 }));
  const quick = (o: Parameters<typeof night>[0] = {}): ShellMatch => night({ lamps: 1, load: [['live', 'blank']], things: [[[], []]], ...o });
  const shoot = (m: ShellMatch, at = 'at:2'): void => { until(m, turnOf(0)); choose(m, at); };
  const toStall = (o: Parameters<typeof night>[0] = {}): ShellMatch => { const m = quick(o); shoot(m); until(m, phase('stall')); run(m, 0.7); return m; };

  it.each([['en', 'Night 2, round 3', 'Wind', 'No lamp can be lit again.'], ['id', 'Malam 2, babak 3', 'Angin', 'Lampu tidak bisa dinyalakan lagi.']] as const)('says which night it is, and the rule of the mask for as long as it holds, in %s', (lang, where, name, rule) => {
    const [b, m] = [start(lang), night({ run: { night: 2, round: 3, masks: ['wind'], pot: 1250 } })];
    b.show(see(m));
    expect(b.read('round')).toBe(where);
    until(m, phase('mask'));
    for (const of of [phase('mask'), phase('deal'), phase('fill'), turnOf(0)]) {
      until(m, of);
      b.show(see(m));
      expect(b.read('mask')).toBe(`${name}${rule}`);
    }
    b.show(see(whole()));
    expect(b.read('mask')).toBeNull();
    expect(b.read('round')).toBe(lang === 'en' ? 'Round 1' : 'Babak 1');
  });
  it('tells of the mask to come at the start of the night and at the stall, and not in between', () => {
    const [b, m] = [start(), toStall({ run: { masks: ['fog'] } })];
    b.show(see(m));
    expect(b.read('mask')).toBe(`In round 3: Fog${WORDS.fog_[0]}`);
    choose(m, 'leave');
    until(m, turnOf(0));
    b.show(see(m));
    expect(b.read('mask')).toBeNull();
  });
  it('shows the clock of haste, and that it gets late', () => {
    const [b, m] = [start(), night({ run: { round: 3, masks: ['haste'] }, lamps: 3, load: [['blank', 'live', 'blank']], things: [[[], []]] })];
    until(m, phase('fill'));
    b.show(see(m));
    expect(b.read('clock')).toBeNull();
    until(m, turnOf(0));
    b.show(see(m));
    expect(b.read('clock')).toBe('20');
    expect(b.root.all('shell-clock')[0]!.classList.contains('late')).toBe(false);
    until(m, (v) => (v.clock ?? 99) < 4.5);
    b.show(see(m));
    expect(b.read('clock')).toBe('5');
    expect(b.root.all('shell-clock')[0]!.classList.contains('late')).toBe(true);
  });
  it('has grey shells in fog, and says only how many', () => {
    const [b, m] = [start(), night({ run: { round: 3, masks: ['fog'] } })];
    until(m, phase('drop'));
    b.show(see(m));
    const kinds = b.root.all('shell-shapes')[0]!.children.map((x) => x.className);
    expect(new Set(kinds)).toEqual(new Set(['hidden']));
    expect(kinds).toHaveLength(see(m).shown.length);
    expect(b.read('told')).toBe(`${kinds.length} in fog`);
  });
  it('on Easy says what a shot would be multiplied by, and never else', () => {
    for (const level of ['easy', 'normal'] as const) {
      const [b, m] = [start(), night({ level, lamps: 3, load: [['live', 'blank', 'blank']], things: [[[], []]] })];
      until(m, turnOf(0));
      b.show(see(m));
      expect(b.read('odds')).toBe(level === 'easy' ? 'Dalang \u00d73Yourself \u00d72' : null);
    }
  });

  it('at the stall says what the chosen thing does, what it costs, and why it cannot be had', () => {
    const [b, m] = [start(), toStall({ run: { pot: 0, night: 5 } })];
    b.show(see(m), KEYS);
    expect(b.read('side'), 'the lamps say nothing now').toBeNull();
    expect(b.read('does')).toBe(WORDS.stallHint[0]);
    const v = see(m);
    const good = v.stall!.goods.find((g) => g.ware.kind === 'charm' && g.no)!;
    choose(m, `good:${good.id}`);
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe(WORDS[good.ware.what as CharmId][0]);
    expect(b.read('does')).toBe(WORDS[`${good.ware.what as CharmId}_`][0]);
    expect(b.read('how')).toMatch(/^You need [\d,]+ more\.$/);
    const [rich, n] = [start('id'), toStall({ run: { pot: 5000 } })];
    const lamp = see(n).stall!.goods.find((g) => g.ware.kind === 'lamp')!;
    choose(n, `good:${lamp.id}`);
    rich.show(see(n), KEYS);
    expect([rich.read('what'), rich.read('does'), rich.read('how')]).toEqual([WORDS.lampGood[1], WORDS.lampGood_[1], `Spasi: ${tell(WORDS, { key: 'buy', parts: { p: lamp.price } }, 'id')}`]);
    choose(n, 'buy');
    rich.show(see(n), KEYS);
    expect(rich.read('how')).toBe('Laku');
  });
  it('shows the own charms in their order, and at the keyboard what can be done with them', () => {
    const [b, m] = [start(), toStall({ run: { pot: 5000, charms: hung('kendang', 'gong') } })];
    b.show(see(m), KEYS);
    const own = (): string[] => b.root.all('shell-own')[0]!.children.map((c) => `${c.classList.contains('on') ? '>' : ''}${c.textContent}`);
    expect(own()).toEqual(['Kendang', 'Gong', `Other things${see(m).stall!.fresh}`, 'Back to the table']);
    key(m, 'tab');
    while (!see(m).focus!.startsWith('own')) key(m, 'tab');
    b.show(see(m), KEYS);
    expect(own()[0]).toBe('>Kendang');
    expect(b.read('what')).toBe('Kendang');
    key(m, 'act');
    b.show(see(m), KEYS);
    expect(b.root.all('shell-menu')[0]!.children.map((c) => `${c.classList.contains('on') ? '>' : ''}${c.textContent}`)).toEqual(['>Move left', 'Move right', expect.stringMatching(/^Sell for \d+$/)]);
    b.show(see(m), PHONE);
    expect(own(), 'the phone has those').toEqual(['>Kendang', 'Gong']);
    expect(b.read('menu')).toBeNull();
    choose(m, 'leave');
    b.show(see(m), KEYS);
    expect(b.read('own')).toBeNull();
  });
  it('asks after a night: home with so many points, or on', () => {
    const m = quick({ run: { round: 3, masks: ['thunder'], pot: 1000 } });
    shoot(m);
    until(m, phase('ask'));
    run(m, 0.7);
    const b = start();
    b.show(see(m), KEYS);
    const options = (): string[] => b.root.all('shell-options')[0]!.children.map((c) => `${c.classList.contains('on') ? '>' : ''}${c.textContent}`);
    const home = `Take ${number(see(m).ask!.points, 'en')} home`;
    expect(options()).toEqual([home, 'On, for double']);
    key(m, 'right');
    b.show(see(m), KEYS);
    expect(options().some((x) => x.startsWith('>'))).toBe(true);
    choose(m, 'home');
    b.show(see(m), KEYS);
    expect(b.read('options')).toBeNull();
  });
  it('a shell that was tipped out counts as a shot, with its multiplier', () => {
    const m = night({ lamps: 3, load: [['live', 'blank', 'blank']], things: [[['tea'], []]], run: { charms: hung('sisa') } });
    until(m, turnOf(0));
    choose(m, `item:${see(m).seats[0]!.items[0]!.id}`);
    choose(m, 'use');
    let t = 0;
    until(m, phase('count'), 40, () => { if (see(m).move) m.input(0, { kind: 'reach', along: byItself(see(m).move!.part, (t += 1 / 120) % 6) }); });
    const b = start();
    b.show(see(m));
    expect(b.read('chip-name')).toBe('Shot');
    expect(b.root.all('shell-times')[0]!.hidden).toBe(false);
  });
  it('makes large numbers smaller, so that a count of five charms fits', () => {
    const m = night({ lamps: 3, load: [['live', 'blank', 'blank']], things: [[[], []]], run: { pot: 12_345_678, charms: hung('kentongan', 'kelereng', 'angklung', 'payon', 'cermin') } });
    shoot(m);
    until(m, phase('count'));
    const b = start();
    const v = see(m);
    b.show(v);
    const fit = (): number => Number(b.root.all('shell-count')[0]!.css['--fit']);
    expect(fit()).toBe(1);
    b.show({ ...v, count: { ...v.count!, base: 12_345_678, mul: 1234, total: 12_345_678 * 1234 } });
    expect(fit()).toBeLessThan(0.7);
  });
  it('explains points, the multiplier and the first charm, one line each and once', () => {
    let is: string | null = null;
    const kept: Kept = { get: () => is, set: (s) => { is = s; } };
    const lines = (b: ReturnType<typeof start>): string[] => b.root.all('shell-first').flatMap((x) => (x.hidden ? [] : x.children.map((c) => c.children[0]!.textContent)));
    const [b, m] = [start('en', undefined, kept), night({ lamps: 3, load: [['live', 'blank']], things: [[[], []]] })];
    until(m, phase('drop'));
    b.show(see(m));
    expect(lines(b)).toEqual(['Points']);
    shoot(m);
    until(m, phase('count'), 30, () => b.show(see(m)));
    until(m, turnOf(2), 30, () => b.show(see(m)));
    until(m, phase('drop'), 60, () => b.show(see(m)));
    b.show(see(m));
    expect(lines(b)).toEqual(['Multiplier']);
    const next = night({ run: { charms: hung('gong') }, things: [[[], []]] });
    const again = start('id', undefined, kept);
    until(next, phase('drop'));
    again.show(see(next));
    expect(lines(again)).toEqual(['Jimatmu']);
    const last = night({ run: { charms: hung('gong') }, things: [[[], []]] });
    const third = start('en', undefined, kept);
    until(last, phase('drop'));
    third.show(see(last));
    expect(lines(third)).toEqual([]);
  });
  it('says everything there is to say, in both languages, over a whole run', () => {
    for (const lang of ['en', 'id'] as const) {
      const m = night({ seed: 4, level: 'easy', lamps: 2, run: { round: 2, pot: 3000 } });
      const b = start(lang);
      const act = player(m, 0.5, 30);
      let heard: GameEvent[] = [];
      for (let i = 0; i < 30 * 400 && see(m).phase.name !== 'over'; i++) {
        act(heard);
        heard = m.step(1 / 30);
        b.show(see(m), i % 2 ? KEYS : PHONE);
      }
      for (const t of b.root.texts()) expect(t).not.toMatch(/[{}]|undefined|NaN/);
    }
  });
});

describe('the twelve things of a run', () => {
  const at = (things: ItemKind[], o: Partial<Parameters<typeof night>[0] & object> = {}): ShellMatch => {
    const m = night({ lamps: 4, load: [['live', 'blank', 'live', 'blank']], things: [[things, []]], ...o });
    until(m, turnOf(0));
    return m;
  };
  const pick = (m: ShellMatch, n = 0): void => { choose(m, `item:${see(m).seats[0]!.items[n]!.id}`); choose(m, 'use'); };
  const chosen = (b: ReturnType<typeof start>): [string, boolean][] => b.root.all('shell-menu')[0]!.children.map((x) => [x.textContent, x.className === 'on']);

  it('live or blank: two answers by keyboard, and on the phone only the question', () => {
    const [m, b] = [at(['chalk']), start()];
    pick(m);
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe('Live or blank?');
    expect(chosen(b)).toEqual([['LIVE', false], ['BLANK', false]]);
    key(m, 'right', true);
    b.show(see(m), KEYS);
    expect(chosen(b)).toEqual([['LIVE', true], ['BLANK', false]]);
    expect(b.read('how')).toBe('Space: this one');
    b.show(see(m), PHONE);
    expect(b.read('what')).toBe('Live or blank?');
    expect(b.root.all('shell-menu')[0]!.hidden).toBe(true);
  });
  it('the bag asks which of the own things goes', () => {
    const [m, b] = [at(['bag', 'saw']), start('id')];
    pick(m);
    b.show(see(m), KEYS);
    expect(b.read('what')).toBe('Hancurkan yang mana?');
    key(m, 'right', true);
    b.show(see(m), KEYS);
    expect([b.read('what'), b.read('does')]).toEqual(['Gergaji', 'Hancurkan yang mana?']);
  });
  it('says what is written on the gun, what lies under the own cloth, and that the doll waits', () => {
    const b = start();
    const m = at([], { seats: [{ trap: 'mirror', doll: true }, { trap: 'cracker', doll: true }] });
    const v = see(m);
    b.show({ ...v, chalk: { by: 2, kind: 'live' } });
    expect(b.read('written')).toBe('Chalk: LIVE');
    expect(b.read('waits')).toBe('Under your cloth: Wing mirror.\nYour doll waits.');
    for (const s of b.root.texts()) expect(s).not.toMatch(/firecracker/i);
    b.show({ ...v, mine: null, seats: v.seats.map((s) => ({ ...s, doll: false })) });
    expect([b.read('written'), b.read('waits')]).toEqual([null, null]);
  });
  it('shells that were added stand beside the row: the own ones by their kind, his in grey', () => {
    const [m, b] = [at([]), start()];
    b.show({ ...see(m), more: ['live', 'hidden'] });
    expect(b.root.all('shell-shapes')[0]!.children.map((x) => x.className)).toEqual(['live', 'live', 'blank', 'blank', 'live more', 'hidden more']);
  });
  it('with chili in the eyes nothing of the shells is told', () => {
    const [m, b] = [at([], { level: 'easy' }), start()];
    b.show({ ...see(m), known: [{ place: 1, kind: 'live' }], seats: see(m).seats.map((s, i) => ({ ...s, blind: i === 0 })) });
    expect(b.read('told')).toBe('? ? ?');
    expect(['shapes', 'rest', 'known'].map((n) => b.root.all(`shell-${n}`)[0]!.hidden)).toEqual([true, true, true]);
    expect(b.root.className).toContain('shell-burnt');
    b.show({ ...see(m), seats: see(m).seats.map((s, i) => ({ ...s, blind: i === 1 })) }); // his eyes
    expect(b.root.className).not.toContain('shell-burnt');
    expect(b.read('told')).toBe('2 live, 2 blank');
  });
  it('the number of the dice is called out', () => {
    const [m, b] = [at(['dice']), start('id')];
    pick(m);
    m.input(0, { kind: 'key', key: 'act', down: true });
    until(m, (v) => v.used?.kind === 'dice');
    b.show(see(m));
    expect(b.read('call')).toMatch(/^Dadu [1-6]!$/);
  });
});

describe('gold, own shells, dares and the bargain', () => {
  const W = (k: keyof typeof WORDS, i: 0 | 1 = 0): string => WORDS[k][i];
  const own = (o: Parameters<typeof night>[0] = {}): ShellMatch => night({ lamps: 4, load: [['gold', 'live', 'blank', 'blank', 'salt']], things: [[['tea', 'saw'], ['tea']]], ...o });
  const row = (b: ReturnType<typeof start>): string[] => b.root.all('shell-shapes')[0]!.children.map((x) => x.className);
  const dared = (which: 'self' | 'bare', lang: Lang = 'en') => {
    const [b, m] = [start(lang), own({ dares: [which, null] })];
    until(m, phase('dare'));
    run(m, 0.7);
    return { b, m };
  };
  it('the row shows gold and the own shell as what they are, always in the same order', () => {
    for (const seed of [1, 2, 3]) {
      const [b, m] = [start(), own({ seed })];
      until(m, turnOf(0));
      b.show(see(m));
      expect([row(b), b.read('told')]).toEqual([['live', 'gold', 'blank', 'blank', 'salt'], '2 live (1 gold), 2 blank + Salt shell']);
    }
    const [b, m] = [start('id'), own({ run: { round: 3, masks: ['fog'] } })];
    until(m, turnOf(0));
    b.show(see(m));
    expect(row(b)).toEqual(['hidden', 'hidden', 'hidden', 'hidden', 'salt']);
    expect(b.read('told')).toMatch(/\+ Peluru garam$/);
    expect(b.root.texts().join()).not.toMatch(/emas/i);
  });
  it('those that were seen: a letter for what they count as, and a look of their own', () => {
    const [b, m] = [start(), own({ things: [[['magnifier'], []]] })];
    until(m, turnOf(0));
    b.show({ ...see(m), known: [{ place: 1, kind: 'gold' }, { place: 2, kind: 'salt' }, { place: 3, kind: 'honey' }, { place: 4, kind: 'echo' }] });
    expect(b.root.all('shell-known')[0]!.children.map((x) => [x.className, x.textContent])).toEqual([['gold', 'L'], ['salt', 'L'], ['honey', 'B'], ['echo', 'B']]);
  });
  it('an echo is told as long as it waits', () => {
    const [b, m] = [start(), own({ load: [['echo', 'live', 'blank']] })];
    until(m, turnOf(0));
    b.show(see(m));
    expect(b.read('echo')).toBeNull();
    choose(m, 'at:0');
    until(m, (v) => v.phase.name === 'turn');
    b.show(see(m));
    expect(b.read('echo')).toBe(W('echoOn'));
  });
  it.each([['en', 0], ['id', 1]] as const)('a dare is a question with two answers, in %s', (lang, i) => {
    const { b, m } = dared('self', lang);
    b.show(see(m), KEYS);
    expect([b.read('call'), b.read('note')]).toEqual([W('dare', i), W('dare_self', i)]);
    const options = b.root.all('shell-options')[0]!;
    expect(options.children.map((x) => [x.textContent, x.className])).toEqual([[W('accept', i), ''], [W('refuse', i), '']]);
    key(m, 'right'); key(m, 'right');
    b.show(see(m), KEYS);
    expect(options.children.map((x) => x.className)).toEqual(['', 'on']);
  });
  it('one that was taken stands there until it is over, and says what would break it', () => {
    for (const which of ['self', 'bare'] as const) {
      const { b, m } = dared(which);
      choose(m, 'yes');
      until(m, turnOf(0));
      b.show(see(m), KEYS);
      expect([b.read('dared'), b.read('costs')]).toEqual([W(`dareNow_${which}`), null]);
      const at = (focus: string): string | null => { b.show({ ...see(m), focus }, KEYS); return b.read('costs'); };
      const item = `item:${see(m).seats[0]!.items[0]!.id}`;
      expect([at('at:2'), at('at:0'), at(item)]).toEqual(which === 'self' ? [W('dareCosts'), null, null] : [null, null, W('dareCosts')]);
      choose(m, 'at:0');
      until(m, (v) => v.phase.name === 'pump');
      b.show(see(m), KEYS);
      expect(b.read('dared')).toBe(which === 'self' ? null : W('dareNow_bare'));
    }
  });
  it('the bargain: what it is, what it does, what it costs, and two answers', () => {
    const [b, m] = [start(), night({ lamps: 1, load: [['live', 'blank']], things: [[[], []]], tempt: 'sumur' })];
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, phase('bargain'));
    b.show(see(m), KEYS);
    expect([b.read('call'), b.read('what'), b.read('does'), b.read('costs'), b.read('note')]).toEqual([W('bargain'), W('sumur'), W('sumur_'), W('bargain_'), W('bargainSay')]);
    expect(b.root.all('shell-menu')[0]!.children.map((x) => x.textContent)).toEqual([W('bargainYes'), W('bargainNo')]);
    run(m, 0.7);
    choose(m, 'yes');
    b.show(see(m), KEYS);
    expect([b.read('menu'), b.read('what'), b.read('note')]).toEqual([null, null, W('bargainDone')]);
  });
  it('gold and a dare have their steps in a count', () => {
    const { b, m } = dared('bare');
    choose(m, 'yes');
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, phase('count'));
    const steps = new Set<string>();
    until(m, (v) => v.phase.name !== 'count', 9, () => { b.show(see(m)); const c = b.read('chip'); if (c) steps.add(c); });
    expect([...steps]).toEqual(expect.arrayContaining([`${W('goldBonus')}\u00d73`, `${W('dareBonus')}\u00d72`]));
  });
  it('gold is called out as large as a live one, good or bad by who is hit', () => {
    const [b, m] = [start(), own()];
    until(m, turnOf(0));
    const v = see(m);
    const cls = (k: 'gold' | 'salt' | 'honey' | 'echo', by: number, at: number): string[] => { b.show({ ...v, call: { key: k }, aim: { by, at } }); return b.root.all('shell-call')[0]!.className.split(' ').filter((x) => ['good', 'bad', 'small'].includes(x)).sort(); };
    expect([cls('gold', 0, 2), cls('gold', 2, 0), cls('salt', 0, 2), cls('salt', 0, 0), cls('honey', 0, 0), cls('honey', 0, 2), cls('echo', 0, 0)]).toEqual([['good'], ['bad'], ['good', 'small'], ['bad', 'small'], ['good', 'small'], ['bad', 'small'], ['good', 'small']]);
  });
  it('at the stall: a shell for sale, the own ones, and a black charm that cannot be sold', () => {
    const [b, m] = [start(), night({ lamps: 1, load: [['live', 'blank']], things: [[[], []]], run: { pot: 5000, own: ['salt', 'salt'], charms: [{ id: 'lintah', grown: 0 }] } })];
    until(m, turnOf(0));
    choose(m, 'at:2');
    until(m, phase('stall'));
    run(m, 0.7);
    b.show(see(m), KEYS);
    expect(b.read('pouch')).toBe(`${W('pouch')}: ${W('salt')}, ${W('salt')}`);
    const good = see(m).stall!.goods.find((g) => g.ware.kind === 'shell')!;
    choose(m, `good:${good.id}`);
    b.show(see(m), KEYS);
    expect([b.read('what'), b.read('does')]).toEqual([W(good.ware.what as 'salt'), W(`${good.ware.what as 'salt'}_`)]);
    choose(m, 'own:0');
    key(m, 'act');
    b.show(see(m), KEYS);
    expect(b.root.all('shell-menu')[0]!.children.map((x) => x.textContent)).toEqual([W('toLeft'), W('toRight')]);
    expect(b.read('how')).toBe(W('kept'));
    const menus = new Set<string | null>();
    for (let i = 0; i < 5; i++) { key(m, 'right'); menus.add(see(m).stall!.menu); }
    expect([...menus].sort()).toEqual(['left', 'right']);
  });
  it('the first time: gold, an own shell, a dare and the bargain are explained, once each', () => {
    let kept: string | null = JSON.stringify({ met: ITEMS, used: ITEMS, told: ['pot', 'times', 'yourCharms'] });
    const store: Kept = { get: () => kept, set: (s) => { kept = s; } };
    const lines = (): string[] => {
      const [b, m] = [start('en', () => {}, store), own({ lamps: 1, load: [['gold', 'salt', 'blank', 'blank']], dares: ['bare'], tempt: 'sumur' })];
      const all = new Set<string>();
      const look = (): void => { b.show(see(m)); if (!b.root.all('shell-first')[0]!.hidden) for (const x of b.root.all('shell-first')[0]!.children) all.add(x.children[0]!.textContent); };
      until(m, phase('dare'), 60, look);
      look(); run(m, 0.7); look();
      choose(m, 'no');
      until(m, turnOf(0));
      choose(m, 'at:2');
      until(m, phase('bargain'), 60, look);
      look();
      return [...all].sort();
    };
    const [b, m] = [start('en', () => {}, { get: () => null, set: () => {} }), own({ dares: ['self'], things: [[['tea', 'saw', 'coin', 'chalk', 'oil', 'dice'], []]] })];
    until(m, phase('dare'), 60, () => b.show(see(m)));
    for (let i = 0; i < 60; i++) { b.show(see(m)); expect(b.read('first')).toBe(`${W('dareFirst')}${W('dareFirst_')}`); run(m, 0.05); }
    expect(lines()).toEqual([W('bargainFirst'), W('dareFirst'), W('goldShell'), W('ownShell')].sort());
    expect(lines()).toEqual([]);
  });
});

describe('the story, two masks and the dawn', () => {
  const W = (k: keyof typeof WORDS, i: 0 | 1 = 0): string => WORDS[k][i];
  const quick = (o: Parameters<typeof night>[0] = {}): ShellMatch => night({ lamps: 1, load: [['live', 'blank']], things: [[[], []]], story: 'heard', ...o });
  const wins = (m: ShellMatch, of: (v: ShellView) => boolean): void => { until(m, turnOf(0)); choose(m, 'at:2'); until(m, of, 60); };
  it.each([['en', 0], ['id', 1]] as const)('a line stands alone on the screen, with how far it is and how to go on, in %s', (lang, i) => {
    const [b, m] = [start(lang), night({ story: 'all' })];
    run(m, 0.5);
    b.show(see(m), KEYS);
    expect([b.read('line'), b.read('far'), b.read('goes')]).toEqual([W('s1', i), '1/4', `${i ? 'Spasi' : 'Space'}: ${W('nextLine', i)}${i ? 'Backspace' : 'Backspace'}: ${W('skipTale', i)}`]);
    for (const other of ['pot', 'round', 'note', 'side', 'call', 'mask']) expect(b.read(other), other).toBeNull();
    expect(b.button).toBeDefined();
    choose(m, 'next');
    b.show(see(m), PHONE);
    expect([b.read('line'), b.read('far'), b.read('goes')]).toEqual([W('s2', i), '2/4', null]);
    // Their phone is gone: it says why nothing goes on.
    expect(b.read('stops')).toBeNull();
    m.setController(0, 'ai');
    b.show(see(m), PHONE);
    expect([b.read('line'), b.read('stops')]).toEqual([W('s2', i), W('away', i)]);
    m.setController(0, 'human');
    until(m, phase('round'), 60);
    b.show(see(m), PHONE);
    expect([b.read('line'), b.read('pot') === null, b.read('note')]).toEqual([null, false, tell(WORDS, see(m).say, lang)]);
  });
  it('both masks with both rules, before and while he wears them', () => {
    const [b, m] = [start(), quick({ run: { night: 6, masks: ['fog', 'haste'] } })];
    b.show(see(m));
    expect(b.read('mask')).toBe(`In round 3: Fog${W('fog_')}Haste${W('haste_')}`);
    expect(b.root.all('shell-mask')[0]!.className).toContain('two');
    const n = quick({ run: { night: 6, round: 3, masks: ['fog', 'haste'] } });
    until(n, turnOf(0));
    b.show(see(n));
    expect(b.read('mask')).toBe(`Fog${W('fog_')}Haste${W('haste_')}`);
    const one = quick({ run: { night: 2, round: 3, masks: ['wind'] } });
    until(one, turnOf(0));
    b.show(see(one));
    expect([b.read('mask'), b.root.all('shell-mask')[0]!.className.includes('two')]).toEqual([`Wind${W('wind_')}`, false]);
  });
  it('what he goes for stands beside his name while its night lasts', () => {
    const [b, m] = [start(), quick({ run: { night: 4, masks: ['wind'], wants: 'saw' } })];
    until(m, turnOf(0));
    b.show(see(m));
    const [mine, his] = b.root.all('shell-wants') as [Box, Box];
    expect([mine.hidden, his.hidden, his.textContent]).toEqual([true, false, 'after: Saw']);
    const n = quick({ run: { night: 6 } });
    until(n, turnOf(0));
    b.show(see(n));
    expect(his.hidden).toBe(true);
  });
  it('the three questions after a night, and the dawn by its name', () => {
    for (const [n, label] of [[2, 'goOnNight'], [7, 'goDawn'], [8, 'takeSeat']] as const) {
      const [b, m] = [start(), quick({ run: { night: n, round: n === 8 ? 1 : 3, masks: n === 8 ? [] : n === 7 ? ['wind', 'thunder'] : ['wind'] } })];
      until(m, turnOf(0));
      b.show(see(m));
      expect(b.read('round')).toBe(n === 8 ? 'Dawn' : `Night ${n}, round 3`);
      wins(m, phase('ask'));
      b.show(see(m));
      expect(b.root.all('shell-options')[0]!.children.map((x) => x.textContent)).toEqual([tell(WORDS, { key: 'goHome', parts: { n: see(m).points } }, 'en'), W(label)]);
    }
  });
});

describe('two friends', () => {
  const TV: View = { side: 0, camera: 'broadcast' };
  const EYES: readonly View[] = [{ side: 0, camera: 'solo' }, { side: 1, camera: 'solo', slot: 2 }];
  const PHONES = new Map([[0, 'Ann'], [2, 'Budi']]);
  const BOTH_KEYS = new Map([[0, 'Keys: Space'], [2, 'Keys: Enter']]);
  const board = (view: View, lang: Lang = 'en', seen?: Kept) => { const b = start(lang, () => {}, seen); b.from(view); return b; };
  const texts = (b: ReturnType<typeof start>, cls: string): string[] => b.root.all(cls).map((x) => x.textContent);

  it.each(['en', 'id'] as const)('a whole match is told by names, from the side and from both seats, in %s', (lang) => {
    for (const view of [TV, ...EYES]) {
      const [b, m] = [board(view, lang), two({ seed: 6 })];
      const step = both(m, 6, 60);
      const heard = new Set<string>();
      for (let i = 0; i < 60 * 600 && m.view.winner === null; i++) {
        step();
        m.step(1 / 60);
        if (i % 6) continue;
        b.show(see(m), PHONES);
        expect(b.read('pot-sum'), 'no points').toBeNull();
        for (const cls of ['note', 'call', 'name', 'what', 'does', 'dark']) for (const t of texts(b, `shell-${cls}`)) heard.add(t);
      }
      const all = [...heard].filter((t) => t !== tell(WORDS, { key: 'shake' }, lang)).join('\n'); // that is Dalang, who loads
      expect(all).not.toMatch(/dalang|\bhe\b|\bhis\b|\bhim\b/i);
      expect(all).toContain('Ann');
      expect(all).toContain('Budi');
      expect(texts(b, 'shell-name'), 'who is who').toEqual(view === TV ? ['Ann', 'Budi'] : [tell(WORDS, { key: 'you' }, lang), view.side ? 'Ann' : 'Budi']);
    }
  }, 60_000);
  it('each side has its own lamps, rounds and turn, wherever it is seen from', () => {
    const m = two({ round: 2, lamps: 4, seats: [{ lamps: 1 }, { lamps: 3 }] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    for (const view of [TV, ...EYES]) {
      const b = board(view);
      b.show(see(m), PHONES);
      const back = view.camera === 'solo' && view.side === 1;
      const turn = <T>(all: T[]): T[] => (back ? all.reverse() : all);
      const lit = (cls: string): number[] => b.root.all(cls).map((x) => x.all('lit').length);
      expect(lit('shell-lamps')).toEqual(turn([1, 3]));
      expect(lit('shell-wins'), 'Ann has won one').toEqual(turn([1, 0]));
      expect(b.root.all('shell-who').map((x) => x.classList.contains('up'))).toEqual(turn([up === 0, up === 2]));
      expect(b.read('round')).toBe('Round 2');
    }
  });
  it('against Dalang there are no rounds won, and nobody is marked', () => {
    const [b, m] = [start(), whole()];
    until(m, turnOf(0));
    b.show(see(m));
    expect([b.root.all('shell-wins').every((x) => x.hidden), b.root.all('up').length, b.root.classList.contains('shell-two')]).toEqual([true, 0, false]);
  });
  it('a call is good or bad news only on a screen of one\u2019s own', () => {
    const m = two({ load: [['live', 'live', 'blank']] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    does(m, up, `at:${2 - up}`);
    until(m, phase('shot'));
    const news = (view: View): string[] => { const b = board(view); b.show(see(m), PHONES); return b.root.all('shell-call')[0]!.className.split(' ').filter((c) => c === 'good' || c === 'bad'); };
    expect([news(TV), news(EYES[up / 2]!), news(EYES[1 - up / 2]!)]).toEqual([[], ['good'], ['bad']]);
  });
  it('who has a phone chooses there; who has none reads it at their side, with their own keys', () => {
    const m = two({ round: 2, keys: [0, 2], things: [[['saw'], ['saw']]] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    const id = see(m).seats.find((s) => s.slot === up)!.items[0]!.id;
    const tv = board(TV);
    tv.show(see(m), BOTH_KEYS);
    expect(tv.read('does')).toBe(tell(WORDS, { key: up ? 'keys_r' : 'keys_l' }, 'en'));
    does(m, up, `item:${id}`);
    tv.show(see(m), BOTH_KEYS);
    expect([tv.read('what'), tv.read('how')]).toEqual(['Saw', up ? 'Enter: pick it up' : 'Space: pick it up']);
    expect(tv.root.classList.contains('shell-left')).toBe(up === 0);
    const phone = board(TV);
    phone.show(see(m), PHONES);
    expect([phone.read('what'), phone.read('how')], 'what it does, but no keys').toEqual(['Saw', null]);
  });
  it('each is told their own keys, wherever they sit', () => {
    const m = two({ round: 2, keys: [0, 2], things: [[['saw'], ['saw']]] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    const b = board(TV);
    for (const [name, hint] of [['Keys: Space', 'keys_l'], ['Keys: Enter', 'keys_r']] as const) {
      b.show(see(m), new Map([[up, name], [2 - up, name === 'Keys: Space' ? 'Keys: Enter' : 'Keys: Space']]));
      expect(b.read('does')).toBe(tell(WORDS, { key: hint }, 'en'));
    }
    b.show(see(m), new Map([[up, 'Keys: Space'], [2 - up, 'Ann']]));
    expect(b.read('does'), 'alone at the keyboard: all of it').toBe(tell(WORDS, { key: 'keys' }, 'en'));
  });
  it('what somebody without a phone has seen is on their own screen, or the one they share, and on no other', () => {
    const m = two({ seed: 3, round: 2, keys: [0, 2], load: [['live', 'blank', 'blank']], things: [[['magnifier'], ['magnifier']]] });
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    does(m, up, `item:${see(m).seats.find((s) => s.slot === up)!.items[0]!.id}`);
    does(m, up, 'use');
    until(m, (v) => v.shows !== null && v.shows.known.length > 0, 30, () => { const { move } = see(m); if (move) m.input(up, { kind: 'reach', along: byItself(move.part, move.age) }); });
    const known = (view: View): string | null => { const b = board(view); b.show(see(m), BOTH_KEYS); return b.read('known'); };
    expect([known(TV), known(EYES[up / 2]!), known(EYES[1 - up / 2]!)]).toEqual(['L', 'L', null]);
  });
  it('the first time a thing is dealt to either of them it is explained, once', () => {
    let kept: string | null = null;
    const b = board(TV, 'en', { get: () => kept, set: (s) => { kept = s; } });
    const m = two({ round: 2, things: [[['saw'], ['tea']], [['saw'], ['tea']]], load: [['blank'], ['blank']] });
    const lines = (): string[] => texts(b, 'shell-first');
    until(m, phase('drop'));
    b.show(see(m), PHONES);
    expect(lines().join()).toMatch(/Saw.*Iced tea/);
    until(m, (v) => v.phase.name === 'turn');
    b.show(see(m), PHONES);
    does(m, see(m).up, `at:${see(m).up}`);
    until(m, (v) => v.load === 2 && v.phase.name === 'drop', 60, () => b.show(see(m), PHONES));
    b.show(see(m), PHONES);
    expect(lines().join()).toBe('');
  });
});

describe('three and four', () => {
  const TV: View = { side: 0, camera: 'broadcast' };
  const eyesOf = (slot: number): View => ({ side: slot < 2 ? 0 : 1, camera: 'solo', slot });
  const NAMES = ['Ann', 'Budi', 'Cici', 'Dedi'];
  const PHONES = new Map(NAMES.map((n, i) => [i, n]));
  const board = (view: View, lang: Lang = 'en') => { const b = start(lang); b.from(view); return b; };
  const texts = (b: ReturnType<typeof start>, cls: string): string[] => b.root.all(cls).filter((x) => !x.hidden).map((x) => x.textContent);
  const free = (v: ShellView): boolean => v.phase.name === 'turn' && !v.move && !v.asking && !v.taking;
  const turn = (m: ShellMatch): void => { until(m, free, 90, () => { const { move } = see(m); if (move) m.input(move.by, { kind: 'reach', along: byItself(move.part, move.age) }); }); };

  it('from the side they stand in the order in which they sit; from a seat the own one first, then as the turns come', () => {
    for (const n of [3, 4] as const) {
      const m = table(n, { round: 2 });
      turn(m);
      const at = (view: View): string[] => { const b = board(view); b.show(see(m), PHONES); return texts(b, 'shell-name'); };
      expect(at(TV)).toEqual(NAMES.slice(0, n));
      expect(at(eyesOf(1))).toEqual(['You', ...NAMES.slice(2, n), 'Ann']);
      const b = board(TV);
      b.show(see(m), PHONES);
      expect(b.root.classList.contains('shell-several')).toBe(true);
      expect(b.root.all('shell-who').filter((x) => !x.hidden).map((x) => x.classList.contains('up'))).toEqual(NAMES.slice(0, n).map((_, i) => i === see(m).up));
    }
  });
  it('an arrow says which way the turns go, and turns round with the bell', () => {
    const m = table(3, { round: 3, things: [[['bell'], ['bell'], ['bell']]] });
    turn(m);
    const [tv, own] = [board(TV), board(eyesOf(0))];
    const arrows = (): (string | null)[] => { tv.show(see(m), PHONES); own.show(see(m), PHONES); return [tv.read('way'), own.read('way')]; };
    expect(arrows()).toEqual(['\u2192', '\u2193']);
    const { up } = see(m);
    does(m, up, `item:${see(m).seats[up]!.items[0]!.id}`);
    does(m, up, 'use');
    turn(m);
    expect(arrows()).toEqual(['\u2190', '\u2191']);
    const two_ = start();
    two_.show(see(two()), PHONES);
    expect(two_.read('way'), 'between two there is no other way round').toBeNull();
  });
  it('who is out is marked, by a word too, and who only watches', () => {
    const m = table(4, { lamps: 1, load: [['live', 'blank', 'blank']] });
    turn(m);
    const { up } = see(m);
    const gone = (up + 1) % 4;
    does(m, up, `at:${gone}`);
    m.step(1 / 120);
    turn(m);
    for (const [lang, word] of [['en', 'Out'], ['id', 'Keluar']] as const) {
      const b = board(TV, lang);
      b.show(see(m), PHONES);
      expect(b.root.all('shell-who').map((x) => x.classList.contains('out'))).toEqual([0, 1, 2, 3].map((i) => i === gone));
      expect(texts(b, 'shell-dark')).toEqual([word]);
    }
    const v = see(m);
    const b = board(TV);
    b.show({ ...v, seats: v.seats.map((s, i) => (i === gone ? { ...s, max: 0 } : s)) }, PHONES);
    expect(texts(b, 'shell-dark')).toEqual(['Watches']);
  });
  it('rounds are counted to three', () => {
    const m = table(3, { round: 3 });
    turn(m);
    const b = board(TV);
    b.show(see(m), PHONES);
    expect(b.root.all('shell-wins').filter((x) => !x.hidden).map((x) => [x.all('lit').length, x.children.length])).toEqual([[1, 3], [1, 3], [0, 3]]);
  });
  it('somebody at the keyboard is asked whom, and chooses with their own keys', () => {
    const m = table(3, { seed: 3, round: 2, keys: [0, 1, 2], things: [[['cuffs'], ['cuffs'], ['cuffs']]] });
    turn(m);
    const { up } = see(m);
    const [KEY, OTHER] = ['Keys: Enter', 'Keys: Space'];
    const names = new Map([0, 1, 2].map((i) => [i, i === up ? KEY : i === (up + 1) % 3 ? OTHER : 'Zed']));
    const b = board(TV);
    does(m, up, `item:${see(m).seats[up]!.items[0]!.id}`);
    does(m, up, 'use');
    b.show(see(m), names);
    expect([b.read('what'), b.read('does')]).toEqual(['Whom?', tell(WORDS, { key: 'keys_r' }, 'en')]);
    m.input(up, { kind: 'key', key: 'right', down: true });
    b.show(see(m), names);
    const at = Number(see(m).focus!.split(':')[1]);
    expect([b.read('what'), b.read('how')]).toEqual([see(m).friends!.names[at], tell(WORDS, { key: 'key_this_r' }, 'en')]);
    m.input(up, { kind: 'key', key: 'act', down: true });
    expect(see(m).move).toMatchObject({ job: 'cuffs', at });
  });
  it('the gun says at whom, and a glove whose thing it is', () => {
    const m = table(4, { seed: 3, round: 2, keys: [0, 1, 2, 3], things: [Array.from({ length: 4 }, () => ['glove', 'tea'] as ItemKind[])] });
    turn(m);
    const { up } = see(m);
    const names = new Map([[up, 'Keys: Space']]);
    const b = board(TV);
    for (const to of [0, 1, 2, 3].filter((s) => s !== up)) {
      m.input(up, { kind: 'key', key: 'back', down: true });
      for (let i = 0; i < 8 && see(m).focus !== `at:${to}`; i++) m.input(up, { kind: 'key', key: 'right', down: true });
      b.show(see(m), names);
      expect(b.read('what')).toBe(NAMES[to]);
    }
    does(m, up, `item:${see(m).seats[up]!.items[0]!.id}`);
    does(m, up, 'use');
    m.input(up, { kind: 'key', key: 'right', down: true });
    b.show(see(m), names);
    const owner = see(m).seats.findIndex((s) => s.items.some((x) => `take:${x.id}` === see(m).focus));
    expect(b.read('what')).toBe(`${NAMES[owner]}: Iced tea`);
  });
  it('a shot between two others is neither good nor bad news on a screen of one\u2019s own', () => {
    const m = table(3, { load: [['live', 'live', 'blank']] });
    turn(m);
    const { up } = see(m);
    does(m, up, `at:${(up + 1) % 3}`);
    until(m, phase('shot'));
    const news = (slot: number): string[] => { const b = board(eyesOf(slot)); b.show(see(m), PHONES); return b.root.all('shell-call')[0]!.className.split(' ').filter((c) => c === 'good' || c === 'bad'); };
    expect([news(up), news((up + 1) % 3), news((up + 2) % 3)]).toEqual([['good'], ['bad'], []]);
  });
  it.each(['en', 'id'] as const)('a whole match is told by names, in %s', (lang) => {
    for (const view of [TV, eyesOf(2)]) {
      const [b, m] = [board(view, lang), table(4, { seed: 6 })];
      const step = all(m, 6, 60);
      const heard = new Set<string>();
      for (let i = 0; i < 60 * 3600 && m.view.winner === null; i++) {
        step();
        m.step(1 / 60);
        if (i % 20) continue;
        b.show(see(m), PHONES);
        for (const cls of ['note', 'call', 'name', 'what', 'does', 'dark']) for (const t of texts(b, `shell-${cls}`)) heard.add(t);
      }
      const said = [...heard].filter((t) => t !== tell(WORDS, { key: 'shake' }, lang)).join('\n');
      expect(said).not.toMatch(/dalang|\bhe\b|\bhis\b|\bhim\b|undefined|\{/i);
      for (const n of NAMES) expect(said).toContain(n);
    }
  }, 60_000);
});

describe('friends at the stall', () => {
  /** Round one is over; `keys`: who plays at the keyboard. */
  function market(n: 2 | 3 | 4, keyed: number[] = []): ShellMatch {
    const m = table(n, { special: true, seed: 3, lamps: 1, load: [['live', 'live', 'live', 'live', 'live']], things: [Array.from({ length: n }, () => [])], keys: keyed });
    const free = (v: ShellView): boolean => v.market !== null || (v.phase.name === 'turn' && !v.move);
    const hands = (): void => { const { move } = see(m); if (move) m.input(move.by, { kind: 'reach', along: byItself(move.part, move.age) }); };
    until(m, free, 90, hands);
    for (let i = 0; i < 4 && !see(m).market; i++) {
      const v = see(m);
      does(m, v.up, `at:${v.seats.find((s) => s.slot !== v.up && s.lamps > 0)!.slot}`);
      run(m, 0.05);
      until(m, free, 90, hands);
    }
    run(m, 1);
    return m;
  }
  const names = (...keyed: [number, string][]): Map<number, string> => new Map([...[0, 1, 2, 3].map((s): [number, string] => [s, 'Phone']), ...keyed]);
  it.each([['en', 'Everyone chooses on their own phone.'], ['id', 'Semua memilih di ponsel masing-masing.']] as const)('on phones: only how long it is open, and nothing of what anybody has or looks at, in %s', (lang, text) => {
    const [b, m] = [start(lang), market(4)];
    does(m, 1, `good:${m.view.phones!.get(1)!.stall!.goods[0]!.id}`);
    b.show(see(m), names());
    expect(b.root.classList.contains('shell-stall')).toBe(true);
    expect([b.read('side'), b.read('pot'), b.read('focus'), b.read('own'), b.read('waits')]).toEqual([null, null, null, null, null]);
    expect(b.read('clock')).toMatch(/^4[45]$/);
    expect(b.read('note')).toBe(text);
    run(m, 41);
    b.show(see(m), names());
    expect(b.root.all('shell-clock')[0]!.classList.contains('late')).toBe(true);
  });
  it('at the keyboard: whose turn it is to choose, their points, what the chosen thing does, and "Ready"', () => {
    const [b, m] = [start(), market(2, [0, 1])];
    const both = names([0, 'Keys: Space'], [1, 'Keys: Enter']);
    b.show(see(m), both);
    expect(b.read('pot')).toMatch(/^Ann\d+$/);
    expect(b.read('does')).toBe(WORDS.stallHintAll[0]);
    const own = (): string[] => b.root.all('shell-own')[0]!.children.map((c) => c.textContent!);
    expect(own()).toEqual([`Other things${see(m).stall!.fresh}`, 'Ready']);
    expect(b.read('note'), 'they choose here').toBeNull();
    does(m, 0, `good:${see(m).stall!.goods[0]!.id}`);
    b.show(see(m), both);
    expect(b.read('what')).toBe(WORDS[see(m).stall!.goods[0]!.ware.what as ItemKind][0]);
    does(m, 0, 'leave');
    run(m, 0.1);
    b.show(see(m), both);
    expect(b.read('pot')).toMatch(/^Budi\d+$/);
    does(m, 1, 'leave');
    run(m, 0.2);
    b.show(see(m), both);
    expect(b.root.classList.contains('shell-stall')).toBe(false);
    expect(b.read('pot')).toBeNull();
  });
  it('with chili in somebody’s eyes the shells are only counted, and not named', () => {
    const [b, m] = [start(), table(3, { round: 3, load: [['live', 'blank', 'blank']], things: [[['chili'], ['chili'], ['chili']]] })];
    until(m, (v) => v.phase.name === 'turn');
    const { up } = see(m);
    const id = see(m).seats[up]!.items[0]!.id;
    b.show(see(m), names());
    expect(b.read('told')).toMatch(/1.*2/);
    does(m, up, `item:${id}`);
    does(m, up, 'use');
    does(m, up, `at:${(up + 1) % 3}`);
    until(m, (v) => v.phase.name === 'turn' && !v.move, 20, () => { if (see(m).move) m.input(up, { kind: 'reach', along: byItself('chili', see(m).move!.age) }); });
    b.show(see(m), names());
    expect(b.read('told')).toBe('3 shells');
    expect(b.root.all('shell-row')[0]!.children[0]!.children.map((c) => c.className)).toEqual(['hidden', 'hidden', 'hidden']);
  });
});
