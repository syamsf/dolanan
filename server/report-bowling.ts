import { SPECIAL, WITH_ITEMS } from '../src/shared/matchData.ts';
import { connection, median, ownRows, results } from './report-each.ts';
import { ENOUGH, n, share, title, type Lines } from './share.ts';

const CLEARED = "remained = '0000000000'";
const side = (v: number, unit: string, right = 'right', left = 'left'): string => (v === 0 ? 'neither way' : `${Math.abs(v)} ${unit} to the ${v > 0 ? right : left}`);
const few = (count: unknown): string => (n(count) < ENOUGH ? ' (too few to say)' : '');

/** One player's bowling at one level. `key`: who, game, mode and level. */
export async function bowlingPart(lines: Lines, key: unknown[]): Promise<void> {
  const { all, head, line } = lines;
  const mine = ownRows('throws');
  await results(lines, key, { table: 'throws', of: 'frames', did: 'bowled' });

  head('2. Pins');
  const [p] = await all(
    `SELECT count(*) AS n, count(*) FILTER (WHERE fresh) AS firsts, count(*) FILTER (WHERE fresh AND ${CLEARED}) AS strikes,
            count(*) FILTER (WHERE NOT fresh) AS seconds, count(*) FILTER (WHERE NOT fresh AND ${CLEARED}) AS spares,
            round(avg(felled) FILTER (WHERE fresh), 1) AS pins, count(*) FILTER (WHERE gutter) AS gutters ${mine}`, key,
  );
  if (n(p!.n) === 0) {
    line('No throws yet', '');
    return;
  }
  line('Strikes', `${share(p!.strikes, p!.firsts)}${[SPECIAL, WITH_ITEMS].some((w) => String(key[2]).endsWith(w)) ? '' : '; someone who aims well gets about two in three'}`);
  line('Spares', share(p!.spares, p!.seconds));
  line('First ball', `${p!.pins} pins on average`);
  line('Gutter balls', share(p!.gutters, p!.n));

  head('3. The ball');
  const [b] = await all(
    `SELECT count(*) AS n, round(avg(place_m) FILTER (WHERE fresh) * 100) AS place, round(stddev_pop(place_m) FILTER (WHERE fresh) * 100) AS place_sd,
            round(avg(angle_deg - aimed_deg)::numeric, 2) AS off, round(stddev_pop(angle_deg - aimed_deg)::numeric, 2) AS off_sd,
            round(avg(speed_kmh)) AS speed, round(min(speed_kmh)) AS slow, round(max(speed_kmh)) AS fast,
            count(*) FILTER (WHERE abs(curve) >= 0.05) AS curved, count(*) FILTER (WHERE curve >= 0.05) AS to_left ${mine}`, key,
  );
  line('First balls start', `${side(n(b!.place), 'cm')} of the middle, give or take ${b!.place_sd} cm`.replace('neither way of', 'in'));
  line('Off the aimed line', `${side(n(b!.off), 'degrees')}, give or take ${n(b!.off_sd)}${few(b!.n)}`);
  line('Speed', `${b!.speed} km/h, from ${b!.slow} to ${b!.fast}`);
  line('Curved', share(b!.curved, b!.n) + (n(b!.curved) ? `, ${b!.to_left} of them to the left` : ''));

  head('4. The arm and the Wi-Fi');
  const [a] = await all(
    `SELECT count(*) AS n, round(${median('dps')}) AS mid, round(${median('dps', 0.1)}) AS low, round(${median('dps', 0.9)}) AS high,
            count(*) FILTER (WHERE dps <= (m.rules->'fit'->>'slow')::float8) AS slow, count(*) FILTER (WHERE dps >= (m.rules->'fit'->>'fast')::float8) AS fast,
            round(${median('abs(twist_deg)')}) AS twist, count(*) FILTER (WHERE abs(twist_deg) < (m.rules->'fit'->>'still')::float8) AS still,
            round(${median('delay_ms')}) AS delay, round(${median('delay_ms', 0.95)}) AS late ${mine} AND dps IS NOT NULL`, key,
  );
  if (n(a!.n)) {
    line('Arm speed', `${a!.mid} deg/s, most between ${a!.low} and ${a!.high}${few(a!.n)}`);
    line('  as slow as counts', share(a!.slow, a!.n));
    line('  as fast as counts', share(a!.fast, a!.n));
    line('Turn of the wrist', `${a!.twist} degrees`);
    line('  too small to curve', share(a!.still, a!.n));
    if (a!.delay !== null) line('Throw delay', `${a!.delay} ms, one in twenty over ${a!.late} ms`);
  }
  await connection(lines, key);
}

/** How the computer bowls, to compare with what it was tuned to in simulation. */
export async function bowlingComputer({ all, head, line }: Lines, begin: (text: string) => void): Promise<void> {
  const games = await all(
    `SELECT m.difficulty, m.length, left(md5(m.rules::text), 6) AS rules_id, m.mode LIKE '%${SPECIAL}' AS special, m.mode LIKE '%${WITH_ITEMS}' AS items, count(*) AS games, round(avg(p.total)) AS mean, sum(t.firsts) AS firsts, sum(t.strikes) AS strikes,
            sum(t.seconds) AS seconds, sum(t.spares) AS spares
     FROM match_players p JOIN matches m ON m.id = p.match_id
     CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE fresh) AS firsts, count(*) FILTER (WHERE fresh AND ${CLEARED}) AS strikes, count(*) FILTER (WHERE NOT fresh) AS seconds,
                                count(*) FILTER (WHERE NOT fresh AND ${CLEARED}) AS spares FROM throws WHERE match_id = p.match_id AND slot = p.slot) t
     WHERE m.game = 'bowling' AND p.kind = 'ai' AND m.ended = 'finished' AND m.online IS NOT TRUE GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 2, 3`,
  );
  if (games.length === 0) return;
  begin('The computer at bowling');
  for (const g of games) {
    head(`${title(g.difficulty)}, ${g.length} frames${g.special ? ' with obstacles' : g.items ? ' with items' : ''}, settings ${g.rules_id}`);
    line('Average', `${g.mean} over ${g.games} ${n(g.games) === 1 ? 'game' : 'games'}${n(g.length) === 10 && !g.special && !g.items ? '; tuned to about 95, 130 and 170 for Easy, Normal and Hard' : ''}`);
    line('Strikes', share(g.strikes, g.firsts));
    line('Spares', share(g.spares, g.seconds));
  }
}
