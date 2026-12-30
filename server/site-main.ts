import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { dbConfig, parseEnv, type Store } from './db.ts';
import { ownAddress, OWN_PORT } from './online.ts';
import { gameVersion } from './plugin.ts';
import { ask, isOpsWord, OPS_PORT, openOps, Tallies } from './ops.ts';
import { siteSettings } from './settings.ts';
import { openSite, sitePass } from './site.ts';
import { siteStore } from './siteStore.ts';

/**
 * The public site: `npm run site` on this computer, where a tunnel of one's own already leads, or as one built file on a server of its own
 * (vite.site.config.ts), where all it has to know comes from the environment and nothing is written. The environment goes before `.env`.
 * `ask health|counts|drain|finish`: asks the one that runs.
 */
const opsPort = Number(process.env.SITE_OPS_PORT || OPS_PORT);
if (process.argv[2] === 'ask') {
  const word = process.argv[3];
  if (!isOpsWord(word)) {
    console.error('Ask for health, counts, drain or finish.');
    process.exit(1);
  }
  const { ok, text } = await ask(word, opsPort);
  console.log(text);
  process.exit(ok ? 0 : 1);
}
const here = dirname(fileURLToPath(import.meta.url));
const root = existsSync(join(here, 'dist')) ? here : join(here, '..');
const read = (...path: string[]): Record<string, string> => {
  try { return parseEnv(readFileSync(join(root, ...path), 'utf8')); } catch { return {}; }
};
/** On a server: its log is no place for the pass. */
const boxed = Boolean(process.env.SITE_PASS);
const pass = process.env.SITE_PASS || sitePass(root);
const env = { ...read('.env'), ...process.env };
const settings = siteSettings(env, pass);
// At home nobody could reach the helper: only the web comes through the tunnel.
if (!process.env.SITE_LISTEN) settings.stun = settings.relay = null;
const port = Number(process.env.SITE_PORT || OWN_PORT);

/** At home matches go into the container of docker/compose.yaml, into a database of their own. */
async function openStore(name: string): Promise<Store> {
  const cfg = dbConfig(process.env.DB_HOST ? process.env : read('docker', '.env'), name);
  if (!cfg) throw new Error('SITE_DB is set, but the database is not: run npm run db:up first');
  const pool = new pg.Pool(cfg);
  pool.on('error', (err) => console.warn(`[db] ${(err as NodeJS.ErrnoException).code ?? 'lost'}`));
  const store = siteStore(pool, { matches: settings.matches, mb: settings.dbMb });
  await store.ready().catch((err: NodeJS.ErrnoException) => {
    if (err.code === '3D000') throw new Error(`there is no database ${name} yet: docker compose -f docker/compose.yaml exec db sh -c 'createdb -U "$POSTGRES_USER" ${name}'`);
    console.warn(`[db] unavailable: ${err.code ?? 'no code'}. The site runs, and keeps matches once it is there.`);
  });
  return store;
}
const store = settings.db === null ? undefined : await openStore(settings.db);
const version = process.env.SITE_VERSION;
const tallies = new Tallies();
const site = await openSite({
  dist: join(root, 'dist'), apk: join(root, 'dist-apk', 'dolanan.apk'), port, settings, address: process.env.SITE_LISTEN || '127.0.0.1',
  tallies, ...(store ? { store } : {}), version: version ? async () => version : () => gameVersion(root),
});
if (boxed) console.log(`[site] ${version ?? 'no version'} is ${settings.open ? 'open to everyone' : 'closed'}`);
else {
  const at = port === OWN_PORT ? ownAddress(root) ?? `http://localhost:${port}` : `http://localhost:${port}`;
  console.log(settings.open ? `Open to everyone: ${at}` : `Open ${at}/#try=${pass}`);
}
console.log(settings.db ? `Matches are kept in the database ${settings.db}, without names.` : 'Nothing is kept.');
if (boxed) {
  await openOps({ port: opsPort, site });
  setInterval(() => console.log(tallies.line(site.counts())), 3_600_000).unref();
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    site.close();
    setTimeout(() => process.exit(0), 1200);
  });
}
