import { beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { Bout, NONE, type BoutEvent, type Input } from '../../../src/games/boxing/bout.ts';
import { FOES, levelOf } from '../../../src/games/boxing/foes.ts';
import { BoxMatch } from '../../../src/games/boxing/match.ts';
import { loadPhysics } from '../../../src/games/boxing/render/ragdoll.ts';
import { createBoxScene } from '../../../src/games/boxing/render/scene.ts';
import { covering, LEVELS } from '../../../src/games/boxing/rules.ts';
import { play, see, setup } from './play.ts';

const DT = 1 / 60;
const against = (foe: string, o: Partial<GameConfig> = {}): BoxMatch => new BoxMatch(setup({ foe, ...o }));
const texts = (e: readonly GameEvent[]): string[] => e.flatMap((x) => (x.type === 'toast' ? [x.text] : []));
/** What one of them does to someone who does that, in `sec`. */
function faced(id: string, sec: number, does: (b: Bout, t: number) => Partial<Input>, seed = 3): { b: Bout; e: BoutEvent[] } {
  const b = new Bout(levelOf(FOES.find((f) => f.id === id)!, 'normal'), 2, createRng(seed)), e: BoutEvent[] = [];
  for (let t = 0; t < sec; t += DT) { Object.assign(b.two[0], { hp: 100, dizzy: 0 }); b.left = 50; e.push(...b.step(DT, [{ ...NONE, ...does(b, t) }, null])); }
  return { b, e };
}
const punches = (e: readonly BoutEvent[]): Extract<BoutEvent, { type: 'tell' }>[] => e.flatMap((x) => (x.type === 'tell' ? [x] : []));
const light = (e: readonly BoutEvent[]): string[] => e.flatMap((x) => (x.type === 'land' && x.by === 1 && !x.p.heavy ? [x.was] : []));

describe('the three opponents', () => {
  it('are told apart: Sari throws most and lightly, Bima least and only hard ones, Rani some that are not meant', () => {
    const of = Object.fromEntries(FOES.map((f) => [f.id, punches(faced(f.id, 60, () => ({})).e)]));
    expect(of.sari!.length).toBeGreaterThan(of.bima!.length * 1.6);
    expect(of.sari!.filter((p) => !p.heavy).length / of.sari!.length).toBeGreaterThan(0.6);
    expect(of.bima!.every((p) => p.heavy)).toBe(true);
    const meant = faced('rani', 60, () => ({})).e.filter((x) => (x.type === 'land' || x.type === 'past') && x.by === 1).length;
    expect(meant).toBeLessThan(of.rani!.length * 0.85);
  });
  it('Sari: whoever stands still guards every light one, and whoever punches meanwhile is hit', () => {
    expect(light(faced('sari', 40, () => ({})).e)).not.toContain('hit');
    let next = 0;
    const busy = faced('sari', 40, (_b, t) => { if (t < next) return {}; next = t + 0.7; return { punch: { kind: 'hook', power: 0.3 } }; });
    expect(light(busy.e).filter((w) => w === 'hit').length).toBeGreaterThan(3);
  });
  it('Sari: needs a breath after three or more in a row, and stands open then; the others never do', () => {
    const seen = faced('sari', 40, (b) => { void b; return {}; });
    expect(seen.e.filter((x) => x.type === 'spent').length).toBeGreaterThan(2);
    for (const id of ['bima', 'rani']) expect(faced(id, 40, () => ({})).e.some((x) => x.type === 'spent')).toBe(false);
    const b = new Bout(levelOf(FOES[0]!, 'normal'), 2, createRng(3));
    for (let i = 0; i < 6000; i++) { b.left = 50; b.two[0].hp = 100; if (b.step(DT, [NONE, null]).some((x) => x.type === 'spent')) break; }
    expect(b.opens(0)).toBe('now');
  });
  it('Bima: stands open for longer after a miss', () => {
    const open = (id: string | null): number => {
      const b = new Bout(id ? levelOf(FOES.find((f) => f.id === id)!, 'normal') : LEVELS.normal, 2, createRng(1));
      for (let t = 0; t < 1.7; t += DT) b.step(DT, [NONE, null]);
      b.brain[1].next = 9;
      b.throws(1, { kind: 'straight', hand: 'R', wind: 0.7, heavy: true }, 0.95);
      for (let t = 0; t < 1; t += DT) if (b.step(DT, [{ ...NONE, slip: 1 }, null]).some((x) => x.type === 'past')) return b.two[1].open;
      return 0;
    };
    expect(open('bima')).toBeCloseTo(open(null) * 1.5, 1);
  });
  it('Rani: covers what is used most, more often than anyone', () => {
    const [rani, ...others] = ['rani', 'sari', 'bima'].map((id) => covering(levelOf(FOES.find((f) => f.id === id)!, 'normal').learns, 1));
    for (const o of others) expect(rani).toBeGreaterThan(o!);
  });
  it('say what beats them as they come, and give time to read it', () => {
    for (const f of FOES) {
      const m = against(f.id), e = m.step(DT);
      expect(e).toContainEqual(expect.objectContaining({ type: 'toast', text: f.name, note: f.line[0] }));
      let t = 0;
      for (; see(m).phase !== 'fight'; t += DT) m.step(DT);
      expect(t).toBeGreaterThan(2.3);
    }
    expect(texts(new BoxMatch(setup()).step(DT))).toEqual([]);
  });
  it('win in their own name', () => {
    const { m } = play(setup({ foe: 'bima', difficulty: 'hard' }), { sees: 0, reads: 0, rate: 0 });
    expect(m.view).toMatchObject({ winner: 1, title: 'Bima wins!' });
  });
});

describe('all three, one after the other', () => {
  const GOOD = { sees: 0.9, reads: 0.9, rate: 0.95 };
  it('come in their order, each whole, and it ends once, with the last', () => {
    const cfg = setup({ challenge: true, difficulty: 'easy', length: 1 }), { m, events } = play(cfg, GOOD);
    expect(texts(events).filter((t) => t.includes(' of 3: '))).toEqual(['1 of 3: Sari', '2 of 3: Bima', '3 of 3: Rani']);
    expect(events.filter((e) => e.type === 'match')).toHaveLength(1);
    expect(m.view).toMatchObject({ winner: 0, title: 'All three are beaten!', resultLabel: '3 of 3 beaten', progress: { done: 3, of: 3 } });
    const parts = events.flatMap((e) => (e.type === 'moved' ? [e.move.part!] : []));
    expect([...new Set(parts)]).toEqual([1, 2, 3]);
  });
  it('end with the first defeat', () => {
    const { m, events } = play(setup({ challenge: true, difficulty: 'hard' }), { sees: 0, reads: 0, rate: 0 });
    expect(m.view).toMatchObject({ winner: 1, title: 'Sari wins!', resultLabel: '0 of 3 beaten', progress: { done: 0, of: 3 } });
    expect(events.filter((e) => e.type === 'match')).toHaveLength(1);
  });
  it('are not over between two of them', () => {
    const m = new BoxMatch(setup({ challenge: true }));
    while (see(m).phase !== 'fight') m.step(DT);
    Object.assign(m.bout.two[1], { state: 'stagger', since: 0, downs: 2 });
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 0.9 });
    for (let t = 0; t < 30 && see(m).phase !== 'over'; t += DT) m.step(DT);
    expect(see(m).winner).toBe(0);
    expect(m.view.winner).toBeNull();
    for (let t = 0; t < 5; t += DT) m.step(DT);
    expect(see(m)).toMatchObject({ foe: { no: 1, of: 3 }, winner: null, round: 1 });
    expect(see(m).boxers.map((b) => [b.life, b.downs])).toEqual([[1, 0], [1, 0]]);
  });
});

