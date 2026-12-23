// npm run data:forget — lists the phones with stored data.
// npm run data:forget -- <ID or its start> — shows what is stored for that phone; add --yes to delete it.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { forgetPhone } from '../server/matches.ts';
import { root, withDb } from './db-open.ts';

const args = process.argv.slice(2);
const wanted = args.find((a) => !a.startsWith('--')) ?? '';

await withDb(async (pool) => {
  const { rows } = await pool.query<{ phone_id: string; name: string; model: string | null; matches: number; runs: number }>(
    `SELECT phone_id, name, model, (SELECT count(DISTINCT match_id)::int FROM match_players m WHERE m.phone_id = p.phone_id) AS matches,
            (SELECT count(*)::int FROM calibration_runs r WHERE r.phone_id = p.phone_id) AS runs
     FROM players p WHERE left(phone_id, length($1)) = $1 ORDER BY last_seen DESC`, [wanted],
  );
  for (const p of rows) console.log(`${p.phone_id}  ${p.name} \u00b7 ${p.model ?? 'unknown phone'}: ${p.matches} matches, ${p.runs} calibrations`);
  if (rows.length === 0) console.log(wanted ? 'No phone has that ID.' : 'No phones stored.');
  if (!wanted || rows.length === 0) return;
  if (rows.length === 1) {
    // A keyboard run, one made with the database off, or one from before phones were recorded.
    const loose = await pool.query<{ file: string | null }>('SELECT file FROM calibration_runs WHERE phone_id IS NULL AND name = $1', [rows[0]!.name]);
    if (loose.rowCount) {
      console.log(`${loose.rowCount} more calibrations carry the name ${rows[0]!.name} but no phone ID. They may be someone else's, so this command leaves them:`);
      for (const r of loose.rows) console.log(`  ${r.file ?? '(no file)'}`);
    }
  }
  if (rows.length > 1) return console.log('More than one phone: give more of the ID.');
  if (!args.includes('--yes')) return console.log('Nothing deleted. Add --yes to delete all of it; it cannot be undone.');
  const gone = await forgetPhone(pool, rows[0]!.phone_id);
  if (!gone) return;
  // Only names the relay itself makes; the text comes from the database.
  const files = gone.files.filter((f) => /^calibration\/[a-z0-9-]+\.json$/.test(f));
  for (const f of files) rmSync(join(root, f), { force: true });
  console.log(`Deleted: ${gone.matches} matches, ${gone.runs} calibrations and ${files.length} files.${gone.shared ? ` ${gone.shared} matches with another phone stay, without this player's name and ID.` : ''}`);
});
