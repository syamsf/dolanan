import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../../../src/core/game.ts';
import { tell } from '../../../src/core/lang.ts';
import type { ShellMatch, ShellView } from '../../../src/games/shell/match.ts';
import type { ShellKind } from '../../../src/games/shell/rules.ts';
import { newRun, type Run } from '../../../src/games/shell/run.ts';
import { lines, standsFor, type Moment } from '../../../src/games/shell/story.ts';
import { MASKS } from '../../../src/games/shell/rules.ts';
import { PHONE_KEYS, WORDS } from '../../../src/games/shell/words.ts';
import { createRng } from '../../../src/core/rng.ts';
import { choose, fx, key, night, phase, phone, player, run, see, turnOf, until } from './play.ts';

const L: ShellKind = 'live';
const B: ShellKind = 'blank';
type Setup = Parameters<typeof night>[0] & object;
/** One live shell first, one lamp each: whoever shoots Dalang wins the round. */
const quick = (o: Setup = {}): ShellMatch => night({ lamps: 1, load: [[L, B]], things: [[[], []]], story: 'heard', ...o });
const tale = phase('tale');
const saying = (m: ShellMatch): string => { const { tale: t } = see(m); return t!.keys[t!.at]!; };
/** Wins the round, and goes on until something is told or asked, or the next round begins. */
function win(m: ShellMatch, of: (v: ShellView) => boolean = (v) => ['tale', 'ask', 'stall'].includes(v.phase.name)): GameEvent[] {
  until(m, turnOf(0));
  choose(m, 'at:2');
  return until(m, of, 40);
}
const go = (m: ShellMatch, what = 'next'): void => { run(m, 0.45); choose(m, what); };
/** All that is told from here on, until `of`. */
function hears(m: ShellMatch, of: (v: ShellView) => boolean): string[] {
  const all: string[] = [];
  until(m, of, 80, () => { if (tale(see(m)) && all.at(-1) !== saying(m)) all.push(saying(m)); });
  return all;
}

describe('the lines', () => {
  const at = (o: Partial<Run>): Run => Object.assign(newRun(createRng(1)), o);
  it('are one to four at a time, all there in both languages, and stand long enough to be read', () => {
    const moments: [Moment, Partial<Run>][] = [
      ['start', {}], ...[1, 2, 3].map((n): [Moment, Partial<Run>] => ['back', { shadow: n as 1 }]), ...MASKS.map((m): [Moment, Partial<Run>] => ['freed', { night: 2, masks: [m] }]),
      ['freed', { night: 6, masks: ['fog', 'wind'] }], ['freed', { night: 1, masks: ['fog'], shadow: 3 }], ['stay', {}], ['dawn', { night: 8 }], ['after', { night: 8 }], ['seat', { night: 8 }], ['home', {}], ['home', { night: 9 }], ['lost', {}],
    ];
    for (const [m, o] of moments) {
      const keys = lines(m, at(o));
      expect(keys.length, m).toBeGreaterThan(0);
      expect(keys.length, m).toBeLessThanOrEqual(4);
      for (const k of keys) {
        expect(PHONE_KEYS, k).toContain(k);
        for (const lang of ['en', 'id'] as const) {
          const text = tell(WORDS, { key: k }, lang);
          expect(text).not.toMatch(/[{}]/);
          expect(standsFor(k)).toBeGreaterThanOrEqual(2.6 + 0.045 * text.length - 1e-9);
          expect(text, 'nobody behind a mask is a he or a she').not.toMatch(k.startsWith('freed') ? /\b(he|she|his|her)\b/i : /$^/);
        }
      }
    }
    expect(lines('freed', at({ night: 1, masks: ['fog'], shadow: 3 }))).toEqual(['freed_fog', 'back3']);
    expect(lines('freed', at({ night: 6, masks: ['fog', 'wind'] }))).toEqual(['freed_fog', 'freed_wind']);
  });
});

