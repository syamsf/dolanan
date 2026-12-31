import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Pad } from '../../shared/protocol.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { aimBy, Thumb } from '../../core/stage/thumb.ts';
import { v3 } from '../../core/vec.ts';
import { Course, far, type Spot } from './course.ts';
import { advise, goalOf, hit, solving, step, type Heard, type Shot, type Way } from './flight.ts';
import { AIM, CLUB, CLUBS, defOf, DOWN, HAND, KEYS, LEVELS, MOST, WILD, type Club, type Lie } from './rules.ts';
import { SwingHand } from './swing.ts';

interface Go { turn: number; power: number; bend: number; club: Club; back: boolean }
/** Someone who plays. `need`: how hard the ball has to be hit without wind; `most`: what the end of the bar is; `p`: where the swing is, -1 all the way back, 0 at the ball, 1 the finish. */
export interface One {
  slot: number; at: Spot; /** where the ball lay that they hit, and they still stand */ from: Spot; strokes: number; points: number; pts: number; in: boolean;
  shot: Shot | null; swing: { t: number; from: number; go: Go } | null; since: number;
  club: Club; turn: number; power: number; need: number; most: number; back: boolean; p: number;
  /** Where they stand and look while it is not their turn; null: at the ball. */
  stand: { x: number; z: number; to: Spot } | null;
  /** The computer's stroke: what it looks for, what it found, and when it is made. */
  look: { all: Generator<Way, Way>; best: Way | null; done: boolean } | null; plan: Go | null; wait: number;
  /** The last stroke, for the record: what it was, and from where. */ hits: { go: Go; need: number; before: number } | null;
  hand: SwingHand; thumb: Thumb; x: number; pull: boolean; pulled: boolean; grow: number; made: { back: number; bend: number } | null; leans: boolean;
}
export interface GolferView {
  slot: number; person: boolean; at: Spot; from: Spot; strokes: number; points: number; pts: number; in: boolean; club: Club; turn: number; power: number; need: number; most: number; back: boolean; p: number;
  lie: Lie; left: number; stand: One['stand']; ball: { x: number; y: number; z: number; flies: boolean; done: Shot['done']; t: number; bumps: number; vy: number } | null;
  /** Their ball is there to be seen; and they aim, or swing back, now. */
  has: boolean; aims: boolean; mood: 'glad' | 'sorry' | null;
}
export interface GolfView {
  way: 'pins' | 'holes'; phase: 'show' | 'aim' | 'ball' | 'after' | 'score' | 'over'; since: number; course: number; round: number; rounds: number;
  /** Whose turn it is; null: everyone's. */
  who: number | null; left: number | null; wind: Spot; golfers: GolferView[]; order: number[] | null;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const short = (x: number): number => Math.round(x * 1e4) / 1e4 + 0; // + 0: never -0

/** What both ways to play golf have in common: how one aims and swings, and what the ball does. */
export abstract class Links extends StageMatch {
  protected course: Course;
  protected wind: Spot = { x: 0, z: 0 };
  protected since = 0;
  protected abstract phase: GolfView['phase'];
  readonly ones: One[];

  constructor(cfg: GameConfig, slots: readonly number[], protected id: number) {
    super(cfg);
    this.course = new Course(defOf(id));
    this.ones = slots.map((slot) => ({
      slot, at: { x: 0, z: 0 }, from: { x: 0, z: 0 }, strokes: 0, points: 0, pts: 0, in: false, shot: null, swing: null, since: 0, club: 'iron', turn: 0, power: 0, need: 0.5, most: MOST, back: false, p: 0, stand: null, look: null, plan: null, wait: 0, hits: null,
      hand: new SwingHand(), thumb: new Thumb(), x: 0, pull: false, pulled: false, grow: 0, made: null, leans: false,
    }));
  }

  protected open(id: number): void { this.id = id; this.course = new Course(defOf(id)); }
  protected blow(most: number): void {
    const a = this.rng() * Math.PI * 2;
    const k = 0.8 + this.rng() * most;
    this.wind = { x: Math.cos(a) * k, z: Math.sin(a) * k };
  }
  protected lie(o: One): Lie { return this.course.lie(o.at.x, o.at.z); }
  protected abstract aims(o: One): boolean;

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    const o = this.ones.find((q) => q.slot === slot);
    if (o && this.aims(o) && !o.swing) this.address(o);
  }

  // ---- before the stroke

