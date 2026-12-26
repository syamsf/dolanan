import type { Lane } from '../../core/aim.ts';
import type { ContactView, GameView, HitKind } from '../../core/game.ts';
import type { ShotType, SwingSide } from '../../shared/protocol.ts';
import { WINDUP_HOLD_S, mayBeWindUp, supersedes } from '../../core/windup.ts';
import { AI, planAiSwing } from './ai.ts';
import { isBallDead, PHYS, simulate, stepBall, type Ball } from './ball.ts';
import { teamOfZ } from './court.ts';
import { Flight, type FlightOutcome } from './flight.ts';
import {
  chooseOwner,
  createPlayers,
  FRONT_MIN_NET,
  homePosition,
  MOVE,
  movePlayers,
  type Contact,
  type Limits,
  type Player,
} from './players.ts';
import { isOffBalance, netTarget, OFF_BALANCE, SMASH_POWER, strain, strainFree, weakTarget } from './pressure.ts';
import type { MatchLog } from '../../core/matchlog.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { holdOf, near, type Reach } from '../../core/reach.ts';
import { REPLAY, Replays, type ReplayView } from '../../core/replay.ts';
import { ranTo } from '../../core/run.ts';
import { createScore, gamesLabel, pointLabel, pointWon, serveSide, type Score } from './scoring.ts';
import { AiServer, placeForServe, TOSS_APEX, tossBall, tossDropped } from './serve.ts';
import { HIT, resolveHit, resolveServe, SERVE, solveLaunch, solveWeakLob, type HitResult, type Quality, type Timing } from './shot.ts';
import type { Difficulty } from '../../core/types.ts';
import { dist2D, v3, type Vec3 } from '../../core/vec.ts';

export interface MatchConfig {
  mode: 'singles' | 'doubles';
  gamesToWin: 1 | 2 | 3;
  controllers: Record<number, 'human' | 'ai'>;
  /** One person swings for both players of team 0 (solo 2v2). */
  pair?: boolean;
  difficulty: Difficulty;
  seed: number;
  /** See GameConfig. */
  screenDelay?: number;
  log?: MatchLog;
}

export type PlayerInput =
  | { kind: 'swing'; ageSec: number; /** host clock (ms) when it arrived; see `step` */ arrivedMs?: number; power: number; side: SwingSide; shot: ShotType; /** the player's learned aim; absent = timing */ lane?: Lane; /** for the record only */ tip?: number; point?: number; head?: number; way?: number; steer?: number }
  /** `ageSec`: how long ago the toss flick happened (network lag); the toss is back-dated by up to TOSS_BACKDATE_MAX. */
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };

export type Phase = 'serveWait' | 'toss' | 'rally' | 'pointOver' | 'matchOver';

export type PointReason = 'out' | 'net' | 'doubleBounce' | 'doubleFault' | 'dead';

export type MatchEvent =
  /** `pos`: where racket met ball. */
  | { type: 'hit'; slot: number; quality: Quality; timing: Timing; pos: Vec3; serve: boolean; speed: number; kind?: HitKind }
  /**
   * A human owner's swing didn't count. `early`: before the timing window (ignored; the swing for
   * this ball is still to come). `late`: after the window. `lag`: on time on the phone, but it
   * arrived after the ball had gone past.
   */
  | { type: 'swingMissed'; slot: number; why: 'early' | 'late' | 'lag' }
  | { type: 'bounce'; pos: Vec3; inside: boolean }
  | { type: 'net' }
  | { type: 'fault'; n: 1 | 2 }
  | { type: 'let' }
  | { type: 'point'; team: 0 | 1; reason: PointReason }
  | { type: 'game'; team: 0 | 1 }
  | { type: 'match'; team: 0 | 1 };

export interface MatchView {
  phase: Phase;
  paused: boolean;
  ball: Ball | null;
  ballVisible: boolean;
  players: (Player & { swinging: number /* 0..1 anim phase, 0 = idle */; owner: boolean; stumble: number /* 1 just after an off-balance hit, down to 0 */ })[];
  serverSlot: number;
  score: Score;
  pointLabel: string;
  gamesLabel: string;
  contact: ContactView | null;
  landing: GameView['landing'];
  threat: GameView['threat'];
  /** Who gets to play a weak lob. */
  chance: number | null;
}

/** An AI's smash is announced at most this long before it swings, s. */
const THREAT_LEAD = 0.55;
/** In solo 2v2 the ball goes to whichever of your players leaves you this long to react, s: the most that either can. */
const PAIR_TIMES = [0.75, 0.6, 0.45] as const;
/** ... and their partner takes a ball that would stretch them if there at most this much later, s. */
const PAIR_COVER = 0.4;
/** A phone's clock may be off by so much, s. */
const TOSS_SPARE = 0.1;
const POINT_PAUSE = 1.5;
const SWING_ANIM = 0.35;
/** Rally states kept so a late-arriving human swing is judged where the ball was when it was swung. */
const HISTORY_SEC = 0.6;
/** Longer than any ball stays up, s. */
const FLIGHT_MAX = 8;
/**
 * Most a toss is back-dated to the phone's flick time. Lag up to this keeps the toss in step with
 * the player's hand; beyond it the toss starts late rather than appearing already near its apex.
 */
export const TOSS_BACKDATE_MAX = 0.3;
/**
 * A swing misses unless the ball is within MOVE.reach + this of the hitter (horizontally) ...
 * Humans get more: they can't steer their player, and their ±0.15 s aiming band must stay usable.
 */
const REACH_SLACK = { human: 2.0, ai: 1.0 } as const;
// A human swing inside the timing window strikes the ball at the latched contact (where the auto-run
// put the player), not where the ball happened to be when swung: off-time swings on fast or wide
// balls used to find the ball metres past the player and whiff. Timing still grades the shot.
/** ... and within the hitting heights widened by this. */
const HEIGHT_SLACK = 0.1;

interface Latch {
  slot: number;
  /** absolute sim time of the ideal contact */
  contactTime: number;
  expectedSide: 'fore' | 'back';
  /** Where the ball is then. */
  pos: Vec3;
  /** How hard it is to get there (see pressure.ts). */
  strain: number;
}