describe('what is told when', () => {
  it('the opening, before the first round, by itself', () => {
    const m = night({ story: 'all', lamps: 1, load: [[L, B]], things: [[[], []]] });
    expect(see(m)).toMatchObject({ phase: { name: 'tale' }, tale: { moment: 'start', at: 0 }, shadow: 0, say: { key: 's1' }, call: null });
    expect(hears(m, phase('round'))).toEqual(['s1', 's2', 's3', 's4']);
    expect(see(m)).toMatchObject({ tale: null, call: { key: 'nightCall' } });
  });
  it('a whole first night: a piece for each round, then the mask, and all of it is back', () => {
    const m = quick({ run: { masks: ['fingers'] } });
    expect(tale(see(m))).toBe(false);
    const told: string[][] = [];
    for (let i = 1; i <= 3; i++) {
      const all = win(m, tale);
      expect([see(m).shadow, fx(all, 'piece')]).toEqual([i, i < 3 ? [{ n: i }] : []]);
      told.push(hears(m, (v) => ['stall', 'ask'].includes(v.phase.name)));
      if (i < 3) { run(m, 0.7); choose(m, 'leave'); }
    }
    expect(told).toEqual([['back1'], ['back2'], ['freed_fingers', 'back3']]);
    run(m, 0.7);
    choose(m, 'on');
    expect(hears(m, phase('stall'))).toEqual(['stay']);
    expect(see(m).night).toBe(2);
  });
  it('lost: the shadow goes back, and then it is over', () => {
    const m = quick({ load: [[B, L]], run: { round: 2 } });
    until(m, turnOf(0));
    expect(see(m).shadow).toBe(1);
    choose(m, 'at:0');
    until(m, turnOf(0));
    choose(m, 'at:0');
    until(m, tale, 40);
    expect([see(m).shadow, see(m).points]).toEqual([0, 0]);
    expect(hears(m, phase('over'))).toEqual(['lost']);
    expect(m.view.winner).toBe(1);
  });
  it('home, and home from the dawn', () => {
    for (const [n, told] of [[2, 'home'], [8, 'homeDawn']] as const) {
      const m = quick({ run: { night: n, round: n === 8 ? 1 : 3, masks: n === 8 ? [] : ['thunder'], pot: 1000 } });
      win(m, tale);
      hears(m, phase('ask'));
      expect(see(m).ask).toMatchObject({ next: n === 8 ? 'seat' : 'night' });
      run(m, 0.7);
      choose(m, 'home');
      expect(hears(m, phase('over'))).toEqual([told]);
      expect(m.view.winner).toBe(0);
      expect(m.view.ending!.lines.some((x) => x.key === 'sawDawn')).toBe(n === 8);
    }
  });
  it('night 7, the dawn, his seat, and two nights more', () => {
    const m = quick({ run: { night: 7, round: 3, masks: ['wind', 'thunder'], pot: 1000 } });
    until(m, phase('mask'));
    expect(see(m)).toMatchObject({ masks: { ids: ['wind', 'thunder'], on: true }, call: { key: 'twoCall', parts: { m: 'wind', o: 'thunder' } } });
    win(m, tale);
    expect(hears(m, phase('ask'))).toEqual(['freed_wind', 'freed_thunder']);
    expect([see(m).ask!.next, phone(m).ask!.next, see(m).say.key]).toEqual(['dawn', 'dawn', 'askDawn']);
    run(m, 0.7); choose(m, 'on');
    expect(hears(m, phase('stall'))).toEqual([]);
    run(m, 0.7); choose(m, 'leave');
    expect(hears(m, phase('round'))).toEqual(['dawn1', 'dawn2', 'dawn3']);
    expect(see(m)).toMatchObject({ night: 8, round: 1, seat: false, masks: { ids: [], on: false }, call: { key: 'dawnCall' } });
    const all = win(m, tale);
    expect(fx(all, 'won')).toMatchObject([{ last: true }]);
    expect(hears(m, phase('ask'))).toEqual(['after1', 'after2']);
    expect(see(m)).toMatchObject({ ask: { next: 'seat' }, say: { key: 'askSeat' }, call: { key: 'winDawn' } });
    run(m, 0.7); choose(m, 'on');
    expect(hears(m, phase('stall'))).toEqual(['seat1']);
    expect(see(m)).toMatchObject({ night: 9, seat: true });
    for (let n = 9; n < 11; n++) for (let r = 1; r <= 3; r++) {
      (m as unknown as { run: { run: Run } }).run.run.masks = ['wind', 'thunder']; // else he may begin, and win
      if (see(m).stall) { run(m, 0.7); choose(m, 'leave'); }
      win(m, phase(r === 3 ? 'ask' : 'stall'));
      expect([see(m).night, see(m).masks!.ids.length]).toEqual([n, 2]);
      if (r === 3) { run(m, 0.7); choose(m, 'on'); until(m, phase('stall'), 60); }
    }
    expect(Number.isSafeInteger(see(m).points)).toBe(true);
  });
  it('what he goes for, and two masks, are said when the night begins', () => {
    const said = (o: Setup): string[] => { const m = quick(o); const s: string[] = []; until(m, phase('drop'), 40, () => { const { key: k } = see(m).say; if (s.at(-1) !== k) s.push(k); }); return s; };
    expect(said({ run: { night: 4, wants: 'saw', masks: ['fog'] } }).slice(0, 2)).toEqual(['maskTonight', 'wants']);
    expect(said({ run: { night: 6, masks: ['fog', 'haste'] } })[0]).toBe('twoMasks');
    expect(said({ run: { night: 4, wants: null, masks: ['fog'] } })).not.toContain('wants');
    expect(said({ run: { night: 4, round: 2, wants: 'saw', masks: ['fog'] } })).not.toContain('wants');
    const m = quick({ run: { night: 4, wants: 'saw', masks: ['fog'] } });
    expect([see(m).wants, see(quick()).wants]).toEqual(['saw', null]);
  });
  it('nothing in the normal match', () => {
    const m = night({ story: 'none' });
    expect(see(m).tale).toBeNull();
  });
});

