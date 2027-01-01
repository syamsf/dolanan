import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import { v3 } from '../../core/vec.ts';
import type { Pad, PadButton } from '../../shared/protocol.ts';
import { bat, baseAt, flightOf, MEET, pathFrom, playOut, pointsFor, theirPitch, theirSwing, walk, type Bases, type Launch, type Play, type Swung } from './ball.ts';
import { B, KINDS, LEVELS, type Pitch } from './rules.ts';

export type Side = 0 | 1;
/** `side`: who bats. `n`: how many bases, points or runs. */
export interface News {
  no: number;
  is: 'perfect' | 'miss' | 'looked' | 'strike' | 'ball' | 'walk' | 'struck' | 'foul' | 'caught' | 'out' | 'hit' | 'home' | 'take' | 'fooled' | 'let' | 'far' | 'short' | 'turn' | 'last' | 'extra' | 'threw' | 'threwWell' | 'threwBadly';
  side: Side;
  n: number;
}
/** A runner: who of the batters (0 to 3), from which base to which; back home, or out. */
export interface Runner { m: number; from: number; to: number; home: boolean; out: boolean }
/** A ball that was hit into the field, and how it stood then: what comes of it is worked out from that, at every screen alike. */
export interface HitView { no: number; l: Launch; was: Bases; outs: number }
export interface BattingView {
  contest: boolean;
  phase: 'pick' | 'wind' | 'pitch' | 'gone' | 'play' | 'swap' | 'over';
  since: number;
  /** who bats; which inning, from 1, and how many there are; in the contest, which pitch */
  half: Side;
  inning: number;
  innings: number;
  n: number;
  /** null until it is chosen; how long it takes to the plate, and how long it has been on its way, s */
  kind: Pitch | null;
  fly: number;
  t: number;
  /** the pitcher has thrown, or a ring tells them when to */
  threw: boolean;
  /** of the swing: s since it began, until it meets the ball, and which way that goes then, rad; null when it does not */
  swing: { t: number; lead: number; turn: number | null } | null;
  hit: HitView | null;
  /** s since it was hit, and since a walk began */
  run: number;
  walk: number | null;
  /** who of the four bats; they came up for a new turn with this number */
  up: number;
  turn: number;
  runners: readonly Runner[];
  strikes: number;
  balls: number;
  outs: number;
  points: readonly [number, number];
  /** what a person who pitches may choose */
  picks: readonly Pitch[];
  people: readonly [boolean, boolean];
  alone: number | null;
  winner: Side | null;
  news: News | null;
}
const slotOf = (side: Side): number => side * 2;
const short = (x: number): number => Math.round(x * 1000) / 1000;
/** The news of a hand takes no longer than that, s, beside what lies between it and the screen. */
const NEWS = 0.15;
const NONE: Flick = { way: 'up', x: 0, y: 0, power: 0, ageSec: 0 };
const other = (s: Side): Side => (1 - s) as Side;
const BUTTONS: Readonly<Record<Pitch, PadButton>> = {
  fast: { id: 'fast', text: ['Fast', 'Cepat'], main: true }, slow: { id: 'slow', text: ['Slow', 'Lambat'] }, curve: { id: 'curve', text: ['Curve', 'Melengkung'] }, bad: { id: 'bad', text: ['Bad', 'Ngawur'] },
};
/** From the keyboard: left, up, right and down, as the four stand on the screen. */
const BY_KEY = { left: 'fast', up: 'slow', right: 'curve', down: 'bad' } as const;

