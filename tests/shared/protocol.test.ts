import { describe, it, expect } from 'vitest';
import { parsePhoneMsg, parseHostMsg } from '../../src/shared/protocol';

describe('protocol', () => {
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
  it('trims and limits join name to 12 chars, rejects empty room', () => {
    expect(parsePhoneMsg('{"type":"join","v":3,"room":"ABCD","name":"  Alexandria the Great ","clientId":"c1"}'))
      .toEqual({ type: 'join', v: 3, room: 'ABCD', name: 'Alexandria t', clientId: 'c1' });
    expect(parsePhoneMsg('{"type":"join","v":3,"room":"","name":"A","clientId":"c1"}')).toBeNull();
  });
  it('parses host toPhone with "*" target', () => {
    expect(parseHostMsg('{"type":"toPhone","clientId":"*","msg":{"type":"ping","id":1,"h0":5}}'))
      .toEqual({ type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 5 } });
  });

  it('rejects clientIds that are not 1-64 of A-Za-z0-9-, and room codes that are not 4 letters', () => {
    const j = (room: string, clientId: string) => JSON.stringify({ type: 'join', v: 3, room, name: 'A', clientId });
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
    expect(parsePhoneMsg('{"type":"join","v":3,"room":"ABCD","name":"A","clientId":"c1"}'))
      .toMatchObject({ v: 3 });
    expect(parsePhoneMsg('{"type":"join","room":"ABCD","name":"A","clientId":"c1"}')).toBeNull();
  });
});
