import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent } from '../../../src/core/game.ts';
import { createRng } from '../../../src/core/rng.ts';
import { TEAM_COLORS } from '../../../src/core/render/player.ts';
import type { Skill } from '../../../src/games/sword/ai.ts';
import { HEARTS, RIVALS, rivalSkill } from '../../../src/games/sword/challenge.ts';
import { swordRules } from '../../../src/games/sword/index.ts';
import { SwordMatch, type SwordView } from '../../../src/games/sword/match.ts';
import { createSwordScene } from '../../../src/games/sword/render/scene.ts';
import { DECK, MEET, REPLAY, TIMES } from '../../../src/games/sword/rules.ts';
import { climb, likeTheUser, TRICKS } from './players.ts';

const make = (o: Partial<GameConfig> = {}): SwordMatch =>
  new SwordMatch({ mode: 'singles', length: 6, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, special: true, ...o });
const see = (m: SwordMatch): SwordView => m.view.scene as SwordView;
const run = (m: SwordMatch, sec: number, fps = 120): GameEvent[] => Array.from({ length: Math.round(sec * fps) }, () => m.step(1 / fps)).flat();
const until = (m: SwordMatch, of: (v: SwordView) => boolean, most = 30): GameEvent[] => {
  const ev: GameEvent[] = [];
  for (let i = 0; i < most * 120 && !of(see(m)); i++) ev.push(...m.step(1 / 120));
  expect(of(see(m)), 'it came to that').toBe(true);
  return ev;
};
/** From the salute to the end of a fall of side `i`. */
function falls(m: SwordMatch, i: 0 | 1): GameEvent[] {
  const ev = until(m, (v) => v.phase === 'fight');
  (m as unknown as { mid: number }).mid = i === 0 ? 9 : -9;
  m.step(1 / 120);
  return [...ev, ...until(m, (v) => v.phase === 'salute' || v.phase === 'over')];
}
const texts = (ev: readonly GameEvent[]): string[] => ev.flatMap((e) => (e.type === 'toast' ? [[e.text, e.note].filter(Boolean).join(' / ')] : []));
const skill = (m: SwordMatch, more: Partial<Skill>): void => { Object.assign(m, { skill: { ...(m as unknown as { skill: Skill }).skill, ...more } }); };

