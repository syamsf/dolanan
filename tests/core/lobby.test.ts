import { describe, expect, it } from 'vitest';
import { Tongue, type Say } from '../../src/core/lang.ts';
import { modeForGame } from '../../src/core/helpers.ts';
import { Lobby } from '../../src/core/lobby.ts';
import { archery, badminton, bowling, GAMES, shell, sword, tennis } from '../../src/games/index.ts';

/** With the reason as it is read in English. */
const read = ({ ok, reason }: { ok: boolean; reason?: Say }): { ok: boolean; reason?: string } => ({ ok, ...(reason ? { reason: new Tongue('en').say(reason) } : {}) });

describe('Lobby', () => {
  it('first phone gets slot 0, second slot 2 in singles', () => {
    const l = new Lobby();
    l.setMode('versus');
    expect(l.join('c1', 'A').slot).toBe(0);
    expect(l.join('c2', 'B').slot).toBe(2);
    expect(l.activeSlots()).toEqual([0, 2]);
  });

  it('rejoin with same clientId keeps slot and reconnects', () => {
    const l = new Lobby();
    l.join('c1', 'A');
    l.leave('c1');
    const gone = l.players().find((p) => p.clientId === 'c1')!;
    expect(gone.connected).toBe(false);
    expect(gone.slot).toBe(0);
    const back = l.join('c1', 'A');
    expect(back.slot).toBe(0);
    expect(back.connected).toBe(true);
    expect(l.players()).toHaveLength(1);
  });

  it('pickTeam moves to the other team when a slot is free, refuses when full', () => {
    const l = new Lobby();
    l.setMode('doubles');
    l.join('c1', 'A');
    expect(l.pickTeam('c1', 1)).toBe(true);
    expect(l.players()[0].slot).toBe(2);
    l.join('c2', 'B'); // slot 0
    l.join('c3', 'C'); // slot 1
    expect(l.pickTeam('c2', 1)).toBe(true); // slot 3
    expect(l.pickTeam('c3', 1)).toBe(false); // team 1 full
    expect(l.players().find((p) => p.clientId === 'c3')!.slot).toBe(1);
  });

  it('switching doubles → solo with 3 humans benches extras and canStart is false with the solo reason', () => {
    const l = new Lobby();
    l.setMode('doubles');
    l.join('c1', 'A');
    l.join('c2', 'B');
    l.join('c3', 'C');
    l.setMode('solo');
    expect(l.players().find((p) => p.clientId === 'c1')!.slot).toBe(0);
    expect(l.bench().map((p) => p.clientId)).toEqual(['c2', 'c3']);
    expect(read(l.canStart())).toEqual({
      ok: false,
      reason: 'Solo is for one player — pick Versus or Doubles',
    });
  });

  it('doubles with 1 human: slotController is ai for the 3 others', () => {
    const l = new Lobby();
    l.setMode('doubles');
    l.join('c1', 'A');
    l.setReady('c1', true);
    expect(l.slotController(0)).toBe('human');
    expect([1, 2, 3].map((s) => l.slotController(s))).toEqual(['ai', 'ai', 'ai']);
    expect(l.canStart().ok).toBe(true);
  });

  it('canStart reasons', () => {
    const l = new Lobby();
    expect(read(l.canStart()).reason).toBe('Scan the QR code to join');
    l.join('c1', 'A');
    l.setReady('c1', true);
    expect(read(l.canStart())).toEqual({ ok: true });
    l.setMode('versus');
    expect(read(l.canStart()).reason).toBe('Versus needs two phones');
    l.join('c2', 'B');
    l.setReady('c2', true);
    expect(l.canStart().ok).toBe(true);
    l.setMode('solo');
    expect(read(l.canStart()).reason).toBe('Solo is for one player — pick Versus or Doubles');
  });

  it('uses a Player N fallback name when the name is empty', () => {
    const l = new Lobby();
    l.setMode('versus');
    expect(l.join('c1', '  ').name).toBe('Player 1');
    expect(l.join('c2', '').name).toBe('Player 3');
    expect(l.join('c3', ' ').name).toBe('Player 1'); // first bench position
  });

  it('remove frees the slot and promotes the first benched player into it', () => {
    const l = new Lobby();
    l.join('c1', 'A'); // solo: slot 0
    l.join('c2', 'B'); // bench
    l.leave('c1');
    l.remove('c1');
    expect(l.players().map((p) => p.clientId)).toEqual(['c2']);
    expect(l.players()[0].slot).toBe(0);
    l.setReady('c2', true);
    expect(read(l.canStart())).toEqual({ ok: true });
  });

  it('remove of an unknown client is a no-op', () => {
    const l = new Lobby();
    l.join('c1', 'A');
    l.remove('nope');
    expect(l.players()).toHaveLength(1);
  });

  it('a removed player rejoining is a new player in the first free slot', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'A'); // 0
    l.join('c2', 'B'); // 2
    l.remove('c1');
    expect(l.slotController(0)).toBe('ai');
    expect(l.join('c1', 'A').slot).toBe(0);
  });
});

