import type { Quality, SoundCue } from './game.ts';

const THUMP_HZ: Record<Quality, number> = { perfect: 180, good: 150, weak: 110 };
/** A hard hit, deep down, and a perfect one, clear and short. */
const BLOW = { hz: 88, sec: 0.3, gain: 0.62 } as const;
const CLEAR = { hz: 1320, sec: 0.12, gain: 0.07 } as const;
const CROWD = { rest: 0.035, most: 0.09, fromHits: 2, toHits: 12, riseSec: 0.4, fallSec: 1.2 } as const;

/** How loud the crowd is after `rally` hits. */
export function crowdGain(rally: number): number {
  const k = (rally - CROWD.fromHits) / (CROWD.toHits - CROWD.fromHits);
  return CROWD.rest + (CROWD.most - CROWD.rest) * Math.min(Math.max(k, 0), 1);
}

/** A ball rolling down a lane: it swells as it goes, and dies away if nothing stops it. */
const ROLL = { sec: 4, gain: 0.5 } as const;
/** Pins falling: that many clacks, this far apart, s. `wood`: what a hollow pin rings at, Hz. */
const PINS = { apart: 0.034, gain: 0.5, wood: [720, 1150] } as const;
/** Something great: the notes of a chord one after the other, Hz, and the last ones together. */
const FANFARE = { notes: [523, 659, 784, 1047, 1319], apart: 0.09, gain: 0.16 } as const;

/** What a sport makes its own sounds with. All in s, Hz, and 0..1 for how loud (more for a bang: what is too loud is pressed down). */
export interface Desk {
  /** A rush of air round `freq`, the narrower the larger `q`, that ends at `to`. `late`: it begins so much later. `rise`: it takes so long of `sec` to get loud, as a crowd does. */
  noise(sec: number, freq: number, loud: number, q?: number, late?: number, to?: number, rise?: number): void;
  tone(from: number, to: number, sec: number, loud: number, late?: number, wave?: OscillatorType): void;
  /** A low hum that goes on until it is 0. */
  hum(level: number): void;
}
const HUM = { hz: 58, dull: 150, gain: 0.03, sec: 0.05 } as const;
/** As good as silent: a level that falls evenly to the ear never gets to 0. */
const SILENT = 0.0008;

