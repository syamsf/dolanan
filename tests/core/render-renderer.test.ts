import { ACESFilmicToneMapping, DirectionalLight, Group, NeutralToneMapping, PMREMGenerator, Vector3, WebGLCubeRenderTarget, type PerspectiveCamera } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameScene, GameView, OwnScene } from '../../src/core/game.ts';
import { GameRenderer } from '../../src/core/render/scene.ts';
import { ArcheryMatch } from '../../src/games/archery/match.ts';
import { createArcheryScene } from '../../src/games/archery/render/scene.ts';
import { tennis } from '../../src/games/tennis/index.ts';

/** A graphics card that only remembers what it was asked. */
const card = vi.hoisted(() => ({ name: 'ANGLE (Intel, UHD Graphics)', ratio: 0, drawn: [] as { environment: unknown; turned: number; tone: number; exposure: number; near: number; up: number[] }[] }));
vi.mock('three', async (load) => ({
  ...(await load<typeof import('three')>()),
  WebGLRenderer: class {
    shadowMap = {};
    toneMapping = 0;
    toneMappingExposure = 1;
    getContext(): unknown { return { RENDERER: 1, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 2 }), getParameter: (n: number) => (n === 2 ? card.name : 'WebKit WebGL') }; }
    setPixelRatio(r: number): void { card.ratio = r; }
    getPixelRatio(): number { return card.ratio; }
    setSize(): void {}
    setViewport(): void {}
    setScissor(): void {}
    setScissorTest(): void {}
    compile(): void {}
    render(scene: { environment: unknown; environmentRotation: { y: number } }, camera: PerspectiveCamera): void {
      card.drawn.push({ environment: scene.environment, turned: scene.environmentRotation.y, tone: this.toneMapping, exposure: this.toneMappingExposure, near: camera.near, up: camera.matrixWorld.elements.slice(4, 7) });
    }
  },
  PMREMGenerator: class { fromScene(): unknown { return null; } dispose(): void {} },
}));

const own = new ArcheryMatch({ mode: 'singles', length: 3, controllers: {}, difficulty: 'normal', seed: 1 }).view;
const court = tennis.createMatch({ mode: 'singles', length: 3, controllers: {}, difficulty: 'normal', seed: 1 }).view;

let now = 0;
let made: { dispose: ReturnType<typeof vi.fn> }[] = [];
const heard = new Map<string, () => void>();
const canvas = { clientWidth: 1920, clientHeight: 1080, addEventListener: (n: string, f: () => void) => heard.set(n, f) } as unknown as HTMLCanvasElement;
/** Pictures that take `ms` each. */
const show = (r: GameRenderer, view: GameView, sec: number, ms: () => number): void => {
  for (const end = now + sec * 1000; now < end;) { now += ms(); r.render(view, ms() / 1000, []); }
};
const start = (scene: GameScene): GameRenderer => { const r = new GameRenderer(canvas); r.setGame(scene); return r; };

