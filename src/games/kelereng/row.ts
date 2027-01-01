import { K, ROUNDS, STRAIGHT, SUIT, TAIL, type Lay, type Stone } from './rules.ts';

/** `owner`: whose it is to shoot with, null for one of the row; `place`: in the row, 0 is the head; `gone`: not on the ground; `won`: by whom in this round, and `safe`: it is in their pocket; `y`: how high it is off the ground. */
export interface Marble { id: number; owner: number | null; place: number; r: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; gone: boolean; won: number | null; safe: boolean }

/** 0 looks along -z, + turns to the right. */
export const way = (turn: number): { x: number; z: number } => ({ x: Math.sin(turn), z: -Math.cos(turn) });
export const turnTo = (dx: number, dz: number): number => Math.atan2(dx, -dz);
/** From `b` to `a`, the short way round. */
export const near = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (x: number): number => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
/** The bumps of the ground: the same for everybody. */
const bump = (x: number, z: number): number => Math.sin(x * 10.8 + 1.3) * Math.cos(z * 9.2 + 0.7) + 0.5 * Math.sin((x + z) * 19 + 2);

/** How far from the hand a throw of this strength lands, m; and how strong it has to be for that. */
export const reach = (power: number): number => K.near + (K.far - K.near) * clamp(power, 0, 1);
export const strength = (far: number): number => (far - K.near) / (K.far - K.near);
function quick(far: number): number {
  const [c, t] = [Math.cos(K.steep), Math.tan(K.steep)];
  return Math.sqrt((K.g * far * far) / (2 * c * c * (K.hand - K.big + far * t)));
}
/** Where a throw is after `s` seconds, m: on, and up; and when it is down. */
export function flight(power: number, s: number): { on: number; up: number; done: number } {
  const far = reach(power);
  const v = quick(far);
  return { on: v * Math.cos(K.steep) * s, up: K.hand + v * Math.sin(K.steep) * s - (K.g * s * s) / 2, done: far / (v * Math.cos(K.steep)) };
}
const speedOf = (power: number): number => K.least + (K.most - K.least) * clamp(power, 0, 1);
/** How far a flick rolls if nothing is in the way, m; and how strong it has to be to get so far, with `left` m/s still to go there. */
export const rolls = (power: number): number => speedOf(power) ** 2 / (2 * K.slow);
export const flick = (far: number, left = 0): number => (Math.sqrt(left * left + 2 * K.slow * far) - K.least) / (K.most - K.least);

/** Where a place of the row is. */
export const placeAt = (l: Lay, k: number): { x: number; z: number } => ({ x: l.x + Math.sin(l.turn) * k * K.gap, z: l.z - Math.cos(l.turn) * k * K.gap });
/** How the rows of a match lie, one for each round. */
export function laysFor(rounds: number, rng: () => number): Lay[] {
  return Array.from({ length: rounds }, (_, i) => {
    const r = ROUNDS[Math.min(i, ROUNDS.length - 1)]!;
    const turn = (rng() < 0.5 ? -1 : 1) * (r.turn[0] + (r.turn[1] - r.turn[0]) * rng());
    // The head is to one side, and the row crosses the middle near its tail: whoever throws straight ahead as before wins little.
    const lay = { x: i ? -Math.sin(turn) * (K.n - 1) * K.gap * 0.75 : 0, z: K.head - r.off * (0.5 + 0.5 * rng()), turn: i ? turn : 0, stones: [] as Stone[] };
    for (let n = 0; n < 60 && lay.stones.length < r.stones; n++) {
      const s = { x: (rng() * 2 - 1) * 1.5, z: TAIL + 0.3 + rng() * (K.head + 1 - TAIL), r: 0.1 + rng() * 0.06 };
      const free = Array.from({ length: K.n }, (_, k) => placeAt(lay, k)).every((m) => Math.hypot(m.x - s.x, m.z - s.z) > s.r + K.big * 2 + K.r + 0.06) && lay.stones.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 0.6);
      if (free) lay.stones.push(s);
    }
    return lay;
  });
}

export const beats = (a: number, b: number): boolean => (a + 1) % SUIT.length === b;
/** Who throws first: whoever beats the most others; equal ones by chance. */
export function suitOrder(signs: readonly number[], rng: () => number): number[] {
  const all = signs.map((a, i) => ({ i, k: signs.filter((b) => beats(a, b)).length - signs.filter((b) => beats(b, a)).length + rng() * 0.5 }));
  return all.sort((a, b) => b.k - a.k).map((x) => x.i);
}

