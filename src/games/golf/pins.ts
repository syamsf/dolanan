import type { GameConfig } from '../../core/game.ts';
import { v3 } from '../../core/vec.ts';
import { far, type Spot } from './course.ts';
import { Links, type GolfView, type One } from './links.ts';
import { PINS, TARGET, TIMES } from './rules.ts';

/** Nearest the pin: four on one tee, and everybody swings when they like. `cfg.length`: how many balls each has. */
export class PinsMatch extends Links {
  protected phase: GolfView['phase'] = 'aim';
  private round = 0;
  private left: number = TIMES.ball;

  constructor(cfg: GameConfig) {
    super(cfg, [0, 1, 2, 3], PINS);
    this.begins();
  }
  private place(o: One): Spot { return { x: (o.slot - 1.5) * 2.3, z: 0 }; }
  private begins(): void {
    this.blow(2 + this.round * 0.9);
    this.phase = 'aim';
    this.since = 0;
    this.left = TIMES.ball;
    for (const o of this.ones) {
      o.at = this.place(o);
      o.pts = 0;
      this.address(o);
      o.wait = 1.8 + this.rng() * 4;
    }
  }
  protected aims(o: One): boolean { return this.phase === 'aim' && !o.shot; }
  protected has(): boolean { return this.phase !== 'over'; }

  private worth(o: One): number {
    const s = o.shot!;
    if (s.done === 'cup') return TARGET.hole;
    if (s.done === 'water') return 0;
    const d = far(s, this.course.pin) / TARGET.size;
    return TARGET.rings.find(([r]) => d < r)?.[1] ?? 0;
  }

  protected go(dt: number): void {
    this.since += dt;
    if (this.phase === 'over') return;
    if (this.phase === 'score') {
      for (const o of this.ones) this.live(o, dt);
      if (this.since > TIMES.score) this.after();
      return;
    }
    this.left = Math.max(0, this.left - dt);
    for (const o of this.ones) {
      if (this.aims(o) && !o.swing) {
        if (!this.human(o.slot)) this.byItself(o, dt);
        else if (this.since > 0.3 && !this.byHand(o, dt) && this.left <= 0) this.starts(o, { turn: o.turn, power: Math.max(o.power, 0.2), bend: 0, club: o.club, back: false }); // the time is up
      }
      if (!this.live(o, dt)) continue;
      o.pts = this.worth(o);
      o.points += o.pts;
      const s = o.shot!;
      this.tell({ type: 'fx', name: 'scored', pos: v3(s.x, s.y + 1.6, s.z), data: { slot: o.slot, k: this.human(o.slot) ? 1 : 0.4, pts: o.pts } });
      if (s.done === 'cup') this.tell({ type: 'toast', text: 'In the hole!' });
      else if (o.pts >= TARGET.rings[0][1] && this.human(o.slot)) this.tell({ type: 'toast', text: 'Right at the pin!' });
    }
    if (!this.ones.every((o) => o.shot?.done)) return;
    this.phase = 'score';
    this.since = 0;
    this.tell({ type: 'round' });
  }
  private after(): void {
    if (++this.round < this.cfg.length) return this.begins();
    this.round = this.cfg.length - 1;
    this.phase = 'over';
    this.since = 0;
    this.order.forEach((slot, i) => {
      const o = this.ones.find((q) => q.slot === slot)!;
      const x = [0, -1.25, 1.25, 2.5][i]! - 0.4;
      Object.assign(o, { stand: { x, z: 0.4 + (i ? 0.35 : 0), to: { x: x * 0.8, z: 10 } }, shot: null, swing: null });
    });
    this.tell({ type: 'match', team: 0 });
  }
  protected more(): ReturnType<Links['more']> { return { way: 'pins', round: this.round, rounds: this.cfg.length, who: null, left: this.left }; }
}
