import { beforeAll, describe, expect, it } from 'vitest';
import { Mesh } from 'three';
import { world, seatsOf } from '../../../src/games/shell/render/seats.ts';
import type { ItemKind, Look } from '../../../src/games/shell/rules.ts';
import { film, frame, right, v3 } from './film.ts';
import { byEach, rolls } from './later.ts';
import { does, table } from './pair.ts';
import { see } from './play.ts';
import { TV, at, begins, eyesOf, flat, free, from, headOf, many, named, order, people, slots } from './round.ts';

beforeAll(people, 60_000);

describe('with three', () => {
  it.each(['mirror', 'chili', 'doll'] as const)('%s: right in every picture', (kind) => byEach(kind, 3), 120_000);
});
it.each([2, 4] as const)('at a table of %i a die lies apart from things, lamps and hands, and is to be read', (n) => rolls(n), 120_000);

describe('what waits at the larger table', () => {
  const load: Look[] = ['blank', 'live', 'blank', 'live', 'blank'];
  const VIEWS = [['from the side', TV], ['from slot 2', eyesOf(2)]] as const;
  it.each(VIEWS)('a firecracker flies from its owner to the hand it was meant for, %s', (_, view) => {
    const things: ItemKind[][] = slots(4).map(() => ['tea']);
    const [scene, m] = [from(view), begins(4, 0, { lamps: 4, load: [load], seats: [{ lamps: 3 }, {}, {}, { trap: 'cracker' }], things: [things] })];
    film(scene, m, free);
    const { id } = see(m).seats[0]!.items[0]!;
    const drawn = order(view, 4);
    does(m, 0, `item:${id}`);
    does(m, 0, 'use');
    let [first, near] = [null as ReturnType<typeof at> | null, 9];
    for (let f = 0; f < 60 * 3; f++) {
      right(scene, see(m), frame(scene, m), f, {});
      const [cracker] = named(scene, /^sprung cracker$/);
      if (!cracker) continue;
      first ??= at(cracker);
      near = Math.min(near, at(cracker).distanceTo(scene.sitters[drawn.indexOf(0)]!.palm('R').at));
    }
    expect(flat(first!, world(seatsOf(4, view === TV ? null : 2).players[drawn.indexOf(3)]!, v3(0, 0, 0)))).toBeLessThan(0.95);
    expect(near).toBeLessThan(0.12);
  });
  it.each(VIEWS)('a mirror rises before its owner, with its glass to whoever fired, %s', (_, view) => {
    for (const by of [1, 3]) {
      const [scene, m] = [from(view), begins(4, by, { lamps: 4, load: [['live', 'blank', 'live']], seats: [{ trap: 'mirror' }, {}, {}, {}] })];
      film(scene, m, free);
      const drawn = order(view, 4);
      does(m, by, 'at:0');
      let [n, facing, off] = [0, -1, 9];
      for (let f = 0; f < 60 * 8 && see(m).phase.name !== 'count'; f++) {
        right(scene, see(m), frame(scene, m), f, {});
        const [glass] = named(scene, /^sprung mirror$/);
        if (!glass) continue;
        n++;
        const [owner, shooter] = [scene.sitters[drawn.indexOf(0)]!, scene.sitters[drawn.indexOf(by)]!].map(headOf) as [ReturnType<typeof at>, ReturnType<typeof at>];
        const way = shooter.clone().sub(owner).setY(0).normalize();
        const p = at(glass).sub(owner).setY(0);
        const now = v3(0, 1, 0).transformDirection(glass.matrixWorld).setY(0);
        if (now.length() > 0.9) facing = Math.max(facing, now.normalize().dot(way));
        off = Math.min(off, p.clone().addScaledVector(way, -p.dot(way)).length());
      }
      expect(n, 'it rose').toBeGreaterThan(20);
      expect(facing, 'its glass').toBeGreaterThan(0.95);
      expect(off, 'between the two').toBeLessThan(0.3);
    }
  });
  it('somebody who moves to another screen finds the cloths and dolls before the same people', () => {
    const [scene, m] = [from(TV), table(4, { things: [slots(4).map(() => ['tea'])], seats: slots(4).map((i) => (i % 2 ? { trap: 'mirror' as const } : { doll: true })) })];
    film(scene, m, free);
    scene.from(eyesOf(3));
    for (let i = 0; i < 60; i++) frame(scene, m);
    const fresh = from(eyesOf(3));
    for (let i = 0; i < 60; i++) frame(fresh, m);
    const spots = (s: typeof scene): string[] => named(s, /^(cloth|waiting doll) \d$/).map((o) => `${o.name} ${at(o).toArray().map((x) => (x + 0).toFixed(3)).join()}`).sort();
    expect(spots(scene)).toHaveLength(4);
    expect(spots(scene)).toEqual(spots(fresh));
  });
});

it('no more than 450 calls for a picture with 12 things, a cloth and a doll before each of four', () => {
  const [scene, m] = [from(TV), table(4, { round: 3, things: [slots(4).map(() => many(12))], seats: slots(4).map(() => ({ trap: 'mirror' as const, doll: true })) })];
  film(scene, m, free);
  for (let i = 0; i < 60; i++) frame(scene, m);
  expect(named(scene, /^(cloth|waiting doll) \d$/)).toHaveLength(8);
  let n = 0;
  scene.root.traverseVisible((o) => {
    if (!(o instanceof Mesh) && !('isSprite' in o)) return;
    const parts = o instanceof Mesh && Array.isArray(o.material) ? o.material.length : 1;
    n += parts * (o.castShadow ? 2 : 1);
  });
  console.log('with all that waits', n);
  expect(n).toBeLessThanOrEqual(450);
});