  /** They go to their ball, with a club that fits and about the right way. */
  protected address(o: One): void {
    const to = goalOf(this.course, o.at);
    Object.assign(o, { from: { ...o.at }, club: advise(this.course, o.at, to), turn: Math.atan2(to.x - o.at.x, -(to.z - o.at.z)), power: 0, p: 0, back: false, stand: null, shot: null, swing: null, plan: null, made: null, pulled: false, grow: 0 });
    o.hand.reset();
    o.thumb.forget();
    this.flick(o.slot);
    this.measure(o);
  }
  /** How hard it takes: for a person without the wind, that is up to them. */
  private measure(o: One): void {
    const to = goalOf(this.course, o.at);
    const person = this.human(o.slot);
    const k = LEVELS[this.cfg.difficulty].wind;
    const all = solving(this.course, o.at, o.club, to, person ? { x: 0, z: 0 } : { x: this.wind.x * k, z: this.wind.z * k }, person ? 6 : 9);
    o.look = { all, best: null, done: false };
    this.looks(o);
  }
  /** One more try, each picture. */
  private looks(o: One): void {
    const l = o.look;
    if (!l || l.done) return;
    const r = l.all.next();
    l.best = r.value;
    l.done = r.done === true;
    o.need = clamp(l.best.power, 0.02, 1.1);
    // On the green the bar is as long as the way there needs.
    o.most = o.club === 'putter' ? clamp(o.need * 1.75, 0.1, MOST) : MOST;
  }

  protected override hears(slot: number, i: PlayerInput): void {
    const o = this.ones.find((q) => q.slot === slot);
    if (!o || o.thumb.hears(i)) return;
    if (i.kind === 'keys') Object.assign(o, { x: i.x, pull: i.pull });
    else if (i.kind === 'hold') { if (i.y > 0 && !o.leans) o.back = !o.back; o.leans = i.y > 0; } else if (i.kind === 'blade') {
      if (!this.aims(o) || o.swing || !o.thumb.holds('swing')) { o.hand.reset(); return; }
      o.made = o.hand.feed(i, o.club === 'putter') ?? o.made;
    }
  }

  /** A person's hand on the club: aim, swing back, swing through. True once they hit it. */
  protected byHand(o: One, dt: number): boolean {
    this.looks(o);
    const f = this.flick(o.slot);
    const slow = o.club === 'putter' ? 0.45 : 1;
    const press = o.thumb.press();
    if (press === 'club') this.other(o, 1);
    if (o.made) {
      const { back, bend } = o.made;
      o.made = null;
      const power = back * o.most;
      const off = power / o.need - 1;
      if (back > 0.03) return this.swings(o, Math.abs(off) < HAND.near ? o.need * (1 + off / 2) : power, bend);
    }
    const went = o.thumb.turned();
    if (!o.thumb.holds('swing')) o.turn += aimBy(went, AIM.slow, AIM.quick) * slow;
    if (o.pull || o.pulled) {
      if (!o.pulled) { o.pulled = true; o.grow = 0; }
      if (o.pull) {
        o.grow += dt / KEYS.pull;
        const k = o.grow % 2;
        o.power = o.most * (k < 1 ? k : 2 - k);
      } else {
        o.pulled = false;
        if (o.power > 0.02) return this.swings(o, o.power, 0);
      }
    } else if (o.hand.pulled) o.power = o.hand.back * o.most;
    else {
      o.power = 0;
      o.grow = o.x ? Math.min(KEYS.most, o.grow + dt * KEYS.more) : 0;
      o.turn += o.x * dt * (KEYS.slow + o.grow) * slow;
      // The keys up and down take another club; on a phone they are the swing.
      if (f && o.x === 0 && (f.way === 'up' || f.way === 'down') && !this.phones.has(o.slot)) this.other(o, f.way === 'up' ? -1 : 1);
    }
    const want = o.power > 0.01 ? -this.far(o.power, o.club) : -0.02 + 0.02 * Math.sin(this.clock * 2.2);
    o.p += (want - o.p) * Math.min(1, dt * 16);
    return false;
  }
  private readonly phones = new Set<number>();
  override input(slot: number, i: PlayerInput): void {
    if (i.kind === 'blade') this.phones.add(slot);
    else if (i.kind === 'keys') this.phones.delete(slot);
    if (i.kind === 'stab' && this.ones.some((o) => o.slot === slot && o.pull)) return; // Space also says that it was pushed
    super.input(slot, i);
  }
  private other(o: One, way: number): void {
    const n = CLUBS.indexOf(o.club) + way;
    o.club = CLUBS[(n + CLUBS.length) % CLUBS.length]!;
    this.measure(o);
    this.tell({ type: 'fx', name: 'tick' });
  }
  private swings(o: One, power: number, crooked: number): true {
    let bend = o.club === 'putter' ? crooked * 0.3 : crooked;
    if (power > WILD) bend = clamp(bend + (this.rng() < 0.5 ? -1 : 1) * (power - 1) * 6, -1, 1);
    o.power = power;
    this.starts(o, { turn: o.turn, power, bend, club: o.club, back: o.back });
    return true;
  }
  protected starts(o: One, go: Go): void {
    o.swing = { t: 0, from: Math.min(o.p, -this.far(go.power, go.club) * 0.8), go };
    this.tell({ type: 'fx', name: 'swing', data: { k: (0.3 + go.power * 0.6) * (this.human(o.slot) ? 1 : 0.5) } });
  }