export type Ev =
  | { is: 'hit'; k: number; x: number; z: number }
  | { is: 'stone'; x: number; z: number; k: number }
  | { is: 'land'; x: number; z: number; k: number }
  /** The first throw met the head: it does not count. `over`: once too often, so the turn is over. */
  | { is: 'head'; by: number; over: boolean }
  /** So many of the row were won, from this place down to the tail. */
  | { is: 'row'; by: number; place: number; n: number; x: number; z: number }
  | { is: 'steal'; by: number; whose: number; n: number; x: number; z: number }
  /** The last one left takes what is still in the row. */
  | { is: 'rest'; by: number; n: number }
  | { is: 'safe'; who: number; n: number }
  | { is: 'hunt' }
  /** One more shot is over; `missed`: nothing came of it. */
  | { is: 'shot'; by: number; missed: boolean }
  | { is: 'turn'; who: number; again: boolean }
  | { is: 'round'; n: number }
  | { is: 'over' };

/** A row of marbles with a head, thrown at from far off; then shot at, and at each other, from where one's own marble lies. */
export class RowGame {
  readonly marbles: Marble[];
  readonly shooters: Marble[];
  /** In the pocket: nobody can take it. */
  readonly bag: number[];
  order: number[];
  turn: number;
  phase: 'aim' | 'roll' | 'over' = 'aim';
  round = 1;
  /** The row is empty: everybody has one last shot, at players only. */
  hunt = false;
  readonly events: Ev[] = [];
  /** Where along the line one throws from, m. */
  slide = 0;
  /** Hit in this round: out until the next one. */
  readonly out: boolean[];
  /** Has won something from the row in this round, and may hit players. */
  readonly armed: boolean[];
  /** Throws on the head so far in this turn, and shots in this round. */
  private tries = 0;
  private shots = 0;
  private moving = 0;
  /** About the shot that rolls: whose, whether it was thrown, the place in the row it met first, that it does not count, what it won, and whom it hit. */
  private by = 0;
  private thrown = false;
  private first: number | null = null;
  private nothing = false;
  private got = 0;
  private readonly hits = new Set<number>();
  /** Who had their last shot of the hunt. */
  private lasts: number[] = [];

  constructor(readonly rounds: number, readonly players = 4, order?: readonly number[], private readonly lays: readonly Lay[] = []) {
    const made = (id: number, owner: number | null, place: number, r: number): Marble => ({ id, owner, place, r, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gone: true, won: null, safe: false });
    this.marbles = Array.from({ length: K.n }, (_, i) => made(i, null, i, K.r));
    this.shooters = Array.from({ length: players }, (_, i) => made(100 + i, i, -1, K.big));
    this.bag = this.shooters.map(() => 0);
    this.out = this.shooters.map(() => false);
    this.armed = this.shooters.map(() => false);
    this.order = [...(order ?? this.shooters.keys())];
    this.turn = this.order[0]!;
    this.deal();
  }

  private deal(): void {
    Object.assign(this, { hunt: false, lasts: [], shots: 0, tries: 0 });
    for (const m of this.marbles) { m.won = null; m.safe = false; this.back(m); }
    for (const s of this.shooters) s.gone = true;
    this.out.fill(false);
    this.armed.fill(false);
  }
  /** How the row lies now. */
  get lay(): Lay { return this.lays[this.round - 1] ?? STRAIGHT; }
  /** A marble of the row lies at its own place again. */
  private back(m: Marble): void { Object.assign(m, { ...placeAt(this.lay, m.place), y: 0, vx: 0, vy: 0, vz: 0, gone: false }); }

  get shooter(): Marble { return this.shooters[this.turn]!; }
  /** Whether the one whose turn it is throws from the line; else they flick from where their marble lies. */
  get throws(): boolean { return this.shooter.gone; }
  /** Where their marble leaves the hand. */
  get from(): { x: number; z: number } { return this.throws ? { x: this.slide, z: K.line - K.ahead } : { x: this.shooter.x, z: this.shooter.z }; }
  row(): Marble[] { return this.marbles.filter((m) => m.won === null); }
  /** What a player has won in this round and may still lose. */
  hand(i: number): number { return this.marbles.filter((m) => m.won === i && !m.safe).length; }
  points(i: number): number { return this.bag[i]! + this.hand(i); }
  /** Whom the one whose turn it is may hit for something. */
  prey(): Marble[] { return this.throws || !(this.armed[this.turn] || this.hunt) ? [] : this.shooters.filter((o, i) => i !== this.turn && !o.gone && this.hand(i) > 0); }
  move(by: number): void { if (this.phase === 'aim' && this.throws) this.slide = clamp(this.slide + by, -K.step, K.step); }

