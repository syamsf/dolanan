import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/core/rng.ts';
import {
  alive, asks, deal, eject, FULL, HOLDS, ITEMS, loadGun, MASKS, newTable, nextUp, NORMAL, shoot, take, takeable, use, whyNot, type ItemKind, type RoundRules, type Seat, type Shell, type ShellKind, type Table, type Used,
} from '../../../src/games/shell/rules.ts';
import { burst, COPIES, copies, leeches, readsChalk, throwsBack } from '../../../src/games/shell/tricks.ts';

const [L, B]: ShellKind[] = ['live', 'blank'] as const as never;
let ids = 1000;
const NONE = new Set<number>();
const RULES: RoundRules = { lamps: 4, given: 3, kinds: ITEMS, loads: [], dark: false, masks: [], wants: null, keep: true, gold: false };
const shells = (...kinds: ShellKind[]): Shell[] => kinds.map((kind) => ({ id: ++ids, kind, turned: false, spare: null, sort: null }));
function table(o: { mine?: ItemKind[]; his?: ItemKind[]; me?: Partial<Seat>; him?: Partial<Seat>; shells?: Shell[]; rules?: Partial<RoundRules>; last?: Table['last'] } = {}): Table {
  const t = newTable([0, 2], { ...RULES, ...o.rules });
  t.shells = o.shells ?? shells(L!, B!, L!);
  t.last = o.last ?? null;
  const things = (all: ItemKind[] = []) => all.map((kind) => ({ id: ++ids, kind }));
  Object.assign(t.seats[0]!, { items: things(o.mine) }, o.me);
  Object.assign(t.seats[1]!, { items: things(o.his) }, o.him);
  return t;
}

describe('the firecracker', () => {
  it('blows up what the other one picks up, once, and that was their thing', () => {
    const t = table({ mine: ['saw', 'tea'], him: { trap: 'cracker' }, rules: { masks: ['quiet'] } });
    const [saw, tea] = t.seats[0]!.items;
    expect(burst(t, 0, saw!.id)).toBe(saw);
    expect([t.seats[0]!.items, t.seats[1]!.trap, t.sawn, t.last]).toEqual([[tea], null, false, null]);
    expect(whyNot(t, 0, 'tea', NONE)).toBe('no_quiet');
    expect(burst(t, 0, tea!.id)).toBeNull();
  });
  it('a thing that was burnt is one of the turn, but nobody is paid for it', () => {
    const t = table({ mine: ['saw', 'tea'], him: { trap: 'cracker' } });
    const [saw, tea] = t.seats[0]!.items;
    burst(t, 0, saw!.id);
    expect([t.used, t.paid]).toEqual([1, 0]);
    use(t, 0, tea!.id, NONE, createRng(1));
    expect([t.used, t.paid]).toEqual([2, 1]);
    nextUp(t, 0);
    expect([t.used, t.paid]).toEqual([0, 0]);
  });
  it('is not set off by whoever laid it, nor is a mirror one', () => {
    expect(burst(table({ mine: ['saw'], me: { trap: 'cracker' } }), 0, ids)).toBeNull();
    const t = table({ mine: ['saw'], him: { trap: 'mirror' } });
    expect(burst(t, 0, t.seats[0]!.items[0]!.id)).toBeNull();
    expect(t.seats[1]!.trap).toBe('mirror');
  });
});

