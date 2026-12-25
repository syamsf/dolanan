import { describe, expect, it } from 'vitest';
import type { BladeInput, GameConfig, GameEvent, StrikeFacts, SwordInput } from '../../../src/core/game.ts';
import type { Skill } from '../../../src/games/sword/ai.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { DECK, facing, STUN, TIMES } from '../../../src/games/sword/rules.ts';

const see = (m: SwordMatch): SwordView => m.view.scene as SwordView;
const ray = (line: number): { x: number; y: number } => ({ x: Math.cos((line * Math.PI) / 180), y: Math.sin((line * Math.PI) / 180) });
const words = (ev: readonly GameEvent[]): string[] => ev.flatMap((e) => (e.type === 'toast' ? [e.text] : []));
const strikes = (ev: readonly GameEvent[]): StrikeFacts[] => ev.flatMap((e) => (e.type === 'strike' ? [e.strike] : []));
const buzzes = (ev: readonly GameEvent[], slot = 0): string[] => ev.flatMap((e) => (e.type === 'buzz' && e.slot === slot ? [e.kind] : []));

/** What a hand does: guards a line, sweeps along one, or points straight at the other one. */
type Does = { guard: number } | { sweep: number } | 'points';
const blade = (does: Does, over: Partial<BladeInput> = {}): BladeInput => {
  const still = { kind: 'blade', way: { x: 0, y: 0, z: -1 }, spin: { x: 0, y: 0, z: 0 }, speed: 10, sweep: null, aimed: true, ageSec: 0 } as const;
  if (does === 'points') return { ...still, ...over };
  if ('sweep' in does) return { ...still, speed: 400, sweep: ray(does.sweep), ...over };
  return { ...still, way: { ...ray(does.guard), z: 0 }, ...over };
};

/** A match in which slot 0 holds a phone whose messages, 100 a second, come `late` s after what they tell. */
class Duel {
  readonly m: SwordMatch;
  readonly events: GameEvent[] = [];
  does: Does = 'points';
  aimed = true;
  silent = false;
  private readonly post: { at: number; p: SwordInput }[] = [];
  private t = 0;
  private n = 0;

  constructor(cfg: Partial<GameConfig> = {}, public late = 0.04) {
    this.m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 3, ...cfg });
    // Here a cut is one cut, that lands when it said it would.
    const { skill } = this.m as unknown as { skill: Skill };
    Object.assign(this.m, { skill: { ...skill, feints: 0, doubles: 0 } });
  }
  /** Something done now, which the match hears of later. */
  now(p: SwordInput): void { this.post.push({ at: this.t, p }); }
  /** `sec` of it; what happens in them. */
  run(sec: number): GameEvent[] {
    const from = this.events.length;
    for (let i = 0; i < Math.round(sec * 120); i++) {
      if (!this.silent && Math.floor(this.t * 100 + 1e-6) >= this.n) {
        this.n = Math.floor(this.t * 100 + 1e-6) + 1;
        this.now(blade(this.does, { aimed: this.aimed }));
      }
      while (this.post[0] && this.post[0].at + this.late <= this.t + 1e-9) {
        const { at, p } = this.post.shift()!;
        this.m.input(0, p.kind === 'hold' ? p : { ...p, ageSec: this.t - at });
      }
      this.events.push(...this.m.step(1 / 120));
      this.t += 1 / 120;
    }
    return this.events.slice(from);
  }
  until(of: (v: SwordView) => boolean, most = 60): GameEvent[] {
    const from = this.events.length;
    for (let i = 0; i < most * 120 && !of(see(this.m)); i++) this.run(1 / 120);
    expect(of(see(this.m)), 'it came to that').toBe(true);
    return this.events.slice(from);
  }
  fight(): this { this.until((v) => v.phase === 'fight'); return this; }
  /** To `before` s before the computer's cut lands; how to hold the sword against it. */
  cut(before: number): number {
    const comes = (): number | null => (this.m as unknown as { present(): { comes: (number | null)[] } }).present().comes[1]!;
    this.until(() => comes() !== null && comes()! <= before + 1e-6);
    return see(this.m).help!.cover!;
  }
}
const LEVELS = ['easy', 'normal', 'hard'] as const;

