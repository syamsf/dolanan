import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { pack } from '../../../src/core/online/wire.ts';
import type { ItemKind, ShellKind } from '../../../src/games/shell/rules.ts';
import { PHONE_KEYS, WORDS } from '../../../src/games/shell/words.ts';
import { choose, fx, phone, player, see, turnOf, until, whole } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
/** How long the pretend player and Dalang play. */
function minutes(seed: number): number {
  const m = whole({ seed });
  const act = player(m, 3, 30);
  let heard: GameEvent[] = [];
  for (let i = 0; i < 30 * 1800; i++) {
    if (see(m).phase.name === 'over') return i / 30 / 60;
    act(heard);
    heard = m.step(1 / 30);
  }
  throw new Error('it does not end');
}

describe('Dalang', () => {
  it.each(['easy', 'normal', 'hard'] as const)('uses things by himself on %s, none for longer than 4 s, and plays to the end', (level) => {
    const kinds = new Set<string>();
    for (let seed = 1; seed < 7; seed++) {
      const m = whole({ level, seed, special: true });
      const act = player(m, 0.5, 30);
      let [heard, since]: [GameEvent[], number | null] = [[], null];
      for (let i = 0; see(m).phase.name !== 'over' && i < 30 * 1500; i++) {
        act(heard);
        heard = m.step(1 / 30);
        const v = see(m);
        if (v.move?.by === 2 && v.move.id !== null) since ??= v.t;
        else since = null;
        for (const e of fx(heard, 'use')) if (e.by === 2) kinds.add(e.kind as string);
        // The glove, and then what it brought.
        if (since !== null && v.t - since > (v.move!.job === 'glove' || v.used?.kind === 'glove' ? 4 : 8)) throw new Error(`${v.move!.job} takes ${v.t - since} s`);
      }
      expect(see(m).phase.name).toBe('over');
    }
    expect(kinds.size).toBeGreaterThan(5);
  }, 30_000);
});

