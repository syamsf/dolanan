import type { Quality } from '../games/tennis/shot.ts';

const THUMP_HZ: Record<Quality, number> = { perfect: 180, good: 150, weak: 110 };
const CROWD_GAIN = 0.035;

/** Synthesized sound effects. Every method is a no-op until unlock() runs in a user gesture. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private crowd: AudioBufferSourceNode | null = null;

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

  hit(q: Quality): void {
    this.noise(0.04, 0.5, { type: 'highpass', freq: 1500 });
    this.thump(THUMP_HZ[q], 0.12, 0.7);
  }

  bounce(): void {
    this.thump(90, 0.1, 0.5);
  }

  net(): void {
    this.noise(0.22, 0.6, { type: 'lowpass', freq: 350 });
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
    g.gain.value = CROWD_GAIN;
    g.connect(this.out!);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.connect(this.filter({ type: 'lowpass', freq: 450 }, g));
    src.start();
    this.crowd = src;
  }

  stopCrowd(): void {
    this.crowd?.stop();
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
