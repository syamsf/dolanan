import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asked, relayRules, siteEnv, Stop } from '../../scripts/deployPlan.ts';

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

describe('the relay', () => {
  const env = { SITE_NAMES: 'play.example.com', SITE_STUN: '3478', SITE_RELAY: '3479', SITE_RELAY_PORTS: '49160-50159', SITE_RELAY_IP: '203.0.113.7' };

  it('is told its port, its other ports and its address', () => {
    expect(siteEnv(env)).toBe('SITE_NAMES=play.example.com\nSITE_STUN=3478\nSITE_RELAY=3479\nSITE_RELAY_PORTS=49160-50159\nSITE_RELAY_IP=203.0.113.7\n');
    expect(siteEnv({ ...env, SITE_RELAY: '' })).toBe('SITE_NAMES=play.example.com\nSITE_STUN=3478\n');
  });

  it('is not sent with ports that cannot be, or too few of them', () => {
    for (const v of ['80', '70000', 'yes', '3478']) expect(() => siteEnv({ ...env, SITE_RELAY: v }), v).toThrow(Stop);
    for (const v of ['', '49160', '50159-49160', '80-2000', '3000-4000', '60000-70000', '49160-49200']) expect(() => siteEnv({ ...env, SITE_RELAY_PORTS: v }), v).toThrow(Stop);
    for (const v of ['', 'play.example.com', '10.0.0.252', '300.1.1.1']) expect(() => siteEnv({ ...env, SITE_RELAY_IP: v }), v).toThrow(Stop);
  });

  it('needs an open firewall, for which there are words to be given on the server', () => {
    expect(asked(['relay-rules'], { DEPLOY_TO: 'a@b.example' }).what).toBe('relay-rules');
    const mine = relayRules(env);
    expect(mine).toContain('sudo ufw allow 3479/udp');
    expect(mine).toContain('sudo ufw allow 49160:50159/udp');
    const beside = relayRules({ ...env, BEHIND: 'proxy_default' });
    expect(beside).not.toContain('ufw');
    expect(beside).toContain('--dports 3479,49160:50159');
    expect(() => relayRules({ SITE_NAMES: 'play.example.com' })).toThrow(Stop);
  });

  it('is let in before the rule that turns all others away, also after a restart, and only once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rules-'));
    const file = join(dir, 'rules.v4');
    writeFileSync(file, '*filter\n:INPUT ACCEPT [0:0]\n-A INPUT -i lo -j ACCEPT\n-A INPUT -j REJECT --reject-with icmp-host-prohibited\n-A FORWARD -j REJECT\nCOMMIT\n');
    const keep = relayRules({ ...env, BEHIND: 'x' }).split('\n').find((l) => l.includes('sudo grep'))!.trim().replaceAll('sudo ', '').replaceAll('/etc/iptables/rules.v4', file);
    for (let i = 0; i < 2; i++) execFileSync('bash', ['-c', keep]);
    expect(readFileSync(file, 'utf8')).toBe('*filter\n:INPUT ACCEPT [0:0]\n-A INPUT -i lo -j ACCEPT\n-A INPUT -p udp -m multiport --dports 3479,49160:50159 -j ACCEPT\n-A INPUT -j REJECT --reject-with icmp-host-prohibited\n-A FORWARD -j REJECT\nCOMMIT\n');
    rmSync(dir, { recursive: true });
  });
});

