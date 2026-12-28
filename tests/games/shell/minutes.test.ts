import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import type { GameEvent } from '../../../src/core/game.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { ITEMS, shuffle, type ItemKind } from '../../../src/games/shell/rules.ts';
import { anyhow, frame, right } from './film.ts';
import { make, night, player, see } from './play.ts';

describe('minutes of play', () => {
  it.each([[1, 60, 2], [2, 60, 3], [3, 60, 2], [7, 60, 2], [6, 25, 2]])('are right in every picture: seed %i, %i a second', (seed, fps, minutes) => {
    const scene = new ShellScene();
    let m = make({ seed });
    let act = anyhow(m, seed);
    const held: Record<string, number> = {};
    const heard: GameEvent[] = [];
    scene.cut();
    for (let n = 0; n < minutes * 60 * fps; n++) {
      if (see(m).phase.name === 'over' && see(m).phase.t > 1) { // and another one
        m = make({ seed: seed + n });
        act = anyhow(m, seed + n);
        scene.cut();
      }
      act();
      const c = frame(scene, m, fps, heard);
      right(scene, see(m), c, n, held);
    }
    for (const what of ['barrel', 'saw', 'gun being loaded', 'grip', 'slide', 'shell', 'cup']) expect(held[what], what).toBeGreaterThan(20);
    const told = new Set(heard.flatMap((e) => (e.type === 'fx' ? [e.name] : [])));
    for (const name of ['in', 'heart', 'shot', 'stroke', 'sawn', 'open', 'shut', 'lamp', 'step', 'total', 'pick']) expect(told.has(name), name).toBe(true);
  }, 60_000);

  it('are right when nobody plays: both saw, shoot and pump by themselves', () => {
    const [scene, m] = [new ShellScene(), make({ a: 'ai', seed: 2 })];
    const held: Record<string, number> = {};
    for (let n = 0; n < 60 * 60; n++) {
      const c = frame(scene, m);
      right(scene, see(m), c, n, held);
    }
    expect(held.saw).toBeGreaterThan(20);
  }, 60_000);
  it.each([1, 2, 3, 4])('are right with all the things of a run, used by a person and by Dalang: seed %i', (seed) => {
    const rng = createRng(seed * 91);
    const few = [...ITEMS, ...ITEMS].slice((seed - 1) * 5, (seed - 1) * 5 + 8); // so that each has its turn
    const some = (): ItemKind[] => shuffle([...few, ...few], rng).slice(0, 7);
    const scene = new ShellScene();
    const m = night({ level: 'hard', seed, lamps: 4, things: Array.from({ length: 12 }, () => [some(), some()]) });
    const held: Record<string, number> = {};
    const used = new Set<string>();
    const [plays, heard] = [player(m, 0.5, 30), [] as GameEvent[]];
    for (let n = 0; n < 90 * 30; n++) {
      plays(heard.splice(0));
      const c = frame(scene, m, 30, heard);
      const v = see(m);
      if (v.move && v.move.k >= 1) used.add(v.move.job);
      if (v.phase.name !== 'stall') right(scene, v, c, n, held);
    }
    for (const u of used) seen.add(u);
    expect(used.size).toBeGreaterThan(4);
  }, 60_000);
  const seen = new Set<string>();
  it('and in them nearly every thing was used', () => expect(ITEMS.filter((k) => !seen.has(k)).length, [...seen].join()).toBeLessThan(6));
});
