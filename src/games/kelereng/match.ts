import type { ArrowPhone, GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Reach } from '../../core/reach.ts';
import { CAST } from '../../core/render/person/cast.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { clicked } from '../../core/stage/pick.ts';
import { v3 } from '../../core/vec.ts';
import type { Pad } from '../../shared/protocol.ts';
import { ASKEW, EACH, HAND, K, KEYS, LEVELS, REACH, SIGN_WORDS, SLOW, STRAIGHT, SUIT_AT, SWAY, TAIL, TIMES, type Lay, WAIT, WALK } from './rules.ts';
import { laysFor, near, RowGame, suitOrder, turnTo, way, type Ev, type Marble } from './row.ts';

export type MarbleView = Pick<Marble, 'x' | 'y' | 'z' | 'vx' | 'vz' | 'gone' | 'won' | 'safe'>;
/** What there is to say, and of whom. `n`: how many marbles, or the round. */
export interface News { no: number; is: 'first' | 'again' | 'thrice' | 'row' | 'head' | 'rest' | 'steal' | 'out' | 'safe' | 'hunt' | 'round' | 'turn' | 'missed'; by: number; whose: number | null; n: number }
export interface KelerengView {
  phase: 'suit' | 'show' | 'aim' | 'swing' | 'roll' | 'over';
  since: number;
  round: number;
  rounds: number;
  turn: number;
  people: boolean[];
  /** who plays by keyboard */
  keys: readonly number[];
  /** Who has picked a sign; and which, once all have: until then nobody is to know. */
  picked: boolean[];
  signs: number[] | null;
  order: number[];
  /** Whether the one whose turn it is throws from the line, and where their marble is. */
  throws: boolean;
  from: { x: number; z: number };
  hunt: boolean;
  /** How the row lies, and the stones about it. */
  lay: Lay;
  /** How much of the way of a throw is shown, 0..1; 1: also where it lands. */
  shown: number;
  /** Nothing is left of the row but the head. */
  last: boolean;
  /** They may hit players, and there is somebody to take something from. */
  prey: boolean;
  /** The way they aim, rad, and how hard, 0..1, null while nobody pulls; how far the arm is back; and from when they are at their marble, s. */
  aim: number;
  power: number | null;
  drawn: number;
  ready: number;
  /** Where the one who throws or flicks stands, and looks to. */
  stand: { x: number; z: number; turn: number };
  /** This shot came from the line. */
  tossed: boolean;
  /** What this shot has won so far. */
  got: number;
  men: { x: number; z: number; /** for how long they have been sorry, s; null when they are not */ sad: number | null }[];
  /** Of the row, by place; and everyone's own. */
  row: MarbleView[];
  own: MarbleView[];
  hands: number[];
  points: number[];
  out: boolean[];
  slow: boolean;
  news: News | null;
  best: number[] | null;
}

