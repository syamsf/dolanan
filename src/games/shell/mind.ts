import type { Rng } from '../../core/rng.ts';
import { halves, loadedAs, type Shell, type ShellKind, type Told } from './rules.ts';

/** What is told of a load; in fog only how many there are. */
export type Load = Told | { all: number };
export const isFog = (l: Load): l is { all: number } => 'all' in l;
export const loaded = (l: Load): number => ('all' in l ? l.all : l.live + l.blank);

/** What one player knows of the gun. Nobody's order of shells gets in here: whoever decides from this cannot cheat. */
export interface Mind {
  told: Load;
  /** The spent ones that are remembered, as they were loaded. */
  gone: readonly ShellKind[];
  /** Those that were seen, by place, 0 the chamber, as they are now. */
  seen: ReadonlyMap<number, ShellKind>;
  /** How many are in the gun. */
  left: number;
  /** The one in the chamber was turned with the coin, as everyone saw. */
  turned: boolean;
}

const lives = (all: Iterable<ShellKind>): number => [...all].filter((k) => k === 'live').length;

/** How likely it is to draw just `l` live and `b` blank ones, one after the other, from so many. */
function drawn(live: number, blank: number, l: number, b: number): number {
  let p = 1;
  for (let i = 0; i < l + b; i++) p *= Math.max(0, i < l ? live - i : blank - (i - l)) / (live + blank - i);
  return p;
}

/** Of the shells that were neither remembered nor seen: how many there are, and how many of them are live, as they were loaded. In fog that is the average over what may have been loaded. A shell that was forgotten might, for all they know, still be in there. */
export function unseen({ told, gone, seen, turned }: Mind): { live: number; all: number } {
  const chamber = seen.get(0);
  const asLoaded = [...gone, ...[...seen].flatMap(([at, k]) => (at > 0 ? [k] : [])), ...(chamber ? [loadedAs({ kind: chamber, turned })] : [])];
  const n = loaded(told);
  const l = lives(asLoaded);
  const all = n - asLoaded.length;
  if (!('all' in told)) return { live: told.live - l, all };
  const may = halves(n).map((live) => ({ live, p: drawn(live, n - live, l, asLoaded.length - l) }));
  const sum = may.reduce((s, m) => s + m.p, 0);
  return { live: sum > 0 ? may.reduce((s, m) => s + m.p * (m.live - l), 0) / sum : all / 2, all };
}

/** That the chamber is live. */
export function chance(m: Mind): number {
  const chamber = m.seen.get(0);
  if (chamber) return chamber === 'live' ? 1 : 0;
  const { live, all } = unseen(m);
  const p = all > 0 ? live / all : 0.5;
  return m.turned ? 1 - p : p;
}

/** Keeps one player's mind up to date with what they may see. */
export class Memory {
  private told: Load = { live: 0, blank: 0 };
  private gone: ShellKind[] = [];
  /** By how many shells were out when it is in the chamber. */
  private seen = new Map<number, { id: number; kind: ShellKind }>();
  private outs = 0;
  private turned = false;

  /** `keeps`: how many of the spent ones are remembered, 0..1. */
  constructor(public keeps: number, private readonly rng: Rng) {}

  newLoad(told: Load): void {
    this.told = { ...told };
    this.gone = [];
    this.seen.clear();
    this.outs = 0;
    this.turned = false;
  }

  /** `place`: from 1, the chamber. */
  sees(place: number, { id, kind }: Pick<Shell, 'id' | 'kind'>): void { this.seen.set(this.outs + place - 1, { id, kind }); }

  /** The coin was used. */
  turns(): void {
    this.turned = !this.turned;
    const chamber = this.seen.get(this.outs);
    if (chamber) chamber.kind = chamber.kind === 'live' ? 'blank' : 'live';
  }

  /** It came out, and all could see it. */
  out(shell: Pick<Shell, 'kind' | 'turned'>): void {
    if (this.rng() < this.keeps) this.gone.push(loadedAs(shell));
    this.seen.delete(this.outs++);
    this.turned = false;
  }

  get mind(): Mind {
    return {
      told: this.told, gone: this.gone, turned: this.turned, left: loaded(this.told) - this.outs,
      seen: new Map([...this.seen].map(([at, { kind }]) => [at - this.outs, kind])),
    };
  }
  /** The shells they have seen that are still in the gun. */
  get ids(): ReadonlySet<number> { return new Set([...this.seen.values()].map((s) => s.id)); }
}
