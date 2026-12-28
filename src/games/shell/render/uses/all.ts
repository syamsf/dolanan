import type { ItemKind } from '../../rules.ts';
import { Adding } from './adding.ts';
import { Cuffing } from './cuffing.ts';
import { Drinking } from './drinking.ts';
import { Driving } from './driving.ts';
import { Laying } from './laying.ts';
import { Looking } from './looking.ts';
import { Mixing } from './mixing.ts';
import { Opening } from './opening.ts';
import { Pouring } from './pouring.ts';
import { Ringing } from './ringing.ts';
import { Rolling } from './rolling.ts';
import { Rubbing } from './rubbing.ts';
import { Shaking } from './shaking.ts';
import { Snatching } from './snatching.ts';
import { Squeezing } from './squeezing.ts';
import { Striking } from './striking.ts';
import { Throwing } from './throwing.ts';
import { Tossing } from './tossing.ts';
import { Turning } from './turning.ts';
import type { Use } from './use.ts';
import { Writing } from './writing.ts';

/** How each thing is used, but for the saw, which needs the gun too: see sawing.ts. */
export const USES: Record<Exclude<ItemKind, 'saw'>, () => Use> = {
  magnifier: () => new Looking(), tea: () => new Drinking(), matches: () => new Striking(), cuffs: () => new Cuffing(), coin: () => new Tossing(),
  card: () => new Turning(), glove: () => new Snatching(), remedy: () => new Shaking(), bell: () => new Ringing(),
  mirror: () => new Laying(), cracker: () => new Laying(), driver: () => new Driving(), shaker: () => new Mixing(), spare: () => new Adding(), oil: () => new Pouring(),
  dice: () => new Rolling(), bag: () => new Opening(), carbon: () => new Rubbing(), chili: () => new Throwing(), doll: () => new Squeezing(), chalk: () => new Writing(),
};
