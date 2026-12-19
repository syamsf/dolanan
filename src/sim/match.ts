import type { ShotType, SwingSide } from '../shared/protocol.ts';
import { planAiSwing } from './ai.ts';
import { isBallDead, PHYS, stepBall, type Ball } from './ball.ts';
import { isInCourt, teamOfZ } from './court.ts';
import { chooseOwner, createPlayers, homePosition, MOVE, movePlayers, type Player } from './players.ts';
import { createRng, type Rng } from './rng.ts';
import { createScore, gamesLabel, pointLabel, pointWon, serveSide, type Score } from './scoring.ts';
import { AiServer, placeForServe, serveOutcome, TOSS_APEX, tossBall, tossDropped } from './serve.ts';
import { HIT, resolveHit, resolveServe, type HitResult, type Quality, type Timing } from './shot.ts';
import type { Difficulty } from './types.ts';
import { v3, type Vec3 } from './vec.ts';

export interface MatchConfig {
  mode: 'singles' | 'doubles';
  gamesToWin: 1 | 2 | 3;
  controllers: Record<number, 'human' | 'ai'>;
  difficulty: Difficulty;
  seed: number;
}

export type PlayerInput =
  | { kind: 'swing'; ageSec: number; power: number; side: SwingSide; shot: ShotType }
  | { kind: 'serveReady' };

export type Phase = 'serveWait' | 'toss' | 'rally' | 'pointOver' | 'matchOver';

export type PointReason = 'out' | 'net' | 'doubleBounce' | 'doubleFault' | 'dead';

export type MatchEvent =
  | { type: 'hit'; slot: number; quality: Quality; timing: Timing }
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
}

const POINT_PAUSE = 1.5;
const DEAD_AFTER = 4;
const SWING_ANIM = 0.35;
/** A bounce is distinct (not rolling) if the ball rose above `rise` m or `gap` s passed since the last one. */
const ROLL = { rise: 0.1, gap: 0.15 } as const;

interface Latch {
  slot: number;
  /** absolute sim time of the ideal contact */
  contactTime: number;
  expectedSide: 'fore' | 'back';
  contactZ: number;
}

/** A pending AI action: fire at `at`, judged with timing error `dt`. */
interface AiSwing {
  slot: number;
  at: number;
  dt: number;
  power: number;
  shot: ShotType;
}

const other = (t: 0 | 1): 0 | 1 => (t === 0 ? 1 : 0);
const cloneBall = (b: Ball): Ball => ({ pos: { ...b.pos }, vel: { ...b.vel }, spin: b.spin });

export class Match {
  private readonly cfg: MatchConfig;
  private readonly rng: Rng;
  private readonly ctrl: Record<number, 'human' | 'ai'>;
  private readonly players: Player[];
  private score: Score;
  private phase: Phase = 'serveWait';
  private paused = false;
  private t = 0;
  private acc = 0;
  private ball: Ball | null = null;
  private queue: { slot: number; i: PlayerInput }[] = [];
  private swingAt = new Map<number, number>();

  // serve
  private faults = 0;
  private tossStart = 0;
  private serveStruck = false;
  private readonly aiServer: AiServer;

  // flight since the last hit
  private hitTeam: 0 | 1 = 0;
  private owner: Latch | null = null;
  private aiSwing: AiSwing | null = null;
  private netTouched = false;
  private bounces: [number, number] = [0, 0];
  private lastEventT = 0;
  private lastBounceT = -Infinity;
  private peakY = 0;

  // point over
  private pointAt = 0;
  private pointTeam: 0 | 1 = 0;

