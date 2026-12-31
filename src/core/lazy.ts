import { NoCode } from './fetching.ts';
import type { Game } from './game.ts';

/** What of a game is only needed once it is played. */
export type GameParts = Pick<Game, 'createMatch' | 'createScene' | 'blend' | 'createBoard' | 'tuning' | 'load' | 'words' | 'table'>;

/** A game whose code is fetched only when it is picked: all games together would be a lot for the first page. `about`: what the wall says of it; `table`: it is one at a table. */
export function onDemand(about: Omit<Game, keyof GameParts | 'code'>, get: () => Promise<{ parts: GameParts }>, table = false): Game {
  let parts: GameParts | null = null;
  const own = (): GameParts => {
    if (!parts) throw new Error(`${about.name} is played before it was fetched`);
    return parts;
  };
  const code = async (): Promise<void> => {
    try {
      parts ??= (await get()).parts;
    } catch (cause) {
      throw new NoCode(`the code of ${about.name}`, { cause });
    }
  };
  return {
    ...about,
    code,
    load: async () => { await code(); await own().load?.(); },
    createMatch: (cfg) => own().createMatch(cfg),
    createScene: () => own().createScene(),
    blend: (...a) => own().blend(...a),
    ...(table ? { table: { hand: () => own().table!.hand() } } : {}),
    get words() { return parts?.words; },
    get createBoard() { return parts?.createBoard; },
    get tuning() { return parts?.tuning; },
  } as Game;
}
