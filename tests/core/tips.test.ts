import { describe, expect, it } from 'vitest';
import type { GameEvent, GameView, ItemKind, SideItems } from '../../src/core/game.ts';
import { tell, type Say } from '../../src/core/lang.ts';
import { Tips, type Hands, type Tip } from '../../src/core/tips.ts';
import { v3 } from '../../src/core/vec.ts';
import { WORDS } from '../../src/core/words.ts';

const PHONE: Hands = { by: 'phone' };
const none: SideItems = { held: [], power: 0 };
/** `next`: whose hit is next. */
const view = (a: SideItems, b: SideItems = none, next: number | null = 2): Pick<GameView, 'hudScore' | 'contact'> => ({
  hudScore: { games: null, points: ['0', '0'], serving: 0, items: [a, b] },
  contact: next === null ? null : { slot: next, inSec: 1, pos: v3(0, 1, 0), perfectSec: 0.03, swung: false },
});
const has = (...held: ItemKind[]): SideItems => ({ held, power: 0 });
const hit = (slot: number, more: { items?: ItemKind[]; great?: 'shot' | 'back' }): GameEvent => ({ type: 'hit', slot, quality: 'good', label: '', hard: false, pos: v3(0, 1, 0), ...more });
const read = (t: Tip | null, lang: 'en' | 'id' = 'en'): string | null => t && `${tell(WORDS, t.title, lang)} | ${[t.more].flat().map((m) => tell(WORDS, m as Say, lang)).join(' ')}`;

describe('what is said the first time', () => {
  it('of an item they hold: once, for five seconds, with the way they use it', () => {
    const t = new Tips();
    expect(t.next(0, view(none), PHONE, 0)).toBeNull();
    const first = t.next(0, view(has('fire')), PHONE, 1000);
    expect(first).toMatchObject({ look: 'fire' });
    expect(read(first)).toBe('Fire: The shuttle flies much faster | Tap your phone, then hit. Or keep it for a mix.');
    expect(read(first, 'id')).toBe('Api: Kok terbang jauh lebih cepat | Ketuk ponsel, lalu pukul. Atau simpan untuk campuran.');
    expect(t.next(0, view(none), PHONE, 5900), 'also when it has been used already').toBe(first);
    expect(t.next(0, view(has('fire')), PHONE, 6100)).toBeNull();
    expect(read(t.next(0, view(has('fire', 'glue')), PHONE, 7000)), 'but another one is new').toMatch(/^Glue: /);
    expect(read(new Tips().next(0, view(has('fire')), { by: 'keys', use: 'E', power: 'R' }, 0))).toMatch(/\| Press E, then hit/);
    expect(read(new Tips().next(0, view(has('fire')), { by: 'partner' }, 0))).toMatch(/\| Your partner decides when to use it\.$/);
    expect(read(new Tips().next(0, view(has('fire')), { by: 'itself' }, 0))).toMatch(/\| Your next hit uses it\.$/);
  });

  it('waits while the shuttle is on its way to them', () => {
    const t = new Tips();
    expect(t.next(0, view(has('wind'), none, 0), PHONE, 0)).toBeNull();
    expect(t.next(0, view(has('wind'), none, 1), PHONE, 100)).toBeNull();
    expect(read(t.next(0, view(has('wind'), none, 2), PHONE, 200))).toMatch(/^Wind: /);
    expect(read(new Tips().next(0, view(has('wind'), none, null), PHONE, 0)), 'before a serve there is time').toMatch(/^Wind: /);
  });

  it('of what comes at them: at once, whatever they are reading', () => {
    const t = new Tips();
    t.next(0, view(has('fire')), PHONE, 0);
    t.happened([hit(2, { items: ['twin'] })]);
    const tip = t.next(0, view(has('fire'), none, 0), PHONE, 100);
    expect(read(tip)).toBe('Twin from your opponent! | Wait for the ring: that one is real');
    expect(t.next(1, view(has('fire')), PHONE, 100), 'whoever hit it knows').toBeNull();
    t.happened([hit(3, { items: ['twin'] })]);
    expect(t.next(0, view(none, none, 0), PHONE, 9000)).toBeNull();
  });

  it('of a mix: its name, and the answer that is right for it', () => {
    const t = new Tips();
    t.happened([hit(2, { items: ['twin', 'wind'] })]);
    expect(read(t.next(0, view(none), PHONE, 0), 'id'), 'there is no ring then to wait for').toBe('Badai dari lawan! | Tidak ada lingkaran bantu: lihat koknya');
    t.happened([hit(2, { items: ['wind', 'twin'] })]);
    expect(t.next(0, view(none), PHONE, 9000), 'and not the wrong one the next time').toBeNull();
    t.happened([hit(2, { items: ['fire', 'wind'] })]);
    expect(t.next(0, view(none), PHONE, 10_000)).toBeNull();
    t.happened([hit(2, { items: ['fire'] })]);
    expect(read(t.next(0, view(none), PHONE, 11_000))).toBe('Fire from your opponent! | Swing earlier');
  });

  it('of the great shot, their own and that of the others', () => {
    const t = new Tips();
    const full = t.next(0, view({ held: [], power: 100 }), PHONE, 0);
    expect(full).toMatchObject({ look: 'great', gold: true });
    expect(read(full)).toBe('Full power: your great shot is ready! | Hold your phone straight up until it buzzes, then swing.');
    expect(t.next(0, view({ held: [], power: 100 }), PHONE, 6000)).toBeNull();
    expect(read(new Tips().next(0, view({ held: [], power: 100 }), { by: 'keys', use: 'P', power: 'O' }, 0))).toMatch(/\| Press O, then swing\.$/);
    expect(new Tips().next(0, view({ held: [], power: 100 }), { by: 'itself' }, 0), 'an older app knows no great shot').toBeNull();
    expect(new Tips().next(0, view({ held: [], power: 100, great: true }), PHONE, 0), 'whoever has raised it knows').toBeNull();
    t.happened([hit(2, { great: 'shot' })]);
    expect(read(t.next(0, view(none), PHONE, 7000))).toBe('Great shot from your opponent! | You have one chance: hit it at just the right moment.');
    const back = new Tips();
    back.happened([hit(2, { great: 'back' })]);
    expect(back.next(0, view(none), PHONE, 0), 'one that was only sent back is no great shot any more').toBeNull();
  });

  it('is said to people here only, and never in a match without items', () => {
    const t = new Tips();
    t.happened([hit(2, { items: ['fire'] })]);
    expect(t.next(0, view(has('fire')), null, 0)).toBeNull();
    expect(read(t.next(0, view(has('glue')), PHONE, 100)), 'somebody takes the place, and it is not told of what was before').toMatch(/^Glue: /);
    expect(new Tips().next(0, { hudScore: { games: null, points: ['0', '0'], serving: 0 }, contact: null }, PHONE, 0)).toBeNull();
  });

  it('waits for the end of a replay with what was left to read', () => {
    const t = new Tips();
    const tip = t.next(0, view(has('fire')), PHONE, 0);
    expect(t.next(0, view(none), PHONE, 1000)).toBe(tip);
    for (let at = 1100; at <= 9000; at += 100) expect(t.next(0, view(has('glue')), PHONE, at, true)).toBeNull();
    expect(t.next(0, view(none), PHONE, 9100)).toBe(tip);
    expect(t.next(0, view(none), PHONE, 12_800)).toBe(tip);
    expect(t.next(0, view(none), PHONE, 13_100)).toBeNull();
  });
});
