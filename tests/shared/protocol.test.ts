import { describe, it, expect } from 'vitest';
import { parsePhoneMsg, parseHostMsg } from '../../src/shared/protocol';

describe('protocol', () => {
  it('takes from a host that comes back only what it may say', () => {
    const host = (o: object) => parseHostMsg(JSON.stringify({ type: 'host', ...o }));
    expect(host({ key: 'a-secret-of-this-page', back: true, pass: 'mine' })).toEqual({ type: 'host', key: 'a-secret-of-this-page', back: true, pass: 'mine' });
    expect(host({ back: 1, pass: 'x'.repeat(65) })).toEqual({ type: 'host' });
    expect(host({ back: false, pass: 7 })).toEqual({ type: 'host' });
    expect(parseHostMsg('{"type":"playing","x":1}')).toEqual({ type: 'playing' });
    expect(parseHostMsg('{"type":"playing","on":false}')).toEqual({ type: 'playing', on: false });
    expect(parseHostMsg('{"type":"playing","on":true}')).toEqual({ type: 'playing' });
  });
  it('accepts a valid swing', () => {
    expect(parsePhoneMsg('{"type":"swing","t":12.5,"power":0.7,"side":"fore","shot":"lob"}'))
      .toEqual({ type: 'swing', t: 12.5, power: 0.7, side: 'fore', shot: 'lob' });
  });
  it('keeps aim within +-90, drops it beyond, and omits the key when absent', () => {
    const sw = (aim?: number) =>
      parsePhoneMsg(JSON.stringify({ type: 'swing', t: 1, power: 0.5, side: 'fore', shot: 'flat', ...(aim === undefined ? {} : { aim }) }));
    expect(sw(-90)).toMatchObject({ aim: -90 });
    expect(sw(90)).toMatchObject({ aim: 90 });
    expect(sw(90.5)).not.toBeNull();
    expect(sw(90.5)).not.toHaveProperty('aim');
    expect(sw()).not.toHaveProperty('aim');
  });
  it('rejects bad json, unknown type, wrong field types, out-of-range power', () => {
    expect(parsePhoneMsg('nope')).toBeNull();
    expect(parsePhoneMsg('{"type":"hack"}')).toBeNull();
    expect(parsePhoneMsg('{"type":"swing","t":"x","power":0.5,"side":"fore","shot":"flat"}')).toBeNull();
    expect(parsePhoneMsg('{"type":"swing","t":1,"power":1.5,"side":"fore","shot":"flat"}')).toBeNull();
  });
  it('keeps swing tip within [-90, 90] and drops it outside', () => {
    const swing = (tip: number) =>
      `{"type":"swing","t":1,"power":0.5,"side":"fore","shot":"flat","tip":${tip}}`;
    expect(parsePhoneMsg(swing(-90))).toMatchObject({ tip: -90 });
    expect(parsePhoneMsg(swing(90))).toMatchObject({ tip: 90 });
    const dropped = parsePhoneMsg(swing(90.5));
    expect(dropped).not.toBeNull();
    expect(dropped).not.toHaveProperty('tip');
  });
  it('keeps a throw trace within what a phone may send', () => {
    const trace = (n: number) => parsePhoneMsg(JSON.stringify({ type: 'throwTrace', t: 1, q: [1, 0, 0, 0], step: 10, g: Array(n).fill(0) }));
    expect(trace(600)).not.toBeNull();
    expect(trace(603)).toBeNull();
  });
  it('drops what it does not know about a lane from a state, and keeps the state', () => {
    const m = parseHostMsg('{"type":"toPhone","clientId":"c1","msg":{"type":"state","screen":"match","slot":0,"team":0,"score":"","prompt":null,"banner":null,"debug":false,"lane":"dance"}}');
    expect(m).not.toBeNull();
    expect(m).not.toHaveProperty('msg.lane');
  });
  it('trims and limits join name to 12 chars, rejects empty room', () => {
    expect(parsePhoneMsg('{"type":"join","v":4,"room":"ABCD","name":"  Alexandria the Great ","clientId":"c1"}'))
      .toEqual({ type: 'join', v: 4, room: 'ABCD', name: 'Alexandria t', clientId: 'c1' });
    expect(parsePhoneMsg('{"type":"join","v":4,"room":"","name":"A","clientId":"c1"}')).toBeNull();
  });
  it('parses host toPhone with "*" target', () => {
    expect(parseHostMsg('{"type":"toPhone","clientId":"*","msg":{"type":"ping","id":1,"h0":5}}'))
      .toEqual({ type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 5 } });
  });

  it('rejects clientIds that are not 1-64 of A-Za-z0-9-, and room codes that are not 4 letters', () => {
    const j = (room: string, clientId: string) => JSON.stringify({ type: 'join', v: 4, room, name: 'A', clientId });
    expect(parsePhoneMsg(j('ABCD', '*'))).toBeNull();
    expect(parsePhoneMsg(j('ABCD', 'a b'))).toBeNull();
    expect(parsePhoneMsg(j('ABCD', 'x'.repeat(65)))).toBeNull();
    expect(parsePhoneMsg(j('ABCD', 'x'.repeat(64)))).not.toBeNull();
    expect(parsePhoneMsg(j('ABC', 'c1'))).toBeNull();
    expect(parsePhoneMsg(j('AB1D', 'c1'))).toBeNull();
    expect(parsePhoneMsg(j(' abcd ', 'c-1'))).toMatchObject({ room: 'ABCD', clientId: 'c-1' });
  });

  it('parses ready, keeps join v, requires join v', () => {
    expect(parsePhoneMsg('{"type":"ready"}')).toEqual({ type: 'ready' });
    expect(parsePhoneMsg('{"type":"join","v":4,"room":"ABCD","name":"A","clientId":"c1"}'))
      .toMatchObject({ v: 4 });
    expect(parsePhoneMsg('{"type":"join","room":"ABCD","name":"A","clientId":"c1"}')).toBeNull();
  });

  const swingWith = (extra: object) =>
    JSON.stringify({ type: 'swing', t: 1, power: 0.5, side: 'fore', shot: 'flat', ...extra });
  it('keeps only whitelisted finite dbg fields', () => {
    const m = parsePhoneMsg(swingWith({ dbg: { peak: 900, tilt: 12.5, rise: -42, anchored: true, bogus: 1, faceAt: 'x', travel: 1e999 } }));
    expect(m).toMatchObject({ type: 'swing' });
    expect((m as { dbg?: unknown }).dbg).toEqual({ peak: 900, tilt: 12.5, rise: -42, anchored: true });
  });
  it('drops a non-object dbg but keeps the swing', () => {
    const m = parsePhoneMsg(swingWith({ dbg: [1, 2] }));
    expect(m).toMatchObject({ type: 'swing' });
    expect(m).not.toHaveProperty('dbg');
  });
  it('parses swingFollow and drops bad optionals', () => {
    expect(parsePhoneMsg('{"type":"swingFollow","t":5,"follow":-11.7,"tipEnd":"x"}'))
      .toEqual({ type: 'swingFollow', t: 5, follow: -11.7 });
    expect(parsePhoneMsg('{"type":"swingFollow","follow":1}')).toBeNull();
  });
  it('requires state.debug', () => {
    const state = { type: 'state', screen: 'lobby', slot: null, team: null, score: '', prompt: null, banner: null };
    const wrap = (msg: object) => JSON.stringify({ type: 'toPhone', clientId: 'c1', msg });
    expect(parseHostMsg(wrap(state))).toBeNull();
    expect(parseHostMsg(wrap({ ...state, debug: true }))).toMatchObject({ msg: { debug: true } });
  });
  it('accepts saveCalibration only with a safe game id', () => {
    const save = (game: string, data: unknown) => parseHostMsg(JSON.stringify({ type: 'saveCalibration', game, data }));
    expect(save('badminton', { a: 1 })).toEqual({ type: 'saveCalibration', game: 'badminton', data: { a: 1 } });
    expect(save('../x', {})).toBeNull();
    expect(save('', {})).toBeNull();
    expect(save('A', {})).toBeNull();
    expect(save('badminton', [])).toBeNull();
  });
});

