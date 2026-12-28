import { beforeAll, describe, it } from 'vitest';
import { byEach, TWELVE } from './later.ts';
import { people } from './round.ts';

beforeAll(people, 60_000);

describe('the twelve later things, by each of four: right in every picture', () => {
  it.each(TWELVE)('%s', (kind) => byEach(kind, 4), 120_000);
});
