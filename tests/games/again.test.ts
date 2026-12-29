import { PerspectiveCamera, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FULL_VIEW, turnPose, type View } from '../../src/core/follow.ts';
import type { Game, GameConfig, GameEvent, GameView } from '../../src/core/game.ts';
import { Playback } from '../../src/core/online/playback.ts';
import { pack, unpack } from '../../src/core/online/wire.ts';
import { lowAt, lowPose } from '../../src/core/render/again.ts';
import type { CourtPlayer } from '../../src/core/render/person/courtPlayer.ts';
import { GameRenderer } from '../../src/core/render/scene.ts';
import { REPLAY, type ReplayView } from '../../src/core/replay.ts';
import { v3, type Vec3 } from '../../src/core/vec.ts';
import { badminton } from '../../src/games/badminton/index.ts';
import { tennis } from '../../src/games/tennis/index.ts';

/** A graphics card that only remembers from where it was to draw. */
const card = vi.hoisted(() => ({ drawn: [] as { x: number; w: number }[], at: { x: 0, w: 0 } }));
vi.mock('three', async (load) => ({
  ...(await load<typeof import('three')>()),
  WebGLRenderer: class {
    getContext(): unknown { return { getExtension: () => null, getParameter: () => 'a graphics card' }; }
    shadowMap = {};
    setPixelRatio(): void {}
    setSize(): void {}
    setViewport(x: number, _y: number, w: number): void { card.at = { x, w }; }
    setScissor(): void {}
    setScissorTest(): void {}
    compile(): void {}
    render(): void { card.drawn.push(card.at); }
  },
  PMREMGenerator: class { fromScene(): unknown { return null; } dispose(): void {} },
}));

const STEP = 1 / 60;
const canvas = { clientWidth: 1600, clientHeight: 900, addEventListener() {} } as unknown as HTMLCanvasElement;
const HALVES: readonly View[] = [{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }];
const picture = (game: Game, views: readonly View[] = FULL_VIEW): GameRenderer => {
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  const r = new GameRenderer(canvas);
  r.setGame(game.createScene());
  r.setViews(views);
  return r;
};
interface Frame { view: GameView; events: GameEvent[] }

