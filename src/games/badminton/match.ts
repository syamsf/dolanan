import type { ContactView, CourtInput, Difficulty, GameConfig, GameEvent, GameMatch, GameView, HitKind, ItemInput, ItemKind, PlayerInput, Quality, SideItems } from '../../core/game.ts';
import type { MatchLog } from '../../core/matchlog.ts';
import { createRng, type Rng } from '../../core/rng.ts';
import { holdOf, near, type Reach } from '../../core/reach.ts';
import { Replays } from '../../core/replay.ts';
import { ranTo } from '../../core/run.ts';
import { WINDUP_HOLD_S, mayBeWindUp, supersedes } from '../../core/windup.ts';
import { dist2D, v3, type Vec3 } from '../../core/vec.ts';
import { B_AI, planAiServe, planAiShot, type BAiProfile } from './ai.ts';
import { BCOURT, courtSign, isInCourt, isInServiceCourt, type BadmintonMode } from './court.ts';
import { boxSteer, cast, GREAT, greatPace, ITEMS, pickItem, placeBox, shotsTo, spellOf, takesBox, throughBox, type Box, type Spell } from './items.ts';
import {
  BMOVE,
  chooseOwner,
  createBPlayers,
  homePosition,
  humanContact,
  predictContact,
  servePositions,
  type BContact,
  type BPlayer,
} from './players.ts';
import { DROPS, isDropSwing, isOffBalance, OFF_BALANCE, strain, weakTarget } from './pressure.ts';
import { createBScore, rallyWon, receiverSlot, scoreLabel, serveCourt, serverSlot, type BScore } from './scoring.ts';
import { BHIT, HEIGHT, POWER, resolveShot, qualityOf, solveShuttle, steerX, ZONE, type BShot, type ShotResult } from './shots.ts';
import { SHUTTLE, simulateShuttle, stepShuttle, type Shuttle } from './shuttle.ts';

export type BPhase = 'serveWait' | 'rally' | 'pointOver' | 'matchOver';

export interface BadmintonSceneView {
  shuttle: Shuttle | null;
  players: (BPlayer & { swinging: number /* 0..1 anim phase, 0 = idle */; owner: boolean })[];
  phase: BPhase;
  /** The box over the net, in a match with items; null while there is none. */
  box?: Box | null;
  /** False shuttles that look like the real one. */
  decoys?: Shuttle[];
  /** The team with glue at its feet. */
  glued?: 0 | 1;
  /** The great shot is on its way. */
  great?: true;
}

const POINT_PAUSE = 1.5;
const SWING_ANIM = 0.35;
/** Rally states kept so a late-arriving human swing is judged where the shuttle was when it was swung. */
const HISTORY_SEC = 0.6;
const SERVE = {
  /** Swings made this soon after the serve wait began are stray motions, ignored. */
  guard: 0.3,
  /** The AI serves this long after the wait begins. */
  aiDelay: 0.8,
  /** Contact height. */
  height: 1.0,
  /** Most a human serve is back-dated to the phone's swing time. */
  backdateMax: 0.3,
  /** An aimed serve stays so far inside the lines of its box, m. */
  inside: 0.4,
} as const;
/** A swing misses unless the shuttle is within BMOVE.reach + this (horizontally); humans can't steer, so get more. */
const REACH_SLACK = { human: 2.0, ai: 1.0 } as const;
/** ... and within the hitting heights widened by this. */
const HEIGHT_SLACK = 0.1;
const LENGTHS = [5, 11, 15, 21] as const;
/** The AI aims as tennis's does: with this chance per difficulty it swings deliberately early or late by `offset`. */
export const AI_AIM = { prob: { easy: 0, normal: 0.3, hard: 0.7 }, offset: 0.12 } as const;
/** An AI's smash is announced at most this long before it swings, s. */
const THREAT_LEAD = 0.55;
/** How far ahead an AI contact is looked for, s (as players.predictContact). */
const LOOKAHEAD = 4;
/** Longer than any shuttle stays up, s. */
const FLIGHT_MAX = 10;

interface Latch {
  slot: number;
  /** absolute sim time of the ideal contact */
  contactTime: number;
  /** Where the shuttle is then. */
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
  shot: BShot;
  /** Where the shuttle is at `at`. */
  pos: Vec3;
  /** The shuttle wasn't playable when the swing came due. */
  deferred: boolean;
  /** Where it aims, when it goes for the box (Shot.steer). */
  steer?: number;
  /** Whether it will swing in vain, once worked out; for the drawing only. */
  miss?: boolean;
}

/** A human's in-window swing; an early one is held until the shuttle reaches the contact. */
interface HumanSwing {
  slot: number;
  dt: number;
  power: number;
  side: 'fore' | 'back' | 'auto';
  tip?: number;
  drop: boolean;
  steer?: number;
}

/** What a team holds, and whether its next hit uses it. */
interface Side { held: readonly ItemKind[]; set: boolean; /** its meter, 0 to 100 */ power: number; /** the next hit is the great shot */ great: boolean }

/** Shuttle and player positions at sim time `t`. */
interface Snapshot {
  t: number;
  shuttle: Shuttle;
  pos: Vec3[];
}

/** The flight in play: who hit it, and whether it is a serve (judged against the service court). */
interface Flight {
  hitterTeam: 0 | 1;
  slot: number;
  serve: boolean;
  /** What was used for it. */
  spell?: Spell;
}

const cloneShuttle = (s: Shuttle): Shuttle => ({ ...s, pos: { ...s.pos }, vel: { ...s.vel } });
/** Where the shuttle will be in `sec`. */
function shuttleAfter(now: Shuttle, sec: number): Vec3 {
  const s = cloneShuttle(now);
  simulateShuttle(s, sec, () => {});
  return s.pos;
}
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const onSide = (z: number, team: 0 | 1): boolean => (team === 0 ? z >= 0 : z <= 0);
const other = (team: 0 | 1): 0 | 1 => (team === 0 ? 1 : 0);

const inReach = (hitter: Vec3, s: Vec3, slack: number): boolean =>
  dist2D(hitter, s) <= BMOVE.reach + slack &&
  s.y >= BMOVE.minHeight - HEIGHT_SLACK &&
  s.y <= BMOVE.maxHeight + HEIGHT_SLACK;

const KIND_LABEL: Record<Exclude<HitKind, 'smash'>, string> = { drop: 'DROP SHOT', save: 'GREAT SAVE!', offBalance: 'OFF BALANCE' };

/** The label shown beside a hitter. */
function hitLabel(quality: Quality, dt: number, kind: HitKind | undefined): string {
  if (kind && kind !== 'smash') return KIND_LABEL[kind];
  if (quality === 'perfect') return kind === 'smash' ? 'SMASH!' : 'NICE!';
  return dt < 0 ? 'EARLY' : 'LATE';
}

/** Human serve: power below POWER.serveLong is short; the rest of the power sets the depth. */
function humanServe(power: number): { shot: BShot; depth: number } {
  const long = power >= POWER.serveLong;
  const depth = long ? (power - POWER.serveLong) / (1 - POWER.serveLong) : power / POWER.serveLong;
  return { shot: long ? 'serveLong' : 'serveShort', depth: clamp01(depth) };
}

