import { expect, it } from 'vitest';
import { asked, siteEnv, Stop } from '../../scripts/deployPlan.ts';

const env = { DEPLOY_TO: 'dolanan@203.0.113.7', SITE_NAMES: 'play.example.com' };

it('knows what it is asked for', () => {
  expect(asked([], env)).toEqual({ what: 'deploy', to: env.DEPLOY_TO, wait: 600 });
  expect(asked(['now'], env)).toEqual({ what: 'deploy', to: env.DEPLOY_TO, wait: 0 });
  expect(asked(['back'], env)).toEqual({ what: 'back', to: env.DEPLOY_TO, wait: 600 });
  expect(asked(['back', 'now'], env)).toEqual({ what: 'back', to: env.DEPLOY_TO, wait: 0 });
  expect(asked(['setup', 'root@203.0.113.7'], {})).toEqual({ what: 'setup', to: 'root@203.0.113.7', wait: 0 });
  expect(asked(['restore', 'copies/x.dump'], env)).toMatchObject({ what: 'restore', file: 'copies/x.dump' });
  expect(() => asked(['restore'], env)).toThrow(/copies/);
  for (const what of ['status', 'open', 'close', 'link', 'copy'] as const) expect(asked([what], env).what).toBe(what);
});

it('stops with a sentence for what it cannot do', () => {
  expect(() => asked(['setup'], env)).toThrow(/root@/);
  expect(() => asked(['fly'], env)).toThrow(/status/);
  expect(() => asked([], {})).toThrow(/DEPLOY_TO/);
  for (const to of ['203.0.113.7', 'dolanan@x y', 'dolanan@x;rm', '-oProxyCommand=x@y']) expect(() => asked([], { DEPLOY_TO: to }), to).toThrow(Stop);
});

it('sends the site\u2019s settings, and no secret', () => {
  expect(siteEnv({ ...env, SITE_ROOMS: '50', SITE_PASS: 'mine', SITE_OPEN: 'yes', SITE_DB: 'x', PATH: '/bin', POSTGRES_PASSWORD: 'p' })).toBe('SITE_NAMES=play.example.com\nSITE_ROOMS=50\n');
  expect(siteEnv({ ...env, SITE_STUN: '3478' })).toBe('SITE_NAMES=play.example.com\nSITE_STUN=3478\n');
  for (const v of ['80', '70000', '3478/tcp', 'yes']) expect(() => siteEnv({ ...env, SITE_STUN: v }), v).toThrow(Stop);
  expect(siteEnv({ SITE_NAMES: 'a.example.com,  b.example.com' })).toBe('SITE_NAMES=a.example.com, b.example.com\n');
  for (const names of [undefined, '', 'https://a.example.com', 'a b', 'a.example.com { }', 'a.example.com\nX=1', 'localhost']) expect(() => siteEnv({ SITE_NAMES: names }), String(names)).toThrow(Stop);
  expect(() => siteEnv({ ...env, SITE_ROOMS: '5; x' })).toThrow('SITE_ROOMS');
});

it('sends the inner network of the server, if it is a private one', () => {
  for (const front of ['10.99.5', '10.0.0', '172.16.0', '172.31.255', '192.168.77']) expect(siteEnv({ ...env, FRONT: front }), front).toBe(`SITE_NAMES=play.example.com\nFRONT=${front}\n`);
  for (const front of ['8.8.8', '172.15.0', '172.32.0', '192.169.1', '10.256.1', '10.1.999', '10.01.1', '10.99', '10.99.5.0', '10.99.5.0/24', '10.99.5\nX=1', '10.99.5\n', ' 10.99.5', 'x']) expect(() => siteEnv({ ...env, FRONT: front }), front).toThrow(/FRONT/);
  expect(siteEnv({ ...env, FRONT: '' })).toBe('SITE_NAMES=play.example.com\n');
});

it('says behind whose web server it stands, on a server that has other things on it', () => {
  expect(siteEnv({ ...env, BEHIND: 'nginx-proxy-manager_default' })).toBe('SITE_NAMES=play.example.com\nBEHIND=nginx-proxy-manager_default\n');
  expect(siteEnv({ ...env, BEHIND: 'web', FRONT: '10.99.5' }), 'then it has no inner network of its own').toBe('SITE_NAMES=play.example.com\nBEHIND=web\n');
  for (const name of ['a b', '-f', 'x;y', 'x\nY=1', 'host', 'none', 'bridge']) expect(() => siteEnv({ ...env, BEHIND: name }), name).toThrow(/BEHIND/);
  expect(asked(['setup', 'ubuntu@lab-1'], {})).toMatchObject({ to: 'ubuntu@lab-1' });
});
