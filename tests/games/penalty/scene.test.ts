import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../../src/core/follow.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import { saveLang } from '../../../src/core/lang.ts';
import { createPenaltyBoard, newsOf, tipOf } from '../../../src/games/penalty/board.ts';
import { PenaltyMatch, type News, type PenaltyView } from '../../../src/games/penalty/match.ts';
import { createPenaltyScene } from '../../../src/games/penalty/render/scene.ts';
import { KEEPER_Z, LINE, P } from '../../../src/games/penalty/rules.ts';
import { Box, page } from '../shell/page.ts';
import { FPS, kick, run, see, setup, until } from './play.ts';

const SOLO: View = { side: 0, camera: 'solo' };
const HALVES: readonly View[] = [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }];
const names = new Map([[0, 'Ann'], [2, 'Cid']]);
const TWO = { controllers: { 0: 'human', 2: 'human' } } as const;
function onPicture(c: CameraPose, at: Vector3, aspect: number): boolean {
  const cam = new PerspectiveCamera(c.fov, aspect, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  const p = at.clone().project(cam);
  return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
}
const CORNERS = [-P.post, P.post].flatMap((x) => [0, P.bar].map((y) => new Vector3(x, y, LINE)));

describe('the scene', () => {
  it('draws a whole match, and every number in it is one', () => {
    const scene = createPenaltyScene();
    const m = new PenaltyMatch(setup({ controllers: {}, seed: 2, length: 3 }));
    for (let t = 0; t < 300 && !(m.view.winner !== null && see(m).since > 4); t += 1 / 30) {
      for (const e of m.step(1 / 30)) { scene.onEvent(e); scene.sound(e); }
      scene.update(see(m), 1 / 30);
      const c = scene.camera(see(m), 1 / 30, SOLO);
      if (!Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.look.x + c.look.z)) throw new Error(JSON.stringify([t, c]));
    }
    expect(m.view.winner).not.toBe(null);
    scene.root.traverse((q) => { q.updateWorldMatrix(true, false); if (!q.matrixWorld.elements.every(Number.isFinite)) throw new Error(`${q.type} ${q.name}`); });
  }, 60_000);
  it('has the whole goal in it, for whoever shoots and whoever keeps, also in half a screen', () => {
    const scene = createPenaltyScene();
    const m = new PenaltyMatch(setup(TWO));
    run(m, 0.5);
    scene.update(see(m), 1 / FPS);
    for (const at of HALVES) { const c = scene.camera(see(m), 1 / FPS, at); for (const p of CORNERS) expect(onPicture(c, p, 8 / 9), `${at.side} ${p.x} ${p.y}`).toBe(true); }
    const solo = new PenaltyMatch(setup());
    run(solo, 0.5);
    expect(CORNERS.every((p) => onPicture(scene.camera(see(solo), 1 / FPS, SOLO), p, 16 / 9))).toBe(true);
    expect(onPicture(scene.camera(see(solo), 1 / FPS, SOLO), new Vector3(-1.55, 1, 3.9), 16 / 9)).toBe(true); // and the shooter, before they run
  });
  it('never hides the ball behind the keeper from whoever keeps', () => {
    const scene = createPenaltyScene();
    const m = new PenaltyMatch(setup(TWO));
    run(m, 0.5);
    scene.update(see(m), 1 / FPS);
    for (const camera of ['half', 'solo'] as const) {
      const { pos } = scene.camera(see(m), 1 / FPS, { side: 1, camera });
      for (const [y, z] of [[0.1, 0], [1.6, 2]] as const) { // the ball, and the face of whoever runs up
        const k = (KEEPER_Z - pos.z) / (z - pos.z);
        expect(pos.y + (y - pos.y) * k).toBeGreaterThan(2);
      }
    }
  });
  it('is behind the ball for whoever shoots and behind the goal for whoever keeps, and they change over', () => {
    const scene = createPenaltyScene();
    const m = new PenaltyMatch(setup(TWO));
    run(m, 0.5);
    const z = (): number[] => { scene.update(see(m), 1 / FPS); return HALVES.map((at) => scene.camera(see(m), 1 / FPS, at).pos.z); };
    const [a, b] = z() as [number, number];
    expect(a).toBeGreaterThan(0);
    expect(b).toBeLessThan(LINE);
    kick(m, 0, 0, 1, 0.3);
    until(m, (v) => v.who === 1);
    const [c, d] = z() as [number, number];
    expect(c).toBeLessThan(LINE);
    expect(d).toBeGreaterThan(0);
  });
  it('shows the ring only to the keeper, also when the other picture is drawn first', () => {
    const scene = createPenaltyScene();
    const m = new PenaltyMatch(setup(TWO));
    kick(m, 0, 1.5, 1, 0.2);
    run(m, 0.05);
    scene.update(see(m), 1 / FPS);
    const { ring } = scene as unknown as { ring: { group: { visible: boolean } } };
    expect(HALVES.map((at) => { scene.camera(see(m), 1 / FPS, at); return ring.group.visible; })).toEqual([false, true]);
  });
});

