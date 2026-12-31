import { describe, expect, it } from 'vitest';
import {
  isBehind, joinUrl, withWay, onlineJoinUrl, latencyColor, lobbyState, gameConfigFrom, hasItemButton, keyboardsOf, peopleOf, personAcross, slotCards, specialNow, teamNames, waysOf, viewsFor, withItems, handsAt,
  mayCalibrate, mayStart, modeForGame, namesOf, sayOf, calibrationModel, aimSavedText, calibrationSavedText, summaryRowText, swingReadout,
  seatsWaiting,
} from '../../src/core/helpers.ts';
import { Tongue, type Say } from '../../src/core/lang.ts';
import { KEYBOARD_PREFIX } from '../../src/core/net.ts';
import { Lobby } from '../../src/core/lobby.ts';
import { archeryRules } from '../../src/games/archery/index.ts';
import { bowlingRules } from '../../src/games/bowling/index.ts';
import { shellRules } from '../../src/games/shell/index.ts';
import { CalibrationRun, type Calibration } from '../../src/core/calibration.ts';

/** With the reason as it is read in `lang`. */
const read = ({ ok, reason }: { ok: boolean; reason?: Say }, lang: 'en' | 'id' = 'en'): { ok: boolean; reason?: string } => ({ ok, ...(reason ? { reason: new Tongue(lang).say(reason, namesOf([shellRules])) } : {}) });

it('says after a number by which way it comes, but not of the ordinary one', () => {
  const [en, id] = [new Tongue('en'), new Tongue('id')];
  expect([withWay('43 ms', 'direct', en), withWay('95 ms', 'relay', en), withWay('120 ms', undefined, en), withWay('60 fps', 'relay', id)]).toEqual(['43 ms direct', '95 ms relay', '120 ms', '60 fps relai']);
});

