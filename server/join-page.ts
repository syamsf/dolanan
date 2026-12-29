import { iconUrl, wordmarkHtml } from '../src/shared/logo.ts';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export interface JoinPageOptions {
  host: string;
  port: number;
  room: string | null;
  apk: boolean;
  /** For a phone that comes over the internet. */
  key?: string;
  /** Where the match is kept then: on the computer of a friend (as when nothing is said), nowhere, or on the public site, without names. */
  kept?: 'friend' | 'nothing' | 'match';
  /** On the public site only: the visitor's language, and whether their phone is one the app does not run on. */
  lang?: 'en' | 'id';
  apple?: boolean;
}

const EN = {
  room: 'Room', open: 'Open Dolanan', ask: 'Ask for the room code on the big screen', app: 'Download the app', noApp: 'APK not built yet — run npm run apk',
  version: 'You need version 1.7 of the app or newer. If the app does not open, download it here and scan the code again.',
  friend: 'The match is kept on your friend\'s computer, with your name and the model of your phone.',
  nothing: 'Nothing about you or the match is kept.', match: 'The match is kept without your name.', what: 'What is kept',
  apple: 'The app is for Android phones only for now. Without one, two people can play with one keyboard: press K in the lobby.',
};
const ID: typeof EN = {
  room: 'Ruang', open: 'Buka Dolanan', ask: 'Lihat kode ruang di layar besar', app: 'Unduh aplikasinya', noApp: 'Aplikasinya belum tersedia',
  version: 'Perlu aplikasi versi 1.7 atau lebih baru. Kalau aplikasinya tidak terbuka, unduh di sini lalu pindai kodenya lagi.',
  friend: 'Permainannya disimpan di komputer temanmu, dengan nama dan model ponselmu.',
  nothing: 'Tidak ada yang disimpan tentang kamu atau permainannya.', match: 'Permainannya disimpan tanpa namamu.', what: 'Apa yang disimpan',
  apple: 'Untuk sekarang aplikasinya hanya untuk ponsel Android. Tanpa itu, dua orang bisa main di satu papan ketik: tekan K di lobi.',
};

/** The page a phone lands on from the QR code: opens the app, or points at the APK download. */
export function joinPageHtml(o: JoinPageOptions): string {
  const online = o.key !== undefined;
  const w = o.lang === 'id' ? ID : EN;
  const kept = o.kept ?? 'friend';
  const apkUrl = online ? `https://${o.host}${o.port === 443 ? '' : `:${o.port}`}/dolanan.apk` : `http://${o.host}:${o.port}/dolanan.apk`;
  // An app from before 1.7 does not know `online`: its phone goes on to the download.
  const intent = o.room && !o.apple
    ? `intent://${online ? 'online' : 'join'}?host=${o.host}&port=${o.port}&room=${o.room}${online ? `&key=${o.key}` : ''}#Intent;scheme=phonetennis;package=dev.phonetennis.controller;S.browser_fallback_url=${encodeURIComponent(apkUrl)};end`
    : null;
  const roomBlock = o.room
    ? `<p class="label">${w.room}</p><p class="room">${esc(o.room)}</p>${intent === null ? '' : `
    <a class="btn primary" href="${esc(intent)}">${w.open}</a>`}`
    : `<p>${w.ask}</p>`;
  const apkBlock = o.apple
    ? `<p>${w.apple}</p>`
    : o.apk
    ? `<a class="btn" href="/dolanan.apk">${w.app}</a>`
    : `<p class="note">${w.noApp}</p>`;
  const onlineBlock = online
    ? `${o.apple ? '' : `<p class="note">${w.version}</p>
    `}<p class="note">${w[kept]}${kept === 'friend' ? '' : ` <a href="/kept">${w.what}</a>`}</p>`
    : '';
  return `<!doctype html>
<html lang="${o.lang ?? 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dolanan</title>
<link rel="icon" href="${iconUrl()}">
<style>
  body { font-family: system-ui, sans-serif; background: #0b1b2b; color: #fff; margin: 0; padding: 24px; text-align: center; }
  h1 { margin-top: 32px; font-size: 48px; font-weight: 900; letter-spacing: -.035em; line-height: 1; white-space: nowrap; }
  .label { opacity: .7; margin-bottom: 0; }
  .room { font-size: 56px; font-weight: 700; letter-spacing: .15em; margin: 4px 0 24px; }
  .btn { display: block; margin: 12px auto; max-width: 320px; padding: 16px; border-radius: 12px; background: #24435f; color: #fff; text-decoration: none; font-size: 18px; }
  .btn.primary { background: #2ea043; }
  a { color: inherit; }
  .note { opacity: .7; max-width: 340px; margin-left: auto; margin-right: auto; }
</style>
</head>
<body>
<h1 aria-label="Dolanan">${wordmarkHtml()}</h1>
${roomBlock}
${apkBlock}${onlineBlock && `\n${onlineBlock}`}
</body>
</html>
`;
}
