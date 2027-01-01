import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import { v3 } from '../../core/vec.ts';
import type { Pad, PadButton } from '../../shared/protocol.ts';
import { bat, flightOf, MEET, pathFrom, pointsFor, theirPitch, theirSwing, walk, type Bases, type Launch, type Path, type Swung } from './ball.ts';
import { Field, runnerAt, type FieldEvent, type Man, type Had, type Runner } from './field.ts';
import { B, KINDS, LEVELS, OWN, PUMP, type Pitch } from './rules.ts';

export type { Had, Man, Runner } from './field.ts';

export type Side = 0 | 1;
/** `side`: who bats. `n`: how many bases, points or runs. */
export interface News {
  no: number;
  is: 'perfect' | 'miss' | 'looked' | 'strike' | 'ball' | 'walk' | 'struck' | 'foul' | 'caught' | 'out' | 'hit' | 'home' | 'take' | 'fooled' | 'let' | 'far' | 'short' | 'turn' | 'last' | 'extra' | 'threw' | 'threwWell' | 'threwBadly' | 'dropped' | 'two' | 'most';
  side: Side;
  n: number;
}
/** A ball that was hit: its way is worked out from that, at every screen alike. */
export interface HitView { no: number; l: Launch }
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
  /** the ball, once somebody has it; and the six in the field, as long as it is in play */
  ball: Had | null;
  men: readonly Man[] | null;
  /** until the ball is in the glove, s; null: it is there, or nobody will have it */
  due: number | null;
  /** for a hand that is to close the glove: where the ball will be, and when, s; and that it is to throw now */
  grab: { x: number; y: number; z: number; in: number } | null;
  throws: boolean;
  /** how hard the one at bat pumps, 0..1; null: nobody has to */
  pump: number | null;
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
  /** who plays by keyboard */
  keys: readonly number[];
  alone: number | null;
  winner: Side | null;
  news: News | null;
}
const slotOf = (side: Side): number => side * 2;
const short = (x: number): number => Math.round(x * 1000) / 1000;
/** The news of a hand takes no longer than that, s, beside what lies between it and the screen. */
const NEWS = 0.15;
const NONE: Flick = { way: 'up', x: 0, y: 0, power: 0, ageSec: 0 };
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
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
  private field: Field | null = null;
  /** In the contest: where it goes. */
  private path: Path | null = null;
  private run = 0;
  /** How hard each hand pumps; how fast its phone is now, deg/s; and the sum of it in this play, for the record. */
  private readonly pumps = [0, 0];
  private readonly quick = [0, 0];
  private pumped = { sum: 0, n: 0 };
  private walked: number | null = null;
  private hold = 0;
  private up = 0;
  private turn = 0;
  private another = false;
  private runners: Runner[] = [];
  /** Runs in this turn of theirs. */
  private gained = 0;
  private strikes = 0;
  private balls = 0;
  private outs = 0;
  private readonly points: [number, number] = [0, 0];
  /** The longest hit of each side, for a contest that ends level; and what a computer that nobody sees bats there. */
  private readonly longest: [number, number] = [0, 0];
  private rivalWas: Pitch | null = null;
  /** ... and how many pitches each has had. */
  private readonly batted: [number, number] = [0, 0];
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

  protected override hears(slot: number, i: PlayerInput): void {
    const side = (slot / 2) as Side;
    if (i.kind === 'blade') this.quick[side] = Math.max(this.quick[side]!, i.speed);
    else this.thumbs[side].hears(i);
  }
  /** A phone that is pumped says so all the time; a key with each push. */
  private pumping(dt: number, side: Side, f: Flick | null): void {
    const k = clamp((this.quick[side]! - PUMP.from) / (PUMP.full - PUMP.from));
    this.quick[side]! *= Math.exp(-9 * dt);
    const now = this.pumps[side]!;
    this.pumps[side] = clamp(Math.max(now + (k - now) * (1 - Math.exp(-PUMP.rate * (k > now ? 1 : 0.5) * dt)), f && f.ageSec === 0 ? now + PUMP.key : now - PUMP.fades * dt));
  }
  private get picks(): Pitch[] { return KINDS.filter((k) => k !== 'bad' || !this.contest || this.bads < B.bads); }
  /** A person chooses what to pitch: a button on the phone, a card on the screen, or an arrow. */
  private chooses(): void {
    const side = this.pitching;
    const said = this.thumbs[side].press();
    const f = this.flick(slotOf(side));
    const card = said?.startsWith('card:') ? this.picks[Number(said.slice(5))] : undefined;
    // A phone that is moved about chooses nothing: only keys have no age.
    const key = f && f.ageSec === 0 && !f.push && this.since > 0.4 ? BY_KEY[f.way] : undefined;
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
    if (this.walked !== null) {
      this.walked += dt;
      for (const r of this.runners) { r.v = r.at < r.to ? B.run * B.jog : 0; r.at = Math.min(r.to, r.at + (r.v * dt) / B.base); }
    }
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
    this.hit = { no: ++this.hits, l };
    this.phase = 'play';
    this.since = this.run = 0;
    this.pumped = { sum: 0, n: 0 };
    this.pumps[this.half] = this.quick[this.half] = 0;
    const path = this.contest ? (this.path = pathFrom(MEET, l)) : this.takesField(l);
    this.shows('crack', { k: l.q, home: path.home });
    this.feels(this.half, l.q >= 1 ? 'bang' : 'cut');
    if (l.q >= 1) this.says('perfect');
    if (!this.contest) return;
    this.record(path.foul ? 'foul' : path.home ? 'home' : pointsFor(path) ? 'hit' : 'low', { dist: short(path.far), turn: short(l.turn), pts: pointsFor(path) });
    this.longest[this.half] = Math.max(this.longest[this.half], path.foul ? 0 : path.far);
  }
  private takesField(l: Launch): Path {
    const own = this.person(this.pitching);
    const { holds, picks, turn } = own ? OWN : this.level;
    for (const r of this.runners) Object.assign(r, { at: r.to, v: 0, t: 0, slides: false });
    this.runners.push(runnerAt(this.up % 4, 0));
    this.field = new Field(l, this.runners, this.outs, { holds, picks, turn, throws: B.throws, person: own, late: own ? this.late(slotOf(this.pitching), NONE) : 0 }, this.rng);
    if (this.field.path.foul) this.runners.pop();
    this.flick(slotOf(this.half));
    this.flick(slotOf(this.pitching));
    return this.field.path;
  }
  private record(came: string, more: Record<string, number> = {}): void {
    this.moved(slotOf(this.half), 'bat', came, { faced: this.kind, asked: this.kind === 'bad' ? undefined : 'any', ...(this.hand ? { late: this.hand.off } : {}), more: { ...more, well: this.well } }, this.hand?.f);
  }
  private bases(): Bases { return [1, 2, 3].map((b) => this.runners.some((r) => !r.out && !r.home && r.to === b)) as unknown as Bases; }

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
        if (pushed) q.to++;
      }
      this.runners.push({ ...runnerAt(this.up % 4, 0), to: 1 });
      this.scores(w.runs);
      this.anew();
      this.walked = 0;
      this.hold = B.base / (B.run * B.jog) + 0.5;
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
    this.gained += n;
    this.shows('run', { n });
  }

  private plays(dt: number): void {
    const was = this.run;
    this.run += dt;
    if (this.contest) { const { down } = this.path!; return this.lands(was < down && this.run >= down); }
    const f = this.field!;
    const [b, p] = [this.half, this.pitching];
    const fly = f.goal === null && was < f.path.down && this.run >= f.path.down;
    const own = this.flick(slotOf(b));
    if (this.person(b)) { this.pumping(dt, b, own); this.pumped.sum += this.pumps[b]!; this.pumped.n++; }
    const swung = this.person(p) ? this.flick(slotOf(p)) : null;
    if (swung) this.grabs(f, swung);
    const legs = this.person(b) ? OWN.legs[0] + (OWN.legs[1] - OWN.legs[0]) * this.pumps[b]! : this.level.legs;
    // A partner nobody pumps for runs as they usually do.
    f.step(dt, () => B.run * legs);
    for (const e of f.events.splice(0)) this.heard(f, e);
    if (fly) {
      this.shows(f.path.home ? 'boom' : 'grass');
      if (f.path.home) { this.says('home'); this.feels(b, 'bang'); } else { this.says('foul'); if (this.strikes < B.strikes - 1) this.strikes++; }
    }
    if (f.done) this.done();
  }
  /** Whoever pitched moves their hand while the ball is in play. */
  private grabs(f: Field, q: Flick): void {
    const slot = slotOf(this.pitching);
    const due = f.due;
    const late = this.late(slot, q);
    const what = f.press(late);
    if (!what) return;
    if (what === 'catch') this.moved(slot, 'field', due === null || Math.abs(due + late) <= B.grabs ? 'good' : 'early', { asked: 'any', late: late - (due ?? 0) }, q);
    this.feels(this.pitching, 'tick');
  }
  private heard(f: Field, e: FieldEvent): void {
    const [b, p] = [this.half, this.pitching];
    switch (e.is) {
      case 'caught': this.outs++; this.shows('mitt'); this.says('caught'); this.feels(b, 'struck'); this.feels(p, 'block'); break;
      case 'got': case 'mitt': this.shows('mitt'); this.feels(p, 'tick'); break;
      case 'dropped': this.shows('grass'); this.says('dropped'); this.feels(p, 'blocked'); break;
      case 'threw': this.shows('throw'); break;
      case 'out': {
        this.outs++;
        this.says(f.outs > 1 ? 'two' : 'out', e.at);
        this.shows('out', { at: e.at, close: e.close });
        this.feels(b, 'struck');
        this.feels(p, 'block');
        break;
      }
      case 'safe':
        if (e.m === f.batter.m && e.at < 4) this.says('hit', e.at);
        if (e.close || e.m === f.batter.m) this.shows('safe', { at: e.at % 4, close: e.close });
        this.feels(b, 'cut');
        break;
      case 'run': this.scores(1); break;
      default:
    }
  }
  /** For the record: what came of a ball in play. */
  private tells(f: Field): void {
    const { path, l, batter: r } = f;
    const came = path.foul ? 'foul' : path.home ? 'home' : f.caught ? 'caught' : r.out && r.to === 1 ? 'out' : (['out', 'single', 'double', 'triple', 'home'] as const)[r.out ? r.to - 1 : r.to]!;
    const { sum, n } = this.pumped;
    this.record(came, { dist: short(path.far), turn: short(l.turn), up: short(l.up), pts: this.runners.filter((q) => q.home).length, ...(this.person(this.half) && n ? { pump: short(sum / n), secs: short(this.run) } : {}) });
  }
  /** In the contest: how far it came. */
  private lands(now: boolean): void {
    const path = this.path!;
    if (now && !path.foul) {
      const n = pointsFor(path);
      if (!path.home) this.says(n ? 'far' : 'short', n);
      this.scores(n);
    }
    if (this.run > path.down + (path.home ? 2.6 : 1.5)) this.done();
  }

  /** It is over: another pitch, another batter, or the other side. */
  private done(): void {
    const f = this.field;
    if (f) this.tells(f);
    this.was = this.kind;
    this.tell({ type: 'round' });
    if (f && !f.path.foul) this.anew();
    this.runners = this.runners.filter((r) => !r.out && !r.home && r.to < 4).map((r) => runnerAt(r.m, r.to));
    this.field = null;
    this.walked = null;
    if (this.contest) return this.counts();
    const last = this.half === 0 && this.inning >= this.innings;
    const enough = this.gained >= B.most;
    if (this.outs < B.outs && !enough && !(last && this.points[0] > this.points[1])) return this.next(false);
    if (last && this.points[0] !== this.points[1]) return this.ends(this.points[0] > this.points[1] ? 0 : 1);
    if (last) { // level: one more inning, with somebody on second from the beginning
      if (this.inning >= this.cfg.length + B.extra) return this.ends(this.rng() < 0.5 ? 0 : 1);
      this.innings++;
    }
    if (this.half === 0) this.inning++;
    this.changes(this.inning > this.cfg.length ? 'extra' : this.half === 1 && this.inning === this.innings ? 'last' : enough ? 'most' : 'turn');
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
  private changes(why: 'turn' | 'last' | 'extra' | 'most'): void {
    this.half = other(this.half);
    Object.assign(this, { phase: 'swap', since: 0, n: 0, gained: 0, bads: 0, outs: 0, strikes: 0, balls: 0, runners: [], was: null, up: 0, hit: null, field: null, path: null, swing: null });
    if (this.contest) this.n = this.batted[this.half];
    this.turn++;
    if (this.inning > this.cfg.length && !this.contest) { this.runners = [runnerAt(3, 2)]; }
    this.says(why);
    this.shows('whistle');
  }
  private ends(side: Side): void {
    Object.assign(this, { phase: 'over', since: 0, hit: null, field: null, path: null, swing: null, runners: [] });
    this.winner = side;
    this.shows('won', { won: side });
  }
  /** The next pitch, and another batter if the last one is gone. */
  private next(first: boolean): void {
    Object.assign(this, { res: null, hit: null, field: null, path: null, swing: null, hand: null, plan: null, threw: false, well: 0.45, t: 0, since: 0 });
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
    const f = this.field;
    const grabs = f !== null && f.goal !== null && this.person(this.pitching);
    const due = grabs ? f.due : null;
    const spot = f?.goal?.spot;
    const scene: BattingView = {
      contest: this.contest, phase, since: short(this.since), half: this.half, inning: this.inning, innings: this.innings, n: this.n, kind: phase === 'pick' || phase === 'swap' ? null : this.kind, fly: this.fly, t: short(this.t),
      threw: this.threw, swing, hit: phase === 'play' ? this.hit : null, run: short(this.run), ball: f && f.ball.is !== 'path' ? { ...f.ball } : null, men: f && f.men.map((m) => ({ ...m, x: short(m.x), z: short(m.z), t: short(m.t) })),
      due: f && f.due !== null ? short(f.due) : null, grab: due !== null && spot ? { x: short(spot.x), y: short(spot.y), z: short(spot.z), in: short(due) } : null, throws: grabs && f.ready, pump: f && !f.path.foul && !f.path.home && this.person(this.half) ? short(this.pumps[this.half]!) : null, walk: this.walked === null ? null : short(this.walked), up: this.up % 4, turn: this.turn, runners: this.runners.map((r) => ({ ...r, at: short(r.at), v: short(r.v), t: short(r.t) })),
      strikes: this.strikes, balls: this.balls, outs: this.outs, points: [...points], picks: phase === 'pick' ? this.picks : [], people, keys: this.cfg.keys ?? [], alone: people[0] !== people[1] ? (people[0] ? 0 : 2) : null, winner: this.winner, news: this.news,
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
    const plays = this.phase === 'play' && !this.contest && !this.field?.path.home && !this.field?.path.foul;
    if (this.person(this.half)) hows.set(b, plays ? ['Run! Pump your phone as fast as you can.', 'Lari! Ayunkan HP secepat mungkin.'] : this.contest ? ['You bat! Swing when the ring is green. Let a bad one go by.', 'Kamu memukul! Ayun saat lingkaran hijau. Biarkan bola ngawur lewat.'] : ['You bat! Swing up for a high ball, sideways for a flat one. Let a bad one go by.', 'Kamu memukul! Ayun ke atas untuk tinggi, ke samping untuk datar. Biarkan bola ngawur lewat.']);
    if (this.person(this.pitching)) {
      hows.set(p, plays ? ['Swing to catch it, and swing again to throw.', 'Ayun untuk menangkap, ayun lagi untuk melempar.'] : this.phase === 'pick' ? ['You pitch! Touch one. The other one does not see which.', 'Kamu melempar! Sentuh salah satu. Lawan tidak melihat pilihanmu.'] : ['Swing down to throw, when the ring is green.', 'Ayun ke bawah untuk melempar, saat lingkaran hijau.']);
      if (this.phase === 'pick') pads.set(p, { buttons: this.picks.map((k) => BUTTONS[k]) });
    }
    return { hows, pads };
  }
}
