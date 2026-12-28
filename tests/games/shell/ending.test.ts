import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Lang } from '../../../src/core/lang.ts';
import { tell } from '../../../src/core/lang.ts';
import { endingView } from '../../../src/core/ui.ts';
import { shellRules } from '../../../src/games/shell/index.ts';
import { WORDS } from '../../../src/games/shell/words.ts';
import { page, type Box } from './page.ts';
import { choose, phase, see, turnOf, until, whole } from './play.ts';

beforeEach(page);
afterEach(() => vi.unstubAllGlobals());

/** The last round, with one lamp each: whoever is shot at `at` first loses it. */
function ended(at: 0 | 2) {
  const m = whole({ special: true, lamps: 1, load: [['live', 'live', 'live']], things: [[[], []]] });
  expect(m.view.ending).toBeUndefined();
  while (see(m).phase.name !== 'over') {
    until(m, (v) => turnOf(0)(v) || v.phase.name === 'over');
    if (see(m).phase.name === 'turn') choose(m, `at:${at}`);
    m.step(1 / 120);
  }
  return m;
}

it('the end is told as sentences, in no language yet: who won, and with how much', () => {
  expect(ended(2).view.ending).toEqual({ title: { key: 'winMatch' }, lines: [{ key: 'keptPoints', parts: { n: 1000 } }] });
  expect(ended(0).view.ending).toEqual({ title: { key: 'loseMatch' }, lines: [{ key: 'lostPoints' }] });
  expect(shellRules.words).toBe(WORDS);
});

it('the screen puts them into its own language, also after a switch, which is kept', () => {
  const ending = ended(2).view.ending!;
  const kept: Lang[] = [];
  let again = 0;
  const view = endingView(WORDS, ending, () => { again++; }, { lang: () => kept.at(-1) ?? 'en', keep: (l) => { kept.push(l); } });
  const root = view.root as unknown as Box;
  const text = (): string => root.textContent ?? '';
  expect(text()).toContain('You win!');
  expect(text()).toContain('1,000');
  expect(text()).toContain(WORDS.again[0]);
  root.all('lang')[0]!.click();
  expect(kept).toEqual(['id']);
  expect(text()).toContain('Kamu menang!');
  expect(text()).toContain('1.000');
  expect(text()).toContain(WORDS.again[1]);
  expect(text()).not.toContain('You win!');
  root.all('btn')[0]!.click();
  expect(again).toBe(1);
  view.note('Something else');
  expect(text()).toContain('Something else');
});

it('another screen has no button to play again', () => {
  const root = endingView(WORDS, ended(0).view.ending!, null, { lang: () => 'en', keep: () => {} }).root as unknown as Box;
  expect(root.all('btn')).toEqual([]);
  expect(root.textContent).toContain(tell(WORDS, { key: 'lostPoints' }, 'en'));
});

it('when it is over the board leaves the button for the language and who won to the panel', async () => {
  const { createShellBoard } = await import('../../../src/games/shell/board.ts');
  const b = createShellBoard({ lang: () => 'en', keep: () => {} });
  const m = ended(2);
  b.update(see(m), new Map());
  expect(phase('over')(see(m))).toBe(true);
  expect((b.root as unknown as Box).read('shell-corner')).toBeNull();
  expect((b.root as unknown as Box).read('shell-call'), 'the panel says it').toBeNull();
});
