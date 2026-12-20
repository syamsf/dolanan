import { learnAim, type AimLearned, type Lane } from './aim.ts';
import { supersedes } from './windup.ts';
import { PROTOCOL_VERSION, type SwingDbg } from '../shared/protocol.ts';
import type { PhoneState } from './session.ts';

/** The swing a step's animation shows: the motion's shape, which side of the body, and how fast. */
export type DemoMotion = 'overhead' | 'sidearm' | 'underhand' | 'toss-serve' | 'chop' | 'brush';
export interface CalDemo { motion: DemoMotion; side: 'fore' | 'back'; pace: 'hard' | 'soft' | 'normal'; aim?: 'left' | 'middle' | 'right' }
export interface CalStep { id: string; text: string; count: number; kind: 'swing' | 'serve'; demo: CalDemo }
export interface CalInput { power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number; point?: number; toss: boolean }
export interface CalRead { label: string; ok: boolean | null }
/** A game's guided calibration: its steps, the thresholds it reads with, and its read rule. */
export interface Calibration {
  steps: CalStep[];
  thresholds: Record<string, unknown>;
  read(step: CalStep, input: CalInput): CalRead;
  /** The game's matches aim forehands by the swing direction its aim steps teach (see core/aim.ts). */
  aims?: boolean;
}
export interface CalRecord extends CalInput {
  t: number; atMs: number; read: string; ok: boolean | null; dbg?: SwingDbg; follow?: number; tipEnd?: number;
  /** The wind-up this swing replaced: how long before it, and how it read. */
  windUp?: { gapMs: number; power: number; side: 'fore' | 'back' | 'auto' };
}
/** A swing that came during the get-ready pause: not counted, kept so the pause length can be checked. */
export interface CalIgnored { t: number; atMs: number; power: number; side: 'fore' | 'back' | 'auto' }
export interface CalStepResult { id: string; text: string; skipped: boolean; swings: CalRecord[]; ignored: CalIgnored[] }
export interface CalFile {
  game: string; protocol: number; startedAt: string; phone: string; finished: boolean;
  thresholds: Record<string, unknown>; steps: CalStepResult[];
}
export type CalPhase = 'running' | 'saving' | 'done';

export interface CalSwing {
  t: number; atMs: number; power: number; side: 'fore' | 'back' | 'auto';
  shot?: string; aim?: number; tip?: number; point?: number; dbg?: SwingDbg;
}

/**
 * How long the run waits after each counted swing, and at each step's start, before the next swing
 * counts: long enough for the arm to come back to the ready posture without that reading as a swing.
 */
export const CAL_READY_MS = 2000;

/** The get-ready pause: its length and the host clock (ms, the clock swings' `atMs` uses). */
export interface CalPace { readyMs: number; now(): number }
const NO_PACE: CalPace = { readyMs: 0, now: () => 0 };

