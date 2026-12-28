import type { Rng } from '../../core/rng.ts';
import { halves, loadedAs, lookOf, sortOf, type Look, type Sort, type Shell, type ShellKind, type Told, type Used } from './rules.ts';

/** What is told of a load; in fog only how many there are. */
export type Load = Told | { all: number };
export const isFog = (l: Load): l is { all: number } => 'all' in l;
export const loaded = (l: Load): number => ('all' in l ? l.all : l.live + l.blank);

/** What one player knows of the gun. Nobody's order of shells gets in here: whoever decides from this cannot cheat. */
export interface Mind {
  /** After all were mixed: what should be left, on average. */
  told: Load;
  /** The spent ones that are remembered, as they were loaded. */
  gone: readonly ShellKind[];
  /** Those that were seen, by place, 0 the chamber, as they are now. */
  seen: ReadonlyMap<number, ShellKind>;
  /** How many are in the gun. */
  left: number;
  /** The places of those that were turned with the coin, as everyone saw. */
  turned: ReadonlySet<number>;
  /** Those that somebody added and that might be in the chamber: live, blank, or nobody told them which. */
  more: { live: number; blank: number; either: number };
  /** The player's own shell: what it counts as while it is in the gun, or null; and its place, if they have seen it there. Everybody sees which one it is when it comes out. */
  own: ShellKind | null;
  ownAt: number | null;
  /** What they saw in the chamber is salt: it takes no lamp. */
  salt: boolean;
  /** The other one has seen the shell in the chamber. */
  theirs: boolean;
  /** Chili in the eyes: they know nothing. */
  blind: boolean;
}

const lives = (all: Iterable<ShellKind>): number => [...all].filter((k) => k === 'live').length;

/** How likely it is to draw just `l` live and `b` blank ones, one after the other, from so many. */
function drawn(live: number, blank: number, l: number, b: number): number {
  let p = 1;
  for (let i = 0; i < l + b; i++) p *= Math.max(0, i < l ? live - i : blank - (i - l)) / (live + blank - i);
  return p;
}
/** How many live ones there may be among those that nobody told of, and how likely each number is. */
function perhaps(either: number): number[] {
  let all = [1];
  for (let i = 0; i < either; i++) all = [...all, 0].map((p, k) => (p + (all[k - 1] ?? 0)) / 2);
  return all;
}

/** Of the shells that were neither remembered nor seen: how many there are, and how many of them are live, as they were loaded. Where that is not told it is the average over what may be in there. A shell that was forgotten might, for all they know, still be in there. */
export function unseen(m: Omit<Mind, 'left' | 'theirs' | 'blind' | 'salt'>): { live: number; all: number } {
  const others = theOthers(m);
  // It lies among them, and nobody knows where.
  return m.own !== null && m.ownAt === null ? { live: others.live + Number(m.own === 'live'), all: others.all + 1 } : others;
}
function theOthers({ told, gone, seen, turned, more, ownAt }: Parameters<typeof unseen>[0]): { live: number; all: number } {
  const asLoaded = [...gone, ...[...seen].filter(([at]) => at !== ownAt).map(([at, kind]) => loadedAs({ kind, turned: turned.has(at) }))];
  const n = loaded(told) + more.live + more.blank + more.either;
  const l = lives(asLoaded);
  const all = Math.max(0, n - asLoaded.length);
  const first = 'all' in told ? halves(told.all).map((live) => ({ live, p: 1 })) : [{ live: told.live, p: 1 }];
  if (first.length === 1 && more.either === 0) return { live: first[0]!.live + more.live - l, all };
  const may = first.flatMap((f) => perhaps(more.either).map((p, k) => ({ live: f.live + more.live + k, p: f.p * p }))).map((m) => ({ ...m, p: m.p * drawn(m.live, n - m.live, l, asLoaded.length - l) }));
  const sum = may.reduce((s, m) => s + m.p, 0);
  return { live: sum > 0 ? may.reduce((s, m) => s + m.p * (m.live - l), 0) / sum : all / 2, all };
}

/** That the chamber is live. */
export function chance(m: Mind): number {
  if (m.blind) return 0.5;
  const chamber = m.seen.get(0);
  if (chamber) return chamber === 'live' ? 1 : 0;
  const { live, all } = unseen(m);
  const p = all > 0 ? Math.min(1, Math.max(0, live / all)) : 0.5;
  return m.turned.has(0) ? 1 - p : p;
}

type Known = Pick<Shell, 'id' | 'kind' | 'turned' | 'sort'>;
/** What one player knows of one place in the row. */
interface Place { seen: Known | null; turned: boolean; theirs: boolean }
const unknown = (): Place => ({ seen: null, turned: false, theirs: false });
/** One that was added: its kind, if they were told, and how many places in front of it are certainly others. */
interface Added { kind: ShellKind | null; behind: number }
const other = (kind: ShellKind): ShellKind => (kind === 'live' ? 'blank' : 'live');

