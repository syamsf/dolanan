import { Color, Vector3, type HemisphereLight, type Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { OwnScene } from '../../src/core/game.ts';
import { TEAM_COLORS } from '../../src/core/render/player.ts';
import { loadPhysics } from '../../src/games/bowling/lane.ts';
import { BowlingMatch, type BowlingView } from '../../src/games/bowling/match.ts';
import type { Guests } from '../../src/games/bowling/render/guests.ts';
import { createBowlingScene } from '../../src/games/bowling/render/scene.ts';
import { RIVALS } from '../../src/games/sword/challenge.ts';
import { SwordMatch, type SwordView } from '../../src/games/sword/match.ts';
import type { Deck } from '../../src/games/sword/render/deck.ts';
import type { Fighter } from '../../src/games/sword/render/fighter.ts';
import { createSwordScene } from '../../src/games/sword/render/scene.ts';

beforeAll(loadPhysics);
const FPS = 60;

/** The new figures and places with the replays, the challenge and the lights of the hall. */
describe('the sword duel', () => {
  type Inside = OwnScene & { deck: Deck; fighters: readonly [Fighter, Fighter] };

  it('has a crowd that is calm as the winning blow is shown again, glad once it is seen, and glad only once more', () => {
    const scene = createSwordScene() as Inside;
    const m = new SwordMatch({ mode: 'singles', length: 2, controllers: { 0: 'human', 2: 'human' }, difficulty: 'normal', seed: 1 });
    const see = (): SwordView => m.view.scene as SwordView;
    const inside = m as unknown as { mid: number; won: number[]; two: { charge: number }[] };
    const { crowd } = scene.deck;
    let cheers = 0;
    const { cheer } = crowd;
    crowd.cheer = () => { cheers++; cheer.call(crowd); };
    const next = (): void => { for (const e of m.step(1 / FPS)) scene.onEvent(e); scene.update(m.view.scene, 1 / FPS); };
    const until = (of: () => boolean): void => { for (let i = 0; i < 20 * FPS && !of(); i++) next(); expect(of()).toBe(true); };
    until(() => see().phase === 'fight');
    for (let i = 0; i < 30; i++) next();
    inside.mid = -1.4;
    inside.won = [1, 1];
    inside.two[0]!.charge = 2;
    for (let i = 0; i < 30; i++) next();
    m.input(0, { kind: 'cut', x: -1, y: 0, strength: 1 });
    until(() => see().replay !== null);
    expect(cheers).toBe(1);
    expect(crowd.mood.joy).toBe(0);
    until(() => see().replay! >= 0.3); // the blow is still to come
    expect(cheers).toBe(1);
    until(() => see().phase === 'over');
    expect(cheers).toBe(2);
    expect(crowd.mood.joy).toBeGreaterThan(0.5);
    for (let i = 0; i < 5 * FPS; i++) next();
    expect(cheers).toBe(2);
    expect(crowd.mood.joy).toBe(0);
  });

  it('gives each opponent of the challenge clothes of their own colour, and the usual ones back after it', () => {
    const scene = createSwordScene() as Inside;
    const view = new SwordMatch({ mode: 'singles', length: 6, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, special: true }).view.scene as SwordView;
    const [blue, orange] = [new Color(TEAM_COLORS[1]), new Color(TEAM_COLORS[0])];
    const wears = (i: 0 | 1, c: Color): void => expect(scene.fighters[i].dye.getHexString()).toBe(c.getHexString());
    wears(1, blue);
    RIVALS.forEach(({ color }, i) => {
      scene.update({ ...view, ladder: { ...view.ladder!, no: i + 1, color } }, 1 / FPS);
      wears(1, new Color(color));
      wears(0, orange);
    });
    scene.update({ ...view, ladder: null }, 1 / FPS);
    wears(1, blue);
  });

  it('has a toy on the helmet that goes with the head, just over it', () => {
    const scene = createSwordScene();
    const view = new SwordMatch({ mode: 'singles', length: 6, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, special: true }).view.scene as SwordView;
    for (let i = 0; i < FPS; i++) scene.update(view, 1 / FPS);
    const at = (name: string): Vector3 => scene.root.getObjectByName(name)!.getWorldPosition(new Vector3());
    const head = scene.root.getObjectByName('toy')!.parent!.getWorldPosition(new Vector3());
    expect(at('toy').distanceTo(head)).toBeGreaterThan(0.2);
    expect(at('toy').distanceTo(head)).toBeLessThan(0.32);
  });
});

it('an opponent who hops onto the deck has their feet with them, and their shade on the deck', () => {
  const scene = createSwordScene();
  const m = new SwordMatch({ mode: 'singles', length: 6, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1, special: true });
  const fighter = (scene as OwnScene & { fighters: readonly Fighter[] }).fighters[1]!;
  const [toes, shades]: Object3D[][] = [[], []];
  fighter.group.traverse((o) => { if (/^(foot|toe)[RL]$/.test(o.name)) toes!.push(o); if (o.name === 'shade') shades!.push(o); });
  expect(toes!.length).toBeGreaterThan(1);
  expect(shades).toHaveLength(3);
  const y = (o: Object3D): number => o.getWorldPosition(new Vector3()).y;
  let [high, was] = [0, [] as number[]];
  for (let i = 0; i < 3 * FPS && (m.view.scene as SwordView).phase === 'salute'; i++) {
    m.step(1 / FPS);
    const v = m.view.scene as SwordView;
    scene.update(v, 1 / FPS);
    const { pos } = v.fighters[1];
    high = Math.max(high, pos.y);
    for (const s of shades!) expect(y(s)).toBeLessThan(0.02);
    // In the air no foot stays behind: they are as far from the body as before.
    const off = toes!.map((o) => o.getWorldPosition(new Vector3()).z - pos.z);
    if (pos.y > 0.2 && was.length) off.forEach((z, k) => expect(Math.abs(z - was[k]!)).toBeLessThan(0.03));
    was = off;
  }
  expect(high).toBeGreaterThan(0.35);
});

describe('the bowling hall', () => {
  it('has a bowler whose joy begins as the picture comes back to them after a replay', () => {
    const { scene, v, m } = start();
    const { bowlers } = scene as unknown as { bowlers: { update: (dt: number, o: { mood: string | null }) => void }[] };
    const moods: (string | null)[] = [];
    const { update } = bowlers[0]!;
    bowlers[0]!.update = (dt, o) => { moods.push(o.mood); update.call(bowlers[0], dt, o); };
    const show = { ...v, phase: 'show', result: { felled: 10, clear: true, strike: true } } as unknown as BowlingView;
    scene.update({ ...show, t: 0.75, replay: 0.5 }, 1 / FPS);
    scene.update({ ...show, t: 0.8, replay: null }, 1 / FPS);
    expect(moods).toEqual([null, 'cheer']);
    m.dispose();
  });

  const start = (): { scene: OwnScene & { guests: Guests }; v: BowlingView; m: BowlingMatch } => {
    const m = new BowlingMatch({ mode: 'singles', length: 3, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'normal', seed: 1 });
    return { scene: createBowlingScene() as OwnScene & { guests: Guests }, v: m.view.scene as BowlingView, m };
  };

  it('has as little light from the sky as from the lamps in the last frame', () => {
    const { scene, v, m } = start();
    const lamp = scene.root.getObjectByProperty('isHemisphereLight', true) as HemisphereLight;
    const day = lamp.intensity;
    scene.update(v, 1 / FPS);
    expect(scene.skyLeft).toBe(1);
    for (let i = 0; i < 5 * FPS; i++) {
      scene.update({ ...v, frame: v.frameCount - 1 }, 1 / FPS);
      expect(scene.skyLeft).toBeCloseTo(lamp.intensity / day, 6);
    }
    expect(scene.skyLeft).toBeLessThan(0.3);
    scene.cut();
    expect(scene.skyLeft).toBe(1);
    m.dispose();
  });

  it('has guests who are glad in the picture of the bowler after a replay', () => {
    const { scene, v, m } = start();
    const { crowd } = scene.guests;
    const show = { ...v, phase: 'show', result: { felled: 10, clear: true, strike: true } } as unknown as BowlingView;
    const go = (sec: number, o: (t: number) => Partial<BowlingView>): void => { for (let t = 0; t < sec; t += 1 / FPS) scene.guests.update({ ...show, ...o(t) }, o(t).t ?? 0, 1 / FPS); };
    go(0.75, (t) => ({ t }));
    expect(crowd.mood.joy).toBeGreaterThan(0.5);
    go(2.1, (t) => ({ t: 0.75, replay: t / 2.1 }));
    expect(crowd.mood.joy).toBe(0);
    go(1, (t) => ({ t: 0.75 + t }));
    expect(crowd.mood.joy).toBe(1);
    go(6, () => ({ t: 2 }));
    expect(crowd.mood.joy).toBe(0);
    m.dispose();
  });
});
