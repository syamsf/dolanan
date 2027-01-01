import type { Pad } from '../../shared/protocol.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import type { Flick } from '../../core/stage/hand.ts';
import type { CueWord } from '../../core/stage/ring.ts';
import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import { clicked, PICK_HOW, picks, PICKING } from '../../core/stage/pick.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Puppet, type PuppetView } from '../../core/stage/puppet.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { Bowl, IDLE, type Ev, type In, type Top } from './bowl.ts';
import type { Word } from '../../core/words.ts';
import { ALL_CHARMS, bowl, CLIPS, EACH, G, GAPS, HOMES, KINDS, KIND, CHARMS, LEVELS, SLOW, TIMES, type Charm, type Kind } from './rules.ts';

export type TopView = Pick<Top, 'slot' | 'kind' | 'wound' | 'thrown' | 'x' | 'z' | 'vx' | 'vz' | 'spin' | 'crack' | 'fury' | 'out' | 'how' | 'dash' | 'fast' | 'tx' | 'tz' | 'pts'> & { ride: boolean; /** who put it out */ by: number | null };
export interface GasingView {
  phase: 'top' | 'charm' | 'play' | 'point' | 'over';
  since: number;
  round: number;
  rounds: number;
  /** Time in the bowl, s. */
  t: number;
  people: boolean[];
  tops: TopView[];
  orbs: { x: number; z: number; kind: 'spin' | 'fury'; t: number }[];
  bodies: PuppetView[];
  points: number[];
  charms: Charm[][];
  /** What each may choose from, and what they are at; null once they have. */
  offers: ((Kind | Charm)[] | null)[];
  at: number[];
  rings: { slot: number; at: Vec3; in: number; way: 'up' | 'down'; word: CueWord }[];
  /** How many rounds are over, and who was left in the last one, or -1. */
  played: number;
  last: number;
  /** What whoever plays alone should do now. */
  tip: TipWord | null;
  /** A great moment, more slowly. */
  slow: boolean;
  /** Everyone, the best first, once it is over. */
  order: number[] | null;
}

export type TipWord = Extract<Word, 'tipGoal' | 'tipCrack' | 'tipSlow' | 'tipReady' | 'tipFoe' | 'tipGapNear'>;
/** What one person's hand does. `along`: which way its tip went last, rad. */
interface Hand { x: number; y: number; keys: boolean; thumb: Thumb; /** where the thumb was on its way round, rad */ round: number | null; along: number | null; at: { x: number; y: number } | null; turn: number; /** the move it threw the top with */ threw: Flick | null }
const hand = (): Hand => ({ x: 0, y: 0, keys: false, thumb: new Thumb(), round: null, along: null, at: null, turn: 0, threw: null });
/** A press is a move too: as late as any other. */
const BUTTON: Flick = { way: 'down', x: 0, y: -1, power: 1, ageSec: 0 };
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const turned = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const short = (x: number): number => Math.round(x * 1e4) / 1e4 + 0; // + 0: never -0
const SLOTS = [0, 1, 2, 3] as const;
const HOWS = {
  wind: ['Draw circles with your thumb, or with the whole phone, to wind the string.', 'Buat lingkaran dengan jempol, atau dengan HP-nya, untuk melilit tali.'],
  throw: ['Press Throw, or swing down, when the ring is green. The nearer, the longer it spins.', 'Tekan Lempar, atau ayun ke bawah, saat lingkaran hijau. Makin pas, makin lama berputar.'],
  fight: ['Steer with your thumb. Lunge into the others: a hit hurts less while you lunge.', 'Arahkan dengan jempol. Seruduk yang lain: benturan lebih ringan saat kamu menyeruduk.'],
  weak: ['Nearly broken! Keep away from the others.', 'Hampir pecah! Jauhi yang lain.'],
  special: ['Your special is ready: press it near the others!', 'Jurusmu siap: tekan di dekat yang lain!'],
  wait: ['Look at the screen.', 'Lihat ke layar.'],
} as const;
const SPECIALS: Readonly<Record<Kind, string>> = { heavy: 'Earthquake!', wide: 'Whirlwind!', light: 'Lightning!' };

