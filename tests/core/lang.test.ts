import { describe, expect, it, vi } from 'vitest';
import { firstLang, loadLang, number, saveLang, tell, Tongue, tongue, type Words } from '../../src/core/lang.ts';

const WORDS: Words = {
  points: ['{n} points', '{n} poin'], saw: ['Saw', 'Gergaji'], takes: ['He takes the {i}, the {i}.', 'Dia mengambil {i}, {i}.'], plain: ['Yes', 'Ya'],
};

describe('a sentence', () => {
  it('is filled in, with numbers the way of the language', () => {
    const s = { key: 'points', parts: { n: 1250 } };
    expect([tell(WORDS, s, 'en'), tell(WORDS, s, 'id')]).toEqual(['1,250 points', '1.250 poin']);
  });
  it('takes a part that is a word itself in the same language', () => {
    const s = { key: 'takes', parts: { i: 'saw' } };
    expect([tell(WORDS, s, 'en'), tell(WORDS, s, 'id')]).toEqual(['He takes the Saw, the Saw.', 'Dia mengambil Gergaji, Gergaji.']);
  });
  it('takes any other part as it is', () => {
    expect(tell(WORDS, { key: 'takes', parts: { i: 'Budi' } }, 'en')).toBe('He takes the Budi, the Budi.');
    expect(tell(WORDS, { key: 'takes', parts: { i: 'toString' } }, 'en')).toContain('toString');
  });
  it('never takes a player\u2019s name for a word', () => {
    expect(tell({ ...WORDS, waits: ['Waiting for {name}', 'Menunggu {name}'] }, { key: 'waits', parts: { name: 'saw' } }, 'id')).toBe('Menunggu saw');
    expect(tell({ ...WORDS, two: ['{name}, {name2}', '{name}, {name2}'] }, { key: 'two', parts: { name: 'live', name2: 'saw' } }, 'id')).toBe('live, saw');
  });
  it('has to be there', () => {
    expect(() => tell(WORDS, { key: 'nope' }, 'en')).toThrow(/nope/);
    expect(() => tell(WORDS, { key: 'toString' }, 'en')).toThrow(/toString/);
  });
});

it('writes numbers the way of the language', () => {
  expect([number(1250, 'en'), number(1250, 'id'), number(12, 'id'), number(1234567, 'id')]).toEqual(['1,250', '1.250', '12', '1.234.567']);
});

it('begins with what was kept, else the language of the browser, else English', () => {
  expect([firstLang(null, 'id-ID'), firstLang('en', 'id'), firstLang('xx', 'fr'), firstLang('id', 'en-GB'), firstLang(null, 'id'), firstLang(null, '')]).toEqual(['id', 'en', 'en', 'id', 'id', 'en']);
});

describe('the tongue of a screen', () => {
  it('says what the page has to say, by its key or with parts, also in words of a game', () => {
    const t = new Tongue('id');
    expect([t.say('start'), t.say({ key: 'late', parts: { n: 1250 } }), t.say({ key: 'points', parts: { n: 3 } }, WORDS)]).toEqual(['Mulai', 'telat 1.250 ms', '3 poin']);
  });
  it('tells of a change, and only of a change', () => {
    const t = new Tongue('en');
    let told = 0;
    t.onChange(() => told++);
    t.set('en');
    expect(told).toBe(0);
    t.set('id');
    expect([told, t.lang]).toEqual([1, 'id']);
  });
});

it('a language that was picked holds until the page is closed, also where nothing can be kept', () => {
  vi.stubGlobal('navigator', { language: 'en-GB' });
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no storage'); }, setItem: () => { throw new Error('no storage'); } });
  expect(loadLang()).toBe('en');
  saveLang('id');
  expect(loadLang()).toBe('id');
  vi.unstubAllGlobals();
});

it('the lobby and the table\u2019s board have the same one, kept in the browser', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  saveLang('en');
  tongue().set('id'); // in the lobby
  expect([loadLang(), kept.get('dolanan-lang')]).toEqual(['id', 'id']);
  saveLang('en'); // at the table
  expect([tongue().lang, kept.get('dolanan-lang')]).toEqual(['en', 'en']);
  vi.unstubAllGlobals();
});