describe('the computer\u2019s cut and a phone', () => {
  it.each([[0, 'BLOCK! HIT NOW'], [30, 'BLOCK! HIT NOW'], [43, 'BLOCK! HIT NOW'], [50, 'GLANCED'], [60, 'HIT!'], [90, 'HIT!']])('held %i degrees off the yellow line: %s', (off, want) => {
    for (const s of [1, -1]) {
      const d = new Duel().fight();
      d.does = { guard: d.cut(0.5) + s * off };
      expect(words(d.run(0.75))[0]).toBe(want);
    }
  });

  it('is judged by how the phone was held as it landed, though that is heard later', () => {
    const d = new Duel({}, 0.1).fight();
    const cover = d.cut(0.02);
    d.does = { guard: cover }; // in time, by 0.02 s
    const ev = d.run(0.4);
    expect(words(ev)[0]).toBe('PERFECT BLOCK!');
    expect(strikes(ev)[0]).toMatchObject({ slot: 2, ai: true, came: 'blocked' });
    expect(strikes(ev)[0]!.ageSec).toBeGreaterThan(0.08);
  });

  it('does not wait for ever for a phone that says nothing', () => {
    const d = new Duel().fight();
    d.cut(0.2);
    d.silent = true;
    expect(words(d.run(0.3))).toEqual([]);
    expect(words(d.run(0.1))).toEqual(['HIT!']);
  });

  it('is stopped by a guard given up just before, with help, but not on Hard', () => {
    for (const [ago, level, want] of [[0.1, 'normal', 'BLOCK! HIT NOW'], [0.2, 'normal', 'HIT!']] as const) {
      const d = new Duel({ difficulty: level }).fight();
      d.does = { guard: d.cut(0.45) };
      d.cut(ago);
      d.does = 'points';
      expect(words(d.run(0.5))[0]).toBe(want);
    }
    const d = new Duel({ difficulty: 'hard' }).fight();
    const comes = (): number | null => (d.m as unknown as { present(): { comes: (number | null)[] } }).present().comes[1]!;
    const plan = (): { way: { x: number; y: number } } => (d.m as unknown as { two: { plan: never }[] }).two[1]!.plan;
    d.until(() => comes() !== null);
    const { x, y } = plan().way;
    d.does = { guard: facing((Math.atan2(y, x) * 180) / Math.PI) + 90 };
    d.until(() => comes() !== null && comes()! <= 0.05);
    d.does = 'points';
    expect(words(d.run(0.5))[0]).toBe('HIT!');
  });

  it('meets a sword that sweeps across it, and the swing that this was does not count again', () => {
    const d = new Duel().fight();
    const cover = d.cut(0.05);
    d.does = { sweep: cover };
    d.run(0.05 + 0.03);
    d.now({ kind: 'cut', ...ray(cover), strength: 0.5 });
    d.does = 'points';
    expect(words(d.run(0.3))).toEqual(['CLASH!']);
    expect(see(d.m).fighters[1].pos.z).toBeCloseTo(-DECK.gap, 6);
  });
});

describe('a swing of a phone', () => {
  it('meets the guard of the moment it was made', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = new Duel({ seed }, 0.12).fight();
      d.run(1);
      const guard = see(d.m).fighters[1].guard!;
      d.now({ kind: 'cut', ...ray(facing(guard)), strength: 0.5 });
      d.until((v) => v.fighters[1].guard !== guard, 5);
      expect(words(d.events).slice(2)[0], `seed ${seed}`).toBe('HIT!');
    }
  });

  it('counts though time has slowed down since the last one, and is not held up by the rest of the keys', () => {
    const d = new Duel().fight();
    let hits = 0;
    for (let i = 0; i < 3; i++) {
      const { guard } = see(d.m).fighters[1];
      d.now({ kind: 'cut', ...ray(guard === null ? 0 : facing(guard)), strength: 0.1 });
      hits += strikes(d.run(0.351)).filter((s) => s.slot === 0).length;
    }
    expect(hits).toBe(3);
  });

  it('made before the fight began is none', () => {
    const d = new Duel({}, 0.1);
    d.run(TIMES.salute - 0.02);
    expect(see(d.m).phase).toBe('salute');
    d.now({ kind: 'cut', x: 1, y: 0, strength: 1 });
    expect(strikes(d.run(0.3))).toEqual([]);
    expect(see(d.m).phase).toBe('fight');
  });

  it('is felt by whom it concerns', () => {
    const d = new Duel().fight();
    d.now({ kind: 'cut', ...ray(facing(see(d.m).fighters[1].guard!)), strength: 0.8 });
    expect(buzzes(d.run(0.2))).toEqual(['cut']);
    const e = new Duel().fight();
    e.now({ kind: 'cut', ...ray(facing(see(e.m).fighters[1].guard!) + 90), strength: 0.8 });
    expect(buzzes(e.run(0.2))).toEqual(['blocked']);
    expect(see(e.m).fighters[0].stun).toBeGreaterThan(STUN - 0.3);
    expect(buzzes(e.run(1))).toEqual(['struck']);
    const f = new Duel().fight();
    f.does = { guard: f.cut(0.4) };
    expect(buzzes(f.run(0.6))).toEqual(['block']);
    const g = new Duel().fight();
    expect(buzzes(g.until((v) => v.round === 2, 200))).toContain('splash');
  });
});

describe('the salute', () => {
  it('waits until the phone has shown the direction, but not longer than 5 s', () => {
    const d = new Duel();
    d.aimed = false;
    d.run(3);
    expect(see(d.m)).toMatchObject({ phase: 'salute' });
    expect(see(d.m).fighters.map((f) => [f.live, f.aimed])).toEqual([[true, false], [false, true]]);
    d.aimed = true;
    d.run(0.1);
    expect(see(d.m).phase).toBe('fight');
    const e = new Duel();
    e.aimed = false;
    e.run(TIMES.saluteMost + 0.05);
    expect(see(e.m).phase).toBe('fight');
    const f = new Duel().fight();
    expect(f.events.length).toBeGreaterThan(0);
  });

  it('is as short as ever for someone who holds the sword right already', () => {
    const d = new Duel();
    d.run(TIMES.salute + 0.05);
    expect(see(d.m).phase).toBe('fight');
  });
});

