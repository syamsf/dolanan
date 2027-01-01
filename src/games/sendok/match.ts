import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import { v3 } from '../../core/vec.ts';
import type { Pad } from '../../shared/protocol.ts';
import { aside, pilot, racer, stepRacer, type Does, type Input, type Racer, type RaceEvent } from './race.ts';
import { HAND, KEYS, LANES, LEVELS, PAIRS, S, SKILLS, SPOONS, type Skill, type Way } from './rules.ts';

/** `slot`: who it is about. `n`: their place, from 1, or which heat. */
export interface News { no: number; is: 'go' | 'dropped' | 'edge' | 'again' | 'bounce' | 'close' | 'pass' | 'over' | 'done' | 'heat' | 'final'; slot: number; n: number }
export interface ManView {
  slot: number;
  does: Does;
  t: number;
  z: number;
  v: number;
  mx: number;
  my: number;
  h: number;
  /** hanging at the rim: how much of its time there is gone, 0..1 */
  hung: number;
  tx: number;
  ty: number;
  out: { x: number; y: number };
  /** whose hand carries it; null: a computer's */
  hand: number | null;
}
export interface SendokView {
  relay: boolean;
  /** everybody holds still; they are on their way; the heat is over; the match is */
  phase: 'still' | 'race' | 'rest' | 'over';
  since: number;
  /** from 1, and how many there are at most */
  heat: number;
  heats: number;
  way: Way;
  men: readonly ManView[];
  /** by player; in the relay by pair, the second of each the same as the first */
  points: readonly number[];
  /** who is over the line, in order; and for how long the first one is, s */
  order: readonly number[];
  first: number | null;
  people: readonly boolean[];
  alone: number | null;
  /** who plays by keyboard */
  keys: readonly number[];
  /** the best first, once it is over */
  best: readonly number[] | null;
  news: News | null;
}
const SLOTS = [0, 1, 2, 3] as const;
const short = (x: number): number => Math.round(x * 1000) / 1000;
const clamp = (x: number, a = -1, b = 1): number => Math.min(b, Math.max(a, x));
const mate = (s: number): number => s ^ 1;
/** Only so steady is a hand that says nothing: a phone that is gone, or a key that was let go. */
const THUMB: Pad = { drag: 'stick' };

/** What somebody's hand does: how the phone lies against level, or which keys are held. */
class Hold {
  readonly thumb = new Thumb();
  /** the phone: how far its right side and its top are lower than they would be if it lay flat, degrees; null before it has said anything */
  lies: { x: number; y: number } | null = null;
  /** what counts as level; and the sum of what it said while everybody held still */
  level = { x: 0, y: 0 };
  private sum = { x: 0, y: 0, n: 0 };
  keys = { x: 0, y: 0, pull: false };
  private tilt = { x: 0, y: 0 };

  /** For the record: how far off level the phone is, degrees. */
  get told(): { offX: number; offY: number } | object { return this.lies ? { offX: short(this.lies.x - this.level.x), offY: short(this.lies.y - this.level.y) } : {}; }
  /** They hold still now: this is level. */
  rests(): void { if (!this.lies) return; this.sum.x += this.lies.x; this.sum.y += this.lies.y; this.sum.n++; }
  settles(): void {
    const { x, y, n } = this.sum;
    if (n > 0) this.level = { x: x / n, y: y / n };
    this.sum = { x: 0, y: 0, n: 0 };
  }
  /** Nothing is on the spoon yet: level is how it is held. */
  follows(dt: number): void { if (this.lies) for (const c of ['x', 'y'] as const) this.level[c] += (this.lies[c] - this.level[c]) * (1 - Math.exp(-3 * dt)); }
  /** Begins again with how it is held now. */
  anew(): void { this.sum = { x: 0, y: 0, n: 0 }; }
  input(dt: number, passing: boolean, tiltOf: number): Input {
    const { keys, thumb, lies, level, tilt } = this;
    const per = passing ? HAND.over : tiltOf;
    const leans = (c: 'x' | 'y'): number => {
      if (!lies) return 0;
      const d = lies[c] - level[c];
      if (!passing) level[c] += d * (1 - Math.exp(-dt / HAND.learns));
      return (Math.sign(d) * Math.max(0, Math.abs(d) - HAND.calm)) / per;
    };
    const k = 1 - Math.exp(-KEYS.rate * dt);
    tilt.x += (keys.x * KEYS.tilt - tilt.x) * k;
    tilt.y += ((passing && keys.y > 0 ? KEYS.ahead : Math.min(0, keys.y) * KEYS.tilt) - tilt.y) * k;
    return {
      walk: keys.y > 0 || thumb.y > HAND.walk, run: (keys.y > 0 && keys.pull) || thumb.y > HAND.run,
      tx: clamp(leans('x') + tilt.x), ty: clamp(leans('y') + tilt.y),
    };
  }
}

