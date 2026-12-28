import { beforeAll, describe, expect, it } from 'vitest';
import { TOP } from '../../../src/games/shell/render/sitter.ts';
import type { Look } from '../../../src/games/shell/rules.ts';
import { film, right, sees, v3 } from './film.ts';
import { does, table } from './pair.ts';
import { phase, see } from './play.ts';
import { VIEWS, at, begins, flat, free, from, headOf, many, named, order, people, slots } from './round.ts';

beforeAll(people, 60_000);

// Three sit in places of four: from the side is enough of them.
describe.each(VIEWS.filter(([, n, view]) => n === 4 || view.camera !== 'solo'))('%s, of %i', (_, n, view) => {
  it('Dalang loads, and touches nothing of theirs', () => {
    const [scene, m] = [from(view), table(n, { round: 3, things: [slots(n).map(() => many(12))] })];
    let [cup, hand, i] = [9, 9, 0];
    film(scene, m, phase('drop'));
    film(scene, m, free, (v, c) => {
      const things = named(scene, /^(item \d+|lamp \d \d)$/).map(at);
      const on = scene.loading.cup.o.position;
      if (on.y < TOP + 0.06) cup = Math.min(cup, ...things.map((t) => flat(t, on)));
      for (const s of [...scene.sitters, scene.sitter(scene.loader)]) for (const S of ['L', 'R'] as const) { const p = s.palm(S).at; if (p.y < TOP + 0.1) hand = Math.min(hand, ...things.map((t) => flat(t, p))); }
      right(scene, v, c, i++, {});
    });
    expect(cup, 'the cup').toBeGreaterThan(0.095);
    expect(hand, 'hands at rest').toBeGreaterThan(0.075);
  }, 60_000);
  it('each shoots at each and at themselves: the gun is in their hands and goes through nobody', () => {
    for (const by of slots(n)) {
      const load: Look[] = ['blank', 'live', 'blank', 'live'];
      for (const to of slots(n)) {
        const [scene, m] = [from(view), begins(n, by, { round: 2, load: [load] })];
        film(scene, m, free, undefined, 30);
        does(m, by, `at:${to}`);
        const held = {};
        let [i, head] = [0, false];
        film(scene, m, (v) => v.phase.name === 'aim' && v.phase.t > 2.2, undefined, 30);
        if (by !== to) {
          const muzzle = scene.gun.root.localToWorld(scene.gun.muzzle.clone());
          const way = v3(0, 0, -1).transformDirection(scene.gun.root.matrixWorld);
          const h = headOf(scene.sitters[see(m).seats.length === n ? order(view, n).indexOf(to) : 0]!).sub(muzzle);
          expect(h.addScaledVector(way, -h.dot(way)).setY(0).length(), `${by} points at ${to}`).toBeLessThan(0.2);
        }
        film(scene, m, (v) => free(v) || v.phase.name === 'over', (_v, c) => {
          right(scene, see(m), c, i++, held);
          if (view.camera !== 'solo') return;
          head ||= scene.sitters.slice(1).some((s) => sees(c, headOf(s)));
          expect(Math.hypot(c.pos.x, c.pos.z)).toBeLessThan(2);
        }, 30);
        if (view.camera === 'solo') expect(head, 'somebody else is in the picture').toBe(true);
      }
    }
  }, 120_000);
});
