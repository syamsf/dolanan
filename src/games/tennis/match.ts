import type { Lane } from '../../core/aim.ts';
import type { ContactView, GameView } from '../../core/game.ts';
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
  type Player,
} from './players.ts';
import type { MatchLog } from '../../core/matchlog.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { createScore, gamesLabel, pointLabel, pointWon, serveSide, type Score } from './scoring.ts';
import { AiServer, placeForServe, TOSS_APEX, tossBall, tossDropped } from './serve.ts';
import { HIT, resolveHit, resolveServe, SERVE, type HitResult, type Quality, type Timing } from './shot.ts';
import type { Difficulty } from '../../core/types.ts';
import { dist2D, v3, type Vec3 } from '../../core/vec.ts';

export interface MatchConfig {
  mode: 'singles' | 'doubles';
  gamesToWin: 1 | 2 | 3;
  controllers: Record<number, 'human' | 'ai'>;
  difficulty: Difficulty;
  seed: number;
  log?: MatchLog;
}

export type PlayerInput =
  | { kind: 'swing'; ageSec: number; /** host clock (ms) when it arrived; see `step` */ arrivedMs?: number; power: number; side: SwingSide; shot: ShotType; /** the player's learned aim; absent = timing */ lane?: Lane; /** for the record only */ tip?: number; point?: number }
  /** `ageSec`: how long ago the toss flick happened (network lag); the toss is back-dated by up to TOSS_BACKDATE_MAX. */
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };

export type Phase = 'serveWait' | 'toss' | 'rally' | 'pointOver' | 'matchOver';

export type PointReason = 'out' | 'net' | 'doubleBounce' | 'doubleFault' | 'dead';

export type MatchEvent =
  /** `pos`: where racket met ball. */
  | { type: 'hit'; slot: number; quality: Quality; timing: Timing; pos: Vec3; serve: boolean; speed: number }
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
  players: (Player & { swinging: number /* 0..1 anim phase, 0 = idle */; owner: boolean })[];
  serverSlot: number;
  score: Score;
  pointLabel: string;
  gamesLabel: string;
  contact: ContactView | null;
  landing: GameView['landing'];
}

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
}

/** A pending AI action: fire at `at`, judged with timing error `dt`. */
interface AiSwing {
  slot: number;
  at: number;
  dt: number;
  power: number;
  shot: ShotType;
  /** The ball wasn't legally playable when the swing came due. */
  deferred: boolean;
}

/** Ball and player positions at sim time `t`. */
interface Snapshot {
  t: number;
  ball: Ball;
  pos: Vec3[];
}

