import { ownRows } from './report-each.ts';
import { n, share, title, type Lines } from './share.ts';

/** As the rules have it (games/boxing/rules.ts): a punch this hard goes through a person's guard, and a swing at least this strong was meant to be hard. */
const HEAVY = 0.65;
const SWUNG = 0.4;
const num = (k: string): string => `(more->>'${k}')::numeric`;
const PUNCHES = "what IN ('straight', 'hook', 'upper', 'body')";
const NAMES: Readonly<Record<string, string>> = { straight: 'Straight', hook: 'Hook', upper: 'Uppercut', body: 'Stomach', duck: 'Ducked', lean: 'Leaned aside', guard: 'Did nothing' };

/** What the punches of one player came to, what the punches at them did, and whom they met. `power` is stored only since the rebuilt game (2027-01-01): the matches before it are left out. */
export async function boxingPart({ all, head, line }: Lines, key: unknown[]): Promise<void> {
  const mine = `${ownRows('moves')} AND more ? 'power'`;
  const met = await all(
    `SELECT m.rules->>'foe' AS foe, count(*) AS n, count(*) FILTER (WHERE m.winner = pm.team) AS won FROM player_matches pm JOIN matches m ON m.id = match_id
     WHERE who = $1 AND pm.game = $2 AND pm.mode = $3 AND level = $4 AND m.ended = 'finished' AND m.rules ? 'foe' GROUP BY 1 ORDER BY 1`, key,
  );
  for (const r of met) line(`  against ${title(String(r.foe))}`, `${share(r.won, r.n)} won`);

  head('2. Their punches');
  const did = await all(`SELECT what, count(*) AS n, count(*) FILTER (WHERE came IN ('hit', 'counter')) AS hit, count(*) FILTER (WHERE came = 'blocked') AS blocked, round(avg(${num('hurt')}) FILTER (WHERE came IN ('hit', 'counter')), 1) AS hurt,
    sum(count(*)) OVER () AS every ${mine} AND ${PUNCHES} GROUP BY 1 ORDER BY 2 DESC, 1`, key);
  if (did.length === 0) { line('None yet', ''); return; }
  for (const r of did) line(NAMES[String(r.what)]!, `${share(r.n, r.every)} of them; ${share(r.hit, r.n)} hit, ${n(r.blocked)} blocked${r.hurt === null ? '' : `, ${r.hurt} each`}`);
  const [s] = await all(`SELECT count(*) AS n, count(*) FILTER (WHERE ${num('power')} >= ${HEAVY}) AS hard, count(*) FILTER (WHERE strength >= ${SWUNG}) AS swung, count(*) FILTER (WHERE strength >= ${SWUNG} AND ${num('power')} < 0.6) AS lost,
    count(*) FILTER (WHERE came = 'counter') AS counter ${mine} AND ${PUNCHES}`, key);
  line('Hard ones', share(s!.hard, s!.n));
  line('Swung hard, landed soft', `${share(s!.lost, s!.swung)}: mostly out of breath`);
  line('Into an opening', share(s!.counter, s!.n));

  head('3. What came at them');
  for (const r of await all(
    `SELECT faced, what, count(*) AS n, count(*) FILTER (WHERE came <> 'struck') AS well, round(sum(${num('hurt')})) AS hurt ${mine} AND what IN ('duck', 'lean', 'guard') AND faced IS NOT NULL GROUP BY 1, 2 ORDER BY 1, 3 DESC`, key,
  )) line(`${NAMES[String(r.faced)]}: ${NAMES[String(r.what)]!.toLowerCase()}`, `${share(r.well, r.n)} came to nothing, ${n(r.hurt)} taken`);
  const [f] = await all(`SELECT count(*) AS n, count(*) FILTER (WHERE came = 'good') AS up ${ownRows('moves')} AND what = 'rise'`, key);
  if (n(f!.n)) line('Got up again', share(f!.up, f!.n));
}
