import type { ContactView, GameConfig, GameView } from '../game.ts';
import type { Flick } from '../stage/hand.ts';
import type { CueWord } from '../stage/ring.ts';
import { StageMatch } from '../stage/match.ts';
import { Puppet, type PuppetView } from '../stage/puppet.ts';
import { v3, type Vec3 } from '../vec.ts';
import { think, type Plan } from './brain.ts';
import { BALL, chances, placeAt, type Chance, type Court, type Flight } from './ball.ts';
import { choose, GOOD, PERFECT } from './choose.ts';
import { isHard, shoot, SHOTS, type Shot } from './shots.ts';
import { CLIPS, clipFor, STAND } from './moves.ts';

/** Late by so much, s, a swing still gets the last chance there is, and one that has another after it. */
const LATE = { last: 0.2, other: 0.1 } as const;
/** No swing counts for a ball that is still further off, s. */
const EARLY = 0.4;
/** A serve: the ball is let go of, and hit, s from the start. */
export const SERVE = { sec: 0.95, drop: 0.51 } as const;
/** How long a point is looked at, s, and how long the one who serves takes, if it is the computer. */
const AFTER = 2.1;
const THINKS = 1.2;
const READY = 0.6;
/** One alone has a whole half to look after: balls do not go so far to the sides. */
const ALONE = 0.72;

/** Where the ball is hit in a serve, from the feet: to the right, up, and ahead, m. */
export const SERVE_AT = { right: 0.46, up: 0.71, ahead: 0.62 } as const;

export type Post = 'net' | 'back';
/** Of a ball that is in play. */
interface Ball { f: Flight; t: number; by: number; shot: Shot; fine: boolean; to: number; chances: Chance[]; bad: { t: number; why: string } | null; ends: number; heard: number }
/** What a person's hand is asked for: where, in how long, s, and which way. */
export interface Ring { slot: number; at: Vec3; in: number; way: 'up' | 'down' | 'any'; word: CueWord }
export interface RallyView {
  phase: 'serve' | 'rally' | 'point' | 'over';
  since: number;
  /** Who is on the court: two, or all four. `bodies` always has four. */
  there: number[];
  bodies: PuppetView[];
  /** Where each hand will meet the ball now, by slot. */
  meets: (Vec3 | null)[];
  ball: Vec3;
  /** Counts the hits of the match: another one is another flight. */
  hit: number;
  shot: Shot | null;
  by: number;
  server: number;
  /** The serve has begun: how long until it is hit, s. */
  toss: number | null;
  rings: Ring[];
  /** Who stands at the net, by pair. */
  posts: [Post, Post];
  points: [number, number];
  winner: 0 | 1 | null;
}

const teamOf = (slot: number): 0 | 1 => (slot < 2 ? 0 : 1);
/** The half of a pair: the near one is +z. */
export const halfOf = (slot: number): 1 | -1 => (slot < 2 ? 1 : -1);
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** One against one with paddles, or two against two: whoever is missing, the computer plays. */
export class RallyMatch extends StageMatch {
  private phase: RallyView['phase'] = 'serve';
  private since = 0;
  readonly bodies = [0, 1, 2, 3].map((s) => new Puppet(s, CLIPS));
  /** Those on the court. */
  private readonly there: readonly Puppet[];
  private points: [number, number] = [0, 0];
  private posts: [Post, Post] = ['back', 'back'];
  private ball: Ball | null = null;
  private at: Vec3 = v3(0, 1, 5);
  private hits = 0;
  private flights = 0;
  private server = 0;
  /** How a point ended, for the record: by what they are told. */
  private endOf(why: string | null): string { return why === 'Into the net' ? 'net' : why === 'Out' ? 'out' : why === 'Straight into the glass' ? 'glass' : why?.startsWith('Kitchen') ? 'kitchen' : 'in'; }
  /** Whose turn to serve it is within each pair. */
  private turns: [number, number] = [0, 0];
  private toss: { t: number; x: number; from: Vec3; way: Flick['way']; f: Flick | null } | null = null;
  private plan: Plan | null = null;
  /** A swing that is on its way to the ball. */
  private later: { in: number; hits: () => void } | null = null;
  private judged = false;
  private mine: { chance: Chance; clip: string } | null = null;
  private lost: 0 | 1 | null = null;

