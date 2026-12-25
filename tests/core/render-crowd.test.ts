import { InstancedMesh, Mesh, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Crowd } from '../../src/core/render/crowd.ts';
import { Grove } from '../../src/core/render/grove.ts';
import { tribune } from '../../src/core/render/tribune.ts';
import { createRng } from '../../src/core/rng.ts';

const seats = tribune({ x: 0, y: 0, z: 0, turn: 0 }, 10, 3, { step: '#fff', bench: '#fff', wall: '#fff' }).seats;
const pass = (c: Crowd, sec: number, fps = 60): void => { for (let i = 0; i < sec * fps; i++) c.update(1 / fps); };

describe('the crowd', () => {
  it.each([30, 60, 144])('cheers and is calm again by itself, at %i fps', (fps) => {
    const c = new Crowd(seats, createRng(1));
    pass(c, 1, fps);
    expect(c.mood).toEqual({ joy: 0, claps: 0, oh: 0 });
    c.cheer();
    let was = 0;
    for (let i = 0; i < fps * 0.5; i++) {
      c.update(1 / fps);
      expect(c.mood.joy - was).toBeLessThan(4 / fps); // nobody jumps up in one picture
      was = c.mood.joy;
    }
    expect(c.mood.joy).toBe(1);
    pass(c, 5, fps);
    expect(c.mood).toEqual({ joy: 0, claps: 0, oh: 0 });
  });

  it('has one feeling at a time: a sigh ends a cheer, softly', () => {
    const c = new Crowd(seats, createRng(1));
    c.cheer();
    pass(c, 1);
    c.sigh();
    c.update(1 / 60);
    expect(c.mood.joy).toBeGreaterThan(0.9);
    pass(c, 1);
    expect(c.mood).toEqual({ joy: 0, claps: 0, oh: 1 });
    c.clap();
    c.reset();
    expect(c.mood).toEqual({ joy: 0, claps: 0, oh: 0 });
  });

  it('is one draw call, and not all alike', () => {
    const c = new Crowd(seats, createRng(1));
    expect(c.mesh).toBeInstanceOf(InstancedMesh);
    expect(c.mesh.count).toBe(seats.length);
    const who = c.mesh.geometry.getAttribute('who');
    expect(new Set(Array.from({ length: who.count }, (_, i) => who.getZ(i))).size).toBe(3);
    for (const name of ['position', 'normal', 'up', 'kind', 'shirt', 'skin', 'hair', 'who']) for (const x of c.mesh.geometry.getAttribute(name).array) if (!Number.isFinite(x)) throw new Error(name);
  });

  describe('with less motion', () => {
    afterEach(() => vi.unstubAllGlobals());
    it('nothing goes to and fro', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
      const c = new Crowd(seats, createRng(1));
      const uniforms: Record<string, { value: number }> = {};
      c.mesh.material.onBeforeCompile({ uniforms, vertexShader: '', fragmentShader: '' } as never, null as never);
      c.cheer();
      pass(c, 1);
      expect(uniforms.moves!.value).toBe(0);
      const g = new Grove({ trees: [{ x: 0, y: 0, z: 0, size: 1 }], bushes: [] }, createRng(1));
      const of: Record<string, { value: number }> = {};
      ((g.group.children[0] as Mesh).material as Crowd['mesh']['material']).onBeforeCompile({ uniforms: of, vertexShader: '', fragmentShader: '' } as never, null as never);
      g.update(5, 1);
      expect([of.wind!.value, of.time!.value]).toEqual([0, 0]);
    });
  });
});

describe('a tribune', () => {
  it('has its seats on its steps, wherever it stands and looks', () => {
    for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI, 0.7]) {
      const t = tribune({ x: 3, y: 1, z: -5, turn }, 10, 3, { step: '#fff', bench: '#fff', wall: '#fff' });
      t.group.updateMatrixWorld(true);
      expect(t.seats.length).toBeGreaterThan(30);
      for (const s of t.seats) {
        const p = t.group.worldToLocal(new Vector3(s.x, s.y, s.z));
        expect(Math.abs(p.x)).toBeLessThan(5);
        expect(p.z).toBeLessThan(-0.4);
        expect(p.z).toBeGreaterThan(-3.4);
        const row = Math.round((p.y - 0.49) / 0.44);
        expect(p.y).toBeCloseTo(0.49 + row * 0.44, 5);
        expect(p.z).toBeCloseTo(-(row + 0.7) * 0.86 - 0.16, 5);
        expect(s.turn).toBe(turn);
      }
    }
  });
});
