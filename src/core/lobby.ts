import type { Say } from './lang.ts';
import type { Difficulty } from './types.ts';
import { say } from './words.ts';

/** solo/versus map to GameConfig mode 'singles'; solo2 is one phone playing both of team 0 in a doubles match; friends is two to four people, each for themselves. */
/** The way a sport is played: false is the usual one (Game.special). */
export type Special = boolean | 'more' | 'friends' | 'items' | `foe-${string}`;
export type Mode = 'solo' | 'solo2' | 'versus' | 'doubles' | 'friends';

const ALL = [0, 1, 2, 3];

export interface LobbyPlayer {
  clientId: string;
  name: string;
  slot: number; // -1 = benched
  connected: boolean;
  ready: boolean; // the phone is calibrated and can swing
  app?: string; // the version of the phone's app, when it says so
  screen?: string; // the other screen they play at
  dark?: boolean; // that screen has gone
}

export class Lobby {
  mode: Mode = 'solo';
  difficulty: Difficulty = 'normal';
  gameId = 'tennis';
  length = 2;
  /** The other way to play the sport, its third one, or that of friends, if it has them (Game.special). */
  special: Special = false;
  private roster: LobbyPlayer[] = []; // join order
  /** The mode that people chose: a game may not have it. */
  private wanted: Mode = 'solo';
  /** Who sat where in each mode when it was left for another game, by player. */
  private readonly seats = new Map<Mode, ReadonlyMap<string, number>>();

  /** Slots a human may occupy in the current mode. */
  private assignable(): number[] {
    if (this.mode === 'solo' || this.mode === 'solo2') return [0];
    return this.mode === 'friends' ? ALL : this.activeSlots();
  }

  activeSlots(): number[] {
    if (this.mode === 'friends') return ALL.filter((s) => this.holder(s)); // only those who are there
    return this.mode === 'doubles' || this.mode === 'solo2' ? ALL : [0, 2];
  }

  private holder(slot: number): LobbyPlayer | undefined {
    return this.roster.find((p) => p.slot === slot);
  }

  private fallbackName(p: LobbyPlayer): string {
    const n = p.slot >= 0 ? p.slot + 1 : this.bench().indexOf(p) + 1;
    return `Player ${n}`;
  }

  join(clientId: string, name: string, app?: string, screen?: string): LobbyPlayer {
    const trimmed = name.trim();
    const existing = this.roster.find((p) => p.clientId === clientId);
    if (existing) {
      existing.connected = true;
      existing.ready = false; // a rejoin must say `ready` again
      if (trimmed) existing.name = trimmed;
      existing.app = app;
      existing.screen = screen;
      existing.dark = false;
      return existing;
    }
    const slot = this.assignable().find((s) => !this.holder(s)) ?? -1;
    const player: LobbyPlayer = { clientId, name: trimmed, slot, connected: true, ready: false, app, ...(screen !== undefined ? { screen } : {}) };
    this.roster.push(player);
    if (!trimmed) player.name = this.fallbackName(player);
    return player;
  }

  leave(clientId: string): void {
    const p = this.roster.find((q) => q.clientId === clientId);
    if (p) {
      p.connected = false;
      p.ready = false;
    }
  }

  /** Another screen has gone, or is back. */
  setDark(screen: string, dark: boolean): void {
    for (const p of this.roster) if (p.screen === screen) p.dark = dark;
  }

  setReady(clientId: string, ready: boolean): void {
    const p = this.roster.find((q) => q.clientId === clientId);
    if (p) p.ready = ready;
  }

  /** Forget a player entirely (a phone that left the lobby); the first benched player takes the freed slot. */
  remove(clientId: string): void {
    const i = this.roster.findIndex((q) => q.clientId === clientId);
    if (i < 0) return;
    const [gone] = this.roster.splice(i, 1);
    if (gone.slot < 0 || !this.assignable().includes(gone.slot)) return;
    const next = this.bench()[0];
    if (next) next.slot = gone.slot;
  }

  pickTeam(clientId: string, team: 0 | 1): boolean {
    const p = this.roster.find((q) => q.clientId === clientId);
    if (!p || this.mode === 'friends') return false;
    if (p.slot >= 0 && (p.slot < 2 ? 0 : 1) === team) return true;
    const free = this.assignable().find((s) => (s < 2 ? 0 : 1) === team && !this.holder(s));
    if (free === undefined) return false;
    p.slot = free;
    return true;
  }

  setGame(id: string, defaultLength: number): void {
    this.gameId = id;
    this.length = defaultLength;
    this.special = false;
  }

  /** The people here want to play it this way. */
  setMode(mode: Mode): void {
    this.wanted = mode;
    if (mode === this.mode) return;
    this.seat(mode);
    this.seats.clear();
  }

  /** Another game: played in the way that `modeOf` makes of the one they wanted. Who sat where in it before does so again. */
  fit(modeOf: (wanted: Mode) => Mode): void {
    const mode = modeOf(this.wanted);
    if (mode === this.mode) return;
    this.seats.set(this.mode, new Map(this.roster.map((p) => [p.clientId, p.slot])));
    this.seat(mode);
    const seats = this.seats.get(mode);
    if (!seats) return;
    const usable = new Set(this.assignable());
    const before = new Map<LobbyPlayer, number>();
    for (const p of this.roster) {
      const slot = seats.get(p.clientId) ?? -1;
      if (usable.delete(slot)) before.set(p, slot);
    }
    const free = [...usable];
    for (const p of this.roster) p.slot = before.get(p) ?? free.shift() ?? -1;
  }

  private seat(mode: Mode): void {
    this.mode = mode;
    // Keep humans in slot order first, then the bench in join order.
    const ordered = [...this.roster].sort((a, b) => {
      const ka = a.slot >= 0 ? a.slot : Infinity;
      const kb = b.slot >= 0 ? b.slot : Infinity;
      return ka - kb;
    });
    const slots = this.assignable();
    ordered.forEach((p, i) => {
      p.slot = i < slots.length ? slots[i] : -1;
    });
  }

  players(): LobbyPlayer[] {
    return [...this.roster];
  }

  slotController(slot: number): 'human' | 'ai' {
    return this.holder(slot) ? 'human' : 'ai';
  }

  bench(): LobbyPlayer[] {
    return this.roster.filter((p) => p.slot < 0);
  }

  canStart(): { ok: boolean; reason?: Say } {
    const connected = this.roster.filter((p) => p.connected);
    if (connected.length === 0) return { ok: false, reason: say('noOne') };
    if (this.mode === 'solo' || this.mode === 'solo2') {
      const ok = connected.length === 1 && connected[0].slot === 0;
      if (!ok) return { ok, reason: say('soloEither') };
    } else if (this.mode === 'versus') {
      const ok = [0, 2].every((s) => this.holder(s)?.connected);
      if (!ok) return { ok, reason: say('versusTwo') };
    } else if (this.mode === 'friends') {
      if (connected.filter((p) => p.slot >= 0).length < 2) return { ok: false, reason: say('friendsTwo') };
    }
    const waiting = connected.find((p) => p.slot >= 0 && !p.ready);
    if (waiting) return { ok: false, reason: say('notReady', { name: waiting.name }) };
    const unseeing = connected.find((p) => p.slot >= 0 && p.dark);
    if (unseeing) return { ok: false, reason: say('screenGoneOf', { name: unseeing.name }) };
    return { ok: true };
  }
}
