// npm run report — what the stored matches say about each player, the AI and the controls.
// npm run report -- --site — the same of the public site's matches (SITE_DB in .env), of everyone together.
import { report } from '../server/report.ts';
import { siteDb, withDb } from './db-open.ts';

const site = process.argv.includes('--site');
await withDb(async (pool) => { console.log(await report(pool, { everyone: site })); }, site ? siteDb() : undefined);