  /** The computer's stroke: a good guess, and a hand that is not quite sure. */
  protected byItself(o: One, dt: number): boolean {
    this.looks(o);
    o.wait -= dt;
    if (!o.plan && o.look?.done) {
      const { off } = LEVELS[this.cfg.difficulty];
      const r = (): number => this.rng() + this.rng() - 1;
      const putt = o.club === 'putter';
      const b = o.look.best!;
      o.plan = { turn: b.turn + r() * off * (putt ? 0.05 : 0.075), power: clamp(b.power * (1 + r() * off * (putt ? 0.16 : 0.12)), 0.012, 1.1), bend: r() * off * 0.3, club: o.club, back: false };
      o.turn = o.plan.turn;
    }
    if (!o.plan) return false;
    const k = smooth((0.62 - o.wait) / 0.55);
    o.power = o.plan.power * k;
    o.p = -this.far(o.plan.power, o.club) * k;
    if (o.wait > 0) return false;
    this.starts(o, o.plan);
    o.plan = null;
    return true;
  }
  /** How far back the club goes for so much power. */
  private far(power: number, club: Club): number { return club === 'putter' ? 0.12 + 0.5 * power : club === 'wedge' ? 0.3 + 0.55 * clamp(power, 0, 1) : 0.34 + 0.66 * clamp(power, 0, 1); }

  // ---- the stroke

  /** The swing and the ball go on. True when it lies still since now. */
  protected live(o: One, dt: number): boolean {
    if (o.swing) {
      const s = o.swing;
      const was = s.t;
      s.t += dt;
      const putt = s.go.club === 'putter';
      const down = putt ? DOWN.putt : DOWN.swing;
      const top = -s.from;
      if (s.t < down) o.p = -top * (1 - (s.t / down) ** 1.9);
      else o.p = (putt ? top * 1.1 : clamp(0.3 + top * 0.75, 0, 1)) * (1 - Math.exp(-(s.t - down) * (putt ? 7 : 6.5)));
      if (was < down && s.t >= down) this.strikes(o, s.go);
      if (s.t > down + 1.4 && !o.shot) o.swing = null;
    }
    const s = o.shot;
    if (!s || s.done) return false;
    o.since += dt;
    const n = Math.max(1, Math.ceil(dt / 0.006));
    for (let i = 0; i < n && !s.done; i++) step(this.course, s, dt / n, this.wind, (h, k) => this.noise(o, h, k));
    if (s.done === null) return false;
    const h = o.hits;
    if (h) this.moved(o.slot, h.go.club, s.done === 'still' ? this.course.lie(s.x, s.z) : s.done, {
      part: this.more().round + 1, more: { power: h.go.power, need: h.need, bend: h.go.bend, wind: Math.hypot(this.wind.x, this.wind.z), before: h.before, after: s.done === 'cup' ? 0 : far(s, this.course.pin) },
    });
    return true;
  }
  private strikes(o: One, go: Go): void {
    const lie = this.lie(o);
    o.hits = { go, need: o.need, before: far(o.at, this.course.pin) };
    o.shot = hit(this.course, o.at, go.club, go.turn, go.power, go.bend, go.back);
    o.strokes++;
    o.since = 0;
    const person = this.human(o.slot);
    const name = go.club === 'putter' ? 'putt' : lie === 'bunker' ? 'sand' : go.club === 'wedge' ? 'chip' : 'drive';
    this.tell({ type: 'fx', name, pos: v3(o.at.x, this.course.high(o.at.x, o.at.z) + 0.05, o.at.z), data: { slot: o.slot, k: (0.5 + go.power * 0.6) * (person ? 1 : 0.5), hit: true } });
    if (!person) return;
    const near = Math.abs(go.power / o.need - 1);
    const nice = near < 0.06 && Math.abs(go.bend) < 0.2;
    this.tell({
      type: 'hit', slot: o.slot, quality: nice ? 'perfect' : near < 0.2 ? 'good' : 'weak', hard: false, pos: v3(o.at.x, this.course.high(o.at.x, o.at.z) + 0.4, o.at.z),
      label: go.power > WILD ? 'Too hard!' : go.club !== 'putter' && Math.abs(go.bend) > 0.25 ? (go.bend > 0 ? 'Slice' : 'Hook') : nice ? 'Nice!' : '',
    });
  }
  private noise(o: One, h: Heard, k: number): void {
    const s = o.shot!;
    const person = this.human(o.slot);
    this.tell({ type: 'fx', name: h, pos: v3(s.x, h === 'splash' ? -1.4 : s.y, s.z), data: { slot: o.slot, k: k * (person ? 1 : 0.4), hit: false } });
    if (h === 'cup') this.tell({ type: 'buzz', slot: o.slot, kind: 'strike' });
    else if (h === 'splash') this.tell({ type: 'buzz', slot: o.slot, kind: 'splash' });
    else if (h === 'flag') this.tell({ type: 'buzz', slot: o.slot, kind: 'ten' });
  }

