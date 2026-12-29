import { expect, it } from 'vitest';
import { keptPageHtml } from '../../server/kept-page.ts';

it('says in both languages what is kept of a match, and what is not', () => {
  const html = keptPageHtml(50_000);
  for (const s of ['What is kept', 'phone\u2019s model', 'no names', 'internet address', 'when it was played', 'how quickly', 'at what angle', 'how often a phone lost its connection', '50,000', 'in your browser', 'which games you played lately', 'cannot be found', 'the internet address of the other', 'neither of you has turned it off']) expect(html, s).toContain(s);
  for (const s of ['Apa yang disimpan', 'model ponsel', 'Tanpa nama', 'alamat internet', 'kapan dimainkan', 'seberapa cepat', 'sudutnya', 'berapa kali sambungan ponsel terputus', '50.000', 'di browsermu', 'game yang terakhir kamu mainkan', 'tidak bisa dicari', 'alamat internet yang lain', 'tidak ada yang mematikannya']) expect(html, s).toContain(s);
  expect(keptPageHtml(1200)).toContain('1,200');
  expect(keptPageHtml(1200)).toContain('1.200');
  expect(html).toMatch(/<section lang="en">[^]*<section lang="id">/);
});

it('says so where nothing is', () => {
  const html = keptPageHtml(null);
  expect(html).toContain('Nothing about you or your matches is stored');
  expect(html).toContain('Tidak ada yang disimpan tentang kamu atau permainanmu');
  expect(html).not.toContain('50,000');
  expect(html).toContain('in your browser');
});