/** Baseball: `cfg.length` innings; or, as `cfg.special`, ten pitches each and as far as one can. One side pitches, the other one bats, and the field plays by itself. */
export class BattingMatch extends StageMatch {
  readonly contest: boolean;
  private phase: BattingView['phase'] = 'wind';
  private since = 0;
  private half: Side;
  private inning = 1;
  private innings: number;
  private n = 0;
  private kind: Pitch = 'fast';
  private was: Pitch | null = null;
  private bads = 0;
  private threw = false;
  private well = 0.45;
  private t = 0;
  private plan: { off: number | null; power: number; loft: number } | null = null;
  private swing: BattingView['swing'] = null;
  private res: Swung | null = null;
  private hand: { f: Flick | null; off: number } | null = null;
  private hit: HitView | null = null;
  private play: Play | null = null;
  private run = 0;
  private ran = 0;
  private walked: number | null = null;
  private hold = 0;
  private up = 0;
  private turn = 0;
  private another = false;
  private runners: Runner[] = [];
  private strikes = 0;
  private balls = 0;
  private outs = 0;
  private readonly points: [number, number] = [0, 0];
  /** The longest hit of each side, for a contest that ends level; and what a computer that nobody sees bats there. */
  private readonly longest: [number, number] = [0, 0];
  private rivalWas: Pitch | null = null;
  /** ... and how many pitches each has had. */
  private readonly batted: [number, number] = [0, 0];
  private seen: 0 | 1 | 2 = 0;
  private winner: Side | null = null;
  private closed = false;
  private news: News | null = null;
  private no = 0;
  private hits = 0;
  private readonly thumbs = [new Thumb(), new Thumb()] as const;