describe('the first match', () => {
  it('begins with a computer that only guards, until it was hit three times', () => {
    const d = new Duel({ gentle: true }).fight();
    expect(words(d.events)).toContain('SWING ALONG THE GREEN LINE');
    expect(strikes(d.run(20))).toEqual([]);
    for (let i = 0; i < 3; i++) {
      d.until((v) => v.fighters[1].guard !== null);
      d.now({ kind: 'cut', ...ray(facing(see(d.m).fighters[1].guard!)), strength: 0 });
      const said = words(d.run(0.7));
      expect(said.includes('NOW IT FIGHTS BACK!')).toBe(i === 2);
    }
    expect(strikes(d.run(25)).some((s) => s.ai)).toBe(true);
  });
});

describe('the picture', () => {
  /** The sword sweeps to the right at 5 rad/s; `heard`: whether the news made at that moment comes in at once. All that waited comes with the next. */
  const sweeping = (heard: (t: number) => boolean, sec = 0.5): { off: number[]; moved: number[] } => {
    const d = new Duel({}, 0).fight();
    d.silent = true;
    const news = (at: number, now: number): void => d.m.input(0, blade('points', { way: { x: Math.sin(5 * at), y: 0, z: -Math.cos(5 * at) }, spin: { x: 0, y: -5, z: 0 }, ageSec: now - at }));
    const [off, moved]: [number[], number[]] = [[], []];
    let [waits, was]: [number[], number | null] = [[], null];
    for (let i = 0; i < sec * 60; i++) {
      const t = i / 60;
      waits.push(t);
      if (heard(t)) {
        for (const at of waits) news(at, t);
        waits = [];
      }
      const { x, z } = see(d.m).fighters[0].way;
      const angle = Math.atan2(x, -z);
      if (was !== null) moved.push(angle - was);
      off.push(Math.abs(angle - 5 * t));
      was = angle;
      d.m.step(1 / 60);
    }
    return { off, moved };
  };

  it('is right where the hand is as long as the news comes in time', () => {
    expect(Math.max(...sweeping(() => true).off.slice(1))).toBeLessThan(0.001);
    expect(Math.max(...sweeping((t) => Math.round(t * 60) % 3 === 0).off.slice(1)), 'every 50 ms').toBeLessThan(0.001);
  });

  it('slows down when no news comes, instead of standing still at once', () => {
    const d = new Duel({}, 0).fight();
    d.silent = true;
    d.m.input(0, blade('points', { spin: { x: 0, y: -5, z: 0 }, ageSec: 0 }));
    const at = (sec: number): number => { d.m.step(sec); return Math.asin(see(d.m).fighters[0].way.x); };
    expect(at(0.05)).toBeCloseTo(0.25, 2);
    const [a, b, c, end] = [at(0.05), at(0.05), at(0.05), at(0.35)];
    expect(b - a).toBeGreaterThan(0.05);
    expect(c - b).toBeGreaterThan(0.03);
    expect(c - b).toBeLessThan(b - a);
    expect(end).toBeLessThan(5 * 0.141);
  });

  it('glides to where the hand is when late news comes, and is soon there', () => {
    const { off, moved } = sweeping((t) => t < 0.1 || t >= 0.3); // nothing for 0.2 s
    const each = 5 / 60;
    expect(Math.max(...moved)).toBeLessThan(each * 2.6);
    expect(Math.min(...moved)).toBeGreaterThan(0);
    expect(off.at(-1)).toBeLessThan(0.03);
  });

  it('turns right round without losing its length', () => {
    const d = new Duel({}, 0).fight();
    d.silent = true;
    for (const z of [-1, 1, -1]) {
      d.m.input(0, blade('points', { way: { x: 0, y: 0, z } }));
      for (let i = 0; i < 30; i++) {
        const { way } = see(d.m).fighters[0];
        expect(Math.hypot(way.x, way.y, way.z)).toBeCloseTo(1, 6);
        d.m.step(1 / 60);
      }
      expect(see(d.m).fighters[0].way.z).toBeCloseTo(z, 2);
    }
  });
});

it.each(LEVELS)('is the same at any frame rate, %s', (difficulty) => {
  const play = (fps: number): unknown => {
    const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty, seed: 9 });
    for (let k = 0; k < 400; k++) {
      m.input(0, blade(k % 7 < 5 ? { guard: 45 * (k % 4) } : { sweep: 45 * (k % 4) }, { ageSec: 0.05 }));
      if (k % 9 === 0) m.input(0, { kind: 'cut', ...ray(45 * (k % 4)), strength: 0.6, ageSec: 0.05 });
      for (let i = 0; i < fps / 10; i++) m.step(1 / fps);
    }
    const { won, fighters, round } = see(m);
    return { won, round, z: Math.round(fighters[0].pos.z * 1e6) };
  };
  expect(play(30)).toEqual(play(120));
  expect(play(60)).toEqual(play(120));
});