/** Balap kelereng: each carries a marble in a spoon, `cfg.length` heats; or, as `cfg.special`, a relay of two pairs (0 and 1, 2 and 3), the best of `cfg.length`. */
export class SendokMatch extends StageMatch {
  readonly relay: boolean;
  private phase: SendokView['phase'] = 'still';
  private since = 0;
  private heat = 1;
  private clock_ = 0;
  readonly men: Racer[] = [];
  private readonly points = [0, 0, 0, 0];
  private order: number[] = [];
  private first: number | null = null;
  private readonly holds = SLOTS.map(() => new Hold());
  private best: number[] | null = null;
  private closed = false;
  private news: News | null = null;
  private no = 0;
  private gust = false;

  constructor(cfg: GameConfig) {
    super(cfg);
    this.relay = cfg.special === true;
    this.begin();
  }
  private get part(): number { return this.relay ? S.leg : S.long; }
  private get way(): Way { return this.relay ? 'plain' : this.cfg.length === 1 ? 'cones' : (['plain', 'cones', 'wild'] as const)[this.heat - 1] ?? 'wild'; }
  /** Whose hand carries the marble of `s`: their own, or that of a partner who has handed it to a computer. */
  private handOf(s: number): number | null { return this.human(s) ? s : this.relay && s % 2 === 1 && this.human(mate(s)) ? mate(s) : null; }

  override setController(slot: number, c: 'human' | 'ai'): void { super.setController(slot, c); this.holds[slot] = new Hold(); }

  protected override hears(slot: number, i: PlayerInput): void {
    const h = this.holds[slot]!;
    if (h.thumb.hears(i)) return;
    if (i.kind === 'blade' && i.lies) h.lies = i.lies;
    else if (i.kind === 'keys') h.keys = { x: i.x, y: i.y, pull: i.pull };
  }

  private begin(): void {
    Object.assign(this, { phase: 'still', since: 0, clock_: 0, order: [], first: null, gust: false });
    this.men.splice(0, 4, ...SLOTS.map((s) => racer(this.rng, this.relay && s % 2 === 1 ? 'wait' : 'go', SPOONS[this.cfg.difficulty])));
  }
  private says(is: News['is'], slot: number, n = 0): void { this.news = { no: ++this.no, is, slot, n }; }
  private shows(name: string, slot: number | null, more: object = {}): void { this.tell({ type: 'fx', name, data: { slot, own: slot !== null && this.handOf(slot) !== null, ...more } }); }