describe('Lobby ready handshake', () => {
  it('tracks ready per player and resets on leave and rejoin', () => {
    const l = new Lobby();
    expect(l.join('c1', 'A').ready).toBe(false);
    l.setReady('c1', true);
    expect(l.players()[0].ready).toBe(true);
    l.join('c1', 'A');
    expect(l.players()[0].ready).toBe(false);
    l.setReady('c1', true);
    l.leave('c1');
    expect(l.players()[0].ready).toBe(false);
  });
  it('versus start waits for every seated player to be ready', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'Ann');
    l.join('c2', 'Bo');
    l.setReady('c1', true);
    expect(read(l.canStart())).toEqual({ ok: false, reason: 'Waiting for Bo to finish setup' });
    l.setReady('c2', true);
    expect(read(l.canStart())).toEqual({ ok: true });
  });
  it('existing reasons win, and a benched unready player does not block', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'Ann');
    expect(read(l.canStart()).reason).toBe('Versus needs two phones');
    l.join('c2', 'Bo');
    l.join('c3', 'Cy'); // benched
    l.setReady('c1', true);
    l.setReady('c2', true);
    expect(read(l.canStart())).toEqual({ ok: true });
  });

  it('setGame sets the game and length and keeps players, slots and mode', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'A');
    l.join('c2', 'B');
    expect(l.gameId).toBe('tennis');
    expect(l.length).toBe(2);
    l.setGame('badminton', 21);
    expect(l.gameId).toBe('badminton');
    expect(l.length).toBe(21);
    expect(l.mode).toBe('versus');
    expect(l.players().map((p) => p.slot)).toEqual([0, 2]);
  });

  it('returns to the first game default length when switching back', () => {
    const l = new Lobby();
    l.setGame('badminton', 21);
    l.setGame('tennis', 2);
    expect(l.gameId).toBe('tennis');
    expect(l.length).toBe(2);
  });
});

