import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { request } from 'node:https';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { save } from '../tests/shared/matchData.ts';
import type { RelayPass } from '../src/shared/protocol.ts';
import { askRelay } from './turn.ts';

/**
 * A server to practise on, on this computer: `npm run practice -- up [ubuntu]`, `down`, `check`, `deploy-check`, `beside-check`, `relay-check`. A virtual machine with 2 cores and 2 GB, as a provider hands
 * one over: with root, one key, and passwords allowed. It cannot reach this computer; its disk and all it needs are in .practice/ and in one container.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const NAME = 'dolanan-practice';
const HOME = join(root, '.practice');
/** For DEPLOY_SSH_CONFIG: `root@practice`, `dolanan@practice`. */
export const CONFIG = join(HOME, 'ssh_config');
/** The systems, as their makers offer them for servers. */
const SYSTEMS = {
  debian: { at: 'https://cloud.debian.org/images/cloud/trixie/latest/', file: 'debian-13-genericcloud-amd64.qcow2', sums: 'SHA512SUMS', by: 'sha512' },
  ubuntu: { at: 'https://cloud-images.ubuntu.com/releases/noble/release/', file: 'ubuntu-24.04-server-cloudimg-amd64.img', sums: 'SHA256SUMS', by: 'sha256' },
} as const;
type System = keyof typeof SYSTEMS;
/** What .env says of the real server is not for this one. */
const NOT_MINE = Object.fromEntries(['BEHIND', 'FRONT', 'SITE_ROOMS', 'SITE_ROOMS_EACH', 'SITE_CONNECTIONS', 'SITE_CONNECTIONS_EACH', 'SITE_IDLE_MINUTES', 'SITE_MATCHES', 'SITE_DB_MB', 'SITE_STUN', 'SITE_RELAY', 'SITE_RELAY_PORTS', 'SITE_RELAY_IP'].map((k) => [k, '']));
const docker = (...a: string[]): string => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
/** In it, as root. */
export const inside = (script: string): { status: number; out: string } => {
  const r = login('dolanan') ? ssh('dolanan', `sudo -n bash -c ${quoted(script)}`) : ssh('root', script);
  return { status: r.status ?? 1, out: (r.stdout + r.stderr).trim() };
};
const quoted = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;
export const address = (): string => docker('inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', NAME);

export function down(): void {
  if (docker('ps', '-aq', '--filter', `name=^${NAME}$`)) docker('rm', '-f', '-v', NAME);
  if (docker('network', 'ls', '-q', '--filter', `name=^${NAME}$`)) docker('network', 'rm', NAME);
  for (const f of ['key', 'key.pub', 'known_hosts', 'ssh_config', 'seed']) rmSync(join(HOME, f), { recursive: true, force: true });
}

/** The system's disk, fetched once and compared with what its makers say it is. */
function image(system: System): string {
  const { at, file, sums, by } = SYSTEMS[system];
  const path = join(HOME, 'images', `${system}.qcow2`);
  if (existsSync(path)) return path;
  mkdirSync(dirname(path), { recursive: true });
  console.log(`Fetching ${system} (once)...`);
  execFileSync('curl', ['-fsSL', '--retry', '3', '-C', '-', '-o', `${path}.part`, at + file]);
  const want = execFileSync('curl', ['-fsSL', '--retry', '3', at + sums], { encoding: 'utf8' }).split('\n').find((l) => l.endsWith(file))?.split(/\s+/)[0];
  const is = execFileSync(`${by}sum`, [`${path}.part`], { encoding: 'utf8' }).split(' ')[0];
  if (!want || want !== is) throw new Error(`${file} is not what its makers say it is`);
  renameSync(`${path}.part`, path);
  return path;
}