  constructor(cfg: GameConfig, private readonly court: Court) {
    super(cfg);
    this.there = this.bodies.filter((b) => this.slots.includes(b.slot));
    this.server = this.serverOf(0);
    this.bodies.forEach((b, i) => { const h = this.home(i); b.put(h.x, h.z, i < 2 ? 0 : Math.PI); });
    this.at = this.free(this.server);
  }

  /** Whoever serves for a pair: they take turns, but a person alone in theirs serves always, as that is half of the fun. */
  private serverOf(team: 0 | 1): number {
    const pair = this.pairOf(team);
    const people = pair.filter((s) => this.human(s));
    const from = people.length > 0 ? people : pair;
    return from[this.turns[team]++ % from.length]!;
  }

  private pairOf(team: 0 | 1): number[] { return (team ? [2, 3] : [0, 1]).filter((s) => this.slots.includes(s)); }
  /** One against one: nobody beside them. */
  private get alone(): boolean { return this.slots.length < 3; }

  private home(slot: number): { x: number; z: number } {
    const { x, z, kitchen, walls } = this.court;
    const half = halfOf(slot);
    const net = walls ? 2.5 : kitchen + 0.42;
    return { x: this.alone ? 0 : (slot % 2 ? -1 : 1) * half * x * 0.5, z: half * (this.posts[teamOf(slot)] === 'net' ? net : z - (walls ? 1.9 : 0.1)) };
  }

  private free(slot: number): Vec3 {
    const [b, h] = [this.bodies[slot]!, halfOf(slot)];
    return v3(b.x + h * 0.02, 1.05, b.z - h * 0.55);
  }
  private serveAt(slot: number): Vec3 {
    const [b, h] = [this.bodies[slot]!, halfOf(slot)];
    return v3(b.x + h * SERVE_AT.right, SERVE_AT.up, b.z - h * SERVE_AT.ahead);
  }

  // ---- a hit

  /** Off it goes. `x`: -1..1 across the court, + = right in the world. */
  private send(slot: number, from: Vec3, shot: Shot, x: number, o: { fine?: boolean; rough?: boolean; note?: string } = {}): void {
    const { court } = this;
    const [team, way] = [teamOf(slot), -halfOf(slot) as 1 | -1];
    const f = shoot(court, from, shot, way, this.alone ? x * ALONE : x, o.rough === true, this.rng() - 0.5);
    const first = f.met.find((m) => m.is !== 'over');
    const floors = f.met.filter((m) => m.is === 'floor');
    const wrong = first && (first.is === 'net' ? 'Into the net' : first.is !== 'floor' ? 'Straight into the glass' : first.p.z * way < 0 || Math.abs(first.p.x) > court.x + BALL || Math.abs(first.p.z) > court.z + BALL ? 'Out' : null);
    this.hits++;
    this.flights++;
    const foe = (1 - team) as 0 | 1;
    this.post(team, shot, from);
    const net = this.posts[foe] === 'net' ? Math.abs(this.home(foe * 2).z) : null;
    const all = wrong ? [] : chances(f, court, way, net, this.hits <= (court.walls ? 1 : 2));
    const to = this.taker(foe, all.at(-1)?.p ?? floors[0]?.p ?? from, floors[0]?.p ?? from);
    this.ball = { f, t: 0, by: slot, shot, fine: o.fine === true, to, chances: all, bad: wrong ? { t: first!.t, why: wrong } : null, ends: Math.min(floors[1]?.t ?? 9, f.met.find((m) => m.is === 'over')?.t ?? 9), heard: 0 };
    this.judged = false;
    this.mine = null;
    this.later = null;
    this.plan = null;
    const hard = isHard(shot);
    this.tell({ type: 'hit', slot, quality: shot === 'pop' ? 'weak' : o.fine ? 'perfect' : 'good', label: o.note ?? '', hard, pos: { ...from } });
    this.tell({ type: 'fx', name: court.walls ? 'pock' : 'tock' });
    if (!wrong && !this.human(to)) this.plan = this.planFor(to);
  }

