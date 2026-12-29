import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { request } from 'node:https';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { save } from '../tests/shared/matchData.ts';

/**
 * A server to practise on, on this computer: `npm run practice -- up [ubuntu]`, `down`, `check`, `deploy-check`. A virtual machine with 2 cores and 2 GB, as a provider hands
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
  const r = spawnSync(process.execPath, ['--experimental-transform-types', '--no-warnings', join(root, 'scripts', 'deploy.ts'), ...a], { cwd: root, encoding: 'utf8', env: { ...process.env, DEPLOY_SSH_CONFIG: CONFIG, DEPLOY_TO: 'dolanan@practice' }, maxBuffer: 1 << 26 });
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
type Broken = false | true | 'unread' | 'compose' | 'db';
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
  else if (broken) writeFileSync(join(folder, 'site.js'), 'throw new Error("this version is broken");\n');
  return folder;
}
const settings = (n: number, more: Record<string, string> = {}, broken: Broken = false): NodeJS.ProcessEnv => ({
  ...process.env, DEPLOY_SSH_CONFIG: CONFIG, DEPLOY_TO: 'dolanan@practice', SITE_NAMES: SITE, CADDY_EXTRA: 'local_certs', DEPLOY_YES: '1', SITE_AT: '10.78.0.2', SITE_CERT: 'any', ...(n ? { DEPLOY_FROM: release(n, broken), DEPLOY_VERSION: `v${n}` } : {}), ...more,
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what = 'up', arg] = process.argv.slice(2);
  if (what === 'down') down();
  else if (what === 'up') {
    await up(arg as System | undefined);
    console.log(`It is there: DEPLOY_SSH_CONFIG=${CONFIG} npm run deploy -- setup root@practice`);
  } else if (what === 'deploy-check') {
    await deployCheck();
    console.log(bad ? `${bad} FAILED` : 'all of it holds');
    process.exit(bad ? 1 : 0);
  } else if (what === 'check') {
    for (const base of arg ? [arg as System] : (['debian', 'ubuntu'] as const)) await setupCheck(base);
    if (bad === 0) down();
    console.log(bad ? `${bad} FAILED; the practice server is left as it is` : 'all of it holds');
    process.exit(bad ? 1 : 0);
  }
}
