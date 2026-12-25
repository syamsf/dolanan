import { beforeAll, describe, expect, it } from 'vitest';
import { CAST } from '../../src/core/render/person/cast.ts';
import { skinOf } from '../../src/core/render/person/clay.ts';
import { pack, unpack, type Shape } from '../../src/core/render/person/file.ts';
import { fourOf, modelPerson, piecesOf } from '../../src/core/render/person/model.ts';

describe('a modelled player', () => {
  let shape: Shape;
  let file: Uint8Array;
  beforeAll(async () => {
    shape = await modelPerson(CAST[2]!, 'fighter');
    file = pack(shape);
  }, 60_000);

  it('has at most 30 thousand points, and a file of at most 1 MB', () => {
    expect(shape.part.length).toBeGreaterThan(5_000);
    expect(shape.part.length).toBeLessThanOrEqual(30_000);
    expect(file.byteLength).toBeLessThanOrEqual(1_000_000);
  });

  it.each([1, 3])('stays within that in the clothes for the court, which have the most of them (player %i)', async (slot) => {
    const own = await modelPerson(CAST[slot]!, 'court');
    expect(own.part.length).toBeLessThanOrEqual(30_000);
    expect(pack(own).byteLength).toBeLessThanOrEqual(1_000_000);
  }, 60_000);

  it('is the same after a file, within 0.1 mm', () => {
    const back = unpack(file.buffer as ArrayBuffer);
    let off = 0;
    shape.at.forEach((x, i) => { off = Math.max(off, Math.abs(x - back.at[i]!)); });
    expect(off).toBeLessThan(0.0001);
    let turned = 0;
    shape.normal.forEach((x, i) => { turned = Math.max(turned, Math.abs(x - back.normal[i]!)); });
    expect(turned).toBeLessThan(0.01);
    for (const n of ['part', 'shut', 'bones', 'weights', 'index'] as const) expect(Buffer.compare(Buffer.from(back[n].buffer), Buffer.from(shape[n].buffer)), n).toBe(0);
  });

  it('will not be read from half a file, or from something else', () => {
    const half = file.slice(0, file.byteLength / 2);
    expect(() => unpack(half.buffer as ArrayBuffer)).toThrow('not a whole one');
    expect(() => unpack(new TextEncoder().encode('<!doctype html><title>not here</title>').buffer as ArrayBuffer)).toThrow('not a player');
    expect(() => unpack(new ArrayBuffer(0))).toThrow('not a player');
  });

  it('gives every point to bones that together move it whole', () => {
    for (let i = 0; i < shape.weights.length; i += 4) expect(shape.weights[i]! + shape.weights[i + 1]! + shape.weights[i + 2]! + shape.weights[i + 3]!).toBe(255);
    expect(fourOf([['chest', 0.5], ['neck', 0.2], ['chest', 0.3]])[1]).toEqual([204, 51, 0, 0]);
  });
});

// Every edge has a triangle on both sides, before the surface is made lighter. A piece may be cut off by its box: that end is inside another one.
it.each(['archer', 'bowler', 'fighter', 'court'] as const)('has no hole as %s', (kit) => {
  piecesOf(CAST[1]!, kit).forEach((p, n) => {
    const cell = p.cell * 1.5;
    const { at, index } = skinOf(p.clay, p.lo, p.hi, cell);
    const cut = (v: number): boolean => [0, 1, 2].some((i) => at[v * 3 + i]! < p.lo[i]! + cell || at[v * 3 + i]! > p.hi[i]! - cell);
    expect(index.length, `piece ${n}`).toBeGreaterThan(0);
    const edges = new Map<number, number>();
    for (let i = 0; i < index.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [index[i + k]!, index[i + ((k + 1) % 3)]!];
        const id = Math.min(a, b) * 1e6 + Math.max(a, b);
        edges.set(id, (edges.get(id) ?? 0) + (a < b ? 1 : -1));
      }
    }
    expect([...edges].filter(([id, v]) => v !== 0 && !cut(id % 1e6)).length, `piece ${n}, part ${p.part}`).toBe(0);
  });
}, 60_000);
