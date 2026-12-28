import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { ShellScene } from '../../../src/games/shell/render/scene.ts';
import { anyhow, frame, right } from './film.ts';
import { make, see } from './play.ts';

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
  });

  it('are right when nobody plays: both saw, shoot and pump by themselves', () => {
    const [scene, m] = [new ShellScene(), make({ a: 'ai', seed: 2 })];
    const held: Record<string, number> = {};
    for (let n = 0; n < 60 * 60; n++) {
      const c = frame(scene, m);
      right(scene, see(m), c, n, held);
    }
    expect(held.saw).toBeGreaterThan(20);
  });
});