  // ---- what is seen of it

  protected wins(o: One): boolean { return o.points === Math.max(...this.ones.map((q) => q.points)); }
  protected get order(): number[] { return [...this.ones].sort((a, b) => b.points - a.points || a.slot - b.slot).map((o) => o.slot); }
  protected abstract more(): Pick<GolfView, 'way' | 'round' | 'rounds' | 'who' | 'left'>;
  protected abstract has(o: One): boolean;

  /** What there is to touch on the phones, and what they say. */
  private touches(): Pick<GameView, 'pads' | 'hows'> {
    const [pads, hows] = [new Map<number, Pad>(), new Map<number, readonly [string, string]>()];
    for (const o of this.ones) {
      if (!this.human(o.slot) || this.phase === 'over') continue;
      if (!this.aims(o) || o.swing) { hows.set(o.slot, ['Look at the screen.', 'Lihat layarnya.']); continue; }
      const club = CLUB[o.club].name;
      pads.set(o.slot, { drag: 'turn', buttons: [{ id: 'swing', text: ['Hold to swing', 'Tahan & ayun'], hold: true, main: true }, { id: 'club', text: [`Club: ${club}`, `Stik: ${club}`] }] });
      hows.set(o.slot, o.thumb.holds('swing') ? ['Swing back until the bar is at the line. Then swing through, quickly.', 'Ayun ke belakang sampai bar di garis. Lalu ayun ke depan dengan cepat.']
        : ['Slide to aim. Then point at the ball, hold the button, and swing.', 'Geser untuk membidik. Lalu arahkan ke bola, tahan tombolnya, dan ayun.']);
    }
    return { pads, hows };
  }
  get view(): GameView {
    const { phase, course } = this;
    const over = phase === 'over';
    const scene: GolfView = {
      ...this.more(), phase, since: this.since, course: this.id, wind: this.wind, order: over ? this.order : null,
      golfers: this.ones.map((o) => {
        const s = o.shot;
        return {
          slot: o.slot, person: this.human(o.slot), at: { x: short(o.at.x), z: short(o.at.z) }, from: { x: short(o.from.x), z: short(o.from.z) }, strokes: o.strokes, points: o.points, pts: o.pts, in: o.in, club: o.swing?.go.club ?? o.club, turn: o.swing?.go.turn ?? o.turn, power: o.power, need: o.need, most: o.most, back: o.back, p: o.p,
          lie: this.lie(o), left: far(o.at, course.pin), stand: o.stand && { ...o.stand, to: { ...o.stand.to } },
          ball: s && { x: short(s.x), y: short(s.y), z: short(s.z), flies: s.flies, done: s.done, t: s.t, bumps: s.bumps, vy: s.vy }, has: this.has(o), aims: this.aims(o) && !o.swing, mood: over ? (this.wins(o) ? 'glad' as const : 'sorry' as const) : null,
        };
      }),
    };
    const label = this.ones.map((o) => o.points).join(' \u00b7 ');
    const { who } = scene;
    return {
      phase, serveWaitSlot: who !== null && phase === 'aim' && this.human(who) ? who : null, atServeBoundary: true, paused: this.paused,
      players: this.ones.map((o) => ({ slot: o.slot, team: o.slot < 2 ? 0 : 1, pos: v3(o.at.x, course.high(o.at.x, o.at.z), o.at.z), swinging: 0, owner: o.slot === who && !over })),
      scoreLabel: label, hudScore: { games: null, points: ['', ''], serving: 0 }, resultLabel: label, winner: over ? 0 : null, ...(over ? { winners: this.ones.filter((o) => this.wins(o)).map((o) => o.slot) } : {}), totals: new Map(this.ones.map((o) => [o.slot, o.points])), ...this.touches(),
      ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
}