/** One guided calibration session for one phone. Game-neutral; the host loop owns saving. */
export class CalibrationRun {
  phase: CalPhase = 'running';
  paused = false;
  private idx = 0;
  private results: CalStepResult[] = [];
  private tossPending = false;
  private cut = false;
  private followed = new Set<CalRecord>();
  /** The swing the panel shows as "last swing"; cleared by Redo so the previous step's swing is not shown. */
  private lastRec: CalRecord | null = null;
  /** The step result `lastRec` belongs to (the run may have moved on since). */
  private lastIdx = 0;
  /** Host time (ms) from which a swing counts again; earlier ones are ignored. */
  readyAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly gameId: string,
    private readonly cal: Calibration,
    private readonly phone: string,
    private readonly startedAt: Date,
    private readonly pace: CalPace = NO_PACE,
  ) {
    this.enter();
    this.rest(this.pace.now());
  }

  /** True once the get-ready pause is over: the panel says "Swing!". */
  ready(): boolean { return this.pace.now() >= this.readyAt; }

  /** Start the get-ready pause at host time `from`. */
  private rest(from: number): void { if (this.pace.readyMs > 0) this.readyAt = from + this.pace.readyMs; }

  setPaused(p: boolean): void { this.paused = p; }

  swing(s: CalSwing): CalRecord | null {
    const windUp = this.lastRec;
    if (windUp !== null && this.phase !== 'done' && !this.paused
      && supersedes({ ms: windUp.t, side: windUp.side, power: windUp.power }, { ms: s.t, side: s.side, power: s.power })) {
      const replaced = this.replace(windUp, s);
      if (replaced) { this.rest(s.atMs); return replaced; }
    }
    const step = this.step;
    if (step === null || this.paused) return null;
    if (s.atMs < this.readyAt) {
      this.results[this.idx].ignored.push({ t: s.t, atMs: s.atMs, power: s.power, side: s.side });
      return null;
    }
    const toss = step.kind === 'serve' && this.tossPending;
    this.tossPending = false;
    const rec = this.record(step, s, toss);
    const cur = this.results[this.idx];
    cur.swings.push(rec);
    this.lastRec = rec;
    this.lastIdx = this.idx;
    this.rest(s.atMs);
    if (cur.swings.length >= step.count) this.advance();
    return rec;
  }

  /**
   * The real swing after a wind-up takes the wind-up's place in its step (which may already be
   * complete) and its toss, and is not counted again. Null if the wind-up is no longer recorded.
   */
  private replace(windUp: CalRecord, s: CalSwing): CalRecord | null {
    const res = this.results[this.lastIdx];
    const step = this.cal.steps[this.lastIdx];
    const at = res?.swings.indexOf(windUp) ?? -1;
    if (!res || !step || at < 0) return null;
    const rec = this.record(step, s, windUp.toss);
    rec.windUp = { gapMs: s.t - windUp.t, power: windUp.power, side: windUp.side };
    res.swings[at] = rec;
    this.lastRec = rec;
    return rec;
  }

  /** The record of swing `s` in `step`, with the step's read of it. */
  private record(step: CalStep, s: CalSwing, toss: boolean): CalRecord {
    const input: CalInput = { power: s.power, side: s.side, toss };
    if (s.shot !== undefined) input.shot = s.shot;
    if (s.aim !== undefined) input.aim = s.aim;
    if (s.tip !== undefined) input.tip = s.tip;
    if (s.point !== undefined) input.point = s.point;
    const r = this.cal.read(step, input);
    const rec: CalRecord = { ...input, t: s.t, atMs: s.atMs, read: r.label, ok: r.ok };
    if (s.dbg !== undefined) rec.dbg = s.dbg;
    return rec;
  }

  /** A serveReady arrived; the next swing in a 'serve' step is marked as tossed. */
  toss(): void {
    // Counted even during the get-ready pause: the phone sends one toss per serve prompt and rearms
    // only when the prompt drops, so an ignored toss would leave the step with no toss at all.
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
    this.lastRec = null;
    this.rest(this.pace.now());
  }

  skip(): void {
    if (this.step === null) return;
    this.results[this.idx].skipped = true;
    this.advance();
    this.rest(this.pace.now());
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
  /** The recorded swings of the steps that teach an aim, with the aim each teaches. */
  private aimSwings(): { lane: Lane; rec: CalRecord }[] {
    if (!this.cal.aims) return [];
    return this.results.flatMap((res, i) => {
      const lane = this.cal.steps[i]?.demo.aim;
      return lane && res ? res.swings.map((rec) => ({ lane, rec })) : [];
    });
  }

  /** The name the calibrating player joined with. */
  get player(): string { return this.phone; }

  /** Any swing was recorded in an aim step. */
  get triedAim(): boolean { return this.aimSwings().length > 0; }

  /** The player's aim learned from the aim steps' forehands (see learnAim). */
  aim(): AimLearned {
    return learnAim(this.aimSwings().flatMap(({ lane, rec }) =>
      rec.side === 'fore' && rec.point !== undefined ? [{ lane, point: rec.point }] : []));
  }

  get doneInStep(): number { return this.results[this.idx]?.swings.length ?? 0; }
  get last(): CalRecord | null { return this.lastRec; }

  /**
   * 'serve' while a serve step waits for a toss. It drops while a toss is pending, as in normal play
   * after serveReady, so the phone's toss detector rearms before each serve.
   */
  prompt(): 'serve' | null {
    return this.step?.kind === 'serve' && !this.tossPending ? 'serve' : null;
  }

  banner(): string {
    if (this.phase !== 'running') return 'Calibration done';
    if (this.paused) return 'Phone disconnected: waiting';
    return `Calibrating: ${this.cal.steps[this.idx].text}`;
  }

  /** Per visited step: ✓ count, swings recorded, swings with a check (`ok` not null), skipped. */
  summary(): { id: string; text: string; ok: number; total: number; graded: number; skipped: boolean }[] {
    return this.results.map((r) => ({
      id: r.id, text: r.text, ok: r.swings.filter((s) => s.ok === true).length, total: r.swings.length,
      graded: r.swings.filter((s) => s.ok !== null).length, skipped: r.skipped,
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
      steps: this.results.map((r) => ({ id: r.id, text: r.text, skipped: r.skipped, swings: [...r.swings], ignored: [...r.ignored] })),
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
    this.results[this.idx] = { id: step.id, text: step.text, skipped: false, swings: [], ignored: [] };
  }
}

/** A keyboard player's swing: it cannot toss, so in a serve step waiting for a toss it counts as toss then swing. */
export function calKeyboardSwing(run: CalibrationRun, s: CalSwing): CalRecord | null {
  if (run.prompt() === 'serve') run.toss();
  return run.swing(s);
}

/** Calibration waits this long after its last step (or Finish) before saving, so a late swingFollow can land. */
export const CAL_SAVE_DELAY_MS = 500;
/** With no reply this long after the file was sent, the run ends unsaved. */
export const CAL_SAVE_TIMEOUT_MS = 10_000;
export const NO_REPLY_TEXT = 'Not saved: no reply from the server';

/**
 * Saves one run: sends its file CAL_SAVE_DELAY_MS after the run starts saving, then ends the run on
 * the relay's reply or, with none, after CAL_SAVE_TIMEOUT_MS. A reply counts only once this run's
 * file was sent, so a stale reply for an earlier run that lands before then is ignored.
 */
export class CalibrationSave {
  /** The save result text, once settled. */
  text: string | null = null;
  private delay: ReturnType<typeof setTimeout> | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private sent = false;

  constructor(
    private readonly run: CalibrationRun,
    private readonly send: () => void,
    private readonly onSettled: () => void,
  ) {}

  /** Call after any change to the run: schedules the send once it is saving. */
  update(): void {
    if (this.run.phase !== 'saving' || this.delay !== null) return;
    this.delay = setTimeout(() => {
      this.send();
      this.sent = true;
      this.timeout = setTimeout(() => this.settle(NO_REPLY_TEXT), CAL_SAVE_TIMEOUT_MS);
    }, CAL_SAVE_DELAY_MS);
  }

  /** The relay answered saveCalibration. Returns whether the reply was taken. */
  reply(text: string): boolean {
    return this.sent && this.settle(text);
  }

  /** The run was dropped without saving. */
  cancel(): void {
    if (this.delay !== null) clearTimeout(this.delay);
    if (this.timeout !== null) clearTimeout(this.timeout);
    this.timeout = null;
  }

  private settle(text: string): boolean {
    if (this.run.phase !== 'saving') return false;
    if (this.timeout !== null) clearTimeout(this.timeout);
    this.timeout = null;
    this.run.saved();
    this.text = text;
    this.onSettled();
    return true;
  }
}

export function calPhoneState(run: CalibrationRun, mine: boolean): PhoneState {
  if (mine) {
    return { type: 'state', screen: 'match', slot: 0, team: 0, score: '', prompt: run.prompt(), banner: run.banner(), debug: true };
  }
  return { type: 'state', screen: 'match', slot: null, team: null, score: '', prompt: null, banner: 'Calibration in progress', debug: false };
}
