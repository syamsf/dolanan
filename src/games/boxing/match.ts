import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import type { Pad } from '../../shared/protocol.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import type { Flick } from '../../core/stage/hand.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Puppet, type PuppetView } from '../../core/stage/puppet.ts';
import { v3, type Vec3 } from '../../core/vec.ts';
import { CLINCH, CLIPS, FALLS, LEAN, LEVELS, OPEN, PUNCHES, READ, ROUND, stops, type Cover, type Hand, type Punch } from './rules.ts';

/** `t`: s from when it lands. `blocked`: as it will be if nothing changes, for the picture. */
export interface PunchView { kind: Punch; hand: Hand; t: number; wind: number; blocked: boolean }
export interface BoxerView {
  slot: number; body: PuppetView; life: number; breath: number; lean: number; cover: Cover;
  punch: PunchView | null; /** s since they were hit */ hurt: number;
  /** s since they fell; `rises`: s since they began to get up */ down: number | null; rises: number | null;
  downs: number; /** how long they still stand open, s */ open: number;
}
export interface BoxView {
  phase: 'ready' | 'fight' | 'down' | 'rest' | 'over';
  since: number;
  round: number;
  rounds: number;
  left: number;
  /** The two go round each other: how far, rad. */
  angle: number;
  boxers: [BoxerView, BoxerView];
  /** Who hit last, or fell another one. */
  winner: 0 | 1 | null;
  best: 0 | 1;
  slow: number;
  /** One holds on to the other. */
  clinch: boolean;
}
interface Boxer {
  slot: number; body: Puppet; life: number; breath: number; lean: number; want: number; guard: boolean; cover: Cover;
  punch: (PunchView & { done: boolean; /** the move of the hand it was made with */ f: Flick | null }) | null; hurt: number; down: number | null; rises: number | null; downs: number; open: number; back: number;
  same: { kind: Punch | null; n: number }; hand: Hand; streak: number;
  /** Of the computer's: when it covers up another way, throws the next one, and how many more after that. */
  change: number; next: number; more: number;
}
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** What the button for the stomach is, as a move of the hand. */
const LOW: Flick = { way: 'down', x: 0, y: -1, power: 0.6, ageSec: 0 };

export class BoxMatch extends StageMatch {
  private phase: BoxView['phase'] = 'ready';
  private since = 0;
  private round = 1;
  private left: number = ROUND.sec;
  private best: 0 | 1 = 0;
  private won: 0 | 1 = 0;
  private slowFor = 0;
  private counted = 0;
  private turned = 0;
  /** Since one holds on to the other, s, and who; and how long until each may again. */
  private clinch: { t: number; by: 0 | 1 } | null = null;
  private readonly again: [number, number] = [0, 0];
  private readonly thumbs = [new Thumb(), new Thumb()] as const;
  readonly two: [Boxer, Boxer];

  constructor(cfg: GameConfig) {
    super(cfg);
    const make = (i: 0 | 1): Boxer => ({
      slot: i ? 2 : 0, body: new Puppet(i ? 2 : 0, CLIPS).put(0, i ? -1.2 : 1.2, i ? Math.PI : 0), life: 100, breath: 100, lean: 0, want: 0, guard: false, cover: 'none', punch: null, hurt: 9, down: null, rises: null, downs: 0, open: 0, back: 0,
      same: { kind: null, n: 0 }, hand: 'L', streak: 0, change: 1, next: 1 + i * 0.4, more: 0,
    });
    this.two = [make(0), make(1)];
  }

  private is(i: 0 | 1): boolean { return this.human(this.two[i].slot); }

