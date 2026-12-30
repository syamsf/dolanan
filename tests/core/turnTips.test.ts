import { describe, expect, it } from 'vitest';
import type { GameView, ItemKind, SideItems } from '../../src/core/game.ts';
import { doesOf, answerTo, KINDS, mixesOf, usedSay, wordFor } from '../../src/core/items.ts';
import { tell, type Say } from '../../src/core/lang.ts';
import { TurnTips, type Hands, type Tip } from '../../src/core/tips.ts';
import { WORDS } from '../../src/core/words.ts';

const NAMES = new Map([[0, 'Ann'], [2, 'Budi']]);
const here = (slot: number): boolean => slot === 0;
const phone = (): Hands => ({ by: 'phone' });
const keys = (): Hands => ({ by: 'keys', use: 'E', power: 'R' });
const has = (held: ItemKind[], more: Partial<SideItems> = {}): SideItems => ({ held, power: 0, ...more });
const view = (mine: SideItems, more: object = {}): GameView => ({ phase: 'aim', bags: new Map([[0, mine], [2, has(['glue'], { power: 100 })]]), players: [{ slot: 0 }, { slot: 2 }], ...more }) as unknown as GameView;
const read = (t: Tip | null, lang: 'en' | 'id' = 'en'): string | null => t && `${tell(WORDS, t.title, lang)} | ${[t.more].flat().map((m) => tell(WORDS, m as Say, lang)).join(' ')}`;

describe('tips where one after the other has their turn', () => {
  it('tells of an item of someone here once, for five seconds, and not of what others hold', () => {
    const t = new TurnTips('bowling');
    const now = (ms: number, v = view(has(['twin'])), hands = phone): string | null => read(t.next(v, here, hands, NAMES, ms));
    expect(now(0)).toBe('Twin: Two balls side by side, and both count | Tap it on your phone before your turn, or keep it.');
    expect(now(4900)).toMatch(/^Twin/);
    expect(now(5100)).toBeNull();
    expect(now(9000)).toBeNull();
    expect(read(new TurnTips('archery').next(view(has(['fire'])), here, keys, NAMES, 0), 'id')).toBe('Api: Dua lingkaran lebih baik, dan menembus pagar | Tekan E untuk memakainya, atau simpan.');
  });

  it('is gone once the item is set or used, and waits while a ball rolls', () => {
    const t = new TurnTips('bowling');
    expect(t.next(view(has(['twin']), { phase: 'roll' }), here, phone, NAMES, 0)).toBeNull();
    expect(t.next(view(has(['twin'])), here, phone, NAMES, 100)).not.toBeNull();
    expect(t.next(view(has(['twin']), { phase: 'show' }), here, phone, NAMES, 3000)).toBeNull();
    expect(t.next(view(has(['twin'])), here, phone, NAMES, 7000)).not.toBeNull(); // it was not to be read meanwhile
    expect(t.next(view(has(['twin'], { set: true })), here, phone, NAMES, 7100)).toBeNull();
  });

  it('says what a rival has sent, each time and for as long as it can be answered', () => {
    const t = new TurnTips('bowling');
    const sent = (items: ItemKind[], blows: number): GameView => view(has([]), { sent: { slot: 0, from: [2], items, blows } });
    const first = t.next(sent(['wind'], 1), here, phone, NAMES, 0);
    expect(read(first)).toBe('Budi sent you Wind | Aim to the left: it blows to the right.');
    expect(t.next(sent(['wind'], 1), here, phone, NAMES, 60_000)).toBe(first); // the same one: not drawn anew
    expect(read(t.next(sent(['wind', 'glue'], -1), here, phone, NAMES, 61_000))).toBe('Budi sent you Wind and Glue | Aim to the right: it blows to the left. Go around the glue.');
    expect(read(t.next(sent(['glue', 'glue'], 0), here, phone, NAMES, 62_000))).toBe('Budi sent you Glue | Go around the glue.');
    const both = view(has([]), { sent: { slot: 0, from: [2, 0], items: ['wind', 'wind', 'glue'], blows: 1 } });
    expect(read(t.next(both, here, phone, NAMES, 62_500))).toMatch(/^Budi & Ann sent you Wind and Glue \|/);
    expect(t.next(view(has([]), { sent: { slot: 2, from: [0], items: ['wind'], blows: 1 } }), here, phone, NAMES, 63_000)).toBeNull();
  });

  it('tells of the full bar once, and how to steer while the ball rolls', () => {
    const t = new TurnTips('bowling');
    expect(read(t.next(view(has([], { power: 100 })), here, phone, NAMES, 0))).toMatch(/golden ball is ready! \| In your turn, hold your phone straight up/);
    expect(t.next(view(has([], { power: 100, great: true })), here, phone, NAMES, 100)).toBeNull();
    const rolls = view(has([]), { phase: 'roll', steering: 0 });
    expect(read(t.next(rolls, here, phone, NAMES, 200))).toBe('Steer it! | Tilt your phone, and the ball follows.');
    expect(read(new TurnTips('bowling').next(rolls, here, keys, NAMES, 200))).toBe('Steer it! | Use the arrow keys.');
    expect(t.next({ ...rolls, steering: 2 }, here, phone, NAMES, 300)).toBeNull();
    expect(read(new TurnTips('archery').next(view(has([], { power: 100 })), here, keys, NAMES, 0))).toBe('Full power: your rain of arrows is ready! | Press R in your turn.');
  });
});

describe('the words of each sport', () => {
  it('has its own for all that an item does there, and never speaks of a shuttle', () => {
    const steps = ['boxStep', 'boxStepWhy', 'tapStepWhy', 'hitStep', 'hitStepWhy', 'greatTab', 'fillStepWhy', 'raiseStepWhy', 'swingStep', 'swingStepWhy', 'itemsKeys', 'greatShot', 'tipFull'] as const;
    for (const sport of ['bowling', 'archery'] as const) {
      const all = [...KINDS.flatMap((k) => [doesOf(k, sport), answerTo(k, sport), ...mixesOf(k, sport).map((m) => doesOf(m.mix, sport))]), ...steps.map((w) => wordFor(w, sport))];
      for (const w of all) {
        expect(w.startsWith(`${sport}_`), w).toBe(true);
        for (const text of WORDS[w]) expect(text).not.toMatch(/shuttle|kok\b/i);
      }
    }
  });
  it('gives a name only to two of the same where they go to different players', () => {
    expect(mixesOf('fire', 'bowling')).toEqual([{ mix: 'meteor', with: 'fire' }]);
    expect(mixesOf('twin', 'archery')).toEqual([{ mix: 'mirage', with: 'twin' }]);
    expect(usedSay(['wind', 'twin'], 'bowling')).toEqual({ key: 'usedTwo', parts: { item: 'wind', second: 'twin' } });
    expect(usedSay(['wind', 'wind'], 'bowling')).toEqual({ key: 'usedTwice', parts: { item: 'wind' } });
    expect(usedSay(['fire', 'fire'], 'bowling')).toEqual({ key: 'usedItem', parts: { item: 'meteor' } });
  });
});
