import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, PlayerInput } from '../../../src/core/game.ts';
import { coverFor, type Skill } from '../../../src/games/sword/ai.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { CHARGE, DECK, facing, PUSH, pushOf, REPLAY, replayAt, STUN, TIMELY, TIMES } from '../../../src/games/sword/rules.ts';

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
    expect(see(m)).toMatchObject({ phase: 'salute', round: 1, won: [0, 0], need: [2, 2], ladder: null });
    m.input(0, cut(0));
    run(m, 0.5);
    expect(out(m)).toBeCloseTo(DECK.gap);
    expect(words(until(m, (v) => v.phase === 'fight'))).toEqual(['FIGHT!']);
  });

  it.each(LINES.flatMap((s) => LINES.map((g) => [s, g] as const)))('swing at %i, guard at %i', (s, g) => {
    const m = fight(make());
    m.input(2, hold(facing(g) as Line));
    run(m, 0.5); // a guard that has been there for a while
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
    expect(out(soft!)).toBeCloseTo(DECK.gap + PUSH.least, 1);
    expect(out(hard!)).toBeCloseTo(DECK.gap + PUSH.most, 1);
    const [a, b] = see(hard!).fighters;
    expect(a.pos.z - b.pos.z).toBeCloseTo(2 * DECK.gap, 6);
  });

  it('can do nothing while stunned, and a hit then pushes half as far again', () => {
    const m = fight(make());
    m.input(2, hold(90));
    run(m, 0.5);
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
      run(m, 0.5);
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
    expect(out(m)).toBeCloseTo(DECK.gap + PUSH.most - PUSH.least, 1);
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
    run(m, 0.5);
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
      expect({ ...q, slot: 0, pos: { ...q.pos, x: -q.pos.x + 0, z: -q.pos.z + 0 } }).toEqual({ ...p, slot: 0, pos: { ...p.pos, x: p.pos.x + 0, z: p.pos.z + 0 } });
    }
    expect(a.won[0] + a.won[1]).toBe(1); // something happened
  });
});

describe('a charged sword', () => {
  /** Slot 2 stops `n` swings of slot 0, with a guard that was there long before. */
  const blocks = (m: SwordMatch, n: number): GameEvent[] => {
    m.input(2, hold(90));
    const ev = run(m, 0.5);
    for (let i = 0; i < n; i++) { m.input(0, cut(0)); ev.push(...run(m, 1.6)); }
    return ev;
  };
  const facts = (ev: readonly GameEvent[]) => ev.flatMap((e) => (e.type === 'strike' ? [e.strike] : []));

  it('is full after two blocks, and stays so until it is used', () => {
    const m = fight(make());
    expect(see(m).fighters.map((f) => f.charge)).toEqual([0, 0]);
    blocks(m, 1);
    expect(see(m).fighters[1].charge).toBe(1);
    const ev = blocks(m, 1);
    expect(see(m).fighters[1].charge).toBe(CHARGE.blocks);
    expect(ev.filter((e) => e.type === 'fx' && e.name === 'full')).toHaveLength(1);
    expect(ev.find((e) => e.type === 'toast')).toMatchObject({ text: 'BLOCK! HIT NOW', team: 1, note: expect.stringContaining('Full sword') as string });
    blocks(m, 2);
    expect(see(m).fighters[1].charge).toBe(CHARGE.blocks);
  });

  it('sends the other one flying with the next clean hit, once', () => {
    const m = fight(make());
    blocks(m, 2);
    m.input(2, cut(90));
    const ev = run(m, 1.5);
    expect(ev.find((e) => e.type === 'toast')).toMatchObject({ text: 'MIGHTY HIT!', team: 1, big: true });
    expect(facts(ev)).toMatchObject([{ slot: 2, came: 'hit', full: true }]);
    expect(out(m, 0)).toBeCloseTo((DECK.gap + pushOf(0.5) + CHARGE.more), 0);
    expect(facts(ev)[0]!.push).toBeCloseTo(pushOf(0.5) + CHARGE.more, 6);
    expect(see(m).fighters[1].charge).toBe(0);
    m.input(2, cut(90));
    expect(facts(run(m, 1))).toMatchObject([{ came: 'hit', full: false }]);
  });

  it('is not used up by a hit that only glances off', () => {
    const m = fight(make());
    blocks(m, 2);
    m.input(0, hold(45));
    m.input(2, cut(0));
    expect(words(run(m, 1))).toEqual(['GLANCED']);
    expect(see(m).fighters[1].charge).toBe(CHARGE.blocks);
  });

  it('is empty once it is blocked: that pushes back, but never into the water, wherever they stand', () => {
    for (const pushes of [0, 1, 2, 3]) {
      const m = fight(make());
      blocks(m, 2);
      m.input(2, hold(null));
      m.input(0, hold(90)); // stands ready for the cut to come
      run(m, 0.6);
      for (let i = 0; i < pushes; i++) { m.input(2, hold(0)); run(m, 1.5); }
      // Pushed towards the edge with plain hits of the match itself.
      (m as unknown as { mid: number }).mid = pushes * 0.8;
      const was = out(m, 0);
      m.input(2, cut(0));
      const ev = run(m, 1);
      expect(facts(ev), `${pushes}`).toMatchObject([{ slot: 2, came: 'blocked', full: true, push: 0 }]);
      expect(see(m).phase).toBe('fight');
      expect(see(m).fighters[1].charge).toBe(0);
      expect(see(m).fighters[0].charge).toBe(1);
      const safe = DECK.reach[0] - CHARGE.safe;
      expect(out(m, 0)).toBeCloseTo(Math.max(was, Math.min(was + CHARGE.slide, safe)), 0);
      expect(out(m, 0)).toBeLessThan(DECK.reach[0]);
    }
  });

  it('is empty again in the next round', () => {
    const m = fight(make());
    blocks(m, 2);
    m.input(2, hold(null));
    pushOff(m);
    until(m, (v) => v.round === 2);
    expect(see(m).fighters.map((f) => f.charge)).toEqual([0, 0]);
  });
});

