import { readdirSync, readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES } from '../../../src/games/index.ts';
import { createRng } from '../../../src/core/rng.ts';
import { saveLang } from '../../../src/core/lang.ts';
import type { View } from '../../../src/core/follow.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import { createKelerengBoard, newsOf, tipOf } from '../../../src/games/kelereng/board.ts';
import { KelerengMatch, type KelerengView, type News } from '../../../src/games/kelereng/match.ts';
import { drawn, toss, TOSS_FOR } from '../../../src/games/kelereng/render/moves.ts';
import { createKelerengScene } from '../../../src/games/kelereng/render/scene.ts';
import { laysFor } from '../../../src/games/kelereng/row.ts';
import { K, TAIL, TIMES } from '../../../src/games/kelereng/rules.ts';
import { Box, page } from '../shell/page.ts';
import { draw, FPS, play, see, setup, turnOf, until } from './play.ts';

const SOLO: View = { side: 0, camera: 'solo', slot: 0 };
const ALL: View = { side: 0, camera: 'broadcast' };
const names = new Map([[0, 'Ann'], [1, 'Ben'], [2, 'Cid'], [3, 'Dee']]);
/** Where it is on a 16:9 picture, -1..1, and whether it is before the camera. */
function onPicture(c: CameraPose, at: Vector3): { x: number; y: number; ahead: boolean } {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  const ahead = at.clone().applyMatrix4(cam.matrixWorldInverse).z < 0;
  const p = at.clone().project(cam);
  return { x: p.x, y: p.y, ahead };
}
const inIt = (c: CameraPose, at: Vector3, most = 0.97): boolean => { const p = onPicture(c, at); return p.ahead && Math.abs(p.x) < most && Math.abs(p.y) < most; };

/** How far beside the head of whoever throws the camera sees the head of the row, in their own sizes of a head; the two in one line: 0. */
function beside(c: CameraPose, face: Vector3, row: Vector3): number {
  const k = (face.z - c.pos.z) / (row.z - c.pos.z);
  return Math.abs(c.pos.x + (row.x - c.pos.x) * k - face.x) / 0.24;
}
describe('the scene', () => {
  it('never has the row behind the head of whoever throws, however it lies', () => {
    for (let seed = 1; seed <= 12; seed++) for (const lay of laysFor(3, createRng(seed))) {
      const m = new KelerengMatch(setup({ seed }));
      turnOf(m, 0, true);
      const scene = createKelerengScene();
      scene.from?.({ side: 0, camera: 'solo', slot: 0 });
      const p: KelerengView = { ...see(m), lay };
      scene.update(p, 1 / 60);
      const c = scene.camera(p, 1 / 60);
      expect(beside(c, new Vector3(p.stand.x, 1.6, p.stand.z), new Vector3(lay.x, 0, lay.z)), `${seed} ${lay.x}`).toBeGreaterThan(1);
    }
  });
  it('draws a whole match, and every number in it is one', () => {
    const scene = createKelerengScene();
    scene.from(SOLO);
    const m = new KelerengMatch(setup({ seed: 6, length: 1, controllers: {} }));
    for (let t = 0; t < 200 && !(m.view.winner !== null && see(m).since > 3); t += 1 / 30) {
      for (const e of m.step(1 / 30)) { scene.onEvent(e); scene.sound(e); }
      scene.update(see(m), 1 / 30);
      const c = scene.camera(see(m), 1 / 30);
      if (!Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.look.x + c.look.z)) throw new Error(JSON.stringify([t, c]));
    }
    expect(m.view.winner).toBe(0);
    scene.root.traverse((o) => { o.updateWorldMatrix(true, false); if (!o.matrixWorld.elements.every(Number.isFinite)) throw new Error(`${o.type} ${o.name}`); });
  }, 60_000);
  it('shows whoever throws here the whole row, and where a throw lands', () => {
    const m = new KelerengMatch(setup());
    turnOf(m, 0, true);
    const scene = createKelerengScene();
    scene.from(SOLO);
    m.input(0, draw(1));
    scene.update(see(m), 1 / FPS);
    const c = scene.camera(see(m), 1 / FPS);
    for (const z of [K.head, TAIL, TAIL - 0.5]) expect(inIt(c, new Vector3(0, 0, z)), String(z)).toBe(true);
    expect(c.pos.z).toBeGreaterThan(K.line);
  });
  it('is behind everyone who throws when several sit here, and only behind oneself at one\u2019s own screen', () => {
    const scene = createKelerengScene();
    const m = new KelerengMatch(setup({ controllers: { 0: 'human', 1: 'human' } }));
    turnOf(m, 1, true);
    const at = (v: View): CameraPose => { scene.cut(); scene.from(v); scene.update(see(m), 1 / FPS); return scene.camera(see(m), 1 / FPS); };
    const own = at({ ...SOLO, slot: 1 });
    expect(at(ALL)).toEqual(own);
    expect(at(SOLO)).not.toEqual(own);
  });
  it('keeps what one aims at in the picture, also when that is far to the side', () => {
    const m = new KelerengMatch(setup());
    turnOf(m, 0);
    const g = m.game;
    Object.assign(g.shooters[0]!, { x: 0.9, z: -0.4, gone: false });
    const scene = createKelerengScene();
    scene.from(SOLO);
    for (const aim of [0, 0.6, 1.4, 2.4, -2.6, -1]) {
      (m as unknown as { aim: number }).aim = aim;
      for (let i = 0; i < 240; i++) { scene.update(see(m), 1 / FPS); scene.camera(see(m), 1 / FPS); }
      const c = scene.camera(see(m), 1 / FPS);
      expect(inIt(c, new Vector3(0.9 + Math.sin(aim) * 1.3, 0, -0.4 - Math.cos(aim) * 1.3)), String(aim)).toBe(true);
    }
  });
  it('the arm goes on from where it was drawn back to, and comes to rest', () => {
    for (const k of [0.35, 0.7, 1]) for (const n of ['rx', 'ry', 'rz', 'hy', 'Rh'] as const) {
      expect(toss(k, -TIMES.let)[n]!, n).toBeCloseTo(drawn(k)[n]!, 6);
      let was = toss(k, -TIMES.let)[n]!;
      for (let u = -TIMES.let; u < TOSS_FOR; u += 1 / 120) { const now = toss(k, u)[n]!; expect(Math.abs(now - was), `${n} ${u}`).toBeLessThan(0.14); was = now; }
    }
  });
});