  /** Who goes where: a ball over them is a way to the net. */
  private post(team: 0 | 1, shot: Shot, from: Vec3): void {
    const foe = (1 - team) as 0 | 1;
    if (!this.court.walls) {
      if (this.hits >= 2) this.posts[team] = 'net';
      if (shot === 'lob') this.posts[foe] = 'back';
      else if (this.hits > 3) this.posts[foe] = 'net';
    } else if (shot === 'serve' || shot === 'lob') [this.posts[team], this.posts[foe]] = ['net', 'back'];
    else if (shot === 'feet' || ((shot === 'corner' || shot === 'tray') && Math.abs(from.z) < 4)) this.posts[team] = 'net';
  }

  /** Who of a pair takes it: whoever is nearer to where it can be hit, and a person a little sooner than the computer beside them. */
  private taker(team: 0 | 1, at: Vec3, down: Vec3): number {
    const pair = this.pairOf(team);
    if (pair.length < 2) return pair[0]!;
    const far = (s: number): number => {
      const b = this.bodies[s]!;
      return this.hits === 1 ? Math.abs(this.home(s).x - down.x) : Math.abs(b.x - at.x) + Math.abs(b.z - at.z) * 0.35 - (this.human(s) && !this.human(s ^ 1) ? 0.7 : 0);
    };
    return far(pair[0]!) <= far(pair[1]!) ? pair[0]! : pair[1]!;
  }

  private planFor(slot: number): Plan | null {
    const b = this.ball!;
    const foes = this.there.filter((p) => teamOf(p.slot) !== teamOf(slot));
    return think({ court: this.court, rng: this.rng, me: this.bodies[slot]!, foes, came: b.shot, fine: b.fine, hits: this.hits, chances: b.chances, theyAre: this.posts[1 - teamOf(slot)]!, level: this.cfg.difficulty, partner: this.slots.includes(slot ^ 1) && this.human(slot ^ 1), alone: this.alone });
  }

  // ---- a person's swing

  private now(): Chance | null {
    const b = this.ball;
    if (!b || b.bad || this.judged || this.phase !== 'rally' || !this.human(b.to)) return null;
    return b.chances.find((c) => b.t < c.t + (c === b.chances.at(-1) ? LATE.last : LATE.other)) ?? null;
  }

  /** Which way they are asked to swing at it. */
  private asks(c: Chance): Ring['way'] { return c.is === 'over' || (!this.court.walls && c.p.y > 1.3) ? 'down' : this.court.walls ? 'any' : 'up'; }

