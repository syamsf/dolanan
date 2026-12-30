import { execFileSync, spawnSync } from 'node:child_process';
import { resolve4 } from 'node:dns/promises';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from '../server/db.ts';
import { asked, relayRules, siteEnv, Stop } from './deployPlan.ts';
import { remote, type Remote } from './remote.ts';

/** `npm run deploy`: the public site on its server. See "Your own public server" in the README. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = existsSync(join(root, '.env')) ? parseEnv(readFileSync(join(root, '.env'), 'utf8')) : {};
const env: Record<string, string | undefined> = { ...file, ...process.env };
const HERE = '/srv/dolanan';

/** A server that has other things on it gets a folder, secrets and a nightly copy. Its firewall, SSH, packages and Docker stay as they are. */
async function setupBeside(to: string, behind: string): Promise<void> {
  siteEnv({ ...env, SITE_NAMES: env.SITE_NAMES ?? 'play.example.com' });
  const script = readFileSync(join(root, 'deploy', 'setup.sh'), 'utf8');
  if (await remote(to).show(`sudo -n bash -s beside ${behind}`, script) !== 0) throw new Stop('The server is not ready. Nothing else there was changed.');
  console.log(`\nNow write into .env here:\n  DEPLOY_TO=${to}\n  SITE_NAMES=<the name of the site, such as play.example.com>\nthen: npm run deploy\nand let the web server there lead that name to http://dolanan:5180, with websockets.`);
}

/** Makes a fresh server ready, and shuts the door behind itself only once the new key works. */
async function setup(to: string): Promise<void> {
  const server = remote(to);
  const script = readFileSync(join(root, 'deploy', 'setup.sh'), 'utf8');
  const half = async (s: Remote, which: string): Promise<void> => {
    if (await s.show(`${s.to.startsWith('root@') ? '' : 'sudo -n '}bash -s ${which}`, script) !== 0) throw new Stop('The server is not ready. The same command can be given again: it goes on from where it stopped.');
  };
  // The port that we came by stays open too, whatever the server says of itself.
  await half(server, 'first "${SSH_CONNECTION##* }"');
  const mine = remote(to.replace(/^[^@]+/, 'dolanan'));
  if (mine.run('docker version >/dev/null && echo in').stdout.trim() !== 'in') {
    throw new Stop(`${mine.to} does not let this laptop in yet, so SSH stays as it was, and ${to} still works.`);
  }
  await half(mine, 'second');
  console.log(`\nNow write into .env here:\n  DEPLOY_TO=${mine.to}\n  SITE_NAMES=<the name of the site, such as play.example.com>\nand then: npm run deploy`);
}

/** Builds what is committed. The practice server gets a folder and a name for it instead (DEPLOY_FROM, DEPLOY_VERSION). */
function built(): { folder: string; version: string } {
  if (env.DEPLOY_FROM && env.DEPLOY_VERSION) return { folder: env.DEPLOY_FROM, version: env.DEPLOY_VERSION };
  const git = (...a: string[]): string => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain').split('\n').some((l) => l && !/^\?\? (dist-apk|node_modules)\/?$/.test(l))) throw new Stop('There are changes or new files that are not committed: nobody could say later what runs there.');
  if (spawnSync('npx', ['tsc', '--noEmit'], { cwd: root, stdio: 'inherit' }).status !== 0) throw new Stop('The type check failed.');
  if (spawnSync('node', ['scripts/build-site.mjs'], { cwd: root, stdio: 'inherit' }).status !== 0) throw new Stop('The build failed.');
  const folder = join(root, 'dist-site');
  return { folder, version: readFileSync(join(folder, 'version'), 'utf8').trim() };
}

function ready(server: Remote): void {
  const r = server.run(`test -s ${HERE}/secrets.env && command -v docker >/dev/null && echo ready`);
  if (r.stdout.trim() !== 'ready') throw new Stop(`${server.to}: ${r.stderr.trim().split('\n').at(-1) || 'the server is not set up'}. First: npm run deploy -- setup root@<address>`);
}
/** The relay tells everyone where it is: at the address that the site's name leads to, unless .env says another. */
async function findRelay(): Promise<void> {
  const name = env.SITE_NAMES?.split(',')[0]?.trim();
  if (!env.SITE_RELAY || env.SITE_RELAY_IP || !name) return;
  const all = await resolve4(name).catch(() => []);
  if (all.length !== 1) throw new Stop(`${name} leads to ${all.length === 0 ? 'no address' : 'more than one address'}: put that of the server into .env, such as SITE_RELAY_IP=203.0.113.7`);
  env.SITE_RELAY_IP = all[0]!;
}

