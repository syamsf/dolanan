import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { coverFor } from '../../../src/games/sword/ai.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { DECK, facing, pushOf, TIMES } from '../../../src/games/sword/rules.ts';

type Who = 'human' | 'ai';
const make = (o: { a?: Who; b?: Who; level?: GameConfig['difficulty']; seed?: number; length?: number } = {}): SwordMatch =>
  new SwordMatch({ mode: 'singles', length: o.length ?? 2, controllers: { 0: o.a ?? 'human', 2: o.b ?? 'human' }, difficulty: o.level ?? 'normal', seed: o.seed ?? 1 });
const see = (m: SwordMatch): SwordView => m.view.scene as SwordView;
const run = (m: SwordMatch, sec: number, fps = 120): GameEvent[] => Array.from({ length: Math.round(sec * fps) }, () => m.step(1 / fps)).flat();
const until = (m: SwordMatch, of: (v: SwordView) => boolean, most = 60): GameEvent[] => {
  const ev: GameEvent[] = [];
  for (let i = 0; i < most * 120 && !of(see(m)); i++) ev.push(...m.step(1 / 120));
  expect(of(see(m)), 'it came to that').toBe(true);
  return ev;
};
const fight = (m: SwordMatch): SwordMatch => { until(m, (v) => v.phase === 'fight'); return m; };
const words = (ev: readonly GameEvent[]): string[] => ev.flatMap((e) => (e.type === 'toast' ? [e.text] : []));

const D = Math.SQRT1_2;
const WAYS = { 0: { x: 1, y: 0 }, 45: { x: D, y: D }, 90: { x: 0, y: 1 }, 135: { x: -D, y: D } } as const;
const LINES = [0, 45, 90, 135] as const;
type Line = (typeof LINES)[number];
const hold = (l: Line | null): PlayerInput => ({ kind: 'hold', ...(l === null ? { x: 0, y: 0 } : WAYS[l]) });
const cut = (l: Line, strength = 0.5): PlayerInput => ({ kind: 'cut', ...WAYS[l], strength });
const stab: PlayerInput = { kind: 'stab', strength: 0.5 };
/** How far the one in slot 2 is out, m. */
const out = (m: SwordMatch, i: 0 | 1 = 1): number => Math.abs(see(m).fighters[i].pos.z);

