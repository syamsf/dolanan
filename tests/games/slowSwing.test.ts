import { describe, expect, it } from 'vitest';
import type { CourtInput, GameConfig, GameEvent, GameMatch } from '../../src/core/game.ts';
import type { MatchLog, SwingFacts } from '../../src/core/matchlog.ts';
import { near } from '../../src/core/reach.ts';
import { v3 } from '../../src/core/vec.ts';
import { BadmintonMatch } from '../../src/games/badminton/match.ts';
import { solveShuttle } from '../../src/games/badminton/shots.ts';
import { behind } from '../../src/games/tennis/index.ts';
import { Match } from '../../src/games/tennis/match.ts';
import { solveLaunch } from '../../src/games/tennis/shot.ts';

const STEP = 1 / 240;
const cfg = (log: MatchLog): GameConfig => ({ mode: 'singles', length: 5, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 3, log });
/** A shot from the far side that slot 0 has to answer. */
const COURTS: [string, (log: MatchLog) => GameMatch][] = [
  ['badminton', (log) => {
    const m = new BadmintonMatch(cfg(log));
    m.forTest_launch(2, solveShuttle(v3(0, 2.5, -3), v3(0, 0, 5), 'smash'));
    return m;
  }],
  ['tennis', (log) => {
    const m = new Match({ ...cfg(log), gamesToWin: 1 });
    m.forTest_launch(2, solveLaunch(v3(0, 2.6, -8), v3(0, 0, 9), 'flat'), 'smash');
    return behind(m);
  }],
];

describe.each(COURTS)('a swing on a slow line in %s', (_id, court) => {
  const play = (): { m: GameMatch; ev: GameEvent[]; heard: { how: string; s: SwingFacts }[]; go: (sec: number) => void } => {
    const heard: { how: string; s: SwingFacts }[] = [];
    const none = (): void => {};
    const m = court({ faced: none, planned: none, serveMissed: none, serveAgain: none, point: none, struck: none, swung: (_slot, how, _t, s) => heard.push({ how, s }) });
    const ev: GameEvent[] = [];
    return { m, ev, heard, go: (sec) => { for (let t = 0; t < sec; t += STEP) ev.push(...m.step(STEP)); } };
  };
  const swing = (ageSec: number): CourtInput => ({ kind: 'swing', ageSec, power: 1, side: 'fore', head: 12, way: -78, steer: 0.5 });

  it('is always told that it came too late, also when the line has just been found to be slow', () => {
    for (const slow of [0, 0.3]) for (const off of [0, 0.1]) for (const age of [0.35, 0.42, 0.5]) {
      const { m, ev, go } = play();
      m.setReach!(0, near(0, 0));
      go(0.05);
      go(m.view.contact!.inSec + off + age);
      m.setReach!(0, near(0, slow));
      m.input(0, swing(age));
      m.input(0, swing(age)); // only once
      go(0.05);
      const said = ev.filter((e) => e.type === 'swingMissed');
      if (ev.some((e) => e.type === 'hit' && e.slot === 0)) continue; // it still counted
      expect(said, `slow ${slow}, ${off} s off, ${age} s old`).toEqual([{ type: 'swingMissed', slot: 0, why: expect.stringMatching(/lag|late/) }]);
    }
  });

  it('is kept with where the phone pointed', () => {
    const { m, heard, go } = play();
    go(0.05);
    go(m.view.contact!.inSec);
    m.input(0, swing(0));
    go(0.05);
    expect(heard).toMatchObject([{ how: 'counted', s: { head: 12, way: -78, steer: 0.5 } }]);
  });
});
