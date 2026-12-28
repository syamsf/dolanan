import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { TIMES } from '../../../src/games/shell/match.ts';
import { FULL, type ShellKind } from '../../../src/games/shell/rules.ts';
import { buzzes, choose, fx, phase, phone, player, run, see, turnOf, until, whole } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
type Load = Parameters<typeof whole>[0];
/** The player shoots at `at` at each turn of theirs, until `of`. */
function shooting(o: Load, at: 0 | 2, of: Parameters<typeof until>[1]): ReturnType<typeof whole> {
  const m = whole(o);
  until(m, (v) => {
    if (turnOf(0)(v)) choose(m, `at:${at}`);
    return of(v);
  }, 400);
  return m;
}
describe('three rounds', () => {
  it('begin with the first, which is called out, and nothing to use', () => {
    const m = whole();
    expect(see(m)).toMatchObject({ round: 1, phase: { name: 'round', sec: TIMES.round }, call: { key: 'roundCall', parts: { r: 1 } }, points: 1000, charms: [], load: 0 });
    until(m, turnOf(0));
    expect(see(m)).toMatchObject({ told: { live: 1, blank: 2 }, call: null, seats: [{ lamps: 2, max: 2, items: [] }, { lamps: 2, items: [] }] });
  });

  it('the first one lost costs 60, and the second begins', () => {
    const m = shooting({ load: [[L, B, L, B]] }, 0, phase('won'));
    expect(see(m)).toMatchObject({ call: { key: 'loseRound' }, seats: [{ lamps: 0 }, {}] });
    expect(m.view.winner).toBeNull();
    until(m, phase('count'));
    expect(see(m).count).toMatchObject({ base: 1000, steps: [{ charm: 'lostRound', add: -60 }], total: 940 });
    until(m, phase('round'));
    expect(see(m)).toMatchObject({ round: 2, points: 940, call: { key: 'roundCall', parts: { r: 2 } }, seats: [{ lamps: 4, dark: false }, { lamps: 4 }] });
    until(m, turnOf(0));
    expect(see(m).seats.map((s) => s.items.length)).toEqual([2, 2]);
  });

  it('the first one won costs nothing, and nothing is counted', () => {
    const m = shooting({ load: [[L, L, L]] }, 2, phase('won'));
    expect(see(m)).toMatchObject({ call: { key: 'winRound' }, points: 1000 });
    const names = new Set<string>();
    until(m, phase('round'), 60, () => names.add(see(m).phase.name));
    expect(names.has('count')).toBe(false);
  });

  it('the third one won is the match, and its points stay', () => {
    const m = shooting({ special: true, lamps: 1, load: [[L, L, L, L]], things: [[[], []]] }, 2, phase('over'));
    expect(m.view.winner).toBe(0);
    expect(m.view.resultLabel).toBe('1000');
    expect(see(m)).toMatchObject({ round: 3, call: { key: 'winMatch' } });
    expect(run(m, 5)).toEqual([]);
  });

  it('the third one lost is worth nothing', () => {
    const m = shooting({ round: 3, lamps: 1, load: [[L, L, L, L]], things: [[[], []]] }, 0, phase('over'));
    expect(m.view.winner).toBe(1);
    expect(m.view.resultLabel).toBe('0');
    expect(see(m).call).toEqual({ key: 'loseMatch' });
  });

  it('only the last one, for whoever wants it', () => {
    expect(see(whole({ special: true }))).toMatchObject({ round: 3, say: { key: 'lastRound' }, call: { parts: { r: 3 } } });
  });

  it('in the dark the third one goes on until the next live shell', () => {
    const m = shooting({ special: true, lamps: 1, load: [[L, B, B, L]], things: [[[], []]] }, 2, (v) => v.seats[1]!.dark);
    const all = until(m, (v) => v.phase.name === 'shot' && v.phase.t > 0.5);
    expect(see(m)).toMatchObject({ seats: [{ dark: false }, { lamps: 0, dark: true }], say: { key: 'darkHim' } });
    until(m, (v) => v.phase.name === 'turn');
    expect(m.view.winner).toBeNull();
    expect(fx(all, 'won')).toEqual([]);
    until(m, (v) => { if (turnOf(0)(v)) choose(m, 'at:2'); return v.phase.name === 'over'; }, 200);
    expect(m.view.winner).not.toBeNull();
  });

  it('new things are dealt before each load', () => {
    const m = whole({ round: 2 });
    const got: number[] = [];
    until(m, (v) => { if (turnOf(0)(v)) choose(m, 'at:2'); return v.load === 3 || v.round === 3; }, 400, (e) => got.push(...fx(e, 'deal').map((d) => d.n as number)));
    expect(got.length).toBeGreaterThan(1);
    expect(new Set(got)).toEqual(new Set([2]));
  });

  it('what no longer fits is lost, and that is said and felt', () => {
    // One blank in the gun: at oneself, and there are four more things. Two are used up, so that the fifth time there is room for two.
    const m = whole({ round: 3, load: [[B]] });
    const next = (): GameEvent[] => {
      until(m, turnOf(0));
      choose(m, 'at:0');
      return until(m, phase('deal'));
    };
    for (let i = 0; i < 4; i++) expect(buzzes(next())).not.toContain('0 bang');
    expect(see(m).seats[0]!.items).toHaveLength(FULL);
    expect(see(m)).toMatchObject({ dealt: [{ lost: 0 }, { lost: 0 }], call: null });
    until(m, turnOf(0));
    const act = player(m, 0);
    for (let heard: GameEvent[] = []; see(m).seats[0]!.items.length > 18;) {
      if (see(m).load > 5) throw new Error('nothing was used');
      act(heard);
      heard = m.step(1 / 120);
    }
    expect(buzzes(next())).toContain('0 bang');
    expect(see(m)).toMatchObject({ dealt: [{ lost: 2 }, {}], call: { key: 'fullCall', parts: { n: 20 } }, say: { key: 'fullSome', parts: { n: 2, x: 2 } } });
    expect(phone(m).full).toEqual([20, 20]);
    expect(buzzes(next())).toContain('0 bang');
    expect(see(m)).toMatchObject({ dealt: [{ lost: 4, ids: [] }, {}], say: { key: 'fullNone' } });
  });
});