describe('joinUrl', () => {
  it('uses a non-loopback IPv4 page hostname as is', () => {
    expect(joinUrl(null, '192.168.1.20', '5173', 'ABCD')).toBe('http://192.168.1.20:5173/join?room=ABCD');
    expect(joinUrl('192.168.1.20', '10.0.0.5', '5173', 'ABCD')).toBe('http://10.0.0.5:5173/join?room=ABCD');
  });
  it.each(['localhost', '127.0.0.1', '127.1.2.3', '::1', '[::1]'])('falls back to the LAN IP on loopback (%s)', (h) => {
    expect(joinUrl('192.168.1.20', h, '5173', 'ABCD')).toBe('http://192.168.1.20:5173/join?room=ABCD');
    expect(joinUrl(null, h, '5173', 'ABCD')).toBe(`http://${h}:5173/join?room=ABCD`);
  });
  it('prefers the LAN IP over a non-IP hostname such as laptop.local', () => {
    expect(joinUrl('192.168.1.20', 'laptop.local', '5173', 'ABCD')).toBe('http://192.168.1.20:5173/join?room=ABCD');
  });
  it('falls back to the hostname without a LAN IP', () => {
    expect(joinUrl(null, 'laptop.local', '5173', 'ABCD')).toBe('http://laptop.local:5173/join?room=ABCD');
  });
  it('leads a friend’s phone to the address their page has, with the key', () => {
    expect(onlineJoinUrl('https://a-b.trycloudflare.com', 'KEY_1-x', 'SCRA')).toBe('https://a-b.trycloudflare.com/join?room=SCRA&key=KEY_1-x');
  });
  it('omits the colon when the page has no explicit port', () => {
    expect(joinUrl('10.0.0.2', 'localhost', '', 'ABCD')).toBe('http://10.0.0.2/join?room=ABCD');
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

describe('gameConfigFrom', () => {
  it('solo maps to singles with the phone in slot 0 and the AI in slot 2', () => {
    const l = new Lobby();
    l.join('c1', 'A');
    l.difficulty = 'hard';
    l.length = 3;
    expect(gameConfigFrom(l, 42, 40)).toEqual({
      mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'hard', seed: 42, screenDelay: 0.04,
    });
  });
  it('carries the length from the lobby after a game switch', () => {
    const l = new Lobby();
    l.join('c1', 'A');
    l.setGame('badminton', 21);
    expect(gameConfigFrom(l, 1, 0).length).toBe(21);
    l.length = 15;
    expect(gameConfigFrom(l, 1, 0).length).toBe(15);
    l.setGame('tennis', 2);
    expect(gameConfigFrom(l, 1, 0).length).toBe(2);
  });
  it('plays the other way only when it was chosen, and not in the next sport', () => {
    const l = new Lobby();
    l.join('c1', 'A');
    l.setGame('bowling', 5);
    expect(gameConfigFrom(l, 1, 0)).not.toHaveProperty('special');
    l.special = true;
    const way = { title: 'Lane', off: 'Normal', on: 'Obstacles' };
    expect(gameConfigFrom(l, 1, 0, way)).toMatchObject({ special: true, length: 5 });
    l.setGame('tennis', 2);
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('special');
  });
  it('a way to play for one person is not there for two, and may have a length of its own', () => {
    const l = new Lobby();
    const way = { title: 'Play', off: 'One duel', on: 'Challenge', solo: true, length: 6 } as const;
    l.special = true;
    expect(specialNow(l, way)).toEqual({ offered: true, on: true, chosen: true });
    expect(gameConfigFrom(l, 1, 0, way)).toMatchObject({ special: true, length: 6 });
    l.setMode('versus');
    expect(specialNow(l, way)).toEqual({ offered: false, on: false, chosen: false });
    expect(gameConfigFrom(l, 1, 0, way)).toMatchObject({ length: 2 });
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('special');
    expect(specialNow(l, undefined)).toEqual({ offered: false, on: false, chosen: false });
  });
  it('a third way is a run for one player, with the length of the sport', () => {
    const l = new Lobby();
    const way = { title: 'Play', off: 'Three rounds', on: 'Last round only', more: 'Challenge', solo: true } as const;
    l.setGame('shell', 1);
    l.special = 'more';
    expect(specialNow(l, way)).toEqual({ offered: true, on: true, chosen: 'more' });
    expect(gameConfigFrom(l, 1, 0, way)).toMatchObject({ challenge: true, length: 1 });
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('special');
    l.special = true;
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('challenge');
    l.special = 'more';
    expect(specialNow(l, { title: 'Lane', off: 'Normal', on: 'Obstacles' }), 'a sport without one').toMatchObject({ on: false });
    l.setMode('versus');
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('challenge');
    l.setMode('solo');
    l.setGame('sword', 2);
    expect(l.special).toBe(false);
  });
  it('friends have a way of their own to play it, and what one alone chose is not theirs', () => {
    const l = new Lobby();
    const way = shellRules.special;
    l.setGame('shell', 1);
    expect(waysOf('solo', way)).toEqual([[false, 'Three rounds'], [true, 'Last round only'], ['more', 'Challenge']]);
    expect(waysOf('friends', way)).toEqual([[false, 'Three rounds'], ['friends', 'With the stall']]);
    expect(waysOf('friends', sayOf(shellRules, 'id').special)).toEqual([[false, 'Tiga babak'], ['friends', 'Dengan warung']]);
    for (const chosen of [true, 'more'] as const) {
      l.setMode('solo');
      l.special = chosen;
      l.setMode('friends');
      expect(specialNow(l, way)).toEqual({ offered: true, on: false, chosen: false });
      expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('special');
      expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('challenge');
    }
    l.special = 'friends';
    expect(specialNow(l, way)).toEqual({ offered: true, on: true, chosen: 'friends' });
    expect(gameConfigFrom(l, 1, 0, way)).toMatchObject({ mode: 'doubles', special: true });
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('challenge');
    l.setMode('solo');
    expect(specialNow(l, way)).toEqual({ offered: true, on: false, chosen: false });
    expect(gameConfigFrom(l, 1, 0, way)).not.toHaveProperty('special');
    // Bowling's obstacles are for everyone.
    l.setGame('bowling', 1);
    l.setMode('friends');
    l.special = true;
    const lane = { title: 'Lane', off: 'Normal', on: 'Obstacles' };
    expect(waysOf('friends', lane)).toEqual([[false, 'Normal'], [true, 'Obstacles']]);
    expect(specialNow(l, lane)).toEqual({ offered: true, on: true, chosen: true });
    expect(waysOf('friends', undefined)).toEqual([]);
    expect(waysOf('versus', { ...lane, solo: true })).toEqual([]);
  });
  it('solo 2v2 is a doubles match with one phone for both of its players', () => {
    const l = new Lobby();
    l.join('c1', 'Ann');
    l.setMode('solo2');
    expect(l.canStart().ok).toBe(false); // still setting up
    l.setReady('c1', true);
    expect(l.canStart()).toEqual({ ok: true });
    expect(gameConfigFrom(l, 1, 0)).toMatchObject({ mode: 'doubles', pair: true, controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' } });
    expect(slotCards(l, () => 20).map((c) => [c.kind, c.label])).toEqual([['human', 'Ann'], ['human', 'Ann'], ['ai', 'AI'], ['ai', 'AI']]);
    expect(teamNames(l)).toEqual(['Ann', 'AI']);
    expect(viewsFor('solo2', gameConfigFrom(l, 1, 0).controllers)).toEqual([{ side: 0, camera: 'broadcast' }]);
    l.join('c2', 'Bo');
    expect(l.bench().map((p) => p.name)).toEqual(['Bo']);
    expect(l.canStart().ok).toBe(false);
    l.setMode('doubles');
    expect(gameConfigFrom(l, 1, 0)).not.toHaveProperty('pair');
  });
  it('versus maps to singles; doubles fills the empty slots with AI', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'A');
    l.join('c2', 'B');
    expect(gameConfigFrom(l, 1, 0).mode).toBe('singles');
    expect(gameConfigFrom(l, 1, 0).controllers).toEqual({ 0: 'human', 2: 'human' });
    l.setMode('doubles');
    expect(gameConfigFrom(l, 1, 0)).toMatchObject({
      mode: 'doubles', controllers: { 0: 'human', 1: 'human', 2: 'ai', 3: 'ai' },
    });
  });
});

describe('what each of two screens shows', () => {
  const at = (...slots: number[]) => (s: number): boolean => slots.includes(s);
  const [h, ai] = ['human', 'ai'] as const;
  const versus = { 0: h, 2: h };
  const doubles = { 0: h, 1: h, 2: h, 3: ai };
  it('is its own people\u2019s side, from close behind in singles', () => {
    expect(viewsFor('versus', versus, at(0))).toEqual([{ side: 0, camera: 'solo' }]);
    expect(viewsFor('versus', versus, at(2))).toEqual([{ side: 1, camera: 'solo' }]);
    expect(viewsFor('solo', { 0: h, 2: ai }, at(0))).toEqual([{ side: 0, camera: 'solo' }]);
  });
  it('is from behind the pair in doubles', () => {
    expect(viewsFor('doubles', doubles, at(0, 1))).toEqual([{ side: 0, camera: 'broadcast' }]);
    expect(viewsFor('doubles', doubles, at(2))).toEqual([{ side: 1, camera: 'broadcast' }]);
  });
  it('is split when they play on both sides', () => {
    expect(viewsFor('doubles', doubles, at(1, 2)).map((v) => [v.side, v.camera])).toEqual([[0, 'half'], [1, 'half']]);
  });
  it('is the whole court when nobody there plays, and the turn in bowling and archery', () => {
    for (const mode of ['solo', 'versus', 'doubles', 'friends'] as const) expect(viewsFor(mode, versus, at())).toEqual([{ side: 0, camera: 'broadcast' }]);
    expect(viewsFor('friends', versus, at(2))).toEqual([{ side: 0, camera: 'broadcast' }]);
  });
});

describe('viewsFor', () => {
  const [one, whole, blue] = [{ side: 0, camera: 'solo' }, { side: 0, camera: 'broadcast' }, { side: 1, camera: 'broadcast' }];
  const split = [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }];
  const [h, ai] = ['human', 'ai'] as const;
  it('splits the screen only when people play on both sides', () => {
    expect(viewsFor('solo', { 0: h, 2: ai })).toEqual([one]);
    expect(viewsFor('versus', { 0: h, 2: h })).toEqual(split);
    expect(viewsFor('doubles', { 0: h, 1: h, 2: h, 3: h })).toEqual(split);
    expect(viewsFor('doubles', { 0: ai, 1: h, 2: ai, 3: h })).toEqual(split);
  });
  it('shows partners against the computer one picture, from behind them', () => {
    expect(viewsFor('doubles', { 0: h, 1: h, 2: ai, 3: ai })).toEqual([whole]);
    expect(viewsFor('doubles', { 0: ai, 1: ai, 2: h, 3: ai })).toEqual([blue]);
  });
  it('is one picture in sports where everyone takes turns', () => expect(viewsFor('friends', { 0: h, 1: h, 2: h })).toEqual([whole]));
});

describe('teamNames', () => {
  it('the player and AI in solo, both players in versus, the teams in doubles', () => {
    const l = new Lobby();
    l.join('c1', 'Ann');
    expect(teamNames(l)).toEqual(['Ann', 'AI']);
    l.setMode('versus');
    l.join('c2', 'Bo');
    expect(teamNames(l)).toEqual(['Ann', 'Bo']);
    l.setMode('doubles');
    expect(teamNames(l)).toEqual(['Team A', 'Team B']);
  });
});

describe('slotCards', () => {
  it('versus: names for held slots, Empty for free active ones, dimmed off slots', () => {
    const l = new Lobby();
    l.setMode('versus');
    l.join('c1', 'Ann');
    const cards = slotCards(l, () => 42);
    expect(cards.map((c) => [c.label, c.kind])).toEqual([
      ['Ann', 'human'], ['\u2014', 'off'], [{ key: 'empty' }, 'empty'], ['\u2014', 'off'],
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

it('a seat says why its phone is slow, but first what is more urgent', () => {
  const l = new Lobby();
  l.setMode('versus');
  l.join('c1', 'Ann', '1.19');
  l.join('c2', 'Budi', '1.24', 'tv');
  const cards = slotCards(l, () => 42, (id) => (id === 'c1' ? 'appOld' : 'otherWifi'));
  expect([cards[0]!.why, cards[2]!.why], 'of one at another screen nothing is known here').toEqual(['appOld', undefined]);
  expect(slotCards(l, () => 42)[0]!.why).toBeUndefined();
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

describe('friends', () => {
  it('shows four places, and plays only those taken', () => {
    const l = new Lobby();
    l.setMode('friends');
    for (const id of ['a', 'b', 'c']) l.join(id, id);
    l.remove('b');
    expect(slotCards(l, () => 1).map((c) => [c.kind, c.label])).toEqual([['human', 'a'], ['empty', { key: 'empty' }], ['human', 'c'], ['empty', { key: 'empty' }]]);
    expect(gameConfigFrom(l, 1, 0)).toMatchObject({ mode: 'doubles', slots: [0, 2], controllers: { 0: 'human', 2: 'human' } });
    l.setMode('doubles');
    expect(gameConfigFrom(l, 1, 0)).not.toHaveProperty('slots');
  });
});

describe('lobbyState', () => {
  it('has a place but no team in a sport without teams', () => {
    expect(lobbyState(2, true)).toMatchObject({ slot: 2, team: null, banner: null });
  });
  it('carries the slot and team, and a bench banner for benched phones', () => {
    expect(lobbyState(2)).toEqual({ type: 'state', screen: 'lobby', slot: 2, team: 1, score: '', prompt: null, banner: null, debug: false });
    expect(lobbyState(null)).toEqual({ type: 'state', screen: 'lobby', slot: null, team: null, score: '', prompt: null, banner: 'On the bench', debug: false });
  });
});

describe('mayStart', () => {
  const lobby = (...names: string[]): Lobby => {
    const l = new Lobby();
    for (const n of names) { l.join(n, n); l.setReady(n, true); }
    return l;
  };
  it('is as the lobby says for the usual sports', () => {
    expect(read(mayStart(lobby('Ann'), {}))).toEqual({ ok: true });
    expect(mayStart(lobby('Ann', 'Ben'), {})).toEqual(lobby('Ann', 'Ben').canStart());
  });
  it('does not send two players to a mode this sport does not have', () => {
    expect(read(mayStart(lobby('Ann', 'Ben'), { each: true }))).toEqual({ ok: false, reason: 'Solo is for one player \u2014 pick Friends' });
    expect(read(mayStart(lobby(), { each: true })).reason).toBe('Scan the QR code to join');
    expect(read(mayStart(lobby('Ann', 'Ben'), { two: true }))).toEqual({ ok: false, reason: 'Solo is for one player \u2014 pick Versus' });
  });
});

describe('an app too old to throw with', () => {
  const lobby = (id: string, app?: string): Lobby => {
    const l = new Lobby();
    l.join(id, 'Ann', app);
    l.setReady(id, true);
    return l;
  };
  it('keeps a sport of throwing from starting, and says whose it is', () => {
    const old = { ok: false, reason: 'Ann needs the new app (1.4 or later) for this one' };
    for (const app of ['1.3', '1.0', '0.9', undefined]) expect(read(mayStart(lobby('c1', app), { throws: true })), app).toEqual(old);
    expect(read(mayStart(lobby('c1', '1.3'), {}))).toEqual({ ok: true });
  });
  it('is not one of 1.4 or later, nor a keyboard', () => {
    for (const app of ['1.4', '1.4.1', '1.10', '2.0']) expect(read(mayStart(lobby('c1', app), { throws: true })), app).toEqual({ ok: true });
    expect(read(mayStart(lobby('kb-0'), { throws: true }))).toEqual({ ok: true });
  });
  it('needs a newer one still for a bow', () => {
    expect(read(mayStart(lobby('c1', '1.5'), { each: true, bow: true }))).toEqual({ ok: false, reason: 'Ann needs the new app (1.6 or later) for this one' });
    expect(read(mayStart(lobby('c1', '1.6'), { each: true, bow: true }))).toEqual({ ok: true });
    expect(read(mayStart(lobby('kb-0'), { each: true, bow: true }))).toEqual({ ok: true });
  });
  it('needs the newest for a sword', () => {
    expect(read(mayStart(lobby('c1', '1.7'), { two: true, sword: true }))).toEqual({ ok: false, reason: 'Ann needs the new app (1.8 or later) for this one' });
    expect(read(mayStart(lobby('c1', '1.8'), { two: true, sword: true }))).toEqual({ ok: true });
    expect(read(mayStart(lobby('c1', '1.24'), { moves: { how: ['a', 'b'] } })).ok).toBe(false);
    expect(read(mayStart(lobby('c1', '1.26'), { moves: { how: ['a', 'b'] } }))).toEqual({ ok: true });
    expect(read(mayStart(lobby('kb-0'), { two: true, sword: true }))).toEqual({ ok: true });
  });
  it('needs 1.16 for a run, and 1.11 is enough for the rest of that sport', () => {
    const game = { table: {}, special: { title: 'Play', off: 'Three rounds', on: 'Last round only', more: 'Challenge', solo: true } } as never;
    const l = lobby('c1', '1.11');
    expect(mayStart(l, game)).toEqual({ ok: true });
    l.special = true;
    expect(mayStart(l, game)).toEqual({ ok: true });
    l.special = 'more';
    expect(read(mayStart(l, game))).toEqual({ ok: false, reason: 'Ann needs the new app (1.16 or later) for this one' });
    const m = lobby('c1', '1.16');
    m.special = 'more';
    expect(mayStart(m, game)).toEqual({ ok: true });
  });
  it('needs the newest for a table, and 1.11 is later than 1.9', () => {
    const table = shellRules.table;
    for (const app of ['1.8', '1.9', '1.9.9', '1.10']) expect(read(mayStart(lobby('c1', app), { table })), app).toEqual({ ok: false, reason: 'Ann needs the new app (1.11 or later) for this one' });
    for (const app of ['1.11', '1.11.2', '2.0']) expect(read(mayStart(lobby('c1', app), { table })), app).toEqual({ ok: true });
    expect(read(mayStart(lobby('kb-0'), { table }))).toEqual({ ok: true });
  });
  it('is asked about again when the phone comes back with a newer one', () => {
    const l = lobby('c1', '1.3');
    l.join('c1', 'Ann', '1.4');
    l.setReady('c1', true);
    expect(read(mayStart(l, { throws: true }))).toEqual({ ok: true });
  });
});

describe('a game at a table', () => {
  const lobby = (...all: [id: string, app: string][]): Lobby => {
    const l = new Lobby();
    for (const [id, app] of all) { l.join(id, id, app); l.setReady(id, true); }
    return l;
  };
  it('starts for one with an app that is older than for two, and for two with one that is older than for more', () => {
    expect(read(mayStart(lobby(['Ann', '1.11']), shellRules))).toEqual({ ok: true });
    const l = lobby(['Ann', '1.17'], ['Ben', '1.16']);
    expect(read(mayStart(l, shellRules)).reason).toBe('Solo is for one player \u2014 pick Friends');
    l.setMode('friends');
    expect(read(mayStart(l, shellRules))).toEqual({ ok: false, reason: 'Ben needs the new app (1.17 or later) for this one' });
    l.join('Ben', 'Ben', '1.17');
    l.setReady('Ben', true);
    expect(read(mayStart(l, shellRules))).toEqual({ ok: true });
    l.join('Cat', 'Cat', '1.18');
    l.setReady('Cat', true);
    expect(read(mayStart(l, shellRules))).toEqual({ ok: false, reason: 'Ann needs the new app (1.18 or later) for this one' });
    for (const id of ['Ann', 'Ben', 'Dan', 'Eve']) { l.join(id, id, '1.18'); l.setReady(id, true); }
    expect(read(mayStart(l, shellRules))).toEqual({ ok: true });
    expect(l.bench().map((p) => p.name)).toEqual(['Eve']);
    l.special = 'friends'; // the stall is not in that app
    expect(read(mayStart(l, shellRules)).reason).toBe('Ann needs the new app (1.19 or later) for this one');
    for (const id of ['Ann', 'Ben', 'Cat', 'Dan']) { l.join(id, id, '1.19'); l.setReady(id, true); }
    expect(read(mayStart(l, shellRules))).toEqual({ ok: true });
    expect(gameConfigFrom(l, 1, 0)).toMatchObject({ slots: [0, 1, 2, 3], controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } });
  });
  it('offers Friends, from every mode it may come from', () => {
    for (const mode of ['versus', 'doubles', 'friends'] as const) expect(modeForGame(mode, false, shellRules.each, shellRules.two)).toBe('friends');
    for (const mode of ['solo', 'solo2'] as const) expect(modeForGame(mode, false, shellRules.each, shellRules.two)).toBe('solo');
  });
  it('is one picture for all in front of it, and one\u2019s own for whoever sits alone', () => {
    const h = 'human' as const;
    const four = { 0: h, 1: h, 2: h, 3: h };
    expect(viewsFor('friends', four, () => true, true)).toEqual([{ side: 0, camera: 'broadcast' }]);
    expect(viewsFor('friends', four, (s) => s > 1, true)).toEqual([{ side: 0, camera: 'broadcast' }]);
    expect(viewsFor('friends', four, () => false, true)).toEqual([{ side: 0, camera: 'broadcast' }]);
    expect([0, 1, 2, 3].map((n) => viewsFor('friends', four, (s) => s === n, true)[0])).toEqual([0, 1, 2, 3].map((slot) => ({ side: slot < 2 ? 0 : 1, camera: 'solo', slot })));
  });
  it('counts only those at the keyboard who play, not one on the bench', () => {
    const l = lobby(['Ann', '1.17'], ['kb-0', ''], ['kb-2', '']);
    expect(l.bench().map((p) => p.clientId)).toEqual(['kb-0', 'kb-2']);
    l.setMode('friends');
    expect(keyboardsOf(l).sort()).toEqual([0, 2]);
    for (const id of ['Ben', 'Cat']) l.join(id, id, '1.18');
    expect(l.bench().map((p) => p.name)).toEqual(['Cat']);
    l.remove('kb-0');
    expect(keyboardsOf(l)).toEqual([2]);
  });
  it('knows who plays, and who has no phone', () => {
    const l = lobby(['Ann', '1.17'], ['kb-0', '']);
    l.setMode('friends');
    expect(peopleOf(l)).toEqual({ names: { 0: 'Ann', 1: 'kb-0' }, keys: [1] });
  });
});

describe('what the lobby says of a sport', () => {
  const sport = { id: 'x', name: 'Skittles', line: 'Knock them down.', keys: 'Space', guide: [{ clip: 'grip' as const, text: 'Hold it.' }], special: { title: 'Lane', off: 'Normal', on: 'Mad' }, indonesian: { name: 'Boling', line: 'Jatuhkan semua.' } };
  it('is in the language of the screen, as far as there are words for it', () => {
    expect(sayOf(sport, 'en')).toEqual({ name: 'Skittles', line: 'Knock them down.', keys: 'Space', guide: ['Hold it.'], special: { title: 'Lane', off: 'Normal', on: 'Mad' } });
    expect(sayOf(sport, 'id')).toEqual({ name: 'Boling', line: 'Jatuhkan semua.', keys: 'Space', guide: ['Hold it.'], special: { title: 'Lane', off: 'Normal', on: 'Mad' } });
    const all = { name: 'Boling', line: 'Jatuhkan semua.', keys: 'Spasi', guide: ['Pegang.'], special: { title: 'Jalur', off: 'Biasa', on: 'Gila' } };
    expect(sayOf({ ...sport, indonesian: all }, 'id')).toEqual(all);
  });
});

describe('modeForGame', () => {
  it('has Solo 2v2 only where one can play a pair', () => {
    expect(modeForGame('solo2', false)).toBe('solo');
    expect(modeForGame('solo2', true)).toBe('solo2');
    for (const mode of ['solo', 'versus', 'doubles'] as const) expect(modeForGame(mode, false)).toBe(mode);
  });
  it('knows only Solo and Friends for a game played each for themselves', () => {
    for (const mode of ['solo', 'solo2'] as const) expect(modeForGame(mode, false, true)).toBe('solo');
    for (const mode of ['versus', 'doubles', 'friends'] as const) expect(modeForGame(mode, false, true)).toBe('friends');
  });
  it('knows only Solo and Versus for a sport for two', () => {
    for (const mode of ['solo', 'solo2'] as const) expect(modeForGame(mode, false, false, true)).toBe('solo');
    for (const mode of ['versus', 'doubles', 'friends'] as const) expect(modeForGame(mode, false, false, true)).toBe('versus');
  });
  it('makes teams of friends again, with room for all four', () => {
    expect(modeForGame('friends', true)).toBe('doubles');
  });
});

describe('who calibrates', () => {
  const said = (l: Lobby) => { const m = mayCalibrate(l); return m.ok ? m.who.name : read(m).reason; };
  const all = (...people: [name: string, screen?: string][]): Lobby => {
    const l = new Lobby();
    l.setMode('versus');
    for (const [n, screen] of people) { l.join(n, n, '1.19', screen); l.setReady(n, true); }
    return l;
  };
  it('is the first one in front of this screen, wherever they sit', () => {
    expect(said(all())).toBe('Scan the QR code to join');
    expect(said(all(['Ann'], ['Ben']))).toBe('Ann');
    const l = all(['Ann'], ['Ben']);
    l.leave('Ann');
    expect(said(l)).toBe('Ben');
    expect(said(all(['Ann', 'tv'], ['Ben']))).toBe('Ben');
    expect(said(all(['Ann', 'tv'], ['Ben', 'tv'], ['Cy']))).toBe('Cy'); // on the bench
    expect(said(all(['Ann', 'tv']))).toBe('Calibrate is for a player at this screen');
  });
  it('is somebody with a phone, if there is one', () => {
    const l = new Lobby();
    for (const n of ['kb-0', 'Ann']) { l.join(n, n); l.setReady(n, true); }
    expect(said(l)).toBe('Ann');
    l.setReady('Ann', false);
    expect(said(l)).toBe('Waiting for Ann to finish setup');
    l.remove('Ann');
    expect(said(l)).toBe('kb-0');
  });
  it('has to have set up their phone, and nobody changes seats for it', () => {
    const l = all(['Ann'], ['Ben']);
    l.setReady('Ann', false);
    expect(said(l)).toBe('Waiting for Ann to finish setup');
    expect([l.mode, l.players().map((p) => p.slot)]).toEqual(['versus', [0, 2]]);
  });
});

describe('calibration panel model', () => {
  const cal: Calibration = {
    steps: [
      { id: 'a', text: 'OVERHEAD · HARD', count: 2, kind: 'swing', demo: { motion: 'overhead', side: 'fore', pace: 'hard' } },
      { id: 'b', text: 'WAIST', count: 1, kind: 'swing', demo: { motion: 'sidearm', side: 'fore', pace: 'normal' } },
    ],
    thresholds: {},
    read: (_s, i) => (i.tip === undefined ? { label: 'recorded', ok: null } : { label: 'smash', ok: i.tip > 40 }),
  };
  const make = () => new CalibrationRun('badminton', cal, 'Ann', new Date('2026-12-20T10:00:00Z'));

  it('shows the step, the progress and the last swing while running', () => {
    const r = make();
    expect(calibrationModel(r, cal.steps.length, 'Badminton', null)).toEqual({
      game: 'Badminton', stepNo: 1, total: 2, text: 'OVERHEAD · HARD', done: 0, count: 2,
      last: null, paused: false, summary: null, saved: null, ready: true, aim: null,
      demo: { motion: 'overhead', side: 'fore', pace: 'hard' },
    });
    r.swing({ t: 1, atMs: 10, power: 0.81, side: 'fore', tip: 62, aim: 12 });
    r.setPaused(true);
    const m = calibrationModel(r, 2, 'Badminton', null);
    expect(m).toMatchObject({ stepNo: 1, done: 1, count: 2, paused: true, summary: null });
    expect(m.last).toEqual({ power: 0.81, side: 'fore', tip: 62, aim: 12, label: 'smash', ok: true });
  });

  it('keeps the step number in range while saving and shows the summary once done', () => {
    const r = make();
    r.swing({ t: 1, atMs: 10, power: 0.5, side: 'back' });
    r.skip();
    r.swing({ t: 2, atMs: 20, power: 0.5, side: 'fore', tip: 10 });
    expect(r.phase).toBe('saving');
    const saving = calibrationModel(r, 2, 'Badminton', null);
    expect(saving).toMatchObject({ stepNo: 2, total: 2, text: 'Saving\u2026', done: 0, count: 0, summary: null });
    r.saved();
    expect(calibrationModel(r, 2, 'Badminton', 'Saved to calibration/x.json')).toMatchObject({
      summary: [
        { text: 'OVERHEAD · HARD', ok: 0, total: 1, graded: 0, skipped: true },
        { text: 'WAIST', ok: 0, total: 1, graded: 1, skipped: false },
      ],
      saved: 'Saved to calibration/x.json',
    });
  });

  it('says to get ready during the pause and to swing after it', () => {
    let now = 0;
    const r = new CalibrationRun('badminton', cal, 'Ann', new Date('2026-12-20T10:00:00Z'), { readyMs: 2000, now: () => now });
    expect(calibrationModel(r, 2, 'Badminton', null).ready).toBe(false);
    now = 2000;
    expect(calibrationModel(r, 2, 'Badminton', null).ready).toBe(true);
  });

  it('shows what aim it learned once done', () => {
    const aimCal: Calibration = {
      steps: (['left', 'middle', 'right'] as const).map((aim) => ({ id: `aim-${aim}`, text: aim, count: 2, kind: 'swing' as const, demo: { motion: 'sidearm' as const, side: 'fore' as const, pace: 'normal' as const, aim } })),
      thresholds: {}, read: () => ({ label: 'recorded', ok: null }), aims: true,
    };
    const r = new CalibrationRun('tennis', aimCal, 'Ann', new Date('2026-12-20T10:00:00Z'));
    let t = 0;
    for (const point of [-20, -30, 30, 40, 80, 90]) r.swing({ t: ++t, atMs: t, power: 0.8, side: 'fore', point });
    expect(calibrationModel(r, 3, 'Tennis', null).aim).toBeNull(); // saving, not done yet
    r.saved();
    expect(calibrationModel(r, 3, 'Tennis', 'Saved').aim).toBe('aim: left \u221225\u00b0  middle +35\u00b0  right +85\u00b0 \u2713');
  });

  it('calibrationModel carries the current step demo', () => {
    const r = make();
    expect(calibrationModel(r, 2, 'Badminton', null).demo).toEqual(cal.steps[0]!.demo);
    r.skip();
    expect(calibrationModel(r, 2, 'Badminton', null).demo).toEqual(cal.steps[1]!.demo);
  });

  it('calibrationModel demo is null after finish', () => {
    const r = make();
    r.finish();
    expect(calibrationModel(r, 2, 'Badminton', null).demo).toBeNull();
    r.saved();
    expect(calibrationModel(r, 2, 'Badminton', 'Saved').demo).toBeNull();
  });

  it('formats the last swing and the game read', () => {
    expect(swingReadout({ power: 0.814, side: 'fore', tip: 62.2, aim: -3.6, label: 'smash', ok: true }))
      .toEqual({ swing: 'tip +62\u00b0  power 0.81  fore  aim -4\u00b0', read: 'smash \u2713' });
    expect(swingReadout({ power: 0.5, side: 'back', label: 'clear', ok: false }))
      .toEqual({ swing: 'power 0.50  back', read: 'clear \u2717' });
    expect(swingReadout({ power: 0.5, side: 'auto', tip: 0, label: 'recorded', ok: null }).read).toBe('recorded');
  });

  it('shows N recorded for a summary row with nothing to check', () => {
    expect(summaryRowText({ ok: 0, total: 5, graded: 0, skipped: false })).toBe('5 recorded');
    expect(summaryRowText({ ok: 0, total: 2, graded: 0, skipped: true })).toBe('2 recorded \u00b7 skipped');
    expect(summaryRowText({ ok: 2, total: 3, graded: 3, skipped: false })).toBe('2 \u2713 / 3');
    expect(summaryRowText({ ok: 1, total: 3, graded: 2, skipped: false })).toBe('1 \u2713 / 3');
    expect(summaryRowText({ ok: 0, total: 0, graded: 0, skipped: true })).toBe('0 \u2713 / 0 \u00b7 skipped');
  });

  it('turns the relay reply into the panel text', () => {
    expect(calibrationSavedText({ type: 'calibrationSaved', path: 'calibration/badminton-20261220-101500.json' }))
      .toBe('Saved to calibration/badminton-20261220-101500.json');
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'tooBig' })).toBe('Not saved: the file is over 256 KB');
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'unavailable' })).toBe('Not saved: saving needs the dev server (npm run dev)');
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'writeFailed' })).toBe('Not saved: the file could not be written');
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'tooSoon' })).toBe('Not saved: another save was made less than 5 s ago');
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'full' })).toBe('Not saved: the calibration folder is full (200 files)');
  });

  it('says whether the run also reached the database', () => {
    const path = 'calibration/tennis-20261220-101500.json';
    expect(calibrationSavedText({ type: 'calibrationSaved', path, stored: true })).toBe(`Saved to ${path} and the database`);
    expect(calibrationSavedText({ type: 'calibrationSaved', path, stored: false })).toBe(`Saved to ${path} (database unavailable)`);
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'writeFailed', stored: true }))
      .toBe('Not saved: the file could not be written; kept in the database');
    expect(calibrationSavedText({ type: 'calibrationError', reason: 'writeFailed', stored: false })).toBe('Not saved: the file could not be written');
  });

  it('says when a learned aim could not be kept', () => {
    expect(aimSavedText(true)).toBeNull();
    expect(aimSavedText(false)).toBe('Aim not saved: database unavailable');
  });
});