describe('two people', () => {
  it('begin with a salute, in which nobody can be hit', () => {
    const m = make();
    expect(see(m)).toMatchObject({ phase: 'salute', round: 1, won: [0, 0], need: 2 });
    m.input(0, cut(0));
    run(m, 0.5);
    expect(out(m)).toBeCloseTo(DECK.gap);
    expect(words(until(m, (v) => v.phase === 'fight'))).toEqual(['FIGHT!']);
  });

  it.each(LINES.flatMap((s) => LINES.map((g) => [s, g] as const)))('swing at %i, guard at %i', (s, g) => {
    const m = fight(make());
    m.input(2, hold(facing(g) as Line));
    m.input(0, cut(s, 0.5));
    const ev = run(m, 0.8);
    const off = Math.min(Math.abs(s - g), 180 - Math.abs(s - g));
    const push = off === 0 ? pushOf(0.5) : off === 45 ? pushOf(0.5, 0.45) : 0;
    expect(out(m)).toBeCloseTo(DECK.gap + push, 1);
    expect(words(ev)).toEqual([off === 0 ? 'HIT!' : off === 45 ? 'GLANCED' : 'BLOCK! HIT NOW']);
    expect(see(m).fighters[0].stun > 0).toBe(off === 90);
  });

  it('push further with a faster swing, and the pushed one\u2019s rival follows', () => {
    const [soft, hard] = [0, 1].map((strength) => {
      const m = fight(make());
      m.input(0, cut(0, strength));
      run(m, 0.5);
      return m;
    });
    expect(out(soft!)).toBeCloseTo(DECK.gap + 0.45, 1);
    expect(out(hard!)).toBeCloseTo(DECK.gap + 1.2, 1);
    const [a, b] = see(hard!).fighters;
    expect(a.pos.z - b.pos.z).toBeCloseTo(2 * DECK.gap, 6);
  });

  it('can do nothing while stunned, and a hit then pushes half as far again', () => {
    const m = fight(make());
    m.input(2, hold(90));
    m.input(0, cut(0));
    run(m, 0.3);
    expect(see(m).fighters[0]).toMatchObject({ guard: null });
    m.input(0, hold(0));
    m.input(0, cut(90, 1)); // comes to nothing
    m.input(2, cut(90, 0.5));
    const ev = run(m, 0.6);
    expect(words(ev)).toEqual(['COUNTER!']);
    expect(out(m, 0)).toBeCloseTo(DECK.gap + pushOf(0.5, 1.5), 1);
    expect(see(m).fighters[0].stun).toBe(0); // one counter, not two
  });

  it('are stunned for 0.9 s', () => {
    const m = fight(make());
    m.input(2, hold(90));
    m.input(0, cut(0));
    until(m, (v) => v.fighters[0].stun > 0);
    run(m, 1.7);
    expect(see(m).fighters[0].stun).toBe(0);
    m.input(2, hold(null));
    m.input(0, cut(0));
    expect(words(run(m, 0.5))).toEqual(['HIT!']);
  });

  it('stab past nobody who guards, but far when there is no guard', () => {
    for (const g of LINES) {
      const m = fight(make());
      m.input(2, hold(g));
      m.input(0, stab);
      expect(words(run(m, 0.5))).toEqual(['BLOCK! HIT NOW']);
      expect(out(m)).toBeCloseTo(DECK.gap, 1);
    }
    const m = fight(make());
    m.input(0, stab);
    expect(words(run(m, 0.5))).toEqual(['STAB!']);
    expect(out(m)).toBeCloseTo(DECK.gap + pushOf(0.5, 1.5), 1);
  });

  it('meet when they swing at the same time along crossing lines, and are both hit otherwise', () => {
    for (const later of [0, 0.1]) {
      const m = fight(make());
      m.input(0, cut(0));
      run(m, later);
      m.input(2, cut(90));
      expect(words(run(m, 0.6))).toEqual(['CLASH!']);
      expect(out(m)).toBeCloseTo(DECK.gap, 6);
    }
    const m = fight(make());
    m.input(0, cut(45, 1));
    m.input(2, cut(135, 0)); // the same line, seen from the other side
    expect(words(run(m, 0.6)).at(-1)).toBe('BOTH HIT!');
    expect(out(m)).toBeCloseTo(DECK.gap + 0.75, 1);
  });

  it('do not meet when one is a little later: the first one hits, and the other can swing again 0.35 s after', () => {
    for (const [later, want] of [[0.17, ['HIT!']], [0.65, ['HIT!', 'HIT!']]] as const) {
      const m = fight(make());
      m.input(0, cut(0));
      const ev = run(m, later);
      m.input(2, cut(90));
      expect(words([...ev, ...run(m, 0.6)])).toEqual(want);
    }
  });

  it('stop a swing with a stab made at the same time', () => {
    const m = fight(make());
    m.input(0, cut(0));
    m.input(2, stab);
    expect(words(run(m, 0.6))).toEqual(['STAB!']);
    expect(out(m, 0)).toBeGreaterThan(out(m));
  });

  it('are judged by the guard at the moment of the swing, not after it', () => {
    const m = fight(make());
    m.input(2, hold(90));
    m.input(0, cut(0));
    run(m, 0.05);
    m.input(2, hold(0)); // too late to matter
    expect(words(run(m, 0.5))).toEqual(['BLOCK! HIT NOW']);
  });

  it('have a sword that points at the other one as no guard, and none while they swing', () => {
    const m = fight(make());
    m.input(0, { kind: 'hold', x: 0.2, y: 0.2 });
    expect(see(m).fighters[0].guard).toBeNull();
    m.input(0, hold(90));
    expect(see(m).fighters[0].guard).toBe(90);
    m.input(0, cut(90));
    expect(see(m).fighters[0].guard).toBeNull();
    run(m, 0.8);
    expect(see(m).fighters[0].guard).toBe(90);
  });

  it('see the same fight from both sides', () => {
    const plays: [number, 0 | 2, PlayerInput][] = [
      [0.1, 0, hold(90)], [0.2, 2, cut(0, 0.8)], [0.5, 0, cut(45, 1)], [1.2, 2, hold(45)], [1.6, 0, cut(0, 0.6)], [2.4, 0, stab], [2.45, 2, cut(135, 0.3)],
      [3.4, 2, stab], [4.3, 2, cut(90, 1)], [4.32, 0, cut(90, 0.4)], [5, 2, cut(0, 1)], [5.6, 2, cut(45, 1)], [6.2, 2, cut(90, 1)], [6.8, 2, stab], [7.8, 2, stab],
    ];
    const play = (turned: boolean): SwordView => {
      const m = fight(make());
      let t = 0;
      for (const [at, slot, p] of plays) {
        run(m, at - t);
        t = at;
        m.input(turned ? 2 - slot : slot, p);
      }
      run(m, 1);
      return see(m);
    };
    const [a, b] = [play(false), play(true)];
    expect(b.won).toEqual([a.won[1], a.won[0]]);
    expect(b.phase).toBe(a.phase);
    for (const i of [0, 1] as const) {
      const [p, q] = [a.fighters[i], b.fighters[1 - i]!];
      expect({ ...q, slot: 0, pos: { ...q.pos, z: -q.pos.z + 0 } }).toEqual({ ...p, slot: 0, pos: { ...p.pos, z: p.pos.z + 0 } });
    }
    expect(a.won[0] + a.won[1]).toBe(1); // something happened
  });
});

