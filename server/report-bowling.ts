import { ENOUGH, n, share, title, type Lines } from './share.ts';

const CLEARED = "remained = '0000000000'";
const median = (col: string, at = 0.5): string => `percentile_cont(${at}) WITHIN GROUP (ORDER BY ${col})::numeric`;
const side = (v: number, unit: string, right = 'right', left = 'left'): string => (v === 0 ? 'neither way' : `${Math.abs(v)} ${unit} to the ${v > 0 ? right : left}`);
const few = (count: unknown): string => (n(count) < ENOUGH ? ' (too few to say)' : '');

/** One player's bowling at one level. `key`: who, game, mode and level. */
export async function bowlingPart({ all, head, line }: Lines, key: unknown[]): Promise<void> {
  const group = 'who = $1 AND game = $2 AND mode = $3 AND level = $4';
  /** Their own throws, not the computer's while it stood in. */
  const mine = `FROM throws t JOIN player_matches pm USING (match_id, slot) JOIN matches m ON m.id = match_id
    WHERE who = $1 AND pm.game = $2 AND pm.mode = $3 AND level = $4 AND NOT by_ai`;

  head('1. Results');
  // A game the computer bowled part of says nothing about how well they play.
  const own = "ended = 'finished' AND NOT helped";
  for (const r of await all(
    `SELECT rules_id, length, min(started_at)::date::text AS since, count(*) FILTER (WHERE ${own}) AS done,
            count(*) FILTER (WHERE winner = pm.team AND ${own}) AS won, count(*) FILTER (WHERE ${own} AND winner IS NULL) AS drawn,
            count(*) FILTER (WHERE ended <> 'finished') AS cut, count(*) FILTER (WHERE ended = 'finished' AND helped) AS helped,
            round(avg(total) FILTER (WHERE ${own})) AS mean, max(total) FILTER (WHERE ${own}) AS best,
            count(*) FILTER (WHERE pm.felt = 'easy') AS easy, count(*) FILTER (WHERE pm.felt = 'right') AS fair, count(*) FILTER (WHERE pm.felt = 'hard') AS hard
     FROM player_matches pm JOIN match_players mp USING (match_id, slot)
     CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM throws t WHERE t.match_id = pm.match_id AND t.slot = pm.slot AND by_ai) AS helped) h WHERE ${group} GROUP BY 1, 2 ORDER BY min(started_at)`, key,
  )) {
    line(`Settings ${r.rules_id}`, `from ${r.since}, games of ${r.length} frames`);
    line('  games won', share(r.won, r.done) + (n(r.drawn) ? `, ${r.drawn} drawn` : '') + (n(r.cut) ? `, ${r.cut} not finished` : '')
      + (n(r.helped) ? `, ${r.helped} left out: the computer bowled part` : ''));
    if (n(r.done)) line('  Average', `${r.mean}, best ${r.best}, over ${r.done} ${n(r.done) === 1 ? 'game' : 'games'}`);
    if (n(r.easy) + n(r.fair) + n(r.hard)) line('  felt', `too easy ${r.easy}, about right ${r.fair}, too hard ${r.hard}`);
  }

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
  line('Strikes', `${share(p!.strikes, p!.firsts)}; the aim is a third for someone who aims well`);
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
  const [w] = await all(`SELECT sum(disconnects) AS drops, round(${median('fps_median')}) AS fps, round(min(fps_low)) AS low FROM player_matches WHERE ${group}`, key);
  line('Connection lost', `${n(w!.drops)} times`);
  if (w!.fps !== null) line('Picture', `${w!.fps} frames a second, ${w!.low} at the worst`);
}

/** How the computer bowls, to compare with what it was tuned to in simulation. */
export async function bowlingComputer({ all, head, line }: Lines, begin: (text: string) => void): Promise<void> {
  const games = await all(
    `SELECT m.difficulty, m.length, left(md5(m.rules::text), 6) AS rules_id, count(*) AS games, round(avg(p.total)) AS mean, sum(t.firsts) AS firsts, sum(t.strikes) AS strikes,
            sum(t.seconds) AS seconds, sum(t.spares) AS spares
     FROM match_players p JOIN matches m ON m.id = p.match_id
     CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE fresh) AS firsts, count(*) FILTER (WHERE fresh AND ${CLEARED}) AS strikes, count(*) FILTER (WHERE NOT fresh) AS seconds,
                                count(*) FILTER (WHERE NOT fresh AND ${CLEARED}) AS spares FROM throws WHERE match_id = p.match_id AND slot = p.slot) t
     WHERE m.game = 'bowling' AND p.kind = 'ai' AND m.ended = 'finished' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  );
  if (games.length === 0) return;
  begin('The computer at bowling');
  for (const g of games) {
    head(`${title(g.difficulty)}, ${g.length} frames, settings ${g.rules_id}`);
    line('Average', `${g.mean} over ${g.games} ${n(g.games) === 1 ? 'game' : 'games'}${n(g.length) === 10 ? '; tuned to about 95, 130 and 170 for Easy, Normal and Hard' : ''}`);
    line('Strikes', share(g.strikes, g.firsts));
    line('Spares', share(g.spares, g.seconds));
  }
}
