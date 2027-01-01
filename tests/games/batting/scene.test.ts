import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../../src/core/follow.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import { saveLang } from '../../../src/core/lang.ts';
import { createBattingBoard, newsOf, tipOf } from '../../../src/games/batting/board.ts';
import { BattingMatch, type BattingView, type News } from '../../../src/games/batting/match.ts';
import { createBattingScene } from '../../../src/games/batting/render/scene.ts';
import { B } from '../../../src/games/batting/rules.ts';
import { Box, page } from '../shell/page.ts';
import { choose, FPS, run, see, setup, TWO, until } from './play.ts';

const SOLO: View = { side: 0, camera: 'solo' };
const ALL: View = { side: 0, camera: 'broadcast' };
const names = new Map([[0, 'Ann'], [2, 'Cid']]);
function onPicture(c: CameraPose, at: Vector3): boolean {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  const p = at.clone().project(cam);
  return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
}

describe('the scene', () => {
  it.each([['innings', false], ['ten pitches', true]] as const)('draws a whole match of %s, the ball in the picture, and every number in it is one', (_, special) => {
    const scene = createBattingScene();
    scene.from(SOLO);
    const m = new BattingMatch(setup({ controllers: {}, seed: 6, length: 1, ...(special ? { special } : {}) }));
    const ball = (scene as unknown as { ball: { position: Vector3; visible: boolean } }).ball;
    let [seen, lost] = [0, 0];
    for (let t = 0; t < 400 && !(m.view.winner !== null && see(m).since > 3); t += 1 / 30) {
      for (const e of m.step(1 / 30)) { scene.onEvent(e); scene.sound(e); }
      scene.update(see(m), 1 / 30);
      const c = scene.camera(see(m), 1 / 30);
      if (!Number.isFinite(c.pos.x + c.pos.y + c.pos.z + ball.position.x + ball.position.y + ball.position.z)) throw new Error(JSON.stringify([t, c, ball.position]));
      if (ball.visible && ['pitch', 'play'].includes(see(m).phase)) { seen++; if (!onPicture(c, ball.position)) lost++; }
    }
    expect(m.view.winner).not.toBe(null);
    expect(seen).toBeGreaterThan(100);
    expect(lost / seen).toBeLessThan(0.12);
    scene.root.traverse((q) => { q.updateWorldMatrix(true, false); if (!q.matrixWorld.elements.every(Number.isFinite)) throw new Error(`${q.type} ${q.name}`); });
  }, 60_000);
  it('the ball goes on from the hand that throws it, over the bat that meets it, without a jump', () => {
    const scene = createBattingScene();
    const m = new BattingMatch(setup({ controllers: {}, seed: 3, length: 1 }));
    const { ball } = scene as unknown as { ball: { position: Vector3; visible: boolean } };
    let was: { at: Vector3; phase: string } | null = null;
    let worst = 0;
    for (let i = 0; i < 60 * 90 && m.view.winner === null; i++) {
      for (const e of m.step(1 / FPS)) scene.onEvent(e);
      scene.update(see(m), 1 / FPS);
      const { phase } = see(m);
      if (was && ball.visible && ['wind', 'pitch', 'play'].includes(phase) && was.phase !== 'gone' && !(phase === 'wind')) worst = Math.max(worst, ball.position.distanceTo(was.at));
      was = ball.visible ? { at: ball.position.clone(), phase } : null;
    }
    expect(worst).toBeLessThan(0.75); // the quickest goes half a metre from one picture to the next
  }, 60_000);
  it('shows a ring to whoever bats or pitches, and none for the computer', () => {
    const scene = createBattingScene();
    const rings = (): boolean[] => { const { swings, throws } = scene as unknown as Record<'swings' | 'throws', { group: { visible: boolean } }>; return [throws.group.visible, swings.group.visible]; };
    const m = new BattingMatch(setup());
    run(m, 0.3);
    m.input(0, choose('fast'));
    run(m, 0.3);
    scene.update(see(m), 1 / FPS);
    expect(rings()).toEqual([true, false]);
    until(m, (v) => v.phase === 'pitch');
    scene.update(see(m), 1 / FPS);
    expect(rings()).toEqual([false, false]);
    const two = new BattingMatch(setup(TWO));
    run(two, 0.3);
    two.input(0, choose('fast'));
    until(two, (v) => v.phase === 'pitch');
    scene.update(see(two), 1 / FPS);
    expect(rings()).toEqual([false, true]);
  });
});

describe('what is said', () => {
  beforeEach(page);
  afterEach(() => { saveLang('en'); vi.unstubAllGlobals(); });
  const base = (o: object = {}): BattingView => { const m = new BattingMatch(setup(o)); run(m, 0.2); return see(m); };
  const about = (is: News['is'], side: 0 | 1, o: object = {}): BattingView => ({ ...base(o), half: side, phase: 'wind', news: { no: 1, is, side, n: 1 } });
  it('is "you" only for whoever sits here alone', () => {
    expect(newsOf(about('struck', 1), names, 0)).toMatchObject({ say: { key: 'btStruckBy' }, good: true });
    expect(newsOf(about('struck', 0), names, 0)).toMatchObject({ say: { key: 'btStruck' }, good: false });
    expect(newsOf(about('hit', 1), names, null)).toMatchObject({ say: { key: 'btHitBy', parts: { name: 'Cid' } }, good: null });
    expect(newsOf(about('threwWell', 1), names, 2)).toBe(null); // that is for whoever pitched
  });
  it('tells whoever bats and whoever pitches what to do, and never what was chosen', () => {
    const p = base(TWO);
    expect([tipOf(p, names, 0), tipOf(p, names, 2)]).toMatchObject(['btTipPick', { key: 'btTipWait', parts: { name2: 'Ann' } }]);
    expect(tipOf(p, names, null)).toMatchObject({ key: 'btTipPicks', parts: { name: 'Cid', name2: 'Ann' } });
  });
  it('shows the cards only to somebody alone: whoever bats here must not see them', () => {
    const b = createBattingBoard();
    b.update(base(), names);
    expect((b.root as unknown as Box).all('stage-pick')).toHaveLength(4);
    b.update(base(TWO), names);
    expect((b.root as unknown as Box).all('stage-pick')).toHaveLength(0);
  });
  it('is there for everything that can happen, in both languages, and the count beside it', () => {
    for (const lang of ['en', 'id'] as const) {
      saveLang(lang);
      const b = createBattingBoard();
      for (const view of [SOLO, ALL]) {
        b.from!(view);
        for (const is of ['perfect', 'miss', 'looked', 'strike', 'ball', 'walk', 'struck', 'foul', 'caught', 'out', 'hit', 'home', 'dropped', 'two', 'take', 'fooled', 'let', 'far', 'short', 'turn', 'last', 'extra', 'most', 'threw'] as const) for (const side of [0, 1] as const) {
          b.update({ ...about(is, side), strikes: 2, balls: 1, outs: 1 }, names);
          const news = (b.root as unknown as Box).all('stage-news')[0]!;
          if ((is === 'threw' && side === 0) || (is === 'perfect' && side === 1)) continue; // not for whoever sits here
          expect(news.textContent, `${is} ${side}`).not.toMatch(/[{}]|undefined/);
          expect(news.textContent.length).toBeGreaterThan(3);
        }
      }
      expect((b.root as unknown as Box).all('lit')).toHaveLength(4);
      b.update({ ...base(), contest: true }, names);
      expect((b.root as unknown as Box).all('batting-count')[0]!.hidden).toBe(true);
    }
    expect(B.outs).toBe(3);
  });
});