/** Keeps one player's mind up to date with what they may see. */
export class Memory {
  private told: Load = { live: 0, blank: 0 };
  private gone: ShellKind[] = [];
  private row: Place[] = [];
  private added: Added[] = [];
  private blind = false;
  /** What the player's own shell counts as, while they think it is in the gun. */
  private own: ShellKind | null = null;
  /** Nobody could count what is left: one that was turned unseen, or one of somebody else, is among the others. */
  private vague = false;

  /** `keeps`: how many of the spent ones are remembered, 0..1. */
  constructor(public keeps: number, private readonly rng: Rng) {}

  newLoad(told: Load): void {
    this.told = { ...told };
    this.gone = [];
    this.added = [];
    this.row = Array.from({ length: loaded(told) }, unknown);
    this.blind = this.vague = false;
    this.own = null;
  }
  /** The player's own shell is in this load, on top of those that were told. */
  owns(kind: ShellKind): void {
    this.own = kind;
    this.row.push(unknown());
  }
  private isOwn(s: Pick<Shell, 'sort' | 'turned'>): boolean { const sort = sortOf(s); return this.own !== null && sort !== null && sort !== 'gold'; }
  /** One that was turned with the coin and looks like any other: it may have been the player's own, unless they knew it before. */
  private confused({ turned }: Place, kind: ShellKind, sort: Sort | null): void {
    if (turned && sort === null && other(kind) === this.own) this.lost();
  }
  /** Nobody can tell it from the others any more. */
  private lost(): void {
    if (this.own) this.added.push({ kind: this.own, behind: 0 });
    this.own = null;
  }

  /** `place`: from 1, the chamber. */
  sees(place: number, { id, kind, turned = false, sort = null }: Pick<Known, 'id' | 'kind'> & Partial<Known>): void {
    const at = this.row[place - 1];
    if (!at || this.blind) return;
    const known = at.seen !== null;
    at.seen = { id, kind, turned, sort };
    if (!known) this.confused(at, kind, sortOf(at.seen));
  }
  /** The other one was shown that shell, and everybody saw them look. */
  theySee(place: number): void {
    const at = this.row[place - 1];
    if (at) at.theirs = true;
  }

  /** The coin was used. */
  turns(): void {
    const [chamber] = this.row;
    if (!chamber) return;
    if (chamber.seen && this.isOwn(chamber.seen)) this.lost(); // it looks like any other now
    chamber.turned = !chamber.turned;
    if (chamber.seen) chamber.seen = { ...chamber.seen, kind: other(chamber.seen.kind), turned: !chamber.seen.turned };
  }

  /** The one in the chamber comes last now. */
  moves(): void {
    const chamber = this.row.shift();
    if (chamber) this.row.push(chamber);
    for (const a of this.added) a.behind--;
  }

  /** They are in an order that nobody knows: only how many live ones there should be is left. */
  mixes(): void {
    const unknownTurned = this.row.some((x) => x.turned && !x.seen);
    if (unknownTurned) this.lost();
    const mind = { ...this.mind, more: this.more(Infinity) };
    const { live, all } = theOthers(mind);
    const p = all > 0 ? live / all : 0.5;
    this.vague ||= isFog(this.told) || unknownTurned || this.added.some((a) => a.kind === null);
    // The player's own one stays what it is: it is counted apart from the others.
    const rest = this.row.filter((_, i) => i !== mind.ownAt);
    const own = this.own === null ? 0 : 1;
    const now = rest.reduce((n, { seen, turned }) => n + (seen ? Number(seen.kind === 'live') : turned ? 1 - p : p), 0) - (own > 0 && mind.ownAt === null ? p : 0);
    this.told = { live: now, blank: this.row.length - own - now };
    this.gone = [];
    this.added = [];
    this.row = this.row.map(unknown);
  }

  /** One more, of this kind, or null: they are not told. It is behind all that was seen or turned. */
  adds(kind: ShellKind | null): void {
    // What is spent already cannot be the new one: it is taken off the numbers now.
    const { gone, told } = this;
    if (isFog(told)) {
      const { live, all } = theOthers({ ...this.mind, seen: new Map(), more: this.more(Infinity) });
      this.told = { live, blank: all - live };
      this.added = [];
      this.vague = true;
    } else {
      const spent = { live: lives(gone), blank: gone.length - lives(gone) };
      this.told = { live: Math.max(0, told.live - spent.live), blank: Math.max(0, told.blank - spent.blank) };
      // More of a kind than were told: some of those that had been added are out.
      for (const k of ['live', 'blank'] as const) for (let n = spent[k] - told[k]; n > 0.999; n--) {
        const at = [k, null].map((x) => this.added.findIndex((a) => a.kind === x)).find((i) => i >= 0);
        if (at !== undefined) this.added.splice(at, 1);
      }
    }
    this.gone = [];
    this.added.push({ kind, behind: this.row.reduce((n, p, i) => (p.seen || p.turned ? i + 1 : n), 0) });
    this.row.push(unknown());
  }

