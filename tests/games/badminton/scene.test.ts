import { describe, expect, it } from 'vitest';
import { Object3D } from 'three';
import { BadmintonMatch } from '../../../src/games/badminton/match.ts';
import { createBadmintonScene } from '../../../src/games/badminton/render/scene.ts';
import { doublesFraming, furthest, halfFraming, soloFraming } from '../framing.ts';

describe('badminton scene', () => {
  const scene = createBadmintonScene();

  it('builds without WebGL and has both cameras and a racket', () => {
    expect(scene.cameras.solo).toBeDefined();
    expect(scene.cameras.broadcast).toBeDefined();
    expect(scene.racket()).toBeInstanceOf(Object3D);
  });

  it('the solo camera keeps the player, head to feet, and the timing ring on screen in every frame', () => {
    const matches = [1, 2, 3, 4, 5, 6].map((seed) =>
      new BadmintonMatch({ mode: 'singles', length: 21, controllers: { 0: 'human', 2: 'ai' }, difficulty: seed % 2 ? 'normal' : 'hard', seed }));
    const f = soloFraming(scene, matches, 90);
    expect(f.frames).toBeGreaterThan(10000);
    expect(f.contacts).toBeGreaterThan(1000);
    expect(f).toMatchObject({ feet: f.frames, head: f.frames, contact: f.contacts });
  });

  it.each(['singles', 'doubles'] as const)('on a split screen both sides see their own players and the timing ring in every frame: %s', (mode) => {
    const slots = mode === 'singles' ? [0, 2] : [0, 1, 2, 3];
    // Every other match is one person against hard hitters, who push them deeper and wider than people do.
    const controllers = (seed: number) => Object.fromEntries(slots.map((s) => [s, seed % 2 || s === 0 ? 'human' as const : 'ai' as const]));
    const matches = [1, 2, 3, 4].map((seed) => new BadmintonMatch({ mode, length: 21, controllers: controllers(seed), difficulty: 'hard', seed }));
    for (const f of halfFraming(scene, matches, 90)) {
      expect(f.frames).toBeGreaterThan(10000);
      expect(f.contacts).toBeGreaterThan(1000);
      expect(f).toMatchObject({ feet: f.frames, head: f.frames, contact: f.contacts });
    }
  });

  it('the doubles camera keeps all four players on screen', () => {
    const matches = [1, 2, 3, 4].map((seed) =>
      new BadmintonMatch({ mode: 'doubles', length: 21, controllers: { 0: 'human' }, difficulty: seed % 2 ? 'normal' : 'hard', seed }));
    expect(doublesFraming(scene, matches, 60)).toBe(1);
  });

  it('players never reach the boards', () => {
    const matches = [1, 2, 3, 4].map((seed) =>
      new BadmintonMatch({ mode: 'singles', length: 21, controllers: { 0: 'human' }, difficulty: seed % 2 ? 'easy' : 'hard', seed }));
    const { x, far } = furthest(matches, 60);
    expect(-scene.root.getObjectByName('board-far')!.position.z).toBeGreaterThan(far + 0.5);
    expect(scene.root.getObjectByName('board-right')!.position.x).toBeGreaterThan(x + 1);
  });

  it('maps fx events to sounds', () => {
    expect(scene.sound({ type: 'fx', name: 'floor' })).toBe('bounce');
    expect(scene.sound({ type: 'fx', name: 'net' })).toBe('net');
    expect(scene.sound({ type: 'point', team: 0 })).toBeNull();
  });

  it('at the hit in a replay the false shuttles are at the racket too', () => {
    const s = { pos: { x: 0, y: 2, z: -1 }, vel: { x: 0, y: 0, z: -9 } };
    const at = { x: 1, y: 2, z: 4 };
    expect(scene.again.ball({ shuttle: s, decoys: [s, s], players: [], phase: 'rally' }, at)).toMatchObject({ shuttle: { pos: at }, decoys: [{ pos: at }, { pos: at }] });
  });

  it('shows the box and the fire of a match with items, and nothing of them without', () => {
    const own = createBadmintonScene();
    const s = { pos: { x: 0, y: 2, z: 1 }, vel: { x: 0, y: -3, z: -4 } };
    const seen = (name: string): boolean => own.root.getObjectByName(name)?.visible === true;
    own.update({ shuttle: s, players: [], phase: 'rally' }, 0.016);
    expect(own.root.getObjectByName('items')!.visible).toBe(false);
    own.update({ shuttle: s, players: [], phase: 'rally', box: { x: 1, y: 2.15 } }, 0.016);
    expect([seen('items'), seen('item'), seen('flame')]).toEqual([true, true, false]);
    own.onEvent({ type: 'fx', name: 'box', pos: { x: 1, y: 2.15, z: 0 } });
    own.update({ shuttle: s, players: [], phase: 'rally', box: null }, 0.016);
    expect(seen('taken')).toBe(true);
    own.cut();
    own.update({ shuttle: s, players: [], phase: 'rally', box: null }, 0.016);
    expect(seen('taken'), 'nothing of it in the next match').toBe(false);
    own.update({ shuttle: { ...s, pace: 1.4 }, players: [], phase: 'rally', box: null }, 0.016);
    expect([seen('item'), seen('flame')]).toEqual([false, true]);
    expect(own.sound({ type: 'fx', name: 'box' })).toHaveProperty('own');
    own.update({ shuttle: { ...s, swerve: { size: 1, at: 0, sec: 2 } }, players: [{ slot: 2, team: 1, pos: { x: 0, y: 0, z: -4 }, target: { x: 0, y: 0, z: -4 }, swinging: 0, owner: true }], phase: 'rally', box: null, decoys: [s, s], glued: 1 }, 0.016);
    expect([seen('decoy-0'), seen('decoy-1'), seen('glue'), seen('flame')]).toEqual([true, true, true, false]);
    expect(own.ball, 'a trail would tell which is real').toBeNull();
    own.update({ shuttle: s, players: [], phase: 'rally', box: null }, 0.016);
    expect([seen('decoy-0'), seen('glue')]).toEqual([false, false]);
    own.update({ shuttle: { ...s, pace: 0.45 }, players: [], phase: 'rally', box: null, great: true }, 0.3);
    expect([seen('gold'), seen('dark'), seen('flame')]).toEqual([true, true, false]);
    for (let i = 0; i < 120; i++) own.update({ shuttle: s, players: [], phase: 'rally', box: null }, 0.016);
    expect([seen('gold'), seen('dark')]).toEqual([false, false]);
    for (const great of ['shot', 'back']) expect(own.sound({ type: 'fx', name: 'used', pos: s.pos, data: { items: [], great } })).toHaveProperty('own');
    expect(own.sound({ type: 'fx', name: 'full', data: { slot: 0 } })).toHaveProperty('own');
    for (const k of ['fire', 'wind', 'twin', 'glue']) {
      const e = { type: 'fx', name: 'used', pos: s.pos, data: { items: [k] } } as const;
      own.onEvent(e);
      expect(own.sound(e)).toHaveProperty('own');
    }
    own.cut();
  });

  it('updates with a shuttle in flight and at rest', () => {
    const s = { pos: { x: 0, y: 2, z: 1 }, vel: { x: 0, y: -3, z: -4 } };
    scene.update({ shuttle: s, players: [], phase: 'rally' }, 0.016);
    scene.update({ shuttle: { pos: { x: 1, y: 0, z: -3 }, vel: { x: 0, y: 0, z: 0 } }, players: [], phase: 'pointOver' }, 0.016);
    scene.update({ shuttle: null, players: [], phase: 'serveWait' }, 0.016);
  });
});
