import { describe, expect, it } from 'vitest';
import { Tongue, type Say } from '../../src/core/lang.ts';
import { Lobby } from '../../src/core/lobby.ts';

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

describe('Lobby calibrate mode', () => {
  it('calibrate seats one player in slot 0 and benches the rest', () => {
    const l = new Lobby();
    l.setMode('doubles');
    l.join('c1', 'A');
    l.join('c2', 'B');
    l.join('c3', 'C');
    l.setMode('calibrate');
    expect(l.activeSlots()).toEqual([0]);
    expect(l.players().find((p) => p.clientId === 'c1')!.slot).toBe(0);
    expect(l.bench().map((p) => p.clientId)).toEqual(['c2', 'c3']);
    expect(l.join('c4', 'D').slot).toBe(-1);
    expect(l.pickTeam('c2', 1)).toBe(false);
  });

  it('calibrate can start with a ready P1 even with a second phone benched', () => {
    const l = new Lobby();
    l.setMode('calibrate');
    l.join('c1', 'Ann');
    l.join('c2', 'Bo'); // benched, not ready
    l.setReady('c1', true);
    expect(read(l.canStart())).toEqual({ ok: true });
  });

  it('calibrate cannot start when P1 is not ready', () => {
    const l = new Lobby();
    l.setMode('calibrate');
    l.join('c1', 'Ann');
    l.join('c2', 'Bo');
    l.setReady('c2', true);
    expect(read(l.canStart())).toEqual({ ok: false, reason: 'Waiting for Ann to finish setup' });
  });

  it('calibrate reasons when slot 0 is empty', () => {
    const l = new Lobby();
    l.setMode('calibrate');
    expect(read(l.canStart())).toEqual({ ok: false, reason: 'Scan the QR code to join' });
    l.join('c1', 'Ann'); // slot 0
    l.join('c2', 'Bo'); // bench
    l.setReady('c2', true);
    l.leave('c1');
    expect(read(l.canStart())).toEqual({ ok: false, reason: 'Calibrate uses the phone in P1' });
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
  it('cannot calibrate', () => {
    const l = new Lobby();
    l.setMode('calibrate');
    l.join('b', 'Bo', '1.6', 'tv');
    l.setReady('b', true);
    expect(read(l.canStart())).toEqual({ ok: false, reason: 'Calibrate is for a player at this screen' });
  });
});
