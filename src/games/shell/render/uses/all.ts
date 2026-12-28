import type { ItemKind } from '../../rules.ts';
import { Cuffing } from './cuffing.ts';
import { Drinking } from './drinking.ts';
import { Looking } from './looking.ts';
import { Shaking } from './shaking.ts';
import { Snatching } from './snatching.ts';
import { Striking } from './striking.ts';
import { Tossing } from './tossing.ts';
import { Turning } from './turning.ts';
import type { Use } from './use.ts';

/** How each thing is used, but for the saw, which needs the gun too: see sawing.ts. */
export const USES: Record<Exclude<ItemKind, 'saw'>, () => Use> = {
  magnifier: () => new Looking(), tea: () => new Drinking(), matches: () => new Striking(), cuffs: () => new Cuffing(), coin: () => new Tossing(),
  card: () => new Turning(), glove: () => new Snatching(), remedy: () => new Shaking(),
  mirror: () => new Tossing(), cracker: () => new Tossing(), driver: () => new Tossing(), shaker: () => new Tossing(), spare: () => new Tossing(), oil: () => new Tossing(),
  dice: () => new Tossing(), bag: () => new Tossing(), carbon: () => new Tossing(), chili: () => new Tossing(), doll: () => new Tossing(), chalk: () => new Tossing(),
};