/** What one person's hand does. `fresh`: the keys for a pull went down and have not been used yet. */
interface Hand { /** they have pressed a key */ keys: boolean; x: number; lean: number; stepped: number; pull: boolean; fresh: boolean; held: number }
/** `at`, `aim`: for which marble and which way that is. */
type Stand = KelerengView['stand'] & { at: { x: number; z: number }; aim: number };
const hand = (): Hand => ({ keys: false, x: 0, lean: 0, stepped: 0, pull: false, fresh: false, held: 0 });
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const short = (x: number): number => Math.round(x * 1e3) / 1e3 + 0; // + 0: never -0
const SLOTS = [0, 1, 2, 3] as const;
/** How old that is, s. */
const SEEN = 0.05;
/** From being at one's marble until one is ready to shoot, and the longest way there, s. */
const SETTLES = 0.36;
const LATEST = 4;
/** So near do two people not want to walk past each other, m. */
const ROOM = 1.7;
/** ... and so much room has whoever shoots. */
const APART = 0.9;
/** ... and so wide is a person with their arms. */
const WIDE = 0.5;
/** So far turned, degrees, and then at 0: that was no hand. */
const ANEW = 0.5;
/** News is there for so long, s, and at least so long when there is more. */
const SHOWN = { long: 1.9, least: 1 } as const;
const SIGNS: readonly { id: string; text: readonly [string, string] }[] = [{ id: 'card:0', text: ['Elephant', 'Gajah'] }, { id: 'card:1', text: ['Person', 'Orang'] }, { id: 'card:2', text: ['Ant', 'Semut'] }];
const HOWS = {
  suit: ['Suit! Elephant beats person, person beats ant, ant beats elephant.', 'Suit! Gajah mengalahkan orang, orang mengalahkan semut, semut mengalahkan gajah.'],
  picked: ['Look at the screen: who throws first?', 'Lihat ke layar: siapa yang lempar duluan?'],
  throw: ['Finger on the dot. Turn the phone to aim, slide down for a longer throw, lift to let go.', 'Jari di titik. Putar HP untuk membidik, geser ke bawah supaya lebih jauh, angkat untuk melempar.'],
  flick: ['Finger on the dot. Turn the phone to aim, slide down to shoot harder, lift to shoot.', 'Jari di titik. Putar HP untuk membidik, geser ke bawah supaya lebih keras, angkat untuk menembak.'],
  wait: ['Wait for your turn.', 'Tunggu giliranmu.'],
  out: ['You were hit: back in the next round.', 'Kamu kena tembak: main lagi di ronde berikutnya.'],
} as const;

/** So much does the aim turn when the hand has turned so far, degrees to rad: finely at first, and further for somebody far to the side. */
export const aimed = (yaw: number): number => (Math.sign(yaw) * (HAND.fine * Math.abs(yaw) + HAND.more * Math.max(0, Math.abs(yaw) - HAND.wide)) * Math.PI) / 180;
/** How hard a pull of the string is, 0..1. */
export const hardness = (pull: number): number => clamp((pull - HAND.least) / (1 - HAND.least), 0, 1);

/** Where to go next on the way from one side of the row to the other, without walking over it. */
export function round(x: number, z: number, tx: number, tz: number, l: Lay = STRAIGHT): [x: number, z: number] {
  // As the row sees it: its head at its usual place, and the rest straight behind that.
  const [c, s] = [Math.cos(l.turn), Math.sin(l.turn)];
  const into = (px: number, pz: number): [number, number] => [(px - l.x) * c + (pz - l.z) * s, K.head - (px - l.x) * s + (pz - l.z) * c];
  const [gx, gz] = along(...into(x, z), ...into(tx, tz));
  return [l.x + gx * c - (gz - K.head) * s, l.z + gx * s + (gz - K.head) * c];
}
function along(x: number, z: number, tx: number, tz: number): [x: number, z: number] {
  const [a, b] = [K.head + 0.55, TAIL - 0.5];
  if (x * tx >= 0 || Math.abs(x - tx) < 0.05) return [tx, tz];
  const at = z + ((tz - z) * -x) / (tx - x);
  if (at > a - 0.1 || at < b + 0.1) return [tx, tz];
  const end = Math.abs(z - a) + Math.abs(tz - a) < Math.abs(z - b) + Math.abs(tz - b) ? a : b;
  const there = Math.abs(z - end) < 0.25 || (end === a ? z > a : z < b);
  const past = end === a ? 1 : -1;
  return there ? [tx * 0.2, end + 0.05 * past] : [x, end + 0.1 * past];
}

export class KelerengMatch extends StageMatch {
  private phase: KelerengView['phase'] = 'suit';
  private since = 0;
  game: RowGame;
  private readonly picks: (number | null)[] = [null, null, null, null];
  private readonly men = SLOTS.map((s) => ({ ...SUIT_AT(s), sad: TIMES.sad as number }));
  private readonly hands = SLOTS.map(hand);
  /** Where they aim, rad; where that was as a pull with a phone began, how the phone was turned then and is now, degrees, how far it is, and when it was heard of last. */
  private aim = 0;
  private string: { aim: number; yaw: number; now: number; pull: number; at: number } | null = null;
  /** For how long the keys for the power are held, s. */
  private charge: number | null = null;
  /** For how long a throw is held back, s. */
  private holds = 0;
  private plan: { turn: number; power: number } | null = null;
  private drawn = 0;
  private ready = 0;
  private stand: Stand | null = null;
  private shot: { turn: number; power: number; tossed: boolean; phone: ArrowPhone | null; from: { x: number; z: number } } | null = null;
  private got = 0;
  /** What came of the shot, for the record. */
  private came: { how: 'row' | 'head' | 'steal' | null; place: number | null; n: number } = { how: null, place: null, n: 0 };
  private slowFor = 0;
  private readonly queue: News[] = [];
  private news: News | null = null;
  private newsFor = 0;
  private no = 0;