describe('the mirror', () => {
  const shot = (o: { sawn?: boolean; thunder?: boolean; me?: Partial<Seat>; him?: Partial<Seat>; kind?: ShellKind; at?: number }) => {
    const t = table({ shells: shells(o.kind ?? L!), me: o.me, him: { trap: 'mirror', ...o.him } });
    Object.assign(t, { sawn: o.sawn ?? false, thunder: o.thunder ?? false });
    const s = shoot(t, 0, o.at ?? 2, createRng(1));
    return { t, s, back: throwsBack(t, s, 0, o.at ?? 2) };
  };
  it.each([[{}, 3], [{ sawn: true }, 2], [{ thunder: true }, 2], [{ sawn: true, thunder: true }, 1]] as const)('takes one lamp, whatever the shot took: %j', (o, his) => {
    const { t, back } = shot(o);
    expect(back).toEqual({ lost: 1, out: false, saved: false });
    expect(t.seats.map((s) => [s.lamps, s.trap])).toEqual([[3, null], [his, null]]);
  });
  it('is not for a blank, nor for a shot at oneself, nor for whoever is out', () => {
    expect(shot({ kind: B! }).back).toBeNull();
    expect(shot({ kind: B! }).t.seats[1]!.trap).toBe('mirror');
    expect(shot({ at: 0 }).back).toBeNull();
    const last = shot({ him: { lamps: 1 }, me: { lamps: 1 } });
    expect(last.back).toBeNull();
    expect(last.t.seats.map(alive)).toEqual([true, false]);
  });
  it('can end it for the shooter, unless an umbrella is open', () => {
    const out = shot({ me: { lamps: 1 } });
    expect(out.back).toEqual({ lost: 1, out: true, saved: false });
    expect(out.t.seats.map(alive)).toEqual([false, true]);
    expect(shot({ me: { lamps: 1, umbrella: true } }).back).toEqual({ lost: 0, out: false, saved: true });
  });
});

describe('the leech', () => {
  const lit = (o: { by?: number; at?: number; lamps?: number; shell?: Partial<Shell>; echo?: boolean }): [number, number] => {
    const t = table({ shells: [{ ...shells(L!)[0]!, ...o.shell }], me: { lamps: o.lamps ?? 2 } });
    t.echo = o.echo ?? false;
    const [by, at] = [o.by ?? 0, o.at ?? 2];
    return [leeches(t, shoot(t, by, at, createRng(1)), by, at), t.seats[0]!.lamps];
  };
  it('lights two lamps for a live shot at the other one, also with salt, and never more than two', () => {
    expect([lit({}), lit({ shell: { sort: 'salt' } }), lit({ shell: { sort: 'gold' }, echo: true }), lit({ lamps: 1 })]).toEqual([[2, 4], [2, 4], [2, 4], [2, 3]]);
  });
  it('nor in the wind', () => {
    const t = table({ shells: shells(L!), me: { lamps: 2 }, rules: { masks: ['wind'] } });
    expect([leeches(t, shoot(t, 0, 2, createRng(1)), 0, 2), t.seats[0]!.lamps]).toEqual([0, 2]);
  });
  it('also more than there were at the start, up to five, and then there is room for them', () => {
    expect([lit({ lamps: 4 }), lit({ lamps: 5 })]).toEqual([[1, 5], [0, 5]]);
    const t = table({ shells: shells(L!, L!), me: { lamps: 1, max: 1 } });
    expect([leeches(t, shoot(t, 0, 2, createRng(1)), 0, 2), t.seats[0]!.lamps, t.seats[0]!.max]).toEqual([2, 3, 3]);
  });
  it('not for a blank, nor for a shot at oneself', () => {
    expect([lit({ shell: { kind: B } }), lit({ at: 0 })]).toEqual([[0, 2], [0, 1]]);
  });
});

