import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { seatsOf } from '../../src/core/helpers.ts';
import { GAMES, shell, sword, tennis } from '../../src/games/index.ts';

/** Width and height of a JPEG, from its first start-of-frame. */
function sizeOf(b: Buffer): [w: number, h: number] {
  expect(b.readUInt16BE(0)).toBe(0xffd8);
  for (let at = 2; at < b.length;) {
    const mark = b[at + 1]!;
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
    at += 2 + b.readUInt16BE(at + 2);
  }
  throw new Error('no picture in it');
}

it.each(GAMES.map((g) => [g.id, g] as const))('%s says what it is, in both languages, and has its pictures', (id, g) => {
  expect(['sports', 'traditional', 'table']).toContain(g.kind);
  for (const line of [g.line, g.indonesian.line]) {
    expect(line.length).toBeGreaterThan(9);
    expect(line.length).toBeLessThanOrEqual(52);
  }
  expect(g.indonesian.line).not.toBe(g.line);
  for (const [name, size, most] of [['tile', [640, 480], 60_000], ['panel', [1120, 630], 150_000]] as const) {
    const file = readFileSync(new URL(`../../src/games/${id}/${name}.jpg`, import.meta.url));
    expect(sizeOf(file), name).toEqual(size);
    expect(file.length, name).toBeLessThanOrEqual(most);
  }
});

it('Billiards and Last Shell are games for the table, gasing, kelereng, tarik tambang and balap kelereng are traditional ones, the others are sports', () => {
  expect(GAMES.filter((g) => g.kind === 'table').map((g) => g.id)).toEqual(['pool', shell.id]);
  expect(GAMES.filter((g) => g.kind === 'traditional').map((g) => g.id)).toEqual(['gasing', 'kelereng', 'tambang', 'sendok']);
  expect(GAMES.filter((g) => g.kind === 'sports').length).toBeGreaterThanOrEqual(5);
});

it('knows how many can play', () => {
  expect([seatsOf(sword), seatsOf(tennis), seatsOf(shell)]).toEqual([2, 4, 4]);
});
