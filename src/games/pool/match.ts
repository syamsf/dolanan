import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Pad } from '../../shared/protocol.ts';
import { aimBy, Thumb } from '../../core/stage/thumb.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { clicked, PICK_HOW, picks } from '../../core/stage/pick.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { v3 } from '../../core/vec.ts';
import { helped, think, type Shot } from './brain.ts';
import { AIM, ALL_CHARMS, CHARMS, KEYS, LEVELS, MOST, OFFERED, SPIN, T, TIMES, type Charm } from './rules.ts';
import { HOLES, makeBall, roll, stop, strike, type Ball, type Rules } from './sim.ts';

type Team = 0 | 1;
export type BallView = Pick<Ball, 'id' | 'team' | 'x' | 'z' | 'wx' | 'wy' | 'wz' | 'in' | 'hole'>;
export interface PoolView {
  phase: 'pick' | 'aim' | 'strike' | 'roll' | 'show' | 'over';
  since: number;
  turn: Team;
  /** Who of the two is a person. */
  people: [boolean, boolean];
  shot: Shot;
  /** The way the one who shoots stands for: the computer has made up its mind before its cue is there. */
  stand: number;
  /** The shot came from a hand that pushed, so the cue has yet to go back: how long it takes, s. */
  whip: number | null;
  balls: BallView[];
  /** How fast the white one is, m/s. */
  fast: number;
  /** How many each has to put in, and had at first; and which balls the one whose turn it is may hit. */
  left: [number, number];
  of: number;
  goals: number[];
  used: Charm | null;
  rules: Rules;
  held: [Charm[], Charm[]];
  /** What each may choose from, and what they are at; null once they have. */
  offers: [Charm[] | null, Charm[] | null];
  at: [number, number];
  /** Its hands tremble in this shot. */
  shaky: boolean;
  /** The ball that matters, close to a pocket. */
  hero: number | null;
  boom: { x: number; z: number; age: number } | null;
  won: Team;
  shots: number;
}

/** What one person's hand does. `aims`: where the cue was of late. */
interface Hand { x: number; pull: boolean; lean: number; next: boolean; grow: number; pulling: boolean; thumb: Thumb; aims: { t: number; turn: number }[] }
const hand = (): Hand => ({ x: 0, pull: false, lean: 0, next: false, grow: 0, pulling: false, thumb: new Thumb(), aims: [] });
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const turnTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const short = (x: number): number => Math.round(x * 1e4) / 1e4 + 0; // + 0: never -0
/** Balls of the first (0) and the second (1), and the black one, row by row from the front. */
const RACKS: Readonly<Record<number, readonly (readonly (0 | 1 | 8)[])[]>> = { 4: [[0], [1, 0], [1, 8, 0], [0, 1], [1]], 7: [[0], [1, 0], [0, 8, 1], [1, 0, 1, 0], [0, 1, 1, 0, 1]] };

export class PoolMatch extends StageMatch {
  readonly balls: Ball[] = [];
  private phase: PoolView['phase'];
  private since = 0;
  private turn: Team = 0;
  private shot: Shot = { turn: 0, power: 0, side: 0, top: 0 };
  /** Where they aim, before their hands tremble. */
  private aimed = 0;
  private whip: number | null = null;
  private plan: { shot: Shot; use: Charm | null } | null = null;
  private help: ReturnType<typeof helped> | null = null;
  /** For the record: the push it was struck with, and which way they had aimed themselves. */
  private by: { f: Flick | null; turn: number } = { f: null, turn: 0 };
  private first: Ball | null = null;
  private potted: Ball[] = [];
  private shots = 0;
  private won: Team = 0;
  private readonly offers: [Charm[] | null, Charm[] | null] = [null, null];
  private readonly at: [number, number] = [1, 1];
  private readonly held: [Charm[], Charm[]] = [[], []];
  private used: Charm | null = null;
  /** Who took a card with the mouse. */
  private readonly took = new Set<number>();
  private rules: Rules = {};
  private shaky = false;
  private curse = false;
  private hero: Ball | null = null;
  private slowed = false;
  private boom: PoolView['boom'] = null;
  private heard = -1;
  private readonly hands: [Hand, Hand] = [hand(), hand()];
  private readonly of: number;

