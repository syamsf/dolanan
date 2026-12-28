import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../../../src/core/lang.ts';
import { number, tell } from '../../../src/core/lang.ts';
import { createShellBoard } from '../../../src/games/shell/board.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import { countAt } from '../../../src/games/shell/score.ts';
import { WORDS } from '../../../src/games/shell/words.ts';
import { page, type Box } from './page.ts';
import { choose, key, make, phase, run, see, turnOf, until } from './play.ts';

beforeEach(page);
afterEach(() => vi.unstubAllGlobals());

const PHONE = new Map([[0, 'Someone'], [2, 'Computer']]);
const KEYS = new Map([[0, 'Keys: Space'], [2, 'Computer']]);
function start(lang: Lang = 'en', keep: (l: Lang) => void = () => {}) {
  const board = createShellBoard({ lang, keep });
  const root = board.root as unknown as Box;
  return { root, show: (v: ShellView, names = PHONE): void => board.update(v, names), read: (cls: string) => root.read(`shell-${cls}`), other: () => root.all('shell-lang')[0]!.click(), button: root.all('shell-lang')[0]! };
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
