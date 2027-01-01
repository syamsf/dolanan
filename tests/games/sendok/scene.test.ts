import { PerspectiveCamera, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { View } from '../../../src/core/follow.ts';
import type { CameraPose } from '../../../src/core/game.ts';
import { saveLang } from '../../../src/core/lang.ts';
import { createSendokBoard, newsOf, tipOf } from '../../../src/games/sendok/board.ts';
import { SendokMatch, type News, type SendokView } from '../../../src/games/sendok/match.ts';
import { createSendokScene } from '../../../src/games/sendok/render/scene.ts';
import { Box, page } from '../shell/page.ts';
import { carries, FPS, HANDS, RELAY, see, setup, until } from './play.ts';

const SOLO: View = { side: 0, camera: 'solo', slot: 0 };
const ALL: View = { side: 0, camera: 'broadcast' };
const names = new Map([[0, 'Ann'], [1, 'Ben'], [2, 'Cid'], [3, 'Dee']]);
function onPicture(c: CameraPose, at: Vector3): boolean {
  const cam = new PerspectiveCamera(c.fov, 16 / 9, 0.1, 200);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.look.x, c.look.y, c.look.z);
  cam.updateMatrixWorld();
  const p = at.clone().project(cam);
  return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
}
type Scene = ReturnType<typeof createSendokScene>;
const people = (s: Scene): { slot: number; x: number; z: number }[] => (s as unknown as { men: { mate: { slot: number; x: number; z: number } }[] }).men.map(({ mate }) => mate);

describe('the scene', () => {
  it.each([['three heats', {}], ['the relay', RELAY]] as const)('draws a whole match of %s, one\u2019s own player in the picture, and every number in it is one', (_, o) => {
    const scene = createSendokScene();
    scene.from(SOLO);
    const m = new SendokMatch(setup({ ...o, seed: 5 }));
    const hand = carries(m, 0, HANDS.usual, 5);
    for (let t = 0; t < 300 && !(m.view.winner !== null && see(m).since > 3.5); t += 1 / FPS) {
      hand();
      for (const e of m.step(1 / FPS)) { scene.onEvent(e); scene.sound(e); }
      if (Math.round(t * FPS) % 2) continue;
      scene.update(see(m), 1 / 30);
      const v = see(m);
      const c = scene.camera(v, 1 / 30);
      if (!Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.look.x)) throw new Error(JSON.stringify([t, c]));
      const mine = v.men.filter((x) => x.hand === 0).find((x) => ['go', 'lost', 'home'].includes(x.does));
      if (v.phase === 'race' && v.since > 1.5 && mine && mine.t > 1 && !(v.first !== null)) { const p = people(scene)[mine.slot]!; if (!onPicture(c, new Vector3(p.x, 1.2, p.z))) throw new Error(`${t}: ${mine.slot} ${mine.does} is out of the picture`); }
    }
    expect(m.view.winner).toBe(0);
    scene.root.traverse((q) => { q.updateWorldMatrix(true, false); if (!q.matrixWorld.elements.every(Number.isFinite)) throw new Error(`${q.type} ${q.name}`); });
  }, 60_000);
  it('has whoever sits here on the right at every screen, and nobody twice in a lane', () => {
    for (const o of [{}, RELAY]) {
      const m = new SendokMatch(setup({ ...o, controllers: { 0: 'human', 1: 'human', 2: 'human', 3: 'human' } }));
      for (const slot of [0, 1, 2, 3]) {
        const scene = createSendokScene();
        scene.from({ ...SOLO, slot });
        scene.update(see(m), 1 / FPS);
        const xs = people(scene).map((p) => p.x);
        expect(xs[slot]).toBe(Math.max(...xs));
        expect(new Set(people(scene).map((p) => `${p.x.toFixed(2)} ${p.z.toFixed(1)}`)).size).toBe(4);
      }
    }
  });
  it('has all who play here in one picture, when there are several', () => {
    const m = new SendokMatch(setup({ controllers: { 0: 'human', 1: 'human', 2: 'human' }, seed: 8 }));
    const scene = createSendokScene();
    scene.from(ALL);
    const hands = [0, 1, 2].map((s) => carries(m, s, HANDS.usual, 8 + s));
    let [n, out] = [0, 0];
    until(m, (v) => v.phase === 'rest', () => {
      for (const h of hands) h();
      scene.update(see(m), 1 / FPS);
      const c = scene.camera(see(m), 1 / FPS);
      if (see(m).phase !== 'race') return;
      for (const slot of [0, 1, 2]) { const p = people(scene)[slot]!; n++; if (!onPicture(c, new Vector3(p.x, 1.3, p.z))) out++; }
    });
    expect(out / n).toBeLessThan(0.03);
  }, 60_000);
});

