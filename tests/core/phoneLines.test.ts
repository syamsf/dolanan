import { describe, expect, it } from 'vitest';
import { PhoneLines } from '../../src/core/phoneLines.ts';

/** What is said of a phone once it has been so for 10 s from `at` on. */
const later = (p: PhoneLines, way: 'direct' | 'relay' | 'server' | null, at = 0, own = false) => { p.why('a', way, own, at); return p.why('a', way, own, at + 10_000); };

describe('why a phone is slow', () => {
  it('is its old app, while it has no direct line', () => {
    const p = new PhoneLines();
    p.joined('a', '1.23', 0);
    expect(later(p, 'server')).toBe('appOld');
    expect(later(p, 'direct', 20_000)).toBeNull();
    p.joined('a', undefined, 0);
    expect(later(p, 'server')).toBe('appOld');
  });
  it('may be another Wi-Fi, when a new app has no direct line 15 s after it came', () => {
    const p = new PhoneLines();
    p.joined('a', '1.24', 0);
    expect(p.why('a', 'server', false, 14_999)).toBeNull();
    expect(p.why('a', 'server', false, 15_000)).toBeNull();
    expect(p.why('a', 'relay', false, 20_000), 'also by the relay').toBe('otherWifi');
    expect(later(p, 'direct', 30_000)).toBeNull();
  });
  it('is not known while it is not known how its line goes', () => {
    const p = new PhoneLines();
    p.joined('a', '1.23', 0);
    expect(later(p, null)).toBeNull();
  });
  it('is its Wi-Fi when a tenth of its answers take 60 ms more, unless this computer wobbles itself', () => {
    const with_ = (more: number, own = false) => {
      const p = new PhoneLines();
      p.joined('a', '1.24', 0);
      for (let i = 0; i < 20; i++) p.trip('a', i % 5 === 0 ? 20 + more : 20, 'direct');
      return later(p, 'direct', 0, own);
    };
    expect([with_(59), with_(60), with_(60, true)]).toEqual([null, 'phoneUnsteady', null]);
  });
  it('is not judged by a few answers, nor by those on another way', () => {
    const p = new PhoneLines();
    p.joined('a', '1.24', 0);
    for (let i = 0; i < 20; i++) p.trip('a', i % 2 ? 20 : 300, 'server');
    for (let i = 0; i < 10; i++) p.trip('a', 20, 'direct');
    expect(later(p, 'direct')).toBeNull();
  });
  it('is not judged by what came before this computer lost its own line', () => {
    const p = new PhoneLines();
    p.joined('a', '1.24', 0);
    for (let i = 0; i < 20; i++) p.trip('a', i % 5 === 0 ? 200 : 20, 'direct');
    p.anew();
    expect(later(p, 'direct')).toBeNull();
  });
  it('is nobody\u2019s who is not at this screen, or has left', () => {
    const p = new PhoneLines();
    expect(later(p, 'server')).toBeNull();
    p.joined('a', '1.19', 0);
    p.left('a');
    p.trip('a', 5, 'server');
    expect(later(p, 'server')).toBeNull();
  });
});
