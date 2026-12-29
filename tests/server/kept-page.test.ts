import { expect, it } from 'vitest';
import { keptPageHtml } from '../../server/kept-page.ts';

it('says in both languages what is kept of a match, and what is not', () => {
  const html = keptPageHtml(true);
  for (const s of ['What is kept', 'phone\u2019s model', 'no names', 'internet address', '50,000', 'in your browser', 'cannot be found']) expect(html, s).toContain(s);
  for (const s of ['Apa yang disimpan', 'model ponsel', 'Tanpa nama', 'alamat internet', '50.000', 'di browsermu', 'tidak bisa dicari']) expect(html, s).toContain(s);
  expect(html).toMatch(/<section lang="en">[^]*<section lang="id">/);
});

it('says so where nothing is', () => {
  const html = keptPageHtml(false);
  expect(html).toContain('Nothing about you or your matches is stored');
  expect(html).toContain('Tidak ada yang disimpan tentang kamu atau permainanmu');
  expect(html).not.toContain('50,000');
  expect(html).toContain('in your browser');
});
