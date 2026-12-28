import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sfx, crowdGain } from '../../src/core/audio.ts';

describe('crowdGain', () => {
  it('rests at today\'s level, rises with a rally from the third hit, and tops out at the twelfth', () => {
    expect(crowdGain(0)).toBe(0.035);
    expect(crowdGain(2)).toBe(0.035);
    expect(crowdGain(3)).toBeGreaterThan(0.035);
    expect(crowdGain(7)).toBeGreaterThan(crowdGain(4));
    expect(crowdGain(12)).toBeCloseTo(0.09, 9);
    expect(crowdGain(40)).toBeCloseTo(0.09, 9);
  });
});

it('makes no sound, and no fuss, before the first click', () => {
  const sfx = new Sfx();
  for (const cue of ['bounce', 'net', 'cheer', 'roll', 'stopRoll', 'gutter', 'tense', { pins: 7 }, { crash: 0.5 }, { fanfare: 3 }] as const) expect(() => sfx.cue(cue)).not.toThrow();
  expect(() => sfx.stopRoll()).not.toThrow();
});

describe('a sport that makes its own sounds', () => {
  /** What a browser's audio would be asked to do. */
  function listen() {
    const did: string[] = [];
    const levels: number[] = [];
    const param = (name: string) => ({
      value: 0,
      setValueAtTime: (v: number, t: number) => void did.push(`${name} ${v} at ${t}`),
      exponentialRampToValueAtTime: (v: number, t: number) => { if (!(v > 0)) throw new RangeError(name); did.push(`${name} to ${v} at ${t}`); },
      setTargetAtTime: (v: number) => void levels.push(v),
    });
    const node = (kind: string) => ({
      kind, type: '', buffer: null, loop: false, gain: param('gain'), frequency: param('hz'), Q: param('q'),
      connect: (to: { kind: string }) => { did.push(`${kind} > ${to.kind}`); return to; },
      start: () => void did.push(`${kind} starts`), stop: (t?: number) => void did.push(`${kind} stops${t === undefined ? '' : ` at ${t}`}`),
    });
    vi.stubGlobal('AudioContext', class {
      currentTime = 10;
      sampleRate = 100;
      destination = node('speakers');
      resume = (): Promise<void> => Promise.resolve();
      createGain = () => node('gain');
      createOscillator = () => node('tone');
      createBiquadFilter = () => node('filter');
      createBufferSource = () => node('noise');
      createDynamicsCompressor = () => node('press');
      createBuffer = (_: number, n: number) => ({ duration: 2, getChannelData: () => new Float32Array(n) });
    });
    const sfx = new Sfx();
    sfx.unlock();
    did.length = 0;
    return { sfx, did, levels };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('gets tones and rushes of air, at once or later, and what is too loud is pressed down', () => {
    const { sfx, did } = listen();
    sfx.cue({ own: (d) => d.tone(400, 200, 0.5, 0.3, 1) });
    expect(did).toEqual(expect.arrayContaining(['hz 400 at 11', 'hz to 200 at 11.5', 'gain 0.3 at 11', 'tone stops at 11.5', 'gain > press', 'press > gain']));
    did.length = 0;
    sfx.cue({ own: (d) => d.noise(0.25, 900, 2.6, 1, 0, 100) });
    expect(did).toEqual(expect.arrayContaining(['hz 900 at 10', 'hz to 100 at 10.25', 'gain 2.6 at 10', 'noise stops at 10.25', 'gain > press']));
    expect(did).not.toContain('press > gain'); // there is one for all
  });

  it('hums until it is told to stop, or nothing is played any more', () => {
    const { sfx, did, levels } = listen();
    sfx.cue({ own: (d) => d.hum(0) });
    expect(did).toEqual([]);
    sfx.cue({ own: (d) => d.hum(1) });
    sfx.cue({ own: (d) => d.hum(0) });
    sfx.cue({ own: (d) => d.hum(1) });
    expect(did.filter((x) => x === 'tone starts')).toHaveLength(1);
    expect(levels[0]).toBeGreaterThan(0);
    expect(levels[1]).toBe(0);
    sfx.stopCrowd();
    expect(did.filter((x) => x === 'tone stops')).toHaveLength(1);
    sfx.cue({ own: (d) => d.hum(1) });
    expect(did.filter((x) => x === 'tone starts')).toHaveLength(2);
  });

  it('makes no sound before the first click', () => {
    const sfx = new Sfx();
    expect(() => sfx.cue({ own: (d) => { d.noise(1, 100, 1); d.tone(1, 2, 1, 1); d.hum(1); } })).not.toThrow();
  });
});