/** Our words for the server, and the settings of the site. */
function sendWords(server: Remote): void {
  const said = server.run(`cd ${HERE} && cat > site.new && { cmp -s site.new site.env && rm site.new || mv site.new site.env; } && { test -f open.env || echo SITE_OPEN=no > open.env; }`, { input: siteEnv(env) });
  if (said.status !== 0 || !server.send([join(root, 'deploy', 'on-server.sh')], `${HERE}/bin/`)) throw new Stop(`${server.to} took nothing: ${said.stderr.trim()}`);
}

/** Begins something there, and shows how it goes, also over a line that breaks: it goes on without us. */
async function work(server: Remote, wait: number, ...word: string[]): Promise<void> {
  const begun = server.run(`WAIT=${wait} bash ${HERE}/bin/on-server.sh start ${word.join(' ')}`);
  if (begun.status !== 0) throw new Stop(begun.stderr.trim() || 'It did not begin.');
  for (let tries = 0; ; tries++) {
    const code = await server.show(`bash ${HERE}/bin/on-server.sh follow`);
    if (code === 0) return;
    if (code !== 255 || tries >= 20) throw new Stop('It did not work.');
    console.log('The line to the server broke. It goes on there; looking again...');
    await new Promise((r) => { setTimeout(r, 3000); });
  }
}

async function sure(question: string): Promise<boolean> {
  if (env.DEPLOY_YES === '1') return true;
  if (!process.stdin.isTTY) return false;
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const said = await ask.question(`${question} (yes/no) `);
  ask.close();
  return said.trim() === 'yes';
}

try {
  const { what, to, wait, file: copy } = asked(process.argv.slice(2), env);
  const server = remote(to);
  if (['deploy', 'open', 'close'].includes(what)) await findRelay();
  if (what === 'relay-rules') console.log(relayRules(env));
  else if (what === 'setup') await (env.BEHIND ? setupBeside(to, env.BEHIND) : setup(to));
  else if (what === 'deploy') {
    siteEnv(env); // before all the work
    const { folder, version } = built();
    ready(server);
    sendWords(server);
    console.log(`Sending ${version} to ${to}`);
    // What is the same as in a version that is there already does not go over the line again.
    const others = server.run(`ls -t ${HERE}/releases | head -3`).stdout.split('\n').filter((v) => v && v !== version);
    if (!server.send([`${folder}/`], `${HERE}/releases/${version}/`, '--delete', '--checksum', ...others.map((v) => `--link-dest=../${v}`))) throw new Stop('It could not be sent. What runs there goes on.');
    await work(server, wait, 'update', version);
    console.log('Looking at it from outside:');
    if (spawnSync(process.execPath, ['--experimental-transform-types', '--no-warnings', join(root, 'scripts', 'site-check.ts')], { cwd: root, stdio: 'inherit' }).status !== 0) console.log('The new version runs, but not all is as it should be.');
  } else {
    ready(server);
    if (what === 'back') await work(server, wait, 'back');
    else if (what === 'copy') {
      await work(server, 0, 'copy');
      const last = server.run(`ls -t ${HERE}/copies/20*.dump | head -1`).stdout.trim();
      mkdirSync(join(root, 'copies'), { recursive: true });
      if (!last || !server.fetch(last, `${join(root, 'copies')}/`)) throw new Stop('It is there, but could not be brought here.');
      console.log(`It is here too: copies/${last.split('/').at(-1)}`);
    } else if (what === 'restore') {
      if (!existsSync(copy!)) throw new Stop(`There is no ${copy}`);
      if (!(await sure(`All matches on the server are then those of ${copy}. Put it back?`))) throw new Stop('Nothing was changed.');
      if (!server.send([copy!], `${HERE}/copies/in.dump`, '--chmod=F600')) throw new Stop('It could not be sent.');
      await work(server, 0, 'restore');
    }
    else if (what === 'open' || what === 'close') {
      if (what === 'open' && !(await sure('Anyone who finds the site can then start a game there. Open it?'))) throw new Stop('It stays closed.');
      sendWords(server);
      const set = server.run(`bash ${HERE}/bin/on-server.sh set-open ${what === 'open' ? 'yes' : 'no'}`);
      if (set.status !== 0) throw new Stop(`Nothing was changed: ${set.stderr.trim()}`);
      await work(server, wait, 'renew');
      console.log(what === 'open' ? 'The site is open to everyone.' : 'The site is closed: only who has your link can start a game.');
    } else process.exitCode = await server.show(`bash ${HERE}/bin/on-server.sh ${what}`);
  }
} catch (err) {
  if (!(err instanceof Stop)) throw err;
  console.error(err.message);
  process.exit(1);
}