describe('what is said', () => {
  beforeEach(page);
  afterEach(() => { saveLang('en'); vi.unstubAllGlobals(); });
  const base = (): PenaltyView => { const m = new PenaltyMatch(setup()); kick(m, 0, 0, 1, 0.3); until(m, (v) => v.phase === 'after'); return see(m); };
  const about = (is: News['is'], side: 0 | 1): PenaltyView => ({ ...base(), news: { no: 1, is, side } });
  it('is "you" only for whoever sits here alone', () => {
    expect(newsOf(about('saved', 0), names, 0)).toMatchObject({ say: { key: 'pnSaved' }, good: false });
    expect(newsOf(about('saved', 1), names, 0)).toMatchObject({ say: { key: 'pnYouSave' }, good: true });
    expect(newsOf(about('goal', 1), names, 0)).toMatchObject({ say: { key: 'pnGoalBy', parts: { name: 'Cid' } }, good: false });
    expect(newsOf(about('saved', 1), names, null)).toMatchObject({ say: { key: 'pnSavedBy', parts: { name2: 'Ann' } }, good: null });
  });
  it('tells whoever shoots and whoever keeps what to do', () => {
    const m = new PenaltyMatch(setup(TWO));
    run(m, 0.5);
    expect([tipOf(see(m), names, 0), tipOf(see(m), names, 2)]).toEqual(['pnTipAim', 'pnTipKeep']);
    expect(tipOf({ ...see(m), keys: [0] }, names, 0)).toBe('pnTipAimKeys');
    expect(tipOf(see(m), names, null)).toMatchObject({ key: 'pnTipBy', parts: { name: 'Ann', name2: 'Cid' } });
    kick(m, 0, 1, 1, 0.3);
    expect([tipOf(see(m), names, 0), tipOf(see(m), names, 2)]).toEqual(['pnTipBend', 'pnTipDive']);
  });
  it('is there for everything that can happen, in both languages, with a lamp for each kick', () => {
    for (const lang of ['en', 'id'] as const) {
      saveLang(lang);
      const b = createPenaltyBoard();
      for (const view of [SOLO, HALVES[0]!]) {
        b.from!(view);
        for (const is of ['goal', 'rocket', 'corner', 'saved', 'tip', 'post', 'wide', 'over', 'early', 'bent', 'sudden'] as const) for (const side of [0, 1] as const) {
          b.update(about(is, side), names);
          const text = (b.root as unknown as Box).all('stage-news')[0]!.textContent;
          expect(text, `${is} ${side}`).not.toMatch(/[{}]/);
          expect(text.length).toBeGreaterThan(3);
        }
      }
      const lamps = (b.root as unknown as Box).all('stage-lamps');
      expect(lamps).toHaveLength(2);
    }
  });
});
