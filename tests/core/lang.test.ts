import { describe, expect, it, vi } from 'vitest';
import { firstLang, loadLang, number, saveLang, tell, type Words } from '../../src/core/lang.ts';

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

it('a language that was picked holds until the page is closed, also where nothing can be kept', () => {
  vi.stubGlobal('navigator', { language: 'en-GB' });
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no storage'); }, setItem: () => { throw new Error('no storage'); } });
  expect(loadLang()).toBe('en');
  saveLang('id');
  expect(loadLang()).toBe('id');
  vi.unstubAllGlobals();
});
