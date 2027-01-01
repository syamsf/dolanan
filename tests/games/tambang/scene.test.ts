import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../../src/core/follow.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import { saveLang } from '../../../src/core/lang.ts';
import { createTambangBoard, newsOf, tipOf } from '../../../src/games/tambang/board.ts';
import { TambangMatch, type News, type TambangView } from '../../../src/games/tambang/match.ts';
import { createTambangScene } from '../../../src/games/tambang/render/scene.ts';
import { Box, page } from '../shell/page.ts';
import { FPS, PAIR, run, see, setup, until } from './play.ts';

const SOLO: View = { side: 0, camera: 'solo', slot: 0 };
const ALL: View = { side: 0, camera: 'broadcast' };
const names = new Map([[0, 'Ann'], [1, 'Ben'], [2, 'Cid'], [3, 'Dee']]);
function onPicture(c: CameraPose, at: Vector3): boolean {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  const p = at.clone().project(cam);
  return Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98;
}
type Scene = ReturnType<typeof createTambangScene>;
const people = (s: Scene): { slot: number; x: number; seen: boolean }[] => (s as unknown as { men: { mate: { slot: number; x: number; group: { visible: boolean } } }[] }).men.map(({ mate }) => ({ slot: mate.slot, x: mate.x, seen: mate.group.visible }));

describe('the scene', () => {
  it.each([['one against one', {}], ['two against two', { mode: 'doubles', controllers: {} }]] as const)('draws a whole match of %s, everybody in the picture, and every number in it is one', (_, o) => {
    const scene = createTambangScene();
    scene.from(SOLO);
    const m = new TambangMatch(setup({ controllers: {}, ...o, seed: 5, length: 1 }));
    const heard: string[] = [];
    let after = 0;
    for (let t = 0; t < 200 && after < 1.5; t += 1 / 30) {
      for (const e of m.step(1 / 30)) { scene.onEvent(e); if (scene.sound(e)) heard.push((e as { name: string }).name); }
      if (m.view.winner !== null) after += 1 / 30;
      scene.update(see(m), 1 / 30);
      const c = scene.camera(see(m), 1 / 30);
      if (!Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.look.x + c.look.z)) throw new Error(JSON.stringify([t, c]));
      if (see(m).phase === 'pull' && see(m).since > 1.5) for (const p of people(scene).filter((q) => q.seen)) if (!onPicture(c, new Vector3(p.x, 1, 0))) throw new Error(`${t}: ${p.slot} is out of the picture`);
    }
    expect(m.view.winner).not.toBe(null);
    expect(new Set(heard)).toEqual(expect.objectContaining(new Set(['go', 'load', 'heave', 'pull'])));
    scene.root.traverse((q) => { q.updateWorldMatrix(true, false); if (!q.matrixWorld.elements.every(Number.isFinite)) throw new Error(`${q.type} ${q.name}`); });
  }, 60_000);
  it('has one\u2019s own side on the left, at every screen', () => {
    const m = new TambangMatch(setup({ controllers: { 0: 'human', 2: 'human' } }));
    until(m, (v) => v.phase === 'pull');
    const scene = createTambangScene();
    const at = (v: View): number[] => { scene.from(v); scene.update(see(m), 1 / FPS); return people(scene).filter((p) => p.seen).map((p) => Math.sign(p.x)); };
    expect(at(SOLO)).toEqual([-1, 1]);
    expect(at({ side: 1, camera: 'solo', slot: 2 })).toEqual([1, -1]);
    expect(at(ALL)).toEqual([-1, 1]);
  });
  it('the hands stay on the rope, whatever they do', () => {
    const m = new TambangMatch(setup({ controllers: {}, seed: 3, mode: 'doubles' }));
    const scene = createTambangScene();
    scene.from(SOLO);
    const { men } = scene as unknown as { men: { mate: { palm(S: 'R' | 'L'): Vector3 } }[] };
    let worst = 0;
    for (let i = 0; i < 60 * 30 && see(m).won === null; i++) {
      for (const e of m.step(1 / FPS)) scene.onEvent(e);
      scene.update(see(m), 1 / FPS);
      if (i > 60) for (const { mate } of men) for (const S of ['R', 'L'] as const) worst = Math.max(worst, Math.abs(mate.palm(S).y - 0.95), Math.abs(mate.palm(S).z));
    }
    expect(worst).toBeLessThan(0.22);
  }, 60_000);
});

describe('what is said', () => {
  beforeEach(page);
  afterEach(() => { saveLang('en'); vi.unstubAllGlobals(); });
  const base = (o: object = {}): TambangView => { const m = new TambangMatch(setup(o)); until(m, (v) => v.phase === 'pull'); run(m, 0.3); return see(m); };
  const about = (is: News['is'], side: 0 | 1, o: object = {}): TambangView => ({ ...base(o), news: { no: 1, is, side, slot: side * 2 } });
  it('is "you" only for whoever sits here alone', () => {
    expect(newsOf(about('slip', 1), names, 0)).toMatchObject({ say: { key: 'ttSlip' }, good: true });
    expect(newsOf(about('slip', 0), names, 0)).toMatchObject({ say: { key: 'ttSlipMe' }, good: false });
    expect(newsOf(about('held', 1), names, 0)).toMatchObject({ say: { key: 'ttHeldThem' }, good: false });
    expect(newsOf(about('slip', 1), names, null)).toMatchObject({ say: { key: 'ttSlipBy', parts: { name: 'Cid' } }, good: null });
    expect(newsOf(about('slip', 1, PAIR), names, null)!.say).toMatchObject({ parts: { name: 'Blue team' } });
  });
  it('says what to do at each moment', () => {
    const p = base();
    const with_ = (does: TambangView['men'][number]['does'], o: Partial<TambangView> = {}): TambangView => ({ ...p, opens: [null, null], comes: [false, false], ...o, men: p.men.map((m) => (m.slot === 0 ? { ...m, does } : m)) });
    expect(tipOf(with_('hold'), 0)).toBe('ttTipStill');
    expect(tipOf(with_('hold', { comes: [false, true] }), 0)).toBe('ttTipCome');
    expect(tipOf(with_('brace', { comes: [false, true] }), 0)).toBe('ttTipBrace');
    expect(tipOf(with_('hold', { opens: [null, -0.2] }), 0)).toBe('ttTipNow');
    expect(tipOf(with_('slide'), 0)).toBe('ttTipSlide');
    expect(tipOf(with_('hold'), null)).toBe('ttTipAll');
  });
  it('is there for everything that can happen, in both languages, with one\u2019s own side first', () => {
    for (const lang of ['en', 'id'] as const) {
      saveLang(lang);
      const b = createTambangBoard();
      for (const view of [SOLO, ALL]) {
        b.from!(view);
        for (const is of ['go', 'held', 'slip', 'edge', 'won'] as const) for (const side of [0, 1] as const) {
          b.update(about(is, side), names);
          const text = (b.root as unknown as Box).all('stage-news')[0]!.textContent;
          expect(text, `${is} ${side}`).not.toMatch(/[{}]/);
          expect(text.length).toBeGreaterThan(3);
        }
      }
      b.from!({ side: 1, camera: 'solo', slot: 2 });
      b.update(base(), names);
      expect((b.root as unknown as Box).all('stage-row').map((r) => r.all('')[0]?.textContent ?? r.textContent).join()).toMatch(/Cid.*Ann/);
    }
  });
});