describe('special hits', () => {
  const toPhone = (msg: object) => {
    const m = parseHostMsg(JSON.stringify({ type: 'toPhone', clientId: 'c1', msg }));
    return m?.type === 'toPhone' ? m.msg : null;
  };

  it('keeps the hit when its kind is unknown', () => {
    expect(toPhone({ type: 'hit', quality: 'good', kind: 'volley' })).toEqual({ type: 'hit', quality: 'good' });
    expect(toPhone({ type: 'hit', quality: 'good', kind: 3 })).toEqual({ type: 'hit', quality: 'good' });
  });
});

describe('host database messages', () => {
  const AIM = { left: -25, middle: 35, right: 83 };

  it('parses loadAim and saveAim', () => {
    expect(parseHostMsg(JSON.stringify({ type: 'loadAim', game: 'tennis', phoneId: 'c-1' }))).toEqual({ type: 'loadAim', game: 'tennis', phoneId: 'c-1' });
    expect(parseHostMsg(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c-1', profile: AIM }))).toEqual({ type: 'saveAim', game: 'tennis', phoneId: 'c-1', profile: AIM });
    expect(parseHostMsg(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c-1', profile: null }))).toEqual({ type: 'saveAim', game: 'tennis', phoneId: 'c-1', profile: null });
  });

  it('rejects a bad game, phone id or aim', () => {
    expect(parseHostMsg(JSON.stringify({ type: 'loadAim', game: 'Tennis!', phoneId: 'c1' }))).toBeNull();
    expect(parseHostMsg(JSON.stringify({ type: 'loadAim', game: 'tennis', phoneId: 'c 1' }))).toBeNull();
    expect(parseHostMsg(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c1' }))).toBeNull();
    expect(parseHostMsg(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: { ...AIM, right: 200 } }))).toBeNull();
    expect(parseHostMsg(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: { left: 1, middle: 2 } }))).toBeNull();
    expect(parseHostMsg(JSON.stringify({ type: 'saveAim', game: 'tennis', phoneId: 'c1', profile: { ...AIM, left: 'x' } }))).toBeNull();
  });

  it('keeps a valid phone id on saveCalibration and rejects a bad one', () => {
    expect(parseHostMsg(JSON.stringify({ type: 'saveCalibration', game: 'tennis', data: {}, phoneId: 'c1' }))).toEqual({ type: 'saveCalibration', game: 'tennis', data: {}, phoneId: 'c1' });
    expect(parseHostMsg(JSON.stringify({ type: 'saveCalibration', game: 'tennis', data: {} }))).toEqual({ type: 'saveCalibration', game: 'tennis', data: {} });
    expect(parseHostMsg(JSON.stringify({ type: 'saveCalibration', game: 'tennis', data: {}, phoneId: '*' }))).toBeNull();
  });
});

it('takes a sword only as a phone can hold it', () => {
  const blade = (over: object): unknown => parsePhoneMsg(JSON.stringify({ type: 'blade', t: 1, q: [1, 0, 0, 0], step: 5, g: [0, 0, 0, 0, 0, 0], ...over }));
  expect(blade({})).not.toBeNull();
  expect(blade({ q: [0.707, 0.707, 0, 0], g: [-2000, 0, 3000, 8000, 0, 0] })).not.toBeNull();
  for (const q of [[1e200, 0, 0, 0], [0, 0, 0, 0], [2, 0, 0, 0], [1, 0, 0]]) expect(blade({ q }), `${q}`).toBeNull();
  for (const g of [[1e9, 0, 0, 0, 0, 0], [], [0, 0, 0], Array(66).fill(0)]) expect(blade({ g }), `${g}`).toBeNull();
});

describe('the state of a table', () => {
  const state = (table: unknown): unknown => {
    const m = parseHostMsg(JSON.stringify({ type: 'toPhone', clientId: 'c1', msg: { type: 'state', screen: 'match', slot: 0, team: 0, score: '', prompt: null, banner: null, debug: false, table } }));
    return m?.type === 'toPhone' && m.msg.type === 'state' ? m.msg : null;
  };
  const good = { do: 'choose', lamps: [[3, 3], [2, 3]], items: [{ id: 1, kind: 'saw' }], aims: [2, 0] };
  it('is passed on', () => {
    expect(state(good)).toMatchObject({ table: good });
  });
  it('is passed on with a choice of what to take, what was seen and how much there is', () => {
    const take = { ...good, do: 'take', others: [{ id: 7, kind: 'tea' }], left: 10, known: [{ place: 2, kind: 'live' }], full: [14, 20], move: { job: 'flame', k: 0.3, touch: false, back: true } };
    expect(state(take)).toMatchObject({ table: take });
  });
  const stall = { points: 430, fresh: 100, goods: [{ id: 3, kind: 'charm', what: 'kendang', price: 300, sold: false, no: 'no_points' }, { id: 5, kind: 'lamp', what: 'lamp', price: 150, sold: true }], own: [{ what: 'gong', sell: 150 }, { what: 'sumur', sell: 0, kept: true }] };
  it('is passed on at the stall, at the end of a night, and with a clock', () => {
    for (const more of [{ do: 'kind', about: 'chalk' }, { do: 'thing', about: 'bag', others: [{ id: 7, kind: 'tea' }] }, { lies: { trap: 'mirror', doll: true } }, { lies: {} }, { blind: true }, { do: 'stall', stall }, { do: 'ask', ask: { night: 2, points: 1800 } }, { clock: 7 }, { do: 'dare', dare: { which: 'self' } }, { dare: { which: 'bare', taken: true }, echo: true }, { do: 'bargain', bargain: { what: 'gerhana' } }, { do: 'ask', ask: { night: 7, points: 1, next: 'dawn' } }, { do: 'tale', tale: { key: 's1' } }, { do: 'tale', tale: { key: 's4', last: true } }, { do: 'whom', about: 'cuffs', who: [0, 2, 3], names: ['Ann', 'Budi', 'Cici'] }, { do: 'take', others: Array.from({ length: 36 }, (_, id) => ({ id, kind: 'tea', of: id % 3 })), left: 3 }, { out: true, who: [0, 2] }]) expect(state({ ...good, ...more })).toMatchObject({ table: { ...good, ...more } });
  });
  it.each([
    ['something else to do', { ...good, do: 'dance' }],
    ['too many items', { ...good, items: Array.from({ length: 21 }, (_, id) => ({ id, kind: 'saw' })) }],
    ['too many players', { ...good, lamps: Array(5).fill([1, 1]) }],
    ['too many aims', { ...good, aims: [0, 1, 2, 3, 4] }],
    ['an item without a kind', { ...good, items: [{ id: 1 }] }],
    ['a lamp that is no number', { ...good, lamps: [['3', 3]] }],
    ['a movement without its job', { ...good, move: { k: 0.5, touch: false, back: true } }],
    ['a sentence without its key', { ...good, say: { parts: {} } }],
    ['a thing to take without a kind', { ...good, others: [{ id: 1 }] }],
    ['more shells seen than a gun holds', { ...good, known: Array.from({ length: 10 }, (_, place) => ({ place, kind: 'live' })) }],
    ['a shell seen nowhere', { ...good, known: [{ kind: 'live' }] }],
    ['seconds that are no number', { ...good, left: '10' }],
    ['half of how much there is', { ...good, full: [14] }],
    ['a clock that is no number', { ...good, clock: '7' }],
    ['a stall with nothing in it', { ...good, stall: {} }],
    ['too many goods', { ...good, stall: { ...stall, goods: Array(9).fill(stall.goods[0]) } }],
    ['a thing for sale without a price', { ...good, stall: { ...stall, goods: [{ id: 1, kind: 'charm', what: 'gong', sold: false }] } }],
    ['too many charms of their own', { ...good, stall: { ...stall, own: Array(9).fill(stall.own[0]) } }],
    ['a night won without its points', { ...good, ask: { night: 2 } }],
    ['a question about nothing one can name', { ...good, do: 'kind', about: 3 }],
    ['something under the cloth that has no name', { ...good, lies: { trap: 1 } }],
    ['eyes that are not simply blind', { ...good, blind: 'yes' }],
    ['a dare without its name', { ...good, do: 'dare', dare: {} }],
    ['a dare that is only half taken', { ...good, dare: { which: 'self', taken: false } }],
    ['a bargain for nothing', { ...good, do: 'bargain', bargain: {} }],
    ['a story without its line', { ...good, do: 'tale', tale: { last: true } }],
    ['a night that goes on to nothing one can name', { ...good, ask: { night: 1, points: 1, next: 8 } }],
    ['an echo that is not simply there', { ...good, echo: 1 }],
    ['a charm that is kept a little', { ...good, stall: { ...stall, own: [{ what: 'gong', sell: 1, kept: false }] } }],
    ['more others than there are seats', { ...good, who: [0, 1, 2, 3, 4] }],
    ['a thing of nobody', { ...good, others: [{ id: 1, kind: 'tea', of: 'Ann' }] }],
    ['somebody who is a little out', { ...good, out: false }],
    ['more to take than three can have', { ...good, others: Array.from({ length: 37 }, (_, id) => ({ id, kind: 'tea' })) }],
    ['nothing in it', null],
  ])('is dropped with %s, and the state stays', (_, table) => {
    const s = state(table);
    expect(s).toMatchObject({ type: 'state', screen: 'match' });
    expect(s).not.toHaveProperty('table');
  });
});