/** A match with a person whose swings come `late`, frame by frame, up to the end of its `n`th replay. */
function match(game: Game, n: number, over: Partial<GameConfig> = {}, late = 0.07): Frame[] {
  const m = game.createMatch({ mode: 'singles', length: game.lengths.at(-1)!.value, controllers: { 0: 'human', 2: 'ai' }, difficulty: 'easy', seed: 9, ...over });
  const frames: Frame[] = [];
  let [seen, was] = [0, false];
  for (let t = 0; t < 900 && m.view.winner === null; t += STEP) {
    const { contact: c, serveWaitSlot, replay } = m.view;
    if (serveWaitSlot === 0) m.input(0, game.serve === 'toss' ? { kind: 'serveReady', ageSec: 0 } : { kind: 'swing', ageSec: 0, power: 0.7, side: 'auto' });
    if (c?.slot === 0 && !c.swung && c.inSec <= -late) m.input(0, { kind: 'swing', ageSec: -c.inSec, power: 1, side: 'auto' });
    const events = m.step(STEP);
    frames.push({ view: m.view, events });
    if (was && !replay && ++seen === n) break;
    was = !!replay;
  }
  return frames;
}
/** As the page does it: first the picture, then what happened. */
const show = (r: GameRenderer, { view, events }: Frame): readonly GameEvent[] => {
  const again = r.render(view, STEP, []);
  for (const e of events) r.onEvent(e);
  return again;
};
const figures = (r: GameRenderer): CourtPlayer[] => (r as unknown as { players: CourtPlayer[] }).players;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe.each([['badminton', badminton], ['tennis', tennis]] as const)('a replay of %s', (_id, game) => {
  let frames: Frame[];
  beforeAll(() => { frames = match(game, 1); });

  it('has the hit and the landing again, once each and in time, with the racket on the ball', () => {
    const r = picture(game);
    let [nearest, hits, lands] = [Infinity, 0, 0];
    for (const f of frames) {
      const again = show(r, f);
      const { replay } = f.view;
      expect(r.replaying).toBe(!!replay);
      if (!replay) { expect(again).toEqual([]); continue; }
      const edge = figures(r)[replay.hit.slot]!.edge();
      if (edge) nearest = Math.min(nearest, edge[0].clone().lerp(edge[1], 0.5).distanceTo(replay.hit.pos as Vector3));
      for (const e of again) {
        if (e.type === 'fx' && replay.clock < replay.hit.clock) continue; // in tennis the ball may bounce before the hit
        const at = e.type === 'hit' ? replay.hit : replay.down;
        if (e.type === 'hit') hits++;
        else if (e.type === 'fx' && (e.name === 'bounce' || e.name === 'floor')) lands++;
        else continue;
        expect(replay.clock - at.clock).toBeGreaterThanOrEqual(0);
        expect(replay.clock - at.clock).toBeLessThan(STEP);
        expect(apart(e.pos!, at.pos)).toBeLessThan(0.05);
      }
    }
    expect([hits, lands]).toEqual([1, 1]);
    expect(nearest).toBeLessThan(0.16);
  });

  it('is one picture over the whole screen, and after it there are two again', () => {
    const r = picture(game, HALVES);
    for (const f of frames) {
      card.drawn = [];
      show(r, f);
      expect(card.drawn).toEqual(f.view.replay ? [{ x: 0, w: 1600 }] : [{ x: 0, w: 800 }, { x: 800, w: 800 }]);
    }
    expect(frames.at(-1)!.view.replay).toBeNull();
  });

  it('is dropped when another match begins in the middle of it', () => {
    const r = picture(game);
    const middle = frames.findIndex((f) => f.view.replay) + 30;
    for (const f of frames.slice(0, middle)) show(r, f);
    expect(r.replaying).toBe(true);
    r.setViews(FULL_VIEW);
    expect(r.replaying).toBe(false);
    for (const f of frames.slice(0, 200)) { show(r, f); expect(r.replaying).toBe(false); }
  });

  it('is shown at another screen from what it has seen, and one that came too late shows the court', () => {
    const from = frames.findIndex((f) => f.view.replay);
    const watched = (start: number): { again: number; hits: number } => {
      const r = picture(game);
      const p = new Playback();
      let [again, hits] = [0, 0];
      frames.forEach(({ view, events }, i) => {
        const now = i * STEP * 1000;
        if (i >= start) {
          if (events.length) p.events(now, unpack<GameEvent[]>(pack(events))!);
          if (i % 2 === 0) p.moment(now, unpack<GameView>(pack(view))!, now);
        }
        const f = p.frame(now, game.blend);
        if (!f.view) return;
        hits += show(r, { view: f.view, events: f.events }).filter((e) => e.type === 'hit').length;
        if (r.replaying) again++;
      });
      return { again, hits };
    };
    const all = watched(0);
    expect(all.again * STEP).toBeGreaterThan(1.8);
    expect(all.hits).toBe(1);
    expect(watched(from - 30)).toEqual({ again: 0, hits: 0 });
  });
});