describe('going on', () => {
  const opened = (): ShellMatch => night({ story: 'all', lamps: 2, load: [[B, L, B, L]], things: [[['tea'], []]] });
  it('by tap and by key, a line at a time, but not in its first moment', () => {
    for (const how of ['tap', 'key'] as const) {
      const m = opened();
      const next = (): void => (how === 'tap' ? choose(m, 'next') : key(m, 'act'));
      next();
      expect(saying(m)).toBe('s1');
      run(m, 0.45);
      next(); next(); next();
      expect(saying(m)).toBe('s2');
      for (const k of ['s3', 's4']) { run(m, 0.45); next(); expect(saying(m)).toBe(k); }
      expect(phone(m)).toMatchObject({ do: 'tale', tale: { key: 's4', last: true } });
      run(m, 0.45); next(); next();
      expect(see(m).phase.name).toBe('round');
    }
  });
  it('other words do nothing', () => {
    const m = opened();
    run(m, 0.5);
    for (const what of ['on', 'home', 'yes', 'use', 'at:2', 'leave', 'live', '']) choose(m, what);
    for (const k of ['left', 'right', 'tab'] as const) key(m, k);
    expect(saying(m)).toBe('s1');
  });
  it('skipped, once: nothing more is told in this run, and the browser is told', () => {
    for (const how of ['tap', 'key'] as const) {
      const m = night({ story: 'all', lamps: 1, load: [[L, B]], things: [[[], []]] });
      run(m, 0.5);
      if (how === 'tap') choose(m, 'skip'); else key(m, 'back');
      const all = run(m, 0.02);
      expect(see(m).phase.name).toBe('round');
      expect(fx(all, 'told')).toEqual([{ skipped: true }]);
      win(m, (v) => tale(v) || v.phase.name === 'stall');
      expect(see(m).phase.name).toBe('stall');
    }
  });
  it('heard to its end: the browser is told', () => {
    const m = opened();
    expect(fx(until(m, phase('round'), 60), 'told')).toEqual([{ skipped: false }]);
  });
  it('a tap meant for the last line buys nothing, answers nothing and shoots nothing', () => {
    const m = quick({ run: { masks: ['fingers'], pot: 5000 } });
    win(m, tale);
    run(m, 0.45);
    choose(m, 'next');
    expect(see(m).phase.name).toBe('stall');
    const before = JSON.stringify([see(m).points, see(m).stall!.goods, see(m).focus]);
    choose(m, 'next'); choose(m, 'leave'); key(m, 'act');
    expect([see(m).phase.name, JSON.stringify([see(m).points, see(m).stall!.goods, see(m).focus])]).toEqual(['stall', before]);
    const a = quick({ run: { night: 2, round: 3, masks: ['thunder'] } });
    win(a, tale);
    run(a, 0.45);
    choose(a, 'next'); choose(a, 'on'); choose(a, 'home');
    expect(see(a).phase.name).toBe('ask');
  });
  it('waits when the phone is gone or the game is paused, and goes on where it was', () => {
    const m = opened();
    go(m);
    run(m, 1);
    const at = see(m).phase.t;
    m.setController(0, 'ai');
    run(m, 9);
    m.setController(0, 'human');
    m.setPaused(true);
    run(m, 9);
    choose(m, 'next');
    m.setPaused(false);
    expect([saying(m), see(m).phase.t]).toEqual(['s2', at]);
  });
  it('a run with the story is the same run as one without it', () => {
    const all = (story: 'all' | 'none', seed: number): string => {
      const m = night({ seed, level: 'easy', story });
      const p = player(m, 0.6, 30);
      const got: string[] = [];
      let heard: GameEvent[] = [];
      for (let i = 0; i < 30 * 400 && see(m).phase.name !== 'over'; i++) {
        if (tale(see(m))) choose(m, 'next'); else p(heard);
        heard = m.step(1 / 30);
        for (const e of heard) if (e.type === 'fx' && ['shot', 'use', 'deal', 'open', 'total', 'won', 'mask', 'dare', 'bought'].includes(e.name)) got.push(`${e.name} ${JSON.stringify(e.data)}`);
      }
      return got.join('\n');
    };
    let most = 0;
    for (let seed = 1; seed < 9; seed++) {
      // The story takes time: it is the same as far as both came.
      const [told, plain] = [all('all', seed).split('\n'), all('none', seed).split('\n')];
      const n = Math.min(told.length, plain.length);
      expect(told.slice(0, n)).toEqual(plain.slice(0, n));
      expect(plain.length - told.length).toBeLessThan(20);
      most = Math.max(most, n);
    }
    expect(most).toBeGreaterThan(60);
  });
});