  private swing(slot: number, f: Flick, c: Chance): void {
    const b = this.ball!;
    const off = c.t - (b.t - this.late(slot, f));
    const facts = { faced: b.shot, asked: this.asks(c), late: -off, more: { height: c.p.y, hard: SHOTS[b.shot].hard, run: Math.hypot(c.p.x - this.bodies[slot]!.x, c.p.z - this.bodies[slot]!.z), net: this.posts[teamOf(slot)] === 'net' ? 1 : 0 } };
    if (off > EARLY) return this.moved(slot, 'swing', 'soon', facts, f);
    this.judged = true;
    const kitchen = !this.court.walls && c.is === 'ground' && Math.abs(c.p.z) < this.court.kitchen && off > GOOD && b.t < (b.f.met[0]?.t ?? 0) - 0.02;
    const side = halfOf(slot);
    const s = choose({ court: this.court, rng: this.rng, flick: f, off, chance: c, hits: this.hits, foesAtNet: this.posts[1 - teamOf(slot)] === 'net', hard: SHOTS[b.shot].hard });
    const clip = clipFor(c, (c.p.x - this.bodies[slot]!.x) * side, s.shot);
    const sec = Math.max(0.06, c.t - b.t);
    this.mine = { chance: c, clip };
    this.bodies[slot]!.swing(clip, sec);
    const past = this.alone && !this.court.walls && SHOTS[b.shot].hard > 0.3 && s.shot === 'pop' && !s.good; // it is past them, and nobody stands behind
    const came = kitchen ? 'kitchen' : past ? 'missed' : s.good ? (Math.abs(off) < PERFECT ? 'perfect' : 'good') : s.note.startsWith('Too low') ? 'low' : s.note.startsWith('Too far') ? 'far' : off > 0 ? 'early' : 'late';
    this.moved(slot, s.shot, came, { ...facts, more: { ...facts.more, side: s.x } }, f);
    if (past) {
      this.later = { in: sec, hits: () => this.tell({ type: 'swingMissed', slot, why: off > 0 ? 'early' : 'late' }) };
      return;
    }
    this.later = {
      in: sec,
      hits: () => {
        if (kitchen) return this.point((1 - teamOf(slot)) as 0 | 1, 'Kitchen! Let it bounce first');
        this.send(slot, { ...this.at }, s.shot, s.x * side, { fine: Math.abs(off) < PERFECT, rough: s.rough, note: s.note });
      },
    };
  }

  // ---- time goes on

  protected go(dt: number): void {
    this.since += dt;
    if (this.phase === 'serve') this.serve(dt);
    else if (this.phase === 'rally') this.rally(dt);
    else if (this.phase === 'point') this.after(dt);
    else for (const b of this.there) { b.go(this.alone ? 0 : (b.slot % 2 ? -0.6 : 0.6) * halfOf(b.slot), halfOf(b.slot) * 2.6); b.feel(teamOf(b.slot) === this.winner ? 'glad' : 'sorry'); }
    for (const b of this.there) b.step(dt);
  }

  private homes(but: number | null): void {
    for (const b of this.there) {
      if (b.slot === but) continue;
      const h = this.home(b.slot);
      const lean = this.phase === 'rally' ? clamp(this.at.x - h.x, -1, 1) * 0.3 : 0;
      b.go(h.x + lean, h.z);
    }
  }

  private serve(dt: number): void {
    const { server: s, court } = this;
    const [b, half] = [this.bodies[s]!, halfOf(s)];
    const side = (s % 2 ? -1 : 1) * half;
    this.homes(s);
    b.go(side * court.x * 0.42, half * (court.walls ? court.z - 1.2 : court.z + 0.35));
    const f = this.flick(s);
    if (!this.toss && b.speed < 0.6 && (this.human(s) ? f && this.since > READY : this.since > THINKS)) {
      this.toss = { t: -SERVE.sec, x: f ? clamp(f.x * half * 0.5, -0.4, 0.4) : (this.rng() - 0.5) * 0.7, from: this.free(s), way: f?.way ?? 'up', f };
      b.play('serve', -SERVE.sec);
    }
    this.at = this.free(s);
    if (!this.toss) return;
    const t = (this.toss.t += dt);
    const k = clamp((t + SERVE.sec - SERVE.drop) / (SERVE.sec - SERVE.drop), 0, 1);
    const to = this.serveAt(s);
    // With walls it bounces before it is hit, as in the real game; without, it is dropped and hit on its way down.
    const y = court.walls ? (k < 0.55 ? mix(this.toss.from.y, BALL, (k / 0.55) ** 2) : mix(BALL, to.y, 1 - (1 - (k - 0.55) / 0.45) ** 2)) : mix(this.toss.from.y, to.y, k * k);
    if (k > 0) this.at = v3(mix(this.toss.from.x, to.x, k), y, mix(this.toss.from.z, to.z, k));
    if (t < 0) return;
    const { x, way, f: by } = this.toss;
    this.moved(s, 'serve', way === 'down' ? 'perfect' : 'good', {}, by);
    this.toss = null;
    this.phase = 'rally';
    this.hits = 0;
    this.at = to;
    this.send(s, to, 'serve', clamp(-side * 0.52 + x * 0.4, -0.9, 0.9), { fine: way === 'down' });
  }

