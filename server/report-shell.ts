import { WORDS, type Key } from '../src/games/shell/words.ts';
import { CHALLENGE } from '../src/shared/matchData.ts';
import { connection, median, ownRows, results, stoodIn } from './report-each.ts';
import { ENOUGH, n, share, title, type Lines } from './share.ts';

const name = (key: unknown): string => WORDS[String(key) as Key]?.[0] ?? String(key);
const times = (v: unknown): string => `${n(v)} ${n(v) === 1 ? 'time' : 'times'}`;
/** So many charms and things are listed at most. */
const MOST = 6;

/** One player's matches of Last Shell in one mode. `key`: who, game, mode and level. */
export async function shellPart(lines: Lines, key: unknown[]): Promise<void> {
  const { all, head, line } = lines;
  const mine = ownRows('shells');
  const mode = String(key[2]);
  const friends = mode.startsWith('friends');
  if (mode.endsWith(CHALLENGE)) await climbed(lines, key);
  else await results(lines, key, { table: 'shells', of: 'match', did: 'played', whom: friends ? 'anyone' : 'them' });
  if (friends) {
    // The score has the rounds of each, in the order of the seats.
    const [r] = await all(
      `SELECT sum(split_part(m.score, ' \u2013 ', seat)::int) AS won, sum((SELECT sum(x::int) FROM unnest(string_to_array(m.score, ' \u2013 ')) x)) AS n
       FROM player_matches pm JOIN matches m ON m.id = pm.match_id
       CROSS JOIN LATERAL (SELECT (count(*) + 1)::int AS seat FROM match_players o WHERE o.match_id = pm.match_id AND o.slot < pm.slot) s
       WHERE who = $1 AND pm.game = $2 AND pm.mode = $3 AND level = $4 AND m.ended = 'finished' AND NOT ${stoodIn('shells', 'anyone')}`, key,
    );
    if (n(r!.n)) line('Rounds won', share(r!.won, r!.n));
  }

  head('2. Shots');
  const [s] = await all(
    `SELECT count(*) AS n, count(*) FILTER (WHERE target = t.slot) AS self, count(*) FILTER (WHERE target = t.slot AND NOT live) AS blank,
            count(*) FILTER (WHERE target <> t.slot AND live) AS hit, count(*) FILTER (WHERE seen) AS seen, round(avg(good_pct)) AS good,
            count(*) FILTER (WHERE good_pct < 50) AS daring, max(points) AS best ${mine} AND what = 'shot'`, key,
  );
  if (n(s!.n) === 0) line('No shots yet', '');
  else {
    line('Shots at themselves', share(s!.self, s!.n));
    line('  that were blank', share(s!.blank, s!.self));
    line('Shots at others that hit', share(s!.hit, n(s!.n) - n(s!.self)));
    line('Chance they took', `${s!.good}% to go well, by all they could know${n(s!.n) < ENOUGH ? ' (too few to say)' : ''}`);
    line('  less than even', share(s!.daring, s!.n));
    line('Had seen the shell', share(s!.seen, s!.n));
    const [own] = await all(`SELECT sum(lost) AS lost ${mine} AND (target IS NULL OR target = t.slot)`, key);
    line('Lamps lost by own hand', `${n(own!.lost)}`);
    if (s!.best !== null) line('Best shot', `${n(s!.best)} points`);
  }

  head('3. Things');
  const things = await all(
    `SELECT what, count(*) AS n, count(*) FILTER (WHERE lit = 0 AND lost = 0) AS nothing, count(*) FILTER (WHERE how = 'touch') AS touch,
            count(*) FILTER (WHERE how = 'alone') AS alone, round(${median('took_s')}, 1) AS took ${mine} AND what NOT IN ('shot', 'mirrored', 'leech', 'burst') GROUP BY 1 ORDER BY 2 DESC, 1`, key,
  );
  if (things.length === 0) line('None used yet', '');
  for (const t of things) {
    line(`  ${name(t.what)}`, [
      times(t.n), t.took === null ? null : `${t.took} s`, n(t.touch) ? `${n(t.touch)} by finger` : null, n(t.alone) ? `${n(t.alone)} by itself` : null,
      (t.what === 'matches' || t.what === 'remedy') && n(t.nothing) ? `lit nothing ${times(t.nothing)}` : null,
    ].filter((x) => x !== null).join(', '));
  }

  head('4. The Wi-Fi');
  await connection(lines, key);
}

