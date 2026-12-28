import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { MatchSession } from '../../../src/core/session.ts';
import { rightAim } from '../../../src/games/archery/ai.ts';
import { archeryRules } from '../../../src/games/archery/index.ts';
import { balloonAt } from '../../../src/games/archery/course.ts';
import { ArcheryMatch, type ArcheryView } from '../../../src/games/archery/match.ts';
import { bestShot, PLAIN, seedOf } from './play.ts';
import { badmintonRules } from '../../../src/games/badminton/index.ts';
import { tennisRules } from '../../../src/games/tennis/index.ts';

const match = (o: Partial<GameConfig> = {}): ArcheryMatch =>
  new ArcheryMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: PLAIN, ...o });
const people = { controllers: { 0: 'human', 2: 'human' } } as const;
const view = (m: ArcheryMatch): ArcheryView => m.view.scene as ArcheryView;
const DT = 1 / 60;

function until(m: ArcheryMatch, stop: () => boolean, dt = DT, sec = 60): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; !stop(); t += dt) {
    if (t > sec) throw new Error(`still ${view(m).phase} after ${sec} s`);
    events.push(...m.step(dt));
  }
  return events;
}
const run = (m: ArcheryMatch, sec: number, dt = DT): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(sec / dt); i++) events.push(...m.step(dt));
  return events;
};
const toAim = (m: ArcheryMatch): void => { until(m, () => view(m).phase === 'aim' || view(m).phase === 'over'); };
/** Whoever's turn it is shoots a ten, or `off` degrees beside it, and the arrow lands. */
function loose(m: ArcheryMatch, off = 0): GameEvent[] {
  toAim(m);
  const v = view(m);
  const aim = rightAim(v.spec, v.wind, clockOf(m));
  m.input(v.slot, { kind: 'loose', pull: 1, yaw: aim.yaw + off, pitch: aim.pitch });
  return until(m, () => view(m).phase === 'show');
}
/** The match's own clock, read off the moving target's formula is not possible, so it is asked for. */
const clockOf = (m: ArcheryMatch): number => view(m).clock;
const scores = (m: ArcheryMatch, slot: number): readonly (readonly number[])[] => view(m).scores.get(slot)!;
const toasts = (events: GameEvent[]): string[] => events.flatMap((e) => (e.type === 'toast' ? [e.text] : []));
const names = (events: GameEvent[]): string[] => events.flatMap((e) => (e.type === 'fx' ? [e.name] : []));

