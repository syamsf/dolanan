import { describe, it, expect } from 'vitest';
import { joinPageHtml } from '../../server/join-page';
import { iconUrl, wordmarkHtml } from '../../src/shared/logo.ts';

describe('joinPageHtml', () => {
  it('has the intent link with an APK fallback for a valid room', () => {
    const html = joinPageHtml({ host: '192.168.1.20', port: 5173, room: 'ABCD', apk: true });
    const fallback = encodeURIComponent('http://192.168.1.20:5173/dolanan.apk');
    expect(html).toContain(
      `intent://join?host=192.168.1.20&amp;port=5173&amp;room=ABCD#Intent;scheme=phonetennis;package=dev.phonetennis.controller;S.browser_fallback_url=${fallback};end`,
    );
    expect(html).toContain('Open Dolanan');
    expect(html).toContain('<title>Dolanan</title>');
    expect(html).toContain(`<h1 aria-label="Dolanan">${wordmarkHtml()}</h1>`);
    expect(html).toContain(`<link rel="icon" href="${iconUrl()}">`);
    expect(html).toContain('ABCD');
    expect(html).toContain('Download the app');
    expect(html).toContain('/dolanan.apk');
  });
  it('says the APK is not built when apk is false', () => {
    const html = joinPageHtml({ host: '192.168.1.20', port: 5173, room: 'ABCD', apk: false });
    expect(html).toContain('APK not built yet — run npm run apk');
    expect(html).not.toContain('Download the app');
  });
  it('gives no intent link without a room', () => {
    const html = joinPageHtml({ host: '192.168.1.20', port: 5173, room: null, apk: true });
    expect(html).not.toContain('intent://');
    expect(html).toContain('Ask for the room code on the big screen');
  });
  it('escapes interpolated values', () => {
    const html = joinPageHtml({ host: '"><script>x</script>', port: 1, room: null, apk: true });
    expect(html).not.toContain('<script>x');
  });
  it('sends a friend from the internet over https, and an app that is too old to the download', () => {
    const html = joinPageHtml({ host: 'a-b.trycloudflare.com', port: 443, room: 'ABCD', apk: true, key: 'KEY_1-x' });
    const fallback = encodeURIComponent('https://a-b.trycloudflare.com/dolanan.apk');
    expect(html).toContain(`intent://online?host=a-b.trycloudflare.com&amp;port=443&amp;room=ABCD&amp;key=KEY_1-x#Intent;scheme=phonetennis;package=dev.phonetennis.controller;S.browser_fallback_url=${fallback};end`);
    expect(html).toContain('version 1.7');
    expect(html).toContain('with your name and the model of your phone');
  });
  it('says so where nothing is kept', () => {
    const html = joinPageHtml({ host: 'a.example', port: 443, room: 'ABCD', apk: true, key: 'KEY_1-x', kept: 'nothing' });
    expect(html).toContain('Nothing about you or the match is kept');
    expect(html).not.toContain('friend');
  });

  const site = { host: 'a.example', port: 443, room: 'ABCD', apk: true, key: 'KEY_1-x' } as const;
  it('says on the public site what is kept there, and where to read more', () => {
    const html = joinPageHtml({ ...site, kept: 'match' });
    expect(html).toContain('The match is kept without your name.');
    expect(html).toContain('<a href="/kept">What is kept</a>');
    expect(joinPageHtml({ ...site, kept: 'nothing' })).toContain('<a href="/kept">');
    expect(joinPageHtml(site), 'a friend\u2019s computer has no such page').not.toContain('/kept');
  });
  it('speaks Indonesian to whoever does', () => {
    const html = joinPageHtml({ ...site, kept: 'match', lang: 'id' });
    expect(html).toContain('<html lang="id">');
    for (const s of ['Ruang', 'Buka Dolanan', 'Unduh aplikasinya', 'versi 1.7', 'Permainannya disimpan tanpa namamu.', 'Apa yang disimpan']) expect(html, s).toContain(s);
    for (const s of ['Room', 'Open', 'Download', 'kept', 'need'].filter((x) => x !== 'kept')) expect(html, s).not.toContain(`>${s}`);
    expect(joinPageHtml({ ...site, room: null, lang: 'id' })).toContain('Lihat kode ruang di layar besar');
  });
  it('tells an iPhone what there is for it', () => {
    for (const [lang, says] of [['en', 'The app is for Android phones only for now.'], ['id', 'Untuk sekarang aplikasinya hanya untuk ponsel Android.']] as const) {
      const html = joinPageHtml({ ...site, kept: 'match', lang, apple: true });
      expect(html).toContain(says);
      expect(html).not.toContain('intent:');
      expect(html).not.toContain('dolanan.apk');
      expect(html).toContain('ABCD');
    }
  });
});