describe('going past other games', () => {
  const seats = (l: Lobby): Record<string, number> => Object.fromEntries(l.players().map((p) => [p.name, p.slot]));
  const past = (l: Lobby, ...games: (typeof GAMES)[number][]): void => { for (const g of games) l.fit((m) => modeForGame(m, g.soloPair === true, g.each === true, g.two === true)); };
  const four = (): Lobby => {
    const l = new Lobby();
    l.setMode('doubles');
    for (const n of ['Ann', 'Ben', 'Cy', 'Di']) l.join(n, n);
    return l;
  };
  it('brings back the mode that was chosen', () => {
    for (const mode of ['solo', 'solo2', 'versus', 'doubles'] as const) {
      const l = new Lobby();
      l.setMode(mode);
      past(l, archery, sword, shell, bowling);
      expect(l.mode).not.toBe('doubles');
      past(l, tennis);
      expect(l.mode).toBe(mode);
    }
  });
  it('and who sat where', () => {
    const l = four();
    l.remove('Di');
    l.pickTeam('Ann', 1); // to the seat that is free there
    const before = seats(l);
    expect(before).toEqual({ Ann: 3, Ben: 1, Cy: 2 });
    past(l, sword);
    expect(l.bench()).toHaveLength(1);
    past(l, archery, tennis);
    expect(seats(l)).toEqual(before);
  });
  it('also when one has left meanwhile, and another came', () => {
    const l = four();
    past(l, sword);
    l.remove('Ben');
    l.join('Ed', 'Ed');
    past(l, badminton);
    expect(seats(l)).toEqual({ Ann: 0, Cy: 2, Di: 3, Ed: 1 });
  });
  it('but what was chosen on the way counts', () => {
    const l = new Lobby();
    l.setMode('versus');
    past(l, archery);
    l.setMode('friends');
    past(l, tennis);
    expect(l.mode).toBe('doubles');
    past(l, archery);
    expect(l.mode).toBe('friends');
  });
  it('also the teams that were picked in a mode nobody asked for', () => {
    const l = new Lobby();
    l.fit(() => 'friends');
    l.setMode('friends');
    for (const n of ['Ann', 'Ben']) l.join(n, n);
    past(l, tennis);
    expect([l.mode, seats(l)]).toEqual(['doubles', { Ann: 0, Ben: 1 }]);
    l.pickTeam('Ben', 1);
    past(l, archery, sword, tennis);
    expect([l.mode, seats(l)]).toEqual(['doubles', { Ann: 0, Ben: 2 }]);
    past(l, archery);
    l.setMode('friends'); // it was already
    past(l, tennis);
    expect(seats(l)).toEqual({ Ann: 0, Ben: 2 });
  });
  it('changes nothing for a game that is played the same way', () => {
    const l = four();
    l.setMode('versus');
    const before = seats(l);
    past(l, sword, tennis, badminton);
    expect([l.mode, seats(l)]).toEqual(['versus', before]);
  });
});

describe('Lobby, friends', () => {
  const friends = (...ids: string[]): Lobby => {
    const l = new Lobby();
    l.setMode('friends');
    for (const id of ids) { l.join(id, id); l.setReady(id, true); }
    return l;
  };
  it('seats four in the order they came, and the fifth waits', () => {
    const l = friends('a', 'b', 'c', 'd', 'e');
    expect(l.players().map((p) => p.slot)).toEqual([0, 1, 2, 3, -1]);
    l.remove('b');
    expect(l.players().map((p) => [p.name, p.slot])).toEqual([['a', 0], ['c', 2], ['d', 3], ['e', 1]]);
  });
  it('is played by those who are there, and needs two', () => {
    const reason = 'Friends needs two to four phones';
    expect(read(friends('a').canStart())).toEqual({ ok: false, reason });
    const l = friends('a', 'b', 'c');
    expect(read(l.canStart())).toEqual({ ok: true });
    l.remove('b');
    expect(l.activeSlots()).toEqual([0, 2]);
    expect(read(l.canStart())).toEqual({ ok: true });
    l.setReady('c', false);
    expect(read(l.canStart())).toEqual({ ok: false, reason: 'Waiting for c to finish setup' });
    l.leave('c');
    expect(read(l.canStart())).toEqual({ ok: false, reason });
  });
  it('has no teams to change to', () => {
    const l = friends('a', 'b');
    expect(l.pickTeam('a', 1)).toBe(false);
    expect(l.players().map((p) => p.slot)).toEqual([0, 1]);
  });
});

describe('players at another screen', () => {
  const seated = (): Lobby => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('a', 'Ann');
    l.join('b', 'Bo', '1.6', 'tv');
    l.setReady('a', true);
    l.setReady('b', true);
    return l;
  };
  it('can play, but not when their screen has gone', () => {
    const l = seated();
    expect(l.canStart().ok).toBe(true);
    l.setDark('tv', true);
    expect(read(l.canStart())).toMatchObject({ ok: false, reason: expect.stringContaining('Bo\u2019s screen is gone') });
    l.setDark('tv', false);
    expect(l.canStart().ok).toBe(true);
  });
  it('move to this screen by scanning its code', () => {
    const l = seated();
    l.setDark('tv', true);
    l.join('b', 'Bo', '1.6');
    l.setReady('b', true);
    expect(l.players()[1]!.screen).toBeUndefined();
    expect(l.canStart().ok).toBe(true);
  });
});
