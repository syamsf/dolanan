import { n, share, type Lines } from './share.ts';

/** What the report says of any sport with a table of its own. */

export const median = (col: string, at = 0.5): string => `percentile_cont(${at}) WITHIN GROUP (ORDER BY ${col})::numeric`;
const GROUP = 'who = $1 AND game = $2 AND mode = $3 AND level = $4';

/** A player's own rows of `table`, one for each throw, arrow or strike, not the computer's while it stood in. `key` as in the queries here: who, game, mode and level. */
export const ownRows = (table: string): string => `FROM ${table} t JOIN player_matches pm USING (match_id, slot) JOIN matches m ON m.id = match_id
    WHERE who = $1 AND pm.game = $2 AND pm.mode = $3 AND level = $4 AND NOT by_ai`;

/** In the match of `pm`, the computer stood in for a person: for them, or for `whom`. */
export const stoodIn = (table: string, whom: 'them' | 'anyone' | 'another'): string => `EXISTS (SELECT 1 FROM ${table} h JOIN match_players q USING (match_id, slot)
    WHERE h.match_id = pm.match_id AND h.by_ai AND q.kind <> 'ai'${whom === 'anyone' ? '' : ` AND h.slot ${whom === 'them' ? '=' : '<>'} pm.slot`})`;

/** `of`: what the length of a game counts; `did`: what the computer does when it stands in. */
export async function results({ all, head, line }: Lines, key: unknown[], { table, of, did, whom = 'them' }: { table: string; of: string; did: string; whom?: 'them' | 'anyone' }): Promise<void> {
  head('1. Results');
  // A game the computer played part of says nothing about how good they are; nor, one against one, one it played part of for the other person.
  const own = "ended = 'finished' AND NOT helped";
  for (const r of await all(
    `SELECT rules_id, length, min(started_at)::date::text AS since, count(*) FILTER (WHERE ${own}) AS done,
            count(*) FILTER (WHERE winner = pm.team AND ${own}) AS won, count(*) FILTER (WHERE ${own} AND winner IS NULL) AS drawn,
            count(*) FILTER (WHERE ended <> 'finished') AS cut, count(*) FILTER (WHERE ended = 'finished' AND helped) AS helped,
            round(avg(total) FILTER (WHERE ${own})) AS mean, max(total) FILTER (WHERE ${own}) AS best,
            count(*) FILTER (WHERE pm.felt = 'easy') AS easy, count(*) FILTER (WHERE pm.felt = 'right') AS fair, count(*) FILTER (WHERE pm.felt = 'hard') AS hard
     FROM player_matches pm JOIN match_players mp USING (match_id, slot)
     CROSS JOIN LATERAL (SELECT ${stoodIn(table, whom)} AS helped) h WHERE ${GROUP} GROUP BY 1, 2 ORDER BY min(started_at)`, key,
  )) {
    line(`Settings ${r.rules_id}`, `from ${r.since}, games of ${r.length} ${of}`);
    line('  games won', share(r.won, r.done) + (n(r.drawn) ? `, ${r.drawn} drawn` : '') + (n(r.cut) ? `, ${r.cut} not finished` : '')
      + (n(r.helped) ? `, ${r.helped} left out: the computer ${did} part` : ''));
    if (r.mean !== null) line('  Average', `${r.mean}, best ${r.best}, over ${r.done} ${n(r.done) === 1 ? 'game' : 'games'}`);
    if (n(r.easy) + n(r.fair) + n(r.hard)) line('  felt', `too easy ${r.easy}, about right ${r.fair}, too hard ${r.hard}`);
  }
}

export async function connection({ all, line }: Lines, key: unknown[]): Promise<void> {
  const [w] = await all(`SELECT sum(disconnects) AS drops, round(${median('fps_median')}) AS fps, round(min(fps_low)) AS low FROM player_matches WHERE ${GROUP}`, key);
  line('Connection lost', `${n(w!.drops)} times`);
  if (w!.fps !== null) line('Picture', `${w!.fps} frames a second, ${w!.low} at the worst`);
}