/** Pushes the one in slot 2 off the deck. */
function pushOff(m: SwordMatch): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let i = 0; i < 9 && see(m).phase === 'fight'; i++) {
    m.input(0, cut(0, 1));
    ev.push(...run(m, 1.2));
  }
  return ev;
}

describe('a round', () => {
  it('ends with a splash, and the match with the second one won', () => {
    const m = fight(make());
    const ev = [...pushOff(m), ...until(m, (v) => v.phase === 'salute')];
    expect(ev.filter((e) => e.type === 'point')).toEqual([{ type: 'point', team: 0 }]);
    expect(words(ev)).toContain('SPLASH!');
    expect(see(m)).toMatchObject({ round: 2, won: [1, 0], clock: 0 });
    expect(out(m)).toBeCloseTo(DECK.gap);
    fight(m);
    const end = [...pushOff(m), ...until(m, (v) => v.phase === 'over')];
    expect(end.filter((e) => e.type === 'match')).toEqual([{ type: 'match', team: 0 }]);
    expect(m.view).toMatchObject({ winner: 0, resultLabel: '2 \u2013 0' });
    expect(m.step(1)).toEqual([]);
  });

  it('takes a third win when the match is to 3', () => {
    const m = make({ length: 3 });
    for (let i = 0; i < 2; i++) { fight(m); pushOff(m); until(m, (v) => v.phase === 'salute'); }
    expect(m.view.winner).toBeNull();
    fight(m);
    pushOff(m);
    until(m, (v) => v.phase === 'over');
    expect(m.view.winner).toBe(0);
  });

  it('counts once, whatever is swung as it ends', () => {
    const m = fight(make());
    const ev: GameEvent[] = [];
    for (let i = 0; i < 3000 && see(m).round === 1; i++) {
      for (const p of [cut(0, 1), stab]) { m.input(0, p); m.input(2, p); m.input(0, p); }
      ev.push(...m.step(1 / 120));
      if (see(m).phase === 'fight' && i % 60 === 0) { m.input(0, cut(0, 1)); }
    }
    pushOff(m);
    if (see(m).round === 1) ev.push(...until(m, (v) => v.round === 2, 80));
    expect(see(m).won[0] + see(m).won[1]).toBe(1);
  });

  it('goes back to the middle of the deck slowly', () => {
    const m = fight(make());
    m.input(0, cut(0, 1));
    run(m, 0.6);
    const far = out(m);
    run(m, 10);
    expect(out(m) - DECK.gap).toBeCloseTo((far - DECK.gap) * Math.exp(-0.5), 2);
  });

  it('loses its deck when it takes too long: someone at the edge falls, once, and the other one does not', () => {
    const m = fight(make());
    run(m, 43.9);
    m.input(0, cut(0, 1));
    run(m, 0.5);
    m.input(0, cut(0, 1)); // 3.4 m out, on a deck of 3.5
    const ev = run(m, 0.9);
    expect(ev.some((e) => e.type === 'fx' && e.name === 'drop')).toBe(true);
    expect(see(m).phase).toBe('fall');
    expect(see(m).fighters.map((f) => f.fallen)).toEqual([false, true]);
    expect(out(m, 0)).toBeLessThan(DECK.reach.at(-1)!);
    until(m, (v) => v.phase === 'salute');
    expect(see(m).won).toEqual([1, 0]);
    expect(see(m).clock).toBe(0);
  });

  it('warns before each ring falls', () => {
    const m = fight(make());
    const at: Record<string, number[]> = { creak: [], drop: [] };
    for (let i = 0; i < 80 * 120; i++) for (const e of m.step(1 / 120)) if (e.type === 'fx' && e.name in at) at[e.name]!.push(Math.round(see(m).clock * 10) / 10);
    expect(at).toEqual({ creak: [42, 50, 58], drop: [45, 53, 61] });
    expect(see(m).phase).toBe('fight'); // nobody was near an edge
  });
});