describe('a turn', () => {
  it('goes from aiming to the flight, the show and the next arrow', () => {
    const m = match(people);
    expect(view(m)).toMatchObject({ phase: 'aim', slot: 0, target: 0, arrow: 0, pull: null, flying: null });
    m.input(0, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
    expect(names(m.step(DT))).toContain('loose');
    expect(view(m)).toMatchObject({ phase: 'fly' });
    expect(view(m).flying!.pos.z).toBeLessThan(0);
    until(m, () => view(m).phase === 'show');
    expect(view(m).flying).toBeNull();
    toAim(m);
    expect(view(m)).toMatchObject({ slot: 0, arrow: 1 });
  });

  it('is three arrows, and another player starts at each target', () => {
    const m = match({ ...people, mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'human' }, slots: [0, 1, 2] });
    const order: number[] = [];
    while (view(m).phase !== 'over') { order.push(view(m).slot); loose(m); toAim(m); }
    const three = (s: number): number[] => [s, s, s];
    expect(order).toEqual([0, 1, 2, 1, 2, 0, 2, 0, 1].flatMap(three));
  });

  it('has the same wind for everyone, from the beginning of each turn, whatever they do in it', () => {
    const m = match({ ...people, length: 4 });
    const blown = new Map<string, number[]>();
    for (let target = 0; target < 4; target++) for (const _ of [0, 1]) {
      const { slot } = view(m);
      const winds: number[] = [];
      for (let i = 0; i < 40; i++) { // a look every quarter of a second, and arrows in between at other times for each
        winds.push(view(m).wind);
        if (i === 6 + slot && view(m).phase === 'aim') m.input(slot, { kind: 'loose', pull: 1, yaw: 20, pitch: 0 });
        run(m, 0.25, 1 / 120);
      }
      blown.set(`${slot} ${target}`, winds);
      while (view(m).slot === slot && view(m).target === target && view(m).phase !== 'over') { loose(m, 20); toAim(m); }
    }
    // A turn may begin in the middle of a step, so the looks are not at quite the same moments.
    for (const k of [0, 1, 2, 3]) blown.get(`0 ${k}`)!.forEach((w, i) => expect(Math.abs(w - blown.get(`2 ${k}`)![i]!)).toBeLessThan(0.06));
    expect(new Set(blown.get('0 0'))).toEqual(new Set([0]));
    expect(Math.max(...blown.get('0 3')!.map(Math.abs))).toBeGreaterThan(4);
  });

  it('lets an arrow fly in the wind of the moment it left, and shows half a second before what comes', () => {
    const m = match({ ...people, length: 4 });
    while (view(m).target < 3) { loose(m, 20); toAim(m); }
    until(m, () => Math.abs(view(m).coming) > Math.abs(view(m).wind) + 1);
    const soon = view(m).coming;
    run(m, 0.5, 1 / 120);
    expect(view(m).wind).toBeCloseTo(soon, 6);
    const { wind, slot } = view(m);
    expect(view(m).flew).toBeNull();
    m.input(slot, { kind: 'loose', pull: 1, yaw: 0, pitch: 4 });
    const events = until(m, () => view(m).phase === 'show');
    expect(events.find((e) => e.type === 'arrow')).toMatchObject({ arrow: { wind } });
    run(m, 0.5);
    expect(view(m).flew).toBe(wind);
    expect(view(m).wind).not.toBe(wind);
    toAim(m);
    expect(view(m).flew).toBeNull();
  });

  it('counts what the arrow hit, and keeps it in the target until everyone has shot', () => {
    const m = match(people);
    const events = loose(m);
    expect(toasts(events)).toEqual(['BULLSEYE!']);
    expect(names(events)).toEqual(expect.arrayContaining(['thud', 'ten']));
    expect(view(m).result).toMatchObject({ points: 10, stuck: true });
    expect(toasts(loose(m, 1))).toEqual(['7 points']); // 26 cm aside at 15 m
    expect(toasts(loose(m, 20))).toEqual(['Miss']);
    expect(scores(m, 0)[0]).toEqual([10, 7, 0]);
    toAim(m);
    expect(view(m)).toMatchObject({ slot: 2, target: 0, arrow: 0 });
    expect(view(m).stuck).toHaveLength(2);
    expect(view(m).lost).toHaveLength(1);
    for (let i = 0; i < 3; i++) loose(m);
    toAim(m);
    expect(view(m)).toMatchObject({ target: 1, slot: 2, stuck: [], lost: [] });
  });

  it('celebrates three tens at a target', () => {
    const m = match(people);
    expect([loose(m), loose(m), loose(m)].flatMap(toasts)).toEqual(['BULLSEYE!', 'BULLSEYE!', 'THREE IN A ROW!']);
  });
});

describe('the shooter\u2019s phone', () => {
  const buzzes = (events: GameEvent[]): GameEvent[] => events.filter((e) => e.type === 'buzz');

  it('buzzes for a hit, by its ring, and for a ten in its own way, but not for a miss', () => {
    const m = match(people);
    expect(buzzes(loose(m))).toEqual([{ type: 'buzz', slot: 0, kind: 'ten', quality: 'perfect' }]);
    expect(buzzes(loose(m, 0.6))).toEqual([{ type: 'buzz', slot: 0, kind: 'arrow', quality: 'perfect' }]); // 16 cm: an 8 or a 9
    expect(buzzes(loose(m, 1.5))).toEqual([{ type: 'buzz', slot: 0, kind: 'arrow', quality: 'good' }]);
    expect(buzzes(loose(m, 2.8))).toEqual([{ type: 'buzz', slot: 2, kind: 'arrow', quality: 'weak' }]);
    expect(buzzes(loose(m, 20))).toEqual([]);
  });

  it('does not buzz for the computer', () => {
    const m = match({ controllers: {} });
    expect(buzzes(until(m, () => view(m).phase === 'show'))).toEqual([]);
  });
});