describe('isBehind', () => {
  const box = { left: 100, right: 200, top: 10, bottom: 50 };
  it('is true over the box and just around it', () => {
    expect(isBehind({ x: 150, y: 30 }, box, 10)).toBe(true);
    expect(isBehind({ x: 205, y: 55 }, box, 10)).toBe(true);
    for (const p of [{ x: 85, y: 30 }, { x: 215, y: 30 }, { x: 150, y: -5 }, { x: 150, y: 65 }]) expect(isBehind(p, box, 10)).toBe(false);
  });
  it('is never true for a box that is not shown', () => {
    expect(isBehind({ x: 0, y: 0 }, { left: 0, right: 0, top: 0, bottom: 0 }, 10)).toBe(false);
  });
});

it('knows whether a person is on the other side', () => {
  expect([personAcross(0, [0, 2]), personAcross(0, [0]), personAcross(0, [0, 1]), personAcross(2, [1, 2]), personAcross(3, [2, 3])]).toEqual([true, false, false, true, false]);
});

it('only an app from 1.21 on has the button for items, and the keyboard has a key', () => {
  const l = new Lobby();
  l.join('old', 'Ann', '1.20');
  l.join('new', 'Ben', '1.21');
  l.join('kb-0', 'Keys: Space');
  expect(l.players().map(hasItemButton)).toEqual([false, true, true]);
});