describe.each([['badminton', badminton], ['tennis', tennis]] as const)('the camera of a replay of %s', (_id, game) => {
  it('has whoever hit it in the picture at the hit, and the ball from there to the landing', () => {
    const low = game.createScene();
    if (!('cameras' in low)) throw new Error('no court');
    const cam = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
    const inside = (p: Vec3, y = p.y): boolean => {
      const { x, y: up, z } = new Vector3(p.x, y, p.z).project(cam);
      return Math.abs(x) < 1 && Math.abs(up) < 1 && z < 1;
    };
    let n = 0;
    for (const over of [{ seed: 1 }, { seed: 2, difficulty: 'normal' }, { seed: 3, mode: 'doubles', controllers: { 0: 'human', 1: 'ai', 2: 'ai', 3: 'ai' } }] as Partial<GameConfig>[]) {
      for (const { view } of match(game, 5, over)) {
        const r: ReplayView | null | undefined = view.replay;
        if (!r) continue;
        n++;
        const others = view.players.filter((p) => p.team !== (r.hit.slot < 2 ? 0 : 1)).map((p) => p.pos);
        const at = lowAt(r, low.cameras.low, view.players.filter((p) => p.slot !== r.hit.slot).map((p) => p.pos), others);
        const k = Math.min(1, Math.max(0, (r.clock - r.hit.clock) / (r.down.clock - r.hit.clock)));
        const { hit, down } = { hit: r.hit.pos, down: r.down.pos };
        const ball = { x: hit.x + (down.x - hit.x) * k, y: hit.y + (down.y - hit.y) * k, z: hit.z + (down.z - hit.z) * k };
        for (const still of [false, true]) {
          const { pos, look, fov } = turnPose(lowPose(r, at, ball, low.cameras.low, still), at.side);
          expect([pos.x, pos.y, pos.z, look.x, look.y, look.z, fov].every(Number.isFinite)).toBe(true);
          cam.position.set(pos.x, pos.y, pos.z);
          cam.fov = fov;
          cam.updateProjectionMatrix();
          cam.lookAt(look.x, look.y, look.z);
          cam.updateMatrixWorld();
          if (still || r.clock <= r.hit.clock) expect([inside(hit), inside(hit, 0.05)]).toEqual([true, true]);
          if (still || r.clock >= r.down.clock) expect(inside(down)).toBe(true);
          if (!still) expect(inside(ball)).toBe(true);
        }
      }
    }
    expect(n * STEP).toBeGreaterThan(8 * 2);
    expect(REPLAY.before).toBe(0.5);
  });
});

describe('a replay that was not seen from its start', () => {
  it('has everyone where they were first seen until then, and no jump after it', () => {
    const r = picture(badminton);
    const again = (): { reel: { start: number; at(t: number): GameView } } | null => (r as unknown as { again: never }).again;
    const all = match(badminton, 1);
    const first = all.findIndex(({ view }) => view.replay);
    const { hit } = all[first]!.view.replay!;
    let held = 0;
    for (const [i, f] of all.entries()) {
      if (i < first && f.view.clock! < hit.clock - 0.25) continue;
      show(r, f);
      const { replay } = f.view;
      const reel = again()?.reel;
      if (!replay || !reel) continue;
      if (replay.clock >= reel.start) break;
      held++;
      for (const p of reel.at(reel.start).players) {
        const { x, z } = (figures(r)[p.slot] as unknown as { stride: { root: Vec3 } }).stride.root;
        expect(Math.hypot(x - p.pos.x, z - p.pos.z)).toBeLessThan(0.5);
      }
    }
    expect(held).toBeGreaterThan(5);
  });
});

describe('the side of the court a replay is seen from', () => {
  const cam = { x: 4.6, back: 2.6 };
  // Hit by the far side from the middle, and it lands in the middle in front: the camera is at z = 6.6.
  const r: ReplayView = { clock: 0, hit: { slot: 2, clock: 1, pos: v3(0, 2.5, -4) }, down: { clock: 1.7, pos: v3(0, 0, 4) } };
  /** On the line from the camera on that side to whoever hit it, `k` of the way. */
  const between = (aside: number, k: number): Vec3 => v3(aside * cam.x * (1 - k), 0, 6.6 - 10.6 * k);

  it('is the one where nobody hides whoever hit it', () => {
    for (const k of [0.2, 0.5, 0.8]) {
      expect(lowAt(r, cam, [between(1, k)], []).aside).toBe(-1);
      expect(lowAt(r, cam, [between(-1, k)], []).aside).toBe(1);
    }
  });

  it('is the one where nobody hides the landing', () => {
    expect(lowAt(r, cam, [], [v3(1.2, 0, 4.7)]).aside).toBe(-1);
    expect(lowAt(r, cam, [], [v3(-1.2, 0, 4.7)]).aside).toBe(1);
  });

  it('is the same picture for the other side of the net', () => {
    const turned = (p: Vec3): Vec3 => v3(-p.x, p.y, -p.z);
    const back: ReplayView = { ...r, hit: { ...r.hit, slot: 0, pos: turned(r.hit.pos) }, down: { ...r.down, pos: turned(r.down.pos) } };
    expect(lowAt(back, cam, [turned(between(1, 0.5))], [])).toEqual({ side: 1, aside: -1 });
  });
});
