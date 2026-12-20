import type { Lane } from './aim.ts';
import type { Object3D } from 'three';
import type { Calibration } from './calibration.ts';
import type { Difficulty } from './types.ts';
import type { Vec3 } from './vec.ts';

export type { Difficulty };
export type Quality = 'perfect' | 'good' | 'weak';
export const TEAM_NAME = ['Team A', 'Team B'] as const;

export interface CameraPose { pos: Vec3; look: Vec3; fov: number }

export interface GameConfig {
  mode: 'singles' | 'doubles';
  length: number;
  controllers: Record<number, 'human' | 'ai'>;
  difficulty: Difficulty;
  seed: number;
}

export type PlayerInput =
  | {
    kind: 'swing'; ageSec: number; arrivedMs?: number; power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number;
    /** The player's learned aim this swing's direction matches (core/aim.ts); absent = aim by timing. */
    lane?: Lane;
  }
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };

export interface CorePlayerView { slot: number; team: 0 | 1; pos: Vec3; swinging: number; owner: boolean }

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
  /** The HUD's two score boxes. */
  hudScore: [string, string];
  /** Results screen score. */
  resultLabel: string;
  winner: 0 | 1 | null;
  /** The game's own view, for its GameScene. */
  scene: unknown;
}

export type GameEvent =
  | { type: 'hit'; slot: number; quality: Quality; label: string }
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
 * The core plays the hit sound for `hit` (by quality) and the cheer for `point` itself;
 * `sound` maps only `fx` events.
 */
export interface GameScene {
  readonly root: Object3D;
  racket(): Object3D;
  cameras: { solo: CameraPose; broadcast: CameraPose };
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
  /** Guided calibration for this game, if it has one. */
  calibration?: Calibration;
}

/** A game without its scene: what the session needs (and what exists before a game's scene is written). */
export type GameRules = Omit<Game, 'createScene'>;
