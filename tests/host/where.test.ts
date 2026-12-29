import { expect, it } from 'vitest';
import { helperUrl, onPhone, whereIs } from '../../src/host/where.ts';

it('knows by the page itself whether this is the public site, and how that is run', () => {
  expect(whereIs({})).toEqual({ site: false, open: false, keeps: false, helper: null });
  expect(whereIs({ site: 'open', keeps: 'yes' })).toEqual({ site: true, open: true, keeps: true, helper: null });
  expect(whereIs({ site: 'closed', keeps: 'no' })).toEqual({ site: true, open: false, keeps: false, helper: null });
});

it('knows the helper by which two homes find each other, if there is one', () => {
  const w = whereIs({ site: 'open', keeps: 'yes', helper: '3478' });
  expect([w.helper, helperUrl(w, 'play.example.com'), helperUrl(whereIs({ site: 'open' }), 'x')]).toEqual([3478, 'stun:play.example.com:3478', null]);
});

it('knows a phone, on which nothing can be played, from everything else', () => {
  const phones = [
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  ];
  const screens = [
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K UR3 Build/STT2) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/7.0 TV Safari/537.36',
  ];
  expect(phones.map(onPhone)).toEqual(phones.map(() => true));
  expect(screens.map(onPhone)).toEqual(screens.map(() => false));
});