export class GasingMatch extends StageMatch {
  private phase: GasingView['phase'] = 'top';
  private since = 0;
  private round = 0;
  private slowFor = 0;
  readonly points = [0, 0, 0, 0];
  private readonly kinds: Kind[] = ['wide', 'heavy', 'light', 'wide'];
  private readonly charms: Charm[][] = [[], [], [], []];
  private offers: GasingView['offers'] = [null, null, null, null];
  private readonly at = [1, 1, 1, 1];
  private readonly hands = SLOTS.map(hand);
  private last = -1;
  private tip: TipWord | null = null;
  private tipFor = 0;
  /** Whose special move is ready: they were told. */
  private readonly full = new Set<number>();
  /** Who took a card with the mouse. */
  private readonly took = new Set<number>();
  game: Bowl;
  readonly bodies = SLOTS.map((s) => { const [x, z] = HOMES[s]!; return new Puppet(s, CLIPS).put(x, z, Math.atan2(x, z)); });

  /** `cfg.length`: how many rounds. */
  constructor(cfg: GameConfig) {
    super(cfg);
    this.game = this.fresh();
    this.offer(() => [...KINDS]);
  }
  private fresh(): Bowl { return new Bowl(this.kinds, this.charms, SLOTS.map((s) => LEVELS[this.cfg.difficulty] + EACH[s]!), this.rng); }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    this.hands[slot] = hand();
  }

  // ---- what the hands do

  protected override hears(slot: number, i: PlayerInput): void {
    const card = this.offers[slot] ? clicked(i, 3) : null;
    if (card !== null) { this.at[slot] = card; this.took.add(slot); }
    const h = this.hands[slot]!;
    if (card === null && h.thumb.hears(i)) {
      if (i.kind === 'pad') this.winds(h);
      return;
    }
    if (i.kind === 'keys') Object.assign(h, { x: i.x, y: -i.y, keys: true });
    if (i.kind !== 'blade') return;
    const now = { x: Math.atan2(i.way.x, -i.way.z), y: Math.asin(clamp(i.way.y, -1, 1)) };
    // Round and round: only what goes on turning the same way.
    const [dx, dy] = [turned(h.at?.x ?? now.x, now.x), now.y - (h.at?.y ?? now.y)];
    h.at ??= now;
    if (Math.hypot(dx, dy) > 0.02) {
      const along = Math.atan2(dy, dx);
      const more = h.along === null ? 0 : turned(h.along, along);
      if (Math.abs(more) < 1.4) h.turn += more;
      h.along = along;
      h.at = now;
    }
  }
  /** A thumb that goes round winds as well as the whole phone does. */
  private winds(h: Hand): void {
    const { x, y } = h.thumb;
    if (Math.hypot(x, y) < 0.3) { h.round = null; return; }
    const at = Math.atan2(y, x);
    if (h.round !== null) h.turn += turned(h.round, at);
    h.round = at;
  }
  /** Where they lean. */
  private leans(h: Hand): { x: number; y: number } { return h.x || h.y ? { x: h.x, y: h.y } : { x: h.thumb.x, y: -h.thumb.y }; }
  private does(slot: number): In {
    const h = this.hands[slot]!;
    const p = this.game.all[slot]!;
    const f = this.flick(slot);
    const { turn } = h;
    const press = h.thumb.press();
    h.turn = 0;
    if (this.game.t < G.wind) return { ...IDLE, turn, tap: f && h.keys ? 1 : 0 };
    if (p.thrown === null) {
      const throws = f !== null && (f.push === true || f.way === 'down' || !h.keys);
      if (throws) h.threw = f;
      return { ...IDLE, throws: throws ? this.late(slot, f) : press === 'throw' ? this.late(slot, BUTTON) : null };
    }
    const lean = this.leans(h);
    const steers = h.x !== 0 || h.y !== 0;
    if (press === 'special' && p.fury >= 100) return { ...IDLE, ...lean, power: true };
    if (press === 'lunge') {
      this.moved(slot, 'lunge', p.rest > 0 ? 'soon' : 'good', { part: this.round + 1, more: { spin: p.spin } });
      return { ...IDLE, ...lean, dash: 'here' };
    }
    if (!f || (steers && !f.push)) return { ...IDLE, ...lean }; // an arrow key also says that it went down
    if (p.fury >= 100 && (f.push || f.way !== 'left' && f.way !== 'right')) return { ...IDLE, ...lean, power: true };
    this.moved(slot, 'lunge', p.rest > 0 ? 'soon' : 'good', { part: this.round + 1, more: { spin: p.spin } }, f);
    return { ...IDLE, ...lean, dash: f.push ? 'here' : { x: f.x, y: -f.y } };
  }

  // ---- time goes on

  protected go(real: number): void {
    this.slowFor = Math.max(0, this.slowFor - real);
    const dt = real * (this.slowFor > 0 ? SLOW : 1);
    this.since += dt;
    if (this.phase === 'top' || this.phase === 'charm') this.picks();
    else if (this.phase === 'play') this.play(dt);
    else if (this.phase === 'point' && this.since > TIMES.point) this.after();
    this.moves(dt);
  }

  private offer(of: (slot: number) => (Kind | Charm)[]): void {
    this.offers = SLOTS.map((s) => of(s));
    this.at.fill(1);
    this.took.clear();
    this.since = 0;
    for (const s of SLOTS) { this.flick(s); if (!this.human(s)) this.at[s] = Math.floor(this.rng() * 3); }
  }
  private picks(): void {
    for (const s of SLOTS) {
      const own = this.offers[s];
      if (!own) continue;
      let done = this.since > 0.6;
      if (this.human(s)) {
        const did = picks(this.at, s, own.length, this.flick(s), this.since);
        if (did === 'moved') this.tell({ type: 'fx', name: 'tick' });
        done = did === 'taken' || this.took.has(s);
      }
      if (!done) continue;
      const one = own[this.at[s]!]!;
      this.moved(s, this.phase === 'top' ? 'top' : 'charm', one, { part: this.round + 1, more: { secs: this.since } });
      if (this.phase === 'top') this.kinds[s] = one as Kind;
      else this.charms[s]!.push(one as Charm);
      this.offers[s] = null;
      if (this.human(s)) this.tell({ type: 'fx', name: 'got' });
    }
    if (this.offers.some((o) => o)) return;
    // The first round is played without charms: there is enough to learn.
    if (this.phase === 'top' && this.cfg.length > 1) this.begin();
    else if (this.phase === 'top') this.deal();
    else this.begin();
  }
  private deal(): void {
    this.phase = 'charm';
    this.game = this.fresh();
    this.last = -1;
    this.offer((s) => {
      const left = ALL_CHARMS.filter((c) => !this.charms[s]!.includes(c));
      return Array.from({ length: 3 }, () => left.splice(Math.floor(this.rng() * left.length), 1)[0]!);
    });
  }
  private begin(): void {
    this.phase = 'play';
    this.since = 0;
    this.game = this.fresh();
    for (const s of SLOTS) { this.flick(s); Object.assign(this.hands[s]!, { turn: 0, round: null }); this.hands[s]!.thumb.forget(); }
    this.tell({ type: 'fx', name: 'whistle' }, { type: 'toast', text: 'Wind it up!' });
  }

  private play(dt: number): void {
    const g = this.game;
    const wound = g.t >= G.wind;
    g.step(dt, SLOTS.map((s) => (this.human(s) ? this.does(s) : null)));
    this.tips(dt);
    if (!wound && g.t >= G.wind) this.tell({ type: 'toast', text: 'Throw!' });
    for (const e of g.events.splice(0)) this.heard(e);
    for (const p of g.all) {
      const full = this.special(p);
      if (full && !this.full.has(p.slot)) this.tell({ type: 'buzz', slot: p.slot, kind: 'full' });
      if (full) this.full.add(p.slot);
      else this.full.delete(p.slot);
    }
    if (!g.over) return;
    for (const p of g.all) this.points[p.slot]! += p.pts;
    this.phase = 'point';
    this.tip = null;
    this.since = 0;
    this.round++;
    this.tell({ type: 'round' });
  }
  /** For the record: how it was thrown, what special move was used, and how each went out. */
  private keeps(e: Ev): void {
    const p = this.game.all[e.slot]!;
    const part = this.round + 1;
    if (e.name === 'throw') {
      const by = this.human(e.slot) && e.late != null ? this.hands[e.slot]!.threw : null;
      this.moved(e.slot, 'throw', e.late == null ? 'none' : p.well > 0.75 ? 'perfect' : p.well > 0.3 ? 'good' : 'weak', { part, asked: 'down', ...(e.late == null ? {} : { late: e.late }), more: { wound: p.wound, well: p.well } }, by);
    } else if (e.name === 'special') this.moved(e.slot, 'special', p.kind, { part });
    else if (e.name === 'finish') this.moved(e.slot, 'last', p.kind, { part, more: { pts: p.pts } });
    else if (e.name === 'out' || e.name === 'burst' || e.name === 'stop') this.moved(e.slot, 'out', e.name === 'out' ? 'gap' : e.name, { part, more: { by: e.by, crack: p.crack, spin: p.spin, secs: this.game.t, pts: p.pts } });
  }
  /** What matters most for the only person there is; it stays for a while, so that it can be read. */
  private tips(dt: number): void {
    const people = SLOTS.filter((s) => this.human(s));
    const p = people.length === 1 ? this.game.all[people[0]!]! : null;
    this.tipFor -= dt;
    if (!p || !this.game.spins(p)) { this.tip = null; return; }
    const r = Math.hypot(p.x, p.z);
    const a = Math.atan2(p.z, p.x);
    const nearGap = r > G.r * 0.66 && p.vx * p.x + p.vz * p.z > 0 && GAPS.some((q) => Math.abs(turned(a, q)) < G.gap * 1.5);
    const foe = this.game.all.some((o) => o !== p && this.game.spins(o) && o.crack > 62);
    const now: TipWord | null = nearGap ? 'tipGapNear' : this.game.t < p.thrown! + 5 ? 'tipGoal' : p.crack > 60 ? 'tipCrack' : this.special(p) ? 'tipReady' : p.spin < 0.35 ? 'tipSlow' : foe ? 'tipFoe' : null;
    if (now === this.tip || (this.tipFor > 0 && now !== 'tipGapNear')) return;
    this.tip = now;
    this.tipFor = now === null ? 0 : 1.6;
  }
  private heard(e: Ev): void {
    const at = v3(e.x ?? 0, bowl(Math.hypot(e.x ?? 0, e.z ?? 0)) + 0.16, e.z ?? 0);
    this.keeps(e);
    const person = this.human(e.slot) || (e.by != null && this.human(e.by));
    this.tell({ type: 'fx', name: e.name, pos: at, data: { slot: e.slot, k: e.k ?? 1, by: e.by ?? null, pts: e.pts ?? 0, kind: e.kind ?? '', loud: person ? 1 : 0.45 } });
    const buzz = (slot: number | null | undefined, kind: 'cut' | 'struck' | 'strike' | 'splash' | 'arrow'): void => { if (slot != null) this.tell({ type: 'buzz', slot, kind }); };
    const say = (text: string): void => this.tell({ type: 'toast', text });
    if (e.name === 'throw' && this.human(e.slot)) this.tell({ type: 'hit', slot: e.slot, quality: e.k! > 0.75 ? 'perfect' : e.k! > 0.3 ? 'good' : 'weak', label: `${e.k! > 0.75 ? 'Perfect' : (e.late ?? 1) < 0 ? 'Early' : 'Late'}: ${Math.round(this.game.all[e.slot]!.spin * 100)}% spin`, hard: false, pos: at });
    else if (e.name === 'clash' && e.k! > 1.2) { buzz(e.slot, 'struck'); buzz(e.by, 'struck'); } else if (e.name === 'orb') buzz(e.slot, 'arrow');
    else if (e.name === 'special') { say(SPECIALS[e.kind as Kind]); this.slowFor = 0.2; buzz(e.slot, 'strike'); } else if (e.name === 'finish') { this.last = e.slot; say('Last one spinning!'); buzz(e.slot, 'strike'); } else if (e.name === 'out' || e.name === 'burst') {
      say(e.name === 'burst' ? (this.human(e.slot) ? 'Broken by too many hits!' : 'Burst!') : e.by == null ? 'Out!' : e.pts === 3 ? 'Knocked out, off the rail!' : 'Knocked out!');
      // Only for whoever it is about, and not for the last one: that looked as if the picture stood still.
      if (person && this.game.all.filter((p) => p.out === null).length > 1) this.slowFor = 0.3;
      buzz(e.slot, 'splash');
      buzz(e.by, 'cut');
    }
  }
  private after(): void {
    if (this.round < this.cfg.length) return this.deal();
    this.phase = 'over';
    this.since = 0;
    this.tell({ type: 'match', team: 0 });
  }

  private get order(): number[] { return [...SLOTS].sort((a, b) => this.points[b]! - this.points[a]! || a - b); }
  private wins(slot: number): boolean { return this.points[slot] === Math.max(...this.points); }
  private moves(dt: number): void {
    const { game: g, order } = this;
    const over = this.phase === 'over';
    for (const b of this.bodies) {
      const p = g.all[b.slot]!;
      const place = order.indexOf(b.slot);
      const waits = p.thrown === null;
      const [hx, hz] = HOMES[b.slot]!;
      if (over) b.go([0, -1.05, 1.05, 2.1][place]!, [2.9, 2.6, 2.6, 2.3][place]!);
      else if (Math.hypot(b.x - hx, b.z - hz) > 3) b.put(hx, hz, Math.atan2(hx, hz));
      else b.go(hx, hz);
      const want = over ? Math.PI : Math.atan2(hx - (waits ? 0 : p.x * 0.5), hz - (waits ? 0 : p.z * 0.5));
      b.turn += turned(b.turn, want) * Math.min(1, dt * 6);
      b.feel(over ? (this.wins(b.slot) ? 'glad' : place === 3 ? 'sorry' : null) : this.last === b.slot ? 'glad' : p.out !== null ? 'sorry' : null);
      if (this.phase === 'play' && waits && g.t >= G.wind) b.expect('throw', Math.max(0.12, 0.6 - (g.t - G.wind)));
      else if (this.phase === 'play' && p.thrown !== null && g.t - p.thrown < dt * 1.5) b.swing('throw', 0.05);
      b.step(dt);
    }
  }

  // ---- what is seen of it

  private rings(): GasingView['rings'] {
    const g = this.game;
    if (this.phase !== 'play' || g.t < G.wind) return [];
    const ready = g.all.filter((p) => this.human(p.slot) && this.special(p)).map((p) => ({ slot: p.slot, at: v3(p.x, bowl(Math.hypot(p.x, p.z)) + 0.62, p.z), in: 0, way: 'up' as const, word: 'cueSpecial' as const }));
    const off = g.off();
    const sec = off < 0 || off < 0.12 ? -off : G.beat - off;
    return [...ready, ...g.all.flatMap((p) => (this.human(p.slot) && p.thrown === null ? [{ slot: p.slot, at: v3(0, 0.35, -0.2), in: sec, way: 'down' as const, word: 'cueThrow' as const }] : []))];
  }
  private special(p: Top): boolean { return p.fury >= 100 && this.game.spins(p); }
  /** What each phone says, and what there is to touch on it: another thing at each moment. */
  private touches(): Pick<GameView, 'pads' | 'hows'> {
    const g = this.game;
    const [pads, hows] = [new Map<number, Pad>(), new Map<number, readonly [string, string]>()];
    for (const s of SLOTS) {
      if (!this.human(s)) continue;
      const p = g.all[s]!;
      const offer = this.offers[s];
      if (offer) {
        hows.set(s, PICK_HOW);
        pads.set(s, { buttons: offer.map((c, i) => { const { name, id } = c in KIND ? KIND[c as Kind] : CHARMS[c as Charm]; return { id: `card:${i}`, text: [name, id] as const }; }) });
      } else if (this.phase !== 'play' || p.out !== null) hows.set(s, HOWS.wait);
      else if (g.t < G.wind) {
        hows.set(s, HOWS.wind);
        pads.set(s, { drag: 'stick' });
      } else if (p.thrown === null) {
        hows.set(s, HOWS.throw);
        pads.set(s, { buttons: [{ id: 'throw', text: ['Throw', 'Lempar'], main: true }] });
      } else {
        const full = this.special(p);
        const part = Math.floor(p.fury / 25) * 25;
        hows.set(s, full ? HOWS.special : p.crack > 60 ? HOWS.weak : HOWS.fight);
        pads.set(s, { drag: 'stick', buttons: [{ id: 'lunge', text: ['Lunge', 'Seruduk'], ...(full ? {} : { main: true as const }) }, { id: 'special', text: full ? ['SPECIAL!', 'JURUS!'] : [`Special ${part}%`, `Jurus ${part}%`], ...(full ? { main: true as const } : {}) }] });
      }
    }
    return { pads, hows };
  }

  get view(): GameView {
    const { phase, since, game: g } = this;
    const over = phase === 'over';
    const now = SLOTS.map((s) => this.points[s]! + (phase === 'play' ? g.all[s]!.pts : 0));
    const scene: GasingView = {
      phase, since, round: Math.min(this.round, this.cfg.length - 1), rounds: this.cfg.length, t: g.t, people: SLOTS.map((s) => this.human(s)),
      tops: g.all.map((p) => ({ slot: p.slot, kind: this.kinds[p.slot]!, wound: p.wound, thrown: p.thrown, x: short(p.x), z: short(p.z), vx: short(p.vx), vz: short(p.vz), spin: p.spin, crack: p.crack, fury: p.fury, out: p.out, how: p.how, dash: p.dash, fast: p.fast, tx: short(p.tx), tz: short(p.tz), pts: p.pts, ride: p.ride !== null, by: p.how === null ? null : p.ended })),
      orbs: g.orbs.map((o) => ({ ...o })), bodies: this.bodies.map((b) => b.view()), points: now, charms: this.charms.map((c) => [...c]),
      offers: this.offers.map((o) => o && [...o]), at: [...this.at], rings: this.rings(), slow: this.slowFor > 0, played: this.round, last: this.last, tip: this.tip, order: over ? this.order : null,
    };
    const label = now.join(' \u00b7 ');
    return {
      phase, serveWaitSlot: null, atServeBoundary: true, paused: this.paused,
      players: this.bodies.map((b) => ({ slot: b.slot, team: b.slot < 2 ? 0 : 1, pos: v3(b.x, 0, b.z), swinging: 0, owner: false })),
      scoreLabel: label, hudScore: { games: null, points: ['', ''], serving: 0 }, resultLabel: label, ...this.touches(), winner: over ? 0 : null, ...(over ? { winners: SLOTS.filter((s) => this.wins(s)) } : {}), totals: new Map(SLOTS.map((s) => [s, now[s]!])),
      ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
}