/** How far the runs got, and with what. */
async function climbed({ all, head, line }: Lines, key: unknown[]): Promise<void> {
  head('1. Runs');
  const runs = `FROM shell_runs r JOIN player_matches pm USING (match_id, slot) WHERE who = $1 AND game = $2 AND mode = $3 AND level = $4`;
  const [r] = await all(
    `SELECT count(*) AS n, count(*) FILTER (WHERE kept IS NULL) AS cut, count(*) FILTER (WHERE kept) AS home, count(*) FILTER (WHERE kept IS NOT NULL) AS done, round(avg(nights), 1) AS nights, max(nights) AS far,
            round(avg(points) FILTER (WHERE kept)) AS mean, max(points) FILTER (WHERE kept) AS best, round(avg(points) FILTER (WHERE kept = false)) AS lost, round(avg(spent)) AS spent ${runs}`, key,
  );
  if (n(r!.n) === 0) return line('No round won yet', '');
  line('Nights won', `${n(r!.nights).toFixed(1)} a run, the most ${r!.far}, over ${r!.n} ${n(r!.n) === 1 ? 'run' : 'runs'}${n(r!.cut) ? `, ${r!.cut} not finished` : ''}`);
  line('Went home with points', share(r!.home, r!.done));
  if (r!.mean !== null) line('  Average', `${r!.mean}, best ${r!.best}`);
  if (r!.lost !== null) line('Points lost with a run', `${r!.lost} on average`);
  line('Spent at the stall', `${r!.spent} a run`);
  const charms = await all(`SELECT c AS charm, count(*) AS n, round(avg(nights), 1) AS nights FROM (SELECT nights, jsonb_array_elements_text(charms) AS c ${runs}) x GROUP BY 1 ORDER BY 3 DESC, 2 DESC, 1 LIMIT ${MOST}`, key);
  for (const c of charms) line(`  with ${name(c.charm)}`, `${n(c.nights).toFixed(1)} nights, in ${c.n} ${n(c.n) === 1 ? 'run' : 'runs'}`);
}

/** How Dalang plays, to compare with what his levels were fitted to. */
export async function shellComputer({ all, head, line }: Lines, begin: (text: string) => void): Promise<void> {
  const games = await all(
    `SELECT m.difficulty, m.mode, left(md5(m.rules::text), 6) AS rules_id, count(*) AS games, count(*) FILTER (WHERE m.winner = p.team) AS won, sum(t.n) AS n, sum(t.self) AS self, sum(t.good) AS good, sum(t.things) AS things
     FROM match_players p JOIN matches m ON m.id = p.match_id
     CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE what = 'shot') AS n, count(*) FILTER (WHERE what = 'shot' AND target = slot) AS self,
       count(*) FILTER (WHERE what = 'shot' AND live = (target <> slot)) AS good, count(*) FILTER (WHERE what NOT IN ('shot', 'mirrored', 'leech', 'burst')) AS things FROM shells WHERE match_id = p.match_id AND slot = p.slot) t
     WHERE m.game = 'shell' AND m.mode NOT LIKE '%${CHALLENGE}' AND p.kind = 'ai' AND m.ended = 'finished' AND m.online IS NOT TRUE AND NOT EXISTS (SELECT 1 FROM shells h WHERE h.match_id = p.match_id AND h.slot <> p.slot AND h.by_ai)
     GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  );
  if (games.length === 0) return;
  begin('Dalang');
  for (const g of games) {
    head(`${title(g.difficulty)}, ${g.mode === 'solo' ? 'three rounds' : 'the last round only'}, settings ${g.rules_id}`);
    line('Won', `${share(g.won, g.games)}; fitted to win about 30, 50 and 65 in 100 on Easy, Normal and Hard against a player who counts`);
    line('His shots that went well', share(g.good, g.n));
    line('  at himself', share(g.self, g.n));
    line('Things a match', (n(g.things) / n(g.games)).toFixed(1));
  }
}