describe('what one sees of them', () => {
  beforeAll(loadPhysics);
  it('is somebody else each time, as tall as they are, standing up and not lying where the last one fell', () => {
    const m = new BoxMatch(setup({ challenge: true })), s = createBoxScene() as ReturnType<typeof createBoxScene> & { men: { tall: number; head: { y: number }; fall: unknown }[] };
    const show = (sec: number): void => { for (let t = 0; t < sec; t += DT) { for (const e of m.step(DT)) s.onEvent(e); s.update(m.view.scene, DT); s.camera(m.view.scene, DT, { side: 0, camera: 'solo' }); } };
    show(0.5);
    const sari = s.men[1]!.tall;
    while (see(m).phase !== 'fight') show(DT);
    Object.assign(m.bout.two[1], { state: 'stagger', since: 0, downs: 2 });
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 0.9 });
    show(3);
    expect(s.men[1]!.head.y).toBeLessThan(0.7);
    for (let t = 0; t < 25 && see(m).foe!.no === 0; t += 0.5) show(0.5);
    show(0.5);
    expect(s.men[1]!.tall).toBeGreaterThan(sari * 1.1);
    expect(s.men[1]!.fall).toBeNull();
    expect(s.men[1]!.head.y).toBeGreaterThan(1.4);
  });
});
