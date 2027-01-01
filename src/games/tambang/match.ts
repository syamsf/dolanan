import type { GameConfig, GameView, PlayerInput } from '../../core/game.ts';
import { StageMatch } from '../../core/stage/match.ts';
import { Thumb } from '../../core/stage/thumb.ts';
import { v3 } from '../../core/vec.ts';
import type { Pad, SwordKind, TableKind } from '../../shared/protocol.ts';
import { LEVELS, SLOW, T, type Doing } from './rules.ts';
import { sideOf, Tug, type Puller, type Side, type TugEvent } from './tug.ts';

/** What happened last. `side`: who it is about; `slot`: if it is about one of them. */
export interface News { no: number; is: 'go' | 'held' | 'slip' | 'caught' | 'edge' | 'won' | 'tired'; side: Side; slot: number | null }
export interface ManView { slot: number; does: Doing; /** s in it, and how long it lasts */ t: number; long: number; breath: number; tired: boolean; strain: number }
export interface TambangView {
  phase: 'ready' | 'pull' | 'fall' | 'over';
  /** s in it; and into the pull, less than 0 before it */
  since: number;
  t: number;
  /** from 1, and how many there are at most */
  pull: number;
  pulls: number;
  /** the flag, m: + is towards side 0; its speed; how hard the rope is pulled, 0..1 */
  x: number;
  v: number;
  tension: number;
  slides: Side | null;
  men: readonly ManView[];
  /** s until each side is open, less than 0 for as long as it has been; null when nothing says so */
  opens: readonly [number | null, number | null];
  /** each side leans in to pull, as it seems */
  comes: readonly [boolean, boolean];
  wins: readonly [number, number];
  /** who won this pull */
  won: Side | null;
  /** the only person in the match: whoever sits before it is them */
  alone: number | null;
  /** who plays by keyboard */
  keys: readonly number[];
  /** by side: a person is in it */
  people: readonly [boolean, boolean];
  /** time goes slowly now */
  slow: boolean;
  news: News | null;
}
const STEP = 1 / 60;
const short = (x: number): number => Math.round(x * 1000) / 1000;
const PAD: Pad = { buttons: [{ id: 'brace', text: ['Hold to dig in', 'Tahan: bertahan'], hold: true, main: true }] };

/** Tarik tambang: one against one, or two against two. In a pair of one person (`cfg.pair`) the computer is the partner. */
export class TambangMatch extends StageMatch {
  readonly tug: Tug;
  private phase: TambangView['phase'] = 'ready';
  private since = 0;
  private news: News | null = null;
  private no = 0;
  private stop = 0;
  private readonly thumbs = new Map<number, Thumb>();
  /** By slot: a key is held to dig in; and since when they dig in, s of the match. */
  private readonly keyed = new Map<number, boolean>();
  private readonly dug = new Map<number, number>();

  constructor(cfg: GameConfig) {
    super(cfg);
    for (const s of this.slots) this.thumbs.set(s, new Thumb());
    this.tug = new Tug(this.slots, (s) => (this.person(s) ? null : LEVELS[cfg.difficulty]), Math.ceil(cfg.length / 2), this.rng);
  }
  private person(slot: number): boolean { return this.human(slot) && !(this.cfg.pair && slot === 1); }

  override setController(slot: number, c: 'human' | 'ai'): void {
    super.setController(slot, c);
    this.keyed.delete(slot);
    this.thumbs.set(slot, new Thumb());
    const p = this.tug.of(slot);
    p.level = this.person(slot) ? null : LEVELS[this.cfg.difficulty];
    p.brace = false;
  }
  protected override hears(slot: number, i: PlayerInput): void {
    if (this.thumbs.get(slot)?.hears(i)) return;
    if (i.kind === 'hold') this.keyed.set(slot, i.y > 0.5);
  }

  private says(is: News['is'], side: Side, slot: number | null = null): void { this.news = { no: ++this.no, is, side, slot }; }
  private feels(side: Side, kind: SwordKind | TableKind): void { for (const p of this.tug.side(side)) if (!p.level) this.tell({ type: 'buzz', slot: p.slot, kind }); }
  /** `slot`: whose doing it is. */
  private shows(name: string, side: Side, slot: number | null = null, more: object = {}): void {
    this.tell({ type: 'fx', name, data: { side, slot, own: this.tug.side(side).some((p) => !p.level), ...more } });
  }

  protected go(dt: number): void {
    if (this.phase === 'over') { this.since += dt; return; }
    if (this.stop > 0) { this.stop -= dt; return; }
    const sec = this.phase === 'fall' && this.since < SLOW.fall ? dt * SLOW.rate : dt;
    this.since += dt;
    for (const p of this.tug.all) {
      if (p.level) continue;
      const thumb = this.thumbs.get(p.slot)!;
      while (thumb.press() !== null); // what counts is whether it is held
      p.brace = thumb.holds('brace') || this.keyed.get(p.slot) === true;
      const f = this.flick(p.slot);
      // Whichever way: a phone is held in a fist, and swung back.
      if (f && this.tug.heave(p.slot, this.late(p.slot, f))) this.flicked.set(p.slot, f);
      if (p.does !== 'brace') this.dug.delete(p.slot);
      else if (!this.dug.has(p.slot)) this.dug.set(p.slot, this.clock);
    }
    const n = Math.max(1, Math.ceil(sec / STEP - 0.01));
    for (let i = 0; i < n; i++) this.tug.step(sec / n);
    for (const e of this.tug.events.splice(0)) this.hearsOf(e);
  }
  private readonly flicked = new Map<number, ReturnType<StageMatch['flick']>>();