export async function up(system: System = 'debian'): Promise<void> {
  down();
  const disk = image(system);
  docker('build', '-q', '-t', NAME, join(root, 'deploy', 'practice'));
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'practice', '-f', join(HOME, 'key')]);
  const key = readFileSync(join(HOME, 'key.pub'), 'utf8').trim();
  mkdirSync(join(HOME, 'seed'));
  writeFileSync(join(HOME, 'seed', 'meta-data'), `instance-id: practice-${Date.now()}\nlocal-hostname: practice\n`);
  writeFileSync(join(HOME, 'seed', 'network-config'), 'version: 2\nethernets:\n  n:\n    match: { macaddress: "52:54:00:77:00:02" }\n    addresses: [10.77.0.2/24]\n    routes: [{ to: 0.0.0.0/0, via: 10.77.0.1 }]\n    nameservers: { addresses: [1.1.1.1, 8.8.8.8] }\n');
  writeFileSync(join(HOME, 'seed', 'user-data'), `#cloud-config\ndisable_root: false\nssh_pwauth: true\nssh_authorized_keys: ["${key}"]\nusers:\n  - name: root\n    ssh_authorized_keys: ["${key}"]\nchpasswd: { expire: false, users: [{ name: root, password: practice, type: text }] }\nruncmd:\n  - "printf 'PermitRootLogin yes\\nPasswordAuthentication yes\\n' > /etc/ssh/sshd_config.d/50-provider.conf; systemctl restart ssh"\n`);
  // Not one of the networks that Docker gives itself: the machine has a Docker too, and would take us for one of its own.
  docker('network', 'create', '--subnet', '10.78.0.0/24', NAME);
  docker('run', '-d', '--name', NAME, '--network', NAME, '--device', '/dev/kvm', '--device', '/dev/net/tun', '--cap-add', 'NET_ADMIN', '--sysctl', 'net.ipv4.ip_forward=1',
    '-v', `${disk}:/images/base.qcow2:ro`, '-v', `${join(HOME, 'seed')}:/seed:ro`, '-v', '/vm', NAME);
  writeFileSync(CONFIG, `Host practice\n  HostName ${address()}\n  IdentityFile ${join(HOME, 'key')}\n  IdentitiesOnly yes\n  UserKnownHostsFile ${join(HOME, 'known_hosts')}\n  LogLevel ERROR\n`);
  await back('root'); // in its first minute, when it is still busy with itself: so it is with a rented one too
}
/** Waits until somebody gets in. */
export async function back(user: string, script = 'echo in'): Promise<void> {
  for (let i = 0; i < 120; i++) {
    if (ssh(user, script).stdout?.trim() === 'in') return;
    await sleep(1000);
  }
  throw new Error(`the practice server does not answer; its console: docker exec ${NAME} tail /vm/console.log`);
}
const ssh = (user: string, script: string, ...o: string[]) => spawnSync('ssh', ['-F', CONFIG, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=5', ...o, `${user}@practice`, script], { encoding: 'utf8' });
export const login = (user: string): boolean => ssh(user, 'echo in').stdout?.trim() === 'in';
/** `npm run deploy -- ...` against it. */
export const deploy = (...a: string[]): { status: number; out: string } => {
  const r = spawnSync(process.execPath, ['--experimental-transform-types', '--no-warnings', join(root, 'scripts', 'deploy.ts'), ...a], { cwd: root, encoding: 'utf8', env: { ...process.env, ...NOT_MINE, DEPLOY_SSH_CONFIG: CONFIG, DEPLOY_TO: 'dolanan@practice' }, maxBuffer: 1 << 26 });
  return { status: r.status ?? 1, out: r.stdout + r.stderr };
};

let bad = 0;
export async function holds(what: string, ok: () => unknown): Promise<void> {
  let good = false;
  let why = '';
  try { good = Boolean(await ok()); } catch (err) { why = `: ${(err as Error).message.split('\n')[0]}`; }
  if (!good) bad++;
  console.log(`${good ? 'ok    ' : 'FAILED'} ${what}${why}`);
}

/** What `setup` promises. */
async function setupCheck(base: System): Promise<void> {
  await up(base);
  console.log(`— ${base}`);
  ssh('root', 'cloud-init status --wait; timedatectl set-timezone Asia/Jakarta');
  await holds('as it comes, root gets in with a key, and passwords are asked for', () => login('root') && /password/.test(ssh('root', 'true', '-o', 'PubkeyAuthentication=no').stderr));
  // As if something kept the new user out.
  inside("echo 'DenyUsers dolanan' > /etc/ssh/sshd_config.d/99-odd.conf && systemctl reload ssh");
  const first = deploy('setup', 'root@practice');
  await holds('when the new key does not get in, SSH stays as it was', () => { if (first.status === 0 || !first.out.includes('still works')) throw new Error(first.out.trim().split('\n').slice(-3).join(' | ')); return login('root') && !existsInside('/etc/ssh/sshd_config.d/00-dolanan.conf'); });
  inside('rm /etc/ssh/sshd_config.d/99-odd.conf && systemctl reload ssh');
  const second = deploy('setup', 'root@practice');
  await holds('then it is made ready', () => { if (second.status !== 0) throw new Error(second.out.trim().split('\n').slice(-3).join(' | ')); return login('dolanan'); });
  await holds('root and passwords do not get in any more', () => !login('root') && !/password/.test(ssh('dolanan', 'true', '-o', 'PubkeyAuthentication=no').stderr + ssh('root', 'true', '-o', 'PubkeyAuthentication=no').stderr));
  await holds('the firewall lets in 22, 80 and 443, and nothing else', () => {
    const rules = inside('ufw status verbose').out;
    const open = [...rules.matchAll(/^(\S+)\s+ALLOW IN/gm)].map((m) => m[1]);
    return rules.includes('Status: active') && rules.includes('deny (incoming)') && String([...new Set(open)].sort()) === '22/tcp,443/tcp,80/tcp';
  });
  await holds('security updates come by themselves', () => inside('systemctl is-enabled unattended-upgrades').out === 'enabled' && /Unattended-Upgrade "1"/.test(inside('apt-config dump | grep Periodic::Unattended').out) && inside('unattended-upgrade --dry-run 2>&1; echo $?').out.endsWith('0'));
  const secrets = inside('cat /srv/dolanan/secrets.env').out;
  await holds('its clock is that of the plan, wherever it stands', () => inside('date +%Z').out === 'UTC');
  await holds('the secrets are there, for one user only', () => inside('stat -c "%a %U" /srv/dolanan/secrets.env').out === '600 dolanan' && /^POSTGRES_PASSWORD=[\w-]{32}$/m.test(secrets) && /^SITE_PASS=[\w-]{32}$/m.test(secrets));
  await holds('and were not said', () => [...secrets.matchAll(/=([\w-]{32})$/gm)].every((m) => !(first.out + second.out).includes(m[1]!)));
  const files = 'find /etc/ssh /etc/ufw /etc/apt /etc/sudoers.d /home/dolanan /srv/dolanan -type f -printf "%p %T@\\n" | sort | md5sum';
  await holds('there is swap', () => /swapfile/.test(inside('swapon --show').out));
  const before = inside(files).out;
  const third = deploy('setup', 'dolanan@practice');
  await holds('once more, by the new user: nothing is changed', () => { if (third.status !== 0) throw new Error(third.out.trim().split('\n').slice(-3).join(' | ')); return inside(files).out === before && inside('cat /srv/dolanan/secrets.env').out === secrets; });
}
const existsInside = (path: string): boolean => inside(`test -e ${path}`).status === 0;

// ---- a site on it ---------------------------------------------------------------
export const SITE = 'practice.example.com';
const asVisitor = { host: '10.78.0.2', port: 443, servername: SITE, rejectUnauthorized: false };
/** The page of the site there, or what is said in its place. */
export const page = (path = '/'): Promise<{ status: number; body: string }> => new Promise((done) => {
  request({ ...asVisitor, path, headers: { host: SITE }, timeout: 5000 }, (r) => { let body = ''; r.on('data', (d) => { body += d; }).on('end', () => done({ status: r.statusCode!, body })); }).on('error', (e) => done({ status: 0, body: e.message })).end();
});
interface Visitor { heard: any[]; say(m: object): void; close(): void }
const visitors: Visitor[] = [];
export const visitor = (first: object, key?: string): Promise<Visitor> => new Promise((done, fail) => {
  const ws = new WebSocket(`wss://10.78.0.2/ws${key ? `?key=${key}` : ''}`, { servername: SITE, rejectUnauthorized: false, headers: { host: SITE } } as object);
  const v: Visitor = { heard: [], say: (m) => ws.send(JSON.stringify(m)), close: () => ws.terminate() };
  visitors.push(v);
  ws.on('message', (d) => { v.heard.push(JSON.parse(d.toString())); if (v.heard.length === 1) done(v); }).on('error', fail).on('open', () => v.say(first));
});
export const until = async (ok: () => unknown, sec = 60): Promise<boolean> => { for (const end = Date.now() + sec * 1000; Date.now() < end; await sleep(300)) if (await ok()) return true; return false; };

/** A version of the site that says which it is. */
type Broken = false | true | 'unread' | 'compose' | 'db' | 'relay' | 'no relay';
function release(n: number, broken: Broken = false): string {
  const folder = join(HOME, 'versions', String(n));
  rmSync(folder, { recursive: true, force: true });
  cpSync(join(root, 'dist-site'), folder, { recursive: true });
  const index = join(folder, 'dist', 'index.html');
  writeFileSync(index, readFileSync(index, 'utf8').replace('</title>', ` v${n}</title>`));
  const compose = join(folder, 'deploy', 'compose.yaml');
  if (broken === 'unread') writeFileSync(compose, `${readFileSync(compose, 'utf8')}\nnonsense: true\n`);
  else if (broken === 'compose') writeFileSync(compose, readFileSync(compose, 'utf8').replace('cap_add: [NET_BIND_SERVICE]', 'cap_add: [NOT_A_RIGHT]'));
  else if (broken === 'db') writeFileSync(compose, readFileSync(compose, 'utf8').replace('    image: postgres:19.0-trixie\n', '    image: postgres:19.0-trixie\n    command: ["false"]\n'));
  else if (broken === 'relay') writeFileSync(join(folder, 'deploy', 'relay.yaml'), readFileSync(join(folder, 'deploy', 'relay.yaml'), 'utf8').replace('cap_add: [NET_BIND_SERVICE]', 'cap_add: [NOT_A_RIGHT]'));
  else if (broken === 'no relay') rmSync(join(folder, 'deploy', 'relay.yaml')); // as a version from before it
  else if (broken) writeFileSync(join(folder, 'site.js'), 'throw new Error("this version is broken");\n');
  return folder;
}
const settings = (n: number, more: Record<string, string> = {}, broken: Broken = false): NodeJS.ProcessEnv => ({
  ...process.env, ...NOT_MINE, DEPLOY_SSH_CONFIG: CONFIG, DEPLOY_TO: 'dolanan@practice', SITE_NAMES: SITE, CADDY_EXTRA: 'local_certs', DEPLOY_YES: '1', SITE_AT: '10.78.0.2', SITE_CERT: 'any', ...(n ? { DEPLOY_FROM: release(n, broken), DEPLOY_VERSION: `v${n}` } : {}), ...more,
});
let allSaid = '';
/** `npm run deploy -- <args>`, with version `n`, not waited for. */
export function deploying(args: string[], n = 0, more: Record<string, string> = {}, broken: Broken = false): { child: ChildProcess; done: Promise<number>; said(): string } {
  const child = spawn(process.execPath, ['--experimental-transform-types', '--no-warnings', join(root, 'scripts', 'deploy.ts'), ...args], { cwd: root, env: settings(n, more, broken), stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const s of [child.stdout!, child.stderr!]) s.on('data', (d) => { said += d; if (args[0] !== 'link') allSaid += d; });
  return { child, said: () => said, done: new Promise((r) => { child.on('exit', (c) => r(c ?? 1)); }) };
}
const shows = async (n: number): Promise<boolean> => (await page()).body.includes(` v${n}</title>`);

/** The nightly copies, and putting one back. */
async function copyCheck(pass: string): Promise<void> {
  const sql = (q: string): string => inside(`docker exec dolanan-db-1 sh -c 'psql -U "$POSTGRES_USER" site -Atc "${q}"'`).out;
  const host = await visitor({ type: 'host', key: 'a-page-that-keeps-0001', pass });
  const keep = async (n: number): Promise<void> => { host.say({ type: 'saveMatch', ...save({ id: `00000000-0000-4000-8000-00000000000${n}` }) }); await until(() => host.heard.filter((m) => m.type === 'matchSaved' && m.ok).length >= n, 10); };
  for (const n of [1, 2, 3]) await keep(n);
  const rows = 'SELECT string_agg(id::text, chr(32) ORDER BY id) FROM matches';
  const was = sql(rows);
  await holds('there are matches to copy', () => was.split(' ').length === 3);
  await holds('the copy of the night runs by itself, for one user only', () => inside('systemctl start dolanan-copy.service && systemctl is-enabled dolanan-copy.timer && stat -c "%a %U" /srv/dolanan/copies/20*.dump').out === 'enabled\n600 dolanan');
  const brought = deploying(['copy']);
  await brought.done;
  const file = /copies\/(20\S+\.dump)$/m.exec(brought.said())?.[1] ?? '';
  await holds('one can be had here', () => file !== '' && existsSync(join(root, 'copies', file)));
  sql('DELETE FROM matches');
  await holds('what is gone comes back from it', async () => { const back = deploying(['restore', join('copies', file)]); if ((await back.done) !== 0) throw new Error(back.said()); return sql(rows) === was; });
  await keep(4);
  await holds('and the game goes on storing', () => sql('SELECT count(*) FROM matches') === '4');
  writeFileSync(join(HOME, 'no.dump'), 'this is no copy');
  await holds('something else is not put back', async () => (await deploying(['restore', join(HOME, 'no.dump')]).done) === 1 && sql('SELECT count(*) FROM matches') === '4');
  await holds('7 nights stay of 9', () => { inside('cd /srv/dolanan/copies; f=$(ls 20*.dump); for i in 1 2 3 4 5 6 7 8 9; do cp -p $f 2020-01-0$i.dump; touch -d "2020-01-0$i" 2020-01-0$i.dump; done; chown dolanan:dolanan *.dump; systemctl start dolanan-copy.service'); return inside('ls /srv/dolanan/copies/20*.dump | wc -l').out === '7' && inside(`test -s /srv/dolanan/copies/${file}`).status === 0; });
  await holds('a full disk spoils no copy that is there', () => {
    const sum = inside(`md5sum < /srv/dolanan/copies/${file}`).out;
    inside('mkdir -p /mnt/c && mv /srv/dolanan/copies /srv/dolanan/copies.big && mkdir /srv/dolanan/copies && mount -t tmpfs -o size=12k,uid=$(id -u dolanan),gid=$(id -g dolanan) x /srv/dolanan/copies && cp -p /srv/dolanan/copies.big/2020-01-09.dump /srv/dolanan/copies/ 2>/dev/null; true');
    const failed = inside('systemctl start dolanan-copy.service').status !== 0;
    const left = inside('ls -A /srv/dolanan/copies').out;
    inside('umount /srv/dolanan/copies && rmdir /srv/dolanan/copies && mv /srv/dolanan/copies.big /srv/dolanan/copies');
    return failed && !left.includes('part') && inside(`md5sum < /srv/dolanan/copies/${file}`).out === sum;
  });
  await holds('an old last copy is said loudly', async () => { inside('touch -d "3 days ago" /srv/dolanan/copies/20*.dump'); const s = deploying(['status']); await s.done; inside('touch /srv/dolanan/copies/20*.dump'); return s.said().includes('HOURS OLD'); });
  rmSync(join(root, 'copies', file), { force: true });
}

async function deployCheck(): Promise<void> {
  await up('debian');
  if (deploy('setup', 'root@practice').status !== 0) throw new Error('setup failed');
  const first = deploying([], 1);
  await holds('a first deploy brings the site up', async () => { const ok = (await first.done) === 0; if (!ok) throw new Error(first.said().split('\n').slice(-4).join(' | ')); return until(() => shows(1), 40); });
  const link = deploying(['link']);
  await link.done;
  const pass = /#try=([\w-]+)/.exec(link.said())?.[1] ?? '';
  await holds('it is closed, and the link has the pass', async () => link.said().startsWith(`https://${SITE}/#try=`) && (await visitor({ type: 'host', key: 'a-page-without-a-pass' })).heard[0].why === 'closed' && (await visitor({ type: 'host', key: 'a-page-with-the-pass-0', pass })).heard[0].type === 'roomCreated');

  const player = await visitor({ type: 'host', key: 'a-page-with-the-pass-1', pass });
  const lobby = await visitor({ type: 'host', key: 'a-page-with-the-pass-2', pass });
  player.say({ type: 'playing' });
  const second = deploying([], 2, { DEPLOY_WAIT: '90' });
  await holds('an update tells the lobbies, and waits for a match', async () => (await until(() => lobby.heard.some((m) => m.type === 'updating'))) && (await until(() => second.said().includes('waiting for 1 matches'))) && (await sleep(4000), await shows(1)));
  await holds('meanwhile no new room is made', async () => (await visitor({ type: 'host', key: 'a-page-with-the-pass-3', pass })).heard[0].why === 'updating');
  player.say({ type: 'playing', on: false });
  await holds('once it is over the new version comes', async () => (await second.done) === 0 && (await shows(2)) && player.heard.at(-1).why === 'updating');

  const forever = await visitor({ type: 'host', key: 'a-page-with-the-pass-4', pass });
  forever.say({ type: 'playing' });
  const third = deploying([], 3, { DEPLOY_WAIT: '6' });
  await holds('a match that never ends does not hold it up', async () => (await third.done) === 0 && third.said().includes('long enough') && shows(3));

  const broken = deploying([], 4, {}, true);
  await holds('a version that does not start is undone by itself', async () => (await broken.done) === 1 && broken.said().includes('v3 runs again') && broken.said().includes('this version is broken') && shows(3));

  const last = await visitor({ type: 'host', key: 'a-page-with-the-pass-5', pass });
  last.say({ type: 'playing' });
  const cut = deploying([], 5, { DEPLOY_WAIT: '12' });
  await until(() => cut.said().includes('waiting for'));
  await holds('two at once are not begun', async () => { const other = deploying(['back']); return (await other.done) === 1 && other.said().includes('under way'); });
  cut.child.kill('SIGKILL');
  spawnSync('pkill', ['-f', `ssh.*${CONFIG}`]);
  await holds('when the laptop is gone in the middle, it is finished all the same', () => until(() => shows(5), 90));
  await until(() => inside('test -f /srv/dolanan/log/code').status === 0);
  await holds('and the next one works', async () => (await deploying([], 6).done) === 0 && shows(6));
  await holds('back to the version before', async () => (await deploying(['back', 'now']).done) === 0 && shows(5));
  const deploying7 = deploying([], 7);
  await holds('and forward again', async () => (await deploying7.done) === 0 && shows(7));
  await holds('only the last versions stay', () => { const there = inside('ls /srv/dolanan/releases').out.split('\n'); const images = inside('docker image ls dolanan --format "{{.Tag}}"').out.split('\n'); return there.length <= 4 && images.length <= 4 && there.includes('v7') && there.includes('v5'); });

  const mine = async (n: number): Promise<boolean> => (await visitor({ type: 'host', key: `a-page-with-the-pass-1${n}`, pass })).heard[0].type === 'roomCreated';
  await holds('the same version once more: and there are rooms', async () => (await deploying([], 7).done) === 0 && mine(1));
  const unread = deploying([], 10, {}, 'unread');
  await holds('one that nobody can read stops nothing', async () => (await unread.done) === 1 && !unread.said().includes('starting') && (await shows(7)) && mine(4));
  const odd = deploying([], 8, {}, 'compose');
  await holds('one that fails before the game is replaced: the one before takes rooms again', async () => (await odd.done) === 1 && odd.said().includes('v7 runs again') && (await shows(7)) && mine(2));
  const noDb = deploying([], 9, {}, 'db');
  await holds('a database that does not come up is said loudly', async () => { await noDb.done; const ok = /THE DATABASE/.test(noDb.said()); return ok && (await deploying(['back', 'now']).done) === 0 && (await shows(7)); });
  await holds('it is opened by a word, and closed again', async () => {
    if ((await deploying(['open', 'now']).done) !== 0) return false;
    const anyone = (await visitor({ type: 'host', key: 'a-page-of-anyone-0001' })).heard[0].type === 'roomCreated';
    return anyone && (await deploying(['close', 'now']).done) === 0 && (await visitor({ type: 'host', key: 'a-page-of-anyone-0002' })).heard[0].why === 'closed';
  });
  await holds('closed once more: your link still gets a room', async () => (await deploying(['close', 'now']).done) === 0 && mine(3));
  const front = (): string => inside(`docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' dolanan_front`).out;
  for (const [whose, taken, room] of [['Docker', '172.17.0', 5], ['the server', '10.77.0', 6]] as const) {
    const clash = deploying([], 7, { FRONT: taken });
    await holds(`an inner network that is one of ${whose} already stops nothing`, async () => (await clash.done) === 1 && clash.said().includes('FRONT') && !clash.said().includes('starting') && front() === '10.213.77.0/24' && (await shows(7)) && mine(room));
  }
  await holds('one that is free is taken, and the usual one again', async () => (await deploying([], 7, { FRONT: '10.99.5' }).done) === 0 && front() === '10.99.5.0/24' && (await shows(7)) && (await deploying([], 7).done) === 0 && front() === '10.213.77.0/24' && (await shows(7)) && mine(7));
  await holds('the look from outside after a deploy finds nothing wrong', () => { const said = deploying7.said(); if (!said.includes('as it should be')) throw new Error(said.split('\n').filter((l) => l.startsWith('WRONG')).join(' | ')); return true; });
  await copyCheck(pass);
  const status = deploying(['status']);
  await holds('it says how it is', async () => (await status.done) === 0 && /version: v7 .*\nopen to everyone: no\nhealth: ok\nnow: \{"rooms"/.test(status.said()));
  const secrets = [...inside('cat /srv/dolanan/secrets.env').out.matchAll(/=([\w-]{32})$/gm)].map((m) => m[1]!);
  await holds('no secret was said', () => secrets.length === 2 && secrets.every((x) => !allSaid.includes(x)) && !secrets.some((x) => inside(`cat /srv/dolanan/log/last; docker logs dolanan-game-1 2>&1`).out.includes(x)));
  for (const v of visitors) v.close();
}

/** On a server that has other things on it: a web server with HTTPS, a database, and images nobody uses just now. */
async function besideCheck(): Promise<void> {
  await up('debian');
  const must = (script: string): string => { const r = inside(script); if (r.status !== 0) throw new Error(r.out.split('\n').slice(-4).join(' | ')); return r.out; };
  must('cloud-init status --wait >/dev/null; apt-get -q update >/dev/null 2>&1; apt-get -q -y install rsync curl openssl >/dev/null 2>&1 && command -v rsync >/dev/null && curl -fsSL https://get.docker.com | sh >/dev/null 2>&1; docker compose version');
  // As Nginx Proxy Manager leads a name on, with its websockets.
  must(`mkdir -p /opt/web && cd /opt/web && openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=${SITE} -keyout key.pem -out cert.pem 2>/dev/null
cat > site.conf <<'N'
map $http_upgrade $up { default upgrade; '' close; }
server { listen 80; listen 443 ssl; server_name ${SITE}; ssl_certificate /etc/nginx/conf.d/cert.pem; ssl_certificate_key /etc/nginx/conf.d/key.pem; resolver 127.0.0.11 valid=5s;
  if ($scheme = http) { return 301 https://$host$request_uri; }
  location / { set $server "dolanan"; proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection $up; proxy_set_header Host $host; proxy_set_header X-Real-IP $remote_addr; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_read_timeout 90s; proxy_pass http://$server:5180$request_uri; } }
N
docker network create web >/dev/null; docker run -d --name their-web --network web -p 80:80 -p 443:443 -v /opt/web:/etc/nginx/conf.d:ro nginx:1.29-alpine >/dev/null
docker run -d --name their-db -e POSTGRES_PASSWORD=theirs postgres:17-alpine >/dev/null; docker pull -q postgres:16-alpine >/dev/null; docker pull -q node:24-alpine >/dev/null; printf 'FROM alpine\nRUN echo theirs > /x\n' | docker build -q - >/dev/null`);
  /** Theirs: what runs, their images, the packages, SSH, the firewall but for Docker's own rules, and who there is. */
  const theirs = (): string => must(`docker ps --no-trunc --format '{{.Names}} {{.ID}}' | grep their- | sort; docker image ls -a --no-trunc --format '{{.ID}} {{.Repository}}' | grep -vE 'dolanan|<none>|postgres$' | sort; docker image inspect postgres:16-alpine postgres:17-alpine node:24-alpine --format '{{.Id}}'; docker images -q -f dangling=true --no-trunc | sort
dpkg-query -W | md5sum; sshd -T | md5sum; ls /etc/ssh/sshd_config.d /etc/apt/apt.conf.d; iptables -S INPUT; command -v ufw || echo no ufw; swapon --show; timedatectl show -p Timezone; getent passwd | md5sum`);
  const before = theirs();
  const here = { BEHIND: 'web', DEPLOY_TO: 'root@practice', SITE_ROOMS: '30' };
  const wrong = deploying(['setup', 'root@practice'], 0, { BEHIND: 'nothing-like-it' });
  await holds('a network that is not there is refused, and the ones that are there are named', async () => (await wrong.done) === 1 && /There are: .*web/.test(wrong.said()) && inside('test -e /srv/dolanan').status !== 0);
  const ready = deploying(['setup', 'root@practice'], 0, here);
  await holds('it is made ready', async () => { if ((await ready.done) !== 0) throw new Error(ready.said()); return ready.said().includes('http://dolanan:5180'); });
  await holds('and nothing of theirs has changed', () => theirs() === before);
  const secrets = inside('cat /srv/dolanan/secrets.env').out;
  const twice = deploying(['setup', 'root@practice'], 0, here);
  await holds('a second time changes nothing', async () => (await twice.done) === 0 && inside('cat /srv/dolanan/secrets.env').out === secrets);
  const first = deploying([], 1, here);
  await holds('the site comes up behind their web server', async () => { if ((await first.done) !== 0) throw new Error(first.said().split('\n').slice(-5).join(' | ')); return until(() => shows(1), 40); });
  await holds('and is as it should be from outside', () => { if (!first.said().includes('as it should be')) throw new Error(first.said().split('\n').filter((l) => l.startsWith('WRONG')).join(' | ')); return true; });
  await holds('there is no Caddy of ours, and nothing of ours has a port', () => inside('docker ps -a --format "{{.Names}}|{{.Ports}}" | grep dolanan- | sort').out === 'dolanan-db-1|5432/tcp\ndolanan-game-1|5180/tcp');
  await holds('our database cannot be reached from their network', () => inside('docker exec their-web nc -z -w 2 dolanan-db-1 5432').status !== 0);
  const link = deploying(['link'], 0, here);
  await link.done;
  const pass = /#try=([\w-]+)/.exec(link.said())?.[1] ?? '';
  await holds('with the link one gets a room, over their web server', async () => (await visitor({ type: 'host', key: 'a-page-with-the-pass-0', pass })).heard[0].type === 'roomCreated');
  for (const n of [2, 3, 4, 5]) await holds(`version ${n} takes its place`, async () => (await deploying([], n, here).done) === 0 && shows(n));
  await holds('back to the one before', async () => (await deploying(['back', 'now'], 0, here).done) === 0 && shows(4));
  await holds('the matches can be copied, and by night too', async () => (await deploying(['copy'], 0, here).done) === 0 && inside('systemctl start dolanan-copy.service && systemctl is-enabled dolanan-copy.timer').out === 'enabled');
  await holds('after all that nothing of theirs has changed, nor gone', () => { const now = theirs(); if (now !== before) throw new Error(now.split('\n').filter((l) => !before.includes(l)).concat(before.split('\n').filter((l) => !now.includes(l)).map((l) => `gone: ${l}`)).join(' | ')); return true; });
  const gone = deploying([], 6, { ...here, BEHIND: 'web2' });
  await holds('another network that is not there stops nothing', async () => (await gone.done) === 1 && gone.said().includes('Nothing was changed') && shows(4));
  for (const v of visitors) v.close();
}

/** The relay: it comes, it may fail, and it goes, and the game never minds. */
async function relayCheck(): Promise<void> {
  await up();
  if (deploy('setup', 'root@practice').status !== 0) throw new Error('setup failed');
  // The address that it says is not the one it has, as on a server that a provider gives an address from outside.
  const mine = { SITE_RELAY: '3479', SITE_RELAY_PORTS: '49160-50159', SITE_RELAY_IP: '203.0.113.7', DEPLOY_WAIT: '1' };
  const runs = (): string => inside("docker ps --filter name=dolanan-relay-1 --format '{{.Status}}'").out;
  const pass = async (n: number): Promise<RelayPass | undefined> => {
    const link = deploying(['link']);
    await link.done;
    const v = await visitor({ type: 'host', key: `a-page-that-asks-000${n}`, pass: /#try=([\w-]+)/.exec(link.said())?.[1] ?? '' });
    await until(() => v.heard.some((m) => m.type === 'relay'), 3);
    v.close();
    return v.heard.find((m) => m.type === 'relay');
  };
  await holds('the site comes up without a relay, and tells of none', async () => (await deploying([], 1).done) === 0 && await shows(1) && runs() === '' && await pass(1) === undefined);
  await holds('with its lines in .env it comes along', async () => (await deploying([], 2, mine).done) === 0 && await shows(2) && /^Up/.test(runs()));
  const rules = deploying(['relay-rules'], 0, mine);
  await rules.done;
  const typed = rules.said().split('\n').filter((l) => l.startsWith('  sudo ')).join('\n');
  await holds('it is let in by what one is told to type', () => typed !== '' && inside(typed).status === 0);
  const first = await pass(2);
  // Its outer and its inner address are one to it: so it reaches its own ends without a way out and in again.
  const ask = async (p: RelayPass | undefined): Promise<string> => { const s = await askRelay({ ...p!, ip: '10.78.0.2', peers: ['203.0.113.7', '10.77.0.2', '10.77.0.1', '8.8.8.8', '172.17.0.1'] }); return `${s.relayed} ${s.peers.join()}`; };
  await holds('it knows the password that the game gives, says its outer address, and passes on to nobody else', async () => { const s = await ask(first); if (s !== '203.0.113.7 ok,ok,403,403,403') throw new Error(s); return true; });
  await holds('it writes nothing down', () => inside("docker exec dolanan-relay-1 sh -c 'ls /tmp | grep -v pid; true'; docker logs dolanan-relay-1 2>&1 | grep -E '10[.]78[.]'").out === '');
  const secret = (): string => inside('grep -c SITE_RELAY_SECRET /srv/dolanan/secrets.env; md5sum /srv/dolanan/secrets.env; stat -c %a /srv/dolanan/secrets.env /srv/dolanan/relay').out;
  const was = secret();
  await holds('its secret is one, stays the same, and is for nobody else', async () => (await deploying([], 3, mine).done) === 0 && secret() === was && /^1\n[\s\S]*\n600\n700$/.test(was));
  const broken = deploying([], 4, mine, 'relay');
  await holds('one that cannot start does not stop the game', async () => (await broken.done) === 0 && broken.said().includes('RELAY DOES NOT START') && shows(4));
  await holds('and the next one works', async () => (await deploying([], 5, mine).done) === 0 && /^Up/.test(runs()) && (await ask(await pass(3))).startsWith('203.0.113.7'));
  await holds('a version from before it runs without it', async () => (await deploying([], 6, mine, 'no relay').done) === 0 && await shows(6) && runs() === '');
  await holds('back to the one before brings it again', async () => (await deploying(['back', 'now'], 0, mine).done) === 0 && await shows(5) && /^Up/.test(runs()));
  await holds('without its lines it goes', async () => (await deploying([], 7).done) === 0 && await shows(7) && runs() === '' && await pass(4) === undefined);
  for (const v of visitors) v.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what = 'up', arg] = process.argv.slice(2);
  if (what === 'down') down();
  else if (what === 'up') {
    await up(arg as System | undefined);
    console.log(`It is there: DEPLOY_SSH_CONFIG=${CONFIG} npm run deploy -- setup root@practice`);
  } else if (what === 'deploy-check' || what === 'beside-check' || what === 'relay-check') {
    await (what === 'deploy-check' ? deployCheck() : what === 'relay-check' ? relayCheck() : besideCheck());
    console.log(bad ? `${bad} FAILED` : 'all of it holds');
    process.exit(bad ? 1 : 0);
  } else if (what === 'check') {
    for (const base of arg ? [arg as System] : (['debian', 'ubuntu'] as const)) await setupCheck(base);
    if (bad === 0) down();
    console.log(bad ? `${bad} FAILED; the practice server is left as it is` : 'all of it holds');
    process.exit(bad ? 1 : 0);
  }
}