describe('what is done on the server for the relay', () => {
  /** The functions of on-server.sh in a folder like the one there; `docker` and `ss` find nothing. */
  const server = (site: string, word: string): { dir: string; run(): string; secrets(): string; settings(): string | null } => {
    const dir = mkdtempSync(join(tmpdir(), 'srv-'));
    mkdirSync(join(dir, 'releases', 'new', 'deploy'), { recursive: true });
    mkdirSync(join(dir, 'releases', 'old', 'deploy'), { recursive: true });
    writeFileSync(join(dir, 'releases', 'new', 'deploy', 'relay.yaml'), '');
    writeFileSync(join(dir, 'site.env'), site);
    writeFileSync(join(dir, 'secrets.env'), 'SITE_PASS=x\n', { mode: 0o600 });
    const functions = readFileSync('deploy/on-server.sh', 'utf8').split('\ncase "${1:-}"')[0]!.replace('cd /srv/dolanan', `cd ${dir}`);
    writeFileSync(join(dir, 'try.sh'), `${functions}\ndocker() { :; }\nss() { :; }\nip() { echo "1.1.1.1 via 10.0.0.1 dev e src 10.0.0.252 uid 1"; }\n${word}\n`);
    const read = (f: string): string | null => { try { return readFileSync(join(dir, f), 'utf8'); } catch { return null; } };
    return { dir, run: () => execFileSync('bash', [join(dir, 'try.sh')], { encoding: 'utf8' }), secrets: () => read('secrets.env')!, settings: () => read('relay/turnserver.conf') };
  };
  const SITE = 'SITE_NAMES=play.example.com, b.example.com\nSITE_RELAY=3479\nSITE_RELAY_PORTS=49160-50159\nSITE_RELAY_IP=203.0.113.7\n';

  it('makes one secret, keeps it, and writes the settings by it', () => {
    const s = server(SITE, 'relay_ready new');
    s.run();
    const secret = /^SITE_PASS=x\nSITE_RELAY_SECRET=([A-Za-z0-9_-]{32})\n$/.exec(s.secrets())?.[1];
    expect(secret).toBeDefined();
    const first = s.settings()!;
    for (const line of ['listening-port=3479', 'listening-ip=10.0.0.252', 'external-ip=203.0.113.7/10.0.0.252', 'min-port=49160', 'max-port=50159', 'realm=play.example.com', `static-auth-secret=${secret}`, 'denied-peer-ip=0.0.0.0-255.255.255.255', 'allowed-peer-ip=203.0.113.7', 'log-file=/dev/null', 'simple-log']) expect(first.split('\n'), line).toContain(line);
    expect(statSync(join(s.dir, 'relay')).mode & 0o777).toBe(0o700);
    expect(statSync(join(s.dir, 'secrets.env')).mode & 0o777).toBe(0o600);
    s.run();
    expect([s.settings(), s.secrets().match(/SITE_RELAY_SECRET/g)!.length]).toEqual([first, 1]);
    rmSync(s.dir, { recursive: true });
  });

  it('does nothing without one, nor for a version that has none', () => {
    for (const [site, version] of [['SITE_NAMES=play.example.com\n', 'new'], [SITE, 'old']] as const) {
      const s = server(site, `relay_ready ${version}`);
      s.run();
      expect([s.settings(), s.secrets()], version).toEqual([null, 'SITE_PASS=x\n']);
      rmSync(s.dir, { recursive: true });
    }
  });

  it('starts the game also when the relay does not', () => {
    const s = server(SITE, `lay_out() { :; }
well() { :; }
box() { echo "box $*"; case "$*" in *relay*) return 1 ;; esac; }
BOX=releases/new/deploy start_version new && echo STARTED
BOX=releases/new/deploy fetch new && echo FETCHED`);
    writeFileSync(join(s.dir, 'open.env'), '');
    const said = s.run().split('\n');
    expect(said).toContain('STARTED');
    expect(said).toContain('FETCHED');
    expect(said.filter((l) => /relay/i.test(l) && !l.startsWith('box')).length, 'and says so, both times').toBe(2);
    rmSync(s.dir, { recursive: true });
  });

  it('takes the container along only where both the settings and the version have it', () => {
    const files = (site: string, version: string): string => {
      const s = server(site, `docker() { echo "$*"; }\nBOX=releases/${version}/deploy box ${version} up`);
      writeFileSync(join(s.dir, 'open.env'), '');
      const said = s.run();
      rmSync(s.dir, { recursive: true });
      return said;
    };
    expect(files(SITE, 'new')).toContain('relay.yaml');
    expect(files(SITE, 'old')).not.toContain('relay.yaml');
    expect(files('SITE_NAMES=a.example.com\n', 'new')).not.toContain('relay.yaml');
  });
});