describe('the keys', () => {
  const hold = { kind: 'keys', x: 0, y: 0, pull: true } as const;
  const none = { kind: 'keys', x: 0, y: 0, pull: false } as const;

  it('pull the string, aim slowly and then faster, and let go', () => {
    const m = match(people);
    m.input(0, { ...hold, x: 1 });
    run(m, 0.1);
    const early = view(m).aim.yaw;
    expect(early).toBeGreaterThan(0.05);
    expect(early).toBeLessThan(0.3);
    run(m, 1.4);
    expect(view(m).pull).toBe(1);
    expect(view(m).aim.yaw).toBeGreaterThan(6);
    m.input(0, { ...hold, y: 1 });
    run(m, 0.2);
    expect(view(m).aim.pitch).toBeGreaterThan(0.2);
    m.input(0, none);
    expect(view(m).phase).toBe('fly');
  });

  it('put the arrow back when the page loses the keyboard', () => {
    const m = match(people);
    m.input(0, hold);
    run(m, 1);
    m.input(0, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    m.input(0, none);
    run(m, 1);
    expect(view(m)).toMatchObject({ phase: 'aim', arrow: 0, pull: null });
    m.input(0, hold);
    run(m, 1);
    expect(view(m).pull).toBe(1);
  });

  it('cost no arrow when let go too soon', () => {
    const m = match(people);
    m.input(0, hold);
    run(m, 0.1);
    m.input(0, none);
    run(m, 1);
    expect(view(m)).toMatchObject({ phase: 'aim', arrow: 0, pull: null, aim: { yaw: 0, pitch: 0 } });
  });

  it('held since someone else\u2019s turn pull nothing until pressed again', () => {
    const m = match(people);
    for (let i = 0; i < 3; i++) loose(m);
    m.input(2, hold); // still in the show
    toAim(m);
    run(m, 1);
    expect(view(m)).toMatchObject({ slot: 2, phase: 'aim', pull: null });
    m.input(2, none);
    m.input(2, hold);
    run(m, 1);
    expect(view(m).pull).toBe(1);
  });

  it('do nothing for the one whose turn it is not', () => {
    const m = match(people);
    m.input(2, { ...hold, x: 1 });
    m.input(2, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
    run(m, 1);
    expect(view(m)).toMatchObject({ slot: 0, phase: 'aim', pull: null });
  });
});

describe('a phone\u2019s bow', () => {
  it('moves the string and the aim, can be let down, and shoots where it was aimed', () => {
    const m = match(people);
    m.input(0, { kind: 'draw', pull: 0.6, yaw: 3, pitch: -1 });
    expect(view(m)).toMatchObject({ pull: 0.6, aim: { yaw: 3, pitch: -1 } });
    m.input(0, { kind: 'draw', pull: null, yaw: 0, pitch: 0 });
    expect(view(m)).toMatchObject({ pull: null, phase: 'aim' });
    m.input(0, { kind: 'loose', pull: 0.1, yaw: 3, pitch: -1 });
    expect(view(m).phase).toBe('aim');
    m.input(0, { kind: 'loose', pull: 0.7, yaw: 3, pitch: -1 });
    expect(view(m)).toMatchObject({ phase: 'fly', aim: { yaw: 3, pitch: -1 } });
  });

  it('cannot shoot with numbers that are none', () => {
    const m = match(people);
    m.input(0, { kind: 'loose', pull: NaN, yaw: NaN, pitch: 0 });
    m.input(0, { kind: 'draw', pull: 5, yaw: Infinity, pitch: -900 });
    run(m, 0.1);
    expect(view(m).phase).toBe('aim');
    expect(view(m).pull).toBe(1);
    expect(Math.abs(view(m).aim.yaw) + Math.abs(view(m).aim.pitch)).toBeLessThan(200);
  });
});

describe('a pause', () => {
  it('puts the arrow back, and stops the target', () => {
    const m = match(people);
    m.input(0, { kind: 'draw', pull: 1, yaw: 2, pitch: 0 });
    m.setPaused(true);
    const { clock } = view(m);
    run(m, 1);
    m.input(0, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
    expect(view(m)).toMatchObject({ phase: 'aim', pull: null, clock });
    m.setPaused(false);
    run(m, 1);
    expect(view(m)).toMatchObject({ phase: 'aim', arrow: 0, pull: null });
  });

  it('said again every frame, as a session does, does not let go of the string', () => {
    const s = new MatchSession(archeryRules, { mode: 'singles', length: 3, controllers: people.controllers, difficulty: 'normal', seed: 1 }, {});
    s.input(0, { kind: 'keys', x: 0, y: 0, pull: true });
    for (let i = 0; i < 70; i++) s.step(DT);
    expect((s.view.scene as ArcheryView).pull).toBe(1);
  });
});

describe('the computer', () => {
  const afterMine = (seed: number, o: Partial<GameConfig> = {}): ArcheryMatch => {
    const m = match({ seed, ...o });
    for (let i = 0; i < 3; i++) loose(m);
    toAim(m);
    return m;
  };

  it('pulls, aims and shoots in about 3 s an arrow', () => {
    const m = afterMine(1);
    expect(view(m)).toMatchObject({ slot: 2, human: false });
    expect(m.view.skippable).toBe(true);
    let sec = 0;
    until(m, () => { sec += DT; return view(m).slot !== 2 || view(m).target !== 0; });
    expect(sec / 3).toBeGreaterThan(2.4);
    expect(sec / 3).toBeLessThan(3.9);
    expect(scores(m, 2)[0]).toHaveLength(3);
  });

  it('scores the same skipped at any moment, and what comes next is the same', () => {
    for (const seed of [1, 2, 3]) {
      const seen = afterMine(seed);
      const turn = (m: ArcheryMatch): boolean => view(m).target === 0;
      until(seen, () => !turn(seen));
      const clock = clockOf(seen);
      for (const after of [0, 0.4, 1.8, 2.2, 3.1, 5, 8, 9.7]) {
        const m = afterMine(seed);
        run(m, after);
        if (!turn(m)) continue;
        m.input(0, { kind: 'skip' });
        const events = m.step(DT);
        expect(scores(m, 2)[0], `seed ${seed}, after ${after}`).toEqual(scores(seen, 2)[0]);
        expect(view(m)).toMatchObject({ target: 1, slot: 2, arrow: 0, phase: 'aim' });
        expect(Math.abs(clockOf(m) - clock)).toBeLessThan(0.05);
        const sum = scores(seen, 2)[0]!.reduce((a, b) => a + b, 0);
        expect(toasts(events)).toEqual([`Computer: ${sum} points`]);
        expect(names(events)).toEqual([]);
      }
    }
  });

  it('skipped, leaves the person\u2019s next turn alone', () => {
    const m = afterMine(1);
    m.input(0, { kind: 'skip' });
    m.step(DT); // at target 2 the computer starts
    m.input(0, { kind: 'skip' });
    m.step(DT);
    expect(view(m)).toMatchObject({ target: 1, slot: 0, arrow: 0, phase: 'aim' });
    m.input(0, { kind: 'skip' });
    run(m, 1);
    expect(view(m)).toMatchObject({ slot: 0, arrow: 0, phase: 'aim' });
  });

  it('is skipped by the swing key too, but not by one pressed as its turn began', () => {
    const swing = { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' } as const;
    const m = afterMine(1);
    m.input(0, swing);
    m.step(DT);
    expect(view(m)).toMatchObject({ slot: 2, target: 0 });
    run(m, 0.6);
    m.input(0, swing);
    m.step(DT);
    expect(view(m).target).toBe(1);
  });

  it('takes over in the middle of a pull, and starts afresh', () => {
    const m = match(people);
    m.input(0, { kind: 'draw', pull: 1, yaw: 4, pitch: 0 });
    m.setController(0, 'ai');
    expect(view(m)).toMatchObject({ phase: 'aim', pull: null, arrow: 0, human: false });
    until(m, () => view(m).phase === 'show');
    expect(scores(m, 0)[0]).toHaveLength(1);
    m.setController(0, 'human');
    toAim(m);
    run(m, 5);
    expect(view(m)).toMatchObject({ phase: 'aim', slot: 0, arrow: 1 });
  });

  it('is told of, when skipped, with the points of its own arrows only', () => {
    const m = match(people);
    loose(m);
    loose(m);
    toAim(m);
    m.setController(0, 'ai');
    m.input(2, { kind: 'skip' });
    const events = m.step(DT);
    expect(scores(m, 0)[0]).toHaveLength(3);
    expect(toasts(events)).toEqual([`Computer: ${scores(m, 0)[0]![2]} points`]);
  });

  it('gives the turn back to someone who returned, though another skips', () => {
    const s = new MatchSession(archeryRules, { mode: 'singles', length: 3, controllers: people.controllers, difficulty: 'normal', seed: 1 }, { 0: 'Ann', 2: 'Bob' });
    const scene = (): ArcheryView => s.view.scene as ArcheryView;
    const go = (stop: () => boolean): void => { for (let t = 0; !stop(); t += DT) { if (t > 30) throw new Error('stuck'); s.step(DT); } };
    s.left(0);
    go(() => scene().phase === 'fly'); // the computer's first arrow for Ann
    expect(s.phoneState(2).bow).toBe('skip');
    s.joined(0, 'Ann');
    expect(s.phoneState(2).bow).toBe('watch');
    s.input(2, { kind: 'skip' });
    go(() => scene().phase === 'aim');
    s.step(DT);
    expect(scene()).toMatchObject({ slot: 0, arrow: 1, human: true });
    expect(s.phoneState(0).bow).toBe('shoot');
  });

  it('cannot be skipped when only computers play', () => {
    expect(match({ controllers: {}, mode: 'doubles' }).view.skippable).toBe(false);
  });
});

describe('the end', () => {
  it('comes after the last arrow, with the highest total winning', () => {
    const m = match(people);
    const events: GameEvent[] = [];
    while (view(m).phase !== 'over') {
      events.push(...loose(m, view(m).slot === 0 ? 0 : 1.2), ...until(m, () => view(m).phase !== 'show'));
    }
    expect(m.view.totals!.get(0)).toBe(100);
    expect(m.view.winners).toEqual([0]);
    expect(events.filter((e) => e.type === 'match')).toEqual([{ type: 'match', team: 0 }]);
    expect(m.view.resultLabel).toBe(`100 \u2013 ${m.view.totals!.get(2)}`);
    expect(m.step(1)).toEqual([]);
  });

  it('can be a draw', () => {
    const m = match({ ...people, length: 2 });
    while (view(m).phase !== 'over') { loose(m); toAim(m); }
    expect(m.view.winners).toEqual([0, 2]);
  });

  it.each([2, 3, 4])('comes for four computers at %i targets', (length) => {
    const m = match({ mode: 'doubles', controllers: {}, length });
    until(m, () => m.view.winner !== null, 1 / 30, 300);
    for (const s of [0, 1, 2, 3]) expect(scores(m, s).map((l) => l.length)).toEqual(Array(length).fill(3));
  });
});

describe('a ten in slow motion', () => {
  /** How long an arrow is in the air on the page, and by its own time, s. */
  function flight(off: number, dt = 1 / 240, target = 0): { page: number; own: number; points: number } {
    const m = match(people);
    while (view(m).target < target) loose(m);
    toAim(m);
    const v = view(m);
    const aim = rightAim(v.spec, v.wind, v.clock);
    m.input(v.slot, { kind: 'loose', pull: 1, yaw: aim.yaw + off, pitch: aim.pitch });
    let [page, own, clock] = [0, 0, v.clock];
    for (;;) {
      m.step(dt);
      page += dt;
      const now = view(m);
      expect(now.clock).toBeGreaterThanOrEqual(clock);
      expect(now.clock - clock).toBeLessThanOrEqual(dt + 1 / 120 + 1e-9);
      if (now.phase === 'show') return { page, own, points: now.result!.points };
      expect(now.t).toBeGreaterThanOrEqual(own);
      [own, clock] = [now.t, now.clock];
    }
  }

  it.each([0, 1, 2])('makes the end of its flight last less than half a second longer, at target %i', (target) => {
    const ten = flight(0, 1 / 240, target);
    expect(ten.points).toBe(10);
    expect(ten.page - ten.own).toBeGreaterThan(0.3);
    expect(ten.page - ten.own).toBeLessThan(0.5);
  });

  it('is for a ten only', () => {
    const other = flight(0.8);
    expect(other.points).toBeLessThan(10);
    expect(other.points).toBeGreaterThan(0);
    expect(other.page - other.own).toBeLessThan(0.02);
  });

  it('waits in a pause, and goes on where it was', () => {
    const [m, still] = [match(people), match(people)];
    for (const x of [m, still]) {
      const aim = rightAim(view(x).spec, 0, 0);
      x.input(0, { kind: 'loose', pull: 1, ...aim });
      run(x, 0.3, 1 / 120);
      expect(view(x).phase).toBe('fly');
    }
    m.setPaused(true);
    run(m, 2, 1 / 120);
    m.setPaused(false);
    for (let i = 0; i < 60; i++) {
      expect(view(m)).toEqual(view(still));
      expect(m.step(1 / 120)).toEqual(still.step(1 / 120));
    }
  });
});

it.each([[['', 'balloons', 'hedge']], [['', 'still', 'swing']], [['', '', 'slide']]] as const)('plays the same at any frame rate, with %j', (kinds) => {
  const play = (steps: (i: number) => number): unknown => {
    const m = match({ controllers: {}, mode: 'doubles', length: 4, seed: seedOf(kinds) });
    for (let i = 0; m.view.winner === null; i++) m.step(steps(i));
    return [0, 1, 2, 3].map((s) => scores(m, s));
  };
  const at60 = play(() => 1 / 60);
  expect(play(() => 1 / 30)).toEqual(at60);
  expect(play(() => 1 / 144)).toEqual(at60);
  expect(play((i) => [0.003, 0.05, 0.0167, 0.031][i % 4]!)).toEqual(at60);
});

it('is shown on a phone without a bowling lane', () => {
  const s = new MatchSession(archeryRules, { mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann' });
  expect(s.phoneState(0)).not.toHaveProperty('lane');
  expect(s.phoneState(0).debug).toBe(false);
});

it('gives the other sports nothing they trip over', () => {
  for (const rules of [tennisRules, badmintonRules]) {
    const m = rules.createMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    m.input(0, { kind: 'keys', x: 1, y: 0, pull: true });
    m.input(0, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
    expect(() => m.step(DT)).not.toThrow();
    expect(m.view.serveWaitSlot).toBe(0);
  }
});

describe('an archer at another screen', () => {
  /** The first arrow at the target that sways, aimed at where it was `late` s ago; `said`: whether the match knows. */
  function shot(late: number, age: number, said: boolean) {
    const m = match(people);
    while (view(m).target < 2) loose(m);
    toAim(m);
    run(m, 1.3 - late - age, 1 / 120);
    const seen = view(m).wind;
    run(m, late + age, 1 / 120);
    const v = view(m);
    if (said) m.setReach(v.slot, { delay: late, transit: 0.3, waits: true, stands: true });
    const aim = rightAim(v.spec, seen, v.clock - late - age);
    m.input(v.slot, { kind: 'loose', pull: 1, yaw: aim.yaw, pitch: aim.pitch, phone: { hold: 'upright', shake: 0, jerk: 0, sec: 2, ageSec: age } });
    let last = view(m);
    until(m, () => { if (view(m).phase === 'fly') last = view(m); return view(m).phase === 'show'; }, 1 / 120);
    return { v: view(m), last };
  }
  it('hits what they aimed at, however late they saw it', () => {
    for (const [late, age] of [[0.1, 0.05], [0.3, 0.2], [0.5, 0.3]] as const) {
      const { v } = shot(late, age, true);
      expect(v.result!.points).toBe(10);
      expect(v.result!.missCm).toBeLessThanOrEqual(1); // as far as the target goes in one step
    }
    expect(shot(0.5, 0.3, false).v.result!.missCm).toBeGreaterThan(20);
  });
  it('has their arrow fly in the wind that they saw', () => {
    const m = match({ ...people, length: 4 });
    while (view(m).target < 3) { loose(m, 20); toAim(m); }
    until(m, () => Math.abs(view(m).coming) > Math.abs(view(m).wind) + 1.5, 1 / 120);
    const { wind, slot } = view(m);
    m.setReach(slot, { delay: 0.3, transit: 0.3, waits: true, stands: true });
    run(m, 0.5, 1 / 120);
    expect(Math.abs(view(m).wind - wind)).toBeGreaterThan(1);
    m.input(slot, { kind: 'loose', pull: 1, yaw: 0, pitch: 4, phone: { hold: 'upright', shake: 0, jerk: 0, sec: 2, ageSec: 0.2 } });
    m.step(1 / 120);
    expect(view(m).flew).toBeCloseTo(wind, 6);
  });
  it('sees the arrow fly to where the target is by then', () => {
    const { last, v } = shot(0.5, 0.3, true);
    const d = Math.hypot(last.flying!.pos.x - v.centre.x, last.flying!.pos.y - v.centre.y);
    expect(d).toBeLessThan(0.1);
  });
});

/** The one whose turn it is shoots for the most that is left there. */
function best(m: ArcheryMatch): GameEvent[] {
  toAim(m);
  m.input(view(m).slot, { kind: 'loose', ...bestShot(view(m)) });
  return until(m, () => view(m).phase === 'show');
}
const goTo = (m: ArcheryMatch, target: number, arrow = 0): void => { while (view(m).target < target || view(m).arrow < arrow) { loose(m, 20); toAim(m); } };

describe('the balloons', () => {
  const at = (o: Partial<GameConfig> = {}): ArcheryMatch => {
    const m = match({ ...people, seed: seedOf(['', 'balloons']), ...o });
    goTo(m, 1);
    return m;
  };

  it('pop, count what is written on them, and are gone; the arrow flies on and comes down', () => {
    const m = at();
    const events = best(m);
    expect(toasts(events)).toEqual(['POP! 10 points']);
    expect(names(events)).toEqual(expect.arrayContaining(['pop', 'ten']));
    expect(names(events)).not.toContain('thud');
    const { result, popped, spec, flying } = view(m);
    expect(result).toMatchObject({ points: 10, stuck: false, balloon: popped[0] });
    expect(spec.balloons![popped[0]!]!.points).toBe(10);
    expect(flying).toMatchObject({ to: 'ground' });
    expect(view(m).lost).toEqual([]);
    const from = flying!.pos.z;
    let far = from;
    until(m, () => { const { flying: f } = view(m); if (f) { expect(f.pos.z).toBeLessThanOrEqual(far); far = f.pos.z; } return f === null; });
    expect(far).toBeLessThan(from - 5);
    expect(view(m).phase).toBe('show');
    expect(view(m).lost).toHaveLength(1);
    expect([toasts(best(m)), toasts(best(m))].flat()).toEqual(['POP! 8 points', 'POP! 8 points']);
    expect(new Set(view(m).popped).size).toBe(3);
  });

  it('are all there again for the next player, also when a computer took over', () => {
    const m = at();
    const { slot } = view(m);
    best(m);
    m.setController(slot, 'ai');
    until(m, () => view(m).slot !== slot);
    expect(view(m)).toMatchObject({ target: 1, arrow: 0, popped: [] });
    expect(toasts(best(m))).toEqual(['POP! 10 points']);
    expect(scores(m, slot)[1]).toHaveLength(3);
  });

  it('are spoken of as a person\u2019s turn begins there, and only then', () => {
    const m = match({ ...people, seed: seedOf(['', 'balloons']) });
    const said: string[] = [];
    while (view(m).target < 2) said.push(...toasts(loose(m, 20)), ...toasts(until(m, () => view(m).phase === 'aim')));
    expect(said.filter((t) => t.startsWith('Small balloons'))).toHaveLength(2);
  });
});

describe('someone who skips the computer', () => {
  it('is still told what stands there, a little after its points, unless they have shot by then', () => {
    const at = (): ArcheryMatch => {
      const m = match({ seed: seedOf(['', 'balloons', 'hedge']) });
      for (let i = 0; i < 3; i++) loose(m, 20);
      toAim(m);
      for (const _ of [1, 2]) { m.input(0, { kind: 'skip' }); expect(toasts(m.step(DT))).toHaveLength(1); }
      expect(view(m)).toMatchObject({ target: 1, slot: 0 });
      return m;
    };
    const m = at();
    expect(toasts(run(m, 1))).toEqual([]);
    expect(toasts(run(m, 1))).toEqual(['Small balloons, more points']);
    expect(toasts(run(m, 3))).toEqual([]);
    const quick = at();
    expect(toasts(loose(quick, 20))).toEqual(['Miss']);
    expect(toasts(run(quick, 5))).toEqual([]);
  });

  it('is told its points with the golden arrow counted twice', () => {
    const m = match({ controllers: { 0: 'human', 2: 'ai' }, difficulty: 'hard' });
    while (view(m).target < 2 || view(m).slot !== 2) { if (view(m).human) loose(m, 20); else { m.input(0, { kind: 'skip' }); m.step(DT); } toAim(m); }
    m.input(0, { kind: 'skip' });
    const events = m.step(DT);
    const arrows = events.flatMap((e) => (e.type === 'arrow' ? [e.arrow] : []));
    expect(arrows.at(-1)).toMatchObject({ golden: true });
    expect(arrows.at(-1)!.points).toBeGreaterThan(0);
    expect(toasts(events)).toEqual([`Computer: ${arrows.reduce((sum, a) => sum + a.points * (a.golden ? 2 : 1), 0)} points`]);
  });
});

describe('the hedge', () => {
  const at = (): ArcheryMatch => {
    const m = match({ ...people, seed: seedOf(['', '', 'hedge']) });
    goTo(m, 2);
    return m;
  };

  it('keeps a low arrow, and lets a half pull over it to the middle', () => {
    const m = at();
    const { spec } = view(m);
    m.input(view(m).slot, { kind: 'loose', pull: 1, yaw: spec.yaw, pitch: 0 });
    expect(view(m).flying).toMatchObject({ to: 'hedge' });
    const events = until(m, () => view(m).phase === 'show');
    expect(toasts(events)).toEqual(['In the hedge']);
    expect(names(events)).toContain('rustle');
    expect(view(m).lost).toMatchObject([{ hedge: true }]);
    const { pos } = view(m).lost[0]!;
    expect(Math.hypot(pos.x, pos.z)).toBeGreaterThan(14.5);
    expect(Math.hypot(pos.x, pos.z)).toBeLessThan(15.5);
    expect(toasts(best(m))).toEqual(['BULLSEYE!']);
  });

  it('has the string go back and forth by key, slowly, so that it can be let go half way', () => {
    const m = at();
    const { slot } = view(m);
    m.input(slot, { kind: 'keys', x: 0, y: 0, pull: true });
    const pulls: number[] = [];
    for (let i = 0; i < 60 * 9; i++) { run(m, DT); pulls.push(view(m).pull!); }
    const steps = pulls.slice(1).map((p, i) => Math.abs(p - pulls[i]!));
    expect(Math.max(...steps)).toBeLessThan(0.01);
    expect(Math.max(...pulls)).toBeGreaterThan(0.98);
    expect(Math.min(...pulls.slice(200))).toBeGreaterThan(0.24);
    expect(Math.min(...pulls.slice(200))).toBeLessThan(0.27);
    until(m, () => Math.abs(view(m).pull! - 0.5) < 0.01);
    m.input(slot, { kind: 'keys', x: 0, y: 0, pull: false });
    expect(view(m).phase).toBe('fly');
  });
});

describe('the golden arrow', () => {
  const last = (length = 3): ArcheryMatch => {
    const m = match({ ...people, length });
    while (view(m).target < length - 1) { loose(m, 20); toAim(m); }
    loose(m);
    loose(m);
    return m;
  };

  it('is the last of each player, is spoken of, and counts double', () => {
    const m = last();
    expect(view(m).golden).toBe(false);
    expect(toasts(until(m, () => view(m).phase === 'aim'))).toEqual(['Golden arrow: double points']);
    expect(view(m)).toMatchObject({ golden: true, target: 2, arrow: 2 });
    const { slot } = view(m);
    const events = loose(m);
    expect(toasts(events)).toEqual(['GOLDEN BULLSEYE! 20 points']);
    expect(events.find((e) => e.type === 'arrow')).toMatchObject({ arrow: { points: 10, golden: true } });
    expect(events).toContainEqual({ type: 'buzz', slot, kind: 'ten', quality: 'perfect' });
    expect(scores(m, slot)[2]).toEqual([10, 10, 20]);
    expect(m.view.totals!.get(slot)).toBe(40);
    toAim(m);
    expect(view(m).golden).toBe(false);
    let golden = 0;
    while (view(m).phase !== 'over') { if (view(m).golden) golden++; loose(m); toAim(m); }
    expect(golden).toBe(1);
  });

  it.each([[2, 1], [3, 2], [4, 3]])('is at the last of %i targets', (length, target) => {
    const m = match({ ...people, length });
    const seen: string[] = [];
    while (view(m).phase !== 'over') { if (view(m).golden) seen.push(`${view(m).target} ${view(m).arrow}`); loose(m, 20); toAim(m); }
    expect(seen).toEqual([`${target} 2`, `${target} 2`]);
  });

  it('tells how its points come about, and is a miss like any other', () => {
    const some = last();
    const text = toasts(loose(some, 0.9))[0]!;
    const { points } = view(some).result!;
    expect(points).toBeLessThan(10);
    expect(text).toBe(`GOLDEN! 2 \u00d7 ${points} = ${2 * points} points`);
    const none = last();
    expect(toasts(loose(none, 20))).toEqual(['Miss']);
    expect(scores(none, view(none).slot)[2]).toEqual([10, 10, 0]);
  });
});

it('shoots what a player at another screen saw, on a swing and among balloons', () => {
  for (const [target, kinds] of [[1, ['', 'balloons']], [2, ['', '', 'swing']]] as const) {
    const m = match({ ...people, seed: seedOf(kinds) });
    goTo(m, target);
    run(m, 0.9, 1 / 120);
    const { slot } = view(m);
    const aim = bestShot(view(m));
    run(m, 0.6, 1 / 120);
    m.setReach(slot, { delay: 0.4, transit: 0.3, waits: true, stands: true });
    m.input(slot, { kind: 'loose', ...aim, phone: { hold: 'upright', shake: 0, jerk: 0, sec: 2, ageSec: 0.2 } });
    let last = view(m);
    until(m, () => { if (view(m).phase === 'fly') last = view(m); return view(m).phase === 'show'; }, 1 / 120);
    expect(view(m).result).toMatchObject({ points: 10 });
    const { result, spec, clock, wind, centre } = view(m);
    const there = result!.balloon === null ? centre : balloonAt(spec, result!.balloon, clock, wind);
    expect(Math.hypot(last.flying!.pos.x - there.x, last.flying!.pos.y - there.y)).toBeLessThan(target === 2 ? 0.12 : 0.05);
    if (target === 1) expect(Math.hypot(view(m).flying!.pos.x - last.flying!.pos.x, view(m).flying!.pos.y - last.flying!.pos.y)).toBeLessThan(0.02); // it does not jump as it goes on
  }
});