describe('against the computer', () => {
  /** The player\u2019s next cut goes past the computer\u2019s guard, or runs across it. */
  const past = (m: SwordMatch): Line => facing(see(m).fighters[1].guard!) as Line;

  it('is the same at any frame rate', () => {
    const play = (fps: number): SwordView => {
      const m = make({ b: 'ai', seed: 5 });
      for (let k = 0; k < 40; k++) {
        m.input(0, k % 3 === 2 ? stab : cut(LINES[k % 4]!, 0.6));
        m.input(0, hold(LINES[(k * 3) % 4]!));
        for (let i = 0; i < fps / 2; i++) m.step(1 / fps);
      }
      return see(m);
    };
    const want = play(120);
    for (const fps of [30, 60, 144]) {
      const got = play(fps);
      expect(got.won).toEqual(want.won);
      expect(got.fighters[1].pos.z).toBeCloseTo(want.fighters[1].pos.z, 6);
    }
  });

  it.each(['easy', 'normal', 'hard'] as const)('every cut is stopped by following the yellow line, %s', (level) => {
    let blocks = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const m = make({ b: 'ai', level, seed });
      const plan = (): { is: string; way: { x: number; y: number } } => (m as unknown as { two: { plan: never }[] }).two[1]!.plan;
      const ev: GameEvent[] = [];
      for (let i = 0; i < 40 * 120; i++) {
        const cover = see(m).help?.cover ?? (plan().is === 'windUp' || plan().is === 'cut' ? coverFor(plan().way) : null); // Hard shows none
        m.input(0, hold(cover as Line | null));
        ev.push(...m.step(1 / 120));
      }
      expect(words(ev).filter((w) => w === 'HIT!' || w === 'GLANCED' || w === 'COUNTER!')).toEqual([]);
      blocks += words(ev).filter((w) => w === 'BLOCK! HIT NOW').length;
    }
    expect(blocks).toBeGreaterThan(12);
  });

  it('shows where to swing and what comes, on Easy and Normal only', () => {
    const m = fight(make({ b: 'ai', seed: 2 }));
    expect(see(m).help).toMatchObject({ side: 0, open: past(m), cover: null });
    until(m, (v) => v.help?.cover != null);
    expect(see(m).help).toMatchObject({ open: null });
    const near = see(m).help!.t;
    run(m, 0.3);
    expect(see(m).help!.t).toBeGreaterThan(near);
    expect(see(fight(make({ b: 'ai', level: 'hard' }))).help).toBeNull();
    expect(see(fight(make())).help).toBeNull();
    expect(see(fight(make({ a: 'ai', b: 'ai' }))).help).toBeNull();
  });

  it('cannot be stopped in a cut by a swing, which only glances off it, but by a stab', () => {
    for (const p of [cut(0, 0.5), stab]) {
      const m = fight(make({ b: 'ai', seed: 3 }));
      until(m, (v) => v.help?.cover != null);
      const cover = see(m).help!.cover;
      m.input(0, p);
      const ev = run(m, 0.15);
      expect(words(ev)).toEqual([p.kind === 'stab' ? 'STAB!' : 'GLANCED']);
      expect(see(m).help!.cover).toBe(p.kind === 'stab' ? null : cover);
      if (p.kind === 'cut') expect(words(until(m, (v) => v.fighters[0].hurt > 0, 3)).at(-1)).toBe('HIT!');
    }
  });

  it('meets a swing made just before its cut lands', () => {
    const m = fight(make({ b: 'ai', seed: 3 }));
    until(m, (v) => v.fighters[1].fast > 0);
    const cover = see(m).help!.cover as Line;
    m.input(0, cut(cover));
    expect(words(run(m, 0.6))).toEqual(['CLASH!']);
  });

  it('is open for 0.2 s after a hit, so that three quick swings never end a round', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const m = fight(make({ b: 'ai', seed }));
      const line = past(m);
      for (let i = 0; i < 3; i++) { m.input(0, cut(line, 1)); run(m, 0.46); }
      expect(see(m).phase, `seed ${seed}`).toBe('fight');
    }
  });

  it('swings no faster than one can, however fast Space is pressed', () => {
    const m = fight(make({ b: 'ai', seed: 4 }));
    let swings = 0;
    for (let i = 0; i < 240; i++) {
      m.input(0, cut(90));
      swings += m.step(1 / 120).filter((e) => e.type === 'fx' && e.name === 'whoosh' && (e.data as { team: number }).team === 0).length;
    }
    expect(swings).toBeGreaterThan(1);
    expect(swings).toBeLessThanOrEqual(Math.ceil(2 / TIMES.swingRest));
  });

  it('answers a blocked swing with a quick cut', () => {
    const m = fight(make({ b: 'ai', seed: 6 }));
    m.input(0, cut(((past(m) + 90) % 180) as Line));
    const ev = run(m, 0.2);
    expect(words(ev)).toEqual(['BLOCKED']);
    expect(see(m).help!.cover).not.toBeNull();
  });

  it('stands still while paused', () => {
    const m = fight(make({ b: 'ai', seed: 6 }));
    m.setPaused(true);
    const was = JSON.stringify(see(m));
    m.input(0, cut(0));
    run(m, 5);
    expect(JSON.stringify(see(m))).toBe(was);
    m.setPaused(false);
    run(m, 5);
    expect(JSON.stringify(see(m))).not.toBe(was);
  });

  it('takes over from a player who left, and hands back', () => {
    const m = fight(make({ seed: 8 }));
    m.input(0, hold(90));
    m.setController(0, 'ai');
    expect(see(m).fighters[0].human).toBe(false);
    m.input(0, cut(0));
    run(m, 0.2);
    expect(out(m)).toBeCloseTo(DECK.gap, 1); // not theirs to swing any more
    until(m, (v) => v.round === 2, 200);
    expect(m.view.atServeBoundary).toBe(true);
    m.setController(0, 'human');
    expect(see(m).fighters[0]).toMatchObject({ human: true });
    fight(m);
    expect(see(m).fighters[0].guard).toBeNull();
  });
});

it('is played by slots 0 and 2, also when four are named', () => {
  const m = new SwordMatch({ mode: 'doubles', length: 2, controllers: {}, difficulty: 'hard', seed: 2 });
  expect(see(m).fighters.map((f) => f.slot)).toEqual([0, 2]);
  m.input(1, cut(0));
  m.setController(3, 'human');
  until(m, (v) => v.phase === 'over', 600);
  expect(m.view.winner).not.toBeNull();
});