  constructor(cfg: GameConfig) {
    super(cfg);
    this.of = RACKS[cfg.length] ? cfg.length : 4;
    const { rng } = this;
    const put = (team: Ball['team'], x: number, z: number): void => { this.balls.push(makeBall(this.balls.length, team, x + (rng() - 0.5) * 0.003, z + (rng() - 0.5) * 0.003)); };
    const s = T.r * 2.02;
    put(null, 0, T.z / 2);
    RACKS[this.of]!.forEach((row, k) => row.forEach((team, i) => put(team, (i - (row.length - 1) / 2) * s, -T.z * 0.36 - k * s * 0.867)));
    this.phase = cfg.special ? 'aim' : 'pick';
    if (!cfg.special) for (const t of [0, 1] as const) this.offers[t] = this.deal();
  }

  private get charms(): boolean { return !this.cfg.special; }
  private person(t: Team = this.turn): boolean { return this.human(t * 2); }
  private deal(): Charm[] {
    const all = [...ALL_CHARMS];
    return Array.from({ length: OFFERED }, () => all.splice(Math.floor(this.rng() * all.length), 1)[0]!);
  }
  private left(t: Team): number { return this.balls.filter((b) => b.team === t && b.in === null).length; }
  /** What they may hit first: their own, and the black one once those are all in. */
  private goals(t: Team): Ball[] {
    const own = this.balls.filter((b) => b.team === t && b.in === null);
    return own.length ? own : this.balls.filter((b) => b.team === 8 && b.in === null);
  }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    this.hands[slot ? 1 : 0] = hand();
    this.plan = null;
  }

  protected override hears(slot: number, i: PlayerInput): void {
    const h = this.hands[slot ? 1 : 0];
    const card = this.offers[slot ? 1 : 0] ? clicked(i, OFFERED) : null;
    if (card !== null) { this.at[slot ? 1 : 0] = card; this.took.add(slot); }
    if (card === null && h.thumb.hears(i)) return;
    if (i.kind === 'keys') Object.assign(h, { x: i.x, pull: i.pull });
    else if (i.kind === 'hold') {
      if (i.x && i.x !== h.lean && this.aims(slot)) this.spin(Math.sign(i.x) * SPIN.step, 0);
      h.lean = i.x;
      if (i.y > 0) h.next = true;
    }
  }
  private aims(slot: number): boolean { return this.phase === 'aim' && this.turn * 2 === slot && this.person(); }

  private spin(side: number, top: number): void {
    const s = this.shot;
    s.side = clamp(s.side + side, -SPIN.most, SPIN.most);
    s.top = clamp(s.top + top, -SPIN.most, SPIN.most);
    const l = Math.hypot(s.side, s.top) / SPIN.most;
    if (l > 1) { s.side /= l; s.top /= l; }
    this.tell({ type: 'fx', name: 'tick' });
  }
  /** On a phone one button goes round: the middle, above, below, left, right. */
  private spun(): void {
    const s = this.shot;
    const all = [[0, 0], [0, 1], [0, -1], [-1, 0], [1, 0]] as const;
    const now = all.findIndex(([x, y]) => Math.sign(s.side) === x && Math.sign(s.top) === y);
    const [x, y] = all[(now + 1) % all.length]!;
    [s.side, s.top] = [x * SPIN.most * 0.8, y * SPIN.most * 0.8];
    this.tell({ type: 'fx', name: 'tick' });
  }
  /** The next of their charms for this shot, or none. */
  private choose(way: number): void {
    const own = this.held[this.turn];
    if (!own.length) return;
    const n = own.length + 1;
    const at = this.used ? own.indexOf(this.used) + 1 : 0;
    this.used = own[((at + way + n) % n) - 1] ?? null;
    this.setRules();
    this.tell({ type: 'fx', name: 'tick' });
  }
  private setRules(): void {
    const u = this.used;
    this.rules = { ...(u === 'big' ? { big: true } : {}), ...(u === 'magnet' ? { magnet: true } : {}), ...(u === 'ghost' ? { ghost: (1 - this.turn) as Team } : {}), ...(u === 'heavy' ? { heavy: true } : {}) };
  }

  // ---- time goes on

  protected go(real: number): void {
    const dt = real * (this.hero ? 0.35 : 1);
    this.since += dt;
    if (this.boom) this.boom.age += dt;
    for (const b of this.balls) if (b.in !== null) b.in += dt;
    if (this.phase === 'pick') this.pick();
    else if (this.phase === 'aim') { if (this.person()) this.byHand(dt); else this.byItself(dt); } else if (this.phase === 'strike') this.strikes(); else if (this.phase === 'roll') this.rolls(dt);
    else if (this.phase === 'show' && this.since > TIMES.show) this.next();
  }

  private pick(): void {
    for (const t of [0, 1] as const) {
      const offer = this.offers[t];
      if (!offer) continue;
      let done = this.since > 1.2;
      if (this.person(t)) {
        const did = picks(this.at, t, offer.length, this.flick(t * 2), this.since);
        if (did === 'moved') this.tell({ type: 'fx', name: 'tick' });
        done = did === 'taken' || this.took.has(t * 2);
      } else if (this.since < 0.05) this.at[t] = Math.floor(this.rng() * offer.length);
      if (!done) continue;
      this.held[t].push(offer[this.at[t]!]!);
      this.moved(t * 2, 'charm', offer[this.at[t]!]!, { part: 1, more: { secs: this.since } });
      this.offers[t] = null;
      this.tell({ type: 'fx', name: 'got' });
    }
    if (!this.offers[0] && !this.offers[1]) this.begin();
  }

  /** The next shot. The cue points about where it may go, not quite. */
  private begin(): void {
    const c = this.balls[0]!;
    const g = this.shots ? [...this.goals(this.turn)].sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0] : undefined;
    this.phase = 'aim';
    this.since = 0;
    this.used = null;
    this.plan = null;
    this.whip = null;
    this.aimed = g ? Math.atan2(g.x - c.x, -(g.z - c.z)) + (this.person() ? 0.1 : 0.3) : 0;
    this.shot = { turn: this.aimed, power: 0, side: 0, top: 0 };
    this.setRules();
    const h = this.hands[this.turn];
    Object.assign(h, { grow: 0, pulling: false, aims: [], next: false });
    h.thumb.forget();
    this.flick(this.turn * 2);
    if (this.shaky) this.tell({ type: 'toast', text: 'Shaky hands!', team: (1 - this.turn) as Team });
  }

  private byHand(dt: number): void {
    const [h, s, slot] = [this.hands[this.turn], this.shot, this.turn * 2];
    const f = this.flick(slot);
    if (this.since < TIMES.ready) return;
    const [press, went] = [h.thumb.press(), h.thumb.turned()];
    if (press === 'charm') h.next = true;
    if (press === 'spin') this.spun();
    const pull = h.pull || h.thumb.holds('hit');
    if (h.next) { h.next = false; if (this.charms) this.choose(1); }
    if (f && !f.push) this.nudge(f, h);
    if (h.x && !h.pulling) {
      h.grow = Math.min(KEYS.most, h.grow + dt * KEYS.more);
      this.aimed += h.x * dt * (KEYS.slow + h.grow);
    } else if (!h.pulling) h.grow = 0;
    if (!h.pulling) this.aimed += aimBy(went, AIM.slow, AIM.quick);
    h.aims.push({ t: this.clock, turn: this.aimed });
    if (h.aims.length > 60) h.aims.shift();
    s.turn = this.aimed + (this.shaky ? 0.035 * Math.sin(this.clock * 6.1) + 0.02 * Math.sin(this.clock * 10.7) : 0);

    if (pull || h.pulling) {
      if (!h.pulling) { h.pulling = true; h.grow = 0; }
      if (pull) {
        h.grow += dt / KEYS.pull;
        const k = h.grow % 2;
        s.power = k < 1 ? k : 2 - k;
        return;
      }
      h.pulling = false;
      h.grow = 0;
      if (s.power > 0.05) this.goes(null);
      return;
    }
    if (!f?.push) return;
    // A push turns the hand a little: it went where it pointed just before.
    const t = this.clock - f.ageSec - AIM.before;
    const at = h.aims.findLast((a) => a.t <= t) ?? h.aims[0]!;
    s.turn += at.turn - this.aimed;
    s.power = clamp(0.16 + 0.84 * f.power, 0.16, 1);
    this.goes(0.19, f);
  }
  private nudge(f: Flick, h: Hand): void {
    if (f.way === 'up' || f.way === 'down') this.spin(0, f.way === 'up' ? SPIN.step : -SPIN.step);
    else if (h.x) return; // that was the key that turns the cue
    else if (this.charms) this.choose(f.way === 'right' ? 1 : -1);
    else this.spin(f.way === 'right' ? SPIN.step : -SPIN.step, 0);
  }
  private goes(whip: number | null, f: Flick | null = null): void {
    this.by = { f, turn: this.shot.turn };
    this.phase = 'strike';
    this.since = 0;
    this.whip = whip;
    const level = this.human(2 - this.turn * 2) ? 'normal' : this.cfg.difficulty;
    this.help = this.person() && !this.shaky && this.shots ? helped(this.balls, { ...this.shot }, this.turn, this.rules, LEVELS[level].help) : null;
  }
  /** The help for a hand that is nearly right, a little in each picture while the cue is on its way. */
  private look(most: number): void {
    for (let i = 0; i < most && this.help; i++) {
      const r = this.help.next();
      if (!r.done) continue;
      this.shot = r.value;
      this.help = null;
    }
  }

  private byItself(dt: number): void {
    const [t, s] = [this.turn, this.shot];
    const level = LEVELS[this.cfg.difficulty];
    if (!this.plan) {
      const own = this.held[t];
      const use = own.length && this.shots > 1 && this.rng() < level.charms ? own[Math.floor(this.rng() * own.length)]! : null;
      this.used = use;
      this.setRules();
      const sure = Math.min(1, level.sure + (use === 'sight' ? 0.3 : 0)) - (this.shaky ? 1.4 : 0);
      this.plan = { shot: think(this.balls, this.goals(t), t, this.shots === 0, { sure, clever: level.clever, rules: this.rules }, this.rng), use };
    }
    const p = this.plan.shot;
    const sway = Math.sin(this.since * 4) * 0.05 * (1 - smooth((this.since - 0.6) / 1));
    s.turn += (turnTo(s.turn, p.turn) + sway) * Math.min(1, dt * 5);
    s.side = p.side;
    s.top = p.top;
    s.power = this.since > 1.7 ? p.power * smooth((this.since - 1.7) / 0.5) : 0;
    if (this.since < 2.4) return;
    this.shot = { ...p };
    this.goes(null);
  }

  private strikes(): void {
    this.look(4);
    if (this.since < (this.whip ?? TIMES.strike)) return;
    this.look(Infinity);
    this.hit();
  }
  private hit(): void {
    const { shot: s, used: u, turn: t } = this;
    const slot = t * 2;
    if (u) {
      this.held[t].splice(this.held[t].indexOf(u), 1);
      this.tell({ type: 'toast', text: `${CHARMS[u].name}!`, team: t });
      if (u === 'shaky') this.curse = true;
    }
    for (const b of this.balls) { b.walls = 0; b.by = null; }
    strike(this.balls[0]!, s.turn, s.power, s.side, s.top);
    Object.assign(this, { phase: 'roll', since: 0, first: null, potted: [], boom: null, hero: null, slowed: false });
    this.shots++;
    this.tell({ type: 'fx', name: 'cue', data: { k: 0.4 + s.power } }, { type: 'buzz', slot, kind: 'arrow' });
  }

  private rolls(dt: number): void {
    // The one that matters, close to a pocket: slowly, now.
    const goals = this.goals(this.turn);
    const hot = this.balls.find((b) => b.in === null && b.id && (b.team === 8 || (goals.length === 1 && b.team === this.turn)) && Math.hypot(b.vx, b.vz) > 0.25 && HOLES.some((o) => {
      const [dx, dz] = [o.x - b.x, o.z - b.z];
      const l = Math.hypot(dx, dz);
      return l < 0.34 && (dx * b.vx + dz * b.vz) / (l * Math.hypot(b.vx, b.vz)) > 0.9;
    }));
    this.hero = hot ?? null;
    if (hot && !this.slowed) { this.slowed = true; this.tell({ type: 'fx', name: 'tense' }); }
    const n = Math.max(1, Math.round(dt * 600));
    let moves = false;
    for (let i = 0; i < n; i++) moves = roll(this.balls, dt / n, this.rules, { hit: (a, b, k) => this.touch(a, b, k), wall: (_b, k) => { if (k > 0.08) this.tell({ type: 'fx', name: 'cushion', data: { k: clamp(k / 2.4, 0.08, 1) } }); }, pot: (b) => this.drop(b) }) || moves;
    if (!moves || this.since > 14) this.settle();
  }
  private touch(a: Ball, b: Ball, k: number): void {
    if (a.id === 0 && !this.first) {
      this.first = b;
      if (this.used === 'bomb') this.explode(b);
    }
    if (k < 0.05 || this.clock - this.heard < 0.02) return;
    this.heard = this.clock;
    this.tell({ type: 'fx', name: 'click', pos: v3((a.x + b.x) / 2, T.high + T.r, (a.z + b.z) / 2), data: { k: clamp(k / 2.6, 0.06, 1) } });
  }
  private explode(b: Ball): void {
    this.boom = { x: b.x, z: b.z, age: 0 };
    this.tell({ type: 'fx', name: 'burst', pos: v3(b.x, T.high + 0.08, b.z) });
    for (const o of this.balls) {
      const [dx, dz] = [o.x - b.x, o.z - b.z];
      const d = Math.hypot(dx, dz);
      if (o === b || !o.id || o.in !== null || d >= 0.5 || d < 1e-6) continue;
      const q = (3.8 * (0.56 - d)) / d;
      o.vx += dx * q;
      o.vz += dz * q;
    }
  }

  private drop(b: Ball): void {
    this.potted.push(b);
    const h = HOLES[b.hole]!;
    this.tell({ type: 'fx', name: 'pot', pos: v3(h.x, T.high + 0.1, h.z), data: { team: b.team } });
    if (b.team !== this.turn) return;
    this.tell({ type: 'buzz', slot: this.turn * 2, kind: 'pins' });
    const trick = b.walls > 0 ? 'Bank shot!' : b.by !== null && b.by !== 0 ? 'Combination!' : this.balls[0]!.walls > 0 && this.first?.id === b.id ? 'Kick shot!' : null;
    if (!trick) return;
    const won = this.earn(this.turn);
    this.tell({ type: 'toast', text: trick, team: this.turn, ...(won ? { note: `Won: ${CHARMS[won].name}` } : {}) });
  }
  private earn(t: Team): Charm | null {
    const own = this.held[t];
    if (!this.charms || own.length >= MOST) return null;
    const all = ALL_CHARMS.filter((c) => !own.includes(c));
    const one = all[Math.floor(this.rng() * all.length)]!;
    own.push(one);
    this.tell({ type: 'fx', name: 'got' });
    return one;
  }

  /** All lie still: what it was, and who goes on. */
  private settle(): void {
    for (const b of this.balls) stop(b);
    const t = this.turn;
    const them = (1 - t) as Team;
    const [white, black] = [this.potted.some((b) => b.team === null), this.potted.some((b) => b.team === 8)];
    const own = this.potted.filter((b) => b.team === t).length;
    const had = this.left(t) + own;
    const f = this.first;
    const foul = white || !f || (f.team !== t && !(f.team === 8 && had === 0));
    const again = this.used === 'again';
    const { shot: s, by } = this;
    this.moved(t * 2, 'stroke', black ? (had === 0 && !foul ? 'black' : 'foul') : white ? 'white' : !f ? 'air' : foul ? 'wrong' : own ? 'in' : 'missed', {
      part: this.shots, faced: this.used ?? undefined, strength: s.power, more: { side: s.side, top: s.top, helped: (turnTo(by.turn, s.turn) * 180) / Math.PI, pots: own, left: had - own },
    }, by.f);
    this.tell({ type: 'round' });
    this.phase = 'show';
    this.since = 0;
    this.hero = null;
    const say = (text: string, team: Team, note?: string): void => this.tell({ type: 'toast', text, team, ...(note ? { note } : {}) });
    if (black) {
      const fair = had === 0 && !foul;
      this.won = fair ? t : them;
      this.phase = 'over';
      say(fair ? 'The black ball!' : had === 0 ? 'The black ball, but a foul' : 'The black ball, too early', this.won);
      this.tell({ type: 'buzz', slot: this.won * 2, kind: 'strike' }, { type: 'match', team: this.won });
      return;
    }
    if (white) this.spot();
    if (own >= 2) this.earn(t);
    if (again && !own && !white) {
      say('One more go', t);
      return;
    }
    if (foul) {
      const won = this.earn(them);
      say(white ? 'The white ball went in' : f ? 'Wrong ball first' : 'No ball was hit', them, won && this.person(them) ? `Won: ${CHARMS[won].name}` : undefined);
    } else if (own) {
      say(own > 1 ? 'Two at once!' : 'In! Once more', t);
      this.shaky = false;
      return;
    }
    this.turn = them;
    this.shaky = this.curse;
    this.curse = false;
  }
  /** The white ball back on its spot, or beside it. */
  private spot(): void {
    const c = this.balls[0]!;
    Object.assign(c, { in: null, x: 0, z: T.z / 2 });
    for (let i = 0; i < 40 && this.balls.some((b) => b.id && b.in === null && Math.hypot(b.x - c.x, b.z - c.z) < T.r * 2.1); i++) c.x += (i % 2 ? 1 : -1) * i * 0.02;
  }
  private next(): void { this.begin(); }

  // ---- what is seen of it

  /** What there is to touch on the phones, and what they say. */
  private phones(): Pick<GameView, 'pads' | 'hows'> {
    const [pads, hows] = [new Map<number, Pad>(), new Map<number, readonly [string, string]>()];
    for (const t of [0, 1] as const) {
      if (!this.person(t) || this.phase === 'over') continue;
      const offer = this.offers[t];
      if (offer) {
        pads.set(t * 2, { buttons: offer.map((c, i) => ({ id: `card:${i}`, text: [CHARMS[c].name, CHARMS[c].id] as const })) });
        hows.set(t * 2, PICK_HOW);
      } else if (this.phase === 'aim' && this.turn === t) {
        pads.set(t * 2, { drag: 'turn', buttons: [{ id: 'hit', text: ['Hit', 'Sodok'], hold: true, main: true }, { id: 'spin', text: ['Spin', 'Putaran'] }, ...(this.held[t].length ? [{ id: 'charm', text: ['Charm', 'Jimat'] as const }] : [])] });
        hows.set(t * 2, ['Slide to aim, slowly for a fine aim. Push the phone ahead to hit, or hold Hit and let go.', 'Geser untuk membidik, pelan supaya halus. Dorong HP ke depan untuk menyodok, atau tahan Sodok lalu lepas.']);
      } else hows.set(t * 2, ['Wait for your turn.', 'Tunggu giliranmu.']);
    }
    return { pads, hows };
  }
  get view(): GameView {
    const { phase, turn, since, shot, balls, won, of } = this;
    const people: [boolean, boolean] = [this.person(0), this.person(1)];
    const left: [number, number] = [this.left(0), this.left(1)];
    const c = balls[0]!;
    const winner = phase === 'over' ? won : null;
    const scene: PoolView = {
      phase, since, turn, people, shot: { ...shot }, stand: this.plan && phase === 'aim' ? this.plan.shot.turn : shot.turn, whip: this.whip,
      balls: balls.map(({ id, team, x, z, wx, wy, wz, in: gone, hole }) => ({ id, team, x: short(x), z: short(z), wx: short(wx), wy: short(wy), wz: short(wz), in: gone, hole })),
      fast: Math.hypot(c.vx, c.vz), left, of, goals: this.goals(turn).map((b) => b.id), used: this.used, rules: { ...this.rules }, held: [[...this.held[0]], [...this.held[1]]],
      offers: [this.offers[0] && [...this.offers[0]], this.offers[1] && [...this.offers[1]]], at: [...this.at], shaky: this.shaky, hero: this.hero?.id ?? null, boom: this.boom && { ...this.boom }, won, shots: this.shots,
    };
    const points: [string, string] = [String(of - left[0]), String(of - left[1])];
    const waits = phase === 'aim' && this.person() ? turn * 2 : null;
    return {
      phase, serveWaitSlot: waits, atServeBoundary: phase === 'show' || phase === 'pick', paused: this.paused,
      players: ([0, 1] as const).map((t) => ({ slot: t * 2, team: t, pos: v3(t ? -1.95 : 1.95, 0, 0), swinging: 0, owner: t === turn })),
      scoreLabel: points.join('\u2013'), hudScore: { games: null, points, serving: turn }, resultLabel: points.join('\u2013'), winner, ball: null, contact: null, landing: null, threat: null, scene,
      ...this.phones(),
    };
  }
}
