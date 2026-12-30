import { describe, expect, it } from 'vitest';
import type { GameConfig, GameMatch, GameRules } from '../../src/core/game.ts';
import { archeryRules } from '../../src/games/archery/index.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { shellRules } from '../../src/games/shell/index.ts';
import { swordRules } from '../../src/games/sword/index.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';
import type { MatchView } from '../../src/games/tennis/match.ts';
import { MatchSession } from '../../src/core/session.ts';

const DT = 1 / 60;

function solo(): MatchSession {
  return new MatchSession(tennisRules, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann' });
}

const tennis = (s: MatchSession): MatchView => s.view.scene as MatchView;

/** Step the session from `from` ms for `sec` seconds; returns the end time. */
function run(s: MatchSession, from: number, sec: number): number {
  let now = from;
  for (let i = 0; i < Math.round(sec / DT); i++) {
    now += DT * 1000;
    s.step(DT);
  }
  return now;
}

describe('MatchSession', () => {
  it('prompts the human server in serveWait and starts the toss on serveReady', () => {
    const s = solo();
    expect(s.phoneState(0)).toMatchObject({ screen: 'match', slot: 0, team: 0, prompt: 'serve', banner: null });
    expect(s.phoneState(null)).toMatchObject({ slot: null, team: null, prompt: null, banner: 'Watching' });
    expect(s.phoneState(0).debug).toBe(false);
    s.input(0, { kind: 'serveReady' });
    s.step(DT);
    expect(tennis(s).phase).toBe('toss');
    expect(s.phoneState(0).prompt).toBeNull();
  });

  it('a human leaving pauses with a waiting banner; after 10 s the AI takes over and play resumes', () => {
    const s = solo();
    s.left(0);
    s.step(DT);
    expect(s.view.paused).toBe(true);
    expect(s.waitingFor()).toEqual({ name: 'Ann', secondsLeft: 10 });
    expect(s.phoneState(0)).toMatchObject({ screen: 'paused', banner: 'Waiting for Ann\u2026', prompt: null });
    const t = tennis(s).score.servesTaken;
    run(s, 1000, 9.9);
    expect(s.view.paused).toBe(true);
    expect(tennis(s).phase).toBe('serveWait');
    run(s, 10_900, 3);
    expect(s.view.paused).toBe(false);
    expect(s.isHuman(0)).toBe(false);
    expect(tennis(s).phase).not.toBe('serveWait'); // the AI served
    expect(tennis(s).score.servesTaken).toBe(t);
  });

  it('rejoining while awaited unpauses at once and keeps the human in control', () => {
    const s = solo();
    s.left(0);
    s.step(DT);
    s.joined(0, 'Ann');
    s.step(DT);
    expect(s.view.paused).toBe(false);
    expect(s.isHuman(0)).toBe(true);
    expect(s.phoneState(0).prompt).toBe('serve');
  });

  it('rejoining after the takeover hands the slot back at the next serveWait', () => {
    const s = solo();
    s.left(0);
    let now = run(s, 0, 10.1);
    expect(s.isHuman(0)).toBe(false);
    for (let i = 0; i < 600 && tennis(s).phase === 'serveWait'; i++) now = run(s, now, DT); // the AI tosses
    s.joined(0, 'Ann');
    expect(s.phoneState(0).banner).toBe('You\u2019re back in at the next serve');
    for (let i = 0; i < 6000 && tennis(s).phase !== 'serveWait'; i++) now = run(s, now, DT);
    expect(tennis(s).phase).toBe('serveWait');
    now = run(s, now, DT);
    expect(s.isHuman(0)).toBe(true);
  });

  it('a phone in a slot outside the match is a spectator', () => {
    const s = solo();
    s.left(1);
    s.step(DT);
    expect(s.view.paused).toBe(false);
    expect(s.phoneState(1)).toMatchObject({ slot: null, team: null, banner: 'Watching' });
  });

  it('counts the takeover wait in match time, not wall time (a hidden tab freezes the loop)', () => {
    const s = solo();
    s.left(0);
    s.step(DT);
    // the tab is hidden for minutes: no steps run, so the wait must not shrink
    expect(s.waitingFor()).toEqual({ name: 'Ann', secondsLeft: 10 });
    run(s, 0, 5);
    expect(s.waitingFor()?.secondsLeft).toBe(5);
    expect(s.isHuman(0)).toBe(true);
  });

  it('shows the drop-shot button only to a player in the match, in a game that has it', () => {
    const cfg = { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 } as const;
    const stub: GameRules = { ...tennisRules, id: 'stub', dropShot: true };
    const s = new MatchSession(stub, cfg, { 0: 'Ann' });
    expect(s.phoneState(0).drop).toBe(true);
    expect(s.phoneState(null)).not.toHaveProperty('drop');
    expect(solo().phoneState(0)).not.toHaveProperty('drop');
    s.left(0);
    s.step(DT);
    expect(s.phoneState(0)).not.toHaveProperty('drop'); // paused
  });

  it('asks a swing-serve game for serveSwing', () => {
    const stub: GameRules = { ...tennisRules, id: 'stub', serve: 'swing' };
    const s = new MatchSession(stub, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann' });
    expect(s.phoneState(0).prompt).toBe('serveSwing');
  });

  it('asks a player how the match felt only when it was against the AI', () => {
    const over = (controllers: Record<number, 'human' | 'ai'>) => {
      const mode = 1 in controllers ? 'doubles' as const : 'singles' as const;
      const s = new MatchSession(tennisRules, { mode, length: 1, controllers, difficulty: 'normal', seed: 1 }, {});
      Object.assign(s, { current: { ...s.view, winner: 0 } });
      return s;
    };
    expect(over({ 0: 'human', 2: 'ai' }).phoneState(0)).toMatchObject({ screen: 'results', ask: true });
    expect(over({ 0: 'human', 2: 'ai' }).phoneState(null)).not.toHaveProperty('ask');
    expect(over({ 0: 'human', 2: 'human' }).phoneState(0)).not.toHaveProperty('ask');
    expect(over({ 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' }).phoneState(1)).toHaveProperty('ask', true);
    expect(over({ 0: 'human', 1: 'ai', 2: 'human', 3: 'ai' }).phoneState(0)).not.toHaveProperty('ask');
  });
});

describe('a sport played each for themselves', () => {
  /** A match that only shows what the test gives it. */
  function session(view: object): { s: MatchSession; disposed: () => number } {
    let gone = 0;
    const createMatch = (c: GameConfig): GameMatch => {
      const m = tennisRules.createMatch(c);
      return {
        get view() { return { ...m.view, ...view }; },
        input: () => {}, step: () => [], setPaused: () => {}, setController: () => {}, dispose: () => { gone++; },
      };
    };
    const cfg: GameConfig = { mode: 'doubles', length: 1, controllers: { 0: 'human', 1: 'ai', 2: 'human', 3: 'ai' }, difficulty: 'normal', seed: 1 };
    return { s: new MatchSession({ ...tennisRules, each: true, createMatch }, cfg, { 0: 'Ann', 2: 'Ben' }), disposed: () => gone };
  }

  it('names the player who won, the computer, or a draw', () => {
    const over = (winners: number[]): MatchSession => session({ winner: 0, winners }).s;
    expect(over([2]).title()).toBe('Ben wins!');
    expect(over([3]).title()).toBe('The computer wins!');
    expect(over([0, 3]).title()).toBe('Ann and the computer share the win!');
    expect(over([0, 1, 2, 3]).title()).toBe('It\u2019s a draw!');
    expect(over([2]).phoneState(0).banner).toBe('Ben wins!');
  });

  it('still names the team in other sports', () => {
    expect(session({ winner: 1 }).s.title()).toBe('Team B wins!');
  });

  it('names the player where two play each other', () => {
    const over = (winner: number): string => {
      const s = new MatchSession(swordRules, { mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann' });
      Object.assign(s, { current: { ...s.view, winner } });
      return s.title();
    };
    expect([over(0), over(1)]).toEqual(['Ann wins!', 'Computer wins!']);
  });

  it('names everyone, and tells the computers apart when there are more', () => {
    expect([...session({}).s.playerNames()]).toEqual([[0, 'Ann'], [1, 'Computer 1'], [2, 'Ben'], [3, 'Computer 2']]);
    expect([...solo().playerNames()]).toEqual([[0, 'Ann'], [2, 'Computer']]);
  });

  it('tells each phone what it is for in a sport of throwing', () => {
    const lane = (view: object, slot: number | null): unknown => {
      const createMatch = (c: GameConfig): GameMatch => {
        const m = tennisRules.createMatch(c);
        return { get view() { return { ...m.view, serveWaitSlot: null, ...view }; }, input: () => {}, step: () => [], setPaused: () => {}, setController: () => {} };
      };
      const cfg: GameConfig = { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 };
      return new MatchSession({ ...tennisRules, serve: 'swing', each: true, throws: true, createMatch }, cfg, { 0: 'Ann' }).phoneState(slot);
    };
    expect(lane({ serveWaitSlot: 0 }, 0)).toMatchObject({ lane: 'throw', prompt: null });
    expect(lane({ skippable: true }, 0)).toMatchObject({ lane: 'skip', prompt: null });
    expect(lane({}, 0)).toMatchObject({ lane: 'watch' });
    expect(lane({ serveWaitSlot: 2, skippable: true }, null)).toMatchObject({ lane: 'watch', banner: 'Watching' });
    expect(solo().phoneState(0)).not.toHaveProperty('lane');
  });

  it('tells each phone what it is for in a sport with a bow', () => {
    const cfg: GameConfig = { mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 };
    const s = new MatchSession(archeryRules, cfg, { 0: 'Ann', 2: 'Ben' });
    expect(s.phoneState(0)).toMatchObject({ bow: 'shoot', prompt: null, debug: false });
    expect(s.phoneState(0)).not.toHaveProperty('lane');
    expect(s.phoneState(2)).toMatchObject({ bow: 'watch', banner: 'Ann\u2019s turn' });
    s.left(2);
    expect(s.phoneState(0)).toMatchObject({ screen: 'paused', bow: 'watch' });
    expect(solo().phoneState(0)).not.toHaveProperty('bow');
  });

  it('gives a phone nothing to do while the match waits for someone', () => {
    const cfg: GameConfig = { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 };
    const s = new MatchSession({ ...tennisRules, throws: true }, cfg, { 0: 'Ann', 2: 'Ben' });
    s.left(2);
    expect(s.phoneState(0)).toMatchObject({ screen: 'paused', lane: 'watch' });
  });

  const totals = new Map([[0, 90], [1, 112], [2, 112], [3, 40]]);

  it('puts everyone in order, with equal totals in the same place', () => {
    expect(session({ totals }).s.standings()).toEqual([
      { slot: 1, name: 'Computer 1', total: 112, place: 1 }, { slot: 2, name: 'Ben', total: 112, place: 1 },
      { slot: 0, name: 'Ann', total: 90, place: 3 }, { slot: 3, name: 'Computer 2', total: 40, place: 4 },
    ]);
    expect(solo().standings()).toEqual([]);
  });

  it('tells a phone its own total when there are more than two, and its place at the end', () => {
    const at = (view: object, slot: number | null): string => session({ totals, scoreLabel: 'all', resultLabel: 'end', ...view }).s.phoneState(slot).score;
    expect(at({}, 0)).toBe('You: 90');
    expect(at({}, null)).toBe('all');
    expect(at({ winner: 0, winners: [1, 2] }, 0)).toBe('3rd place \u00b7 90');
    expect(at({ winner: 0, winners: [1, 2] }, 2)).toBe('1st place \u00b7 112');
    expect(at({ winner: 0, winners: [1, 2] }, null)).toBe('end');
  });

  it('tells a waiting player whose turn it is', () => {
    const players = (up: number): object => ({ players: [0, 1, 2, 3].map((slot) => ({ slot, team: 0, pos: { x: 0, y: 0, z: 0 }, swinging: 0, owner: slot === up })) });
    const banner = (up: number, slot: number): string | null => session(players(up)).s.phoneState(slot).banner;
    expect(banner(2, 0)).toBe('Ben\u2019s turn');
    expect(banner(2, 2)).toBeNull();
    expect(banner(3, 0)).toBeNull(); // the phone says that itself, with Skip
  });

  it('asks how it felt only of someone who played against the computer', () => {
    const over = (controllers: GameConfig['controllers']): MatchSession => {
      const s = new MatchSession({ ...tennisRules, each: true }, { mode: 'singles', length: 1, controllers, difficulty: 'normal', seed: 1 }, {});
      Object.assign(s, { current: { ...s.view, winner: 0, winners: [0] } });
      return s;
    };
    expect(over({ 0: 'human', 2: 'ai' }).phoneState(0)).toHaveProperty('ask', true);
    expect(over({ 0: 'human', 2: 'human' }).phoneState(0)).not.toHaveProperty('ask');
    const pair = new MatchSession({ ...tennisRules, each: true }, { mode: 'doubles', slots: [0, 1], length: 1, controllers: { 0: 'human', 1: 'human' }, difficulty: 'normal', seed: 1 }, {});
    Object.assign(pair, { current: { ...pair.view, winner: 0, winners: [0] } });
    expect(pair.phoneState(0)).not.toHaveProperty('ask'); // both sit on the side of team A
  });

  it('lets go of its match', () => {
    const { s, disposed } = session({});
    s.dispose();
    expect(disposed()).toBe(1);
    solo().dispose(); // a match with nothing to let go of
  });
});

describe('a sport with a sword', () => {
  const duel = (): MatchSession => new MatchSession(swordRules, { mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 3 }, { 0: 'Ann' });
  const blade = { kind: 'blade', way: { x: 0, y: 0, z: -1 }, spin: { x: 0, y: 0, z: 0 }, speed: 0, sweep: null, ageSec: 0 } as const;

  it('tells a phone that it is the sword now, and to show the direction', () => {
    const s = duel();
    s.input(0, { ...blade, aimed: false });
    s.step(DT);
    expect(s.phoneState(0)).toMatchObject({ sword: 'fight', prompt: null, banner: 'Point your sword at the other one' });
    s.input(0, { ...blade, aimed: true });
    s.step(DT);
    expect(s.phoneState(0)).toMatchObject({ sword: 'fight', banner: null });
    expect(s.phoneState(null)).toMatchObject({ sword: 'watch' });
    expect(solo().phoneState(0).sword).toBeUndefined();
  });

  it('tells whoever comes back after the takeover that the next round is theirs', () => {
    const s = new MatchSession(swordRules, { mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 3 }, { 0: 'Ann', 2: 'Budi' });
    let now = run(s, 0, 5);
    s.left(2);
    now = run(s, now, 11);
    expect(s.isHuman(2)).toBe(false);
    s.joined(2, 'Budi');
    expect(s.phoneState(2)).toMatchObject({ sword: 'watch', banner: 'You\u2019re back in at the next round' });
  });

  it('stands still while a phone is too late, whoever comes and goes', () => {
    const s = duel();
    s.hold(true);
    run(s, 0, 5);
    expect(s.view).toMatchObject({ paused: true, phase: 'salute' });
    s.left(0);
    s.joined(0, 'Ann');
    expect(s.view.paused).toBe(true);
    s.hold(false);
    run(s, 0, 5);
    expect(s.view).toMatchObject({ paused: false, phase: 'fight' });
  });
});

describe('while the line of the first screen is lost', () => {
  it('the match stands still, whatever else holds it or lets it go', () => {
    const s = solo();
    s.hold(true, 'line');
    s.hold(true);
    s.hold(false);
    run(s, 0, 2);
    expect(s.view.paused).toBe(true);
    s.hold(false, 'line');
    run(s, 0, 1);
    expect(s.view.paused).toBe(false);
  });
  it('nobody is given up', () => {
    const s = solo();
    s.left(0);
    run(s, 0, 4.5);
    s.hold(true, 'line');
    run(s, 4.5, 60);
    expect(s.isHuman(0)).toBe(true);
    expect(s.waitingFor()!.secondsLeft).toBe(6);
    s.hold(false, 'line');
    run(s, 64, 7);
    expect(s.isHuman(0)).toBe(false);
  });
});

describe('a game at a table', () => {
  const sit = (): MatchSession => new MatchSession(shellRules, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 3 }, { 0: 'Ann' });
  it('shows each phone what the match has for it, and nothing on the bench', () => {
    const s = sit();
    expect(s.phoneState(0).table).toEqual(s.view.phones!.get(0));
    expect(s.phoneState(0)).toMatchObject({ prompt: null, table: { do: 'watch', lamps: [[2, 2], [2, 2]] } });
    expect(s.phoneState(null).table).toBeUndefined();
    expect(solo().phoneState(0).table).toBeUndefined();
    run(s, 0, 14);
    expect(s.phoneState(0).table).toMatchObject({ do: 'choose', aims: [2, 0] });
  });
  it('asks how it felt after a match against the computer, beside what the table says', () => {
    const s = new MatchSession({ ...shellRules, createMatch: (c) => { const m = shellRules.createMatch(c); return { ...m, get view() { return { ...m.view, winner: 1 as const }; }, step: () => [], input: () => {}, setPaused: () => {}, setController: () => {} }; } }, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 3 }, { 0: 'Ann' });
    expect(s.phoneState(0)).toMatchObject({ screen: 'results', ask: true });
  });
  it('shows nothing of it while it waits for someone, nor once the computer plays for them', () => {
    const s = sit();
    s.left(0);
    s.step(DT);
    expect(s.phoneState(0)).toMatchObject({ screen: 'paused' });
    expect(s.phoneState(0).table).toBeUndefined();
    run(s, 0, 11);
    expect(s.isHuman(0)).toBe(false);
    s.joined(0, 'Ann');
    expect(s.phoneState(0).banner).toBe('You\u2019re back in at the next turn');
    run(s, 11_000, 0.1);
    expect(s.phoneState(0).table).toBeDefined(); // the shells still lie on the table: nothing to wait for
  });
});

describe('two people at a table', () => {
  const two = (): MatchSession => new MatchSession(shellRules, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 3, names: { 0: 'Ann', 2: 'Ben' } }, { 0: 'Ann', 2: 'Ben' });
  it('each phone says at the end how it went for its own player', () => {
    const s = two();
    for (let i = 0; i < 60 * 900 && s.view.winner === null; i++) {
      for (const slot of [0, 2]) if (s.phoneState(slot).table?.do === 'choose') s.input(slot, { kind: 'choose', what: 'at:0' }); // Ann has no luck
      s.step(DT);
    }
    expect([0, 2].map((slot) => s.phoneState(slot).table!.say)).toEqual([{ key: 'f_endLose', parts: { n: 2, m: 0 } }, { key: 'f_endWin', parts: { n: 2, m: 0 } }]);
  });
  it('says who won, by name, and gives nobody a team', () => {
    const s = new MatchSession(shellRules, { mode: 'doubles', slots: [0, 1, 2], length: 1, controllers: { 0: 'human', 1: 'human', 2: 'human' }, difficulty: 'normal', seed: 3, names: { 0: 'Ann', 1: 'Ben', 2: 'Cat' } }, { 0: 'Ann', 1: 'Ben', 2: 'Cat' });
    expect(s.phoneState(1)).toMatchObject({ screen: 'match', team: null, table: { names: ['Ann', 'Cat'], who: [0, 2], lamps: [[2, 2], [2, 2], [2, 2]] } });
    expect(s.phoneState(3).table).toBeUndefined();
    for (let i = 0; i < 60 * 1800 && s.view.winner === null; i++) {
      for (const slot of [0, 1, 2]) if (s.phoneState(slot).table?.do === 'choose') s.input(slot, { kind: 'choose', what: `at:${s.phoneState(slot).table!.aims.find((a) => a !== 2)}` }); // nobody shoots at Cat
      s.step(DT);
    }
    expect(s.title()).toBe('Cat wins!');
    expect([0, 1, 2].map((slot) => s.phoneState(slot).table!.say)).toEqual([{ key: 'f_lost', parts: { name: 'Cat', n: 0 } }, { key: 'f_lost', parts: { name: 'Cat', n: 0 } }, { key: 'f_won', parts: { n: 3 } }]);
  });
  it('waits while both are gone, and goes on when one is back', () => {
    const s = two();
    run(s, 0, 4);
    s.left(0);
    s.left(2);
    run(s, 0, 30);
    const { t } = s.view.scene as { t: number };
    expect(t).toBeCloseTo(4, 1);
    s.joined(2, 'Ben');
    run(s, 0, 2);
    expect((s.view.scene as { t: number }).t).toBeGreaterThan(t + 1.5);
    expect(s.phoneState(2).table).toBeDefined();
    expect([s.isHuman(0), s.isHuman(2)]).toEqual([false, true]);
  });
});

describe('a match with items', () => {
  const items = (special: boolean): MatchSession =>
    new MatchSession(badmintonRules, { mode: 'singles', length: 5, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1, ...(special ? { special } : {}) }, { 0: 'Ann', 2: 'Ben' });
  const give = (s: MatchSession, team: 0 | 1, held: string[]): void => {
    (s as unknown as { match: { items: { sides: unknown[] } } }).match.items.sides[team] = { held, set: false, power: 0, great: false };
    s.step(DT);
  };

  it('tells each phone what its side holds, and what that makes', () => {
    const s = items(true);
    s.step(DT);
    expect(s.phoneState(0).items).toEqual({ held: [] });
    give(s, 0, ['fire', 'glue']);
    give(s, 1, ['wind']);
    s.input(0, { kind: 'use' });
    s.step(DT);
    expect(s.phoneState(0).items).toEqual({ held: ['fire', 'glue'], set: true, mix: 'trap' });
    expect(s.phoneState(2).items).toEqual({ held: ['wind'] });
    expect(s.phoneState(null)).not.toHaveProperty('items');
    (s as unknown as { match: { items: { sides: { power: number }[] } } }).match.items.sides[1]!.power = 100;
    s.step(DT);
    expect(s.phoneState(2).items).toEqual({ held: ['wind'], full: true });
    s.input(2, { kind: 'power' });
    s.step(DT);
    expect(s.phoneState(2).items).toEqual({ held: ['wind'], full: true, great: true });
    s.left(2);
    s.step(DT);
    expect(s.phoneState(0), 'while the match waits for someone').not.toHaveProperty('items');
  });

  it('one old phone that plays for both has no button for either', () => {
    const s = new MatchSession(badmintonRules, { mode: 'doubles', pair: true, length: 5, controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' }, difficulty: 'normal', seed: 1, special: true }, { 0: 'Ann' });
    give(s, 0, ['fire']);
    expect(s.phoneState(0).items).toEqual({ held: ['fire'] });
    s.setButtonless([0]);
    s.step(DT);
    expect(s.phoneState(0).items).toEqual({ held: ['fire'], set: true });
  });

  it('is nothing to other matches: neither told, nor pressed', () => {
    const s = items(false);
    s.input(0, { kind: 'use' });
    s.step(DT);
    expect(s.phoneState(0)).not.toHaveProperty('items');
    const t = solo();
    t.input(0, { kind: 'use' });
    t.step(DT);
    expect(tennis(t).phase, 'it is no toss').toBe('serveWait');
  });
});

describe('a sport of turns with items', () => {
  const start = (way: object, slots = { 0: 'human', 2: 'human' } as const): MatchSession =>
    new MatchSession(archeryRules, { mode: 'singles', length: 2, controllers: slots, difficulty: 'normal', seed: 1, ...way }, { 0: 'Ann', 2: 'Ben' });
  const bagOf = (s: MatchSession, slot: number): { held: string[]; power: number } => (s as unknown as { match: { bags: { of(slot: number): { held: string[]; power: number } } } }).match.bags.of(slot);

  it('tells each phone what its own player holds, and what was sent to them, by whom', () => {
    const s = start({ special: true });
    bagOf(s, 0).held.push('wind', 'twin');
    Object.assign(bagOf(s, 2), { held: ['fire', 'fire'], power: 100 });
    s.step(1 / 60);
    expect(s.phoneState(0).items).toEqual({ held: ['wind', 'twin'] }); // no name together, as they go to different players
    expect(s.phoneState(2).items).toEqual({ held: ['fire', 'fire'], mix: 'meteor', full: true });
    s.input(0, { kind: 'use' });
    s.step(1 / 60);
    expect(s.phoneState(0).items).toMatchObject({ set: true });
    for (let i = 0; i < 3000 && s.view.serveWaitSlot !== 2; i++) {
      if (s.view.serveWaitSlot === 0) s.input(0, { kind: 'loose', pull: 1, yaw: 0, pitch: 0 });
      s.step(1 / 60);
    }
    expect(s.phoneState(2).items).toMatchObject({ sent: ['wind'], from: 'Ann' });
    expect(s.phoneState(0).items).not.toHaveProperty('sent');
    expect(s.phoneState(null)).not.toHaveProperty('items');
  });

  it('says nothing of items without them, and does not let them be used', () => {
    const s = start({});
    s.input(0, { kind: 'use' });
    s.step(1 / 60);
    expect(s.phoneState(0)).not.toHaveProperty('items');
  });

  it('has the phone of whoever threw the golden ball steer it', () => {
    const createMatch = (c: GameConfig): GameMatch => {
      const m = tennisRules.createMatch(c);
      return { get view() { return { ...m.view, serveWaitSlot: null, steering: 0 }; }, input: () => {}, step: () => [], setPaused: () => {}, setController: () => {} };
    };
    const s = new MatchSession({ ...tennisRules, each: true, throws: true, createMatch }, { mode: 'singles', length: 1, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 }, { 0: 'Ann', 2: 'Ben' });
    expect([s.phoneState(0).lane, s.phoneState(2).lane]).toEqual(['steer', 'watch']);
    s.left(2);
    expect(s.phoneState(0).lane).toBe('watch');
  });
});
