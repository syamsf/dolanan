import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownAddress, OWN_PORT } from './online.ts';
import { parseEnv } from './db.ts';
import { siteSettings } from './settings.ts';
import { openSite, sitePass } from './site.ts';

/** `npm run site`: the public site on this computer, where a tunnel of one's own already leads. `SITE_PORT`: another port, for trying it out here. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pass = sitePass(root);
const settings = siteSettings({ ...parseEnv(readFileSync(join(root, '.env'), 'utf8')), ...process.env }, pass);
const port = Number(process.env.SITE_PORT ?? OWN_PORT);
const site = await openSite({ dist: join(root, 'dist'), apk: join(root, 'dist-apk', 'dolanan.apk'), port, settings });
const at = port === OWN_PORT ? ownAddress(root) ?? `http://localhost:${port}` : `http://localhost:${port}`;
console.log(settings.open ? `Open to everyone: ${at}` : `Open ${at}/#try=${pass}`);
console.log(settings.db ? `Matches are kept in the database ${settings.db}, without names.` : 'Nothing is kept.');
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    site.close();
    setTimeout(() => process.exit(0), 1200).unref();
  });
}
