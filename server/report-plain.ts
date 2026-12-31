import { connection } from './report-each.ts';
import { n, share, type Lines } from './share.ts';

/** The games of which only whole matches are stored (PlainRecorder), and what each is called. */
export const PLAIN: Readonly<Record<string, string>> = {
  pickle: 'Pickleball', padel: 'Padel', ping: 'Table tennis', volley: 'Volleyball', basket: 'Basketball', hoops: 'Hoop shoot-out', boxing: 'Boxing', golf: 'Golf', gasing: 'Gasing', pool: 'Billiards',
};
const GROUP = 'who = $1 AND game = $2 AND mode = $3 AND level = $4';

/** One player's matches of such a game at one level. `key`: who, game, mode and level. */
export async function plainPart(lines: Lines, key: unknown[]): Promise<void> {
  const { all, head, line } = lines;
  head('1. Results');
  // A match the computer played part of says little about how good they are.
  const own = "pm.ended = 'finished' AND coalesce(mp.ai_took_over_s, 0) < 5";
  for (const r of await all(
    `SELECT pm.rules_id, pm.length, min(pm.started_at)::date::text AS since, count(*) FILTER (WHERE ${own}) AS done, count(*) FILTER (WHERE pm.winner = pm.team AND ${own}) AS won,
            count(*) FILTER (WHERE ${own} AND pm.winner IS NULL) AS drawn, count(*) FILTER (WHERE pm.ended <> 'finished') AS cut, count(*) FILTER (WHERE pm.ended = 'finished' AND coalesce(mp.ai_took_over_s, 0) >= 5) AS helped,
            round(avg(total) FILTER (WHERE ${own}), 1) AS mean, max(total) FILTER (WHERE ${own}) AS best, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds) FILTER (WHERE ${own}))::numeric) AS sec,
            count(*) FILTER (WHERE pm.felt = 'easy') AS easy, count(*) FILTER (WHERE pm.felt = 'right') AS fair, count(*) FILTER (WHERE pm.felt = 'hard') AS hard
     FROM player_matches pm JOIN match_players mp USING (match_id, slot) JOIN matches m ON m.id = match_id
     WHERE ${GROUP.replace(/(who|game|mode|level) =/g, 'pm.$1 =')} GROUP BY 1, 2 ORDER BY min(pm.started_at)`, key,
  )) {
    line(`Settings ${r.rules_id}`, `from ${r.since}, length ${r.length}`);
    line('  matches won', share(r.won, r.done) + (n(r.drawn) ? `, ${r.drawn} drawn` : '') + (n(r.cut) ? `, ${r.cut} not finished` : '') + (n(r.helped) ? `, ${r.helped} left out: the computer played part` : ''));
    if (r.sec !== null) line('  usually lasts', `${r.sec} s`);
    if (r.mean !== null) line('  Average', `${r.mean}, best ${r.best}`);
    if (n(r.easy) + n(r.fair) + n(r.hard)) line('  felt', `too easy ${r.easy}, about right ${r.fair}, too hard ${r.hard}`);
  }
  head('2. The connection');
  await connection(lines, key);
}