describe('a perfect block', () => {
  /** Slot 2 turns into the way of a swing so long before it. */
  const turned = (before: number, from: Line | null = 0): { m: SwordMatch; ev: GameEvent[] } => {
    const m = fight(make());
    m.input(2, hold(from));
    run(m, 1);
    m.input(2, hold(90));
    run(m, before);
    m.input(0, cut(0));
    return { m, ev: run(m, 0.5) };
  };

  it.each([[0, true], [0.15, true], [0.35, true], [0.6, false]])('is one that got there %f s before: %s', (before, timely) => {
    const { m, ev } = turned(before);
    expect(words(ev)).toEqual([timely ? 'PERFECT BLOCK!' : 'BLOCK! HIT NOW']);
    expect(ev.find((e) => e.type === 'strike')).toMatchObject({ strike: { came: 'blocked', timely } });
    expect(out(m, 0)).toBeCloseTo(DECK.gap + (timely ? TIMELY.slide : 0), 1);
    expect(see(m).fighters[1].charge).toBe(1);
  });

  it('is none when the guard was right all along, though the hand moved a little', () => {
    const m = fight(make());
    m.input(2, hold(90));
    run(m, 1);
    m.input(2, { kind: 'hold', x: 0.1, y: 1 });
    run(m, 0.05);
    m.input(0, cut(0));
    expect(words(run(m, 0.5))).toEqual(['BLOCK! HIT NOW']);
  });

  it('stuns for longer, while time slows down for everyone', () => {
    const real = (before: number): number => {
      const { m } = turned(before);
      let sec = 0.5;
      for (; see(m).fighters[0].stun > 0; sec += 1 / 120) m.step(1 / 120);
      return sec;
    };
    expect(TIMELY.stun).toBeGreaterThan(STUN);
    expect(real(0.1) - real(0.6)).toBeGreaterThan(TIMELY.stun - STUN);
  });
});

