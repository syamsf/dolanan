import { iconUrl, wordmarkHtml } from '../src/shared/logo.ts';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export interface JoinPageOptions {
  host: string;
  port: number;
  room: string | null;
  apk: boolean;
}

/** The page a phone lands on from the QR code: opens the app, or points at the APK download. */
export function joinPageHtml(o: JoinPageOptions): string {
  const apkUrl = `http://${o.host}:${o.port}/dolanan.apk`;
  const intent = o.room
    ? `intent://join?host=${o.host}&port=${o.port}&room=${o.room}#Intent;scheme=phonetennis;package=dev.phonetennis.controller;S.browser_fallback_url=${encodeURIComponent(apkUrl)};end`
    : null;
  const roomBlock = o.room
    ? `<p class="label">Room</p><p class="room">${esc(o.room)}</p>
    <a class="btn primary" href="${esc(intent!)}">Open Dolanan</a>`
    : '<p>Ask for the room code on the big screen</p>';
  const apkBlock = o.apk
    ? '<a class="btn" href="/dolanan.apk">Download the app</a>'
    : '<p class="note">APK not built yet — run npm run apk</p>';
  return `<!doctype html>
<html lang="en">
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
  .note { opacity: .7; }
</style>
</head>
<body>
<h1 aria-label="Dolanan">${wordmarkHtml()}</h1>
${roomBlock}
${apkBlock}
</body>
</html>
`;
}
