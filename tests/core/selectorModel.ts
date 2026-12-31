import type { Game } from '../../src/core/game.ts';
import { mayCalibrate, mayStart, modeForGame, slotCards, specialNow } from '../../src/core/helpers.ts';
import { Lobby } from '../../src/core/lobby.ts';
import type { SelectorModel } from '../../src/core/selector.ts';
import { archery, badminton, bowling, shell, sword, tennis } from '../../src/games/index.ts';

/** A wall of so many games, however many there are by now. */
export const SIX = [tennis, badminton, bowling, archery, sword, shell];

export function lobbyOf(...people: string[]): Lobby {
  const l = new Lobby();
  for (const n of people) { l.join(n, n, '1.19'); l.setReady(n, true); }
  return l;
}

/** What the host's page shows for `game` and these people. */
export function model(game: Game, lobby: Lobby, more: Partial<SelectorModel> = {}): SelectorModel {
  lobby.setGame(game.id, game.defaultLength);
  lobby.fit((m) => modeForGame(m, game.soloPair === true, game.each === true, game.two === true));
  const cal = game.calibration ? mayCalibrate(lobby) : null;
  return {
    room: 'ABCD', url: 'http://10.0.0.2/join?room=ABCD', qr: 'data:', mode: lobby.mode, difficulty: lobby.difficulty,
    games: SIX.includes(game) ? SIX : [...SIX, game], sport: game, lately: [], lengths: game.lengths, lengthTitle: game.lengthTitle, length: lobby.length,
    ...(game.special && specialNow(lobby, game.special).offered ? { special: { chosen: lobby.special } } : {}),
    slots: slotCards(lobby, () => 20), bench: lobby.bench().map((p) => p.name), canStart: mayStart(lobby, game),
    calibrate: cal && (cal.ok ? { ok: true, who: cal.who.name, keys: cal.who.clientId.startsWith('kb-') } : { ok: false, reason: cal.reason }), settingUp: false,
    pair: game.soloPair === true, each: game.each === true, two: game.two === true,
    untimed: false, note: null, screenDelay: 40, standStill: false, showStats: true, friendDirect: true, keepAwake: true, slow: null, screenUrl: 'http://10.0.0.2/?room=ABCD', screens: 0, online: { state: 'off' }, ...more,
  };
}