  constructor(cfg: MatchConfig) {
    this.cfg = cfg;
    this.rng = createRng(cfg.seed);
    this.ctrl = { ...cfg.controllers };
    this.players = createPlayers(cfg.mode);
    this.score = createScore(cfg.gamesToWin, cfg.mode);
    this.aiServer = new AiServer(cfg.difficulty, this.rng);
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
    };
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
      return;
    }
    // AI takeover of the ball's owner: play it if the contact is still reachable in time.
    const o = this.owner;
    if (o && o.slot === slot && !this.aiSwing && this.t <= o.contactTime + HIT.window) this.scheduleAi(o);
  }

  step(dt: number): MatchEvent[] {
    if (this.paused) {
      this.queue = [];
      return [];
    }
    const ev: MatchEvent[] = [];
    const queue = this.queue;
    this.queue = [];
    for (const q of queue) this.applyInput(q.slot, q.i, ev);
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

  private get server(): Player {
    return this.player(this.score.serverSlot) as Player;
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
      if (isServer) this.startToss();
      return;
    }
    if (i.kind !== 'swing') return;
    const swingTime = this.t - i.ageSec;
    if (this.phase === 'toss' && isServer && !this.serveStruck) {
      this.tryServe(swingTime - this.apexTime, i.power, ev);
      return;
    }
    const o = this.owner;
    if (this.phase !== 'rally' || !o || o.slot !== slot) return;
    if (this.t > o.contactTime + HIT.window + HIT.transitGrace) return;
    this.tryHit(p, swingTime - o.contactTime, i.power, i.side, i.shot, ev);
  }

  private substep(ev: MatchEvent[]): void {
    const h = PHYS.dt;
    switch (this.phase) {
      case 'serveWait':
        if (this.serverIsAi && this.aiServer.readyToToss(this.t)) this.startToss();
        break;
      case 'toss': {
        if (this.serveStruck) {
          this.flight(ev);
          break;
        }
        const power = this.serverIsAi ? this.aiServer.swingDue(this.t, this.apexTime) : null;
        if (power !== null) this.tryServe(this.t - this.apexTime, power, ev);
        if (this.serveStruck) break;
        this.ball = tossBall(this.server, this.t + h - this.tossStart);
        if (tossDropped(this.ball)) this.enterServeWait(); // re-toss, no fault
        break;
      }
      case 'rally':
        this.fireAi(ev);
        if (this.phase === 'rally') this.flight(ev);
        break;
      case 'pointOver':
        if (this.ball && !isBallDead(this.ball)) stepBall(this.ball, h);
        if (this.t - this.pointAt >= POINT_PAUSE) this.finishPoint(ev);
        break;
      case 'matchOver':
        break;
    }
    movePlayers(this.players, h);
    this.t += h;
  }

  // --- serve ----------------------------------------------------------------

  private get serverIsAi(): boolean {
    return this.isAi(this.score.serverSlot);
  }

  private enterServeWait(): void {
    this.phase = 'serveWait';
    this.serveStruck = false;
    this.aiServer.clear();
    this.owner = null;
    this.aiSwing = null;
    placeForServe(this.players, this.score.serverSlot, serveSide(this.score));
    this.ball = tossBall(this.server, 0);
    this.ball.vel.y = 0; // resting in the hand
  }

  private startToss(): void {
    this.phase = 'toss';
    this.tossStart = this.t;
    this.netTouched = false;
    this.ball = tossBall(this.server, 0);
  }

  private tryServe(dtFromApex: number, power: number, ev: MatchEvent[]): void {
    const s = this.server;
    this.swingAt.set(s.slot, this.t);
    const res = resolveServe(dtFromApex, power, { ...this.ball!.pos }, s.team, serveSide(this.score), this.rng);
    if (!res) return; // a miss; the toss keeps falling and re-tosses
    this.serveStruck = true;
    this.launch(s, res, ev, true);
  }

  private fault(ev: MatchEvent[]): void {
    this.faults++;
    if (this.faults >= 2) {
      ev.push({ type: 'fault', n: 2 });
      this.endPoint(other(this.hitTeam), 'doubleFault', ev);
      return;
    }
    ev.push({ type: 'fault', n: 1 });
    this.enterServeWait();
  }

  // --- rally ----------------------------------------------------------------

  private tryHit(p: Player, dt: number, power: number, side: SwingSide, shot: ShotType, ev: MatchEvent[]): void {
    const o = this.owner!;
    const ball = this.ball!;
    this.swingAt.set(p.slot, this.t);
    if (teamOfZ(ball.pos.z) !== p.team) return; // ball hasn't crossed yet: too early, a miss
    const res = resolveHit(
      { dt, power, side, expectedSide: o.expectedSide, shot, hitPos: { ...ball.pos }, team: p.team, mode: this.cfg.mode },
      this.rng,
    );
    if (res) this.launch(p, res, ev, false);
  }

  /** The ball leaves `p`'s racket: reset flight tracking and latch the receiving owner once. */
  private launch(p: Player, res: HitResult, ev: MatchEvent[], serve: boolean): void {
    this.ball = res.launch;
    ev.push({ type: 'hit', slot: p.slot, quality: res.quality, timing: res.timing });
    this.hitTeam = p.team;
    this.netTouched = false;
    this.bounces = [0, 0];
    this.lastEventT = this.t;
    this.lastBounceT = -Infinity;
    this.peakY = this.ball.pos.y;
    this.aiSwing = null;
    this.owner = null;

    const receivers = this.players.filter((q) => q.team !== p.team);
    // Nobody volleys a serve: predict receivers as baseline players.
    const candidates = serve ? receivers.map((q) => (q.role === 'front' ? { ...q, role: 'back' as const } : q)) : receivers;
    const pick = chooseOwner(candidates, this.ball);
    for (const q of this.players) q.target = homePosition(q);
    if (!pick) return; // out or unreachable: nobody plays it
    const { contact } = pick;
    const o: Latch = {
      slot: pick.player.slot,
      contactTime: this.t + contact.time,
      expectedSide: contact.expectedSide,
      contactZ: contact.pos.z,
    };
    this.owner = o;
    const op = this.player(o.slot)!;
    const fore = op.team === 0 ? 1 : -1;
    const offset = (contact.expectedSide === 'fore' ? -fore : fore) * MOVE.reach;
    op.target = v3(contact.pos.x + offset, 0, contact.pos.z);
    if (this.isAi(o.slot)) this.scheduleAi(o);
  }

  private scheduleAi(o: Latch): void {
    const plan = planAiSwing(this.cfg.difficulty, this.rng, o.contactZ);
    const at = Math.max(o.contactTime + plan.timingOffset, this.t);
    this.aiSwing = { slot: o.slot, at, dt: at - o.contactTime, power: plan.power, shot: plan.shot };
  }

  /**
   * Fire a due AI swing. Only called in 'rally', so a receiver waits for the serve to bounce in;
   * likewise an early net volley waits for the ball to cross. Either keeps the planned timing error.
   */
  private fireAi(ev: MatchEvent[]): void {
    const a = this.aiSwing;
    if (!a || this.t < a.at) return;
    const p = this.player(a.slot);
    if (p && teamOfZ(this.ball!.pos.z) !== p.team) return;
    this.aiSwing = null;
    if (!p || this.owner?.slot !== a.slot) return;
    this.tryHit(p, a.dt, a.power, 'auto', a.shot, ev);
  }

  /** Advance the ball in flight (serve or rally) and apply the rules to its events. */
  private flight(ev: MatchEvent[]): void {
    const ball = this.ball!;
    for (const e of stepBall(ball, PHYS.dt)) {
      if (e.type === 'net') {
        if (!this.netTouched) ev.push({ type: 'net' });
        this.netTouched = true;
        continue;
      }
      const distinct = this.peakY > ROLL.rise || this.t - this.lastBounceT >= ROLL.gap;
      this.lastBounceT = this.t;
      this.peakY = 0;
      if (!distinct) continue; // rolling: ends via isBallDead / the 4 s rule
      this.lastEventT = this.t;
      if (this.phase === 'toss') this.serveBounce(e.pos, ev);
      else this.rallyBounce(e.pos, ev);
      if (this.phase !== 'rally' && this.phase !== 'toss') return; // point over, or fault/let
    }
    this.peakY = Math.max(this.peakY, ball.pos.y);
    if (isBallDead(ball) || this.t - this.lastEventT > DEAD_AFTER) {
      if (this.phase === 'toss') this.fault(ev);
      else this.endPoint(other(teamOfZ(ball.pos.z)), 'dead', ev);
    }
  }

  private serveBounce(pos: Vec3, ev: MatchEvent[]): void {
    const receiver = other(this.hitTeam);
    const outcome = serveOutcome(pos, receiver, serveSide(this.score), this.netTouched);
    ev.push({ type: 'bounce', pos, inside: outcome !== 'fault' });
    if (outcome === 'fault') return this.fault(ev);
    if (outcome === 'let') {
      ev.push({ type: 'let' });
      return this.enterServeWait();
    }
    this.phase = 'rally';
    this.bounces[receiver] = 1;
  }

  private rallyBounce(pos: Vec3, ev: MatchEvent[]): void {
    const receiver = other(this.hitTeam);
    const side = teamOfZ(pos.z);
    const inside = side === receiver && isInCourt(pos, receiver, this.cfg.mode);
    ev.push({ type: 'bounce', pos, inside });
    if (side !== receiver) return this.endPoint(receiver, 'net', ev); // never crossed the net
    this.bounces[receiver]++;
    if (this.bounces[receiver] === 1) {
      if (!inside) this.endPoint(receiver, 'out', ev);
      return;
    }
    this.endPoint(this.hitTeam, 'doubleBounce', ev);
  }

  // --- point end ------------------------------------------------------------

  private endPoint(team: 0 | 1, reason: PointReason, ev: MatchEvent[]): void {
    ev.push({ type: 'point', team, reason });
    this.phase = 'pointOver';
    this.pointAt = this.t;
    this.pointTeam = team;
    this.owner = null;
    this.aiSwing = null;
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