  private hearsOf(e: TugEvent): void {
    switch (e.is) {
      case 'start': this.phase = 'ready'; this.since = 0; this.news = null; this.shows('start', 0); break;
      case 'go': this.phase = 'pull'; this.since = 0; this.says('go', 0); this.shows('go', 0); break;
      case 'load': this.shows('load', e.who.side, e.who.slot); if (!e.who.level) this.tell({ type: 'buzz', slot: e.who.slot, kind: 'tick' }); break;
      case 'heave':
        this.shows('heave', e.who.side, e.who.slot, { tired: e.tired });
        if (e.tired && !e.who.level) this.says('tired', e.who.side, e.who.slot);
        break;
      case 'together': this.shows('together', e.side); break;
      case 'held': {
        const over = (1 - e.who.side) as Side;
        this.says('held', over);
        this.shows('held', over);
        this.feels(over, 'block');
        this.feels(e.who.side, 'blocked');
        break;
      }
      case 'done': this.record(e.who); break;
      case 'slip':
        this.says('slip', e.side);
        this.shows('slip', e.side);
        this.feels(e.side, 'struck');
        this.feels((1 - e.side) as Side, 'cut');
        this.stop = SLOW.slip;
        break;
      case 'caught': this.says('caught', e.side); this.shows('caught', e.side); for (const p of this.tug.side(e.side)) if (!p.level) this.moved(p.slot, 'brace', 'stop', { more: { x: short(this.tug.x) } }); break;
      case 'edge': this.says('edge', e.side); this.shows('edge', e.side); this.feels(e.side, 'beat'); break;
      case 'pull':
        this.phase = 'fall';
        this.since = 0;
        this.says('won', e.side);
        this.shows('pull', e.side, null, { by: e.by });
        this.feels((1 - e.side) as Side, 'splash');
        this.feels(e.side, 'cut');
        this.moved(this.tug.side(e.side)[0]!.slot, 'end', e.by === 'line' ? 'line' : 'slow', { more: { secs: short(this.tug.t), x: short(this.tug.x) } });
        this.tell({ type: 'point', team: e.side });
        break;
      case 'over': this.phase = 'over'; this.since = 0; this.tell({ type: 'match', team: this.tug.over! }); break;
    }
  }
  /** A heave is over: what came of it, and what those did whom it was for. */
  private record(p: Puller): void {
    const f = this.flicked.get(p.slot) ?? null;
    this.flicked.delete(p.slot);
    this.moved(p.slot, 'heave', p.slid ? 'slid' : p.held && p.won < 0.05 ? 'held' : p.won > 0.03 ? 'won' : 'none', {
      faced: p.faced, ...(p.opened === null ? {} : { late: p.opened }), more: { by: short(p.won), breath: short(p.breath), x: short(this.tug.x) },
    }, p.level ? null : f);
    for (const q of this.tug.side((1 - p.side) as Side)) {
      if (q.level) continue;
      const since = this.dug.get(q.slot);
      if (since === undefined) this.moved(q.slot, 'brace', 'missed', { faced: 'heave' });
      else this.moved(q.slot, 'brace', 'held', { faced: 'heave', late: since - (this.clock - T.heave), more: { breath: short(q.breath) } });
    }
  }

  get view(): GameView {
    const { tug, phase } = this;
    const people = ([0, 1] as const).map((s) => tug.side(s).some((p) => !p.level)) as [boolean, boolean];
    const persons = tug.all.filter((p) => !p.level);
    const on = phase === 'pull';
    const scene: TambangView = {
      phase, since: this.since, t: tug.t, pull: tug.pull, pulls: this.cfg.length, x: short(tug.x), v: short(tug.v), tension: short(tug.tension), slides: tug.slides,
      men: tug.all.map((p) => ({ slot: p.slot, does: p.does, t: short(p.t), long: short(p.long), breath: short(p.breath), tired: tug.tired(p), strain: short(p.strain) })),
      opens: on ? [tug.opens(0), tug.opens(1)] : [null, null], comes: on ? [tug.comes(0), tug.comes(1)] : [false, false],
      wins: [...tug.wins], won: tug.won, alone: persons.length === 1 ? persons[0]!.slot : null, keys: this.cfg.keys ?? [], people, slow: phase === 'fall' && this.since < SLOW.fall, news: this.news,
    };
    const [a, b] = tug.wins;
    const label = `${a}\u2013${b}`;
    return {
      phase, serveWaitSlot: null, atServeBoundary: phase !== 'pull', paused: this.paused,
      players: tug.all.map((p) => ({ slot: p.slot, team: p.side, pos: v3(0, 0, 0), swinging: 0, owner: false })),
      scoreLabel: label, hudScore: { games: null, points: [String(a), String(b)], serving: 0 }, resultLabel: label, ...this.phones(),
      winner: phase === 'over' && this.since >= SLOW.over ? tug.over : null, ball: null, contact: null, landing: null, threat: null, scene,
    };
  }
  /** What each phone says to do now, and its one button. */
  private phones(): Pick<GameView, 'hows' | 'pads'> {
    const [hows, pads] = [new Map<number, readonly [string, string]>(), new Map<number, Pad>()];
    if (this.phase === 'over') return { hows, pads };
    for (const p of this.tug.all) {
      if (p.level) continue;
      pads.set(p.slot, PAD);
      if (this.tug.tired(p) && this.phase === 'pull') hows.set(p.slot, ['Out of breath: let go of the button, and do nothing for a moment.', 'Kehabisan napas: lepas tombolnya, dan diam dulu sebentar.']);
    }
    return { hows, pads };
  }
}