const cloneBall = (b: Ball): Ball => ({ pos: { ...b.pos }, vel: { ...b.vel }, spin: b.spin });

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
  private pointAt = 0;
  private pointTeam: 0 | 1 = 0;

  constructor(cfg: MatchConfig) {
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
      })),
      serverSlot: s.serverSlot,
      score: { ...s, points: [s.points[0], s.points[1]], games: [s.games[0], s.games[1]] },
      pointLabel: pointLabel(s),
      gamesLabel: gamesLabel(s),
      contact: this.contactView(),
      landing: this.landing && this.t < this.landing.at - 1e-9 ? { team: this.landing.team, pos: { ...this.landing.pos } } : null,
    };
  }

  /** The next hit; during a toss it is the server's, at the toss's highest point. */
  private contactView(): ContactView | null {
    if (this.phase === 'toss' && !this.serveStruck) {
      const s = this.server;
      return { slot: s.slot, inSec: this.apexTime - this.t, pos: tossBall(s, TOSS_APEX).pos, perfectSec: SERVE.perfect, swung: this.pendingServe !== null };
    }
    const o = this.owner;
    return o && { slot: o.slot, inSec: o.contactTime - this.t, pos: { ...o.pos }, perfectSec: HIT.perfect, swung: this.attempted.has(o.slot) };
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
    if (o && o.slot === slot && !this.aiSwing && this.t <= o.contactTime + HIT.window) this.logPlan(this.scheduleAi(o));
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

  // ---------------------------------------------------------------------------

  private isAi(slot: number): boolean {
    return (this.ctrl[slot] ?? 'ai') === 'ai';
  }

  private player(slot: number): Player | undefined {
    return this.players.find((p) => p.slot === slot);
  }

  /** AI players run at their difficulty's speed (after its reaction delay); humans at MOVE.speed. */
  private speedOf(p: Player): number {
    return this.isAi(p.slot) ? AI[this.cfg.difficulty].speed : MOVE.speed;
  }

  private get server(): Player {
    return this.player(this.score.serverSlot) as Player;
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
    if (this.phase === 'serveWait') {
      if (isServer) this.startToss(i.kind === 'serveReady' ? (i.ageSec ?? 0) : 0);
      return;
    }
    if (i.kind !== 'swing') return;
    const swingTime = this.t - i.ageSec;
    if (this.phase === 'toss' && isServer && !this.serveStruck) {
      this.serveSwing(swingTime, i, ev);
      return;
    }
    const o = this.owner;
    const last = this.lastLatch;
    if (last && last.slot === slot && this.t > last.contactTime + HIT.window + HIT.transitGrace) {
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
      // After the point was ruled: it does not count, but the record says there was a swing.
      if (last?.slot === slot) {
        const off = swingTime - last.contactTime;
        const how = this.attempted.has(slot) ? 'extra' : off < -HIT.window ? 'early' : off <= HIT.window ? 'lag' : 'late';
        this.cfg.log?.swung(slot, how, off, i, this.t);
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
    if (dt > HIT.window) {
      this.cfg.log?.swung(slot, 'late', dt, i, this.t);
      ev.push({ type: 'swingMissed', slot, why: 'late' });
      return;
    }
    this.cfg.log?.swung(slot, 'counted', dt, i, this.t);
    this.swingAt.set(slot, this.t);
    const swing = { slot, dt, power: i.power, side: i.side, shot: i.shot, ...(i.lane ? { lane: i.lane } : {}) };
    if (o.contactTime <= this.t) this.humanHit(swing, ev);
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
    const res = resolveHit(
      { dt: sw.dt, power: sw.power, side: sw.side, expectedSide: o.expectedSide, shot: sw.shot, hitPos: { ...ball }, team: p.team, mode: this.cfg.mode, ...(sw.lane ? { lane: sw.lane } : {}) },
      this.rng,
    );
    if (res) this.launch(p, res, s.t, ev, false, sw.dt, sw.shot);
  }

  private substep(ev: MatchEvent[]): void {
    const h = PHYS.dt;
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
        if (this.pendingServe && this.t >= this.pendingServe.until) this.releaseServe(ev);
        if (this.serveStruck) break;
        const power = this.serverIsAi ? this.aiServer.swingDue(this.t, this.apexTime) : null;
        if (power !== null) this.tryServe(this.t, power, ev);
        if (this.serveStruck) break;
        this.ball = tossBall(this.server, this.t + h - this.tossStart);
        if (tossDropped(this.ball)) this.enterServeWait(); // re-toss, no fault
        break;
      }
      case 'rally':
        this.record();
        // A held swing that may be a wind-up waits WINDUP_HOLD_S past the contact for the real swing;
        // the strike is back-dated to the contact either way.
        if (this.pendingHuman && this.owner
          && this.t >= this.owner.contactTime + (mayBeWindUp(this.pendingHuman.side, this.pendingHuman.power) ? WINDUP_HOLD_S : 0)) {
          const sw = this.pendingHuman;
          this.pendingHuman = null;
          this.humanHit(sw, ev);
        }
        if (this.phase === 'rally') this.fireAi(ev);
        if (this.phase === 'rally') this.advance(this.t, ev);
        break;
      case 'pointOver':
        if (this.ball && !isBallDead(this.ball)) stepBall(this.ball, h);
        if (this.t - this.pointAt >= POINT_PAUSE) this.finishPoint(ev);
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
    while (this.history[0]!.t < this.t - HISTORY_SEC) this.history.shift();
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
    this.serveStruck = false;
    this.landing = null;
    this.pendingServe = null;
    this.aiServer.clear();
    this.owner = null;
    this.lastLatch = null;
    this.attempted.clear();
    this.warnedEarly.clear();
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
    if (mayBeWindUp(side, power)) this.pendingServe = { swingTime, power, side, until: this.t + WINDUP_HOLD_S };
    else this.tryServe(swingTime, power, ev);
  }

  private releaseServe(ev: MatchEvent[]): void {
    const held = this.pendingServe;
    this.pendingServe = null;
    if (held) this.tryServe(held.swingTime, held.power, ev);
  }

  private tryServe(swingTime: number, power: number, ev: MatchEvent[]): void {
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
    this.launch(s, res, at, ev, true, at - this.apexTime, 'serve');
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
      { dt, power, side, expectedSide: o.expectedSide, shot, hitPos: { ...ball }, team: p.team, mode: this.cfg.mode },
      this.rng,
    );
    if (res) this.launch(p, res, s.t, ev, false, dt, shot);
  }

  /**
   * The ball left `p`'s racket at `hitTime`: reset the flight, latch the receiving owner once, then
   * fast-forward the new flight to now (a late-arriving swing must not make the ball jump back).
   */
  private launch(p: Player, res: HitResult, hitTime: number, ev: MatchEvent[], serve: boolean, dt: number, shot: ShotType | 'serve'): void {
    this.cfg.log?.struck({ slot: p.slot, ai: this.isAi(p.slot), at: hitTime, serve, shot, quality: res.quality, timing: dt, target: res.target });
    this.ball = res.launch;
    this.landing = this.findLanding(res.launch, hitTime, p.team === 0 ? 1 : 0);
    const { pos, vel } = res.launch;
    ev.push({ type: 'hit', slot: p.slot, quality: res.quality, timing: res.timing, pos: { ...pos }, serve, speed: Math.hypot(vel.x, vel.y, vel.z) });
    this.flight.launch(p.team, hitTime, this.ball, serve ? serveSide(this.score) : null);
    this.history = [];
    this.aiSwing = null;
    this.owner = null;
    this.lastLatch = null;
    this.attempted.clear();
    this.warnedEarly.clear();
    this.pendingHuman = null;
    this.pendingMove = null;

    const receivers = this.players.filter((q) => q.team !== p.team);
    const pick = chooseOwner(receivers, this.ball, serve); // nobody volleys a serve
    for (const q of this.players) q.target = homePosition(q);
    if (pick) this.latch(pick.player.slot, hitTime, pick.contact, serve);

    const steps = Math.round((this.t - hitTime) / PHYS.dt);
    for (let i = 0; i < steps && (this.phase === 'rally' || this.phase === 'toss'); i++) {
      this.advance(hitTime + i * PHYS.dt, ev);
    }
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
    const o: Latch = {
      slot,
      contactTime: hitTime + contact.time,
      expectedSide: contact.expectedSide,
      pos: contact.pos,
    };
    this.owner = o;
    this.lastLatch = o;
    const op = this.player(slot)!;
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
    const swing = this.scheduleAi(o);
    const lo = Math.max(this.t - hitTime, contact.time - HIT.window);
    const point = aiSwingPoint(this.ball!, op, serve, swing.at - hitTime, lo, contact.time + HIT.window);
    if (point) {
      swing.at = hitTime + point.t;
      swing.dt = swing.at - o.contactTime;
    }
    this.logPlan(swing);
    op.target = { ...op.pos };
    this.pendingMove = { slot, at: hitTime + AI[this.cfg.difficulty].reaction, target: at(point?.pos ?? contact.pos) };
  }

  private logPlan(a: AiSwing): void {
    this.cfg.log?.planned({ slot: a.slot, timing: a.dt, shot: a.shot, fooled: false });
  }

  private applyPendingMove(): void {
    const m = this.pendingMove!;
    this.player(m.slot)!.target = m.target;
    this.pendingMove = null;
  }

  private scheduleAi(o: Latch): AiSwing {
    const plan = planAiSwing(this.cfg.difficulty, this.rng, o.pos.z);
    const at = Math.max(o.contactTime + plan.timingOffset, this.t);
    this.aiSwing = { slot: o.slot, at, dt: at - o.contactTime, power: plan.power, shot: plan.shot, deferred: false };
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
    this.tryHit(p, this.t, a.deferred ? this.t - o.contactTime : a.dt, a.power, 'auto', a.shot, ev);
  }

  /** Step the ball in flight from time `t` and act on what the rules decide. */
  private advance(t: number, ev: MatchEvent[]): void {
    const out: FlightOutcome | null = this.flight.step(this.ball!, t, ev);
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
        return this.endPoint(out.team, out.reason, ev);
    }
  }

  // --- point end ------------------------------------------------------------

  private endPoint(team: 0 | 1, reason: PointReason, ev: MatchEvent[]): void {
    ev.push({ type: 'point', team, reason });
    this.cfg.log?.point(team, reason === 'doubleBounce' ? 'in' : reason, this.t);
    this.phase = 'pointOver';
    this.pointAt = this.t;
    this.pointTeam = team;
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
