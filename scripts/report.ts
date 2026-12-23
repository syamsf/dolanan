// npm run report — what the stored matches say about each player, the AI and the controls.
import { report } from '../server/report.ts';
import { withDb } from './db-open.ts';

await withDb(async (pool) => { console.log(await report(pool)); });
