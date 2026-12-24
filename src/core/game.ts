import type { HitKind } from '../shared/protocol.ts';
import type { Lane } from './aim.ts';
import type { Object3D } from 'three';
import type { Calibration } from './calibration.ts';
import type { MatchLog } from './matchlog.ts';
import type { Difficulty } from './types.ts';
import type { Vec3 } from './vec.ts';

export type { Difficulty };
export type Quality = 'perfect' | 'good' | 'weak';
export type { HitKind };
export const TEAM_NAME = ['Team A', 'Team B'] as const;

export interface CameraPose { pos: Vec3; look: Vec3; fov: number }

export interface GameConfig {
  mode: 'singles' | 'doubles';
  length: number;
  controllers: Record<number, 'human' | 'ai'>;
  /** Solo 2v2: one person swings for both players of team 0. */
  pair?: boolean;
  difficulty: Difficulty;
  seed: number;
  /** How late the screen shows the picture, s: a human's swing is judged as made that much earlier. */
  screenDelay?: number;
  /** Told what happens, for the record; it never changes the match. */
  log?: MatchLog;
}

export type PlayerInput =
  | {
    kind: 'swing'; ageSec: number; arrivedMs?: number; power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number;
    /** The player's learned aim this swing's direction matches (core/aim.ts); absent = aim by timing. */
    lane?: Lane;
    /** The player asked for a drop shot (the button on the phone). */
    drop?: boolean;
    /** Where the racket pointed, degrees from forward; for the record only (`lane` is what counts). */
    point?: number;
  }
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };

/** `stumble`: how much of a stumble is left, 1 just after an off-balance hit down to 0. */
/** `goal`: where the player is running to. */
export interface CorePlayerView { slot: number; team: 0 | 1; pos: Vec3; swinging: number; owner: boolean; stumble?: number; goal?: Vec3 }

/**
 * The next hit: who plays it, how long until the ideal moment (negative once past) and where. A swing
 * within `perfectSec` of that moment is perfect. `swung`: its one judged swing is already made.
 * `planned`: when and where the racket will really meet the ball, once that is settled: for the computer from
 * the start, unless it has to wait for the ball to be playable; for a person once their swing is made. With `miss`
 * that is where the computer swings in vain. `fooled`: the computer still stands there, taken in by the last shot.
 */
export interface ContactView { slot: number; inSec: number; pos: Vec3; perfectSec: number; swung: boolean; planned?: { inSec: number; pos: Vec3; miss?: true } | null; fooled?: true }

/** The scoreboard, team A first. `games` is null in a sport without them. */
export interface HudScore { games: [number, number] | null; points: [string, string]; serving: 0 | 1 }

export interface GameView {
  phase: string;
  /** Slot asked to serve now, else null. */
  serveWaitSlot: number | null;
  /** Safe moment for a rejoining human to take a slot back. */
  atServeBoundary: boolean;
  paused: boolean;
  players: CorePlayerView[];
  /** Phone score line. */
  scoreLabel: string;
  hudScore: HudScore;
  /** Results screen score. */
  resultLabel: string;
  winner: 0 | 1 | null;
  /** Where the ball or shuttle is, while there is one. */
  ball: Vec3 | null;
  contact: ContactView | null;
  /** Where the shot in flight first comes down on the other side; null once down, or if it never gets there. */
  landing: { team: 0 | 1; pos: Vec3 } | null;
  /** An AI player about to smash, and how long until it swings. */
  threat: { slot: number; inSec: number } | null;
  /** The player about to get a weak shot they can punish. */
  chance?: number | null;
  /** The game's own view, for its GameScene. */
  scene: unknown;
}

export type GameEvent =
  /** `hard`: a shot worth celebrating (a smash, say). `pos`: where the ball left the racket. */
  | { type: 'hit'; slot: number; quality: Quality; label: string; hard: boolean; pos: Vec3; kind?: HitKind }
  | { type: 'swingMissed'; slot: number; why: 'early' | 'late' | 'lag' }
  | { type: 'toast'; text: string }
  | { type: 'point'; team: 0 | 1 }
  | { type: 'match'; team: 0 | 1 }
  | { type: 'fx'; name: string; pos?: Vec3; data?: unknown };

export interface GameMatch {
  readonly view: GameView;
  input(slot: number, i: PlayerInput): void;
  step(dt: number, nowMs?: number): GameEvent[];
  setPaused(p: boolean): void;
  setController(slot: number, c: 'human' | 'ai'): void;
}

export type SoundCue = 'bounce' | 'net';

/**
 * The core plays the hit sound for `hit` (by quality and hardness) and the cheer for `point` itself;
 * `sound` maps only `fx` events.
 */
export interface GameScene {
  readonly root: Object3D;
  /** The colour far away, and how far off things start and finish fading into it, m. */
  readonly sky: { background: string; fogNear: number; fogFar: number };
  /** The colour of the trail behind the ball. */
  readonly trail: string;
  /** Its origin is the hand; its +y runs from the grip to the head. */
  racket(): Object3D;
  /** How a serve starts: hit out of the hand, or tossed up first. */
  readonly serve: 'hand' | 'toss';
  /** Where the server holds the ball before serving, as it is drawn; null when nobody does. */
  held(view: unknown): Vec3 | null;
  /** `solo` follows the player in slot 0: `at` is where to look after (see soloFocus). */
  cameras: { solo: (at: Vec3) => CameraPose; broadcast: CameraPose };
  update(view: unknown, dt: number): void;
  onEvent(e: GameEvent): void;
  sound(e: GameEvent): SoundCue | null;
}

export interface Game {
  id: string;
  name: string;
  lengths: { value: number; label: string }[];
  defaultLength: number;
  lengthTitle?: string;
  serve: 'toss' | 'swing';
  createMatch(cfg: GameConfig): GameMatch;
  createScene(): GameScene;
  /** The phone shows a drop-shot button. */
  dropShot?: true;
  /** One person can play for a whole pair against two AI players. */
  soloPair?: true;
  /** The AI settings and tuning numbers a match at this level is played with, for the record. */
  tuning?: (d: Difficulty) => unknown;
  /** Guided calibration for this game, if it has one. */
  calibration?: Calibration;
}

/** A game without its scene: what the session needs (and what exists before a game's scene is written). */
export type GameRules = Omit<Game, 'createScene'>;