/** How far an AI player can be from the shuttle `t` s after the hit and still meet it: it runs only after its reaction. */
const aiReach = (prof: BAiProfile, t: number): number => prof.speed * Math.max(0, t - prof.reaction) + BMOVE.reach;

/**
 * The AI's swing moment: the time (s after the hit) nearest `wanted`, within [lo, hi], at which
 * the shuttle is playable by `team` (hittable height, on its side) and an AI with `prof` starting
 * at `from` can reach it; with where it is then. If no playable moment is reachable, the nearest playable one.
 */
function aiSwingPoint(
  launch: Shuttle,
  team: 0 | 1,
  from: Vec3,
  prof: BAiProfile,
  wanted: number,
  lo: number,
  hi: number,
): { t: number; pos: Vec3 } | null {
  let best: { t: number; pos: Vec3 } | null = null;
  let reachable: { t: number; pos: Vec3 } | null = null;
  const nearer = (t: number, than: { t: number } | null): boolean => !than || Math.abs(t - wanted) < Math.abs(than.t - wanted);
  simulateShuttle(cloneShuttle(launch), hi, (s, t) => {
    if (t < lo || s.pos.y < BMOVE.minHeight || s.pos.y > BMOVE.maxHeight || !onSide(s.pos.z, team)) return;
    if (nearer(t, best)) best = { t, pos: { ...s.pos } };
    if (dist2D(from, s.pos) <= aiReach(prof, t) && nearer(t, reachable)) reachable = { t, pos: { ...s.pos } };
  });
  return reachable ?? best;
}

/**
 * The AI's ideal contact: as predictContact, but the earliest playable point the AI itself can
 * reach, at its own speed after its reaction time.
 */
function aiContact(shuttle: Shuttle, p: BPlayer, prof: BAiProfile): BContact | null {
  let found: BContact | null = null;
  simulateShuttle(cloneShuttle(shuttle), LOOKAHEAD, (s, t) => {
    if (!onSide(s.pos.z, p.team) || s.pos.y < BMOVE.minHeight || s.pos.y > BMOVE.maxHeight) return;
    if (dist2D(s.pos, p.pos) <= aiReach(prof, t)) {
      found = { time: t, pos: { ...s.pos } };
      return true;
    }
  });
  return found;
}

function movePlayers(players: BPlayer[], dt: number, speedOf: (p: BPlayer) => number): void {
  for (const p of players) {
    const d = dist2D(p.pos, p.target);
    const step = speedOf(p) * dt;
    if (d <= step) {
      p.pos.x = p.target.x;
      p.pos.z = p.target.z;
    } else {
      p.pos.x += ((p.target.x - p.pos.x) / d) * step;
      p.pos.z += ((p.target.z - p.pos.z) / d) * step;
    }
  }
}

export class BadmintonMatch implements GameMatch {
  /** Test hook, unused by the game: where serves aim instead of the receiver's service court. */
  forTest_serveTarget: Vec3 | null = null;

  private readonly log: MatchLog | undefined;
  private readonly mode: BadmintonMode;
  private readonly near: Reach;
  private readonly reach = new Map<number, Reach>();
  /** The latest anyone sees the match, s. */
  private latest: number;
  /** How long the match has stood still since the ball was last hit s, for a swing on its way from another screen. */
  private stood = 0;
  private readonly difficulty: Difficulty;
  private readonly rng: Rng;
  private readonly ctrl: Record<number, 'human' | 'ai'>;
  private readonly players: BPlayer[];
  private score: BScore;
  private phase: BPhase = 'serveWait';
  private paused = false;
  private t = 0;
  private acc = 0;
  private shuttle: Shuttle | null = null;
  private flight: Flight | null = null;
  /** When it was hit. */
  private flightStart = 0;
  /** Where the shuttle in flight comes down on the receivers' side, and when. */
  private landing: { team: 0 | 1; pos: Vec3; at: number } | null = null;
  private queue: { slot: number; i: CourtInput | ItemInput }[] = [];
  private swingAt = new Map<number, number>();
  private history: Snapshot[] = [];
  private serveWaitStart = 0;

  // this rally
  private lastKind: HitKind | undefined;
  /** Drops each team has played. */
  private drops: [number, number] = [0, 0];
  /** The shot in flight is a drop that fooled the AI it was played to. */
  private fooled = false;
  /** Whether each team's last hit fooled the AI: its next one won't. */
  private fooledBefore: [boolean, boolean] = [false, false];
  /** The slots whose last hit was an off-balance one. */
  private readonly weak = new Set<number>();
  /** Until when a player stumbles, by slot. */
  private readonly stumbleEnd = new Map<number, number>();

  // since the last hit
  private owner: Latch | null = null;
  /** The latest owner latch, kept past the point's end so a swing arriving late can still be named late. */
  private lastLatch: Latch | null = null;
  /** Slots whose one judged swing for the current shuttle is spent. */
  private attempted = new Set<number>();
  private aiSwing: AiSwing | null = null;
  /** An AI owner starts running to its contact only after its reaction time. */
  private pendingMove: { slot: number; at: number; target: Vec3 } | null = null;
  private pendingHuman: HumanSwing | null = null;
  /** The shuttle is down at `at`, ruled on at `until` unless the human owner's swing arrives first. */
  private landed: { at: number; until: number; pos: Vec3 } | null = null;
  /** A serve swing that may be a wind-up, held until `until` for the real swing; `at` is when it serves. */
  private pendingServe: { p: BPlayer; at: number; swingTime: number; power: number; side: 'fore' | 'back' | 'auto'; steer?: number; until: number } | null = null;
  /** Owners already told their swing was early for the current shuttle (stray motions repeat). */
  private readonly warnedEarly = new Set<number>();

  /** In a match with items: the box, when the next one comes, what each team holds, and the false shuttles. Their chances are their own, so that the rest of the match has the same ones without them. */
  private readonly items: { rng: Rng; box: Box | null; next: number; sides: [Side, Side]; decoys: Shuttle[] } | null;
  /** Whose items go off by themselves. */
  private buttonless: readonly number[] = [];

  // point over
  private readonly replays = new Replays();
  private pointAt = 0;
  private pointTeam: 0 | 1 = 0;

  constructor(cfg: GameConfig) {
    this.log = cfg.log;
    this.mode = cfg.mode;
    this.near = near(cfg.screenDelay ?? 0);
    this.latest = this.near.delay;
    this.difficulty = cfg.difficulty;
    this.rng = createRng(cfg.seed);
    this.ctrl = { ...cfg.controllers };
    this.players = createBPlayers(cfg.mode);
    const target = LENGTHS.find((l) => l === cfg.length) ?? 21;
    this.score = createBScore(target, cfg.mode);
    this.items = cfg.special ? { rng: createRng(cfg.seed ^ 0x17e35), box: null, next: 0, sides: [{ held: [], set: false, power: 0, great: false }, { held: [], set: false, power: 0, great: false }], decoys: [] } : null;
    this.enterServeWait();
  }

