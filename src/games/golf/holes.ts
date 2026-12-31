import { slotsOf, type GameConfig } from '../../core/game.ts';
import { v3 } from '../../core/vec.ts';
import { far } from './course.ts';
import { Links, type GolfView, type One } from './links.ts';
import { HOLES, TIMES } from './rules.ts';

/** So many strokes more than par, and that is enough. */
const ENOUGH = 5;
/** What a hole is worth, by strokes against par: two for par, one more for each stroke less. */
export const pointsFor = (strokes: number, par: number): number => (strokes === 1 ? 6 : Math.max(0, 2 + par - strokes));
const nameOf = (strokes: number, par: number): string => {
  const n = strokes - par;
  return strokes === 1 ? 'Hole in one!' : n <= -2 ? 'Eagle!' : n === -1 ? 'Birdie!' : n === 0 ? 'Par' : n === 1 ? 'Bogey' : n === 2 ? 'Double bogey' : `${n} over par`;
};

/** Three holes, by turns: who is furthest from the pin goes first. */
export class HolesMatch extends Links {
  protected phase: GolfView['phase'] = 'show';
  private hole = 0;
  /** Whose turn it is. */
  private up: One;
  private wait = 0;
  private readonly rounds: number;

  constructor(cfg: GameConfig) {
    super(cfg, slotsOf(cfg), 0);
    this.rounds = Math.min(HOLES.length, Math.max(1, cfg.length));
    this.up = this.ones[0]!;
    this.begins(0);
  }
  private begins(n: number): void {
    this.hole = n;
    if (n) this.open(n);
    this.blow(n === 0 ? 1.8 : 3.2);
    this.phase = 'show';
    this.since = 0;
    this.ones.forEach((o, i) => Object.assign(o, { at: { x: 0, z: 0 }, strokes: 0, pts: 0, in: false, shot: null, swing: null, stand: { x: -1.2 - i * 1.1, z: 1.2 + i * 0.3, to: { x: 0, z: -20 } } }));
  }
  protected aims(o: One): boolean { return this.phase === 'aim' && o === this.up; }
  protected has(o: One): boolean { return this.phase !== 'over' && !(o.in && !o.shot) && (o.strokes > 0 || o === this.up); }

  private next(): void {
    const { pin } = this.course;
    const left = this.ones.filter((o) => !o.in);
    if (!left.length) return this.ends();
    this.up = left.find((o) => o.strokes === 0) ?? left.reduce((a, b) => (far(b.at, pin) > far(a.at, pin) ? b : a));
    const o = this.up;
    this.phase = 'aim';
    this.since = 0;
    this.address(o);
    o.wait = TIMES.think;
    // The others stand beside, where they are not in the way.
    const d = { x: Math.sin(o.turn), z: -Math.cos(o.turn) };
    this.ones.filter((q) => q !== o).forEach((q, i) => {
      const [aside, behind] = [2.6 + i * 0.9, 0.2 + i * 0.5];
      Object.assign(q, { swing: null, ...(q.shot?.done ? { shot: null } : {}), stand: { x: o.at.x - d.x * behind - d.z * aside, z: o.at.z - d.z * behind + d.x * aside, to: { ...o.at } } });
    });
  }

  protected go(dt: number): void {
    this.since += dt;
    const o = this.up;
    if (this.phase === 'show') {
      const skips = this.since > 0.8 && this.ones.map((q) => this.human(q.slot) && this.flick(q.slot)).some((f) => f);
      if (this.since > TIMES.show || skips) this.next();
    } else if (this.phase === 'aim') {
      if (!this.human(o.slot) ? this.byItself(o, dt) : this.since > 0.3 && this.byHand(o, dt)) { this.phase = 'ball'; this.since = 0; }
    } else if (this.phase === 'ball') { if (this.live(o, dt)) this.lies(o); } else if (this.phase === 'after') {
      this.live(o, dt);
      if (this.since > this.wait) this.next();
    }
  }
  /** What came of the stroke. */
  private lies(o: One): void {
    const s = o.shot!;
    const { pin, def } = this.course;
    const say = (text: string, note?: string): void => this.tell({ type: 'toast', text, ...(note ? { note } : {}) });
    this.phase = 'after';
    this.since = 0;
    this.wait = 1.2;
    this.tell({ type: 'round' });
    if (s.done === 'cup') {
      o.at = { x: pin.x, z: pin.z };
      this.holes(o);
      this.wait = 2.5;
      say(nameOf(o.strokes, def.par), `+${o.pts}`);
      this.tell({ type: 'fx', name: 'scored', pos: v3(pin.x, pin.y + 1.3, pin.z), data: { slot: o.slot, k: this.human(o.slot) ? 1 : 0.5, pts: o.pts } });
      return;
    }
    if (s.done === 'water') {
      o.strokes++;
      const back = { ...s.dry };
      for (let k = 0; k < 40 && this.course.lie(back.x, back.z) === 'water'; k++) { back.x *= 0.96; back.z *= 0.96; }
      o.at = back;
      say(s.y < -0.9 ? 'Into the water' : 'Lost', 'One stroke more');
      this.wait = 1.8;
    } else {
      const from = this.lie(o);
      o.at = { x: s.x, z: s.z };
      const lie = this.lie(o);
      if (lie === 'green' && from !== 'green') say('On the green!');
      else if (lie === 'bunker') say('In the sand');
      else if (lie === 'rough') say('In the rough');
    }
    if (o.strokes < def.par + ENOUGH) return;
    this.holes(o);
    say('Enough of this hole');
  }
  private holes(o: One): void {
    o.in = true;
    o.pts = pointsFor(o.strokes, this.course.def.par);
    if (o.shot?.done !== 'cup') o.pts = 0;
    o.points += o.pts;
  }
  private ends(): void {
    if (this.hole + 1 < this.rounds) return this.begins(this.hole + 1);
    this.phase = 'over';
    this.since = 0;
    const { pin } = this.course;
    this.order.forEach((slot, i) => {
      const x = pin.x + [0, -1.1, 1.1, 2.2][i]! - (this.ones.length === 2 ? -0.55 : 0);
      Object.assign(this.ones.find((o) => o.slot === slot)!, { stand: { x, z: pin.z + 1.4, to: { x: x * 0.9 + pin.x * 0.1, z: pin.z + 12 } }, shot: null, swing: null });
    });
    this.tell({ type: 'match', team: 0 });
  }
  protected more(): ReturnType<Links['more']> { return { way: 'holes', round: this.hole, rounds: this.rounds, who: this.phase === 'over' ? null : this.up.slot, left: null }; }
}