  protected go(dt: number): void {
    const was = this.since;
    this.since += dt;
    for (const s of SLOTS) this.flick(s);
    switch (this.phase) {
      case 'still': {
        const beat = Math.floor(this.since / 0.6);
        if (beat !== Math.floor(was / 0.6) && beat < 3) this.shows('drum', null);
        if (this.since > S.level) for (const h of this.holds) h.rests();
        if (this.since < S.still) return;
        for (const h of this.holds) h.settles();
        this.phase = 'race';
        this.since = 0;
        this.says('go', 0);
        this.shows('go', null);
        return;
      }
      case 'race': return this.races(dt);
      case 'rest':
        for (const s of SLOTS) if (this.men[s]!.does === 'done') stepRacer(this.men[s]!, dt, { walk: false, run: false, tx: 0, ty: 0 }, this.clock_, this.rng, this.way, this.part);
        if (this.since >= S.rest) this.next();
        return;
      case 'over': if (!this.closed && this.since >= S.ends) { this.closed = true; this.tell({ type: 'match', team: this.relay && this.best![0]! > 1 ? 1 : 0 }); } return;
    }
  }
  private skill(s: number): Skill {
    const { dare, calm } = LEVELS[this.cfg.difficulty];
    const k = SKILLS[(s + 2) % 3]!;
    // A partner is as steady as they are, whatever the level.
    return this.relay && this.human(mate(s)) ? SKILLS[0]! : { dare: k.dare * dare, shake: k.shake * calm, care: k.care, slip: k.slip * calm };
  }
  private races(dt: number): void {
    this.clock_ += dt;
    for (const s of SLOTS) {
      const r = this.men[s]!;
      const hands = this.relay && s % 2 === 0;
      // Whoever waits for the marble, or turns with it, holds still: that is level for them.
      const own = s % 2 === 1 && this.human(s) ? this.holds[s]! : null;
      if (own && r.does === 'wait') own.follows(dt);
      if (r.does === 'wait' || (hands && r.does === 'done')) continue;
      const by = this.handOf(s);
      const i = by === null ? { ...pilot(r, this.skill(s), dt, this.clock_, this.rng, this.way, this.part), pace: this.relay && this.human(mate(s)) ? 1 : LEVELS[this.cfg.difficulty].pace } : this.hold(by, r).input(dt, r.does === 'pass', SPOONS[this.cfg.difficulty].tilt);
      for (const e of stepRacer(r, dt, i, this.clock_, this.rng, this.way, this.part, hands)) this.hearsOf(e, s, r, by);
    }
    const blows = this.men.some((r, s) => this.handOf(s) !== null && r.does === 'go' && this.way === 'wild' && r.z > S.gust[0] && r.z < S.gust[1]);
    if (blows && !this.gust) this.shows('gust', null);
    this.gust = blows;
    const left = this.men.some((r, s) => r.does !== 'done' && !(this.relay && s % 2 === 0));
    if (!left || this.clock_ > S.most || (this.first !== null && this.since - this.first > (this.relay ? S.relayRest : S.follow))) this.closes();
  }
  /** While they fetch it and put it back they hold still again: that is level from then on. */
  private hold(by: number, r: Racer): Hold {
    const h = this.holds[by]!;
    if (r.does === 'put') { if (r.t < 0.05) h.anew(); h.rests(); }
    return h;
  }
  private hearsOf(e: RaceEvent, s: number, r: Racer, by: number | null): void {
    const buzz = (kind: 'tick' | 'struck' | 'item' | 'block' | 'beat'): void => { if (by !== null) this.tell({ type: 'buzz', slot: by, kind }); };
    const own = by !== null;
    const record = (came: string): void => this.moved(s, 'carry', came, { part: this.heat, more: { dist: short(r.z), secs: short(this.clock_), run: short(r.v), x: short(r.mx), z: short(r.my), place: this.order.length, ...(by !== null ? this.holds[by]!.told : {}) } });
    switch (e) {
      case 'step': if (own) this.shows('step', s); break;
      case 'plank': this.shows('plank', s); break;
      case 'hop': this.shows('hop', s); if (own) this.says('bounce', s); buzz('tick'); break;
      case 'drop': this.shows('drop', s); if (own) this.says('dropped', s); buzz('struck'); record('drop'); break;
      case 'close': if (own) { this.says('close', s); this.shows('close', s); } buzz('beat'); break;
      case 'edge': if (own) { this.says('edge', s); this.shows('edge', s); } buzz('beat'); break;
      case 'again': if (by !== null) this.holds[by]!.settles(); if (own) this.says('again', s); this.shows('again', s); break;
      case 'pass': if (own) this.says('pass', s); this.shows('pass', s); buzz('tick'); break;
      case 'over': {
        const next = this.men[mate(s)]!;
        Object.assign(next, { does: 'turn', t: 0, mx: -r.mx * 0.5, my: 0.45, ux: -r.ux * 0.4, uy: -0.9 });
        this.says('over', s);
        this.shows('over', s);
        buzz('block');
        record('pass');
        break;
      }
      case 'done': {
        const place = this.order.push(s) - 1;
        this.first ??= this.since;
        if (!this.relay) this.points[s]! += S.points[place]! * (this.heat === this.cfg.length && this.cfg.length > 1 ? S.last : 1);
        else if (place === 0) { this.points[s]!++; this.points[mate(s)]!++; }
        if (own || place === 0) this.says('done', s, place + 1);
        this.shows('done', s, { place });
        buzz(place ? 'block' : 'item');
        record('line');
        break;
      }
      default:
    }
  }
  private closes(): void {
    this.phase = 'rest';
    this.since = 0;
    for (const s of SLOTS) if (this.men[s]!.does !== 'done' && this.handOf(s) !== null && this.men[s]!.does !== 'wait') this.moved(s, 'carry', 'late', { part: this.heat, more: { dist: short(this.men[s]!.z), secs: short(this.clock_) } });
    this.tell({ type: 'round' });
  }
  private next(): void {
    const { length } = this.cfg;
    if (this.heat >= length || (this.relay && Math.max(...this.points) * 2 > length)) return this.ends();
    this.heat++;
    this.begin();
    this.says(this.heat === length && !this.relay ? 'final' : 'heat', 0, this.heat);
    this.shows('whistle', null);
  }
  private ends(): void {
    // Level: whoever was sooner over the line in the last heat.
    const late = (s: number): number => { const at = this.order.indexOf(s); return at < 0 ? 9 : at; };
    this.best = [...SLOTS].sort((a, b) => this.points[b]! - this.points[a]! || (this.relay ? a - b : late(a) - late(b)));
    this.phase = 'over';
    this.since = 0;
    this.shows('won', this.best[0]!);
  }