  /** Chili in the eyes, until the next load. */
  blinds(): void {
    this.blind = true;
    for (const p of this.row) p.seen = null;
  }

  /** It came out, and all could see it. */
  out(shell: Pick<Shell, 'kind' | 'turned'> & Partial<Pick<Shell, 'sort'>>): void {
    const chamber = this.row.shift();
    // Once they were mixed nobody can tell which one it was that was turned.
    const sort = sortOf({ sort: shell.sort ?? null, turned: shell.turned });
    if (this.rng() < this.keeps) {
      if (this.isOwn({ sort, turned: false })) {
        this.own = null; // and it says nothing about the others
        for (const a of this.added) a.behind--;
        return;
      }
      if (chamber && !chamber.seen) this.confused(chamber, shell.kind, sort);
      const loaded = chamber?.turned ? other(shell.kind) : shell.kind;
      const { told } = this;
      // Certainly none of those that were added: then it is off the numbers at once.
      if (this.added.length > 0 && !isFog(told) && this.added.every((a) => a.behind > 0)) this.told = loaded === 'live' ? { ...told, live: Math.max(0, told.live - 1) } : { ...told, blank: Math.max(0, told.blank - 1) };
      else this.gone.push(loaded);
    }
    for (const a of this.added) a.behind--;
  }

  /** Of those that were added, the ones that may lie at place `at`. */
  private more(at: number): Mind['more'] {
    const may = this.added.filter((a) => a.behind <= at);
    const n = (kind: ShellKind | null): number => may.filter((a) => a.kind === kind).length;
    return { live: n('live'), blank: n('blank'), either: n(null) };
  }

  get mind(): Mind {
    const { row } = this;
    const at = row.findIndex((p) => p.seen !== null && this.isOwn(p.seen));
    return {
      told: this.told, gone: this.gone, blind: this.blind, left: row.length, more: this.more(0), theirs: row[0]?.theirs ?? false, salt: !!row[0]?.seen && sortOf(row[0].seen) === 'salt',
      own: this.own, ownAt: this.own === null ? null : at < 0 ? null : at,
      turned: new Set(row.flatMap((p, i) => (p.turned ? [i] : []))), seen: new Map(row.flatMap((p, i): [number, ShellKind][] => (p.seen ? [[i, p.seen.kind]] : []))),
    };
  }
  /** What is left by the count, as it was loaded; null when nobody could say: chili, fog, somebody else's spare shell, or a turned one among the mixed. */
  get rest(): Told | null {
    const { told, gone, added } = this;
    if (this.blind || this.vague || isFog(told) || added.some((a) => a.kind === null)) return null;
    const live = told.live + Number(this.own === 'live') + added.filter((a) => a.kind === 'live').length - lives(gone);
    const blank = told.blank + Number(this.own === 'blank') + added.filter((a) => a.kind === 'blank').length - (gone.length - lives(gone));
    return { live: Math.round(live), blank: Math.round(blank) };
  }
  /** What they have seen, by place from 1, the chamber. */
  get looks(): { place: number; kind: Look }[] { return this.row.flatMap(({ seen }, i) => (seen ? [{ place: i + 1, kind: lookOf(seen) }] : [])); }
  /** The shells they have seen that are still in the gun. */
  get ids(): ReadonlySet<number> { return new Set(this.row.flatMap((p) => (p.seen ? [p.seen.id] : []))); }
}

/** The shells that keep their places when one is added: somebody has seen them, or they were turned. */
export const settled = (shells: readonly Shell[], minds: Iterable<Memory>): ReadonlySet<number> => new Set([...shells.filter((s) => s.turned).map((s) => s.id), ...[...minds].flatMap((m) => [...m.ids])]);

/** What `by` did with a thing, as far as each of them may know it: this alone fills their memories. */
export function learns(used: Used, by: number, minds: ReadonlyMap<number, Memory>): void {
  const shown = (slot: number, place: number, shell: Shell): void => {
    for (const [s, m] of minds) {
      if (s === slot) m.sees(place, shell);
      else m.theySee(place);
    }
  };
  switch (used.kind) {
    case 'magnifier': return shown(by, 1, used.shell);
    case 'card': return shown(by, used.place, used.shell);
    case 'dice': return shown(used.by, used.place, used.shell);
    case 'oil': return used.shells.forEach((shell, i) => shown(by, i + 1, shell));
    case 'coin': for (const m of minds.values()) m.turns(); return;
    case 'driver': for (const m of minds.values()) m.moves(); return;
    case 'shaker': for (const m of minds.values()) m.mixes(); return;
    case 'spare': for (const [s, m] of minds) m.adds(s === by ? used.shell.kind : null); return;
    case 'chili': for (const [s, m] of minds) if (s !== by) m.blinds(); return;
    default:
  }
}
