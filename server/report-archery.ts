import { connection, median, ownRows, results } from './report-each.ts';
import { ENOUGH, n, share, title, type Lines, type Rec } from './share.ts';

const few = (count: unknown): string => (n(count) < ENOUGH ? ' (too few to say)' : '');
const TENS = 'count(*) FILTER (WHERE points = 10 AND NOT kite)';
const MISSES = 'count(*) FILTER (WHERE points = 0)';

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
    `SELECT dist_m, moving, count(*) AS n, round(avg(points), 1) AS mean, round(${median('off_x_m')} * 100) AS x, round(${median('off_y_m')} * 100) AS y
     ${mine} GROUP BY 1, 2 ORDER BY 1, 2`, key,
  )) line(`${r.dist_m} m${r.moving ? ', moving' : ''}`, `${r.mean} an arrow, ${way(r)}${few(r.n)}`);

  head('3. The hand and the Wi-Fi');
  const [h] = await all(
    `SELECT count(*) AS n, round(${median('shake_deg')}, 2) AS shake, round(${median('jerk_deg')}, 2) AS jerk, round(${median('aim_s')}, 1) AS sec,
            count(*) FILTER (WHERE pull >= 0.98) AS whole, count(*) FILTER (WHERE hold = 'upright') AS upright, count(*) FILTER (WHERE hold = 'flat') AS flat,
            round(${median('delay_ms')}) AS delay, round(${median('delay_ms', 0.95)}) AS late ${mine} AND hold IS NOT NULL`, key,
  );
  if (n(h!.n)) {
    line('Hand shake', `${h!.shake} degrees before the shot${few(h!.n)}`);
    line('Lifting the finger', `moves the phone ${h!.jerk} degrees`);
    line('Time to aim', `${h!.sec} s`);
    line('Full pulls', share(h!.whole, h!.n));
    line('Held', `upright ${share(h!.upright, h!.n)}, flat ${share(h!.flat, h!.n)}`);
    line('Shot delay', `${h!.delay} ms, one in twenty over ${h!.late} ms`);
  }
  await connection(lines, key);
}

/** How the computer shoots, to compare with what it was tuned to in simulation. */
export async function archeryComputer({ all, head, line }: Lines, begin: (text: string) => void): Promise<void> {
  const games = await all(
    `SELECT m.difficulty, m.length, left(md5(m.rules::text), 6) AS rules_id, count(*) AS games, round(avg(p.total)) AS mean, sum(t.n) AS n, sum(t.tens) AS tens, sum(t.misses) AS misses
     FROM match_players p JOIN matches m ON m.id = p.match_id
     CROSS JOIN LATERAL (SELECT count(*) AS n, ${TENS} AS tens, ${MISSES} AS misses FROM arrows WHERE match_id = p.match_id AND slot = p.slot) t
     WHERE m.game = 'archery' AND p.kind = 'ai' AND m.ended = 'finished' AND m.online IS NOT TRUE GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  );
  if (games.length === 0) return;
  begin('The computer at archery');
  for (const g of games) {
    head(`${title(g.difficulty)}, ${g.length} targets, settings ${g.rules_id}`);
    line('Average', `${g.mean} over ${g.games} ${n(g.games) === 1 ? 'game' : 'games'}${n(g.length) === 3 ? '; now tuned to about 45, 70 and 80 for Easy, Normal and Hard' : ''}`);
    line('Tens', share(g.tens, g.n));
    line('Misses', share(g.misses, g.n));
  }
}