  private rally(dt: number): void {
    const b = this.ball!;
    b.t += dt;
    this.at = placeAt(b.f, b.t);
    for (let m = b.f.met[b.heard]; m && m.t <= b.t; m = b.f.met[++b.heard]) this.tell({ type: 'fx', name: m.is === 'floor' ? 'bounce' : m.is, pos: m.p });
    if (b.bad && b.t >= b.bad.t) return this.point((1 - teamOf(b.by)) as 0 | 1, b.bad.why);
    const me = this.bodies[b.to]!;
    const person = this.human(b.to);
    if (!person && !this.plan && b.chances.length > 0 && !this.later) this.plan = this.planFor(b.to); // the computer has just taken over
    const c = this.later || this.judged ? this.mine?.chance ?? null : person ? this.now() : this.plan?.chance ?? null;
    this.homes(c ? b.to : null);
    if (c) {
      const left = c.t - b.t;
      const half = halfOf(b.to);
      const clip = this.mine?.clip ?? this.plan?.clip ?? clipFor(c, (c.p.x - me.x) * half, c.is === 'ground' && !this.court.walls && Math.abs(c.p.z) < 3.4 ? 'dink' : null);
      const [right, ahead] = STAND[clip]!;
      const far = this.court.z + (this.court.walls ? -0.3 : 1.6);
      const slow = this.plan?.miss ? 0.2 : 0;
      if (b.t > 0.1) me.go(c.p.x - right * half, clamp(c.p.z + ahead * half, -far, far), Math.max(0.05, left - 0.1 + slow));
      me.air = clip === 'over' && c.p.y > 1.9 && Math.abs(left) < 0.32 ? 0.2 * Math.cos((left / 0.32) * (Math.PI / 2)) : 0;
      if (person || this.later) {
        if (!this.judged) {
          if (left < 0.48) me.expect(clip, left);
          const f = this.meant(b.to, (q) => c.t - (b.t - this.late(b.to, q)), GOOD, left < -LATE.last * 0.7);
          if (f) this.swing(b.to, f, c);
        }
        if (this.later && (this.later.in -= dt) <= 0) {
          const { hits } = this.later;
          this.later = null;
          me.air = 0;
          return hits();
        }
      } else if (this.plan) {
        const p = this.plan;
        if (left < 0.48) me.expect(clip, Math.max(-0.2, left + (p.miss ? 0.12 : 0)), true);
        if (left <= 0 && !p.miss) {
          this.at = { ...c.p };
          me.air = 0;
          this.moved(b.to, p.shot, p.shot === 'pop' ? 'weak' : 'good', { faced: b.shot, more: { side: p.x, height: c.p.y } });
          return this.send(b.to, { ...c.p }, p.shot, p.x);
        }
      }
    } else if (person && !this.judged && b.chances.length > 0) me.drop();
    if (b.t < b.ends) return;
    const team = teamOf(b.by);
    const last = b.chances.at(-1);
    if (last && !this.judged && (person || this.plan?.miss)) this.moved(b.to, 'swing', person ? 'none' : 'missed', { faced: b.shot, ...(person ? { asked: this.asks(last) } : {}), more: { height: last.p.y, hard: SHOTS[b.shot].hard } });
    this.point(team, b.shot === 'three' ? 'Out of the court! What a smash' : b.shot === 'smash' ? 'Smash!' : null);
  }

  private point(to: 0 | 1, why: string | null): void {
    const b = this.ball!;
    const end = this.endOf(why);
    this.moved(end === 'kitchen' ? b.to : b.by, 'end', end, { faced: b.shot });
    this.points[to]++;
    this.lost = to;
    this.phase = 'point';
    this.since = 0;
    this.later = this.plan = null;
    if (why) this.tell({ type: 'toast', text: why, team: to, ...(why.startsWith('Out of') ? { big: true } : {}) });
    this.tell({ type: 'point', team: to });
  }

