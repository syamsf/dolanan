import { RIVALS } from '../src/games/sword/challenge.ts';
import { SPECIAL } from '../src/shared/matchData.ts';
import { connection, median, ownRows, results, stoodIn } from './report-each.ts';
import { n, share, title, type Lines } from './share.ts';

const came = (...how: string[]): string => `count(*) FILTER (WHERE came IN (${how.map((h) => `'${h}'`).join(', ')}))`;
const STOPPED = came('blocked', 'clash');
/** The slopes of a swing, by the nearest quarter of a half turn. */
const LINES = ['level', 'up to the right', 'upright', 'up to the left'] as const;

/** One player's sword duels at one level. `key`: who, game, mode and level. */
export async function swordPart(lines: Lines, key: unknown[]): Promise<void> {
  const { all, head, line } = lines;
  // Someone whose opponent left fights the computer from then on: that is none of these.
  const mine = `${ownRows('strikes')} AND NOT ${stoodIn('strikes', 'another')}`;
  const challenge = String(key[2]).endsWith(SPECIAL);
  await results(lines, key, { table: 'strikes', of: challenge ? 'opponents in a row' : 'rounds to win', did: 'fought', whom: 'anyone' });
  if (challenge) await climbed(lines, key);
  const [r] = await all(
    `SELECT count(*) AS n, round(avg(sec)::numeric) AS mean, round(max(sec)::numeric) AS longest FROM (
       SELECT max(t.clock_s) AS sec FROM strikes t JOIN player_matches pm USING (match_id) WHERE who = $1 AND game = $2 AND mode = $3 AND level = $4 GROUP BY match_id, pm.slot, t.round) r`, key,
  );
  if (n(r!.n)) line('A round lasts', `${r!.mean} s, the longest ${r!.longest} s, over ${r!.n} ${n(r!.n) === 1 ? 'round' : 'rounds'}`);

  head('2. Swings and stabs');
  const by = new Map((await all(
    `SELECT kind, count(*) AS n, ${came('hit')} AS hit, ${came('counter')} AS counter, ${came('glance')} AS glance, ${STOPPED} AS stopped, count(*) FILTER (WHERE wild) AS wild, count(*) FILTER (WHERE full_sword) AS mighty, count(full_sword) AS known,
            round(${median('strength')} * 100) AS strength ${mine} GROUP BY 1`, key,
  )).map((k) => [k.kind, k]));
  const [cuts, stabs] = [by.get('cut'), by.get('stab')];
  if (!cuts && !stabs) line('No swings yet', '');
  if (cuts) {
    line('Swings that hit', share(n(cuts.hit) + n(cuts.counter), cuts.n));
    line('  at someone stunned', share(cuts.counter, cuts.n));
    line('Glanced off', share(cuts.glance, cuts.n));
    line('Stopped', share(cuts.stopped, cuts.n));
    line('Too wild', share(cuts.wild, cuts.n));
    if (n(cuts.known)) line('With a full sword', share(cuts.mighty, cuts.known));
    line('Strength', `${cuts.strength}% of the most`);
    const slopes = await all(`SELECT mod(round(line_deg / 45)::int, 4) AS slope, count(*) AS n ${mine} AND line_deg IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1`, key);
    for (const s of slopes) line(`  ${LINES[n(s.slope)]}`, share(s.n, cuts.n));
  }
  if (stabs) line('Stabs that hit', share(n(stabs.hit) + n(stabs.counter), stabs.n));

  head('3. Their guard');
  const [g] = await all(
    `SELECT count(*) AS n, ${STOPPED} AS stopped, ${came('glance')} AS glance, count(*) FILTER (WHERE guard_deg IS NULL) AS none,
            count(*) FILTER (WHERE timely) AS timely, count(timely) AS known
     FROM strikes t JOIN player_matches pm ON pm.match_id = t.match_id AND pm.slot <> t.slot
     WHERE who = $1 AND game = $2 AND mode = $3 AND level = $4 AND kind = 'cut' AND NOT ${stoodIn('strikes', 'anyone')}`, key,
  );
  line('Swings they stopped', share(g!.stopped, g!.n));
  if (n(g!.n)) {
    if (n(g!.known)) line('  at the last moment', share(g!.timely, g!.known));
    line('  half stopped', share(g!.glance, g!.n));
    line('  met no guard', share(g!.none, g!.n));
  }

  head('4. The Wi-Fi');
  const [w] = await all(`SELECT count(*) AS n, round(${median('delay_ms')}) AS delay, round(${median('delay_ms', 0.95)}) AS late ${mine}`, key);
  if (n(w!.n)) line('Swing delay', `${w!.delay} ms, one in twenty over ${w!.late} ms`);
  await connection(lines, key);
}

/** How far someone got in the challenge, and who stopped them. The score of such a match begins with how many they beat. */
async function climbed({ all, line }: Lines, key: unknown[]): Promise<void> {
  const ends = await all(
    `SELECT split_part(m.score, ' ', 1)::int AS beaten, count(*) AS n FROM player_matches pm JOIN matches m ON m.id = pm.match_id
     WHERE who = $1 AND pm.game = $2 AND pm.mode = $3 AND level = $4 AND m.ended = 'finished' AND NOT ${stoodIn('strikes', 'anyone')} GROUP BY 1 ORDER BY 1`, key,
  );
  const games = ends.reduce((a, r) => a + n(r.n), 0);
  if (games === 0) return;
  line('Opponents beaten', `${(ends.reduce((a, r) => a + n(r.beaten) * n(r.n), 0) / games).toFixed(1)} of ${RIVALS.length}, the most ${ends.at(-1)!.beaten}`);
  for (const r of ends) if (RIVALS[n(r.beaten)]) line(`  stopped by ${RIVALS[n(r.beaten)]!.name}`, share(r.n, games));
}

/** How the computer fights, to compare with what it was tuned to in simulation. */
export async function swordComputer({ all, head, line }: Lines, begin: (text: string) => void): Promise<void> {
  const games = await all(
    `SELECT m.difficulty, m.length, left(md5(m.rules::text), 6) AS rules_id, count(*) AS games, count(*) FILTER (WHERE m.winner = p.team) AS won, sum(t.n) AS n, sum(t.stopped) AS stopped
     FROM match_players p JOIN matches m ON m.id = p.match_id
     CROSS JOIN LATERAL (SELECT count(*) AS n, ${STOPPED} AS stopped FROM strikes WHERE match_id = p.match_id AND slot = p.slot) t
     WHERE m.game = 'sword' AND m.mode NOT LIKE '%${SPECIAL}' AND p.kind = 'ai' AND m.ended = 'finished' AND m.online IS NOT TRUE AND NOT EXISTS (SELECT 1 FROM strikes h WHERE h.match_id = p.match_id AND h.slot <> p.slot AND h.by_ai)
     GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  );
  if (games.length === 0) return;
  begin('The computer with a sword');
  for (const g of games) {
    head(`${title(g.difficulty)}, first to ${g.length}, settings ${g.rules_id}`);
    line('Won', `${share(g.won, g.games)}; tuned to about 25, 50 and 75 in 100 for Easy, Normal and Hard`);
    line('Its cuts stopped', share(g.stopped, g.n));
  }
}