describe('the doll', () => {
  /** Slot 2 uses `kind`, slot 0 has a doll. */
  const after = (kind: ItemKind, o: Parameters<typeof table>[0] = {}) => {
    const t = table({ ...o, his: [kind, 'tea'], me: { doll: true, lamps: 2, max: 4, ...o.me }, him: { lamps: 3, max: 4, ...o.him } });
    const [x, tea] = t.seats[1]!.items;
    const used = use(t, 2, x!.id, NONE, createRng(1), { kind: L, gives: tea!.id })!;
    return { t, used, does: copies(t, used, 2, createRng(2), NONE) };
  };
  it.each(COPIES)('does the same for its owner: %s', (kind) => {
    const { t, does } = after(kind, { mine: ['coin'] });
    expect(does).toMatchObject({ kind, copy: true });
    expect(t.seats[0]!.doll).toBe(false);
    const { lamps, items, trap } = t.seats[0]!;
    const { blind, tied } = t.seats[1]!;
    expect({ lamps, items: items.length, trap, blind, tied }).toEqual({
      lamps: kind === 'matches' ? 3 : 2, items: kind === 'bag' ? 3 : 1, trap: kind === 'mirror' || kind === 'cracker' ? kind : null, blind: kind === 'chili', tied: kind === 'cuffs' ? 'tied' : null,
    });
    if (does!.kind === 'oil') expect(does!.shells).toBe(t.shells);
  });
  it.each(ITEMS.filter((k) => !(COPIES as readonly ItemKind[]).includes(k) && k !== 'glove' && k !== 'carbon'))('goes on waiting after %s', (kind) => {
    const { t, does } = after(kind);
    expect([does, t.seats[0]!.doll]).toEqual([null, true]);
  });
  it.each<[ItemKind, Parameters<typeof table>[0]]>([
    ['matches', { me: { lamps: 4 } }], ['matches', { me: { dark: true, lamps: 0 } }], ['mirror', { me: { trap: 'cracker' } }], ['cuffs', { him: { tied: 'freed' } }], ['card', { shells: shells(L!, B!) }],
  ])('and when its owner could not use it: %s', (kind, o) => {
    const t = table({ ...o, me: { doll: true, ...o!.me } });
    const seen = new Set(kind === 'card' ? t.shells.map((x) => x.id) : []);
    expect(copies(t, { kind } as Used, 2, createRng(1), seen)).toBeNull();
    expect(t.seats[0]!.doll).toBe(true);
  });
  it.each(['magnifier', 'card', 'oil'] as const)('waits while its owner has chili in the eyes: %s', (kind) => {
    const { t, does } = after(kind, { me: { blind: true } });
    expect([does, t.seats[0]!.doll]).toEqual([null, true]);
    t.seats[0]!.blind = false;
    expect(copies(t, { kind } as Used, 2, createRng(1), NONE)).toMatchObject({ kind, copy: true });
  });
  it.each(['matches', 'cuffs', 'bag', 'mirror'] as const)('but does for them what needs no eyes: %s', (kind) => {
    expect(after(kind, { me: { blind: true } }).does).toMatchObject({ kind });
  });
  it('is not kept from it by the mask of one thing a turn', () => {
    const { does } = after('chili', { rules: { masks: ['quiet'] } });
    expect(does).toMatchObject({ kind: 'chili' });
  });
  it('a bag at a full side: what does not fit does not come', () => {
    const { t, does } = after('bag', { mine: Array<ItemKind>(19).fill('tea') });
    expect(does).toMatchObject({ kind: 'bag', gone: null, got: [{}] });
    expect(t.seats[0]!.items).toHaveLength(FULL);
  });
});

describe('carbon paper', () => {
  it.each(ITEMS.filter((k) => k !== 'carbon' && k !== 'glove'))('does what %s did', (kind) => {
    const t = table({ mine: ['carbon', 'coin'], last: kind, me: { lamps: 2, max: 4 } });
    const [carbon, coin] = t.seats[0]!.items;
    const asked = asks('carbon', t.last);
    const used = use(t, 0, carbon!.id, NONE, createRng(1), { ...(asked === 'kind' ? { kind: B } : {}), ...(asked === 'thing' ? { gives: coin!.id } : {}) });
    expect(used).toMatchObject({ kind, copy: true });
    expect([t.last, t.seats[0]!.items.some((x) => x.kind === 'carbon' && x.id === carbon!.id)]).toEqual([kind, false]);
  });
  it('a copied saw is no more than one saw', () => {
    const t = table({ mine: ['saw', 'carbon'] });
    use(t, 0, t.seats[0]!.items[0]!.id, NONE, createRng(1));
    expect(whyNot(t, 0, 'carbon', NONE)).toBe('sawn_already');
  });
});