  get view(): GameView {
    const { phase, points } = this;
    const people = SLOTS.map((s) => this.human(s));
    const persons = SLOTS.filter((s) => people[s]);
    const scene: SendokView = {
      relay: this.relay, phase, since: short(this.since), heat: this.heat, heats: this.cfg.length, way: this.way,
      men: this.men.map((r, slot) => ({ slot, does: r.does, t: short(r.t), z: short(r.z), v: short(r.v), mx: short(r.mx), my: short(r.my), h: short(r.h), hung: short(Math.min(1, r.hung / r.ease.hangs)), tx: short(r.tx), ty: short(r.ty), out: { x: short(r.out.x), y: short(r.out.y) }, hand: this.handOf(slot) })),
      points: [...points], order: [...this.order], first: this.first === null ? null : short(this.since - this.first), people, alone: persons.length === 1 ? persons[0]! : null, best: this.best, news: this.news, keys: this.cfg.keys ?? [],
    };
    const label = (this.relay ? [points[0]!, points[2]!] : points).join(' \u00b7 ');
    const done = phase === 'over' && this.since >= S.ends;
    const most = Math.max(...points);
    const hows = new Map<number, readonly [string, string]>();
    const pads = new Map<number, Pad>();
    for (const s of persons) {
      if (phase === 'over') continue;
      pads.set(s, THUMB);
      if (phase === 'still') hows.set(s, ['Hold it flat and still: this is level.', 'Pegang mendatar dan diam: ini posisi datar.']);
      else if (this.men[s]!.does === 'pass') hows.set(s, ['Tilt it gently ahead: onto their spoon.', 'Miringkan pelan ke depan: ke sendok rekanmu.']);
    }
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase !== 'race', paused: this.paused, hows, pads,
      players: SLOTS.map((s) => ({ slot: s, team: s < 2 ? 0 as const : 1 as const, pos: v3((this.relay ? PAIRS : LANES)[s]! + aside(this.way, this.men[s]!.z, this.part), 0, -this.men[s]!.z), swinging: 0, owner: false })),
      scoreLabel: label, hudScore: { games: null, points: ['', ''], serving: 0 }, resultLabel: label,
      winner: done ? 0 : null, ...(done ? { winners: this.relay ? SLOTS.filter((s) => points[s] === most) : [this.best![0]!] } : {}), totals: new Map(SLOTS.map((s) => [s, points[s]!])),
      ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
}