/** A pending AI action: fire at `at`, judged with timing error `dt`. */
interface AiSwing {
  slot: number;
  at: number;
  dt: number;
  power: number;
  shot: ShotType;
  smash: boolean;
  /** Where the ball is at `at`. */
  pos: Vec3;
  /** The ball wasn't legally playable when the swing came due. */
  deferred: boolean;
  /** Whether it will swing in vain, once worked out; for the drawing only. */
  miss?: boolean;
}

/** Ball and player positions at sim time `t`. */
interface Snapshot {
  t: number;
  ball: Ball;
  pos: Vec3[];
}

const cloneBall = (b: Ball): Ball => ({ pos: { ...b.pos }, vel: { ...b.vel }, spin: b.spin });
/** Where the ball will be in `sec`. */
function ballAfter(now: Ball, sec: number): Vec3 {
  let pos = { ...now.pos };
  simulate(now, sec, (b) => { pos = { ...b.pos }; });
  return pos;
}

/**
 * The AI's swing moment: the time (s after the hit) nearest `wanted`, within [lo, hi], at which the
 * ball is playable by `p` (hittable height, on its side, a front player off the net, after the
 * bounce for a serve return); with where the ball is then.
 */
function aiSwingPoint(
  launch: Ball,
  p: Player,
  serve: boolean,
  wanted: number,
  lo: number,
  hi: number,
): { t: number; pos: Vec3 } | null {
  let best: { t: number; pos: Vec3 } | null = null;
  let bounced = false;
  simulate(launch, hi, (b, t, ev) => {
    bounced ||= ev.some((e) => e.type === 'bounce' && teamOfZ(e.pos.z) === p.team);
    const ok =
      t >= lo &&
      b.pos.y >= MOVE.minHeight &&
      b.pos.y <= MOVE.maxHeight &&
      teamOfZ(b.pos.z) === p.team &&
      (p.role !== 'front' || Math.abs(b.pos.z) >= FRONT_MIN_NET) &&
      (!serve || bounced);
    if (ok && (!best || Math.abs(t - wanted) < Math.abs(best.t - wanted))) best = { t, pos: { ...b.pos } };
  });
  return best;
}

const inReach = (hitter: Vec3, ball: Vec3, slack: number): boolean =>
  dist2D(hitter, ball) <= MOVE.reach + slack &&
  ball.y >= MOVE.minHeight - HEIGHT_SLACK &&
  ball.y <= MOVE.maxHeight + HEIGHT_SLACK;

export class Match {
  private readonly cfg: MatchConfig;
  private readonly rng: Rng;
  private readonly ctrl: Record<number, 'human' | 'ai'>;
  private readonly players: Player[];
  private readonly flight: Flight;
  private readonly aiServer: AiServer;
  private score: Score;
  private phase: Phase = 'serveWait';
  private paused = false;
  private t = 0;
  private acc = 0;
  private ball: Ball | null = null;
  /** Where the shot in flight first bounces on the receivers' side, and when. */
  private landing: { team: 0 | 1; pos: Vec3; at: number } | null = null;
  private queue: { slot: number; i: PlayerInput }[] = [];
  private swingAt = new Map<number, number>();
  private history: Snapshot[] = [];

  // serve
  private faults = 0;
  private tossStart = 0;
  private serveStruck = false;

  // this rally
  private lastKind: HitKind | undefined;
  /** What the ball in flight was hit with. */
  private lastShot: ShotType | 'smash' | 'serve' = 'serve';
  /** The slots whose last hit was an off-balance one. */
  private readonly weak = new Set<number>();
  /** Until when a player stumbles, by slot. */
  private readonly stumbleEnd = new Map<number, number>();

  // since the last hit
  private owner: Latch | null = null;
  /** The latest owner latch, kept past the point's end so a swing arriving late can still be named late. */
  private lastLatch: Latch | null = null;
  /** Slots whose one judged swing for the current ball is spent (rally only; serves are exempt). */
  private attempted = new Set<number>();
  private aiSwing: AiSwing | null = null;
  /** An AI owner starts running to its contact only after its reaction time. */
  private pendingMove: { slot: number; at: number; target: Vec3 } | null = null;
  /** A human's early (in-window) swing, struck when the ball reaches the contact. */
  private pendingHuman: { slot: number; dt: number; power: number; side: SwingSide; shot: ShotType; lane?: Lane } | null = null;
  /** A serve swing that may be a wind-up, held until `until` for the real swing. */
  private pendingServe: { swingTime: number; power: number; side: SwingSide; until: number } | null = null;
  /** Owners already told their swing was early for the current ball (stray motions repeat). */
  private readonly warnedEarly = new Set<number>();

  // point over
  private readonly replays = new Replays();
  /** Until then a swing is still about the replay before this serve, and tosses no ball. */
  private deaf = -Infinity;
  /** The slot that hit last. */
  private hitter = 0;
  private pointAt = 0;
  private pointTeam: 0 | 1 = 0;

  /** On a late screen: how the point ended at `at`, ruled on at `until` unless the human owner's swing arrives first. */
  private ruled: { out: Extract<FlightOutcome, { kind: 'point' }>; at: number; until: number } | null = null;
  private readonly near: Reach;
  private readonly reach = new Map<number, Reach>();
  /** The latest anyone sees the match, s. */
  private latest: number;
  /** How long the match has stood still since the ball was last hit or tossed, s, for a swing on its way from another screen. */
  private stood = 0;

  constructor(cfg: MatchConfig) {
    this.near = near(cfg.screenDelay ?? 0);
    this.latest = this.near.delay;
    this.cfg = cfg;
    this.rng = createRng(cfg.seed);
    this.ctrl = { ...cfg.controllers };
    this.players = createPlayers(cfg.mode);
    this.flight = new Flight(cfg.mode);
    this.aiServer = new AiServer(cfg.difficulty, this.rng);
    this.score = createScore(cfg.gamesToWin, cfg.mode);
    this.enterServeWait();
  }

  get time(): number {
    return this.t;
  }