  /** Leaning over and guarding go on until the hand says otherwise. */
  protected override hears(slot: number, i: PlayerInput): void {
    const b = this.two[slot ? 1 : 0];
    if (this.thumbs[slot ? 1 : 0].hears(i)) return;
    if (i.kind === 'hold') [b.want, b.guard] = [clamp(i.x, -1, 1), i.y > 0.5];
    // Upright, like a fist before the face, it guards; tilted to a side it leans over. While it swings it does neither.
    else if (i.kind === 'blade' && i.speed < 260) [b.want, b.guard] = [clamp((Math.abs(i.way.x) - 0.22) / 0.4, 0, 1) * Math.sign(i.way.x), i.way.y > 0.78 && Math.abs(i.way.x) < 0.3];
  }
  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    Object.assign(this.two[slot ? 1 : 0], { want: 0, guard: false });
  }

  // ---- punches

  /** Whether `kind` thrown now by `i` would be stopped. */
  private blocks(i: 0 | 1, kind: Punch): boolean {
    const [a, b] = [this.two[i], this.two[1 - i]!];
    if (b.open > 0) return false;
    if (this.is((1 - i) as 0 | 1)) return b.guard && kind !== 'body';
    return stops(b.cover, kind) || (a.same.kind === kind && a.same.n >= READ);
  }

  private hit(i: 0 | 1, kind: Punch, hand?: Hand, wind?: number, f: Flick | null = null): void {
    const a = this.two[i];
    if (a.punch && a.punch.t < 0.13) return f ? this.moved(a.slot, kind, 'soon', { part: this.round }, f) : undefined;
    const { cost, hit, seen } = PUNCHES[kind];
    const sec = wind ?? (this.is((1 - i) as 0 | 1) ? seen : hit);
    if (wind === undefined) {
      if (a.breath < cost) this.tell({ type: 'fx', name: 'note', data: { slot: a.slot, text: 'Out of breath' } });
      a.breath = Math.max(0, a.breath - cost);
    }
    a.hand = hand ?? (a.hand === 'L' ? 'R' : 'L');
    a.same = a.same.kind === kind ? { kind, n: a.same.n + 1 } : { kind, n: 1 };
    a.punch = { kind, hand: a.hand, t: -sec, wind: sec, blocked: this.blocks(i, kind), done: false, f };
    a.back = 0;
    a.body.swing(`${kind}${a.hand}`, sec);
    this.tell({ type: 'fx', name: wind === undefined ? 'swish' : 'warn' });
  }

  private lands(i: 0 | 1): void {
    const [a, b] = [this.two[i], this.two[1 - i]!];
    const p = a.punch!;
    const { kind } = p;
    const person = this.is((1 - i) as 0 | 1);
    const counter = b.open > 0;
    const [breath, lean] = [a.breath, b.lean];
    /** For the record: what came of it, and what whoever it came at did about it. */
    const told = (came: string, theirs: string, hurt = 0): void => {
      this.moved(a.slot, kind, came, { part: this.round, more: { hurt, breath, secs: p.wind } }, p.f);
      if (person) this.moved(b.slot, b.guard ? 'guard' : 'lean', theirs, { part: this.round, faced: kind, asked: p.hand === 'R' ? 'right' : 'left', more: { lean } });
    };
    const from = p.hand === 'R' ? -1 : 1; // to the one it comes at, the right hand is on their left
    // A hook comes round the side: only away from it helps.
    if (person && b.down === null && (kind === 'hook' ? b.lean * -from > LEAN : Math.abs(b.lean) > LEAN)) {
      told('past', 'good');
      a.open = OPEN;
      a.streak = 0;
      this.slowFor = 0.5;
      this.tell({ type: 'fx', name: 'past' }, { type: 'toast', text: 'Now hit back!', team: (1 - i) as 0 | 1, other: 'It went past' });
      return;
    }
    const blocked = !counter && this.blocks(i, kind);
    p.blocked = blocked;
    const tired = a.breath <= 1 && !(!this.is(i) && p.wind > 0.45);
    if (blocked) {
      told('blocked', 'good');
      b.breath = Math.max(0, b.breath - (person ? 12 : 7));
      if (person) b.life = Math.max(1, b.life - 1);
      a.streak = 0;
      this.tell({ type: 'fx', name: 'pad', data: { by: i, on: 1 - i, kind } });
      if (!person && a.same.n >= READ) this.tell({ type: 'fx', name: 'note', data: { slot: a.slot, text: 'They read you: mix your punches' } });
      if (b.breath <= 0) {
        Object.assign(b, { cover: 'open', change: 1.3, breath: 40, open: OPEN, guard: false });
        this.tell({ type: 'toast', text: 'Guard broken!', team: i });
      }
      this.buzz(b.slot, 'block');
      return;
    }
    a.streak++;
    const level = LEVELS[this.cfg.difficulty];
    const own = this.is(i) ? (person ? 1.6 : level.takes) : person ? level.hurts : 1.2;
    const hurt = PUNCHES[kind].hurt * own * (counter ? 1.7 : 1) * (tired ? 0.4 : 1) * (kind === 'hook' && b.cover === 'high' && !counter ? 0.75 : 1);
    told(counter ? 'counter' : 'hit', 'struck', hurt);
    b.life = Math.max(0, b.life - hurt);
    b.hurt = 0;
    b.streak = 0;
    if (b.punch && b.punch.t < -0.06 && (counter || kind !== 'straight')) {
      b.punch = null;
      b.body.drop();
    }
    if (!person && b.cover !== 'open' && a.streak % 2 === 0) b.change = Math.min(b.change, 0.14);
    this.tell({ type: 'hit', slot: a.slot, quality: counter ? 'perfect' : 'good', label: counter ? 'Counter!' : a.streak === 4 ? 'Combo!' : '', hard: counter, pos: this.mark((1 - i) as 0 | 1, kind) }, { type: 'fx', name: 'blow', data: { by: i, on: 1 - i, kind, hurt: Math.round(hurt), counter, hand: p.hand } });
    this.buzz(b.slot, 'struck');
    if (b.life <= 0) this.falls((1 - i) as 0 | 1);
  }
  private buzz(slot: number, kind: 'block' | 'struck'): void { this.tell({ type: 'buzz', slot, kind }); }

  /** About where a punch meets them. */
  private mark(i: 0 | 1, kind: Punch): Vec3 {
    const b = this.two[i].body;
    return v3(b.x + this.two[i].lean * 0.24 * Math.cos(b.turn), kind === 'body' ? 1.05 : 1.55, b.z);
  }

  private falls(i: 0 | 1): void {
    const [b, a] = [this.two[i], this.two[1 - i]!];
    if (b.down !== null) return;
    Object.assign(b, { down: 0, rises: null, downs: b.downs + 1, punch: null });
    a.punch = null;
    b.body.drop();
    this.best = (1 - i) as 0 | 1;
    this.go2('down');
    this.tell({ type: 'round' });
    this.counted = 0;
    this.slowFor = 0.8;
    this.tell({ type: 'fx', name: 'bell' }, { type: 'toast', text: 'Down!', team: this.best, big: true });
  }
  private go2(p: BoxView['phase']): void { this.phase = p; this.since = 0; }

  private over(to: 0 | 1, why: string): void {
    this.won = this.best = to;
    this.go2('over');
    this.tell({ type: 'round' }); // before the point: nobody wins one here with each punch
    this.tell({ type: 'fx', name: 'bell' }, { type: 'toast', text: why, team: to, big: true }, { type: 'point', team: to }, { type: 'match', team: to });
  }

  // ---- time goes on

  protected go(real: number): void {
    // A moment that matters is seen slowly, by everybody.
    const dt = real * (this.slowFor > 0 ? 0.4 : 1);
    this.slowFor = Math.max(0, this.slowFor - real * 1.2);
    this.since += dt;
    this.turned += this.phase === 'fight' ? dt : 0;
    for (const b of this.two) {
      b.hurt += dt;
      b.back += dt;
      b.open = Math.max(0, b.open - dt);
      if (b.down !== null) b.down += dt;
      if (b.rises !== null) b.rises += dt;
      b.breath = Math.min(100, b.breath + dt * (b.guard ? 9 : b.back > 0.25 ? 32 : 6));
      b.lean += (b.want - b.lean) * (1 - Math.exp(-16 * dt));
    }
    if (this.phase === 'ready') { if (this.since > ROUND.ready) this.begin(); } else if (this.phase === 'down') this.count();
    else if (this.phase === 'rest') { if (this.since > ROUND.rest) this.anew(); } else if (this.phase === 'fight') this.fight(dt);
    this.stand(dt);
  }

  private begin(): void {
    this.go2('fight');
    this.tell({ type: 'fx', name: 'bell' }, { type: 'toast', text: `Round ${this.round}` });
    for (const b of this.two) { b.next = 0.8 + this.rng() * 0.6; this.flick(b.slot); }
  }
  private anew(): void {
    this.round++;
    this.left = ROUND.sec;
    for (const b of this.two) Object.assign(b, { life: Math.min(100, b.life + 22), breath: 100, punch: null });
    this.go2('ready');
  }

  private count(): void {
    const loser = this.two[1 - this.best]!;
    const out = loser.downs >= FALLS;
    const most = out ? ROUND.count : 6;
    const n = Math.floor((this.since - 0.9) / ROUND.beat);
    if (n > this.counted && this.counted < most) {
      this.counted = n;
      this.tell({ type: 'toast', text: String(n), team: this.best }, { type: 'fx', name: 'tick' });
    }
    if (this.since < 0.9 + most * ROUND.beat + 0.5) return;
    if (out) return this.over(this.best, 'Knockout!');
    if (loser.rises === null) Object.assign(loser, { rises: 0, life: 48, breath: 100 });
    if (loser.rises! < ROUND.rise) return;
    Object.assign(loser, { down: null, rises: null });
    this.go2('ready');
    this.since = 0.5;
  }

  private fight(dt: number): void {
    this.left -= dt;
    for (const i of [0, 1] as const) {
      this.again[i] = Math.max(0, this.again[i] - dt);
      const press = this.thumbs[i].press();
      if (press === 'clinch') this.holds(i);
      else if (press === 'body' && !this.clinch && this.two[i].hurt > 0.2) this.hit(i, 'body', undefined, undefined, LOW);
    }
    if (this.clinch && this.left > 0) return this.held(dt);
    if (this.left <= 0) {
      this.clinch = null;
      this.tell({ type: 'fx', name: 'bell' });
      const [a, b] = this.two;
      if (this.round >= this.cfg.length) return this.over(a.life - b.life + (b.downs - a.downs) * 60 >= 0 ? 0 : 1, 'On points');
      this.go2('rest');
      this.tell({ type: 'round' });
      for (const k of this.two) { k.punch = null; k.body.drop(); }
      this.tell({ type: 'toast', text: 'End of the round' });
      return;
    }
    for (const i of [0, 1] as const) {
      const a = this.two[i];
      if (this.is(i)) {
        a.cover = a.guard && !a.punch ? 'high' : 'none';
        const f = a.hurt > 0.2 ? this.flick(a.slot) : null;
        const [kind, by] = f ? punchOf(f) : [];
        if (kind) this.hit(i, kind, by, undefined, f);
      } else this.thinks(i, dt);
      const p = a.punch;
      if (!p) continue;
      p.t += dt;
      if (!p.done && p.t >= 0) {
        p.done = true;
        this.lands(i);
        if ((this.phase as string) !== 'fight') return;
      }
      if (p.t > 0.32 && a.punch === p) {
        a.punch = null;
        if (a.more > 0 && a.open <= 0 && !this.is(i)) { a.more--; this.throws(i, 0.4); }
      }
    }
  }

  /** Arms around the other one: nobody can punch, and both get their breath back. */
  private holds(i: 0 | 1): void {
    const a = this.two[i];
    if (this.clinch || this.again[i] > 0 || a.open > 0) return this.moved(a.slot, 'clinch', 'soon', { part: this.round });
    this.clinch = { t: 0, by: i };
    this.again[i] = CLINCH.again;
    for (const k of this.two) { k.punch = null; k.more = 0; k.body.drop(); }
    this.moved(a.slot, 'clinch', 'good', { part: this.round, more: { breath: a.breath } });
    this.tell({ type: 'fx', name: 'pad', data: { by: i, on: 1 - i, kind: 'body' } }, { type: 'toast', text: 'Clinch!', team: i });
    this.buzz(a.slot, 'block');
  }
  private held(dt: number): void {
    const c = this.clinch!;
    c.t += dt;
    for (const i of [0, 1] as const) {
      const k = this.two[i];
      this.flick(k.slot);
      k.cover = 'none';
      k.breath = Math.min(100, k.breath + (dt / CLINCH.sec) * (i === c.by ? CLINCH.own : CLINCH.theirs));
    }
    if (c.t < CLINCH.sec) return;
    this.clinch = null;
    for (const k of this.two) k.next = 0.7 + this.rng() * 0.5;
    this.tell({ type: 'toast', text: 'Break!' });
  }

  private thinks(i: 0 | 1, dt: number): void {
    const a = this.two[i];
    const level = LEVELS[this.cfg.difficulty];
    if (a.open > 0) a.cover = 'open';
    if ((a.change -= dt) <= 0) {
      const u = this.rng();
      a.cover = u < 0.1 ? 'open' : a.cover === 'high' ? (u < 0.78 ? 'low' : 'high') : u < 0.78 ? 'high' : 'low';
      a.change = a.cover === 'open' ? 0.5 + this.rng() * 0.3 : (0.9 + this.rng() * 1.1) * level.cover;
    }
    if (a.punch || a.open > 0 || a.hurt < 0.4 || (a.next -= dt) > 0) return;
    this.throws(i, level.wind - (this.round - 1) * 0.04);
    a.more = this.rng() < level.twice + this.round * 0.05 ? 1 : 0;
    a.next = (0.75 + this.rng() * 0.9) * level.pause;
  }
  private throws(i: 0 | 1, wind: number): void {
    const u = this.rng();
    const kind: Punch = u < 0.36 ? 'straight' : u < 0.64 ? 'hook' : u < 0.82 ? 'body' : 'upper';
    this.hit(i, kind, this.rng() < 0.5 ? 'L' : 'R', wind + (kind === 'upper' ? 0.12 : 0));
  }

  /** The two go round each other; a place in the line between them. */
  private get angle(): number { return Math.sin(this.turned * 0.23) * 0.5; }
  private stand(dt: number): void {
    const [c, s] = [Math.cos(this.angle), Math.sin(this.angle)];
    const fights = this.phase === 'fight' || this.phase === 'ready';
    this.two.forEach((k, i) => {
      const z = i ? -1 : 1;
      const p = k.punch;
      const far = this.clinch ? 0.3 : this.phase === 'rest' ? 1.7 : this.phase === 'ready' && this.since < 0.5 ? 0.95 : 0.65 - (p && p.t > -0.1 && p.t < 0.2 ? 0.1 : 0) + (k.hurt < 0.35 ? 0.16 : 0);
      k.body.turn = this.angle + (i ? Math.PI : 0);
      if (k.down === null) k.body.go(z * far * s, z * far * c, fights ? 0.22 : null);
      k.body.feel(this.phase !== 'over' ? null : this.won === i ? 'glad' : k.down === null ? 'sorry' : null);
      k.body.step(dt);
    });
  }

  /** What there is to touch on the phones, and what they say. */
  private touches(): Pick<GameView, 'pads' | 'hows'> {
    const [pads, hows] = [new Map<number, Pad>(), new Map<number, readonly [string, string]>()];
    if (this.phase !== 'fight') return { pads, hows };
    for (const i of [0, 1] as const) {
      if (!this.is(i)) continue;
      const { slot, breath } = this.two[i];
      pads.set(slot, { buttons: [{ id: 'body', text: ['Stomach', 'Perut'], ...(breath >= 35 || this.again[i] > 0 ? { main: true as const } : {}) }, { id: 'clinch', text: this.again[i] > 0 ? ['Clinch: wait', 'Rangkul: tunggu'] : ['Clinch', 'Rangkul'], ...(breath < 35 && this.again[i] === 0 ? { main: true as const } : {}) }] });
      hows.set(slot, breath < 25 ? ['Out of breath! Your punches are weak. Clinch, or wait a moment.', 'Kehabisan napas! Pukulanmu lemah. Rangkul, atau tunggu sebentar.']
        : ['Push: jab. Push downwards, or press: stomach. Sideways: hook. Up: uppercut. Tilt to dodge.', 'Dorong: jab. Dorong ke bawah, atau tekan: perut. Samping: hook. Naik: uppercut. Miringkan: hindar.']);
    }
    return { pads, hows };
  }

  get view(): GameView {
    const { phase, round, left, two } = this;
    const winner = phase === 'over' ? this.won : null;
    const boxers = two.map(({ slot, body, life, breath, lean, cover, punch: p, hurt, down, rises, downs, open }): BoxerView => ({
      slot, body: body.view(), life, breath, lean, cover, punch: p && { kind: p.kind, hand: p.hand, t: p.t, wind: p.wind, blocked: p.blocked }, hurt, down, rises, downs, open,
    })) as [BoxerView, BoxerView];
    const scene: BoxView = { phase, since: this.since, round, rounds: this.cfg.length, left, angle: this.angle, boxers, winner, best: this.best, slow: this.slowFor, clinch: this.clinch !== null };
    const score = `${two[1].downs}\u2013${two[0].downs}`;
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase === 'ready' || phase === 'rest', paused: this.paused,
      players: two.map((k, i) => ({ slot: k.slot, team: i as 0 | 1, pos: v3(k.body.x, 0, k.body.z), swinging: 0, owner: false })),
      scoreLabel: `Round ${round}`, hudScore: { games: null, points: [String(two[1].downs), String(two[0].downs)], serving: 0 }, resultLabel: score, winner, ball: null, contact: null, landing: null, threat: null, scene, ...this.touches(),
    };
  }
}

/** A push whose tip comes down so far meanwhile, deg, is meant for the stomach: that is how people hit there, and not with a swing down. Of 49 pushes ten did, and the rest hardly (2027-01-01). */
const LOW_PUSH = 9;
/** To the left is the right hand's hook, as it comes round from the right. */
export function punchOf(f: Flick): [Punch, Hand?] {
  if (f.push) return [(f.dip ?? 0) >= LOW_PUSH ? 'body' : 'straight'];
  if (f.way === 'left') return ['hook', 'R'];
  if (f.way === 'right') return ['hook', 'L'];
  return [f.way === 'up' ? 'upper' : 'body'];
}