it('bowling has items as a third way, archery as its second, and both need the app that has the button', () => {
  const l = new Lobby();
  l.join('c1', 'Ann', '1.22');
  l.setReady('c1', true);
  expect(waysOf('solo', bowlingRules.special)).toEqual([[false, 'Normal'], [true, 'Obstacles'], ['items', 'Items']]);
  expect(waysOf('friends', sayOf(bowlingRules, 'id').special)).toEqual([[false, 'Biasa'], [true, 'Rintangan'], ['items', 'Item']]);
  const may = (game: typeof bowlingRules): string => { const r = read(mayStart(l, game)); return r.ok ? 'yes' : r.reason!; };
  expect(may(bowlingRules)).toBe('yes');
  l.special = true;
  expect(may(bowlingRules)).toBe('yes'); // obstacles
  expect(gameConfigFrom(l, 1, 0, bowlingRules.special)).toMatchObject({ special: true });
  expect(may(archeryRules)).toMatch(/1\.23/);
  l.special = 'items';
  expect(may(bowlingRules)).toMatch(/1\.23/);
  expect(gameConfigFrom(l, 1, 0, bowlingRules.special)).toMatchObject({ items: true });
  expect(gameConfigFrom(l, 1, 0, bowlingRules.special)).not.toHaveProperty('special');
  expect(gameConfigFrom(l, 1, 0, archeryRules.special)).not.toHaveProperty('items'); // it has no third way
  expect([withItems('items', bowlingRules.special), withItems(true, bowlingRules.special), withItems(true, archeryRules.special), withItems(false, archeryRules.special)]).toEqual([true, false, true, false]);
  const now = new Lobby();
  now.join('c2', 'Ben', '1.23');
  now.setReady('c2', true);
  now.special = 'items';
  expect(mayStart(now, bowlingRules).ok).toBe(true);
});