describe('what is said', () => {
  beforeEach(page);
  afterEach(() => { saveLang('en'); vi.unstubAllGlobals(); });
  const all = (b: ReturnType<typeof createKelerengBoard>, name: string): Box[] => (b.root as unknown as Box).all(name);
  const base = (): KelerengView => { const m = new KelerengMatch(setup()); turnOf(m, 0); return see(m); };
  const about = (is: News['is'], by: number, whose: number | null = null, n = 4): KelerengView => ({ ...base(), news: { no: 1, is, by, whose, n } });
  it('is "you" only for whoever sits here alone', () => {
    expect(newsOf(about('steal', 0, 1), names, 0)).toMatchObject({ say: { key: 'klSteal' }, good: true });
    expect(newsOf(about('steal', 1, 0), names, 0)).toMatchObject({ say: { key: 'klStolen' }, good: false });
    for (const seat of [null, 3]) expect(newsOf(about('steal', 1, 0), names, seat)).toMatchObject({ say: { key: 'klStealBy', parts: { name: 'Ben', name2: 'Ann', n: 4 } } });
    expect(tipOf({ ...base(), turn: 1, people: [true, true, false, false] }, names, 0)).toMatchObject({ key: 'klTipWait', parts: { name: 'Ben' } });
  });
  it('is there for everything that can happen, in both languages', () => {
    for (const lang of ['en', 'id'] as const) {
      saveLang(lang);
      const b = createKelerengBoard();
      for (const view of [SOLO, ALL]) {
        b.from!(view);
        for (const is of ['first', 'again', 'row', 'head', 'rest', 'steal', 'out', 'safe', 'hunt', 'round', 'missed'] as const) for (const by of [0, 1]) {
          b.update(about(is, by, 1 - by), names);
          const text = all(b, 'stage-news')[0]!.textContent;
          expect(text, `${is} ${by}`).not.toMatch(/[{}]/);
          expect(text.length).toBeGreaterThan(3);
        }
      }
    }
  });
  it('shows who has yet to pick three signs, and nothing of what the others took', () => {
    const b = createKelerengBoard();
    const m = new KelerengMatch(setup({ controllers: { 0: 'human', 1: 'human' } }));
    until(m, (v) => v.since > 0.7);
    b.update(see(m), names);
    expect(all(b, 'stage-offer')).toHaveLength(2);
    m.input(0, { kind: 'choose', what: 'card:1' });
    m.step(1 / 60);
    b.update(see(m), names);
    expect(all(b, 'stage-offer')).toHaveLength(1);
    expect(all(b, 'stage-pick').filter((x) => x.className.includes(' on'))).toEqual([]);
  });
});

it('a good hand wins more often than a careless one', () => {
  const won = (off: number): number => Array.from({ length: 24 }, (_, i) => play(setup({ seed: i + 1 }), off).m.view.winners!.includes(0)).filter(Boolean).length;
  expect(won(0.05)).toBeGreaterThan(won(0.4) + 4);
}, 60_000);

it('never says the word that the user did not want', () => {
  const at = new URL('../../../src/games/kelereng/', import.meta.url);
  const files = readdirSync(at, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(new URL(f, at), 'utf8'));
  files.push(readFileSync(new URL('../../../src/core/words.ts', import.meta.url), 'utf8'));
  expect(files.join('\n')).not.toMatch(/muntah/i);
  expect(GAMES.some((g) => g.id === 'kelereng')).toBe(true);
});