describe('the chalk', () => {
  it.each([[L, L, true, 1, 2, 0], [L, B, false, 1, 0, 0], [B, B, true, 19, 1, 1], [B, B, true, 20, 0, 2]] as const)('%s written, %s comes out: %s', (says, comes, right, has, got, lost) => {
    const t = table({ mine: Array<ItemKind>(has).fill('tea') });
    t.chalk = { by: 0, kind: says! };
    const read = readsChalk(t, { kind: comes! }, createRng(1))!;
    expect([read.by, read.right, read.got.length, read.lost, t.seats[0]!.items.length]).toEqual([0, right, got, lost, has + got]);
    expect(t.chalk).toBeNull();
    expect(readsChalk(t, { kind: comes! }, createRng(1))).toBeNull();
  });
});

it('always adds up, whatever is done with all 21', () => {
  const did = new Set<string>();
  for (let seed = 0; seed < 3000; seed++) {
    const rng = createRng(seed);
    const pick = <T>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!;
    const t = newTable([0, 2], { ...RULES, lamps: 2 + (seed % 3), masks: pick([[], ...MASKS.map((m) => [m])]), dark: NORMAL[2].dark });
    let [up, acts, spares] = [0, 0, 0];
    const out = (fired: boolean): void => { const x = eject(t, fired); if (readsChalk(t, x, rng)) did.add('chalk'); };
    while (t.seats.every(alive)) {
      expect(++acts, `seed ${seed}`).toBeLessThan(600);
      if (t.shells.length === 0) {
        deal(t, rng);
        loadGun(t, rng);
        [up, spares] = [0, 0];
      }
      const me = t.seats.find((s) => s.slot === up)!;
      const can = me.items.filter((x) => whyNot(t, up, x.kind, NONE) === null);
      if (can.length > 0 && rng() < 0.7) {
        let thing = pick(can);
        if (burst(t, up, thing.id)) did.add('cracker');
        else {
          if (asks(thing.kind, t.last) === 'theirs') thing = take(t, up, thing.id, pick(takeable(t, up, NONE)).id, NONE)!;
          const others = me.items.filter((x) => x !== thing);
          const used = use(t, up, thing.id, NONE, rng, { kind: pick([L!, B!]), ...(others.length ? { gives: pick(others).id } : {}) });
          if (!used) throw new Error(`${thing.kind} cannot be used, seed ${seed}`);
          if (used.kind === 'tea') out(false);
          if (used.kind === 'spare') spares++;
          if (copies(t, used, up, rng, NONE)) did.add('doll');
        }
      } else {
        const at = pick([0, 2]);
        const s = shoot(t, up, at, rng);
        if (throwsBack(t, s, up, at)) did.add('mirror');
        out(true);
        if (!s.again) up = nextUp(t, up);
      }
      expect(t.shells.length + t.spent.length).toBe(t.told.live + t.told.blank + spares);
      expect(t.shells.length).toBeLessThanOrEqual(HOLDS);
      expect([...t.shells, ...t.spent].filter((s) => s.spare === null && (s.kind === L) !== s.turned).length).toBe(t.told.live);
      const all = t.seats.flatMap((s) => s.items.map((x) => x.id));
      expect(new Set(all).size).toBe(all.length);
      for (const s of t.seats) {
        expect(s.items.length).toBeLessThanOrEqual(FULL);
        expect(s.lamps).toBeGreaterThanOrEqual(0);
        expect(s.lamps).toBeLessThanOrEqual(s.max);
      }
    }
    expect(t.seats.filter(alive), `seed ${seed}`).toHaveLength(1);
  }
  expect([...did].sort()).toEqual(['chalk', 'cracker', 'doll', 'mirror']);
});
