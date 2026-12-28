import { beforeAll, describe, expect, it } from 'vitest';
import { byItself } from '../../../src/games/shell/moves.ts';
import { TEN, type ItemKind, type Look } from '../../../src/games/shell/rules.ts';
import { film, frame, right } from './film.ts';
import { all, does, phoneOf, table } from './pair.ts';
import { see } from './play.ts';
import { TV, at, begins, eyesOf, free, from, named, order, people, slots } from './round.ts';

beforeAll(people, 60_000);

describe('all that hands do', () => {
  const load: Look[] = ['blank', 'live', 'blank', 'blank', 'live', 'blank', 'live'];
  it.each([...TEN.map((k) => [k, 4] as const), ['cuffs', 3] as const, ['glove', 3] as const])('%s, at a table of %i, by each: right in every picture', (kind, n) => {
    for (const slot of slots(n)) for (const view of slot % 2 ? [TV, eyesOf(slot)] : [eyesOf(slot), eyesOf((slot + 1) % n)]) {
      const things: ItemKind[][] = slots(n).map(() => [kind, 'tea']);
      const [scene, m] = [from(view), begins(n, slot, { lamps: 4, load: [load], seats: slots(n).map(() => ({ lamps: 2 })), things: [things] })];
      film(scene, m, free, undefined, 30);
      const target = (slot + n - 1) % n;
      does(m, slot, `item:${see(m).seats[slot]!.items[0]!.id}`);
      does(m, slot, 'use');
      let [i, used] = [0, false];
      const drawn = order(view, n);
      let near = 9;
      for (let f = 0; f < 30 * 25 && !used; f++) {
        const v = see(m);
        if (v.taking) does(m, slot, `take:${v.seats[target]!.items[1]!.id}`);
        if (v.asking) does(m, slot, `at:${target}`);
        if (v.move) m.input(slot, { kind: 'reach', along: byItself(v.move.part, v.move.age) });
        const pose = frame(scene, m, 30);
        right(scene, see(m), pose, i++, {});
        const o = v.move && scene.root.getObjectByName(`item ${v.move.id}`);
        if (v.move && v.move.age > 0.5 && v.move.over === 0 && o?.visible) near = Math.min(near, ...(['R', 'L'] as const).map((S) => scene.sitters[drawn.indexOf(slot)]!.palm(S).at.distanceTo(at(o))));
        used = v.used !== null && free(see(m));
      }
      expect(used, 'it was used').toBe(true);
      expect(near, 'it was in the hand').toBeLessThan(0.16);
      if (kind === 'cuffs') {
        const worn = scene.root.getObjectByName(`cuffs ${drawn.indexOf(target)}`)!;
        expect(named(scene, /^cuffs \d$/).filter((o) => o.visible)).toEqual([worn]);
        expect(at(worn.children[0]!).distanceTo(scene.sitters[drawn.indexOf(target)]!.wrist('R').at)).toBeLessThan(0.05);
      }
    }
  }, 120_000);
  it.each([['from the side', TV], ['from slot 1', eyesOf(1)]] as const)('a match of four by chance, %s', (_, view) => {
    const [scene, m] = [from(view), table(4, { seed: 11 })];
    const step = all(m, 11, 60);
    let i = 0;
    for (; i < 60 * 300 && m.view.winner === null; i++) { step(); const c = frame(scene, m); right(scene, see(m), c, i, {}); }
    expect(see(m).load).toBeGreaterThan(2);
    expect(phoneOf(m, 0)).toBeDefined();
  }, 120_000);
});

