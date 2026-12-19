import { describe, expect, it } from 'vitest';
import {
  cameraFor, joinUrl, latencyColor, lobbyState, matchConfigFrom, slotCards, timingText,
} from '../../src/host/helpers.ts';
import { Lobby } from '../../src/host/lobby.ts';

describe('joinUrl', () => {
  it('uses the page hostname when the host is opened on a real address (the QR must match what works)', () => {
    expect(joinUrl('192.168.1.20', '10.0.0.5', '5173', 'ABCD')).toBe('https://10.0.0.5:5173/play/?room=ABCD');
    expect(joinUrl('192.168.1.20', 'laptop.local', '5173', 'ABCD')).toBe('https://laptop.local:5173/play/?room=ABCD');
  });
  it.each(['localhost', '127.0.0.1', '127.1.2.3', '::1', '[::1]'])('falls back to the LAN IP on loopback (%s)', (h) => {
    expect(joinUrl('192.168.1.20', h, '5173', 'ABCD')).toBe('https://192.168.1.20:5173/play/?room=ABCD');
    expect(joinUrl(null, h, '5173', 'ABCD')).toBe(`https://${h}:5173/play/?room=ABCD`);
  });
  it('uses the LAN IP, the page port and the room code', () => {
    expect(joinUrl('192.168.1.20', 'localhost', '5173', 'ABCD')).toBe('https://192.168.1.20:5173/play/?room=ABCD');
  });
  it('falls back to the page hostname when there is no LAN IP', () => {
    expect(joinUrl(null, 'laptop.local', '5173', 'WXYZ')).toBe('https://laptop.local:5173/play/?room=WXYZ');
  });
  it('omits the colon when the page has no explicit port', () => {
    expect(joinUrl('10.0.0.2', 'localhost', '', 'ABCD')).toBe('https://10.0.0.2/play/?room=ABCD');
  });
});

describe('latencyColor', () => {
  it('green below 60 ms, yellow below 150 ms, red otherwise', () => {
    expect(latencyColor(0)).toBe('green');
    expect(latencyColor(59.9)).toBe('green');
    expect(latencyColor(60)).toBe('yellow');
    expect(latencyColor(149.9)).toBe('yellow');
    expect(latencyColor(150)).toBe('red');
    expect(latencyColor(900)).toBe('red');
  });
  it('none without a sample', () => {
    expect(latencyColor(null)).toBe('none');
  });
});

describe('timingText', () => {
  it('NICE! for perfect, EARLY / LATE otherwise', () => {
    expect(timingText('perfect', 'ontime')).toBe('NICE!');
    expect(timingText('perfect', 'early')).toBe('NICE!');
    expect(timingText('good', 'early')).toBe('EARLY');
    expect(timingText('weak', 'late')).toBe('LATE');
  });
  it('an on-time swing that was still weak was on the wrong side', () => {
    expect(timingText('weak', 'ontime')).toBe('WRONG SIDE');
  });
});

describe('matchConfigFrom', () => {
  it('solo maps to singles with the phone in slot 0 and the AI in slot 2', () => {
    const l = new Lobby();
    l.join('c1', 'A');
    l.difficulty = 'hard';
    l.gamesToWin = 3;
    expect(matchConfigFrom(l, 42)).toEqual({
      mode: 'singles', gamesToWin: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'hard', seed: 42,
    });
  });
  it('versus maps to singles; doubles fills the empty slots with AI', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'A');
    l.join('c2', 'B');
    expect(matchConfigFrom(l, 1).mode).toBe('singles');
    expect(matchConfigFrom(l, 1).controllers).toEqual({ 0: 'human', 2: 'human' });
    l.setMode('doubles');
    expect(matchConfigFrom(l, 1)).toMatchObject({
      mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' },
    });
  });
});

describe('cameraFor', () => {
  it('solo camera only in Solo mode', () => {
    expect(cameraFor('solo')).toBe('solo');
    expect(cameraFor('versus')).toBe('broadcast');
    expect(cameraFor('doubles')).toBe('broadcast');
  });
});

describe('slotCards', () => {
  it('versus: names for held slots, Empty for free active ones, dimmed off slots', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'Ann');
    const cards = slotCards(l, () => 42);
    expect(cards.map((c) => [c.label, c.kind])).toEqual([
      ['Ann', 'human'], ['\u2014', 'off'], ['Empty', 'empty'], ['\u2014', 'off'],
    ]);
    expect(cards[0]).toMatchObject({ team: 0, connected: true, latency: 'green' });
    expect(cards[2].team).toBe(1);
  });
  it('solo shows the AI opponent; doubles shows AI in every free slot', () => {
    const l = new Lobby();
    expect(slotCards(l, () => null).map((c) => c.kind)).toEqual(['empty', 'off', 'ai', 'off']);
    l.setMode('doubles');
    l.join('c1', 'A');
    l.leave('c1');
    const cards = slotCards(l, () => null);
    expect(cards.map((c) => c.kind)).toEqual(['human', 'ai', 'ai', 'ai']);
    expect(cards[0]).toMatchObject({ connected: false, latency: 'none' });
  });
});

describe('slotCards ready', () => {
  it('reports ready for humans and true for AI/empty/off', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'Ann');
    expect(slotCards(l, () => null).map((c) => c.ready)).toEqual([false, true, true, true]);
    l.setReady('c1', true);
    expect(slotCards(l, () => null)[0].ready).toBe(true);
  });
});

describe('lobbyState', () => {
  it('carries the slot and team, and a bench banner for benched phones', () => {
    expect(lobbyState(2)).toEqual({ type: 'state', screen: 'lobby', slot: 2, team: 1, score: '', prompt: null, banner: null });
    expect(lobbyState(null)).toEqual({ type: 'state', screen: 'lobby', slot: null, team: null, score: '', prompt: null, banner: 'On the bench' });
  });
});