describe('the challenge', () => {
  it('goes from one opponent to the next, up to the champion, who has to fall twice', () => {
    const m = make();
    for (const [i, { name, falls: times }] of RIVALS.entries()) {
      expect(see(m).ladder).toMatchObject({ no: i + 1, of: RIVALS.length, name, meets: true });
      expect(see(m)).toMatchObject({ won: [0, 0], need: [times, HEARTS] });
      expect(m.view.progress).toEqual({ done: i, of: RIVALS.length });
      for (let k = 0; k < times; k++) {
        const said = texts(falls(m, 1));
        expect(said.includes(`${name.toUpperCase()} IS BEATEN!`)).toBe(k === times - 1);
      }
    }
    expect(m.view).toMatchObject({ winner: 0, title: 'You are the champion!', resultLabel: '6 of 6 beaten', progress: { done: 6, of: 6 } });
  });

  it('is over when the hearts are gone; until then the same opponent stays', () => {
    const m = make();
    falls(m, 1);
    expect(m.view.scoreLabel).toBe('2 of 6  \u2665\u2665\u2665');
    expect(texts(falls(m, 0))).toContain('SPLASH! / 2 hearts left');
    expect(see(m)).toMatchObject({ won: [0, 1], ladder: { no: 2, meets: false } });
    expect(m.view.scoreLabel).toBe('2 of 6  \u2665\u2665');
    falls(m, 1);
    expect(see(m)).toMatchObject({ won: [0, 1], ladder: { no: 3, meets: true } }); // no heart comes back
    expect(texts(falls(m, 0))).toContain('SPLASH! / 1 heart left');
    expect(texts(falls(m, 0))).toContain('SPLASH! / No hearts left');
    expect(m.view).toMatchObject({ winner: 1, title: `${RIVALS[2]!.name} wins!`, resultLabel: '2 of 6 beaten' });
  });

  it('shows only the last fall of all again', () => {
    const m = make();
    const seen = (): boolean => { let any = false; until(m, (v) => { any ||= v.replay !== null; return v.phase === 'salute' || v.phase === 'over'; }); return any; };
    const fall = (i: 0 | 1): boolean => { until(m, (v) => v.phase === 'fight'); Object.assign(m, { mid: i === 0 ? 9 : -9 }); m.step(1 / 120); return seen(); };
    expect([fall(1), fall(0), fall(0), fall(0)]).toEqual([false, false, false, true]);
    expect(see(m).phase).toBe('over');
    expect(REPLAY.sec).toBeGreaterThan(0);
  });

  it.each([30, 60, 144])('lets a new opponent hop on from the edge before the fight, at %i pictures a second', (fps) => {
    const m = make();
    const at = (): number => -see(m).fighters[1].pos.z;
    expect(at()).toBeGreaterThan(DECK.reach[0] - 0.5);
    let [high, was, most] = [0, at(), 0];
    for (let t = 0; t < MEET.from + MEET.hops + 0.1; t += 1 / fps) {
      m.step(1 / fps);
      high = Math.max(high, see(m).fighters[1].pos.y);
      most = Math.max(most, Math.abs(at() - was));
      was = at();
    }
    expect(at()).toBeCloseTo(DECK.gap, 6);
    expect(see(m).fighters[1].pos.y).toBeCloseTo(0, 6);
    expect(high).toBeGreaterThan(MEET.high * 0.9);
    expect(most).toBeLessThan(0.08); // or the picture takes it for a push
    expect(see(m)).toMatchObject({ phase: 'salute', ladder: { meets: true } });
    until(m, (v) => v.phase === 'fight');
    falls(m, 0);
    let t = 0;
    while (see(m).phase === 'salute') { m.step(1 / 120); t += 1 / 120; }
    expect(t).toBeCloseTo(TIMES.salute, 1); // they know each other by now
  });

  it('takes the lines away once the champion is serious, but not on Easy', () => {
    for (const [difficulty, lines] of [['easy', true], ['normal', false]] as const) {
      const m = make({ difficulty });
      for (let i = 0; i < 5; i++) falls(m, 1);
      until(m, (v) => v.phase === 'fight');
      expect(see(m).help).not.toBeNull();
      const said = texts(falls(m, 1));
      expect(said).toContain(lines ? 'NOW IT GETS SERIOUS' : 'NOW IT GETS SERIOUS / No more lines: read the sword');
      until(m, (v) => v.phase === 'fight');
      expect(see(m).help !== null).toBe(lines);
    }
  });

  it('leaves the computer out of breath after a whole series, but not after one that was stopped', () => {
    const m = make();
    until(m, (v) => v.phase === 'fight');
    skill(m, { series: 3, breath: 1.5, attacks: 1, strength: 0, holds: [0.2, 0.2], feints: 0 });
    m.input(0, { kind: 'hold', x: 0, y: 0 });
    const ev = until(m, (v) => v.fighters[1].stun > 0);
    expect(ev.filter((e) => e.type === 'fx' && e.name === 'whoosh')).toHaveLength(3);
    expect(texts(ev)).toContain('OUT OF BREATH!');
    expect(see(m).fighters[1]).toMatchObject({ guard: null });
    run(m, 0.5); // the third one has only just landed
    m.input(0, { kind: 'cut', x: 1, y: 0, strength: 1 });
    expect(texts(run(m, 0.1))).toContain('COUNTER!');

    const stopped = make();
    until(stopped, (v) => v.phase === 'fight');
    skill(stopped, { series: 3, breath: 1.5, attacks: 1, strength: 0, answers: 0, holds: [0.2, 0.2], feints: 0 });
    const said: string[] = [];
    for (let i = 0; i < 6 * 120; i++) {
      const cover = see(stopped).help?.cover;
      if (cover != null) stopped.input(0, { kind: 'hold', x: Math.cos((cover * Math.PI) / 180), y: Math.sin((cover * Math.PI) / 180) });
      said.push(...texts(stopped.step(1 / 120)));
    }
    expect(said.some((t) => /BLOCK/.test(t))).toBe(true);
    expect(said).not.toContain('OUT OF BREATH!');
  });

  it('has a computer that turns its guard into a swing as often as it reads them', () => {
    const blocked = (reads: number): number => {
      const m = make();
      until(m, (v) => v.phase === 'fight');
      let n = 0;
      for (let i = 0; i < 60; i++) {
        skill(m, { reads, attacks: 0, answers: 0, holds: [9, 9] });
        Object.assign(m, { mid: 0 });
        const { guard } = see(m).fighters[1];
        if (guard !== null) m.input(0, { kind: 'cut', x: Math.cos(((180 - guard) * Math.PI) / 180), y: Math.sin(((180 - guard) * Math.PI) / 180), strength: 0 });
        n += texts(run(m, 1.5)).filter((t) => t.startsWith('BLOCKED')).length;
        if (see(m).phase !== 'fight') break;
      }
      return n;
    };
    expect(blocked(0)).toBe(0);
    expect(blocked(1)).toBeGreaterThan(10);
  });

  it('is the same match again from the same moves, at any frame rate', () => {
    const played = (fps: number): string => { const m = make({ seed: 9 }); run(m, 60, fps); return JSON.stringify([see(m).round, see(m).won, see(m).ladder, m.view.winner]); };
    expect(played(30)).toBe(played(120));
    expect(played(60)).toBe(played(120));
  });

  it('has its own settings in the record, which fit there', () => {
    const [own, usual] = [swordRules.tuning!('normal', true), swordRules.tuning!('normal')];
    expect(own).not.toEqual(usual);
    expect(JSON.stringify(own).length).toBeLessThan(7000);
  });
});

