import { TEAM_NAME, type Game, type GameConfig, type GameEvent, type GameMatch, type GameRules, type GameView, type HitKind, type CourtInput } from '../../core/game.ts';
import type { ShotType } from '../../shared/protocol.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { AI } from './ai.ts';
import { blendTennis } from './blend.ts';
import { tennisCalibration } from './calibration.ts';
import { createTennisScene } from './render/scene.ts';
import { Match, type MatchEvent, type MatchView, type PlayerInput } from './match.ts';
import { teamPoints } from './scoring.ts';
import { OFF_BALANCE, SMASH_POWER } from './pressure.ts';
import { MOVE, SERVE_RUN } from './players.ts';
import { AIM, HIT, SERVE, SERVE_TIERS, SPEED_CAP, type Quality, type Timing } from './shot.ts';

/** A rally shot leaving the racket at least this fast is hard, m/s: about 2% of the AI’s on Normal, 14% on Hard, and a third or more of a human's full-power swings. */
export const HARD_HIT = 30;

/** The label shown above a hitter. An on-time swing is only weak when it was on the wrong side. */
export function timingText(quality: Quality, timing: Timing): string {
  if (quality === 'perfect') return 'NICE!';
  if (timing === 'early') return 'EARLY';
  if (timing === 'late') return 'LATE';
  return 'WRONG SIDE';
}

const KIND_LABEL: Partial<Record<HitKind, string>> = { save: 'GREAT SAVE!', offBalance: 'OFF BALANCE' };

function hitLabel(e: Extract<MatchEvent, { type: 'hit' }>): string {
  if (e.serve && e.quality === 'perfect') return 'POWER SERVE';
  if (e.kind === 'smash' && e.quality === 'perfect') return 'SMASH!';
  return (e.kind && KIND_LABEL[e.kind]) ?? timingText(e.quality, e.timing);
}

const SHOTS: readonly string[] = ['flat', 'topspin', 'lob', 'slice'];

function toTennisInput(i: CourtInput): PlayerInput {
  if (i.kind === 'serveReady') return i;
  const shot: ShotType = i.shot !== undefined && SHOTS.includes(i.shot) ? (i.shot as ShotType) : 'flat';
  return { kind: 'swing', ageSec: i.ageSec, arrivedMs: i.arrivedMs, power: i.power, side: i.side, shot, tip: i.tip, point: i.point, head: i.head, way: i.way, steer: i.steer, ...(i.lane ? { lane: i.lane } : {}) };
}

function toGameEvents(e: MatchEvent): GameEvent[] {
  switch (e.type) {
    case 'hit': {
      const power = e.serve && e.quality === 'perfect';
      return [{
        type: 'hit', slot: e.slot, quality: e.quality, pos: e.pos,
        label: hitLabel(e),
        hard: e.serve ? power : e.kind === 'smash' || (!e.kind && e.speed >= HARD_HIT),
        ...(e.kind ? { kind: e.kind } : {}),
      }];
    }
    case 'swingMissed': return [e];
    case 'bounce': return [{ type: 'fx', name: 'bounce', pos: e.pos, data: { inside: e.inside } }];
    case 'net': return [{ type: 'fx', name: 'net' }];
    case 'fault': return [{ type: 'toast', text: e.n === 1 ? 'Fault' : 'Double fault' }];
    case 'let': return [{ type: 'toast', text: 'Let' }];
    case 'game': return [{ type: 'toast', text: `Game ${TEAM_NAME[e.team]}` }];
    case 'point': return [{ type: 'point', team: e.team }];
    case 'match': return [{ type: 'match', team: e.team }];
  }
}

function toGameView(m: Match): GameView {
  const { view: v, told } = m;
  const waiting = v.phase === 'serveWait';
  return {
    phase: v.phase,
    clock: m.time,
    replay: m.replay,
    serveWaitSlot: waiting ? v.serverSlot : null,
    serveLater: waiting && m.settling,
    atServeBoundary: waiting,
    paused: v.paused,
    players: v.players.map((p) => ({ slot: p.slot, team: p.team, pos: p.pos, swinging: p.swinging, owner: p.owner, stumble: p.stumble, goal: p.target })),
    scoreLabel: `${v.gamesLabel}  ${v.pointLabel}`,
    hudScore: { games: told.games, points: teamPoints(told), serving: v.serverSlot < 2 ? 0 : 1 },
    resultLabel: v.gamesLabel,
    winner: v.score.winner,
    ball: v.ballVisible && v.ball ? v.ball.pos : null,
    contact: v.contact,
    landing: v.landing,
    threat: v.threat,
    chance: v.chance,
    scene: v,
  };
}

/** Tennis behind the game-neutral match interface. `cfg.length` is the games needed to win. */
export function tennisMatch(cfg: GameConfig): GameMatch {
  return behind(new Match({
    mode: cfg.mode,
    gamesToWin: cfg.length as 1 | 2 | 3,
    controllers: cfg.controllers,
    pair: cfg.pair,
    difficulty: cfg.difficulty,
    seed: cfg.seed,
    screenDelay: cfg.screenDelay,
    log: cfg.log,
  }));
}

/** `m` as the rest of the game sees it. */
export function behind(m: Match): GameMatch {
  return {
    get view() { return toGameView(m); },
    input: (slot, i) => { if (i.kind === 'swing' || i.kind === 'serveReady') m.input(slot, toTennisInput(i)); },
    step: (dt, nowMs) => m.step(dt, nowMs).flatMap(toGameEvents),
    setPaused: (p) => m.setPaused(p),
    setController: (slot, c) => m.setController(slot, c),
    setReach: (slot, r) => m.setReach(slot, r),
  };
}

/** Everything but the scene. */
export const tennisRules: GameRules = {
  id: 'tennis',
  name: 'Tennis',
  kind: 'sports',
  line: 'Swing your phone like a racket.',
  indonesian: { name: 'Tenis', line: 'Ayunkan ponselmu seperti raket.' },
  lengths: [{ value: 1, label: '1 game' }, { value: 2, label: '3 games' }, { value: 3, label: '5 games' }],
  defaultLength: 2,
  lengthTitle: 'Games',
  serve: 'toss',
  soloPair: true,
  guide: [
    { clip: 'still', text: 'To set up: top edge up, its screen to this screen, its camera to you. Keep still until it buzzes, then do what it says.' },
    { clip: 'grip', text: 'The bottom end is the handle. The top edge, by the camera, is the racket\u2019s head.' },
    { clip: 'sides', text: 'A racket has two sides: the screen or the back may face the ball.' },
    { clip: 'forehand', text: 'Swing as the ball reaches you. The side that hits it faces where it will go.' },
  ],
  calibration: tennisCalibration,
  createMatch: tennisMatch,
  blend: blendTennis as SceneBlend,
  // `transitGrace` is part of a player's reach now (core/reach.ts), and stays here so that the matches from before are put together with the ones since.
  tuning: (d) => ({ ai: AI[d], hit: { ...HIT, transitGrace: 0.15 }, serve: SERVE, serveTiers: SERVE_TIERS, speedCap: SPEED_CAP, aim: AIM, move: { ...MOVE, serveRun: SERVE_RUN }, offBalance: OFF_BALANCE, smashPower: SMASH_POWER }),
};

export const tennis: Game = { ...tennisRules, load: () => loadPeople('court'), createScene: createTennisScene };