  /** `cfg.length`: how many rounds. */
  constructor(cfg: GameConfig) {
    super(cfg);
    this.game = new RowGame(cfg.length);
  }

  /** At another screen one sees one's own aim as late as it is known (blend.ts), and not with the rest. */
  private readonly far = new Set<number>();
  override setReach(slot: number, r: Reach): void { super.setReach(slot, r); if (r.waits) this.far.add(slot); else this.far.delete(slot); }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    this.hands[slot] = hand();
    if (this.game.turn !== slot) return;
    this.string = this.plan = null;
    this.charge = null;
    if (this.phase === 'aim') this.ready = Math.max(this.ready, this.since + SETTLES); // whoever takes over draws back first
  }
  /** What was pulled as the match stopped is put back: nobody let go of it on purpose. */
  override setPaused(p: boolean): void {
    if (p) this.letDown();
    super.setPaused(p);
  }
  private letDown(): void {
    this.string = null;
    this.charge = null;
    for (const h of this.hands) h.fresh = false;
  }

  // ---- what the hands do

  private get there(): boolean { return this.since >= this.ready; }
  private aims(slot: number): boolean { return this.phase === 'aim' && this.game.turn === slot && this.human(slot); }

  protected override hears(slot: number, i: PlayerInput): void {
    const h = this.hands[slot]!;
    if (i.kind === 'keys') {
      if (i.pull && !h.pull) h.fresh = true;
      Object.assign(h, { x: i.x, pull: i.pull, keys: true });
    } else if (i.kind === 'hold') h.lean = Math.sign(i.x);
    else if (i.kind === 'draw') this.draws(slot, i.pull, i.yaw);
    else if (i.kind === 'loose') this.looses(slot, i.pull, i.yaw, i.phone ?? null);
    else if (this.phase === 'suit' && this.picks[slot] === null) {
      const card = clicked(i, SIGNS.length);
      if (card !== null) this.pick(slot, card);
    }
  }
  /** A finger holds the string. What it did before its player was ready goes for nothing. */
  private draws(slot: number, pull: number | null, yaw: number): void {
    if (!this.aims(slot) || (!this.string && !this.there)) return;
    if (pull === null) return this.letDown();
    // After a break in what the phone says the hand counts from 0 again: then it is a pull of its own, from the aim there is.
    if (this.string && yaw === 0 && Math.abs(this.string.now) > ANEW) this.string = null;
    this.string ??= { aim: this.aim, yaw, now: yaw, pull, at: this.clock };
    const s = this.string;
    Object.assign(s, { pull, now: yaw, at: this.clock });
    this.turns(s.aim + aimed(yaw - s.yaw));
  }
  private looses(slot: number, pull: number, yaw: number, phone: ArrowPhone | null): void {
    const s = this.string;
    if (!s || !this.aims(slot)) return;
    // Where it was to and fro as the finger lifted, and not as the news of that came.
    const w = this.swing(this.far.has(slot) ? SEEN : this.late(slot, { way: 'up', x: 0, y: 0, power: 0, ageSec: phone?.ageSec ?? 0 }));
    this.string = null;
    this.turns(s.aim + aimed(yaw - s.yaw));
    // Put back: the aim stays where it is, for the next pull to go on from.
    if (pull >= HAND.least) this.shoot(this.aim + w.side, clamp(hardness(pull) + w.on, 0, 1), phone);
  }
  /** A throw from the line goes about ahead. */
  private turns(to: number): void { this.aim = this.game.throws ? clamp(to, -HAND.most, HAND.most) : to; }
  private pick(slot: number, sign: number): void {
    this.picks[slot] = sign;
    this.moved(slot, 'suit', SIGN_WORDS[sign]!, { part: 1, more: { secs: this.since } });
    if (this.human(slot)) this.tell({ type: 'fx', name: 'tick' });
  }

  // ---- time goes on

  protected go(real: number): void {
    this.slowFor = Math.max(0, this.slowFor - real);
    const dt = real * (this.slowFor > 0 ? SLOW : 1);
    const was = this.since;
    this.since += dt;
    for (const m of this.men) m.sad += dt;
    this.says(real);
    if (this.phase === 'suit') this.suit();
    else if (this.phase === 'show') this.show(was);
    else if (this.phase === 'aim') { if (this.human(this.game.turn)) this.byHand(dt); else this.byItself(dt); } else if (this.phase === 'swing') { if (this.since >= TIMES.let) this.leaves(); } else if (this.phase === 'roll') this.rolls(dt);
    else if (was < TIMES.over && this.since >= TIMES.over) this.tell({ type: 'match', team: 0 });
    this.walk(dt);
    // Whoever has to go round the row, or round somebody, takes a little longer.
    if (this.phase !== 'aim' || this.string || this.charge !== null || this.since < this.ready - SETTLES || this.since > LATEST) return;
    const [m, to] = [this.men[this.game.turn]!, this.stands()];
    if (Math.hypot(to.x - m.x, to.z - m.z) > 0.2) this.ready = this.since + SETTLES;
  }

  private suit(): void {
    for (const s of SLOTS) {
      if (this.picks[s] !== null) { this.flick(s); continue; }
      const f = this.human(s) ? this.flick(s) : null;
      // By keys only: people shake their phone at the suit. Left, the middle and right, as they stand on the screen.
      if (f && this.hands[s]!.keys && this.since > 0.3) this.pick(s, f.way === 'left' ? 0 : f.way === 'right' ? 2 : 1);
      else if (this.human(s) ? this.since > TIMES.suit : this.since > 0.5) this.pick(s, Math.floor(this.rng() * SIGNS.length));
    }
    if (this.picks.includes(null)) return;
    this.phase = 'show';
    this.since = 0;
  }
  private show(was: number): void {
    const { since } = this;
    const passed = (at: number): boolean => was < at && since >= at;
    for (const k of [1, 2]) if (passed(k * TIMES.beat)) this.tell({ type: 'fx', name: 'beat' });
    if (passed(TIMES.signs)) {
      this.game = new RowGame(this.cfg.length, SLOTS.length, suitOrder(this.picks as number[], this.rng), laysFor(this.cfg.length, this.rng));
      this.tell({ type: 'fx', name: 'signs', data: { all: [...this.picks] } });
    }
    if (passed(TIMES.order)) {
      this.tell({ type: 'fx', name: 'order', data: { all: [...this.game.order] } });
      this.add('first', this.game.order[0]!);
    }
    if (since > TIMES.show) this.begin(true);
  }

  /** What one can aim at from where one's marble lies: the first of the row, and the players who may be hit. */
  private targets(): number[] {
    const g = this.game;
    const head = g.row()[0];
    return [...(head ? [head] : []), ...g.prey()].map((m) => turnTo(m.x - g.from.x, m.z - g.from.z));
  }
  private askew(by: number): number { return (this.rng() < 0.5 ? -1 : 1) * by * (0.6 + 0.4 * this.rng()); }
  private begin(next: boolean): void {
    const g = this.game;
    const slot = g.turn;
    this.phase = 'aim';
    this.since = 0;
    this.aim = (g.throws ? this.targets()[0] ?? 0 : this.targets()[0] ?? turnTo(-g.from.x, -g.from.z)) + this.askew(g.throws ? ASKEW.throw : ASKEW.flick);
    Object.assign(this, { string: null, charge: null, plan: null, drawn: 0, got: 0, stand: null, shot: null, holds: 0, came: { how: null, place: null, n: 0 } });
    this.hands[slot]!.fresh = false;
    this.flick(slot);
    const [m, to] = [this.men[slot]!, this.stands()];
    this.ready = Math.hypot(to.x - m.x, to.z - m.z) / WALK + SETTLES;
    if (next && this.human(slot)) this.tell({ type: 'fx', name: 'turn' }, { type: 'buzz', slot, kind: 'item' });
  }

  private byHand(dt: number): void {
    const g = this.game;
    const h = this.hands[g.turn]!;
    this.flick(g.turn); // the keys that aim say that they went down, too
    if (this.string && this.clock - this.string.at > HAND.lost) this.string = null;
    h.held = h.x ? h.held + dt : 0;
    if (h.x) this.turns(this.aim + h.x * dt * (h.held < KEYS.after ? KEYS.slow : g.throws ? KEYS.throw : KEYS.flick));
    if (g.throws) { if (h.lean) g.move(h.lean * dt * KEYS.step); } else if (h.lean && h.lean !== h.stepped) this.step2(h.lean);
    h.stepped = h.lean;
    if (this.charge !== null) {
      if (h.pull) this.charge += dt;
      else return this.shoot(this.aim + this.sway, this.power!, null);
    } else if (h.fresh && h.pull && this.there) this.charge = 0;
    if (!h.pull) h.fresh = false;
    const p = this.power;
    this.holds = p === null ? 0 : this.holds + dt;
    this.drawn = p === null ? this.drawn * Math.exp(-8 * dt) : this.drawn + (0.25 + 0.75 * p - this.drawn) * Math.min(1, dt * 12);
  }
  /** To the next one to aim at on that side, and a little beside it. */
  private step2(side: number): void {
    const d = this.targets().map((t) => near(t, this.aim)).filter((x) => x * side > 0.03).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    if (d === undefined) return;
    this.aim += d + this.askew(ASKEW.next);
    this.tell({ type: 'fx', name: 'tick' });
  }
  /** An arm that holds a throw back is never still: so much stronger, and so much to the side, rad, `ago` s before now. */
  private swing(ago = 0): { on: number; side: number } {
    const t = this.holds - ago;
    if (!this.game.throws || !this.string && this.charge === null || t <= 0) return { on: 0, side: 0 };
    const k = SWAY.level[this.cfg.difficulty] * Math.min(1, t / SWAY.grows) * (1 + SWAY.more * Math.max(0, t - SWAY.tires));
    return { on: (k * SWAY.on * Math.sin((2 * Math.PI * t) / SWAY.sec[0])) / (K.far - K.near), side: k * SWAY.side * Math.sin((2 * Math.PI * t) / SWAY.sec[1] + 0.9) };
  }
  /** How hard it would be now; null while nobody pulls. With keys it goes up and down. */
  private get power(): number | null {
    if (this.string) return this.string.pull >= HAND.least ? clamp(hardness(this.string.pull) + this.swing().on, 0, 1) : null;
    if (this.charge === null) return null;
    const k = (this.charge / (this.game.throws ? KEYS.throwSweep : KEYS.flickSweep)) % 2;
    return clamp(k < 1 ? k : 2 - k, 0.02, 1);
  }
  /** A held arm is never quite still; a phone says so itself. */
  private get sway(): number { return this.string ? this.swing().side : this.charge === null ? 0 : (this.game.throws ? KEYS.throwSway : KEYS.flickSway) * Math.sin(this.clock * 2.1); }

  private byItself(dt: number): void {
    const g = this.game;
    this.plan ??= g.think(LEVELS[this.cfg.difficulty] * EACH[g.turn]!, this.rng);
    const t = this.since - this.ready;
    if (t <= 0) return;
    this.aim += near(this.plan.turn, this.aim) * Math.min(1, dt * 6);
    this.drawn = smooth(t / 0.6) * (0.3 + 0.7 * this.plan.power);
    if (t > 0.8) this.shoot(this.plan.turn, this.plan.power, null);
  }

  private shoot(turn: number, power: number, phone: ArrowPhone | null): void {
    const g = this.game;
    this.aim = turn;
    this.shot = { turn, power, tossed: g.throws, phone, from: { ...g.from } };
    this.string = null;
    this.charge = null;
    this.since = 0;
    if (!this.shot.tossed) return this.leaves();
    this.drawn = Math.max(this.drawn, 0.35);
    this.phase = 'swing';
    this.tell({ type: 'fx', name: 'swish', data: { k: 0.6 + power * 0.6 } });
  }
  private leaves(): void {
    const s = this.shot!;
    this.game.shoot(s.turn, s.power);
    this.phase = 'roll';
    this.since = 0;
    if (!s.tossed) this.tell({ type: 'fx', name: 'flick', pos: v3(s.from.x, 0.03, s.from.z), data: { k: 0.5 + s.power * 0.6 } });
    this.tell({ type: 'buzz', slot: this.game.turn, kind: 'arrow' });
  }

  private rolls(dt: number): void {
    const g = this.game;
    g.step(dt);
    for (const e of g.events.splice(0)) this.heard(e);
  }
  private heard(e: Ev): void {
    const fx = (name: string, at: { x: number; z: number } | null, data: object): void => this.tell({ type: 'fx', name, ...(at ? { pos: v3(at.x, 0.03, at.z) } : {}), data });
    if (e.is === 'hit') fx('click', e, { k: clamp(e.k / 3.6, 0.15, 1.2) });
    else if (e.is === 'stone') fx('stone', e, { k: clamp(e.k, 0.2, 1) });
    else if (e.is === 'land') fx('land', e, { k: e.k });
    else if (e.is === 'head') {
      this.came = { how: 'head', place: 0, n: 0 };
      fx('head', this.game.lay, { over: e.over });
      this.add(e.over ? 'thrice' : 'again', e.by);
    } else if (e.is === 'row') {
      this.won(e.n, e.n > 3 ? 0.4 : 0.15);
      this.came = { how: 'row', place: e.place, n: this.came.n + e.n };
      fx('row', e, { by: e.by, n: e.n, own: this.human(e.by) });
      if (this.human(e.by)) this.tell({ type: 'buzz', slot: e.by, kind: 'pins' });
      if (e.place === 0 || e.n > 2) this.add(e.place === 0 ? 'head' : 'row', e.by, e.n);
    } else if (e.is === 'steal') {
      this.won(e.n, 0.5);
      this.came = { how: 'steal', place: this.came.place, n: this.came.n + e.n };
      this.men[e.whose]!.sad = 0;
      fx('steal', e, { by: e.by, n: e.n, whose: e.whose });
      this.add(e.n ? 'steal' : 'out', e.by, e.n, e.whose);
      this.moved(e.whose, 'out', 'hit', { part: this.game.round, more: { by: e.by, pts: e.n } });
      this.tell({ type: 'buzz', slot: e.by, kind: 'strike' }, { type: 'buzz', slot: e.whose, kind: 'struck' });
    } else if (e.is === 'rest') {
      this.won(e.n, 0);
      this.came.n += e.n;
      fx('rest', null, { by: e.by, n: e.n });
      this.add('rest', e.by, e.n);
    } else if (e.is === 'safe') {
      fx('safe', this.game.shooters[e.who]!, {});
      if (this.human(e.who)) this.add('safe', e.who, e.n);
    } else if (e.is === 'hunt') this.add('hunt', this.game.turn);
    else if (e.is === 'shot') { if (e.missed && this.human(e.by)) this.add('missed', e.by); this.keeps(e.by, e.missed); } else if (e.is === 'round') {
      fx('bell', null, {});
      this.tell({ type: 'round' });
      this.add('round', this.game.turn, e.n);
    } else if (e.is === 'over') {
      this.phase = 'over';
      this.since = 0;
      this.tell({ type: 'round' });
    } else this.begin(!e.again);
  }
  private won(n: number, slow: number): void { this.got += n; this.slowFor = slow; }
  /** For the record: how it was thrown, and what came of it. */
  private keeps(slot: number, missed: boolean): void {
    const s = this.shot!;
    const { how, place, n } = this.came;
    this.moved(slot, s.tossed ? 'throw' : 'flick', how ?? (missed ? 'missed' : 'none'), {
      part: this.game.round, strength: s.power, ...(s.phone ? { age: s.phone.ageSec } : {}),
      more: { place, pts: n, turn: (s.turn * 180) / Math.PI, x: s.from.x, z: s.from.z, ...(s.phone ? { shake: s.phone.shake, jerk: s.phone.jerk, secs: s.phone.sec } : {}) },
    });
  }

  // ---- what is said

  private add(is: News['is'], by: number, n = 0, whose: number | null = null): void { this.queue.push({ no: ++this.no, is, by, whose, n }); }
  private says(dt: number): void {
    this.newsFor -= dt;
    if (this.queue.length ? this.newsFor > SHOWN.long - SHOWN.least : this.newsFor > 0) return;
    this.news = this.queue.shift() ?? null;
    this.newsFor = this.news ? SHOWN.long : 0;
  }

  // ---- who stands where

  /** Where the one whose turn it is stands to throw, or gets down: the marble lies before the right hand. They step round with the aim only when it has gone far from where they face. */
  private stands(): Stand {
    const g = this.game;
    const [was, t, d] = [this.stand, this.aim, way(this.aim)];
    const tall = CAST[g.turn]!.tall;
    const at = this.shot?.from ?? g.from;
    const turn = Math.atan2(-d.x, -d.z);
    if (g.throws || this.shot?.tossed) return (this.stand = { x: at.x - d.x * 0.1 - 0.2 * tall, z: K.line + 0.1, turn, at, aim: t });
    if (was && Math.hypot(was.at.x - at.x, was.at.z - at.z) < 0.02 && Math.abs(near(t, was.aim)) < 0.2) return was;
    return (this.stand = { x: at.x + (d.z * REACH.x + d.x * REACH.z) * tall, z: at.z + (-d.x * REACH.x + d.z * REACH.z) * tall, turn, at, aim: t });
  }
  /** Where one waits: out of the way of whoever shoots, should their marble lie there. */
  private waits(i: number): [x: number, z: number] {
    const [x, z] = WAIT[i]!;
    const s = this.stand;
    if (!s) return [x, z];
    const [dx, dz] = [x - s.x, z - s.z];
    const d = Math.hypot(dx, dz);
    return d >= APART ? [x, z] : d < 1e-6 ? [x + APART, z] : [x + (dx / d) * (APART - d), z + (dz / d) * (APART - d)];
  }
  private walk(dt: number): void {
    const { phase, game: g } = this;
    if (phase === 'suit' || phase === 'show' || phase === 'over') return;
    this.men.forEach((m, i) => {
      const acts = i === g.turn;
      if (acts ? phase !== 'aim' : m.sad < TIMES.sad) return;
      const [x, z] = acts ? [this.stands().x, this.stands().z] : this.waits(i);
      const [gx, gz] = !acts || Math.hypot(x - m.x, z - m.z) > 1 ? round(m.x, m.z, x, z, g.lay) : [x, z];
      const d = Math.hypot(gx - m.x, gz - m.z);
      if (d < 1e-4) return;
      const k = Math.min(1, (Math.min(WALK, d * 7) * dt) / d);
      m.x += (gx - m.x) * k;
      m.z += (gz - m.z) * k;
      // Nobody walks through somebody else: each goes round on the side where there is more room.
      const [ux, uz] = [(gx - m.x) / d, (gz - m.z) / d];
      for (const o of this.men) {
        const [ox, oz] = [o.x - m.x, o.z - m.z];
        const off = Math.hypot(ox, oz);
        if (o !== m && off < WIDE && off > 1e-6) {
          m.x -= (ox / off) * Math.min(WIDE - off, WALK * dt);
          m.z -= (oz / off) * Math.min(WIDE - off, WALK * dt);
        }
        if (o === m || off > ROOM || d < 0.35 || ox * ux + oz * uz < 0) continue;
        const side = ux * oz - uz * ox > 0.02 ? -1 : 1;
        const by = side * WALK * dt * (1 - off / ROOM);
        m.x -= uz * by;
        m.z += ux * by;
      }
    });
  }

  // ---- what is seen of it

  /** What each phone says, and what there is to touch on it; the one whose turn it is has the string. */
  private phones(): Pick<GameView, 'pads' | 'hows' | 'pulls'> {
    const g = this.game;
    const [pads, hows] = [new Map<number, Pad>(), new Map<number, readonly [string, string]>()];
    const { phase } = this;
    for (const s of SLOTS) {
      if (!this.human(s) || phase === 'over') continue;
      const mine = phase === 'aim' && g.turn === s;
      hows.set(s, phase === 'suit' ? (this.picks[s] === null ? HOWS.suit : HOWS.picked) : phase === 'show' ? HOWS.picked : mine ? (g.throws ? HOWS.throw : HOWS.flick) : g.out[s] ? HOWS.out : HOWS.wait);
      if (phase === 'suit' && this.picks[s] === null) pads.set(s, { buttons: SIGNS });
    }
    return { pads, hows, ...(phase === 'aim' && this.human(g.turn) ? { pulls: g.turn } : {}) };
  }

  get view(): GameView {
    const { phase, since, game: g } = this;
    const over = phase === 'over';
    const begun = phase !== 'suit' && phase !== 'show';
    const points = SLOTS.map((s) => g.points(s));
    const best = g.order.slice().sort((a, b) => points[b]! - points[a]!);
    const seen = ({ x, y, z, vx, vz, gone, won, safe }: Marble): MarbleView => ({ x: short(x), y: short(y), z: short(z), vx: short(vx), vz: short(vz), gone, won, safe });
    const stand = begun && !over ? this.stands() : { x: 0, z: 0, turn: 0 };
    const at = this.shot?.from ?? g.from;
    const scene: KelerengView = {
      phase, since, round: g.round, rounds: this.cfg.length, turn: g.turn, people: SLOTS.map((s) => this.human(s)), keys: this.cfg.keys ?? [],
      picked: this.picks.map((p) => p !== null), signs: phase === 'suit' ? null : (this.picks as number[]).slice(), order: [...g.order],
      throws: g.throws, from: { x: short(at.x), z: short(at.z) }, hunt: g.hunt, lay: { x: short(g.lay.x), z: short(g.lay.z), turn: short(g.lay.turn), stones: g.lay.stones.map((s) => ({ x: short(s.x), z: short(s.z), r: short(s.r) })) },
      shown: g.round > 1 && g.round === this.cfg.length && this.cfg.difficulty !== 'easy' ? SWAY.last : 1, last: g.row().length === 1, prey: phase === 'aim' && g.prey().length > 0,
      aim: this.aim + this.sway, power: this.power, drawn: this.drawn, ready: this.ready, stand: { x: short(stand.x), z: short(stand.z), turn: stand.turn }, tossed: this.shot?.tossed ?? false, got: this.got,
      men: this.men.map((m) => ({ x: short(m.x), z: short(m.z), sad: m.sad < TIMES.sad ? m.sad : null })),
      row: g.marbles.map(seen), own: g.shooters.map(seen), hands: SLOTS.map((s) => g.hand(s)), points, out: [...g.out], slow: this.slowFor > 0, news: this.news, best: over ? best : null,
    };
    const label = points.join(' \u00b7 ');
    const most = Math.max(...points);
    const done = over && since >= TIMES.over;
    return {
      phase, serveWaitSlot: phase === 'aim' && this.there && this.human(g.turn) ? g.turn : null, atServeBoundary: true, paused: this.paused,
      players: SLOTS.map((s) => ({ slot: s, team: s < 2 ? 0 as const : 1 as const, pos: v3(this.men[s]!.x, 0, this.men[s]!.z), swinging: 0, owner: begun && !over && s === g.turn })),
      scoreLabel: label, hudScore: { games: null, points: ['', ''], serving: 0 }, resultLabel: label, ...this.phones(),
      winner: done ? 0 : null, ...(done ? { winners: SLOTS.filter((s) => points[s] === most) } : {}), totals: new Map(SLOTS.map((s) => [s, points[s]!])),
      ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
}