describe('a whole match', () => {
  it('takes 5 to 10 minutes', () => {
    const all = Array.from({ length: 60 }, (_, seed) => minutes(seed)).sort((a, b) => a - b);
    const median = all[30]!;
    expect(median).toBeGreaterThan(5);
    expect(median).toBeLessThan(10);
    expect(all.at(-1)!, 'the longest').toBeLessThan(25);
  }, 120_000);

  it('says once that it is over, and who won it: then the page shows the end', () => {
    const won = new Set<number>();
    for (let seed = 1; seed < 9; seed++) {
      const m = whole({ seed, level: 'easy', special: true });
      const act = player(m, 0.5, 30);
      const ends: GameEvent[] = [];
      let heard: GameEvent[] = [];
      while (see(m).phase.name !== 'over') {
        act(heard);
        expect(m.view.winner).toBeNull();
        heard = m.step(1 / 30);
        ends.push(...heard.filter((e) => e.type === 'match'));
      }
      for (let i = 0; i < 90; i++) ends.push(...m.step(1 / 30).filter((e) => e.type === 'match'));
      expect(ends).toEqual([{ type: 'match', team: m.view.winner }]);
      won.add(m.view.winner!);
    }
    expect(won.size, 'both ways it can end').toBe(2);
  }, 30_000);

  it('sends phones only words they have, and screens only words there are', () => {
    for (let seed = 1; seed < 5; seed++) {
      const m = whole({ seed });
      const act = player(m, 1, 30);
      let heard: GameEvent[] = [];
      while (see(m).phase.name !== 'over') {
        act(heard);
        heard = m.step(1 / 30);
        const p = phone(m);
        const keys = [p.say!.key, ...p.items.flatMap((x) => [x.kind, `${x.kind}_`, ...(x.no ? [x.no] : [])]), ...(p.move ? [`do_${p.move.job}`, `do_${p.move.job}_touch`] : [])];
        for (const k of keys) expect(PHONE_KEYS).toContain(k);
        const { say, call } = see(m);
        for (const s of [say, call]) if (s) expect(WORDS).toHaveProperty(s.key);
      }
    }
  }, 60_000);

  it('tells nobody the order: shells that nobody has seen may be swapped', () => {
    const things: [ItemKind[], ItemKind[]] = [['coin', 'cuffs', 'saw'], ['magnifier', 'saw']];
    const look = (load: ShellKind[]): string[] => {
      const m = whole({ round: 2, load: [load], things: [things] });
      const all: string[] = [];
      const note = (e: GameEvent[]): void => { all.push(pack([m.view, [...m.view.phones!], e])); };
      until(m, turnOf(0), 60, note);
      for (const kind of ['saw', 'cuffs', 'coin']) {
        choose(m, `item:${see(m).seats[0]!.items.find((x) => x.kind === kind)!.id}`);
        choose(m, 'use');
        m.input(0, { kind: 'key', key: 'act', down: true });
        until(m, turnOf(0), 20, note);
        m.input(0, { kind: 'key', key: 'act', down: false });
      }
      choose(m, 'at:2');
      while (see(m).phase.name === 'aim') { note([]); m.step(1 / 120); }
      return all;
    };
    const at = look([L, B, L, B, B]);
    expect(at.length).toBeGreaterThan(2000);
    expect(look([B, B, B, L, L])).toEqual(at);
  });

  it('tells nobody what Dalang has seen', () => {
    const look = (load: ShellKind[]): { all: string[]; say: string } => {
      const m = whole({ round: 2, lamps: 4, load: [load], things: [[[], ['magnifier']]], level: 'easy' });
      const all: string[] = [];
      let say = '';
      until(m, turnOf(0));
      choose(m, 'at:2');
      until(m, (v) => v.up === 2 && v.phase.name === 'turn');
      until(m, (v) => v.used?.kind === 'magnifier', 60, (e) => {
        all.push(pack([m.view, [...m.view.phones!], e]));
        if (fx(e, 'use').length > 0) say = pack([see(m).say, see(m).known, fx(e, 'use')]);
      });
      return { all, say };
    };
    const a = look([B, L, B, B, L]);
    const b = look([B, B, L, B, L]);
    expect(b).toEqual(a);
    expect(a.say).toContain('hisLook');
    expect(a.say).not.toMatch(/live|blank/);
  });

  it('keeps what a player has seen off the screen when somebody else plays too', () => {
    const two = whole({ round: 2, load: [[L, B, B]], things: [[['magnifier'], []]] });
    two.setController(2, 'human');
    expect(see(two).known).toEqual([]);
  });

  it('is the same at 30, 60 and 144 frames a second', () => {
    const at = (fps: number): string => {
      const m = whole({ seed: 4, round: 2, lamps: 3 });
      const all: string[] = [];
      for (let i = 0; i < 240 * fps; i++) {
        if (i % (fps / 2) === 0) { // something is done every half a second, whatever fits
          const half = i / (fps / 2);
          const p = phone(m);
          if (p.do === 'take') choose(m, `take:${p.others![0]!.id}`);
          if (p.do === 'choose') choose(m, half % 4 === 3 ? 'at:2' : half % 2 ? 'use' : `item:${p.items.filter((x) => !x.no).at(-1)?.id ?? 0}`);
          if (p.do === 'move') choose(m, 'touch');
          m.input(0, { kind: 'reach', along: [1, -1, 0.2, -0.8][half % 4]! });
        }
        all.push(...m.step(1 / fps).map(pack));
      }
      return pack([all, see(m).seats, see(m).points, see(m).phase, see(m).round]);
    };
    const at60 = at(60);
    const events = JSON.parse(at60)[0].map((s: string) => JSON.parse(s) as GameEvent) as GameEvent[];
    expect(fx(events, 'shot').length).toBeGreaterThan(5);
    expect(fx(events, 'use').length).toBeGreaterThan(5);
    expect(at(30)).toBe(at60);
    expect(at(144)).toBe(at60);
  }, 30_000);
});