it('where everyone plays for themselves each has their own hands, also two on one side', () => {
  const l = new Lobby();
  l.setMode('friends');
  l.join('c1', 'Ann', '1.23');
  l.join(`${KEYBOARD_PREFIX}0`, 'Keys: Space');
  l.join(`${KEYBOARD_PREFIX}2`, 'Keys: Enter');
  const slot = (id: string): number => l.players().find((p) => p.clientId === id)!.slot;
  expect(handsAt(l, slot('c1'))).toEqual({ by: 'phone' });
  expect(handsAt(l, slot(`${KEYBOARD_PREFIX}0`))).toEqual({ by: 'keys', use: 'E', power: 'R' });
  expect(handsAt(l, slot(`${KEYBOARD_PREFIX}2`))).toEqual({ by: 'keys', use: 'P', power: 'O' });
});

it('whose seat waits for them: those from another screen that has gone, or whose phone has', () => {
  const p = (name: string, slot: number, more: object = {}) => ({ clientId: name, name, slot, connected: true, ready: true, ...more });
  const all = [
    p('Ann', 0, { connected: false }), // at the first screen: its phone comes back by itself
    p('Budi', 1, { screen: 'a' }),
    p('Cici', 2, { screen: 'b', dark: true }),
    p('Dedi', 3, { screen: 'a', connected: false }),
    p('Eka', -1, { screen: 'b', dark: true }), // was not playing
  ];
  expect(seatsWaiting(all, () => true)).toEqual(['Cici', 'Dedi']);
  expect(seatsWaiting(all, (slot) => slot !== 2)).toEqual(['Dedi']);
});
