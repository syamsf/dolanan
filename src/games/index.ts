import type { Game } from '../core/game.ts';
import { namesOf } from '../core/helpers.ts';
import { archery } from './archery/index.ts';
import { badminton } from './badminton/index.ts';
import { basket } from './basket/index.ts';
import { batting } from './batting/index.ts';
import { bowling } from './bowling/index.ts';
import { boxing } from './boxing/index.ts';
import { gasing } from './gasing/index.ts';
import { golf } from './golf/index.ts';
import { hoops } from './hoops/index.ts';
import { kelereng } from './kelereng/index.ts';
import { padel } from './padel/index.ts';
import { penalty } from './penalty/index.ts';
import { pickle } from './pickle/index.ts';
import { ping } from './ping/index.ts';
import { pool } from './pool/index.ts';
import { sendok } from './sendok/index.ts';
import { shell } from './shell/lazy.ts';
import { sword } from './sword/index.ts';
import { tambang } from './tambang/index.ts';
import { tennis } from './tennis/index.ts';
import { volley } from './volley/index.ts';

export { archery, badminton, basket, batting, bowling, boxing, gasing, golf, hoops, kelereng, padel, penalty, pickle, ping, pool, sendok, shell, sword, tambang, tennis, volley };
export const GAMES: readonly Game[] = [tennis, badminton, pickle, padel, ping, volley, basket, hoops, penalty, batting, boxing, bowling, golf, archery, sword, gasing, kelereng, tambang, sendok, pool, shell];
/** What each is called, for sentences with a `game` in them. */
export const GAME_NAMES = namesOf(GAMES);
