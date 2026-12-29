import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownAddress, OWN_PORT } from './online.ts';
import pg from 'pg';
import { dbConfig, parseEnv, type Store } from './db.ts';
import { siteSettings } from './settings.ts';
import { openSite, sitePass } from './site.ts';
import { siteStore } from './siteStore.ts';
import { gameVersion } from './plugin.ts';

/** `npm run site`: the public site on this computer, where a tunnel of one's own already leads. `SITE_PORT`: another port, for trying it out here. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pass = sitePass(root);
const settings = siteSettings({ ...parseEnv(readFileSync(join(root, '.env'), 'utf8')), ...process.env }, pass);
const port = Number(process.env.SITE_PORT ?? OWN_PORT);
/** Matches go into the container of docker/compose.yaml, into a database of their own. */
async function openStore(name: string): Promise<Store> {
  let text = '';
  try { text = readFileSync(join(root, 'docker', '.env'), 'utf8'); } catch { /* said below */ }
  const cfg = dbConfig(parseEnv(text), name);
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
const site = await openSite({ dist: join(root, 'dist'), apk: join(root, 'dist-apk', 'dolanan.apk'), port, settings, ...(store ? { store } : {}), version: () => gameVersion(root) });
const at = port === OWN_PORT ? ownAddress(root) ?? `http://localhost:${port}` : `http://localhost:${port}`;
console.log(settings.open ? `Open to everyone: ${at}` : `Open ${at}/#try=${pass}`);
console.log(settings.db ? `Matches are kept in the database ${settings.db}, without names.` : 'Nothing is kept.');
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    site.close();
    setTimeout(() => process.exit(0), 1200).unref();
  });
}
