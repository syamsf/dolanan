import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parsePhoneMsg, parseHostMsg } from '../../src/shared/protocol.ts';

interface Valid { name: string; from?: string; json: object }
interface Invalid { name: string; from?: string; raw: string }
interface Lenient { name: string; raw: string; json: object }
interface Fixture { valid: Valid[]; invalid: Invalid[]; lenient?: Lenient[] }

const load = (f: string): Fixture =>
  JSON.parse(readFileSync(new URL(`../../protocol-fixtures/${f}`, import.meta.url), 'utf8'));
const phone = load('phone-to-server.json');
const server = load('server-to-phone.json');
const wrap = (msg: unknown) => JSON.stringify({ type: 'toPhone', clientId: 'c1', msg });
const fromHost = <T extends { from?: string }>(xs: T[]) => xs.filter((e) => e.from === 'host');

describe('protocol fixtures', () => {
  it('phone-to-server valid entries parse to themselves', () => {
    for (const { name, json } of phone.valid) {
      expect(parsePhoneMsg(JSON.stringify(json)), name).toEqual(json);
    }
  });
  it('phone-to-server invalid entries are rejected', () => {
    for (const { name, raw } of phone.invalid) expect(parsePhoneMsg(raw), name).toBeNull();
  });
  it('phone-to-server lenient entries parse with the bad field dropped', () => {
    expect(phone.lenient?.length).toBeGreaterThan(0);
    for (const { name, raw, json } of phone.lenient ?? []) {
      expect(parsePhoneMsg(raw), name).toEqual(json);
      expect(parsePhoneMsg(raw), name).not.toHaveProperty('aim');
    }
  });
  it('server-to-phone valid host entries parse to themselves', () => {
    for (const { name, json } of fromHost(server.valid)) {
      const m = parseHostMsg(wrap(json));
      expect(m?.type === 'toPhone' ? m.msg : null, name).toEqual(json);
    }
  });
  it('server-to-phone invalid host entries are rejected', () => {
    for (const { name, raw } of fromHost(server.invalid)) {
      expect(parseHostMsg(wrap(JSON.parse(raw))), name).toBeNull();
    }
  });
});
