import { PROTOCOL_VERSION, type SwingDbg } from '../shared/protocol.ts';
import type { PhoneState } from './session.ts';

export interface CalStep { id: string; text: string; count: number; kind: 'swing' | 'serve' }
export interface CalInput { power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number; toss: boolean }
export interface CalRead { label: string; ok: boolean | null }
/** A game's guided calibration: its steps, the thresholds it reads with, and its read rule. */
export interface Calibration {
  steps: CalStep[];
  thresholds: Record<string, unknown>;
  read(step: CalStep, input: CalInput): CalRead;
}
export interface CalRecord extends CalInput {
  t: number; atMs: number; read: string; ok: boolean | null; dbg?: SwingDbg; follow?: number; tipEnd?: number;
}
export interface CalStepResult { id: string; text: string; skipped: boolean; swings: CalRecord[] }
export interface CalFile {
  game: string; protocol: number; startedAt: string; phone: string; finished: boolean;
  thresholds: Record<string, unknown>; steps: CalStepResult[];
}
export type CalPhase = 'running' | 'saving' | 'done';

export interface CalSwing {
  t: number; atMs: number; power: number; side: 'fore' | 'back' | 'auto';
  shot?: string; aim?: number; tip?: number; dbg?: SwingDbg;
}

/** One guided calibration session for one phone. Game-neutral; the host loop owns saving. */
export class CalibrationRun {
  phase: CalPhase = 'running';
  paused = false;
  private idx = 0;
  private results: CalStepResult[] = [];
  private tossPending = false;
  private cut = false;
  private followed = new Set<CalRecord>();

  constructor(
    private readonly gameId: string,
    private readonly cal: Calibration,
    private readonly phone: string,
    private readonly startedAt: Date,
  ) {
    this.enter();
  }

  setPaused(p: boolean): void { this.paused = p; }

  swing(s: CalSwing): CalRecord | null {
    const step = this.step;
    if (step === null || this.paused) return null;
    const toss = step.kind === 'serve' && this.tossPending;
    this.tossPending = false;
    const input: CalInput = { power: s.power, side: s.side, toss };
    if (s.shot !== undefined) input.shot = s.shot;
    if (s.aim !== undefined) input.aim = s.aim;
    if (s.tip !== undefined) input.tip = s.tip;
    const r = this.cal.read(step, input);
    const rec: CalRecord = { ...input, t: s.t, atMs: s.atMs, read: r.label, ok: r.ok };
    if (s.dbg !== undefined) rec.dbg = s.dbg;
    const cur = this.results[this.idx];
    cur.swings.push(rec);
    if (cur.swings.length >= step.count) this.advance();
    return rec;
  }

  /** A serveReady arrived; the next swing in a 'serve' step is marked as tossed. */
  toss(): void {
    if (this.step?.kind === 'serve') this.tossPending = true;
  }

  /** Attach follow-through data to the recorded swing with this `t`, once, until saved. */
  follow(t: number, follow?: number, tipEnd?: number): void {
    if (this.phase === 'done') return;
    for (const res of this.results) {
      const rec = res.swings.find((x) => x.t === t);
      if (rec === undefined) continue;
      if (this.followed.has(rec)) return;
      this.followed.add(rec);
      if (follow !== undefined) rec.follow = follow;
      if (tipEnd !== undefined) rec.tipEnd = tipEnd;
      return;
    }
  }

  redo(): void {
    if (this.step === null) return;
    this.results[this.idx].swings = [];
    this.tossPending = false;
  }

  skip(): void {
    if (this.step === null) return;
    this.results[this.idx].skipped = true;
    this.advance();
  }

  finish(): void {
    if (this.phase !== 'running') return;
    this.cut = true;
    this.phase = 'saving';
  }

  /** The file was written (or failed). */
  saved(): void { this.phase = 'done'; }

  get stepIndex(): number { return this.idx; }
  get step(): CalStep | null { return this.phase === 'running' ? this.cal.steps[this.idx] ?? null : null; }
  get doneInStep(): number { return this.results[this.idx]?.swings.length ?? 0; }
  get last(): CalRecord | null {
    for (let i = this.results.length - 1; i >= 0; i--) {
      const sw = this.results[i].swings;
      if (sw.length > 0) return sw[sw.length - 1];
    }
    return null;
  }

  prompt(): 'serve' | null {
    return this.step?.kind === 'serve' ? 'serve' : null;
  }

  banner(): string {
    if (this.phase !== 'running') return 'Calibration done';
    if (this.paused) return 'Phone disconnected: waiting';
    return `Calibrating: ${this.cal.steps[this.idx].text}`;
  }

  summary(): { id: string; text: string; ok: number; total: number; skipped: boolean }[] {
    return this.results.map((r) => ({
      id: r.id, text: r.text, ok: r.swings.filter((s) => s.ok === true).length, total: r.swings.length, skipped: r.skipped,
    }));
  }

  toFile(): CalFile {
    return {
      game: this.gameId,
      protocol: PROTOCOL_VERSION,
      startedAt: this.startedAt.toISOString(),
      phone: this.phone,
      finished: !this.cut && this.idx >= this.cal.steps.length,
      thresholds: this.cal.thresholds,
      steps: this.results.map((r) => ({ id: r.id, text: r.text, skipped: r.skipped, swings: [...r.swings] })),
    };
  }

  private advance(): void {
    this.idx++;
    this.tossPending = false;
    this.enter();
  }

  /** Open the result slot for the current step, or move to 'saving' when none is left. */
  private enter(): void {
    const step = this.cal.steps[this.idx];
    if (step === undefined) { this.phase = 'saving'; return; }
    this.results[this.idx] = { id: step.id, text: step.text, skipped: false, swings: [] };
  }
}

export function calPhoneState(run: CalibrationRun, mine: boolean): PhoneState {
  if (mine) {
    return { type: 'state', screen: 'match', slot: 0, team: 0, score: '', prompt: run.prompt(), banner: run.banner(), debug: true };
  }
  return { type: 'state', screen: 'match', slot: null, team: null, score: '', prompt: null, banner: 'Calibration in progress', debug: false };
}