describe('the opponents', () => {
  const levels = ['easy', 'normal', 'hard'] as const;
  it('always give a warning that is long enough to be answered', () => {
    for (const level of levels) for (const [i, { then }] of RIVALS.entries()) for (const f of then ? [0, 1] : [0]) {
      const s = rivalSkill(i, f, level);
      expect(Math.min(s.warn, s.quick)).toBeGreaterThanOrEqual(0.42);
      for (const share of [s.sees, s.feints, s.reads!, s.strength, s.attacks]) { expect(share).toBeGreaterThanOrEqual(0); expect(share).toBeLessThanOrEqual(1); }
    }
  });

  it('are a climb: someone like the user gets past the first ones, and seldom past the last', () => {
    const all = Array.from({ length: 40 }, (_, i) => climb((rng) => likeTheUser(rng, 'normal'), 'normal', 100 + i));
    const won = (i: number): number => all.reduce((a, r) => a + r.won[i]!, 0) / all.reduce((a, r) => a + r.rounds[i]!, 0);
    const mean = all.reduce((a, r) => a + r.beaten, 0) / all.length;
    expect(mean).toBeGreaterThan(3.5);
    expect(mean).toBeLessThan(5.5);
    expect(won(0)).toBeGreaterThan(0.8);
    expect(won(5)).toBeLessThan(0.45);
  }, 30_000);

  it.each(Object.keys(TRICKS))('are not beaten by someone who %s', (trick) => {
    const all = Array.from({ length: 10 }, (_, i) => climb(TRICKS[trick]!, 'normal', 100 + i));
    expect(all.reduce((a, r) => a + r.beaten, 0) / all.length).toBeLessThan(1.5);
  }, 30_000);
});

describe('their look', () => {
  const blue = new Color(TEAM_COLORS[1]);
  /** How many points and parts of the scene's right-hand figure have the colour `c`. */
  function has(scene: ReturnType<typeof createSwordScene>, c: Color): number {
    let n = 0;
    scene.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (o.material instanceof MeshStandardMaterial && o.material.color.equals(c)) n++;
    });
    return n;
  }
  it('is each their own, and gone in the next ordinary match', () => {
    const scene = createSwordScene();
    const m = make();
    const draw = (of: SwordMatch): void => { scene.update(of.view.scene, 1 / 60); scene.camera(of.view.scene, 1 / 60); scene.root.updateMatrixWorld(true); };
    const usual = has(scene, blue);
    expect(usual).toBeGreaterThan(0);
    const tall = new Set<string>();
    for (const { color, falls: times } of RIVALS) {
      draw(m);
      expect(has(scene, new Color(color)), color).toBeGreaterThanOrEqual(usual);
      const toy = scene.root.getObjectByName('toy')!;
      expect(toy.children.length).toBeGreaterThan(0);
      tall.add(toy.getWorldPosition(new Vector3()).y.toFixed(2));
      for (let k = 0; k < times; k++) falls(m, 1);
    }
    expect(tall.size).toBeGreaterThanOrEqual(5);
    scene.cut();
    draw(new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 }));
    expect(has(scene, blue)).toBe(usual);
    expect(scene.root.getObjectByName('toy')!.children).toHaveLength(0);
  });
  it('is seen from near by while they come on, and then the picture goes behind the player', () => {
    const scene = createSwordScene();
    const m = make({ seed: createRng(1)() * 1000 });
    const at = (sec: number): number => { let z = 0; for (let t = 0; t < sec; t += 1 / 60) { m.step(1 / 60); scene.update(m.view.scene, 1 / 60); z = scene.camera(m.view.scene, 1 / 60).pos.z; } return z; };
    expect(at(2)).toBeLessThan(2);
    expect(at(MEET.sec - 1.9)).toBeGreaterThan(3);
  });
});
