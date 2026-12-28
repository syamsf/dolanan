import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownAddress, OWN_PORT } from './online.ts';
import { openSite, sitePass } from './site.ts';

/** `npm run site`: the public site on this computer, where a tunnel of one's own already leads. `SITE_PORT`: another port, for trying it out here. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pass = sitePass(root);
const port = Number(process.env.SITE_PORT ?? OWN_PORT);
const site = await openSite({ dist: join(root, 'dist'), apk: join(root, 'dist-apk', 'dolanan.apk'), port, pass });
console.log(`Open ${port === OWN_PORT ? ownAddress(root) ?? `http://localhost:${port}` : `http://localhost:${port}`}/#try=${pass}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    site.close();
    setTimeout(() => process.exit(0), 1200).unref();
  });
}