describe('what is said', () => {
  beforeEach(page);
  afterEach(() => { saveLang('en'); vi.unstubAllGlobals(); });
  const base = (o: object = {}): SendokView => { const m = new SendokMatch(setup(o)); until(m, (v) => v.phase === 'race'); return see(m); };
  const about = (is: News['is'], slot: number, o: object = {}): SendokView => ({ ...base(o), news: { no: 1, is, slot, n: 1 } });
  it('is "you" only for whoever sits here alone, and the troubles of others are theirs', () => {
    expect(newsOf(about('dropped', 0), names, 0)).toMatchObject({ say: { key: 'sdDropped' }, good: false });
    expect(newsOf(about('dropped', 2), names, 0)).toBe(null);
    expect(newsOf(about('dropped', 2), names, null)).toMatchObject({ say: { key: 'sdDroppedBy', parts: { name: 'Cid' } }, good: null });
    expect(newsOf(about('done', 2), names, 0)).toMatchObject({ say: { key: 'sdFirstBy', parts: { name: 'Cid' } }, good: false });
    expect(newsOf(about('done', 1, RELAY), names, 0)).toMatchObject({ say: 'sdFirst', good: true });
    const second = about('done', 1, RELAY);
    expect(newsOf({ ...second, news: { ...second.news!, n: 2 } }, names, 0)!.say).not.toBe('sdFirst');
  });
  it('says what to do at each moment', () => {
    const p = base();
    const with_ = (o: object, way: SendokView['way'] = 'plain'): SendokView => ({ ...p, way, men: p.men.map((m) => (m.slot === 0 ? { ...m, ...o } : m)) });
    expect(tipOf(p, 0)).toBe('sdTipWalk');
    expect(tipOf(with_({ mx: 0.85 }), 0)).toBe('sdTipEdge');
    expect(tipOf(with_({ z: 3 }, 'wild'), 0)).toBe('sdTipPlank');
    expect(tipOf(with_({ z: 8 }, 'wild'), 0)).toBe('sdTipGust');
    expect(tipOf(with_({ does: 'pass' }), 0)).toBe('sdTipPass');
    expect(tipOf({ ...p, phase: 'still' }, 0)).toBe('sdTipStill');
  });
  it('is there for everything that can happen, in both languages, with a spoon for everyone who plays here', () => {
    for (const lang of ['en', 'id'] as const) {
      saveLang(lang);
      const b = createSendokBoard();
      for (const [view, o, n] of [[SOLO, {}, 1], [ALL, { controllers: { 0: 'human', 1: 'human', 2: 'human' } }, 3]] as const) {
        b.from!(view);
        for (const is of ['go', 'dropped', 'again', 'bounce', 'close', 'pass', 'over', 'done', 'heat', 'final'] as const) {
          b.update(about(is, 0, o), names);
          const text = (b.root as unknown as Box).all('stage-news')[0]!.textContent;
          expect(text, is).not.toMatch(/[{}]|undefined/);
        }
        expect((b.root as unknown as Box).all('sendok-bowl')).toHaveLength(n);
      }
    }
  });
});