describe('a tired arm', () => {
  it('pushes less with every swing that comes soon after the last, and is fresh again after a rest or a block', () => {
    const m = fight(make());
    const push = (): number => { m.input(0, cut(0, 0.5)); return run(m, 0.5).flatMap((e) => (e.type === 'strike' ? [e.strike.push] : []))[0]!; };
    const got = [push(), push(), push()];
    expect(got[0]).toBeCloseTo(pushOf(0.5), 6);
    expect(got[1]!).toBeLessThan(got[0]! - 0.03);
    expect(got[2]!).toBeLessThan(got[1]! - 0.03);
    run(m, 3);
    expect(push()).toBeCloseTo(pushOf(0.5), 6);
    push();
    m.input(0, hold(90));
    run(m, 0.5);
    m.input(2, cut(0));
    run(m, 0.5);
    expect(push()).toBeCloseTo(pushOf(0.5, 1.5), 6);
  });

  it('is no more tired after a whole round of waving than after a few swings', () => {
    const m = fight(make());
    for (let i = 0; i < 60 && see(m).phase === 'fight'; i++) { m.input(0, stab); m.input(2, stab); m.input(0, cut(0, 0)); run(m, 0.2); }
    run(m, 3);
    if (see(m).phase !== 'fight') until(m, (v) => v.phase === 'fight');
    m.input(0, cut(0, 0.5));
    expect(run(m, 0.5).find((e) => e.type === 'strike')).toMatchObject({ strike: { push: pushOf(0.5), wild: false } });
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
    run(m, 41.4);
    for (let i = 0; i < 3; i++) { m.input(0, cut(0, 1)); run(m, i < 2 ? 1 : 0.5); } // 3.35 m out, on a deck of 3.5
    expect(see(m).phase).toBe('fight');
    const ev = until(m, (v) => v.phase !== 'fight', 3);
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

describe('someone who is hit off the deck', () => {
  /** The last hit of a round: `edge` m from the edge, along `way`. */
  const last = (o: { x: number; y: number; strength?: number; full?: boolean; slot?: 0 | 2; won?: number; b?: Who }): { m: SwordMatch; ev: GameEvent[] } => {
    const m = fight(make({ b: o.b }));
    const by = o.slot ?? 0;
    const inside = m as unknown as { mid: number; won: number[]; two: { charge: number }[] };
    inside.mid = (by === 0 ? -1 : 1) * 2.3;
    inside.won = [o.won ?? 0, o.won ?? 0];
    if (o.full) inside.two[by / 2]!.charge = CHARGE.blocks;
    m.input(by, { kind: 'cut', x: o.x, y: o.y, strength: o.strength ?? 1 });
    return { m, ev: until(m, (v) => v.phase === 'fall') };
  };
  const lands = (o: Parameters<typeof last>[0]) => {
    const { m } = last(o);
    const ev = run(m, 3);
    return (ev.find((e) => e.type === 'fx' && e.name === 'splash') as { pos: { x: number; y: number; z: number } }).pos;
  };

  it('flies the way the cut went, as either of them sees it', () => {
    expect(lands({ x: 1, y: 0 }).x).toBeGreaterThan(0.8);
    expect(lands({ x: -1, y: 0 }).x).toBeLessThan(-0.8);
    expect(lands({ x: 0, y: -1 }).x).toBeCloseTo(0, 9);
    expect(lands({ x: 1, y: 0, slot: 2 }).x).toBeCloseTo(-lands({ x: 1, y: 0 }).x, 9);
    expect(lands({ x: 0, y: 1 }).z).toBeLessThan(lands({ x: 0, y: -1 }).z); // up lifts them, so it is further
  });

  it('flies further with a stronger cut, furthest with a full sword, and then turns over', () => {
    const far = [{ strength: 0.3 }, { strength: 1 }, { strength: 1, full: true }].map((o) => -lands({ x: 1, y: 0, ...o }).z);
    expect(far[1]!).toBeGreaterThan(far[0]! + 0.5);
    expect(far[2]!).toBeGreaterThan(far[1]! + 0.3);
    expect(see(last({ x: 1, y: 0 }).m).fighters[1].thrown).toMatchObject({ flip: false });
    expect(see(last({ x: 1, y: 0, full: true }).m).fighters[1].thrown).toMatchObject({ flip: true });
  });

  it('is shown again only when that won the match, with a person there', () => {
    const { m } = last({ x: 1, y: 0 });
    const seen: (number | null)[] = [];
    while (see(m).phase === 'fall') { m.step(1 / 60); seen.push(see(m).replay); }
    expect(new Set(seen)).toEqual(new Set([null]));
    const { m: end } = last({ x: 1, y: 0, won: 1 });
    const again: number[] = [];
    const ev: GameEvent[] = [];
    while (see(end).phase === 'fall') { ev.push(...end.step(1 / 60)); const { replay } = see(end); if (replay !== null) again.push(replay); }
    expect(again.length / 60).toBeCloseTo(REPLAY.sec, 0);
    expect(again.every((k, i) => i === 0 || k >= again[i - 1]!)).toBe(true);
    // The blow and the splash are seen and heard again, but count once.
    expect(ev.filter((e) => e.type === 'fx').map((e) => e.name)).toEqual(['splash', 'hit', 'splash']);
    expect(ev.filter((e) => e.type === 'point' || e.type === 'match').map((e) => e.type)).toEqual(['point', 'match']);
    expect(end.view.winner).toBe(0);
  });

  it('is not shown again any longer than someone wants to see it', () => {
    const { m } = last({ x: 1, y: 0, won: 1 });
    until(m, (v) => v.replay !== null);
    run(m, 0.5);
    m.input(0, cut(0));
    run(m, 0.1);
    expect(see(m).replay).not.toBeNull(); // still swinging from the fight
    run(m, 0.6);
    m.input(2, cut(0));
    run(m, 0.05);
    expect(see(m).phase).toBe('over');
  });
});

describe('the clock of the replay', () => {
  it('goes from before the blow to after the longest flight, never back, and slowest through the blow', () => {
    const at = Array.from({ length: 301 }, (_, i) => replayAt(i / 300));
    expect(at[0]).toBeCloseTo(-REPLAY.before);
    expect(at.at(-1)).toBeGreaterThan(1.35);
    const speed = at.slice(1).map((t, i) => t - at[i]!);
    expect(Math.min(...speed)).toBeGreaterThan(0);
    const slowest = at[speed.indexOf(Math.min(...speed)) + 1]!;
    expect(slowest).toBeGreaterThan(-0.01);
    expect(slowest).toBeLessThan(0.13);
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
      expect(words(ev).filter((w) => w === 'HIT!' || w === 'GLANCED' || w === 'COUNTER!' || w === 'MIGHTY HIT!')).toEqual([]);
      blocks += words(ev).filter((w) => w === 'BLOCK! HIT NOW' || w === 'PERFECT BLOCK!').length;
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

  /** A match against a computer with other habits. */
  const like = (skill: Partial<Skill>, seed: number): SwordMatch => {
    const m = make({ b: 'ai', seed });
    Object.assign(m, { skill: { ...(m as unknown as { skill: Skill }).skill, ...skill } });
    return fight(m);
  };

  it('may turn its cut into another one on its way, with time enough to follow the yellow line', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = like({ feints: 1 }, seed);
      until(m, (v) => v.help?.cover != null);
      const first = see(m).help!.cover;
      const ev = until(m, (v) => v.help!.cover !== first);
      expect(ev.filter((e) => e.type === 'fx' && e.name === 'feint')).toHaveLength(1);
      expect(see(m).help!.cover).not.toBeNull();
      let sec = 0;
      for (; see(m).fighters[1].fast === 0; sec += 1 / 120) m.step(1 / 120);
      expect(sec).toBeGreaterThan(0.55);
    }
  });

  it('may cut twice when the first cut got through, but not when it was blocked', () => {
    const second = (blocked: boolean): number => {
      let quick = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const m = like({ doubles: 1, feints: 0, answers: 0 }, seed);
        until(m, (v) => v.help?.cover != null);
        m.input(0, hold(blocked ? see(m).help!.cover as Line : null));
        until(m, (v) => v.help?.cover == null && v.fighters[1].fast === 0);
        run(m, 0.4);
        if (see(m).help?.cover != null) quick++;
      }
      return quick;
    };
    expect(second(false)).toBe(20);
    expect(second(true)).toBe(0);
  });

  it('shows a sword that has just filled up before it cuts with it', () => {
    const m = like({ answers: 1 }, 6);
    const across = (): void => { until(m, (v) => v.fighters[1].guard !== null && v.fighters[0].stun === 0); m.input(0, cut(((past(m) + 90) % 180) as Line)); };
    (m as unknown as { two: { charge: number }[] }).two[1]!.charge = CHARGE.blocks - 1;
    across();
    const ev = run(m, 0.3);
    expect(ev.find((e) => e.type === 'toast')).toMatchObject({ text: 'BLOCKED', note: expect.stringContaining('full') as string });
    expect(see(m).fighters[1].charge).toBe(CHARGE.blocks);
    expect(see(m).help!.cover).toBeNull();
  });

  it('says when a turn of the sword would be a perfect block, and is right', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = like({ feints: 0, sees: 0 }, seed);
      until(m, (v) => v.help?.now === true);
      const { cover } = see(m).help!;
      m.input(0, hold(cover as Line));
      const ev = run(m, 0.5);
      expect(words(ev)[0]).toBe('PERFECT BLOCK!');
    }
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