  get view(): GameView {
    const s = this.score;
    const players = this.players.map((p) => ({
      ...p,
      pos: { ...p.pos },
      target: { ...p.target },
      swinging: this.swingPhase(p.slot),
      owner: this.owner?.slot === p.slot,
      stumble: Math.max(0, ((this.stumbleEnd.get(p.slot) ?? 0) - this.t) / OFF_BALANCE.stumble),
    }));
    const scene: BadmintonSceneView = {
      shuttle: this.shuttle ? cloneShuttle(this.shuttle) : null,
      players,
      phase: this.phase,
      ...this.itemsScene(),
    };
    const waiting = this.phase === 'serveWait';
    const label = scoreLabel(s);
    const replay = this.phase === 'pointOver' ? this.replays.view(this.t) : null;
    // The point counts from the end of its pause, but nobody has to wait through a replay to see it.
    const { points } = replay ? rallyWon(s, this.pointTeam) : s;
    return {
      phase: this.phase,
      clock: this.t,
      replay,
      serveWaitSlot: waiting ? serverSlot(s, this.mode) : null,
      atServeBoundary: waiting,
      paused: this.paused,
      players: players.map((p) => ({ slot: p.slot, team: p.team, pos: p.pos, swinging: p.swinging, owner: p.owner, stumble: p.stumble, goal: p.target })),
      scoreLabel: label,
      hudScore: { games: null, points: [`${points[0]}`, `${points[1]}`], serving: s.servingTeam, ...(this.items ? { items: this.items.sides.map(({ held, set, power, great }) => ({ held: [...held], ...(set ? { set } : {}), power, ...(great ? { great } : {}) })) as unknown as [SideItems, SideItems] } : {}) },
      resultLabel: `${s.points[0]}\u2013${s.points[1]}`,
      winner: s.winner,
      ball: this.shuttle ? { ...this.shuttle.pos } : null,
      contact: this.contactView(),
      landing: this.landing && !this.hidden && this.t < this.landing.at - 1e-9 ? { team: this.landing.team, pos: { ...this.landing.pos } } : null,
      threat: this.threatView(),
      chance: this.lastKind === 'offBalance' ? this.owner?.slot ?? null : null,
      scene,
    };
  }

  private contactView(): ContactView | null {
    const o = this.owner;
    return o && { slot: o.slot, inSec: o.contactTime - this.t, pos: { ...o.pos }, perfectSec: this.flight?.spell?.great ? ITEMS.great.window : BHIT.perfect, swung: this.attempted.has(o.slot), planned: this.plannedHit(o), ...(this.fooled && this.pendingMove ? { fooled: true } : {}), ...(this.hidden ? { hidden: true } : {}) };
  }

  /** How far the shuttle in flight is over the net, m. */
  private get over(): number {
    return (this.flight?.hitterTeam === 0 ? -1 : 1) * (this.shuttle?.pos.z ?? 0);
  }

  /** Whoever has to play it can't be told when and where: it swerves, or there are false ones. */
  private get hidden(): boolean {
    const s = this.flight?.spell;
    return this.phase === 'rally' && s !== undefined && (s.swerve > 0 || this.doubtful(s));
  }

  /** The false ones are still there. */
  private doubtful(s: Spell): boolean {
    return s.until !== null && this.over < s.until && (!this.owner || this.owner.contactTime - this.t > ITEMS.twin.last);
  }

  private itemsScene(): Pick<BadmintonSceneView, 'box' | 'decoys' | 'glued' | 'great'> {
    const { items: i, flight: f } = this;
    if (!i) return {};
    return {
      box: i.box && { ...i.box },
      ...(i.decoys.length > 0 ? { decoys: i.decoys.map(({ pos, vel }) => ({ pos: { ...pos }, vel: { ...vel } })) } : {}),
      ...(this.phase === 'rally' && f?.spell?.run ? { glued: other(f.hitterTeam) } : {}),
      ...(this.phase === 'rally' && f?.spell?.great ? { great: true } : {}),
    };
  }

  private plannedHit(o: Latch): ContactView['planned'] {
    const a = this.aiSwing;
    if (a) {
      a.miss ??= this.willMiss(a, o);
      return a.deferred ? null : { inSec: a.at - this.t, pos: { ...a.pos }, ...(a.miss ? { miss: true } : {}) };
    }
    return this.pendingHuman ? { inSec: Math.max(0, o.contactTime - this.t), pos: { ...o.pos } } : null;
  }

  private threatView(): GameView['threat'] {
    const a = this.aiSwing;
    if (a?.shot !== 'smash' || a.at - this.t > THREAT_LEAD) return null;
    // Stretched and mistimed, it will manage only a weak shot.
    const great = this.flight?.spell?.great || this.items?.sides[a.slot < 2 ? 0 : 1].great; // which nothing makes weak
    if (!great && isOffBalance(this.owner?.strain ?? 0, qualityOf(a.dt))) return null;
    return { slot: a.slot, inSec: Math.max(0, a.at - this.t) };
  }

  /** Whether the computer's swing is lost already: mistimed, beaten after a weak shot, or too far a run. */
  private willMiss(a: AiSwing, o: Latch): boolean {
    const great = this.flight?.spell?.great || this.items?.sides[a.slot < 2 ? 0 : 1].great;
    if (Math.abs(a.dt) > (this.flight?.spell?.great ? ITEMS.great.window : BHIT.window) || (!great && this.weak.has(a.slot) && o.strain > OFF_BALANCE.run)) return true;
    // Step for step what is to come, so that it holds to the last centimetre.
    const p = this.player(a.slot)!;
    let { pos, target } = p;
    let t = this.t;
    for (; t < a.at; t += SHUTTLE.dt) {
      if (this.pendingMove && t >= this.pendingMove.at) target = this.pendingMove.target;
      pos = ranTo(pos, target, this.speedOf(p, t) * SHUTTLE.dt);
    }
    // half a step less: the look-ahead rounds up
    return t > o.contactTime + BHIT.window || !inReach(pos, shuttleAfter(this.shuttle!, t - this.t - SHUTTLE.dt / 2), REACH_SLACK.ai);
  }

