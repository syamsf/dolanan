import type { Part } from './moves.ts';
import type { Key } from './words.ts';
import type { PhaseName, ShellView } from './match.ts';
import { ITEMS, type ItemKind } from './rules.ts';

export const SEEN_KEY = 'dolanan-shell-seen';
/** Where it is kept what a player has met. Both may throw: storage can be blocked. */
export interface Kept { get(): string | null; set(s: string): void }
/** The opening of the story was heard to its end in this browser, or skipped. */
export const TALE_KEY = 'dolanan-shell-tale';
export function heard(): boolean {
  try {
    return localStorage.getItem(TALE_KEY) !== null;
  } catch {
    return false; // blocked: it is told each time
  }
}
export function hears(): void {
  try {
    localStorage.setItem(TALE_KEY, '1');
  } catch {
    // It is told again next time.
  }
}
const browser: Kept = { get: () => localStorage.getItem(SEEN_KEY), set: (s) => localStorage.setItem(SEEN_KEY, s) };

/** While these last nobody has anything to do but to read. */
const LOADING: ReadonlySet<PhaseName> = new Set<PhaseName>(['deal', 'drop', 'gather', 'shake', 'put', 'fill']);
const ALL: readonly ItemKind[] = [...ITEMS, 'bell'];
/** More lines than this nobody reads before the turn begins. */
const MOST = 4;

/** What a run has that the normal match has not. */
export const TOLD = ['pot', 'times', 'yourCharms', 'goldShell', 'ownShell', 'dareFirst', 'bargainFirst'] as const satisfies readonly Key[];
type Told = (typeof TOLD)[number];
/** Those that are told as soon as they are there; the others when a load begins. */
const NOW: Partial<Record<Told, (v: ShellView) => boolean>> = {
  goldShell: (v) => v.phase.name === 'drop' && v.shown.includes('gold'),
  ownShell: (v) => v.phase.name === 'drop' && v.shown.some((k) => k === 'salt' || k === 'honey' || k === 'echo'),
  dareFirst: (v) => v.phase.name === 'dare',
  bargainFirst: (v) => v.phase.name === 'bargain',
};

const those = <T>(all: readonly T[], x: unknown): Set<T> => new Set(all.filter((k) => Array.isArray(x) && x.includes(k)));

/** The rounds teach: what a thing does is said when the player first gets one, and how it is moved is shown when they first pick it up. */
export class FirstTimes {
  private met = new Set<ItemKind>();
  private used = new Set<ItemKind>();
  private told = new Set<Told>();
  /** A shot has been counted in this match. */
  private counted = false;
  /** To be explained now. */
  lines: readonly (ItemKind | Told)[] = [];
  /** The movement to be shown now. */
  clip: Part | null = null;
  private t = Infinity;
  private loading = false;
  /** He asks something: what that is about stays there meanwhile. */
  private asked = false;
  /** The thing whose movement is being shown: put back and taken again, it is shown again. */
  private shown: number | null = null;

  constructor(private readonly kept: Kept = browser) {}

  /** `phone`: the player moves a phone. */
  update(v: ShellView, phone: boolean): void {
    if (v.t < this.t) this.load(); // another match
    this.t = v.t;
    const { items, slot } = v.seats[0]!;
    if (v.count && v.counts !== 'round') this.counted = true;
    const loading = v.human && LOADING.has(v.phase.name);
    if (!loading) {
      if (!this.asked) this.lines = [];
    } else if (!this.loading) {
      const told = v.night === null ? [] : TOLD.filter((k) => !this.told.has(k) && !NOW[k] && (k === 'pot' || (k === 'times' ? this.counted : v.charms.length > 0)));
      const met = [...new Set(items.map((x) => x.kind))].filter((k) => !this.met.has(k)).slice(0, MOST - told.length);
      this.lines = [...told, ...met];
      for (const k of told) this.told.add(k);
      if (this.lines.length > 0) this.save(this.met, met);
    }
    this.loading = loading;
    // With four lines there already they wait for the next one.
    const asked = v.human && (v.phase.name === 'dare' || v.phase.name === 'bargain');
    if (asked && !this.asked) this.lines = [];
    this.asked = asked;
    if (v.human && v.night !== null) for (const k of TOLD) {
      if (this.told.has(k) || !NOW[k]?.(v) || this.lines.length >= MOST) continue;
      this.lines = [...this.lines, k];
      this.told.add(k);
      this.save(this.met, []);
    }

    const { move } = v;
    const id = move?.by === slot && v.human && phone && (!move.touch || move.job === 'doll') ? move.id : null;
    this.clip = null;
    if (!move || id === null) return;
    const kind = move.job as ItemKind;
    if (!this.used.has(kind)) {
      this.shown = id;
      this.save(this.used, [kind]);
    }
    if (this.shown === id) this.clip = move.part;
  }

  private load(): void {
    let is: unknown = null;
    try {
      is = JSON.parse(this.kept.get() ?? 'null');
    } catch {
      // Blocked, or not ours: everything is new.
    }
    const { met, used, told } = (is ?? {}) as { met?: unknown; used?: unknown; told?: unknown };
    this.met = those(ALL, met);
    this.used = those(ALL, used);
    this.told = those(TOLD, told);
    this.lines = [];
    this.loading = this.counted = this.asked = false;
    this.shown = null;
  }

  private save(all: Set<ItemKind>, more: readonly ItemKind[]): void {
    for (const k of more) all.add(k);
    try {
      this.kept.set(JSON.stringify({ met: [...this.met], used: [...this.used], told: [...this.told] }));
    } catch {
      // Blocked or full: it still holds for this match.
    }
  }
}