/** Synthesized sound effects. Every method is a no-op until unlock() runs in a user gesture. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private rolling: GainNode | null = null;
  private own: AudioNode | null = null;
  private humming: { osc: OscillatorNode; gain: GainNode } | null = null;
  private crowd: { src: AudioBufferSourceNode; gain: GainNode; rally: number } | null = null;

  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.out = ctx.createGain();
      this.out.gain.value = 0.8;
      this.out.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }

  hit(q: Quality, hard: boolean): void {
    if (!hard) {
      this.noise(0.04, 0.5, { type: 'highpass', freq: 1500 });
      this.thump(THUMP_HZ[q], 0.12, 0.7);
      if (q === 'perfect' && this.ctx) this.tone(CLEAR.hz, this.ctx.currentTime, CLEAR.sec, CLEAR.gain, 'sine');
      return;
    }
    // A sharp crack, and a deep blow under it that lasts longer; each a little less loud, so that all of it together does not distort.
    this.noise(0.05, 0.42, { type: 'highpass', freq: 3500 });
    this.noise(0.09, 0.26, { type: 'bandpass', freq: 1900 });
    this.thump(THUMP_HZ[q], 0.1, 0.25);
    this.thump(BLOW.hz, BLOW.sec, BLOW.gain);
  }

  bounce(): void {
    this.thump(90, 0.1, 0.5);
  }

  net(): void {
    this.noise(0.22, 0.6, { type: 'lowpass', freq: 350 });
  }

  cue(c: SoundCue): void {
    if (typeof c === 'string') this[c]();
    else if ('pins' in c) this.pins(c.pins);
    else if ('crash' in c) this.crash(c.crash);
    else if ('fanfare' in c) this.fanfare(c.fanfare);
    else if ('own' in c) c.own(this.desk);
    else this.whoosh(c.whoosh);
  }

  private readonly desk: Desk = {
    noise: (sec, freq, loud, q = 0.7, late = 0, to = freq, rise = 0) => {
      const ctx = this.ctx;
      if (!ctx) return;
      const t = ctx.currentTime + late;
      const g = this.dying(t, sec, loud, rise);
      const f = this.filter({ type: 'bandpass', freq, q }, g);
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(to, t + sec);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.connect(f);
      src.start(t, Math.random());
      src.stop(t + sec);
    },
    tone: (from, to, sec, loud, late = 0, wave = 'sine') => {
      const ctx = this.ctx;
      if (!ctx) return;
      const t = ctx.currentTime + late;
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + sec);
      osc.connect(this.dying(t, sec, loud));
      osc.start(t);
      osc.stop(t + sec);
    },
    hum: (level) => {
      const ctx = this.ctx;
      if (!ctx || (level <= 0 && !this.humming)) return;
      if (!this.humming) {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(this.press);
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = HUM.hz;
        osc.connect(this.filter({ type: 'lowpass', freq: HUM.dull }, gain));
        osc.start();
        this.humming = { osc, gain };
      }
      this.humming.gain.gain.setTargetAtTime(level * HUM.gain, ctx.currentTime, HUM.sec);
    },
  };

  /** Where the sounds of a sport's own go: a bang is pressed down rather than torn. */
  private get press(): AudioNode {
    if (!this.own) {
      this.own = this.ctx!.createDynamicsCompressor();
      this.own.connect(this.out!);
    }
    return this.own;
  }

  private dying(t: number, sec: number, loud: number, rise = 0): GainNode {
    const g = this.ctx!.createGain();
    if (rise > 0) {
      g.gain.setValueAtTime(SILENT, t);
      g.gain.linearRampToValueAtTime(Math.max(SILENT, loud), t + rise);
    } else g.gain.setValueAtTime(Math.max(SILENT, loud), t);
    g.gain.exponentialRampToValueAtTime(SILENT, t + sec);
    g.connect(this.press);
    return g;
  }

  roll(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.stopRoll();
    this.thump(70, 0.16, 0.7); // the ball meets the lane
    const t = ctx.currentTime;
    const g = this.envelope(t, [[0, 0], [0.12, ROLL.gain * 0.6], [ROLL.sec * 0.6, ROLL.gain], [ROLL.sec, 0]]);
    this.noiseThrough(g, { type: 'lowpass', freq: 190 }, t, ROLL.sec);
    this.rolling = g;
  }

  stopRoll(): void {
    const ctx = this.ctx;
    if (!ctx || !this.rolling) return;
    this.rolling.gain.cancelScheduledValues(ctx.currentTime);
    this.rolling.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
    this.rolling = null;
  }

  gutter(): void {
    this.thump(62, 0.3, 0.9);
    this.noise(0.3, 0.35, { type: 'lowpass', freq: 500 });
  }

  /** `n` pins fall at once: a clack each, with a crack under them when there are many. */
  private pins(n: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.stopRoll();
    if (n >= 3) this.noise(0.16, Math.min(0.6, 0.12 * n), { type: 'bandpass', freq: 1300 });
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + (i + Math.random()) * PINS.apart;
      const loud = PINS.gain / Math.sqrt(n);
      const g = this.envelope(t, [[0, loud], [0.05, loud * 0.25], [0.13, 0]]);
      this.noiseThrough(g, { type: 'bandpass', freq: 900 + Math.random() * 900, q: 5 }, t, 0.13);
      const [low, high] = PINS.wood;
      const wood = low + Math.random() * (high - low);
      this.tone(wood, t, 0.11, loud * 0.4, 'triangle');
      this.tone(wood * 2.7, t, 0.05, loud * 0.16, 'sine');
    }
  }

  /** The ball goes into the pins, so hard, 0 to 1. */
  private crash(hard: number): void {
    const k = Math.min(1, Math.max(0, hard));
    this.stopRoll();
    this.thump(84, 0.26, 0.6 + 0.35 * k);
    this.noise(0.1 + 0.06 * k, 0.3 + 0.25 * k, { type: 'bandpass', freq: 1700 });
    this.noise(0.05, 0.22 + 0.2 * k, { type: 'highpass', freq: 3200 });
  }

  /** A ball against a wooden block. */
  bump(): void {
    this.stopRoll();
    this.thump(140, 0.16, 0.9);
    this.noise(0.08, 0.45, { type: 'bandpass', freq: 700 });
  }

  /** The lamps of a hall go out, and one comes on: two heavy switches. */
  lights(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [at, hz] of [[0, 110], [0.42, 160]] as const) {
      const t = ctx.currentTime + at;
      this.tone(hz, t, 0.2, 0.4, 'triangle');
      this.noiseThrough(this.envelope(t, [[0, 0.35], [0.07, 0]]), { type: 'bandpass', freq: 1500 }, t, 0.07);
    }
  }

  /** Will it fall? A drum that beats faster and faster. */
  tense(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (let i = 0, at = 0; i < 12; i++, at += 0.17 - i * 0.009) {
      const t = ctx.currentTime + at;
      this.noiseThrough(this.envelope(t, [[0, 0.1 + i * 0.012], [0.09, 0]]), { type: 'lowpass', freq: 420 }, t, 0.09);
    }
  }

  /** `k`: 1 for a spare, 2 for a strike, 3 for more of them in a row. */
  private fanfare(k: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.cheer();
    if (k >= 2) this.cheerAgain(ctx.currentTime + 0.5);
    const n = Math.min(FANFARE.notes.length, 2 + Math.round(k));
    const { apart, gain } = FANFARE;
    FANFARE.notes.slice(0, n).forEach((hz, i) => {
      const end = i >= n - 3;
      this.tone(hz, ctx.currentTime + i * apart, end ? 0.75 : 0.16, gain * (end ? 0.8 : 1), 'triangle');
    });
  }

  private cheerAgain(t: number): void {
    this.noiseThrough(this.envelope(t, [[0, 0], [0.5, 0.24], [1.7, 0]]), { type: 'bandpass', freq: 1350, q: 0.6 }, t, 1.7);
  }

  private tone(hz: number, t: number, sec: number, gain: number, type: OscillatorType): void {
    const osc = this.ctx!.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    osc.connect(this.envelope(t, [[0, 0], [0.004, gain], [sec * 0.3, gain * 0.45], [sec, 0]]));
    osc.start(t);
    osc.stop(t + sec);
  }

  creak(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    // Wood and string under strain: little dry ticks that come closer together.
    for (let i = 0, at = 0; i < 9; i++, at += 0.12 - i * 0.008) {
      const t = ctx.currentTime + at;
      this.noiseThrough(this.envelope(t, [[0, 0.05 + i * 0.012], [0.03, 0]]), { type: 'bandpass', freq: 420 + i * 45, q: 9 }, t, 0.03);
    }
  }

  loose(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.thump(210, 0.16, 0.5);
    const t = ctx.currentTime;
    // The arrow on its way, going further off.
    this.noiseThrough(this.envelope(t, [[0, 0.3], [0.08, 0.16], [0.45, 0]]), { type: 'bandpass', freq: 2300, q: 1.2 }, t, 0.45);
  }

  thud(): void {
    this.thump(120, 0.14, 0.9);
    this.noise(0.07, 0.4, { type: 'lowpass', freq: 900 });
  }

  /** An arrow in the leaves. */
  rustle(): void {
    this.noise(0.28, 0.4, { type: 'bandpass', freq: 3200 });
    this.noise(0.12, 0.35, { type: 'lowpass', freq: 800 });
  }

  pop(): void {
    this.noise(0.05, 0.8, { type: 'highpass', freq: 1200 });
    this.thump(420, 0.07, 0.8);
  }

  /** A soft sword on a padded player: a deep, dull slap. */
  foam(): void {
    this.thump(95, 0.2, 1);
    this.noise(0.09, 0.5, { type: 'lowpass', freq: 1100 });
  }

  /** ... and on another soft sword: hollow, and higher. */
  clack(): void {
    this.thump(330, 0.09, 0.6);
    this.thump(210, 0.14, 0.4);
    this.noise(0.05, 0.4, { type: 'bandpass', freq: 1500 });
  }

  /** The air around a sword, higher and louder the faster it goes. */
  private whoosh(fast: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const k = Math.min(1, Math.max(0, fast));
    const [t, sec] = [ctx.currentTime, 0.3 - 0.1 * k];
    this.noiseThrough(this.envelope(t, [[0, 0], [sec * 0.4, 0.12 + 0.28 * k], [sec, 0]]), { type: 'bandpass', freq: 500 + 900 * k, q: 1.6 }, t, sec);
  }

  splash(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.thump(75, 0.3, 0.9);
    const t = ctx.currentTime;
    this.noiseThrough(this.envelope(t, [[0, 0.6], [0.12, 0.45], [0.9, 0]]), { type: 'lowpass', freq: 1500 }, t, 0.9);
    this.noiseThrough(this.envelope(t, [[0, 0], [0.25, 0.22], [1.3, 0]]), { type: 'highpass', freq: 2600 }, t, 1.3); // the drops come down
  }

  cheer(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = this.envelope(t, [[0, 0], [0.4, 0.28], [1.2, 0]]);
    this.noiseThrough(g, { type: 'bandpass', freq: 1100, q: 0.6 }, t, 1.2);
  }

  startCrowd(): void {
    const ctx = this.ctx;
    if (!ctx || this.crowd || !this.noiseBuf) return;
    const g = ctx.createGain();
    g.gain.value = CROWD.rest;
    g.connect(this.out!);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.connect(this.filter({ type: 'lowpass', freq: 450 }, g));
    src.start();
    this.crowd = { src, gain: g, rally: 0 };
  }

  /** The crowd gets louder as a rally grows (`rally`: hits so far) and settles when it starts over. */
  setRally(rally: number): void {
    const c = this.crowd;
    if (!this.ctx || !c || c.rally === rally) return;
    c.gain.gain.setTargetAtTime(crowdGain(rally), this.ctx.currentTime, rally > c.rally ? CROWD.riseSec : CROWD.fallSec);
    c.rally = rally;
  }

  /** All that goes on by itself: the crowd, a rolling ball, a hum. */
  stopCrowd(): void {
    this.stopRoll();
    this.humming?.osc.stop();
    this.humming = null;
    this.crowd?.src.stop();
    this.crowd = null;
  }

  // ---------------------------------------------------------------------------

  private filter(f: { type: BiquadFilterType; freq: number; q?: number }, to: AudioNode): BiquadFilterNode {
    const node = this.ctx!.createBiquadFilter();
    node.type = f.type;
    node.frequency.value = f.freq;
    if (f.q !== undefined) node.Q.value = f.q;
    node.connect(to);
    return node;
  }

  /** A gain node following [time offset s, gain] points from `t`. */
  private envelope(t: number, points: [number, number][]): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(points[0][1], t);
    for (const [dt, v] of points.slice(1)) g.gain.linearRampToValueAtTime(v, t + dt);
    g.connect(this.out!);
    return g;
  }

  private noiseThrough(g: GainNode, f: { type: BiquadFilterType; freq: number; q?: number }, t: number, dur: number): void {
    const src = this.ctx!.createBufferSource();
    const buf = this.noiseBuf!;
    src.buffer = buf;
    src.connect(this.filter(f, g));
    src.start(t, Math.random() * Math.max(0, buf.duration - dur), dur);
  }

  private noise(dur: number, gain: number, f: { type: BiquadFilterType; freq: number }): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = this.envelope(t, [[0, gain], [dur, 0]]);
    this.noiseThrough(g, f, t, dur);
  }

  private thump(freq: number, dur: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(this.out!);
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
    osc.connect(g);
    osc.start(t);
    osc.stop(t + dur);
  }
}
