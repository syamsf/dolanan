import { SPECIAL } from '../src/shared/matchData.ts';
import { connection, median, ownRows, results } from './report-each.ts';
import { ENOUGH, n, share, title, type Lines, type Rec } from './share.ts';

const few = (count: unknown): string => (n(count) < ENOUGH ? ' (too few to say)' : '');
const TENS = 'count(*) FILTER (WHERE points = 10 AND NOT kite)';
const MISSES = 'count(*) FILTER (WHERE points = 0)';

/** What stood there. Arrows from before there were other kinds flew faster and fell less, so they are told apart, by whether it moved. */
const KIND = "coalesce(kind, CASE WHEN moving THEN 'old slide' ELSE 'old still' END)";
const WORDS: Record<string, string> = { still: '', slide: ', sliding', swing: ', swinging', hedge: ', over the hedge', balloons: ', balloons', 'old still': ', old rules', 'old slide': ', sliding, old rules' };

/** Which way the arrows usually go, from the middle. */
function way({ x, y }: Rec): string {
  if (x === null) return 'none of them got that far';
  const parts = [[n(x), 'to the right', 'to the left'], [n(y), 'too high', 'too low']] as const;
  const said = parts.flatMap(([cm, more, less]) => (cm === 0 ? [] : [`${Math.abs(cm)} cm ${cm > 0 ? more : less}`]));
  return said.length ? `usually ${said.join(' and ')}` : 'usually around the middle';
}

/** One player's archery at one level. `key`: who, game, mode and level. */
export async function archeryPart(lines: Lines, key: unknown[]): Promise<void> {
  const { all, head, line } = lines;
  const mine = ownRows('arrows');
  await results(lines, key, { table: 'arrows', of: 'targets', did: 'shot' });

  head('2. Arrows');
  const [p] = await all(`SELECT count(*) AS n, ${TENS} AS tens, ${MISSES} AS misses, count(*) FILTER (WHERE kite) AS kites ${mine}`, key);
  if (n(p!.n) === 0) {
    line('No arrows yet', '');
    return;
  }
  line('Tens', share(p!.tens, p!.n));
  line('Misses', share(p!.misses, p!.n));
  if (n(p!.kites)) line('Kites', `${p!.kites}`);
  for (const r of await all(
    `SELECT dist_m, ${KIND} AS kind, kind IS NULL AS old, count(*) AS n, count(*) FILTER (WHERE points > 0 AND NOT kite) AS hits, round(avg(points), 1) AS mean, round(${median('off_x_m')} * 100) AS x, round(${median('off_y_m')} * 100) AS y
     ${mine} GROUP BY 1, 2, 3 ORDER BY 3, 1, 2`, key,
  )) line(`${r.dist_m} m${WORDS[String(r.kind)] ?? ''}`, `${r.mean} an arrow, ${way(r)}, hit ${share(r.hits, r.n)}`);

  const [s] = await all(
    `SELECT count(*) FILTER (WHERE gust_ms > 0) AS windy, count(*) FILTER (WHERE gust_ms > 0 AND abs(wind_ms) <= lull_ms + 0.1) AS lull,
            count(*) FILTER (WHERE golden) AS golden, round(avg(points) FILTER (WHERE golden), 1) AS gold,
            count(*) FILTER (WHERE kind = 'hedge') AS hedge, count(*) FILTER (WHERE kind = 'hedge' AND off_x_m IS NULL AND NOT kite) AS short,
            round(100 * percentile_cont(0.5) WITHIN GROUP (ORDER BY pull) FILTER (WHERE kind = 'hedge')) AS part ${mine}`, key,
  );
  if (n(s!.windy)) line('Shot in a lull', share(s!.lull, s!.windy));
  if (n(s!.hedge)) {
    line('Pull at the hedge', `usually ${s!.part}%${few(s!.hedge)}`);
    line('In or before the hedge', share(s!.short, s!.hedge));
  }
  if (n(s!.golden)) line('Golden arrows', `${s!.gold} an arrow, before it is doubled${few(s!.golden)}`);

  head('3. The hand and the Wi-Fi');
  const [h] = await all(
    `SELECT count(*) AS n, round(${median('shake_deg')}, 2) AS shake, round(${median('jerk_deg')}, 2) AS jerk, round(${median('aim_s')}, 1) AS sec,
            count(*) FILTER (WHERE pull >= 0.98 AND kind IS DISTINCT FROM 'hedge') AS whole, count(*) FILTER (WHERE kind IS DISTINCT FROM 'hedge') AS far, count(*) FILTER (WHERE hold = 'upright') AS upright, count(*) FILTER (WHERE hold = 'flat') AS flat,
            round(${median('delay_ms')}) AS delay, round(${median('delay_ms', 0.95)}) AS late ${mine} AND hold IS NOT NULL`, key,
  );
  if (n(h!.n)) {
    line('Hand shake', `${h!.shake} degrees before the shot${few(h!.n)}`);
    line('Lifting the finger', `moves the phone ${h!.jerk} degrees`);
    line('Time to aim', `${h!.sec} s`);
    if (n(h!.far)) line('Full pulls', share(h!.whole, h!.far));
    line('Held', `upright ${share(h!.upright, h!.n)}, flat ${share(h!.flat, h!.n)}`);
    line('Shot delay', `${h!.delay} ms, one in twenty over ${h!.late} ms`);
  }
  await connection(lines, key);
}

/** How the computer shoots, to compare with what it was tuned to in simulation. */
export async function archeryComputer({ all, head, line }: Lines, begin: (text: string) => void): Promise<void> {
  const games = await all(
    `SELECT m.difficulty, m.length, left(md5(m.rules::text), 6) AS rules_id, m.mode LIKE '%${SPECIAL}' AS items, count(*) AS games, round(avg(p.total)) AS mean, sum(t.n) AS n, sum(t.tens) AS tens, sum(t.misses) AS misses
     FROM match_players p JOIN matches m ON m.id = p.match_id
     CROSS JOIN LATERAL (SELECT count(*) AS n, ${TENS} AS tens, ${MISSES} AS misses FROM arrows WHERE match_id = p.match_id AND slot = p.slot) t
     WHERE m.game = 'archery' AND p.kind = 'ai' AND m.ended = 'finished' AND m.online IS NOT TRUE GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3`,
  );
  if (games.length === 0) return;
  begin('The computer at archery');
  for (const g of games) {
    head(`${title(g.difficulty)}, ${g.length} targets${g.items ? ' with items' : ''}, settings ${g.rules_id}`);
    line('Average', `${g.mean} over ${g.games} ${n(g.games) === 1 ? 'game' : 'games'}${n(g.length) === 3 && !g.items ? '; now tuned to about 50, 70 and 82 of 100 for Easy, Normal and Hard' : ''}`);
    line('Tens', share(g.tens, g.n));
    line('Misses', share(g.misses, g.n));
  }
}
