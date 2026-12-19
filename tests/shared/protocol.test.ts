import { describe, it, expect } from 'vitest';
import { parsePhoneMsg, parseHostMsg } from '../../src/shared/protocol';

describe('protocol', () => {
  it('accepts a valid swing', () => {
    expect(parsePhoneMsg('{"type":"swing","t":12.5,"power":0.7,"side":"fore","shot":"lob"}'))
      .toEqual({ type: 'swing', t: 12.5, power: 0.7, side: 'fore', shot: 'lob' });
  });
  it('rejects bad json, unknown type, wrong field types, out-of-range power', () => {
    expect(parsePhoneMsg('nope')).toBeNull();
    expect(parsePhoneMsg('{"type":"hack"}')).toBeNull();
    expect(parsePhoneMsg('{"type":"swing","t":"x","power":0.5,"side":"fore","shot":"flat"}')).toBeNull();
    expect(parsePhoneMsg('{"type":"swing","t":1,"power":1.5,"side":"fore","shot":"flat"}')).toBeNull();
  });
  it('trims and limits join name to 12 chars, rejects empty room', () => {
    expect(parsePhoneMsg('{"type":"join","room":"ABCD","name":"  Alexandria the Great ","clientId":"c1"}'))
      .toEqual({ type: 'join', room: 'ABCD', name: 'Alexandria t', clientId: 'c1' });
    expect(parsePhoneMsg('{"type":"join","room":"","name":"A","clientId":"c1"}')).toBeNull();
  });
  it('parses host toPhone with "*" target', () => {
    expect(parseHostMsg('{"type":"toPhone","clientId":"*","msg":{"type":"ping","id":1,"h0":5}}'))
      .toEqual({ type: 'toPhone', clientId: '*', msg: { type: 'ping', id: 1, h0: 5 } });
  });
});