  input(slot: number, i: PlayerInput): void {
    if (i.kind !== 'swing' && i.kind !== 'serveReady' && i.kind !== 'use' && i.kind !== 'power') return;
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
      if (this.pendingMove?.slot === slot) this.applyPendingMove();
      return;
    }
    // AI takeover of the shuttle's owner: play it if the contact is still reachable in time.
    const o = this.owner;
    if (o && o.slot === slot && !this.aiSwing && this.t <= o.contactTime + BHIT.window) this.logPlan(this.scheduleAi(o, this.t));
  }

  setButtonless(slots: readonly number[]): void {
    this.buttonless = slots;
    // Also what somebody with a button has kept until now: nobody could say any more when to use it.
    this.items?.sides.forEach((side, team) => {
      const people = this.players.filter((p) => p.team === team && !this.isAi(p.slot));
      if (people.length === 0 || this.decides(team as 0 | 1)) return;
      side.set = side.held.length > 0;
      side.great = side.power >= 100;
    });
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

  /** The shuttle is at a player whose swing may still be on its way (Reach.stands). */
  private standsStill(): boolean {
    const o = this.owner;
    if (this.phase !== 'rally' || !o || this.t < o.contactTime || this.isAi(o.slot) || !this.reachOf(o.slot).stands) return false;
    if (this.pendingHuman) return this.clock < this.strikeTime(this.pendingHuman, o);
    return !this.attempted.has(o.slot) && this.clock < o.contactTime + BHIT.window + this.lagOf(o.slot);
  }

  /** When an in-window swing is struck: at the contact, but one that may be a wind-up waits past it for the real swing. It is back-dated to the contact either way. */
  private strikeTime(sw: HumanSwing, o: Latch): number {
    const r = this.reachOf(sw.slot);
    if (this.tooFarOff(sw)) return o.contactTime + ITEMS.great.window + this.lagOf(sw.slot);
    return o.contactTime + (mayBeWindUp(sw.side, sw.power) ? holdOf(r, WINDUP_HOLD_S) + r.delay : 0);
  }

  /**
   * Advance by `dt`. `nowMs` is the host clock (ms) at the sim time this step starts from: an input
   * stamped with `arrivedMs` is aged by the gap, so `ageSec` is measured against the sim time it is applied at.
   */
  step(dt: number, nowMs?: number): GameEvent[] {
    if (this.paused) {
      this.queue = [];
      return [];
    }
    const ev: GameEvent[] = [];
    const queue = this.queue;
    this.queue = [];
    for (const q of queue) {
      const i = q.i;
      if (i.arrivedMs !== undefined && nowMs !== undefined) {
        this.applyInput(q.slot, { ...i, ageSec: Math.max(0, (i.ageSec ?? 0) + (nowMs - i.arrivedMs) / 1000) }, ev);
      } else this.applyInput(q.slot, i, ev);
    }
    this.acc += dt;
    while (this.acc >= SHUTTLE.dt - 1e-9) {
      this.acc -= SHUTTLE.dt;
      this.substep(ev);
    }
    return ev;
  }

  /** Test hook, unused by the game: `slot` has just hit `s` (a rally shot, not a serve). */
  forTest_launch(slot: number, s: Shuttle, kind?: HitKind): void {
    const p = this.player(slot);
    if (!p) return;
    this.phase = 'rally';
    this.lastKind = kind;
    this.startFlight(p, cloneShuttle(s), this.t, [], false);
  }

  // ---------------------------------------------------------------------------

  private isAi(slot: number): boolean {
    return (this.ctrl[slot] ?? 'ai') === 'ai';
  }

  /**
   * How long after the moment they swung at a swing of `slot` may come; on a late screen it is also made later. One that
   * comes later still is reported as lag (or late) instead of judged, and a landing waits as long before it is ruled on.
   */
  private lagOf(slot: number): number {
    const { delay, transit } = this.reachOf(slot);
    return delay + transit;
  }

  private player(slot: number): BPlayer | undefined {
    return this.players.find((p) => p.slot === slot);
  }

  /** The AI's level; one just fooled by a drop sets off later, and plans for that. */
  private aiProfile(): BAiProfile {
    const prof = B_AI[this.difficulty];
    const slow = this.flight?.spell?.slow ?? 1;
    return this.fooled || slow < 1 ? { ...prof, speed: prof.speed * slow, reaction: prof.reaction + (this.fooled ? DROPS.delay : 0) } : prof;
  }

  /** AI players run at their difficulty's speed (after its reaction delay); humans at BMOVE.speed. */
  private speedOf(p: BPlayer, at = this.t): number {
    if (!this.isAi(p.slot)) return BMOVE.speed; // also while stumbling: they can't steer, so must always get a fair swing
    const stumbling = (this.stumbleEnd.get(p.slot) ?? 0) > at;
    const f = this.flight;
    const glued = f && f.hitterTeam !== p.team ? f.spell?.slow ?? 1 : 1;
    return B_AI[this.difficulty].speed * (stumbling ? OFF_BALANCE.slow : 1) * glued;
  }

  private get server(): BPlayer {
    return this.player(serverSlot(this.score, this.mode)) as BPlayer;
  }

  private swingPhase(slot: number): number {
    const at = this.swingAt.get(slot);
    if (at === undefined) return 0;
    const k = (this.t - at) / SWING_ANIM;
    return k >= 1 ? 0 : Math.max(k, 0.01);
  }

  private applyInput(slot: number, i: CourtInput | ItemInput, ev: GameEvent[]): void {
    const p = this.player(slot);
    if (p && !this.isAi(slot) && i.kind === 'use' && this.items) {
      const side = this.items.sides[p.team];
      side.set = side.held.length > 0 && !side.set;
    }
    if (p && !this.isAi(slot) && i.kind === 'power' && this.items) {
      const side = this.items.sides[p.team];
      side.great = side.power >= 100;
    }
    if (!p || this.isAi(slot) || i.kind !== 'swing') return;
    const { delay, waits } = this.reachOf(slot);
    const made = this.clock - i.ageSec;
    if (this.phase === 'serveWait') {
      if (p === this.server && made - (waits ? delay : 0) >= this.serveWaitStart + SERVE.guard) {
        this.serveSwing(p, Math.max(made, this.t - SERVE.backdateMax), made, i, ev);
      }
      return;
    }
    if (this.phase === 'pointOver' && this.replays.skip(made - this.stood - (waits ? delay : 0))) {
      if (this.replays.sec === 0) this.finishPoint(ev); // at once: no picture may come between
      return;
    }
    const swingTime = made - delay; // the moment they saw and swung at
    const o = this.owner;
    const last = this.lastLatch;
    if (last && last.slot === slot && this.clock > last.contactTime + BHIT.window + this.lagOf(slot)) {
      // Arrived after the shuttle went past (possibly after the point ended): ignored, but said so.
      if (this.attempted.has(slot)) {
        this.log?.swung(slot, 'extra', null, i, this.t);
        return;
      }
      this.attempted.add(slot);
      const why = Math.abs(swingTime - last.contactTime) <= BHIT.window ? 'lag' : 'late';
      this.log?.swung(slot, why, swingTime - last.contactTime, i, this.t);
      ev.push({ type: 'swingMissed', slot, why });
      return;
    }
    if (this.phase !== 'rally') {
      // After the point was ruled: it does not count, but they hear why, and the record says there was a swing.
      if (last?.slot === slot) {
        const off = swingTime - last.contactTime;
        const how = this.attempted.has(slot) ? 'extra' : off < -BHIT.window ? 'early' : off <= BHIT.window ? 'lag' : 'late';
        this.log?.swung(slot, how, off, i, this.t);
        if (how === 'lag' || how === 'late') {
          this.attempted.add(slot);
          ev.push({ type: 'swingMissed', slot, why: how });
        }
      }
      return;
    }
    if (!o || o.slot !== slot) {
      this.log?.swung(slot, 'stray', null, i, this.t);
      return;
    }
    const dt = swingTime - o.contactTime;
    if (dt < -BHIT.window) {
      // Before the window: ignored and the attempt kept, so a stray motion doesn't cost the shuttle.
      this.log?.swung(slot, 'early', dt, i, this.t);
      if (!this.warnedEarly.has(slot)) ev.push({ type: 'swingMissed', slot, why: 'early' });
      this.warnedEarly.add(slot);
      return;
    }
    if (this.attempted.has(slot)) {
      // One judged swing per shuttle, except that the real swing replaces a wind-up still waiting for it.
      const held = this.pendingHuman;
      if (held?.slot === slot && supersedes({ ms: held.dt * 1000, side: held.side, power: held.power }, { ms: dt * 1000, side: i.side, power: i.power })) {
        this.log?.swung(slot, 'counted', dt, i, this.t);
        this.pendingHuman = { slot, dt, power: i.power, side: i.side, tip: i.tip, drop: i.drop === true, steer: i.steer };
      } else this.log?.swung(slot, 'extra', null, i, this.t);
      return;
    }
    this.attempted.add(slot);
    if (dt > BHIT.window || (this.landed && swingTime > this.landed.at)) {
      this.log?.swung(slot, 'late', dt, i, this.t);
      ev.push({ type: 'swingMissed', slot, why: 'late' });
      return;
    }
    this.log?.swung(slot, 'counted', dt, i, this.t);
    this.swingAt.set(slot, this.t);
    const swing: HumanSwing = { slot, dt, power: i.power, side: i.side, tip: i.tip, drop: i.drop === true, steer: i.steer };
    if (o.contactTime <= this.t && !this.holds(swing, o)) this.humanHit(swing, ev);
    else this.pendingHuman = swing; // early: struck when the shuttle gets there
  }

  /** Whether `sw` may be a wind-up whose real swing, made at the shuttle as they see it, is still to come. */
  private holds(sw: HumanSwing, o: Latch): boolean {
    if (this.tooFarOff(sw)) return this.clock < this.strikeTime(sw, o);
    return mayBeWindUp(sw.side, sw.power) && this.clock < o.contactTime + this.reachOf(sw.slot).delay;
  }

  /** What may be a wind-up can't answer the great shot itself, so nothing is lost by waiting for the real swing for as long as one could still come. */
  private tooFarOff(sw: HumanSwing): boolean {
    return this.flight?.spell?.great === true && mayBeWindUp(sw.side, sw.power) && Math.abs(sw.dt) > ITEMS.great.window;
  }

  /** Strike a human's in-window swing at the latched contact: the shuttle and player as they were then. */
  private humanHit(sw: HumanSwing, ev: GameEvent[]): void {
    const o = this.owner;
    const p = this.player(sw.slot);
    if (!o || o.slot !== sw.slot || !p || this.isAi(sw.slot)) return;
    const at = this.stateAt(o.contactTime);
    const shot = isDropSwing(sw.drop, sw.power, at.shuttle.pos.y) ? 'drop' : undefined;
    this.strike(p, at, sw.dt, sw.power, sw.tip, shot, REACH_SLACK.human, ev, sw.steer);
  }

  private substep(ev: GameEvent[]): void {
    const h = SHUTTLE.dt;
    if (this.standsStill()) {
      this.stood += h;
      return;
    }
    if (this.pendingMove && this.t >= this.pendingMove.at) this.applyPendingMove();
    switch (this.phase) {
      case 'serveWait':
        if (this.pendingServe && this.t >= this.pendingServe.until) this.releaseServe(ev);
        else if (this.isAi(this.server.slot) && this.t >= this.serveWaitStart + SERVE.aiDelay) this.aiServe(ev);
        break;
      case 'rally':
        if (this.items && !this.items.box && this.t >= this.items.next) this.items.box = placeBox(this.items.rng);
        this.record();
        if (this.pendingHuman && this.owner && this.clock >= this.strikeTime(this.pendingHuman, this.owner)) {
          const sw = this.pendingHuman;
          this.pendingHuman = null;
          this.humanHit(sw, ev);
        }
        if (this.landed) {
          if (this.t >= this.landed.until || (this.attempted.has(this.owner!.slot) && !this.pendingHuman)) this.ruleLanding(this.landed.pos, ev, this.landed.at);
          break;
        }
        this.fireAi(ev);
        this.advance(this.t, ev);
        break;
      case 'pointOver':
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
    this.history.push({ t: this.t, shuttle: cloneShuttle(this.shuttle!), pos: this.players.map((p) => ({ ...p.pos })) });
    while (this.history[0]!.t < this.t - HISTORY_SEC - this.latest) this.history.shift();
  }

  /** The rally state at `time`, clamped to the oldest one kept (never before the current flight's hit). */
  private stateAt(time: number): Snapshot {
    const now: Snapshot = { t: this.t, shuttle: this.shuttle!, pos: this.players.map((p) => p.pos) };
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
    this.stood = 0;
    this.serveWaitStart = this.t;
    this.pendingServe = null;
    this.flight = null;
    this.landing = null;
    this.history = [];
    this.lastLatch = null;
    this.lastKind = undefined;
    this.drops = [0, 0];
    this.fooled = false;
    this.fooledBefore = [false, false];
    this.stumbleEnd.clear();
    this.weak.clear();
    if (this.items) Object.assign(this.items, { box: { ...placeBox(this.items.rng), shut: true }, decoys: [] });
    this.clearOwnership();
    const at = servePositions(this.players, this.score, this.mode);
    for (const p of this.players) {
      p.pos = { ...at.get(p.slot)! };
      p.target = { ...p.pos };
    }
    const s = this.server;
    this.shuttle = { pos: v3(s.pos.x, SERVE.height, s.pos.z), vel: v3(0, 0, 0) }; // in the server's hand
  }

  private aiServe(ev: GameEvent[]): void {
    const shot = planAiServe(this.difficulty, this.rng);
    this.serve(this.server, shot, this.rng(), this.t, ev);
  }

  /**
   * `p` serves at `at`: from its position at SERVE.height into the receiver's diagonal service
   * court, `depth` (0..1) across the shot's landing zone. Serve quality is always good.
   */
  /**
   * A human serve swing. One that may be a wind-up is held for WINDUP_HOLD_S so the real swing can
   * take its place; the serve is still dated to the held swing's own time.
   */
  private serveSwing(p: BPlayer, at: number, swingTime: number, i: Extract<PlayerInput, { kind: 'swing' }>, ev: GameEvent[]): void {
    const { power, side, steer } = i;
    const held = this.pendingServe;
    if (held && !supersedes({ ms: held.swingTime * 1000, side: held.side, power: held.power }, { ms: swingTime * 1000, side, power })) return;
    this.log?.swung(p.slot, 'serve', null, i, this.t);
    if (held) {
      this.pendingServe = { ...held, at, swingTime, power, side, steer };
      if (!mayBeWindUp(side, power)) this.releaseServe(ev);
      return;
    }
    if (mayBeWindUp(side, power)) {
      this.pendingServe = { p, at, swingTime, power, side, steer, until: this.t + holdOf(this.reachOf(p.slot), WINDUP_HOLD_S) };
      return;
    }
    const { shot, depth } = humanServe(power);
    this.serve(p, shot, depth, at, ev, steer);
  }

  private releaseServe(ev: GameEvent[]): void {
    const held = this.pendingServe;
    this.pendingServe = null;
    if (!held) return;
    const { shot, depth } = humanServe(held.power);
    this.serve(held.p, shot, depth, held.at, ev, held.steer);
  }

  private serve(p: BPlayer, shot: BShot, depth: number, swungAt: number, ev: GameEvent[], steer = 0): void {
    // Where the match stands still for their swings it leaves now: back-dated, it would take its delay out of the receiver's time.
    const at = !this.isAi(p.slot) && this.reachOf(p.slot).stands ? this.t : swungAt;
    const receiving = other(p.team);
    const halfWidth = this.mode === 'singles' ? BCOURT.singlesHalfWidth : BCOURT.doublesHalfWidth;
    const [d0, d1] = ZONE[shot];
    const d = d0 + (d1 - d0) * depth;
    const x = courtSign(receiving, serveCourt(this.score)) * (halfWidth / 2) + steerX(steer, p.team, halfWidth / 2 - SERVE.inside);
    const target = this.forTest_serveTarget ?? v3(x, 0, receiving === 0 ? d : -d);
    const launch = solveShuttle(v3(p.pos.x, SERVE.height, p.pos.z), target, shot);
    this.swingAt.set(p.slot, this.t);
    ev.push({ type: 'hit', slot: p.slot, quality: 'good', label: 'SERVE', hard: false, pos: { ...launch.pos } });
    this.log?.struck({ slot: p.slot, ai: this.isAi(p.slot), at, serve: true, shot, quality: 'good', timing: null, target });
    this.phase = 'rally';
    this.startFlight(p, launch, at, ev, true);
  }

  // --- rally ----------------------------------------------------------------

  /** `p` meets the shuttle as in snapshot `s`, `dt` from the ideal contact: a miss if out of reach. */
  private strike(
    p: BPlayer,
    s: Snapshot,
    dt: number,
    power: number,
    tip: number | undefined,
    shot: BShot | undefined,
    slack: number,
    ev: GameEvent[],
    steer?: number,
  ): void {
    const at = s.shuttle.pos;
    this.swingAt.set(p.slot, this.t);
    if (!onSide(at.z, p.team)) return; // not over the net yet: a miss
    if (!inReach(s.pos[this.players.indexOf(p)]!, at, slack)) return; // nowhere near: a miss
    const used = this.items?.sides[p.team];
    if (this.flight?.spell?.great || used?.great) return this.strikeGreat(p, s, dt, power, steer, ev);
    // A meteor is a smash, whatever it was going to be.
    if (used?.set && spellOf(used.held).fire > 1 && at.y >= HEIGHT.smashMin) shot = 'smash';
    const res = resolveShot({ dt, power, tip, hitPos: { ...at }, team: p.team, mode: this.mode, shot, steer }, this.rng);
    if (!res) return;
    const strained = this.owner?.strain ?? 0;
    const again = this.weak.delete(p.slot);
    // Set up by a weak shot and stretched again, the AI is beaten, however good its timing: that is how a rally is won.
    if (again && this.isAi(p.slot) && strained > OFF_BALANCE.run) return;
    if (isOffBalance(strained, res.quality)) {
      this.weak.add(p.slot);
      res.shot = 'lift';
      res.target = weakTarget(at, p.team, this.isAi(p.slot) ? 'ai' : 'human', this.rng);
      res.launch = solveShuttle(at, res.target, 'lift');
      this.stumbleEnd.set(p.slot, s.t + OFF_BALANCE.stumble);
      this.hit(p, res, dt, s.t, 'offBalance', ev);
    } else {
      const saved = this.lastKind === 'smash' && res.quality === 'perfect';
      this.hit(p, res, dt, s.t, res.shot === 'smash' || res.shot === 'drop' ? res.shot : saved ? 'save' : undefined, ev);
    }
  }

  /** The great shot, or the only answer to one. Neither can go astray, nor does a long run matter. */
  private strikeGreat(p: BPlayer, s: Snapshot, dt: number, power: number, steer: number | undefined, ev: GameEvent[]): void {
    const { window } = ITEMS.great;
    const back = this.flight?.spell?.great === true;
    if (!back && Math.abs(dt) > BHIT.window) return; // no swing at all, as with any other shot
    if (back && Math.abs(dt) > window) {
      ev.push({ type: 'swingMissed', slot: p.slot, why: dt < 0 ? 'early' : 'late' });
      return;
    }
    this.weak.delete(p.slot);
    const at = s.shuttle.pos;
    const off = Math.max(-window, Math.min(window, dt));
    // The hardest shot that comes down in the court from there, flown to the end: one that touches the net would be a poor great shot.
    const lands = ({ launch }: ShotResult): boolean => {
      const down = this.findLanding(launch, 0, other(p.team));
      return down !== null && isInCourt(down.pos, other(p.team), this.mode);
    };
    const sent = (['smash', 'drive', 'lift', 'clear'] as const).map((shot) => () => resolveShot({ dt: off, power: Math.max(power, 0.7), hitPos: { ...at }, team: p.team, mode: this.mode, shot, steer }, this.rng)!);
    let res = sent[0]!();
    for (const next of sent.slice(1)) if (!lands(res)) res = next();
    // An answer goes back as a meteor. If its player had a great shot of their own ready, that is kept for later.
    this.hit(p, res, dt, s.t, 'smash', ev, back ? 'back' : 'shot');
  }

  /** The meter of `team` gets `by` more. */
  private charge(team: 0 | 1, by: number, slot: number, ev: GameEvent[]): void {
    const side = this.items!.sides[team];
    if (side.power >= 100) return;
    side.power = Math.min(100, side.power + by);
    if (side.power < 100) return;
    side.great = !this.decides(team);
    ev.push({ type: 'fx', name: 'full', data: { slot } });
    for (const q of this.players) if (q.team === team && !this.isAi(q.slot)) ev.push({ type: 'buzz', slot: q.slot, kind: 'full' });
  }

  private hit(p: BPlayer, res: ShotResult, dt: number, hitTime: number, kind: HitKind | undefined, ev: GameEvent[], great?: 'shot' | 'back'): void {
    const side = this.items?.sides[p.team];
    const uses = side?.set && !great;
    const spell = great === 'shot' ? GREAT : great ? spellOf(['fire', 'fire']) : uses ? spellOf(side.held) : undefined;
    if (great === 'shot') Object.assign(side!, { power: 0, great: false });
    const decoys = spell ? cast(spell, res.launch, res.target, res.shot, this.mode) : [];
    if (great === 'shot') res.launch.pace = greatPace(res.launch);
    if (uses) Object.assign(side, { held: [], set: false });
    ev.push({
      type: 'hit', slot: p.slot, quality: res.quality, label: hitLabel(res.quality, dt, kind),
      hard: kind === 'smash' || (spell?.fire ?? 0) > 0, pos: { ...res.launch.pos }, ...(kind ? { kind } : {}), ...(uses ? { items: spell!.items } : {}), ...(great ? { great } : {}),
    });
    if (great) ev.push({ type: 'fx', name: 'used', pos: { ...res.launch.pos }, data: { items: [], great } });
    if (side && !great) this.charge(p.team, res.quality === 'perfect' ? ITEMS.great.gains.perfect : ITEMS.great.gains.hit, p.slot, ev);
    if (uses) ev.push({ type: 'fx', name: 'used', pos: { ...res.launch.pos }, data: { items: spell!.items } }); // after the hit: a replay begins with that
    this.log?.struck({ slot: p.slot, ai: this.isAi(p.slot), at: hitTime, serve: false, shot: res.shot, quality: res.quality, timing: dt, target: res.target, ...(kind ? { kind } : {}) });
    this.lastKind = kind;
    if (kind === 'drop') this.drops[p.team]++;
    // From high up a drop looks like a smash until it is hit.
    this.fooled = kind === 'drop' && !this.fooledBefore[p.team] && res.launch.pos.y >= HEIGHT.smashMin
      && this.players.some((q) => q.team !== p.team && this.isAi(q.slot)) && this.rng() < B_AI[this.difficulty].fooled;
    if (spell?.decoys && !this.fooledBefore[p.team] && this.players.some((q) => q.team !== p.team && this.isAi(q.slot))) this.fooled ||= this.items!.rng() < B_AI[this.difficulty].fooled;
    this.fooledBefore[p.team] = this.fooled;
    if (this.fooled) ev.push({ type: 'fx', name: 'fooled' });
    this.startFlight(p, res.launch, hitTime, ev, false, spell, decoys);
  }

  /**
   * The shuttle left `p`'s racket at `hitTime`: reset the flight, send everyone home, latch the
   * receiving owner, then fast-forward to now (a late-arriving swing must not make the shuttle jump back).
   */
  private startFlight(p: BPlayer, launch: Shuttle, hitTime: number, ev: GameEvent[], serve: boolean, spell?: Spell, decoys: Shuttle[] = []): void {
    this.shuttle = launch;
    this.stood = 0;
    this.flight = { hitterTeam: p.team, slot: p.slot, serve, ...(spell ? { spell } : {}) };
    this.flightStart = hitTime;
    this.replays.hit(p.slot, hitTime, launch.pos, this.lastKind === 'smash' || launch.pace !== undefined, spell?.great);
    this.landing = this.findLanding(launch, hitTime, other(p.team));
    this.history = [];
    this.landed = null;
    for (const q of this.players) q.target = this.restPosition(q);
    this.assignOwner(hitTime);
    if (this.items) {
      const sec = this.owner ? this.owner.contactTime - hitTime : 1;
      for (const d of decoys) d.pace = (d.pace ?? 1) * (sec / Math.max(sec / 2, sec - ITEMS.twin.sooner));
      this.items.decoys = decoys;
    }
    const steps = Math.round((this.t - hitTime) / SHUTTLE.dt);
    for (let i = 0; i < steps && this.phase === 'rally' && !this.landed; i++) this.advance(hitTime + i * SHUTTLE.dt, ev);
  }

  /** Where a player waits between hits: an AI that keeps getting drops comes forward. */
  private restPosition(p: BPlayer): Vec3 {
    const home = homePosition(p, this.mode, this.score);
    if (this.isAi(p.slot) && this.drops[other(p.team)] >= DROPS.wary) home.z = p.team === 0 ? DROPS.depth : -DROPS.depth;
    return home;
  }

  /** Where `launch` comes down on `team`'s side, or null if it drops short. */
  private findLanding(launch: Shuttle, hitTime: number, team: 0 | 1): BadmintonMatch['landing'] {
    const s = cloneShuttle(launch);
    let time = 0;
    simulateShuttle(s, FLIGHT_MAX, (_s, t) => { time = t; });
    return onSide(s.pos.z, team) ? { team, pos: s.pos, at: hitTime + time } : null;
  }

  /** Pick and latch who plays the shuttle in flight, as it is at sim time `at`. On a serve only the receiver may. */
  private assignOwner(at: number): void {
    const f = this.flight!;
    this.clearOwnership();
    this.lastLatch = null;
    const forced = f.serve ? receiverSlot(this.score, this.mode) : undefined;
    const pick = chooseOwner(this.players, this.shuttle!, this.mode, forced);
    if (pick.team === f.hitterTeam) return;
    const c = this.isAi(pick.slot)
      ? aiContact(this.shuttle!, pick, this.aiProfile()) ?? predictContact(this.shuttle!, pick)
      : humanContact(this.shuttle!, pick, f.spell?.great ? ITEMS.great.wait : undefined);
    if (c) this.latch(pick, at, c); // else nobody can reach it: it just lands
  }

  private clearOwnership(): void {
    this.owner = null;
    this.attempted.clear();
    this.warnedEarly.clear();
    this.pendingHuman = null;
    this.aiSwing = null;
    this.pendingMove = null;
  }

  private latch(p: BPlayer, at: number, contact: BContact): void {
    const o: Latch = {
      slot: p.slot, contactTime: at + contact.time, pos: contact.pos,
      strain: this.flight?.serve || this.flight?.spell?.great ? 0 : strain(dist2D(p.pos, contact.pos), this.lastKind === 'smash') + (this.flight?.spell?.run ?? 0),
    };
    this.owner = o;
    this.lastLatch = o;
    this.log?.faced({ slot: p.slot, ai: this.isAi(p.slot), since: this.flightStart, at: o.contactTime, run: dist2D(p.pos, contact.pos), height: contact.pos.y });
    if (!this.isAi(p.slot)) {
      p.target = v3(contact.pos.x, 0, contact.pos.z);
      return;
    }
    // Like a human's swing time, the AI's planned timing (error plus aim) grades its shot. It meets
    // the shuttle at the playable moment it can reach nearest that plan, picks its shot for that
    // height, and runs there after its reaction time.
    const swing = this.scheduleAi(o, at);
    const lo = Math.max(this.t - at, contact.time - BHIT.window);
    const prof = this.aiProfile();
    const point = aiSwingPoint(this.shuttle!, p.team, p.pos, prof, swing.at - at, lo, contact.time + BHIT.window);
    if (point) {
      swing.at = at + point.t;
      swing.pos = point.pos;
      swing.shot = planAiShot(this.difficulty, this.rng, point.pos.y, Math.abs(point.pos.z), this.lastKind === 'offBalance').shot;
      if (this.items) this.planWithItems(swing, p);
    }
    this.logPlan(swing);
    const meet = point?.pos ?? contact.pos;
    p.target = { ...p.pos };
    this.pendingMove = { slot: p.slot, at: at + prof.reaction, target: v3(meet.x, 0, meet.z) };
  }

  /** Whether a person with a button says when `team` uses its items. */
  private decides(team: 0 | 1): boolean {
    return this.players.some((p) => p.team === team && !this.isAi(p.slot) && !this.buttonless.includes(p.slot));
  }

  /** With Fire in hand a high shuttle is one to smash; without one the box is worth aiming at. */
  private planWithItems(a: AiSwing, p: BPlayer): void {
    const { rng, box, sides } = this.items!;
    const side = sides[p.team];
    const high = a.pos.y >= HEIGHT.smashMin;
    if (side.held.length === ITEMS.room && !this.decides(p.team)) side.set = true;
    // Also when it has taken over from somebody who had not said so yet.
    if (side.power >= 100 && !this.decides(p.team)) side.great = true;
    if (side.great || this.flight?.spell?.great) { // and people are warned of it
      a.shot = 'smash';
      return;
    }
    if (side.set) {
      // A meteor will be one anyway: it has to be known in time, for the warning.
      const fire = spellOf(side.held).fire;
      if (high && a.shot !== 'smash' && (fire > 1 || (fire > 0 && rng() < B_AI[this.difficulty].punish))) a.shot = 'smash';
      return;
    }
    if (!box || side.held.length === ITEMS.room || rng() >= ITEMS.wants[this.difficulty]) return;
    if (!box.shut && sides[other(p.team)].held.length < ITEMS.room && takesBox(this.shuttle!, box)) return; // the other side is about to have it
    // The shot it had in mind, or else the one that goes where the box hangs.
    for (const shot of new Set<BShot>([a.shot, ...shotsTo(box, high)])) {
      const steer = boxSteer(a.pos, shot, a.power, p.team, this.mode, box);
      if (steer === null) continue;
      a.shot = shot;
      a.steer = steer;
      return;
    }
  }

  private logPlan(a: AiSwing): void {
    this.log?.planned({ slot: a.slot, timing: a.dt, shot: a.shot, fooled: this.fooled });
  }

  private applyPendingMove(): void {
    const m = this.pendingMove!;
    this.player(m.slot)!.target = m.target;
    this.pendingMove = null;
  }

  /** `now`: the sim time the shuttle in flight is at. */
  private scheduleAi(o: Latch, now: number): AiSwing {
    const plan = planAiShot(this.difficulty, this.rng, o.pos.y, Math.abs(o.pos.z), this.lastKind === 'offBalance');
    const aim = this.rng() < AI_AIM.prob[this.difficulty] ? (this.rng() < 0.5 ? -AI_AIM.offset : AI_AIM.offset) : 0;
    const late = plan.timingOffset * (this.flight?.spell?.rattles ?? 1);
    const at = Math.max(o.contactTime + (this.flight?.spell?.great ? 0 : aim) + late, this.t);
    this.aiSwing = { slot: o.slot, at, dt: at - o.contactTime, power: plan.power, shot: plan.shot, pos: shuttleAfter(this.shuttle!, at - now), deferred: false };
    return this.aiSwing;
  }

  /**
   * Fire a due AI swing. If the shuttle is not yet playable then (not over the net), wait until it
   * is and within reach; give up once the hit window has passed. Otherwise swing now, in reach or not.
   */
  private fireAi(ev: GameEvent[]): void {
    const a = this.aiSwing;
    const o = this.owner;
    if (!a || this.t < a.at) return;
    const p = this.player(a.slot);
    if (!p || !o || o.slot !== a.slot || this.t > o.contactTime + BHIT.window) {
      this.aiSwing = null;
      return;
    }
    const at = this.shuttle!.pos;
    if (!onSide(at.z, p.team) || (a.deferred && !inReach(p.pos, at, REACH_SLACK.ai))) {
      a.deferred = true;
      return;
    }
    this.aiSwing = null;
    const dt = a.deferred ? this.t - o.contactTime : a.dt;
    this.strike(p, this.stateAt(this.t), dt, a.power, undefined, a.shot, REACH_SLACK.ai, ev, a.steer);
  }

  /** Step the shuttle in flight from sim time `t` and apply the rules to what happens. */
  private advance(t: number, ev: GameEvent[]): void {
    const f = this.flight!;
    const { items } = this;
    const from = items?.box ? { ...this.shuttle!.pos } : null;
    const happened = stepShuttle(this.shuttle!, SHUTTLE.dt);
    if (from) this.takeBox(from, f, ev);
    if (items && items.decoys.length > 0) {
      items.decoys = !f.spell || !this.doubtful(f.spell) ? [] : items.decoys.filter((d) => stepShuttle(d, SHUTTLE.dt).length === 0);
    }
    for (const e of happened) {
      if (e.type === 'netCord') {
        ev.push({ type: 'fx', name: 'netCord' });
        this.assignOwner(t + SHUTTLE.dt); // the cord slowed it: the old contact no longer holds
      } else if (e.type === 'net') {
        ev.push({ type: 'fx', name: 'net' });
      } else {
        const o = this.owner;
        const lastChance = o ? o.contactTime + BHIT.window : 0; // of the shuttle as they see it
        const { stands } = this.reachOf(o?.slot ?? 0);
        // The match may have stood still for them already.
        const canStillHit = o && !this.isAi(o.slot) && !(stands && o.contactTime <= t) && t <= lastChance + this.lagOf(o.slot)
          && (this.pendingHuman || !this.attempted.has(o.slot));
        if (canStillHit) this.landed = { at: t, until: Math.min(t, lastChance) + this.lagOf(o.slot), pos: e.pos };
        else this.ruleLanding(e.pos, ev, t);
      }
    }
  }

  /** Whoever sent the shuttle through the box on its way from `from` has what was in it. */
  private takeBox(from: Vec3, f: Flight, ev: GameEvent[]): void {
    const i = this.items!;
    if (i.box!.shut) {
      if (!onSide(this.shuttle!.pos.z, f.hitterTeam)) delete i.box!.shut;
      return;
    }
    const side = i.sides[f.hitterTeam];
    if (side.held.length === ITEMS.room || !throughBox(from, this.shuttle!.pos, i.box!)) return;
    const { points } = this.score;
    const item = pickItem(i.rng, points[other(f.hitterTeam)] - points[f.hitterTeam]);
    ev.push({ type: 'fx', name: 'box', pos: v3(i.box!.x, i.box!.y, 0), data: { slot: f.slot, item } }, { type: 'buzz', slot: f.slot, kind: 'item' });
    side.held = [...side.held, item];
    this.charge(f.hitterTeam, ITEMS.great.gains.box, f.slot, ev);
    // The computer uses one at once every other time, else it waits for a second; a person without a button has it used at once.
    // What was said before it was won holds: then both are used.
    if (!this.decides(f.hitterTeam)) side.set = side.held.length === ITEMS.room || this.buttonless.includes(f.slot) || i.rng() < 0.5;
    i.box = null;
    i.next = this.t + ITEMS.box.again;
  }

  /** The shuttle came down at `pos` in the step from `t` on: in or out decides the point. */
  private ruleLanding(pos: Vec3, ev: GameEvent[], t: number): void {
    const f = this.flight!;
    const receiving = other(f.hitterTeam);
    const inside = f.serve
      ? isInServiceCourt(pos, receiving, serveCourt(this.score), this.mode)
      : isInCourt(pos, receiving, this.mode);
    ev.push({ type: 'fx', name: 'floor', pos, data: { inside } });
    if (inside) this.replays.landed(t + SHUTTLE.dt, pos);
    this.log?.point(inside ? f.hitterTeam : receiving, inside ? 'in' : onSide(pos.z, f.hitterTeam) ? 'net' : 'out', this.landed?.at ?? this.t);
    this.endPoint(inside ? f.hitterTeam : receiving, ev);
  }

  // --- point end ------------------------------------------------------------

  private endPoint(team: 0 | 1, ev: GameEvent[]): void {
    ev.push({ type: 'point', team });
    if (this.items) this.charge(other(team), ITEMS.great.gains.lost, team === 0 ? 2 : 0, ev);
    this.phase = 'pointOver';
    this.pointAt = this.t;
    this.pointTeam = team;
    this.replays.over(this.t + POINT_PAUSE, {
      won: team === this.flight?.hitterTeam, final: rallyWon(this.score, team).winner !== null, people: this.players.some((p) => !this.isAi(p.slot)),
    });
    if (this.items) this.items.decoys = [];
    this.owner = null;
    this.landed = null;
    this.aiSwing = null;
    this.pendingMove = null;
    this.pendingHuman = null;
    for (const p of this.players) p.target = homePosition(p, this.mode, this.score);
  }

  private finishPoint(ev: GameEvent[]): void {
    if (this.score.winner !== null) return;
    this.score = rallyWon(this.score, this.pointTeam);
    if (this.score.winner === null) {
      this.enterServeWait();
      return;
    }
    ev.push({ type: 'match', team: this.score.winner });
    this.phase = 'matchOver';
    this.shuttle = null;
    for (const p of this.players) {
      p.pos = homePosition(p, this.mode, this.score);
      p.target = { ...p.pos };
    }
  }
}
