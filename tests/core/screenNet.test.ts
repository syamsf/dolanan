import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScreenNet } from '../../src/core/net.ts';

class Wire {
  static OPEN = 1;
  static all: Wire[] = [];
  readyState = 1;
  private heard: Record<string, ((e: any) => void)[]> = {};
  constructor() { Wire.all.push(this); }
  addEventListener(type: string, f: (e: any) => void): void { (this.heard[type] ??= []).push(f); }
  send(): void {}
  close(): void {}
  says(m: object): void { for (const f of this.heard.message ?? []) f({ data: JSON.stringify(m) }); }
  drops(): void { for (const f of this.heard.close ?? []) f({}); }
}
beforeEach(() => {
  vi.useFakeTimers();
  Wire.all = [];
  vi.stubGlobal('WebSocket', Wire);
  vi.stubGlobal('location', { protocol: 'http:', host: 'x' });
  vi.stubGlobal('addEventListener', () => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function screen() {
  const told: string[] = [];
  const net = new ScreenNet({ room: 'ABCD', id: () => 'tv', slow: false, key: 'k' }, (m) => told.push(m.type), (end) => told.push(`LOST ${end}`));
  net.connect();
  Wire.all[0]!.says({ type: 'screenJoined', room: 'SCRA' });
  return { told, wire: (n: number) => Wire.all[n]! };
}

it('another screen finds its line dead after 5 s of silence, and comes back once', () => {
  const { told, wire } = screen();
  wire(0).says({ type: 'beat' });
  vi.advanceTimersByTime(4000);
  expect(told).toEqual(['screenJoined']);
  vi.advanceTimersByTime(2500);
  expect(told).toEqual(['screenJoined', 'LOST null']);
  wire(0).drops();
  wire(0).says({ type: 'ended' });
  vi.advanceTimersByTime(1000);
  expect(Wire.all.length).toBe(2);
  expect(told).toEqual(['screenJoined', 'LOST null']);
});

it('but at home, where there is no beat, it waits', () => {
  const { told } = screen();
  vi.advanceTimersByTime(60_000);
  expect(told).toEqual(['screenJoined']);
  expect(Wire.all.length).toBe(1);
});
