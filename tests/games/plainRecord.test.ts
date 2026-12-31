import { expect, it } from 'vitest';
import { PLAIN } from '../../server/report-plain.ts';
import { parseSaveMatch } from '../../src/shared/matchData.ts';
import { NEW, plainMatch } from './plainPlay.ts';

it.each(NEW.map((g) => g.id))('a match of %s can be stored as a whole, with who won', (id) => {
  const { head, label } = plainMatch(id);
  expect(head).toMatchObject({ ended: 'finished', game: id, score: label });
  const each = NEW.find((g) => g.id === id)!.each;
  if (each) expect(head.players.every((p) => p.total !== null)).toBe(true);
  else expect([0, 1]).toContain(head.winner);
  expect(parseSaveMatch({ id: '00000000-0000-4000-8000-000000000001', age: 1, head: JSON.parse(JSON.stringify(head)) })).not.toBeNull();
});

it('the report has a name for each of them', () => {
  expect(Object.keys(PLAIN).sort()).toEqual(NEW.map((g) => g.id).sort());
  for (const g of NEW) expect(PLAIN[g.id]).toBe(g.name);
});
