import { describe, expect, it } from 'vitest';
import { LIMITS, parseSaveMatch, recordNo } from '../../src/shared/matchData.ts';
import { parseHostMsg } from '../../src/shared/protocol.ts';
import { act, head, move, record, runRow, save, shot, strike, thrown } from './matchData.ts';

const parse = (m: object): unknown => parseSaveMatch(JSON.parse(JSON.stringify(m)) as Record<string, unknown>);

describe('parseSaveMatch', () => {
  it('takes a record as it is, with or without a point', () => {
    expect(parse(save())).toEqual(save());
    expect(parse({ id: save().id, age: 20, head: head() })).toEqual({ id: save().id, age: 20, head: head() });
    expect(parseHostMsg(JSON.stringify({ type: 'saveMatch', ...save() }))).toEqual({ type: 'saveMatch', ...save() });
  });

  it('takes a throw in place of a point', () => {
    const m = { id: save().id, age: 20, head: head(), record: { throw: thrown(3) } };
    expect(parse(m)).toEqual(m);
    expect(recordNo(m.record)).toBe(3);
    expect(recordNo(record(2))).toBe(2);
    expect(recordNo(undefined)).toBeNull();
    for (const bad of [{ no: 0 }, { no: LIMITS.points + 1 }, { stood: '11 1' }, { felled: 1.5 }, { gutter: 'no' }]) {
      expect(parse({ ...m, record: { throw: { ...thrown(), ...bad } } }), JSON.stringify(bad)).toBeNull();
    }
    expect(parse({ ...m, record: {} })).toBeNull();
  });

  it('takes an arrow in place of a point', () => {
    const m = { id: save().id, age: 20, head: head(), record: { arrow: shot(3) } };
    expect(parse(m)).toEqual(m);
    expect(recordNo(m.record)).toBe(3);
    expect(parse({ ...m, record: { arrow: shot(3, { off_x_m: null, off_y_m: null, hold: null }) } })).not.toBeNull();
    for (const bad of [{ no: 0 }, { no: LIMITS.points + 1 }, { points: 1.5 }, { kite: 'no' }, { yaw_deg: null }]) {
      expect(parse({ ...m, record: { arrow: { ...shot(), ...bad } } }), JSON.stringify(bad)).toBeNull();
    }
  });

  it('takes the shots and things of a round at a table, and what became of a run', () => {
    const m = { id: save().id, age: 20, head: { ...head(), runs: [runRow(), runRow({ slot: 2, nights: null, kept: null, masks: null })] }, record: { acts: [act(7), act(8, { what: 'tea', target: null, live: null })] } };
    expect(parse(m)).toEqual(m);
    expect(recordNo(m.record)).toBe(7);
    for (const acts of [[], [act(0)], [act(LIMITS.allStrikes + 1)], [act(1), { ...act(2), what: 'a b' }], [act(1), { ...act(2), lost: null }], Array.from({ length: LIMITS.strikes + 1 }, (_, i) => act(i + 1))]) expect(parse({ ...m, record: { acts } })).toBeNull();
    for (const runs of [{}, [{ ...runRow(), points: 'many' }], Array.from({ length: 5 }, () => runRow())]) expect(parse({ ...m, head: { ...m.head, runs } })).toBeNull();
    expect(parse({ ...m, head: head() }), 'none is fine').toEqual({ ...m, head: head() });
  });

  it('takes the moves of a point in place of a point, all of them or none', () => {
    const m = { id: save().id, age: 20, head: head(), record: { moves: [move(7), move(8, { faced: null, asked: null, way: null, timing_ms: null, strength: null, won: null, delay_ms: null, more: null })] } };
    expect(parse(m)).toEqual(m);
    for (const moves of [[], {}, [move(0)], [move(LIMITS.allStrikes + 1)], [move(1), { ...move(2), came: 'Ann' }], [move(1), { ...move(2), part: null }], Array.from({ length: LIMITS.strikes + 1 }, (_, i) => move(i + 1))]) {
      expect(parse({ ...m, record: { moves } })).toBeNull();
    }
  });

  it('takes the strikes of a round in place of a point, all of them or none', () => {
    const m = { id: save().id, age: 20, head: head(), record: { strikes: [strike(7), strike(8, { kind: 'stab', line_deg: null, guard_deg: null, across_deg: null, delay_ms: null })] } };
    expect(parse(m)).toEqual(m);
    expect(recordNo(m.record)).toBe(7);
    for (const strikes of [[], {}, [strike(0)], [strike(LIMITS.allStrikes + 1)], [strike(1), { ...strike(2), came: 'a b' }], [strike(1), { ...strike(2), push_m: null }], Array.from({ length: LIMITS.strikes + 1 }, (_, i) => strike(i + 1))]) {
      expect(parse({ ...m, record: { strikes } })).toBeNull();
    }
  });

  it('leaves out what is not a column, and reads a missing optional value as null', () => {
    const extra = { ...save(), head: { ...head(), note: 'x' }, other: 1 };
    expect(parse(extra)).toEqual(save());
    const { fps_low: _, ...short } = head();
    expect(parse({ ...save(), head: short })).toEqual(save({ head: head({ fps_low: null }) }));
  });

  it('refuses anything of the wrong kind or size', () => {
    const r = record();
    const bad: [string, object][] = [
      ['id', { ...save(), id: "1'; DROP TABLE matches" }],
      ['no age', { ...save(), age: undefined }],
      ['an age before the match', { ...save(), age: -1 }],
      ['missing value', { ...save(), head: { ...head(), score: undefined } }],
      ['word with a space', { ...save(), head: { ...head(), game: 'bad minton' } }],
      ['long text', { ...save(), head: { ...head(), score: 'x'.repeat(65) } }],
      ['half a player', { ...save(), head: { ...head(), players: [{ slot: 0 }] } }],
      ['too many players', { ...save(), head: { ...head(), players: Array(5).fill(head().players[0]) } }],
      ['huge rules', { ...save(), head: { ...head(), rules: 'x'.repeat(9000) } }],
      ['a null character', { ...save(), head: { ...head(), score: 'a\u0000b' } }],
      ['part of a whole number', { ...save(), record: { ...r, point: { ...r.point, hits: 1.5 } } }],
      ['point number', { ...save(), record: { ...r, point: { ...r.point, no: LIMITS.points + 1 } } }],
      ['text for a number', { ...save(), record: { ...r, shots: [{ ...r.shots[0], power: '1' }] } }],
      ['too many shots', { ...save(), record: { ...r, shots: Array(LIMITS.shots + 1).fill(r.shots[0]) } }],
    ];
    for (const [name, m] of bad) expect(parse(m), name).toBeNull();
  });
});