  shoot(turn: number, power: number): void {
    if (this.phase !== 'aim') return;
    const [s, d, at] = [this.shooter, way(turn), this.from];
    Object.assign(this, { thrown: this.throws, phase: 'roll', first: null, got: 0, nothing: false, moving: 0, by: this.turn });
    this.shots++;
    this.hits.clear();
    if (this.thrown) {
      const v = quick(reach(power));
      const on = v * Math.cos(K.steep);
      Object.assign(s, { x: at.x, y: K.hand - K.big, z: at.z, vx: d.x * on, vz: d.z * on, vy: v * Math.sin(K.steep), gone: false });
    } else {
      const v = speedOf(power);
      Object.assign(s, { vx: d.x * v, vz: d.z * v, vy: 0 });
    }
  }

  step(dt: number): void {
    if (this.phase !== 'roll') return;
    const n = Math.max(1, Math.ceil(dt * 240));
    let moves = false;
    this.moving += dt;
    for (let i = 0; i < n; i++) moves = this.roll(dt / n);
    if (!moves || this.moving > 9) this.settle();
  }
  private get ground(): Marble[] { return [...this.marbles, ...this.shooters].filter((m) => !m.gone); }

  private roll(dt: number): boolean {
    const all = this.ground;
    let moves = false;
    for (const m of all) {
      if (m.y > 0 || m.vy > 0) { this.fly(m, dt); moves = true; continue; }
      const s = Math.hypot(m.vx, m.vz);
      if (s < 0.015) { m.vx = m.vz = 0; continue; }
      moves = true;
      const grass = Math.abs(m.x) > K.side || m.z < TAIL - K.back || m.z > K.front;
      const k = Math.max(0, s - (K.slow + (grass ? K.grass : 0)) * dt) / s;
      const a = K.bend * bump(m.x, m.z) * (1 - smooth(s / 2.9)) * s * dt;
      const [c, e] = [Math.cos(a), Math.sin(a)];
      [m.vx, m.vz] = [(m.vx * c - m.vz * e) * k, (m.vx * e + m.vz * c) * k];
      m.x += m.vx * dt;
      m.z += m.vz * dt;
    }
    for (const s of this.lay.stones) for (const m of all) this.bumps(m, s);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) this.meet(all[i]!, all[j]!);
    return moves;
  }
  private fly(m: Marble, dt: number): void {
    m.vy -= K.g * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    if (m.y > 0 || m.vy >= 0) return;
    const k = -m.vy;
    const hard = k > 1.2;
    m.y = 0;
    m.vy = hard ? k * 0.26 : 0;
    m.vx *= hard ? 0.58 : 0.9;
    m.vz *= hard ? 0.58 : 0.9;
    if (k > 0.6) this.events.push({ is: 'land', x: m.x, z: m.z, k: k / 5 });
  }
  /** Off a stone, unless it flies over it. */
  private bumps(m: Marble, s: Stone): void {
    const [dx, dz] = [m.x - s.x, m.z - s.z];
    const d = Math.hypot(dx, dz);
    if (d >= s.r + m.r || d < 1e-7 || m.y > s.r * 0.9 || (m.owner === null && m.won === null)) return;
    const [nx, nz] = [dx / d, dz / d];
    m.x = s.x + nx * (s.r + m.r);
    m.z = s.z + nz * (s.r + m.r);
    const into = m.vx * nx + m.vz * nz;
    if (into >= 0) return;
    m.vx -= (1 + K.stone) * into * nx;
    m.vz -= (1 + K.stone) * into * nz;
    if (into < -0.3) this.events.push({ is: 'stone', k: -into / 4, x: m.x, z: m.z });
  }
  /** What lies nearer the head than the one that was hit stays where it is: it still belongs to the row. */
  private still(m: Marble): boolean { return m.owner === null && m.won === null && !this.nothing && this.first !== null; }
  private meet(a: Marble, b: Marble): void {
    if (this.still(a) || this.still(b)) return;
    const [dx, dz, R] = [b.x - a.x, b.z - a.z, a.r + b.r];
    const d = Math.hypot(dx, dz);
    if (d > R || d < 1e-7 || Math.abs(a.y - b.y) > R * 0.85) return;
    const [nx, nz, ma, mb, lap] = [dx / d, dz / d, a.r ** 3, b.r ** 3, R - d];
    a.x -= nx * lap * (mb / (ma + mb));
    a.z -= nz * lap * (mb / (ma + mb));
    b.x += nx * lap * (ma / (ma + mb));
    b.z += nz * lap * (ma / (ma + mb));
    const c = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (c <= 0) return;
    const p = ((1 + K.bounce) * c) / (1 / ma + 1 / mb);
    a.vx -= (p / ma) * nx;
    a.vz -= (p / ma) * nz;
    b.vx += (p / mb) * nx;
    b.vz += (p / mb) * nz;
    this.touch(a, b, c);
  }
  private touch(a: Marble, b: Marble, k: number): void {
    this.events.push({ is: 'hit', k, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    const s = this.shooters[this.by]!;
    const o = a === s ? b : b === s ? a : null;
    if (!o) return;
    if (o.owner === null) this.meetsRow(o);
    else if (!this.hits.has(o.owner) && !this.thrown && (this.armed[this.by] || this.hunt)) {
      this.hits.add(o.owner);
      const n = this.hand(o.owner);
      for (const m of this.marbles) if (m.won === o.owner && !m.safe) m.won = this.by;
      this.events.push({ is: 'steal', by: this.by, whose: o.owner, n, x: o.x, z: o.z });
    }
  }
  /** Only the first one that is met counts: it and all down to the tail. */
  private meetsRow(o: Marble): void {
    if (this.first !== null) return;
    this.first = o.place;
    // With nothing else left to throw at, the head counts after all.
    if (o.place === 0 && this.thrown && this.row().length > 1) {
      this.nothing = true;
      this.events.push({ is: 'head', by: this.by, over: this.tries + 1 >= K.tries });
      return;
    }
    const won = this.row().filter((m) => m.place >= o.place);
    for (const m of won) m.won = this.by;
    this.armed[this.by] = true;
    this.got += won.length;
    this.events.push({ is: 'row', by: this.by, place: o.place, n: won.length, x: o.x, z: o.z });
  }

  /** Everything lies still: what came of it, and whose turn it is. */
  private settle(): void {
    for (const m of this.ground) m.vx = m.vy = m.vz = m.y = 0;
    for (const m of this.marbles) if (m.won === null) this.back(m); else m.gone = true;
    const s = this.shooters[this.by]!;
    for (const i of this.hits) { this.shooters[i]!.gone = true; this.out[i] = true; }
    this.events.push({ is: 'shot', by: this.by, missed: this.got === 0 && this.hits.size === 0 && !this.nothing });
    if (this.nothing) {
      s.gone = true;
      if (++this.tries < K.tries) this.next(this.by, true);
      else this.pass();
      return;
    }
    for (const o of this.shooters) if (!o.gone) this.rest(o);
    if (!this.hunt && !this.row().length) {
      this.hunt = true;
      this.lasts = [];
      this.events.push({ is: 'hunt' });
    }
    if (this.out.filter((o) => !o).length > 1) return this.pass();
    const left = this.row();
    for (const m of left) m.won = this.by;
    if (left.length) this.events.push({ is: 'rest', by: this.by, n: left.length });
    this.end();
  }
  /** Where a marble stays: not too far off, and beside the row, not in it. */
  private rest(s: Marble): void {
    s.x = clamp(s.x, -K.side - K.edge, K.side + K.edge);
    s.z = clamp(s.z, TAIL - K.back - K.edge, K.front + K.edge);
    const R = s.r + K.r;
    const l = this.lay;
    // Across the row, and along it.
    const [ax, az] = [Math.cos(l.turn), Math.sin(l.turn)];
    const over = (s.x - l.x) * ax + (s.z - l.z) * az;
    if (Math.abs(over) >= R + 0.03 || !this.row().some((m) => Math.hypot(m.x - s.x, m.z - s.z) < R + 0.03)) return;
    const by = (over < 0 ? -1 : 1) * (R + 0.04) - over;
    s.x += ax * by;
    s.z += az * by;
  }
  /** Whether a player could still win something: from the line only from the row, as a throw steals nothing. */
  private may(i: number): boolean { return this.row().length > 0 || (!this.shooters[i]!.gone && this.shooters.some((o, j) => j !== i && !o.gone && this.hand(j) > 0)); }
  private pass(): void {
    if (this.hunt && this.got === 0) this.lasts.push(this.by);
    const at = this.order.indexOf(this.by);
    for (let k = 1; k <= this.players && this.shots <= K.shots; k++) {
      const i = this.order[(at + k) % this.players]!;
      if (this.out[i] || (this.hunt && (this.lasts.includes(i) || !this.may(i)))) continue;
      this.tries = 0;
      return this.next(i, false);
    }
    this.end();
  }
  private next(i: number, again: boolean): void {
    this.turn = i;
    if (!again) this.slide = 0;
    this.phase = 'aim';
    this.events.push({ is: 'turn', who: i, again });
    // Whoever has come round to their next turn puts what they have won in the pocket.
    const n = again ? 0 : this.hand(i);
    if (!n) return;
    this.bag[i]! += n;
    for (const m of this.marbles) if (m.won === i) m.safe = true;
    this.events.push({ is: 'safe', who: i, n });
  }
  private end(): void {
    this.shooters.forEach((_, i) => { this.bag[i]! += this.hand(i); });
    for (const m of this.marbles) { m.won = null; m.safe = false; }
    if (this.round >= this.rounds) {
      for (const m of this.marbles) m.gone = true;
      this.phase = 'over';
      this.events.push({ is: 'over' });
      return;
    }
    // Whoever has the fewest throws first in the next round.
    this.round++;
    const was = this.order;
    this.order = [...was].sort((a, b) => this.bag[a]! - this.bag[b]! || was.indexOf(a) - was.indexOf(b));
    this.deal();
    this.events.push({ is: 'round', n: this.round });
    this.next(this.order[0]!, false);
  }

  /** What a computer would do. `off`: how far its aim is off, rad (a spread); its throws are shorter or longer by a part of that. */
  think(off: number, rng: () => number): { turn: number; power: number } {
    const [s, row, throws] = [this.from, this.row(), this.throws];
    const foes = this.shooters.filter((o, j) => j !== this.turn && !o.gone);
    const spread = (): number => (rng() + rng() + rng() - 1.5) * 1.15;
    let best = { worth: 0, turn: turnTo(placeAt(this.lay, 3).x - s.x, placeAt(this.lay, 3).z - s.z), power: throws ? 0.6 : 0.3 };
    /** What one may hope for from a shot at something `R` wide, if it were hit for `gain`. */
    const look = (x: number, z: number, R: number, gain: number): void => {
      const [dx, dz] = [x - s.x, z - s.z];
      const d = Math.hypot(dx, dz);
      const [ux, uz] = [dx / d, dz / d];
      const shut = !throws && [...row, ...foes, ...this.lay.stones].some((o) => {
        const on = (o.x - s.x) * ux + (o.z - s.z) * uz;
        return on > 0.02 && on < d - 0.03 && Math.abs((o.x - s.x) * uz - (o.z - s.z) * ux) < o.r + K.big && !(o.x === x && o.z === z);
      });
      const wide = Math.atan(R / d) / Math.max(0.004, off * (throws ? 0.5 : 1));
      const worth = gain * (1 - Math.exp(-0.9 * wide * wide)) * (shut ? 0.15 : 1);
      if (worth > best.worth) best = { worth, turn: turnTo(dx, dz), power: throws ? strength(d - 0.02) : flick(d, 1.7) };
    };
    if (throws) {
      const k = Math.min(row.length - 1, 1 + Math.round(off * 45 + rng() * 2));
      const at = placeAt(this.lay, k);
      if (row.length) look(at.x, at.z, K.r + K.big, row.length - k);
    } else for (const m of row) look(m.x, m.z, K.r + K.big, row.length - m.place);
    if (!throws && (this.armed[this.turn] || this.hunt)) for (const o of foes) look(o.x, o.z, K.big * 2, this.hand(o.owner!) + (this.hunt ? 0 : 0.2));
    return { turn: best.turn + spread() * off * (throws ? 0.5 : 1), power: clamp(best.power + spread() * (throws ? off * 1.1 : 0.05), 0.06, 1) };
  }
}
