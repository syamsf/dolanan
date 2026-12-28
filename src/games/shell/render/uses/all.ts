import type { ItemKind } from '../../rules.ts';
import { Adding } from './adding.ts';
import { Cuffing } from './cuffing.ts';
import { Drinking } from './drinking.ts';
import { Driving } from './driving.ts';
import { Looking } from './looking.ts';
import { Mixing } from './mixing.ts';
import { Pouring } from './pouring.ts';
import { Shaking } from './shaking.ts';
import { Snatching } from './snatching.ts';
import { Striking } from './striking.ts';
import { Tossing } from './tossing.ts';
import { Turning } from './turning.ts';
import type { Use } from './use.ts';
import { Writing } from './writing.ts';

/** How each thing is used, but for the saw, which needs the gun too: see sawing.ts. */
export const USES: Record<Exclude<ItemKind, 'saw'>, () => Use> = {
  magnifier: () => new Looking(), tea: () => new Drinking(), matches: () => new Striking(), cuffs: () => new Cuffing(), coin: () => new Tossing(),
  card: () => new Turning(), glove: () => new Snatching(), remedy: () => new Shaking(),
  mirror: () => new Tossing(), cracker: () => new Tossing(), driver: () => new Driving(), shaker: () => new Mixing(), spare: () => new Adding(), oil: () => new Pouring(),
  dice: () => new Tossing(), bag: () => new Tossing(), carbon: () => new Tossing(), chili: () => new Tossing(), doll: () => new Tossing(), chalk: () => new Writing(),
};
