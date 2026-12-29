import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { ItemKind } from '../../src/core/game.ts';
import { hardestOf, KINDS, mixesOf, mixOf, usedSay } from '../../src/core/items.ts';
import { tell } from '../../src/core/lang.ts';
import { WORDS } from '../../src/core/words.ts';

it.each([
  [['fire'], 'Fire!', 'Api!'],
  [['wind', 'twin'], 'Storm!', 'Badai!'],
  [['twin', 'wind'], 'Storm!', 'Badai!'],
  [['fire', 'fire'], 'Meteor!', 'Meteor!'],
  [['glue', 'fire'], 'Trap!', 'Jebakan!'],
  [['twin', 'twin'], 'Mirage!', 'Fatamorgana!'],
  [['fire', 'wind'], 'Fire + Wind!', 'Api + Angin!'],
  [['glue', 'glue'], 'Double Glue!', 'Lem ganda!'],
] as [ItemKind[], string, string][])('%s is called that when it is used', (items, en, id) => {
  expect([tell(WORDS, usedSay(items), 'en'), tell(WORDS, usedSay(items), 'id')]).toEqual([en, id]);
});

it('the guide has them all, each with its own mixes', () => {
  expect(KINDS).toEqual(['fire', 'wind', 'twin', 'glue']);
  expect(mixesOf('fire')).toEqual([{ mix: 'meteor', with: 'fire' }, { mix: 'trap', with: 'glue' }]);
  expect(mixesOf('wind')).toEqual([{ mix: 'storm', with: 'twin' }]);
  expect(mixesOf('twin')).toEqual([{ mix: 'storm', with: 'wind' }, { mix: 'mirage', with: 'twin' }]);
  for (const k of KINDS) for (const m of mixesOf(k)) expect(mixOf([m.with, k])).toBe(m.mix);
});

it('of two, the answer is to the one that hides more', () => {
  expect([hardestOf(['fire', 'glue']), hardestOf(['twin', 'wind']), hardestOf(['twin', 'fire']), hardestOf([])]).toEqual(['fire', 'wind', 'twin', null]);
});

it('each has an icon and a colour of its own', () => {
  const css = readFileSync(new URL('../../src/host/style.css', import.meta.url), 'utf8');
  const looks = KINDS.map((k) => new RegExp(`^\\.item-${k} \\{ --tint: (#[0-9a-f]{6}); --icon: (url\\("data:[^"]+"\\)); \\}$`, 'm').exec(css)?.slice(1));
  expect(looks.every(Boolean), 'in style.css').toBe(true);
  expect(new Set(looks.flat()).size).toBe(2 * KINDS.length);
});
