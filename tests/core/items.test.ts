import { expect, it } from 'vitest';
import type { ItemKind } from '../../src/core/game.ts';
import { usedSay } from '../../src/core/items.ts';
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
