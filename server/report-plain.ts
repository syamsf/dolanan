import { boxingPart } from './report-boxing.ts';
import { connection, median, ownRows } from './report-each.ts';
import { n, share, title, type Lines } from './share.ts';

/** The sports of quick moves (MoveRecorder), and what each is called. */
export const PLAIN: Readonly<Record<string, string>> = {
  pickle: 'Pickleball', padel: 'Padel', ping: 'Table tennis', volley: 'Volleyball', basket: 'Basketball', hoops: 'Hoop shoot-out', boxing: 'Boxing', golf: 'Golf', gasing: 'Gasing', kelereng: 'Kelereng', tambang: 'Tarik tambang', penalty: 'Penalty shoot-out', batting: 'Baseball', sendok: 'Balap kelereng', pool: 'Billiards',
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
  const boxing = key[1] === 'boxing';
  await (boxing ? boxingPart : moves)(lines, key);
  head(`${boxing ? 4 : 5}. The connection`);
  await connection(lines, key);
}

const WELL = "came IN ('perfect', 'good', 'in', 'won', 'stopped', 'touched', 'hit', 'counter', 'fooled', 'black', 'cup', 'green')";
/** Not moves for a ball: how a point ended, what was chosen, and what may only have been a wind-up. */
const MEANT = "what NOT IN ('end', 'top', 'charm', 'last', 'out') AND came NOT IN ('weak', 'soon')";
const WAYS: Readonly<Record<string, string>> = { up: 'up', down: 'down', left: 'left', right: 'right', push: 'ahead' };

/** What they did, how well timed it was, and what their points were lost by. The first matches of these games were stored without any. */
async function moves({ all, head, line }: Lines, key: unknown[]): Promise<void> {
  const mine = ownRows('moves');
  head('2. Moves that went well');
  const did = await all(`SELECT what, count(*) AS n, count(*) FILTER (WHERE ${WELL}) AS well ${mine} AND ${MEANT} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 14`, key);
  if (did.length === 0) line('No moves yet', '');
  for (const r of did) line(title(r.what === 'swing' ? 'none, or not reached' : r.what), share(r.well, r.n));

  head('3. Timing');
  const [t] = await all(
    `SELECT count(*) AS n, round(${median('timing_ms')}) AS mid, round(((percentile_cont(0.84) WITHIN GROUP (ORDER BY timing_ms) - percentile_cont(0.16) WITHIN GROUP (ORDER BY timing_ms)) / 2)::numeric) AS spread,
            count(*) FILTER (WHERE came = 'early') AS early, count(*) FILTER (WHERE came = 'late') AS late ${mine} AND ${MEANT} AND timing_ms IS NOT NULL`, key,
  );
  if (n(t!.n)) {
    line('Usually', n(t!.mid) === 0 ? 'right on time' : `${Math.abs(n(t!.mid))} ms ${n(t!.mid) < 0 ? 'early' : 'late'}, over ${t!.n} moves`);
    line('  most of them within', `${t!.spread} ms of that`);
    line('Too early', share(t!.early, t!.n));
    line('Too late', share(t!.late, t!.n));
  } else line('Nothing to time', '');
  const [w] = await all(`SELECT count(*) FILTER (WHERE came = 'weak') AS weak, count(*) FILTER (WHERE came = 'soon') AS soon, count(*) FILTER (WHERE came = 'none') AS none ${mine} AND what NOT IN ('top', 'charm', 'last', 'out')`, key);
  line('Weak and too soon', `${n(w!.weak)}, ${n(w!.soon)} far too soon, ${n(w!.none)} never made`);

  head('4. Which way');
  for (const r of await all(`SELECT asked, count(*) AS n, count(*) FILTER (WHERE way = asked) AS same ${mine} AND asked NOT IN ('any') AND way IS NOT NULL AND ${MEANT} GROUP BY 1 ORDER BY 1`, key)) line(`Asked ${WAYS[String(r.asked)]}, and did`, share(r.same, r.n));
  for (const r of await all(`SELECT way, count(*) AS n, sum(count(*)) OVER () AS all_ways ${mine} AND way IS NOT NULL AND came NOT IN ('weak', 'soon') GROUP BY 1 ORDER BY 2 DESC, 1`, key)) line(`Moved ${WAYS[String(r.way)]}`, share(r.n, r.all_ways));
  // The last thing they did in a point that they lost.
  const lost = await all(
    `SELECT came, count(*) AS n, sum(count(*)) OVER () AS points FROM (SELECT DISTINCT ON (match_id, slot, part) came ${mine} AND won = false AND what <> 'end' AND came <> 'weak' ORDER BY match_id, slot, part, no DESC) l GROUP BY 1 ORDER BY 2 DESC, 1`, key,
  );
  for (const r of lost) line(`Points lost after: ${r.came === 'none' ? 'no move' : r.came}`, share(r.n, r.points));
}
