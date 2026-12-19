import { describe, expect, it } from 'vitest';
import { Object3D } from 'three';
import { createBadmintonScene } from '../../../src/games/badminton/render/scene.ts';

describe('badminton scene', () => {
  const scene = createBadmintonScene();

  it('builds without WebGL and has both cameras and a racket', () => {
    expect(scene.cameras.solo).toBeDefined();
    expect(scene.cameras.broadcast).toBeDefined();
    expect(scene.racket()).toBeInstanceOf(Object3D);
  });

  it('maps fx events to sounds', () => {
    expect(scene.sound({ type: 'fx', name: 'floor' })).toBe('bounce');
    expect(scene.sound({ type: 'fx', name: 'net' })).toBe('net');
    expect(scene.sound({ type: 'point', team: 0 })).toBeNull();
  });

  it('updates with a shuttle in flight and at rest', () => {
    const s = { pos: { x: 0, y: 2, z: 1 }, vel: { x: 0, y: -3, z: -4 } };
    scene.update({ shuttle: s, players: [], phase: 'rally' }, 0.016);
    scene.update({ shuttle: { pos: { x: 1, y: 0, z: -3 }, vel: { x: 0, y: 0, z: 0 } }, players: [], phase: 'pointOver' }, 0.016);
    scene.update({ shuttle: null, players: [], phase: 'serveWait' }, 0.016);
  });
});
