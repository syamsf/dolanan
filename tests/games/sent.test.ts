import { beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig, GameEvent, GameRules, GameView } from '../../src/core/game.ts';
import { blendViews } from '../../src/core/online/blend.ts';
import { pack, unpack } from '../../src/core/online/wire.ts';
import { course } from '../../src/games/archery/course.ts';
import { archeryRules } from '../../src/games/archery/index.ts';
import { badmintonRules } from '../../src/games/badminton/index.ts';
import { bowlingRules } from '../../src/games/bowling/index.ts';
import { shellRules } from '../../src/games/shell/index.ts';
import { swordRules } from '../../src/games/sword/index.ts';
import type { SwordView } from '../../src/games/sword/match.ts';
import type { ArcheryView } from '../../src/games/archery/match.ts';
import { tennisRules } from '../../src/games/tennis/index.ts';

const GAMES: GameRules[] = [tennisRules, badmintonRules, bowlingRules, archeryRules, swordRules, shellRules];

/** A match of computers, a moment every 1/30 s. */
function moments(game: GameRules, sec: number): { views: GameView[]; events: GameEvent[] } {
  const cfg: GameConfig = { mode: 'doubles', length: game.lengths[0]?.value ?? game.defaultLength, controllers: {}, difficulty: 'hard', seed: 3 };
  const m = game.createMatch(cfg);
  const views = [m.view];
  const events: GameEvent[] = [];
  for (let t = 0; t < sec && m.view.winner === null; t += 1 / 30) {
    events.push(...m.step(1 / 60), ...m.step(1 / 60));
    views.push(m.view);
  }
  m.dispose?.();
  return { views, events };
}

/** Every number in `v`, by where it is. */
function numbers(v: unknown, at = '', out = new Map<string, number>()): Map<string, number> {
  if (typeof v === 'number') out.set(at, v);
  else if (v instanceof Map) for (const [k, x] of v) numbers(x, `${at}/${k}`, out);
  else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) numbers(x, `${at}/${k}`, out);
  return out;
}
/** Places, turns and times: what may be anything in between. */
const FLOWS = /^\/ball\/|\/(pos|turn|way|centre|aim|t|clock|wind|coming|inSec|swinging|stumble|throwing|pull|hit|k|along|trigger|age|over)(\/|$)/;

beforeAll(async () => { for (const g of GAMES) await g.load?.(); });

describe.each(GAMES)('a match of $id for another screen', (game) => {
  const sec = 60;
  let all: ReturnType<typeof moments>;
  beforeAll(() => { all = moments(game, sec); });

  it('comes back the same, in less than 4 KB a moment', () => {
    let most = 0;
    for (const v of all.views) {
      const sent = pack(v);
      most = Math.max(most, sent.length);
      const back = unpack<GameView>(sent);
      if (pack(back) !== sent) expect(back).toEqual(v); // quick first: there are thousands
    }
    expect(unpack(pack(all.views[40]))).toEqual(all.views[40]);
    expect(unpack(pack(all.views.at(-1)))).toEqual(all.views.at(-1));
    expect(most).toBeLessThan(4096);
    expect(unpack(pack(all.events))).toEqual(all.events);
  });

  it('is blended without making up a score, a turn or a pin', () => {
    for (let i = 1; i < all.views.length; i++) {
      const [a, b] = [all.views[i - 1]!, all.views[i]!];
      const got = blendViews(a, b, 0.4, b, game.blend);
      const was = numbers(a);
      for (const [at, n] of numbers(got)) {
        if (FLOWS.test(at)) expect(Number.isFinite(n)).toBe(true);
        else if (n !== was.get(at)) expect(`${at} ${n}`).toBe(`${at} ${was.get(at)}`);
      }
    }
  });
});

describe('someone with a sword at another screen', () => {
  it('sees their own sword as it is now, and the other one as it was', () => {
    const v = (x: number, o: object = {}): SwordView => {
      const f = (slot: number): object => ({ slot, human: true, live: true, fallen: false, pos: { x: 0, y: 0, z: x }, way: { x, y: 0, z: -1 }, fast: x, stab: false, ...o });
      return { phase: 'fight', round: 1, t: x, clock: x, help: null, fighters: [f(0), f(2)] } as never;
    };
    const seen = swordRules.blend(v(1), v(2), 0.5, v(5), [2]) as SwordView;
    expect(seen.fighters[0]).toMatchObject({ pos: { z: 1.5 }, way: { x: 1.5 }, fast: 1 });
    expect(seen.fighters[1]).toMatchObject({ pos: { z: 1.5 }, way: { x: 5 }, fast: 5 });
    // Not on the way into the water, nor for keys, nor for nobody.
    expect((swordRules.blend(v(1, { fallen: true }), v(2, { fallen: true }), 0.5, v(5), [2]) as SwordView).fighters[1].way.x).toBe(1.5);
    expect((swordRules.blend(v(1, { live: false }), v(2, { live: false }), 0.5, v(5, { live: false }), [2]) as SwordView).fighters[1].way.x).toBe(1.5);
    expect((swordRules.blend(v(1), v(2), 0.5, v(5)) as SwordView).fighters[1].way.x).toBe(1.5);
    // Between the last two moments it still moves smoothly.
    const last = v(4);
    expect((swordRules.blend(v(3), last, 0.5, last, [2]) as SwordView).fighters[1].way.x).toBe(3.5);
  });
});

it('sends less than 4 KB a moment also with four archers at the balloons, where every arrow lies in the grass after it', () => {
  let most = 0;
  for (let seed = 1; seed < 40; seed++) {
    if (course(seed, 2)[1]!.kind !== 'balloons') continue;
    const m = archeryRules.createMatch({ mode: 'doubles', length: 4, controllers: {}, difficulty: 'normal', seed });
    for (let t = 0; (m.view.scene as ArcheryView).target < 2; t += 1 / 10) {
      m.step(1 / 10);
      if ((m.view.scene as ArcheryView).lost.length > 7) most = Math.max(most, pack({ type: 'view', at: t, view: m.view }).length);
    }
  }
  expect(most).toBeGreaterThan(2000);
  expect(most).toBeLessThan(4096 * 0.95);
});

describe('an archer at another screen', () => {
  it('sees their own aim as it is now, and the rest as it was', () => {
    const v = (yaw: number, x: number, o: Partial<ArcheryView> = {}): ArcheryView => ({
      phase: 'aim', t: 1, clock: 1, slot: 0, slots: [0, 2], human: true, target: 0, arrow: 1, targetCount: 3, spec: {} as never, centre: { x, y: 1, z: -30 }, wind: 0, coming: 0, flew: null, golden: false, popped: [],
      aim: { yaw, pitch: 0 }, pull: 1, flying: null, kite: null, stuck: [], lost: [], scores: new Map(), result: null, winners: null, ...o,
    });
    const seen = (newest: ArcheryView) => archeryRules.blend(v(1, 0), v(2, 1), 0.5, newest) as ArcheryView;
    expect(seen(v(5, 4))).toMatchObject({ aim: { yaw: 5 }, centre: { x: 0.5 } });
    expect(seen(v(6, 4, { phase: 'fly', pull: null }))).toMatchObject({ aim: { yaw: 6 }, pull: 1 }); // until the arrow is seen to go
    expect(seen(v(9, 4, { arrow: 2 })).aim.yaw).toBe(1.5);
  });
});
