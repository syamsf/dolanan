import type { Hands } from '../tips.ts';
import type { View } from '../follow.ts';
import type { Say } from '../lang.ts';
import type { Mode } from '../lobby.ts';
import type { GameEvent, GameView } from '../game.ts';
import type { Standing } from '../session.ts';
import type { Chip } from '../ui.ts';
import type { PhoneLine, PhoneSay } from '../../shared/protocol.ts';

/** What another screen shows around the match itself. All times of these messages are in ms, on the laptop's clock unless said otherwise. */
export interface About {
  /** The sport, by its id. */
  game: string;
  /** Another number, another match. */
  match: number;
  stage: 'lobby' | 'match' | 'results';
  /** The pictures of this screen. */
  views: readonly View[];
  /** What to call the player in each slot, and each side on the scoreboard. */
  names: readonly (readonly [number, string])[];
  teams: readonly [string, string];
  /** The slots played by people in front of this screen. */
  here: readonly number[];
  chips: readonly Chip[];
  /** How they use their items, for each side; in a match with items only. */
  hands?: readonly [Hands, Hands];
  /** ... or for each player, where everyone plays for themselves. */
  ownHands?: readonly (readonly [number, Hands])[];
  /** Someone in front of it plays against the computer, alone (see callouts.ts). */
  solo: boolean;
  /** Everyone in the lobby; `here`: at this screen. */
  players: readonly { name: string; slot: number; here: boolean }[];
  /** In a match: whose seat waits for them, when nobody plays at this screen. They may have opened it anew. */
  seats?: readonly string[];
  /** How it will be played, for the lobby. */
  mode: Mode;
  /** Why the match stands still. */
  waiting: Say | null;
  /** On the results. */
  title: string;
  result: string | readonly Standing[];
  ending?: GameView['ending'];
}

/** From the laptop to another screen, through the relay. */
export type ToScreen =
  | { type: 'about'; about: About }
  /** What the match looks like at `at`. */
  | { type: 'moment'; at: number; view: GameView }
  | { type: 'events'; at: number; events: readonly GameEvent[] }
  /** The answer to `got`: its `s`, and the time here. */
  | { type: 'clock'; s: number; h: number }
  | PhoneLine
  | PhoneSay;