  /** The end of the point once more: which moment of it is shown now. */
  get replay(): ReplayView | null {
    return this.phase === 'pointOver' ? this.replays.view(this.t) : null;
  }

  /** A replay has only just ended: nobody is to serve yet. */
  get settling(): boolean {
    return this.t < this.deaf;
  }

  /** The score to show: a point counts from the end of its pause, but nobody has to wait through a replay to see it. */
  get told(): Score {
    return this.replay ? pointWon(this.score, this.pointTeam).score : this.score;
  }

  get view(): MatchView {
    const s = this.score;
    return {
      phase: this.phase,
      paused: this.paused,
      ball: this.ball ? cloneBall(this.ball) : null,
      ballVisible: this.ball !== null,
      players: this.players.map((p) => ({
        ...p,
        pos: { ...p.pos },
        target: { ...p.target },
        swinging: this.swingPhase(p.slot),
        owner: this.owner?.slot === p.slot,
        stumble: Math.max(0, ((this.stumbleEnd.get(p.slot) ?? 0) - this.t) / OFF_BALANCE.stumble),
      })),
      serverSlot: s.serverSlot,
      score: { ...s, points: [s.points[0], s.points[1]], games: [s.games[0], s.games[1]] },
      pointLabel: pointLabel(s),
      gamesLabel: gamesLabel(s),
      contact: this.contactView(),
      landing: this.landing && this.t < this.landing.at - 1e-9 ? { team: this.landing.team, pos: { ...this.landing.pos } } : null,
      threat: this.threatView(),
      chance: this.lastKind === 'offBalance' ? this.owner?.slot ?? null : null,
    };
  }

  private threatView(): GameView['threat'] {
    const a = this.aiSwing;
    return a?.smash && a.at - this.t <= THREAT_LEAD ? { slot: a.slot, inSec: Math.max(0, a.at - this.t) } : null;
  }

  /** The next hit; during a toss it is the server's, at the toss's highest point. */
  private contactView(): ContactView | null {
    if (this.phase === 'toss' && !this.serveStruck) {
      const s = this.server;
      return { slot: s.slot, inSec: this.apexTime - this.t, pos: tossBall(s, TOSS_APEX).pos, perfectSec: SERVE.perfect, swung: this.pendingServe !== null, planned: this.plannedServe() };
    }
    const o = this.owner;
    return o && { slot: o.slot, inSec: o.contactTime - this.t, pos: { ...o.pos }, perfectSec: HIT.perfect, swung: this.attempted.has(o.slot), planned: this.plannedHit(o) };
  }

  private plannedServe(): ContactView['planned'] {
    const at = this.serverIsAi ? this.aiServer.swingAt(this.apexTime) : null;
    return at === null ? null : { inSec: at - this.t, pos: tossBall(this.server, at - this.tossStart).pos };
  }

  private plannedHit(o: Latch): ContactView['planned'] {
    const a = this.aiSwing;
    if (a) {
      a.miss ??= this.willMiss(a, o);
      return a.deferred ? null : { inSec: a.at - this.t, pos: { ...a.pos }, ...(a.miss ? { miss: true } : {}) };
    }
    return this.pendingHuman ? { inSec: Math.max(0, o.contactTime - this.t), pos: { ...o.pos } } : null;
  }

  /** Whether the computer's swing is lost already: mistimed, beaten after a weak lob, or too far a run. */
  private willMiss(a: AiSwing, o: Latch): boolean {
    if (Math.abs(a.dt) > HIT.window || (this.weak.has(a.slot) && o.strain > OFF_BALANCE.run)) return true;
    // Step for step what is to come, so that it holds to the last centimetre.
    const p = this.player(a.slot)!;
    let { pos, target } = p;
    let t = this.t;
    for (; t < a.at; t += PHYS.dt) {
      if (this.pendingMove && t >= this.pendingMove.at) target = this.pendingMove.target;
      pos = ranTo(pos, target, this.speedOf(p, t) * PHYS.dt);
    }
    // half a step less: the look-ahead rounds up
    return t > o.contactTime + HIT.window || !inReach(pos, ballAfter(this.ball!, t - this.t - PHYS.dt / 2), REACH_SLACK.ai);
  }

  input(slot: number, i: PlayerInput): void {
    this.queue.push({ slot, i });
  }

  setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.queue = [];
  }

  setController(slot: number, c: 'human' | 'ai'): void {
    this.ctrl[slot] = c;
    if (c === 'human') {
      if (this.aiSwing?.slot === slot) this.aiSwing = null;
      if (slot === this.score.serverSlot) this.aiServer.clear();
      if (this.pendingMove?.slot === slot) this.applyPendingMove();
      return;
    }
    // AI takeover of the ball's owner: play it if the contact is still reachable in time.
    const o = this.owner;
    if (o && o.slot === slot && !this.aiSwing && this.t <= o.contactTime + HIT.window) this.logPlan(this.scheduleAi(o, this.t));
  }

  setReach(slot: number, r: Reach): void {
    this.reach.set(slot, r);
    this.latest = Math.max(this.near.delay, ...[...this.reach.values()].map((q) => q.delay));
  }

  private reachOf(slot: number): Reach {
    return this.reach.get(slot) ?? this.near;
  }

  /** The time it would be if the match had not stood still. Swings are judged by it. */
  private get clock(): number {
    return this.t + this.stood;
  }

  /** The ball is at a player of another screen, or a toss of theirs at its top, and their swing may still be on its way. */
  private standsStill(): boolean {
    const o = this.owner;
    const toss = this.phase === 'toss' && !this.serveStruck;
    const slot = toss ? this.server.slot : this.phase === 'rally' ? o?.slot : undefined;
    if (slot === undefined || this.isAi(slot) || !this.reachOf(slot).waits) return false;
    const r = this.reachOf(slot);
    if (toss) return this.t >= this.apexTime && this.clock < (this.pendingServe?.until ?? this.apexTime + SERVE.window + r.transit + r.delay);
    if (this.t < o!.contactTime) return false;
    if (this.pendingHuman) return this.clock < this.strikeTime(this.pendingHuman, o!);
    return !this.attempted.has(slot) && this.clock < o!.contactTime + HIT.window + r.transit + r.delay;
  }

  /** When an in-window swing is struck: at the contact, but one that may be a wind-up waits past it for the real swing. It is back-dated to the contact either way. */
  private strikeTime(sw: { slot: number; side: SwingSide; power: number }, o: Latch): number {
    const r = this.reachOf(sw.slot);
    return o.contactTime + (mayBeWindUp(sw.side, sw.power) ? holdOf(r, WINDUP_HOLD_S) + r.delay : 0);
  }

  /**
   * Advance by `dt`. `nowMs` is the host clock (ms) at the sim time this step starts from: an input
   * stamped with `arrivedMs` is aged by the gap, so `ageSec` is measured against the sim time it is applied at.
   */
  step(dt: number, nowMs?: number): MatchEvent[] {
    if (this.paused) {
      this.queue = [];
      return [];
    }
    const ev: MatchEvent[] = [];
    const queue = this.queue;
    this.queue = [];
    for (const q of queue) {
      const i = q.i;
      if (i.arrivedMs !== undefined && nowMs !== undefined) {
        this.applyInput(q.slot, { ...i, ageSec: Math.max(0, (i.ageSec ?? 0) + (nowMs - i.arrivedMs) / 1000) }, ev);
      } else this.applyInput(q.slot, i, ev);
    }
    this.acc += dt;
    while (this.acc >= PHYS.dt - 1e-9) {
      this.acc -= PHYS.dt;
      this.substep(ev);
    }
    return ev;
  }

  /** Test hook, unused by the game: `slot` has just hit `ball` (a rally shot, not a serve). */
  forTest_launch(slot: number, ball: Ball, shot: ShotType | 'smash' = 'flat', kind?: HitKind): void {
    this.phase = 'rally';
    this.launch(this.player(slot)!, { quality: 'good', timing: 'ontime', target: v3(0, 0, 0), launch: cloneBall(ball) }, this.t, [], false, 0, shot, kind);
  }

  // ---------------------------------------------------------------------------

  private isAi(slot: number): boolean {
    return (this.ctrl[slot] ?? 'ai') === 'ai';
  }

  private player(slot: number): Player | undefined {
    return this.players.find((p) => p.slot === slot);
  }

  /** AI players run at their difficulty's speed (after its reaction delay); humans at MOVE.speed. */
  private speedOf(p: Player, at = this.t): number {
    if (!this.isAi(p.slot)) return MOVE.speed; // also while stumbling: they can't steer, so must always get a fair swing
    const stumbling = (this.stumbleEnd.get(p.slot) ?? 0) > at;
    return AI[this.cfg.difficulty].speed * (stumbling ? OFF_BALANCE.slow : 1);
  }

  private get server(): Player {
    return this.player(this.score.serverSlot) as Player;
  }

  /** How long after they made it a swing of the server may come. */
  private get serverLag(): number {
    const { delay, transit } = this.reachOf(this.server.slot);
    return delay + transit;
  }

  private get serverIsAi(): boolean {
    return this.isAi(this.score.serverSlot);
  }

  private get apexTime(): number {
    return this.tossStart + TOSS_APEX;
  }

  private swingPhase(slot: number): number {
    const at = this.swingAt.get(slot);
    if (at === undefined) return 0;
    const k = (this.t - at) / SWING_ANIM;
    return k >= 1 ? 0 : Math.max(k, 0.01);
  }

  private applyInput(slot: number, i: PlayerInput, ev: MatchEvent[]): void {
    const p = this.player(slot);
    if (!p || this.isAi(slot)) return;
    const isServer = slot === this.score.serverSlot;
    const { delay, transit, waits } = this.reachOf(slot);
    /** When they did it, as they saw the match. */
    const seen = this.t - (i.ageSec ?? 0) - (waits ? delay : 0);
    if (this.phase === 'pointOver' && this.replays.skip(seen)) {
      if (this.replays.sec === 0) this.finishPoint(ev); // at once: no picture may come between
      return;
    }
    if (this.phase === 'serveWait') {
      // A phone tosses only once it is asked to, and only once until it is asked again: that toss must not be lost.
      const asked = i.kind === 'serveReady' ? this.t - (i.ageSec ?? 0) >= this.deaf - TOSS_SPARE : seen >= this.deaf;
      if (isServer && asked) this.startToss(i.kind === 'serveReady' ? (i.ageSec ?? 0) : 0);
      return;
    }
    if (i.kind !== 'swing') return;
    const swingTime = this.clock - i.ageSec - delay; // the moment they saw and swung at
    if (this.phase === 'toss' && isServer && !this.serveStruck) {
      this.serveSwing(swingTime, i, ev);
      return;
    }
    const o = this.owner;
    const last = this.lastLatch;
    if (last && last.slot === slot && this.clock > last.contactTime + HIT.window + transit + delay) {
      // Arrived after the ball went past (possibly after the point ended): ignored, but said so.
      if (this.attempted.has(slot)) {
        this.cfg.log?.swung(slot, 'extra', null, i, this.t);
        return;
      }
      this.attempted.add(slot);
      const why = Math.abs(swingTime - last.contactTime) <= HIT.window ? 'lag' : 'late';
      this.cfg.log?.swung(slot, why, swingTime - last.contactTime, i, this.t);
      ev.push({ type: 'swingMissed', slot, why });
      return;
    }
    // A serve on its way can already be swung at: it is struck at the contact, after its bounce.
    if (this.phase !== 'rally' && !(this.phase === 'toss' && this.serveStruck)) {
      // After the point was ruled: it does not count, but they hear why, and the record says there was a swing.
      if (last?.slot === slot) {
        const off = swingTime - last.contactTime;
        const how = this.attempted.has(slot) ? 'extra' : off < -HIT.window ? 'early' : off <= HIT.window ? 'lag' : 'late';
        this.cfg.log?.swung(slot, how, off, i, this.t);
        if (how === 'lag' || how === 'late') {
          this.attempted.add(slot);
          ev.push({ type: 'swingMissed', slot, why: how });
        }
      }
      return;
    }
    if (!o || o.slot !== slot) {
      this.cfg.log?.swung(slot, 'stray', null, i, this.t);
      return;
    }
    const dt = swingTime - o.contactTime;
    if (dt < -HIT.window) {
      // Before the window: ignored and the attempt kept, so a stray motion doesn't cost the ball.
      this.cfg.log?.swung(slot, 'early', dt, i, this.t);
      if (!this.warnedEarly.has(slot)) ev.push({ type: 'swingMissed', slot, why: 'early' });
      this.warnedEarly.add(slot);
      return;
    }
    if (this.attempted.has(slot)) {
      // One judged swing per ball, except that the real swing replaces a wind-up still waiting for it.
      const held = this.pendingHuman;
      if (held?.slot === slot && supersedes({ ms: held.dt * 1000, side: held.side, power: held.power }, { ms: dt * 1000, side: i.side, power: i.power })) {
        this.cfg.log?.swung(slot, 'counted', dt, i, this.t);
        this.pendingHuman = { slot, dt, power: i.power, side: i.side, shot: i.shot, ...(i.lane ? { lane: i.lane } : {}) };
      } else this.cfg.log?.swung(slot, 'extra', null, i, this.t);
      return;
    }
    this.attempted.add(slot);
    if (dt > HIT.window || (this.ruled && swingTime > this.ruled.at)) {
      this.cfg.log?.swung(slot, 'late', dt, i, this.t);
      ev.push({ type: 'swingMissed', slot, why: 'late' });
      return;
    }
    this.cfg.log?.swung(slot, 'counted', dt, i, this.t);
    this.swingAt.set(slot, this.t);
    const swing = { slot, dt, power: i.power, side: i.side, shot: i.shot, ...(i.lane ? { lane: i.lane } : {}) };
    // One that may be a wind-up waits for the real swing, made at the ball as they see it.
    if (o.contactTime <= this.t && !(mayBeWindUp(swing.side, swing.power) && this.clock < o.contactTime + delay)) this.humanHit(swing, ev);
    else this.pendingHuman = swing; // early: struck when the ball gets there
  }

  /** Strike a human's in-window swing at the latched contact: the ball and player as they were then. */
  private humanHit(sw: NonNullable<Match['pendingHuman']>, ev: MatchEvent[]): void {
    const o = this.owner;
    const p = this.player(sw.slot);
    if (!o || o.slot !== sw.slot || !p || this.isAi(sw.slot)) return;
    const s = this.stateAt(o.contactTime);
    const ball = s.ball.pos;
    if (teamOfZ(ball.z) !== p.team) return; // can't happen for a latched contact; kept as a guard
    if (!inReach(s.pos[this.players.indexOf(p)]!, ball, REACH_SLACK.human)) return; // the run fell short
    const smash = this.lastKind === 'offBalance' && sw.power >= SMASH_POWER;
    const res = resolveHit(
      { dt: sw.dt, power: sw.power, side: sw.side, expectedSide: o.expectedSide, shot: sw.shot, hitPos: { ...ball }, team: p.team, mode: this.cfg.mode, ...(smash ? { smash: this.rng() < 0.5 ? -1 : 1 } : {}), ...(sw.lane ? { lane: sw.lane } : {}) },
      this.rng,
    );
    if (res) this.strike(p, res, s.t, sw.dt, smash ? 'smash' : sw.shot, ev);
  }

  private substep(ev: MatchEvent[]): void {
    const h = PHYS.dt;
    if (this.standsStill()) {
      this.stood += h;
      return;
    }
    if (this.pendingMove && this.t >= this.pendingMove.at) this.applyPendingMove();
    switch (this.phase) {
      case 'serveWait':
        if (this.serverIsAi && this.aiServer.readyToToss(this.t)) this.startToss();
        break;
      case 'toss': {
        if (this.serveStruck) {
          this.fireAi(ev); // only marks a receiver's swing as waiting for the bounce
          this.advance(this.t, ev);
          break;
        }
        if (this.pendingServe && this.clock >= this.pendingServe.until) this.releaseServe(ev);
        if (this.serveStruck) break;
        const power = this.serverIsAi ? this.aiServer.swingDue(this.t, this.apexTime) : null;
        if (power !== null) this.tryServe(this.t, power, ev);
        if (this.serveStruck) break;
        this.ball = tossBall(this.server, this.t + h - this.tossStart);
        // Re-toss, no fault; but not while a serve in time with the toss they see can still be on its way.
        if (tossDropped(this.ball) && !this.pendingServe && this.clock >= this.apexTime + SERVE.window + this.serverLag) this.enterServeWait();
        break;
      }
      case 'rally':
        this.record();
        if (this.pendingHuman && this.owner && this.clock >= this.strikeTime(this.pendingHuman, this.owner)) {
          const sw = this.pendingHuman;
          this.pendingHuman = null;
          this.humanHit(sw, ev);
        }
        if (this.ruled) {
          const { out, at, until } = this.ruled;
          if (this.t >= until || !this.owner || (this.attempted.has(this.owner.slot) && !this.pendingHuman)) this.endPoint(out.team, out.reason, ev, at);
          else if (!isBallDead(this.ball!)) stepBall(this.ball!, h);
          break;
        }
        if (this.phase === 'rally') this.fireAi(ev);
        if (this.phase === 'rally') this.advance(this.t, ev);
        break;
      case 'pointOver':
        if (this.ball && !isBallDead(this.ball)) stepBall(this.ball, h);
        if (this.t - this.pointAt >= POINT_PAUSE + this.replays.sec) this.finishPoint(ev);
        break;
      case 'matchOver':
        break;
    }
    movePlayers(this.players, h, (p) => this.speedOf(p));
    this.t += h;
  }

  // --- swing-time state -----------------------------------------------------

  private record(): void {
    this.history.push({ t: this.t, ball: cloneBall(this.ball!), pos: this.players.map((p) => ({ ...p.pos })) });
    while (this.history[0]!.t < this.t - HISTORY_SEC - this.latest) this.history.shift();
  }

  /** The rally state at `time`, clamped to the oldest one kept (never before the current flight's bounce-in or hit). */
  private stateAt(time: number): Snapshot {
    const now: Snapshot = { t: this.t, ball: this.ball!, pos: this.players.map((p) => p.pos) };
    if (time >= this.t || this.history.length === 0) return now;
    let s = this.history[0]!;
    for (const h of this.history) {
      if (h.t > time) break;
      s = h;
    }
    return s;
  }

  // --- serve ----------------------------------------------------------------

  private enterServeWait(): void {
    this.phase = 'serveWait';
    this.replays.begin();
    this.serveStruck = false;
    this.landing = null;
    this.pendingServe = null;
    this.aiServer.clear();
    this.owner = null;
    this.lastLatch = null;
    this.attempted.clear();
    this.warnedEarly.clear();
    this.lastKind = undefined;
    this.weak.clear();
    this.stumbleEnd.clear();
    this.pendingHuman = null;
    this.aiSwing = null;
    this.pendingMove = null;
    this.history = [];
    placeForServe(this.players, this.score.serverSlot, serveSide(this.score));
    this.ball = tossBall(this.server, 0);
    this.ball.vel.y = 0; // resting in the hand
  }

  /** `ageSec`: how long ago the flick happened; the toss is back-dated so it matches the player's hand. */
  private startToss(ageSec = 0): void {
    this.phase = 'toss';
    this.stood = 0;
    const back = Math.min(Math.max(ageSec, 0), TOSS_BACKDATE_MAX);
    this.tossStart = this.t - back;
    this.ball = tossBall(this.server, back);
  }

  /** The server swings at `swingTime`: judged against the toss apex, struck from where the toss was then. */
  /**
   * A human serve swing. One that may be a wind-up is held for WINDUP_HOLD_S so the real swing can
   * take its place; the serve is still struck at the held swing's own time.
   */
  private serveSwing(swingTime: number, i: Extract<PlayerInput, { kind: 'swing' }>, ev: MatchEvent[]): void {
    const { power, side } = i;
    const held = this.pendingServe;
    if (held && !supersedes({ ms: held.swingTime * 1000, side: held.side, power: held.power }, { ms: swingTime * 1000, side, power })) return;
    this.cfg.log?.swung(this.server.slot, 'serve', swingTime - this.apexTime, i, this.t);
    if (held) {
      this.pendingServe = { ...held, swingTime, power, side };
      if (!mayBeWindUp(side, power)) this.releaseServe(ev);
      return;
    }
    if (mayBeWindUp(side, power)) this.pendingServe = { swingTime, power, side, until: this.clock + holdOf(this.reachOf(this.server.slot), WINDUP_HOLD_S) };
    else this.tryServe(swingTime, power, ev);
  }

  private releaseServe(ev: MatchEvent[]): void {
    const held = this.pendingServe;
    this.pendingServe = null;
    if (held) this.tryServe(held.swingTime, held.power, ev, true);
  }

  private tryServe(swingTime: number, power: number, ev: MatchEvent[], held = false): void {
    const s = this.server;
    this.swingAt.set(s.slot, this.t);
    const at = Math.max(swingTime, this.tossStart);
    const from = tossBall(s, at - this.tossStart).pos;
    const res = resolveServe(at - this.apexTime, power, from, s.team, serveSide(this.score), this.rng);
    if (!res) { // a miss; the toss keeps falling and re-tosses
      this.cfg.log?.serveMissed({ slot: s.slot, ai: this.isAi(s.slot), at, timing: at - this.apexTime });
      return;
    }
    this.serveStruck = true;
    // One that was held, or comes from another screen, leaves now: back-dated, it would take that wait out of the receiver's time.
    this.launch(s, res, held || (!this.isAi(s.slot) && this.reachOf(s.slot).waits) ? this.t : at, ev, true, at - this.apexTime, 'serve');
  }

  private fault(ev: MatchEvent[]): void {
    this.faults++;
    if (this.faults < 2) this.cfg.log?.serveAgain('fault', this.t);
    if (this.faults >= 2) {
      ev.push({ type: 'fault', n: 2 });
      this.endPoint(this.server.team === 0 ? 1 : 0, 'doubleFault', ev);
      return;
    }
    ev.push({ type: 'fault', n: 1 });
    this.enterServeWait();
  }

  // --- rally ----------------------------------------------------------------

  /** `p` swings at `swingTime` (`dt` from the ideal contact): judged where the ball and `p` were at that moment. */
  private tryHit(
    p: Player,
    swingTime: number,
    dt: number,
    power: number,
    side: SwingSide,
    shot: ShotType,
    smash: boolean,
    ev: MatchEvent[],
  ): void {
    const o = this.owner!;
    const s = this.stateAt(swingTime);
    const ball = s.ball.pos;
    this.swingAt.set(p.slot, this.t);
    if (teamOfZ(ball.z) !== p.team) return; // ball hasn't crossed yet: too early, a miss
    const slack = this.isAi(p.slot) ? REACH_SLACK.ai : REACH_SLACK.human;
    if (!inReach(s.pos[this.players.indexOf(p)]!, ball, slack)) return; // nowhere near the ball: a miss
    const res = resolveHit(
      { dt, power, side, expectedSide: o.expectedSide, shot, hitPos: { ...ball }, team: p.team, mode: this.cfg.mode, ...(smash ? { smash: this.rng() < 0.5 ? -1 : 1 } : {}) },
      this.rng,
    );
    if (res) this.strike(p, res, s.t, dt, smash ? 'smash' : shot, ev);
  }

  /** `p` met the ball at `hitTime`: a stretched player's shot turns into a weak lob, unless the timing was perfect. */
  private strike(p: Player, res: HitResult, hitTime: number, dt: number, shot: ShotType | 'smash', ev: MatchEvent[]): void {
    const strained = this.owner?.strain ?? 0;
    const again = this.weak.delete(p.slot);
    // Set up by a weak lob and stretched again, the AI is beaten, however good its timing: that is how a rally is won.
    if (again && this.isAi(p.slot) && strained > OFF_BALANCE.run) return;
    if (!isOffBalance(strained, res.quality)) {
      const saved = this.lastKind === 'smash' && res.quality === 'perfect';
      this.launch(p, res, hitTime, ev, false, dt, shot, shot === 'smash' ? 'smash' : saved ? 'save' : undefined);
      return;
    }
    this.weak.add(p.slot);
    this.stumbleEnd.set(p.slot, hitTime + OFF_BALANCE.stumble);
    const from = res.launch.pos;
    // Set up and stretched again, a person needs perfect timing to survive: this one goes into the net.
    const target = again ? netTarget(from) : weakTarget(from, p.team, this.isAi(p.slot) ? 'ai' : this.cfg.pair ? 'pair' : 'human', this.rng);
    this.launch(p, { ...res, target, launch: again ? solveLaunch(from, target, 'flat') : solveWeakLob(from, target) }, hitTime, ev, false, dt, again ? 'flat' : 'lob', 'offBalance');
  }

  /**
   * The ball left `p`'s racket at `hitTime`: reset the flight, latch the receiving owner once, then
   * fast-forward the new flight to now (a late-arriving swing must not make the ball jump back).
   */
  private launch(p: Player, res: HitResult, hitTime: number, ev: MatchEvent[], serve: boolean, dt: number, shot: ShotType | 'smash' | 'serve', kind?: HitKind): void {
    this.cfg.log?.struck({ slot: p.slot, ai: this.isAi(p.slot), at: hitTime, serve, shot, quality: res.quality, timing: dt, target: res.target, ...(kind ? { kind } : {}) });
    this.lastKind = kind;
    this.lastShot = shot;
    this.hitter = p.slot;
    this.replays.hit(p.slot, hitTime, res.launch.pos, kind === 'smash');
    this.ball = res.launch;
    this.landing = this.findLanding(res.launch, hitTime, p.team === 0 ? 1 : 0);
    const { pos, vel } = res.launch;
    ev.push({ type: 'hit', slot: p.slot, quality: res.quality, timing: res.timing, pos: { ...pos }, serve, speed: Math.hypot(vel.x, vel.y, vel.z), ...(kind ? { kind } : {}) });
    this.flight.launch(p.team, hitTime, this.ball, serve ? serveSide(this.score) : null);
    this.history = [];
    this.stood = 0;
    this.ruled = null;
    this.aiSwing = null;
    this.owner = null;
    this.lastLatch = null;
    this.attempted.clear();
    this.warnedEarly.clear();
    this.pendingHuman = null;
    this.pendingMove = null;

    const receivers = this.players.filter((q) => q.team !== p.team);
    let pick = this.cfg.pair ? this.pairOwner(receivers, serve, strainFree(shot, kind)) : null;
    pick ??= chooseOwner(receivers, this.ball, serve); // nobody volleys a serve
    for (const q of this.players) q.target = homePosition(q);
    if (pick) this.latch(pick.player.slot, hitTime, pick.contact, serve);

    const steps = Math.round((this.t - hitTime) / PHYS.dt);
    for (let i = 0; i < steps && (this.phase === 'rally' || this.phase === 'toss') && !this.ruled; i++) {
      this.advance(hitTime + i * PHYS.dt, ev);
    }
  }

  /**
   * Solo 2v2: who plays the ball. One person can't react to a volley at the net, so it is left for their other
   * player; so is a ball that would stretch the first one (a run over `easy` m) when the other is there almost as
   * soon. The AI pair sends whoever really gets there, not the one at the net for a ball already past them.
   */
  private pairOwner(receivers: Player[], serve: boolean, easy: number): ReturnType<typeof chooseOwner> {
    const pick = (limits: Limits) => chooseOwner(receivers, this.ball!, serve, limits);
    if (receivers[0]!.team === 1) {
      // A weak lob is left to bounce for the back player: smashed out of the air at the net, it was back in 0.45 s.
      const back = receivers.filter((q) => q.role === 'back');
      const smasher = this.lastKind === 'offBalance' ? chooseOwner(back, this.ball!) : null;
      if (smasher) return smasher;
      const ai = AI[this.cfg.difficulty];
      return pick({ delay: serve ? ai.serveReaction : ai.reaction, speed: ai.speed });
    }
    for (const minTime of PAIR_TIMES) {
      const first = pick({ minTime });
      if (!first) continue;
      if (dist2D(first.player.pos, first.contact.pos) <= easy) return first;
      const other = pick({ minTime, maxRun: easy });
      return other && other.player !== first.player && other.contact.time <= first.contact.time + PAIR_COVER ? other : first;
    }
    return null;
  }

  /** Where `launch` first bounces on `team`'s side, or null if it comes down before that. */
  private findLanding(launch: Ball, hitTime: number, team: 0 | 1): Match['landing'] {
    let found: Match['landing'] = null;
    simulate(launch, FLIGHT_MAX, (_b, t, ev) => {
      const bounce = ev.find((e) => e.type === 'bounce');
      if (bounce && teamOfZ(bounce.pos.z) === team) found = { team, pos: { ...bounce.pos }, at: hitTime + t };
      return bounce !== undefined;
    });
    return found;
  }

  private latch(slot: number, hitTime: number, contact: Contact, serve: boolean): void {
    const op = this.player(slot)!;
    const o: Latch = {
      slot,
      contactTime: hitTime + contact.time,
      expectedSide: contact.expectedSide,
      pos: contact.pos,
      strain: strain(dist2D(op.pos, contact.pos), this.lastShot, this.lastKind),
    };
    this.owner = o;
    this.lastLatch = o;
    this.cfg.log?.faced({ slot, ai: this.isAi(slot), since: hitTime, at: o.contactTime, run: Math.max(0, dist2D(op.pos, contact.pos) - MOVE.reach), height: contact.pos.y });
    const fore = op.team === 0 ? 1 : -1;
    const offset = (contact.expectedSide === 'fore' ? -fore : fore) * MOVE.reach;
    // Stand a reach to the side of where the ball will be met: the ideal contact for a human;
    // for the AI, where its planned (early or late) swing will meet the ball.
    const at = (p: Vec3): Vec3 => v3(p.x + offset, 0, p.z);
    if (!this.isAi(slot)) {
      op.target = at(contact.pos);
      return;
    }
    // The AI never plans a swing at a ball it couldn't hit: it shifts its timing to the nearest
    // moment the ball is at a hittable height, and runs to where the ball will be then.
    const swing = this.scheduleAi(o, hitTime);
    const lo = Math.max(this.t - hitTime, contact.time - HIT.window);
    const point = aiSwingPoint(this.ball!, op, serve, swing.at - hitTime, lo, contact.time + HIT.window);
    if (point) {
      swing.at = hitTime + point.t;
      swing.pos = point.pos;
      swing.dt = swing.at - o.contactTime;
    }
    this.logPlan(swing);
    const ai = AI[this.cfg.difficulty];
    op.target = { ...op.pos };
    this.pendingMove = { slot, at: hitTime + (serve ? ai.serveReaction : ai.reaction), target: at(point?.pos ?? contact.pos) };
  }

  private logPlan(a: AiSwing): void {
    this.cfg.log?.planned({ slot: a.slot, timing: a.dt, shot: a.smash ? 'smash' : a.shot, fooled: false });
  }

  private applyPendingMove(): void {
    const m = this.pendingMove!;
    this.player(m.slot)!.target = m.target;
    this.pendingMove = null;
  }

  /** `now`: the sim time the ball in flight is at. */
  private scheduleAi(o: Latch, now: number): AiSwing {
    const plan = planAiSwing(this.cfg.difficulty, this.rng, o.pos.z, this.lastKind === 'offBalance', o.strain > OFF_BALANCE.run);
    const at = Math.max(o.contactTime + plan.timingOffset, this.t);
    this.aiSwing = { slot: o.slot, at, dt: at - o.contactTime, power: plan.power, shot: plan.shot, smash: plan.smash, pos: ballAfter(this.ball!, at - now), deferred: false };
    return this.aiSwing;
  }

  /**
   * Fire a due AI swing. If the ball is not yet legally playable then (the serve hasn't bounced in,
   * or the ball hasn't crossed the net), wait until it is and within reach; give up once the hit
   * window has passed. Otherwise swing now, in reach or not, with dt = the planned timing offset.
   */
  private fireAi(ev: MatchEvent[]): void {
    const a = this.aiSwing;
    const o = this.owner;
    if (!a || this.t < a.at) return;
    const p = this.player(a.slot);
    if (!p || !o || o.slot !== a.slot || this.t > o.contactTime + HIT.window) {
      this.aiSwing = null;
      return;
    }
    const ball = this.ball!.pos;
    const legal = this.phase === 'rally' && teamOfZ(ball.z) === p.team;
    if (!legal || (a.deferred && !inReach(p.pos, ball, REACH_SLACK.ai))) {
      a.deferred = true;
      return;
    }
    this.aiSwing = null;
    this.tryHit(p, this.t, a.deferred ? this.t - o.contactTime : a.dt, a.power, 'auto', a.shot, a.smash, ev);
  }

  /** Step the ball in flight from time `t` and act on what the rules decide. */
  private advance(t: number, ev: MatchEvent[]): void {
    const before = ev.length;
    const out: FlightOutcome | null = this.flight.step(this.ball!, t, ev);
    const bounce = ev.slice(before).find((e) => e.type === 'bounce');
    if (bounce?.inside) this.replays.landed(t + PHYS.dt, bounce.pos);
    if (!out) return;
    switch (out.kind) {
      case 'serveIn':
        this.phase = 'rally';
        return;
      case 'let':
        ev.push({ type: 'let' });
        this.cfg.log?.serveAgain('let', this.t);
        return this.enterServeWait();
      case 'fault':
        return this.fault(ev);
      case 'point':
        if (this.canStillHit(t)) {
          this.ruled = { out, at: t, until: Math.min(t, this.owner!.contactTime + HIT.window) + this.reachOf(this.owner!.slot).transit + this.reachOf(this.owner!.slot).delay };
          return;
        }
        return this.endPoint(out.team, out.reason, ev);
    }
  }

  /**
   * The ball is down at `t`, but on a late screen a human still sees it in play: a swing in time may be on its way.
   * With no delay the point ends at once, as a swing in time has always arrived by then; and so it does for a player
   * at another screen, whose swing the match has stood still for.
   */
  private canStillHit(t: number): boolean {
    const o = this.owner;
    if (!o || this.isAi(o.slot)) return false;
    const { delay, waits } = this.reachOf(o.slot);
    return delay > 0 && !waits && o.contactTime <= t && t <= o.contactTime + HIT.window + delay
      && (this.pendingHuman !== null || !this.attempted.has(o.slot));
  }

  // --- point end ------------------------------------------------------------

  private endPoint(team: 0 | 1, reason: PointReason, ev: MatchEvent[], at = this.t): void {
    this.ruled = null;
    ev.push({ type: 'point', team, reason });
    this.cfg.log?.point(team, reason === 'doubleBounce' ? 'in' : reason, at);
    this.phase = 'pointOver';
    this.pointAt = this.t;
    this.pointTeam = team;
    this.replays.over(this.t + POINT_PAUSE, {
      won: team === this.player(this.hitter)!.team, final: pointWon(this.score, team).matchWonBy !== null, people: this.players.some((p) => !this.isAi(p.slot)),
    });
    this.owner = null;
    this.aiSwing = null;
    this.pendingMove = null;
    for (const p of this.players) p.target = homePosition(p);
  }

  private finishPoint(ev: MatchEvent[]): void {
    const r = pointWon(this.score, this.pointTeam);
    this.score = r.score;
    this.faults = 0;
    if (r.gameWonBy !== null) ev.push({ type: 'game', team: r.gameWonBy });
    if (r.matchWonBy !== null) ev.push({ type: 'match', team: r.matchWonBy });
    if (this.score.winner === null) {
      if (this.replays.shown) this.deaf = this.t + REPLAY.skipFrom;
      this.enterServeWait();
      return;
    }
    this.phase = 'matchOver';
    this.ball = null;
    for (const p of this.players) {
      p.pos = homePosition(p);
      p.target = { ...p.pos };
    }
  }
}
