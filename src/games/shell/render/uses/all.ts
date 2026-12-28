import type { ItemKind } from '../../rules.ts';
import { Cuffing } from './cuffing.ts';
import { Drinking } from './drinking.ts';
import { Looking } from './looking.ts';
import { Striking } from './striking.ts';
import { Tossing } from './tossing.ts';
import type { Use } from './use.ts';

/** How each thing is used, but for the saw, which needs the gun too: see sawing.ts. */
export const USES: Partial<Record<ItemKind, () => Use>> = {
  magnifier: () => new Looking(), tea: () => new Drinking(), matches: () => new Striking(), cuffs: () => new Cuffing(), coin: () => new Tossing(),
};