  get winner(): 0 | 1 | null { return this.phase === 'over' ? this.lost : null; }

  private after(dt: number): void {
    if (this.ball) {
      this.ball.t += dt;
      this.at = placeAt(this.ball.f, this.ball.t);
    }
    if (this.since > 0.4) for (const b of this.there) {
      b.air = 0;
      b.go(b.x, b.z);
      b.feel(teamOf(b.slot) === this.lost ? 'glad' : 'sorry');
    }
    if (this.since < AFTER) return;
    for (const b of this.there) b.feel(null);
    this.ball = null;
    this.since = 0;
    if (Math.max(...this.points) >= this.cfg.length) {
      this.phase = 'over';
      this.tell({ type: 'match', team: this.lost! });
      return;
    }
    this.phase = 'serve';
    this.posts = ['back', 'back'];
    // Two serves each, turn about.
    if ((this.points[0] + this.points[1]) % 2 === 0) this.server = this.serverOf((1 - teamOf(this.server)) as 0 | 1);
    for (const s of this.slots) this.flick(s);
  }

  // ---- what is seen of it

  private rings(): Ring[] {
    const { server: s, ball: b } = this;
    if (this.phase === 'serve') return this.human(s) && !this.toss && this.since > READY ? [{ slot: s, at: this.free(s), in: 0, way: 'any', word: 'cueServe' }] : [];
    const c = this.now();
    if (!c || !b) return [];
    return b.chances.slice(b.chances.indexOf(c)).filter((q) => q.t - b.t < 0.95).slice(0, 2)
      .map((q) => {
        const way = this.asks(q);
        const high = way === 'down';
        return { slot: b.to, at: q.p, in: q.t - b.t, way, word: high ? 'cueSmash' : q.is === 'glass' ? 'cueGlass' : this.court.walls ? 'cueHit' : 'cueLift' };
      });
  }

  private meets(): (Vec3 | null)[] {
    const b = this.ball;
    return this.bodies.map(({ slot }) => {
      if (this.phase === 'serve') return slot === this.server ? this.serveAt(slot) : null;
      if (!b) return null;
      if (b.by === slot && b.t < 0.14) return b.f.pts[0]!;
      if (b.to !== slot || this.phase !== 'rally') return null;
      return this.mine?.chance.p ?? this.now()?.p ?? (this.plan && !this.plan.miss ? this.plan.chance.p : null);
    });
  }

  get view(): GameView {
    const { phase, points, server, ball: b } = this;
    const waits = phase === 'serve' && !this.toss;
    const c = this.now() ?? this.mine?.chance ?? this.plan?.chance;
    const contact: ContactView | null = phase === 'rally' && b && c ? { slot: b.to, inSec: c.t - b.t, pos: c.p, perfectSec: PERFECT, swung: this.judged } : null;
    const scene: RallyView = {
      phase, since: this.since, there: this.there.map((b) => b.slot), bodies: this.bodies.map((p) => p.view()), meets: this.meets(), ball: this.at, hit: this.flights, shot: b?.shot ?? null, by: b?.by ?? -1,
      server, toss: this.toss?.t ?? null, rings: this.rings(), posts: [...this.posts], points: [...points], winner: this.winner,
    };
    const score = `${points[0]}\u2013${points[1]}`;
    return {
      phase, serveWaitSlot: waits ? server : null, atServeBoundary: waits, paused: this.paused,
      players: this.there.map((p) => ({ slot: p.slot, team: teamOf(p.slot), pos: v3(p.x, p.air, p.z), swinging: 0, owner: p.slot === server })),
      scoreLabel: score, hudScore: { games: null, points: [String(points[0]), String(points[1])], serving: teamOf(server) }, resultLabel: score,
      winner: this.winner, ball: phase === 'over' ? null : this.at, contact, landing: null, threat: null, scene,
    };
  }
}
