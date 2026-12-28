import { expect } from 'vitest';
import { byItself } from '../../../src/games/shell/moves.ts';
import { waits } from '../../../src/games/shell/render/lying.ts';
import { isFirst, seatsOf, type Who } from '../../../src/games/shell/render/seats.ts';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import type { ItemKind, Look } from '../../../src/games/shell/rules.ts';
import { film, frame, right, sees } from './film.ts';
import { does, type Setup } from './pair.ts';
import { see } from './play.ts';
import { TV, at, begins, eyesOf, flat, free, from, named, order, slots } from './round.ts';

/** All that is not in aroundUse. */
export const TWELVE = ['mirror', 'cracker', 'driver', 'shaker', 'spare', 'oil', 'dice', 'bag', 'carbon', 'chili', 'doll', 'chalk'] as const satisfies readonly ItemKind[];
const LOAD: Look[] = ['blank', 'live', 'blank', 'blank', 'live', 'blank', 'live'];

/** One of them is used by each at a table of `n`, as all see it and as somebody sees it: right in every picture. */
export function byEach(kind: (typeof TWELVE)[number], n: 2 | 3 | 4): void {
  for (const slot of slots(n)) for (const view of slot % 2 ? [TV, eyesOf(slot)] : [eyesOf(slot), n === 2 ? TV : eyesOf((slot + 1) % n)]) {
    const things: ItemKind[][] = slots(n).map(() => [kind, 'coin', 'tea']);
    const setup: Setup = { round: 3, lamps: 4, load: [LOAD], seats: slots(n).map(() => ({ lamps: 3 })), things: [things] };
    const [scene, m] = [from(view), begins(n, slot, setup)];
    film(scene, m, free, undefined, 30);
    const target = (slot + n - 1) % n;
    const drawn = order(view, n);
    const { players } = seatsOf(n, view === TV ? null : view.slot!);
    const [i, to] = [drawn.indexOf(slot), drawn.indexOf(target)];
    const [w, u] = [players[i]!, players[to]!] as [Who, Who];
    const me = scene.sitters[i]!;
    let [k, near, puffs, shown] = [0, 9, 0, 0];
    const uses = (which: number): void => {
      const { id } = see(m).seats[slot]!.items[which]!;
      does(m, slot, `item:${id}`);
      does(m, slot, 'use');
      let done = false;
      let was = new Map<string, ReturnType<typeof at>>();
      for (let f = 0; f < 30 * 30 && !done; f++) {
        const v = see(m);
        if (v.asking) does(m, slot, v.asking.what === 'whom' ? `at:${target}` : v.asking.what === 'thing' ? `gives:${v.seats[slot]!.items.at(-1)!.id}` : 'live');
        if (v.move) m.input(slot, { kind: 'reach', along: byItself(v.move.part, v.move.age) });
        const pose = frame(scene, m, 30);
        right(scene, see(m), pose, k++, {});
        const o = scene.root.getObjectByName(`item ${id}`);
        if (v.move && v.move.age > 0.5 && v.move.over === 0 && (o?.visible || kind === 'spare')) near = Math.min(near, ...(['R', 'L'] as const).map((S) => me.palm(S).at.distanceTo(at(kind === 'spare' ? scene.loading.ball : o!))));
        if (o?.visible && (kind === 'mirror' || kind === 'cracker') && at(o).y > TOP + 0.05) shown++;
        if (kind === 'chili' && which === 0) puffs = Math.max(puffs, scene.air.count);
        // Nothing and no hand jumps from one picture to the next.
        const now = new Map([['right', me.palm('R').at], ['left', me.palm('L').at], ...named(scene, new RegExp(`^(item ${id}|cloth ${i}|waiting doll ${i})$`)).map((x) => [x.name, at(x)] as const)]);
        if (v.move && v.move.age > 0.3) for (const [name, p] of now) if (was.has(name)) expect(p.distanceTo(was.get(name)!), `${name} jumps, ${v.move.part} ${v.move.age.toFixed(2)}`).toBeLessThan(0.24);
        was = now;
        done = f > 30 && free(see(m)) && !see(m).seats[slot]!.items.some((x) => x.id === id);
      }
      expect(done, `${kind} was used`).toBe(true);
    };
    if (kind === 'carbon') uses(1); // that is what it copies
    uses(0);
    if (kind !== 'mirror' && kind !== 'cracker') expect(near, 'it was in the hand').toBeLessThan(0.19);
    expect(shown, 'nobody sees what is laid').toBe(0);
    for (let f = 0; f < 30; f++) right(scene, see(m), frame(scene, m, 30), k++, {});
    const c = frame(scene, m, 30);
    if (kind === 'mirror' || kind === 'cracker') {
      const [cloth, ...more] = named(scene, /^cloth \d$/);
      expect([cloth?.name, more]).toEqual([`cloth ${i}`, []]);
      expect(at(cloth!).distanceTo(waits(w, 'cloth'))).toBeLessThan(0.002);
      expect(sees(c, at(cloth!)), 'to be seen').toBe(true);
    }
    if (kind === 'doll') {
      expect(named(scene, /^waiting doll \d$/).map((o) => o.name)).toEqual([`waiting doll ${i}`]);
      expect(at(named(scene, /^waiting doll/)[0]!).distanceTo(waits(w, 'doll'))).toBeLessThan(0.002);
    }
    if (kind === 'chili') expect([see(m).seats[target]!.blind, puffs > 15, u !== w, isFirst(u) || scene.sitters[to]!.rub > 0]).toEqual([true, true, true, true]);
  }
}

/** The die of each: where it lies in the end, and what it is close to. */
export function rolls(n: 2 | 3 | 4): void {
  for (const slot of slots(n)) for (const view of [TV, eyesOf(slot)]) {
    const [scene, m] = [from(view), begins(n, slot, { lamps: 4, load: [LOAD], things: [slots(n).map(() => ['dice', ...Array.from({ length: n > 2 ? 11 : 6 }, () => 'coin' as const)])] })];
    film(scene, m, free, undefined, 30);
    const { id } = see(m).seats[slot]!.items[0]!;
    does(m, slot, `item:${id}`);
    does(m, slot, 'use');
    let [lay, k] = [0, 0];
    for (let f = 0; f < 30 * 12 && (lay === 0 || see(m).move); f++) {
      const v = see(m);
      if (v.move) m.input(slot, { kind: 'reach', along: byItself('dice', v.move.age) });
      const c = frame(scene, m, 30);
      right(scene, see(m), c, k++, {});
      if ((see(m).move?.over ?? 0) < 1.5) continue;
      lay++;
      const die = at(scene.root.getObjectByName(`item ${id}`)!);
      expect(die.y).toBeCloseTo(TOP, 3);
      expect(sees(c, die), 'to be read').toBe(true);
      for (const o of named(scene, /^(item \d+|lamp \d \d)$/)) if (o.name !== `item ${id}`) expect(flat(at(o), die), `${o.name} is clear of it`).toBeGreaterThan(0.055);
      for (const S of ['R', 'L'] as const) expect(scene.sitters[order(view, n).indexOf(slot)]!.palm(S).at.distanceTo(die), 'no hand on it').toBeGreaterThan(0.09);
    }
    expect(lay).toBeGreaterThan(5);
  }
}