  constructor(cfg: GameConfig) {
    super(cfg);
    this.contest = cfg.special === true;
    this.innings = cfg.length;
    this.half = this.contest ? 0 : 1; // whoever is at home pitches first, and bats last
    this.next(true);
  }
  private get level(): (typeof LEVELS)['easy'] { return LEVELS[this.cfg.difficulty]; }
  private person(side: Side): boolean { return this.human(slotOf(side)); }
  private get pitching(): Side { return other(this.half); }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    if (this.phase === 'pick' && !this.person(this.pitching)) this.throws(theirPitch(this.level, this.balls >= B.balls - 1, this.rng));
  }
  private says(is: News['is'], n = 0): void { this.news = { no: ++this.no, is, side: this.half, n }; }
  private shows(name: string, data: object = {}): void { this.tell({ type: 'fx', name, data: { side: this.half, own: this.person(this.half), ...data } }); }
  private feels(side: Side, kind: 'tick' | 'cut' | 'struck' | 'block' | 'blocked' | 'bang'): void { if (this.person(side)) this.tell({ type: 'buzz', slot: slotOf(side), kind }); }

  // ---- what the hands do

  protected override hears(slot: number, i: PlayerInput): void { this.thumbs[(slot / 2) as Side].hears(i); }
  private get picks(): Pitch[] { return KINDS.filter((k) => k !== 'bad' || !this.contest || this.bads < B.bads); }
  /** A person chooses what to pitch: a button on the phone, a card on the screen, or an arrow. */
  private chooses(): void {
    const side = this.pitching;
    const said = this.thumbs[side].press();
    const f = this.flick(slotOf(side));
    const card = said?.startsWith('card:') ? this.picks[Number(said.slice(5))] : undefined;
    // A phone that is moved about chooses nothing: only keys have no age.
    const key = f && f.ageSec === 0 && !f.push ? BY_KEY[f.way] : undefined;
    const k = KINDS.find((x) => x === said) ?? card ?? key;
    if (k && this.picks.includes(k)) this.throws(k);
    else if (this.since > B.picks) this.throws(this.picks[Math.floor(this.rng() * 3)]!);
  }
  private throws(kind: Pitch): void {
    this.kind = kind;
    if (kind === 'bad') this.bads++;
    this.phase = 'wind';
    this.since = 0;
    this.threw = false;
    for (const s of this.slots) this.flick(s);
    this.shows('tick');
  }

  // ---- time goes on

  protected go(dt: number): void {
    this.since += dt;
    if (this.swing) this.swing.t += dt;
    if (this.walked !== null) this.walked += dt;
    switch (this.phase) {
      case 'pick': this.chooses(); break;
      case 'wind': this.winds(); break;
      case 'pitch': this.comes(dt); break;
      case 'gone': if (this.since > this.hold) this.done(); break;
      case 'play': this.plays(dt); break;
      case 'swap': if (this.since > B.swap) this.next(true); break;
      case 'over': if (!this.closed && this.since >= B.over) { this.closed = true; this.tell({ type: 'match', team: this.winner! }); } break;
    }
  }
  private winds(): void {
    const side = this.pitching;
    const at = B.wind - B.closes;
    if (this.person(side) && !this.threw) {
      const f = this.since > 0.3 ? this.meant(slotOf(side), (q) => at - this.since + this.late(slotOf(side), q), B.throwGood, this.since >= at + B.closes - 0.02) : null;
      if (f) {
        const off = this.since - this.late(slotOf(side), f) - at;
        const a = Math.abs(off);
        this.threw = true;
        this.well = a < B.throwPerfect ? 1 : a < B.throwGood ? 0.68 : 0.25;
        this.says(a < B.throwPerfect ? 'threwWell' : a < B.throwGood ? 'threw' : 'threwBadly');
        this.feels(side, 'tick');
        this.moved(slotOf(side), 'pitch', a < B.throwPerfect ? 'perfect' : a < B.throwGood ? 'good' : 'weak', { faced: this.kind, asked: 'down', late: off }, f);
      }
    }
    if (this.since < B.wind) return;
    if (this.person(side) && !this.threw) this.well = 0.25;
    this.phase = 'pitch';
    this.since = this.t = 0;
    this.threw = true;
    this.shows('throw');
    this.flick(slotOf(this.half));
    this.plan = this.person(this.half) ? null : theirSwing(this.kind, this.was, this.level, this.rng, this.well);
  }
  private get fly(): number { return flightOf(this.kind, this.well); }
  /** s until a swing would be just right. */
  private get due(): number { return this.fly - B.lead - this.t; }
  private comes(dt: number): void {
    this.t += dt;
    if (!this.swing) {
      const slot = slotOf(this.half);
      if (this.person(this.half)) {
        const f = this.t > 0.05 ? this.meant(slot, (q) => this.due + this.late(slot, q), B.edge, -this.due > B.edge) : null;
        if (f) this.swings(-this.due - this.late(slot, f), f.ageSec === 0 ? 0.55 + 0.4 * this.rng() : f.power, f.push ? 0 : f.way === 'up' ? 1 : f.way === 'down' ? -1 : 0, f);
      } else if (this.plan && this.plan.off !== null && -this.due >= this.plan.off) this.swings(this.plan.off, this.plan.power, this.plan.loft, null);
    }
    const s = this.swing;
    if (s && s.turn !== null && s.t >= s.lead) return this.meets();
    // The news of a swing may still be on its way.
    const news = !s && this.person(this.half) ? B.edge + NEWS + this.late(slotOf(this.half), NONE) : 0;
    if (this.t >= this.fly * 1.4 && -this.due > news && (!s || s.turn === null)) { this.shows('mitt'); this.called(); }
  }
  private swings(off: number, power: number, loft: number, f: Flick | null): void {
    this.res = bat(this.kind, off, power, loft, this.rng);
    const late = Math.max(0, -this.due - off);
    this.swing = { t: 0, lead: Math.max(B.leastLead, B.lead - late), turn: this.res.is === 'ball' ? this.res.l.turn : null };
    this.hand = { f, off };
    this.shows('swing', { k: power });
  }
  /** The bat meets the ball. */
  private meets(): void {
    const { l } = this.res as { l: Launch };
    const was = this.bases();
    const path = pathFrom(MEET, l);
    this.play = playOut(path, this.contest ? [false, false, false] : was, this.outs);
    this.hit = { no: ++this.hits, l, was: this.contest ? [false, false, false] : was, outs: this.outs };
    this.phase = 'play';
    this.since = this.run = this.ran = 0;
    this.seen = 0;
    this.shows('crack', { k: l.q, home: path.home });
    this.feels(this.half, l.q >= 1 ? 'bang' : 'cut');
    if (l.q >= 1) this.says('perfect');
    const p = this.play;
    this.record(path.foul ? 'foul' : path.home ? 'home' : this.contest ? (pointsFor(path) ? 'hit' : 'low') : p.caught ? 'caught' : p.outs ? 'out' : (['out', 'single', 'double', 'triple'] as const)[p.bases]!, { dist: short(path.far), turn: short(l.turn), pts: this.contest ? pointsFor(path) : p.runs });
    if (this.contest) { this.longest[this.half] = Math.max(this.longest[this.half], path.foul ? 0 : path.far); return; }
    if (path.foul) return;
    const third = p.outs > 0 && this.outs + 1 >= B.outs; // nobody comes home on that
    for (const q of this.runners) { q.from = q.to; if (!third) q.to = Math.min(4, q.to + p.move); }
    this.runners.push({ m: this.up % 4, from: 0, to: p.caught ? 0.6 : p.outs ? 1 : p.bases, home: false, out: p.outs > 0 });
  }
  private record(came: string, more: Record<string, number> = {}): void {
    this.moved(slotOf(this.half), 'bat', came, { faced: this.kind, asked: this.kind === 'bad' ? undefined : 'any', ...(this.hand ? { late: this.hand.off } : {}), more: { ...more, well: this.well } }, this.hand?.f);
  }
  private bases(): Bases { return [1, 2, 3].map((b) => this.runners.some((r) => !r.out && r.to === b)) as unknown as Bases; }

  /** What a pitch was that nobody hit into the field. */
  private called(): void {
    const k = this.res?.is ?? bat(this.kind, null, 0, 0, this.rng).is;
    this.phase = 'gone';
    this.since = 0;
    this.hold = 1.15;
    this.record(k === 'take' ? 'let' : k === 'look' ? 'looked' : 'missed');
    if (this.contest) { this.says(k === 'take' ? 'take' : k === 'look' ? 'let' : this.kind === 'bad' ? 'fooled' : 'miss'); return; }
    if (k === 'take') {
      if (++this.balls < B.balls) return this.says('ball');
      const here = this.bases();
      const w = walk(here);
      this.says('walk');
      for (const q of this.runners) {
        const pushed = q.to === 1 || (q.to === 2 && here[0]) || (q.to === 3 && here[0] && here[1]);
        q.from = q.to;
        if (pushed) q.to++;
      }
      this.runners.push({ m: this.up % 4, from: 0, to: 1, home: false, out: false });
      this.scores(w.runs);
      this.anew();
      this.walked = 0;
      this.hold = 3.1;
      return;
    }
    if (++this.strikes < B.strikes) { this.says(k === 'look' ? 'looked' : 'strike'); this.shows('strike'); return; }
    this.outs++;
    this.says('struck');
    this.shows('out', { at: 0 });
    this.feels(this.half, 'struck');
    this.feels(this.pitching, 'block');
    this.anew();
    this.hold = 1.7;
  }
  /** The next one comes up to bat. */
  private anew(): void { this.strikes = this.balls = 0; this.was = null; this.another = true; }
  private scores(n: number): void {
    if (n <= 0) return;
    this.points[this.half] += n;
    this.ran += n;
    this.shows('run', { n });
  }

  private plays(dt: number): void {
    const p = this.play!;
    const { path } = p;
    const was = this.run;
    const t = this.run += dt;
    const passed = (at: number): boolean => was < at && t >= at;
    if (passed(Math.min(path.down, p.by === null ? 99 : p.t))) {
      if (!p.caught) this.shows('grass');
      if (path.foul) { this.says('foul'); if (!this.contest && this.strikes < B.strikes - 1) this.strikes++; }
      if (path.home) { this.says('home'); this.shows('boom'); this.feels(this.half, 'bang'); }
    }
    if (this.contest) return this.lands(passed(path.down));
    if (p.by !== null) {
      if (passed(p.t)) {
        this.shows('mitt');
        if (p.caught) { this.outs++; this.says('caught'); this.feels(this.half, 'struck'); this.feels(this.pitching, 'block'); }
      }
      if (!p.caught) {
        if (passed(p.there)) this.shows('mitt');
        // The ball and the runner at the base: who was first?
        if (passed(p.outs ? Math.max(p.there, p.runner) : Math.min(Math.max(p.there, p.runner), p.runner + 0.05))) {
          if (p.outs) { this.outs++; this.says('out'); } else this.says('hit', p.bases);
          this.shows(p.outs ? 'out' : 'safe', { at: p.to, close: p.close < 0.35 });
          this.feels(this.half, p.outs ? 'struck' : 'cut');
          this.feels(this.pitching, p.outs ? 'block' : 'blocked');
        }
      }
    }
    for (const r of this.runners) if (r.to >= 4 && !r.home && !r.out && t >= baseAt(r.to - r.from) * (path.home ? 0.62 : 1)) { r.home = true; this.scores(1); }
    if (t < p.seconds || (path.home && this.ran < p.runs)) return;
    this.scores(p.runs - this.ran);
    this.done();
  }
  /** In the contest: how far it came. */
  private lands(now: boolean): void {
    const { path } = this.play!;
    if (now && !path.foul) {
      const n = pointsFor(path);
      if (!path.home) this.says(n ? 'far' : 'short', n);
      this.scores(n);
    }
    if (this.run > path.down + (path.home ? 2.6 : 1.5)) this.done();
  }

  /** It is over: another pitch, another batter, or the other side. */
  private done(): void {
    const ball = this.play;
    this.was = this.kind;
    this.tell({ type: 'round' });
    if (ball && !this.contest && !ball.path.foul) this.anew();
    this.runners = this.runners.filter((r) => !r.out && r.to < 4);
    for (const r of this.runners) r.from = r.to;
    this.walked = null;
    if (this.contest) return this.counts();
    const last = this.half === 0 && this.inning >= this.innings;
    if (this.outs < B.outs && !(last && this.points[0] > this.points[1])) return this.next(false);
    if (last && this.points[0] !== this.points[1]) return this.ends(this.points[0] > this.points[1] ? 0 : 1);
    if (last) { // level: one more inning, with somebody on second from the beginning
      if (this.inning >= this.cfg.length + B.extra) return this.ends(this.rng() < 0.5 ? 0 : 1);
      this.innings++;
    }
    if (this.half === 0) this.inning++;
    this.changes(this.inning > this.cfg.length ? 'extra' : this.half === 1 && this.inning === this.innings ? 'last' : 'turn');
  }
  private counts(): void {
    const rival = other(this.half);
    this.n = ++this.batted[this.half];
    const more = this.n < B.pitches;
    // A computer bats its own while the person does: nobody has to look on.
    if (!this.person(rival)) for (; this.batted[rival] < this.n; this.batted[rival]++) this.rival(rival);
    if (more) return this.next(false);
    if (this.batted[rival] < B.pitches) return this.changes('turn');
    const [a, b] = this.points;
    this.ends(a === b ? (this.longest[0] === this.longest[1] ? (this.rng() < 0.5 ? 0 : 1) : this.longest[0] > this.longest[1] ? 0 : 1) : a > b ? 0 : 1);
  }
  private rival(side: Side): void {
    const k = theirPitch(this.level, false, this.rng);
    const s = theirSwing(k, this.rivalWas, this.level, this.rng);
    const x = bat(k, s.off, s.power, s.loft, this.rng);
    this.rivalWas = k;
    if (x.is !== 'ball') return;
    const q = pathFrom(MEET, x.l);
    this.points[side] += pointsFor(q);
    if (!q.foul) this.longest[side] = Math.max(this.longest[side], q.far);
  }
  private changes(why: 'turn' | 'last' | 'extra'): void {
    this.half = other(this.half);
    Object.assign(this, { phase: 'swap', since: 0, n: 0, bads: 0, outs: 0, strikes: 0, balls: 0, runners: [], was: null, up: 0, hit: null, play: null, swing: null });
    if (this.contest) this.n = this.batted[this.half];
    this.turn++;
    if (this.inning > this.cfg.length && !this.contest) { this.runners = [{ m: 3, from: 2, to: 2, home: false, out: false }]; }
    this.says(why);
    this.shows('whistle');
  }
  private ends(side: Side): void {
    Object.assign(this, { phase: 'over', since: 0, hit: null, play: null, swing: null, runners: [] });
    this.winner = side;
    this.shows('won', { won: side });
  }
  /** The next pitch, and another batter if the last one is gone. */
  private next(first: boolean): void {
    Object.assign(this, { res: null, hit: null, play: null, swing: null, hand: null, plan: null, threw: false, well: 0.45, t: 0, since: 0 });
    if (this.another && !first) { this.up++; this.turn++; }
    this.another = false;
    while (this.runners.some((r) => r.m === this.up % 4)) this.up++;
    for (const t of this.thumbs) t.forget();
    for (const s of this.slots) this.flick(s);
    if (this.person(this.pitching)) { this.phase = 'pick'; return; }
    this.kind = theirPitch(this.level, this.balls >= B.balls - 1, this.rng);
    this.phase = 'wind';
  }

  get view(): GameView {
    const { phase, points } = this;
    const people = [this.person(0), this.person(1)] as const;
    const swing = this.swing && { t: short(this.swing.t), lead: this.swing.lead, turn: this.swing.turn };
    const scene: BattingView = {
      contest: this.contest, phase, since: short(this.since), half: this.half, inning: this.inning, innings: this.innings, n: this.n, kind: phase === 'pick' || phase === 'swap' ? null : this.kind, fly: this.fly, t: short(this.t),
      threw: this.threw, swing, hit: phase === 'play' ? this.hit : null, run: short(this.run), walk: this.walked === null ? null : short(this.walked), up: this.up % 4, turn: this.turn, runners: this.runners.map((r) => ({ ...r })),
      strikes: this.strikes, balls: this.balls, outs: this.outs, points: [...points], picks: phase === 'pick' ? this.picks : [], people, alone: people[0] !== people[1] ? (people[0] ? 0 : 2) : null, winner: this.winner, news: this.news,
    };
    const label = `${points[0]}\u2013${points[1]}`;
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase === 'pick' || phase === 'swap' || (phase === 'wind' && this.since < 0.6), paused: this.paused,
      players: ([0, 1] as const).map((s) => ({ slot: slotOf(s), team: s, pos: v3(0, 0, 0), swinging: 0, owner: phase !== 'over' && s === this.half })),
      scoreLabel: label, hudScore: { games: null, points: [String(points[0]), String(points[1])], serving: this.half }, resultLabel: label, ...this.phones(),
      winner: phase === 'over' && this.since >= B.over ? this.winner : null, ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
  private phones(): Pick<GameView, 'hows' | 'pads'> {
    const [hows, pads] = [new Map<number, readonly [string, string]>(), new Map<number, Pad>()];
    if (this.phase === 'over') return { hows, pads };
    const [b, p] = [slotOf(this.half), slotOf(this.pitching)];
    if (this.person(this.half)) hows.set(b, this.contest ? ['You bat! Swing when the ring is green. Let a bad one go by.', 'Kamu memukul! Ayun saat lingkaran hijau. Biarkan bola ngawur lewat.'] : ['You bat! Swing up for a high ball, sideways for a flat one. Let a bad one go by.', 'Kamu memukul! Ayun ke atas untuk tinggi, ke samping untuk datar. Biarkan bola ngawur lewat.']);
    if (this.person(this.pitching)) {
      hows.set(p, this.phase === 'pick' ? ['You pitch! Touch one. The other one does not see which.', 'Kamu melempar! Sentuh salah satu. Lawan tidak melihat pilihanmu.'] : ['Swing down to throw, when the ring is green.', 'Ayun ke bawah untuk melempar, saat lingkaran hijau.']);
      if (this.phase === 'pick') pads.set(p, { buttons: this.picks.map((k) => BUTTONS[k]) });
    }
    return { hows, pads };
  }
}