beforeEach(() => {
  now = 1000;
  made = [];
  card.drawn = [];
  heard.clear();
  vi.stubGlobal('window', { devicePixelRatio: 2 });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(PMREMGenerator.prototype, 'fromScene').mockImplementation(() => {
    const t = new WebGLCubeRenderTarget(1);
    made.push({ dispose: vi.spyOn(t, 'dispose') as never });
    return t as never;
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('a sport that is picked', () => {
  const scenes: [string, () => GameScene][] = [['tennis', () => tennis.createScene()], ['archery', createArcheryScene]];
  it.each(scenes)('has everything of it drawn once, also what is hidden, and then hides that again: %s', (_id, create) => {
    const scene = create();
    const looks = (): string[] => { const all: string[] = []; scene.root.traverse((o) => all.push(`${o.visible} ${o.frustumCulled}`)); return all; };
    const before = looks();
    const drawn = vi.fn();
    const r = new GameRenderer(canvas);
    vi.spyOn(r['renderer'], 'render').mockImplementation((s) => { let hidden = 0; s.traverse((o) => { if (!o.visible) hidden++; }); drawn(hidden); });
    r.setGame(scene);
    expect(before.some((l) => l.startsWith('false'))).toBe(true);
    expect(drawn.mock.calls).toEqual([[0]]);
    expect(looks()).toEqual(before);
  });
});

describe('a slow computer', () => {
  it('gets fewer pixels in archery, and all of them again in the next sport', () => {
    const r = start(createArcheryScene());
    show(r, own, 20, () => 9 * card.ratio ** 2);
    expect(card.ratio).toBe(1.5);
    r.setGame(createArcheryScene());
    expect(card.ratio).toBe(2);
  });

  it('gets them back when it does not help', () => {
    const r = start(createArcheryScene());
    show(r, own, 7, () => 33.3);
    expect(card.ratio).toBeLessThan(2);
    show(r, own, 20, () => 33.3);
    expect(card.ratio).toBe(2);
  });

  it('gets fewer in tennis too, and as many as the page has when it is made smaller', () => {
    const r = start(tennis.createScene());
    show(r, court, 20, () => 9 * card.ratio ** 2);
    expect(card.ratio).toBe(1.5);
    vi.stubGlobal('window', { devicePixelRatio: 0.8 });
    r.resize();
    expect(card.ratio).toBe(0.8);
  });

  it('gets fewer pixels than an ordinary screen has, and at last no shadows; the next sport has them again', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const scene = tennis.createScene();
    const suns: DirectionalLight[] = [];
    scene.root.traverse((o) => { if (o instanceof DirectionalLight && o.castShadow) suns.push(o); });
    expect(suns.length).toBeGreaterThan(0);
    const shadows = (): unknown[] => suns.map((l) => [l.castShadow, l.shadow.intensity, l.shadow.autoUpdate]);
    const r = start(scene);
    expect(r.simpler).toBe(false);
    show(r, court, 40, () => 60 * card.ratio + (suns[0]!.shadow.autoUpdate ? 25 : 0));
    expect(card.ratio).toBe(0.5);
    expect(shadows(), 'the light casts them still, or all materials would be made anew').toEqual(suns.map(() => [true, 0, false]));
    expect(r.simpler).toBe(true);
    const next = createArcheryScene();
    r.setGame(next);
    expect([card.ratio, r.simpler]).toEqual([1, false]);
    next.root.traverse((o) => { if (o instanceof DirectionalLight && o.castShadow) expect([o.shadow.intensity, o.shadow.autoUpdate]).toEqual([1, true]); });
  });

  it('gets the shadows back too when nothing helps, and says nothing of it', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    const r = start(tennis.createScene());
    show(r, court, 60, () => 33.3);
    expect([card.ratio, r.simpler]).toEqual([1, false]);
  });

  it('knows whether it has a graphics card', () => {
    expect(new GameRenderer(canvas).withoutCard).toBe(false);
    card.name = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)';
    expect(new GameRenderer(canvas).withoutCard).toBe(true);
    card.name = '';
  });
});

describe('the light from the sky', () => {
  const light = (r: GameRenderer, view: GameView): unknown => { r.render(view, 1 / 60, []); return card.drawn.at(-1)!.environment; };

  it('is made once for each sky, and is gone with the sport', () => {
    const r = start(createArcheryScene());
    expect(made).toHaveLength(4);
    expect(light(r, own)).not.toBeNull();
    show(r, own, 5, () => 16.7);
    expect(made).toHaveLength(4);
    r.setGame(tennis.createScene());
    for (const m of made.slice(0, 4)) expect(m.dispose).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(5);
    expect(light(r, court)).not.toBeNull();
    expect(made).toHaveLength(5);
    expect(made[4]!.dispose).not.toHaveBeenCalled();
  });

  it('comes from the same side as the sun, also in the picture of side 1, and stays so in the next sport', () => {
    const r = start(tennis.createScene());
    r.setViews([{ side: 0, camera: 'half' }, { side: 1, camera: 'half' }]);
    r.render(court, 1 / 60, []);
    expect(card.drawn.slice(-2).map((d) => d.turned)).toEqual([0, Math.PI]);
    r.setGame(createArcheryScene());
    r.render(own, 1 / 60, []);
    expect(card.drawn.at(-1)!.turned).toBe(0);
  });

  it('is made again when the graphics card has forgotten it', () => {
    const r = start(createArcheryScene());
    const before = light(r, own);
    heard.get('webglcontextrestored')!();
    expect(made).toHaveLength(8);
    const after = light(r, own);
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
  });
});

describe('a scene that is taken in another way', () => {
  const dark = (roll?: number): OwnScene => {
    const pose = { pos: { x: 0, y: 1, z: 2 }, look: { x: 0, y: 1, z: 0 }, fov: 50, ...(roll === undefined ? {} : { roll }) };
    return {
      root: new Group(), sky: { background: '#000000', fogNear: 1, fogFar: 9 }, film: { tone: 'aces', exposure: 1.2, near: 0.03 },
      update: () => {}, onEvent: () => {}, sound: () => null, cut: () => {}, camera: () => pose,
    };
  };
  const looks = (): object => { const { tone, exposure, near } = card.drawn.at(-1)!; return { tone, exposure, near }; };

  it('has its own tone and near from the very first picture, and the next sport has the usual ones again', () => {
    const [usual, other] = [{ tone: NeutralToneMapping, exposure: 1, near: 0.1 }, { tone: ACESFilmicToneMapping, exposure: 1.2, near: 0.03 }];
    const r = start(createArcheryScene());
    r.render(own, 1 / 60, []);
    expect(looks()).toEqual(usual);
    r.setGame(dark());
    expect(looks(), 'when it is made ready').toEqual(other);
    r.render(own, 1 / 60, []);
    expect(looks()).toEqual(other);
    r.setViews([{ side: 0, camera: 'broadcast' }]);
    r.render(own, 1 / 60, []);
    expect(looks()).toEqual(other);
    r.setGame(tennis.createScene());
    expect(looks()).toEqual(usual);
    r.render(court, 1 / 60, []);
    expect(looks()).toEqual(usual);
  });

  it('may lean to its right side, and stands upright without', () => {
    const r = start(dark(0.3));
    r.render(own, 1 / 60, []);
    expect(new Vector3(...card.drawn.at(-1)!.up).distanceTo(new Vector3(Math.sin(0.3), Math.cos(0.3), 0))).toBeLessThan(1e-6);
    r.setGame(dark());
    r.render(own, 1 / 60, []);
    expect(new Vector3(...card.drawn.at(-1)!.up).distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-6);
  });

  it('tells what was heard since the last picture, and other scenes nothing', () => {
    const scene = Object.assign(dark(), { noises: () => ['clack'] as const });
    const r = start(scene);
    expect(r.noises()).toEqual(['clack']);
    r.setGame(tennis.createScene());
    expect(r.noises()).toEqual([]);
  });
});
