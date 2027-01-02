import { CHALLENGE, SPECIAL, WITH_FOE, WITH_ITEMS } from '../src/shared/matchData.ts';
import type { Queryable } from './db.ts';
import { archeryComputer, archeryPart } from './report-archery.ts';
import { bowlingComputer, bowlingPart } from './report-bowling.ts';
import { PLAIN, plainPart } from './report-plain.ts';
import { shellComputer, shellPart } from './report-shell.ts';
import { swordComputer, swordPart } from './report-sword.ts';
import { ENOUGH, n, share, title, type Rec } from './share.ts';

export { share };

/** What the levels are set for: the spread of the timing of `USUAL` (scripts/simPlayer.ts), ms. */
const ASSUMED_SPREAD = 130;
/** A swing further than this from the ideal moment was hardly meant for that ball, ms. */
const MEANT_MS = 600;
/** A ball aimed by lane goes to the middle or some 3 m to a side; this is halfway, m. */
const LANE_EDGE = 1.4;

const OUTCOME: Record<string, string> = {
  none: 'no swing', early: 'swung too early', late: 'swung too late', lag: 'Wi-Fi was late', missed: 'out of reach',
  out: 'hit it out', net: 'hit the net', doubleFault: 'double fault', dead: 'other',
};
const FACED: Record<string, string> = { serveShort: 'short serve', serveLong: 'long serve' };
const ENDS: Record<string, string> = {
  ...OUTCOME, ...FACED, offBalance: 'off balance', partner: 'by the partner', standin: 'AI was standing in', rival: 'rival\u2019s mistake', unreachable: 'nobody could reach it',
};

/** The other ways to play Last Shell. */
const SHELL: Record<string, string> = { [`solo${SPECIAL}`]: 'the last round only', [`solo${CHALLENGE}`]: 'the Challenge', [`friends${SPECIAL}`]: 'with the stall' };

/** Everything stored about how people play, as text: one part for each player, game and AI level. `everyone`: of the public site, which knows no players. */
export async function report(db: Queryable, { everyone = false } = {}): Promise<string> {
  const all = async (sql: string, args: unknown[] = []): Promise<Rec[]> => (await db.query<Rec>(sql, args)).rows;
  const out: string[] = [];
  const line = (label: string, value: string): void => { out.push(`  ${label.padEnd(26)}${value}`); };
  const head = (text: string): void => { out.push('', ` ${text}`); };

  const groups = await all(
    "SELECT who, game, mode, level, max(started_at) AS latest FROM player_matches WHERE player <> 'ai' GROUP BY 1, 2, 3, 4 ORDER BY latest DESC, 2, 3, 4",
  );
  if (groups.length === 0) return 'No matches stored yet. Play one with npm run dev and the database running (npm run db:up).';
  const phones = new Map((await all('SELECT phone_id, name, model, android, app_version FROM players')).map((p) => [p.phone_id, p]));

  for (const g of groups) {
    const key = [g.who, g.game, g.mode, g.level];
    const group = 'who = $1 AND game = $2 AND mode = $3 AND level = $4';
    const phone = phones.get(g.who);
    const who = phone
      ? `${phone.name} \u00b7 ${phone.model ?? 'unknown phone'} \u00b7 ID ${String(g.who).slice(0, 8)}`
      : g.who === 'keyboard' ? 'Keyboard' : everyone ? 'Everyone with a phone' : 'Removed phones';
    const [ai, online] = String(g.level).split(' ');
    const against = `against ${ai === 'people' ? 'people' : `${title(ai)} AI${online ? ', online' : ''}`}`;
    const mode = String(g.mode).replace(SPECIAL, '').replace(CHALLENGE, '').replace(WITH_ITEMS, '').replace(WITH_FOE, '');
    const way = mode === 'friends' ? 'with friends' : mode === 'solo' || g.game === 'sword' ? against : `${mode === 'solo2v2' ? 'solo 2v2' : mode} ${against}`;
    const how = mode === g.mode ? way : `${way}, ${String(g.mode).endsWith(WITH_ITEMS) || g.game === 'badminton' || g.game === 'archery' ? 'with items' : g.game === 'bowling' ? 'with obstacles' : g.game === 'sword' ? 'the challenge' : g.game === 'shell' ? SHELL[String(g.mode)] ?? 'the special way' : g.game === 'golf' ? 'three holes' : g.game === 'pool' ? 'without charms' : g.game === 'boxing' ? (String(g.mode).endsWith(WITH_FOE) ? 'one of the three' : 'all three in a row') : 'the special way'}`;
    out.push('', `=== ${who} \u00b7 ${g.game === 'shell' ? 'Last Shell' : PLAIN[String(g.game)] ?? title(g.game)} ${how} ===`);
    const own = g.game === 'bowling' ? bowlingPart : g.game === 'archery' ? archeryPart : g.game === 'sword' ? swordPart : g.game === 'shell' ? shellPart : String(g.game) in PLAIN ? plainPart : null;
    if (own) {
      await own({ all, head, line }, key);
      continue;
    }
    /** Their own shots (not the AI's while it stood in), for this group. */
    const mine = `FROM player_shots WHERE ${group} AND NOT by_ai`;

    head('1. Results');
    const results = await all(
      `SELECT rules_id, length, min(started_at)::date::text AS since, count(*) FILTER (WHERE ended = 'finished') AS done,
              count(*) FILTER (WHERE winner = team) AS won, count(*) FILTER (WHERE ended <> 'finished') AS cut,
              sum(p.won) AS points_won, sum(p.n) AS points,
              count(*) FILTER (WHERE felt = 'easy') AS easy, count(*) FILTER (WHERE felt = 'right') AS fair, count(*) FILTER (WHERE felt = 'hard') AS hard
       FROM player_matches
       CROSS JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE winner_team = team) AS won FROM points WHERE points.match_id = player_matches.match_id) p
       WHERE ${group} AND main GROUP BY 1, 2 ORDER BY min(started_at)`, key,
    );
    for (const r of results) {
      line(`Settings ${r.rules_id}`, `from ${r.since}, matches to ${r.length} ${g.game === 'tennis' ? 'games' : 'points'}`);
      line('  matches won', share(r.won, r.done) + (n(r.cut) ? `, ${r.cut} not finished` : ''));
      line('  points won', share(r.points_won, r.points));
      if (n(r.easy) + n(r.fair) + n(r.hard)) line('  felt', `too easy ${r.easy}, about right ${r.fair}, too hard ${r.hard}`);
    }

    head('2. Timing');
    // Swings that came too early or late count too, up to where they are no longer meant for that ball.
    const [t] = await all(
      `SELECT count(*) AS n, round(sqrt(avg(timing_ms * timing_ms))) AS spread, round(avg(timing_ms)) AS lean
       ${mine} AND NOT serve AND abs(timing_ms) <= ${MEANT_MS}`, key,
    );
    const [hit] = await all(
      `SELECT count(*) AS n, count(*) FILTER (WHERE quality = 'perfect') AS perfect, round(percentile_cont(0.1) WITHIN GROUP (ORDER BY time_s)::numeric, 2) AS quick
       ${mine} AND NOT serve AND outcome = 'hit'`, key,
    );
    if (n(t!.n) === 0) line('No returns yet', '');
    else {
      const few = n(t!.n) < ENOUGH ? ' (too few to say)' : '';
      line('Usual error', `${t!.spread} ms over ${t!.n} swings${few}${g.game === 'badminton' ? `; the balance simulation assumes ${ASSUMED_SPREAD}` : ''}`);
      line('Leans', n(t!.lean) === 0 ? 'neither way' : `${Math.abs(n(t!.lean))} ms ${n(t!.lean) < 0 ? 'early' : 'late'}`);
    }
    if (n(hit!.n)) {
      line('Perfect hits', share(hit!.perfect, hit!.n));
      line('Quickest returns', `a tenth had ${hit!.quick} s or less from the rival\u2019s hit`);
    }

    const [screen] = await all(
      `SELECT min(screen_delay_ms) AS low, max(screen_delay_ms) AS high, count(*) FILTER (WHERE screen_delay_ms IS NULL) AS before FROM player_matches WHERE ${group} AND main`, key,
    );
    if (screen!.high !== null) line('Screen delay set to', `${screen!.low === screen!.high ? '' : `${screen!.low} to `}${screen!.high} ms, already taken off the timing above${n(screen!.before) ? ` (not in ${screen!.before} from before the setting)` : ''}`);

    head('3. How points end');
    // Every point once. `f` is the last thing that happened in it: a chance not taken, or the last hit.
    const ends = await all(
      `SELECT won, how, count(*) AS n, sum(count(*)) OVER (PARTITION BY won) AS total FROM (
         SELECT p.winner_team = pm.team AS won, CASE
           WHEN last.team = pm.team AND p.winner_team = pm.team THEN CASE WHEN last.slot <> pm.slot AND NOT for_two THEN 'partner' WHEN l.by_ai THEN 'standin' ELSE COALESCE(l.kind, l.shot) END
           WHEN p.winner_team = pm.team THEN 'rival'
           WHEN last.team = pm.team THEN CASE WHEN last.slot <> pm.slot AND NOT for_two THEN 'partner' WHEN l.by_ai THEN 'standin' ELSE p.reason END
           WHEN f.outcome = 'hit' OR f.outcome IS NULL THEN 'unreachable'
           WHEN f.slot <> pm.slot AND NOT for_two THEN 'partner' WHEN f.by_ai THEN 'standin' ELSE f.outcome END AS how
         FROM player_matches pm
         CROSS JOIN LATERAL (SELECT pm.mode = 'solo2v2' AS for_two) one -- they swing for the partner too
         JOIN points p ON p.match_id = pm.match_id
         LEFT JOIN match_players last ON last.match_id = p.match_id AND last.slot = p.last_slot
         LEFT JOIN LATERAL (SELECT * FROM shots WHERE match_id = p.match_id AND point_no = p.no AND outcome <> 'stray' ORDER BY no DESC LIMIT 1) f ON true
         LEFT JOIN LATERAL (SELECT * FROM shots WHERE match_id = p.match_id AND point_no = p.no AND outcome = 'hit' ORDER BY no DESC LIMIT 1) l ON true
         WHERE ${group} AND main) x
       GROUP BY 1, 2 ORDER BY 1, 3 DESC, 2`, key,
    );
    for (const r of ends) line(`${r.won ? 'Won' : 'Lost'}: ${ENDS[String(r.how)] ?? r.how}`, share(r.n, r.total));

    head('4. Balls returned');
    const chances = `${mine} AND NOT serve AND outcome <> 'stray'`;
    // A ball let go that then lands out was no miss.
    const real = `${chances} AND NOT (outcome = 'none' AND won)`;
    for (const r of await all(`SELECT COALESCE(faced, 'unknown') AS faced, count(*) AS n, count(*) FILTER (WHERE outcome = 'hit') AS hit ${real} GROUP BY 1 ORDER BY 2 DESC`, key)) {
      line(`Facing a ${FACED[String(r.faced)] ?? r.faced}`, share(r.hit, r.n));
    }
    const bands = ['under 0.5 s', '0.5 to 0.8 s', '0.8 to 1.2 s', 'over 1.2 s'];
    for (const r of await all(
      `SELECT width_bucket(time_s, ARRAY[0.5, 0.8, 1.2]::float8[]) AS band, count(*) AS n, count(*) FILTER (WHERE outcome = 'hit') AS hit ${real} AND time_s IS NOT NULL GROUP BY 1 ORDER BY 1`, key,
    )) line(`With ${bands[n(r.band)]}`, share(r.hit, r.n));
    const [smash] = await all(`SELECT count(*) AS n, count(*) FILTER (WHERE warned) AS warned ${real} AND faced_kind = 'smash'`, key);
    if (n(smash!.n)) line('Smashes warned of', share(smash!.warned, smash!.n));

    head('5. Misses and the Wi-Fi');
    const misses = await all(`SELECT outcome, count(*) AS n, sum(count(*)) OVER () AS total ${real} AND outcome <> 'hit' GROUP BY 1 ORDER BY 2 DESC`, key);
    if (misses.length === 0) line('No misses', '');
    for (const r of misses) line(title(OUTCOME[String(r.outcome)] ?? r.outcome), share(r.n, r.total));
    const [d] = await all(
      `SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY delay_ms)) AS mid, round(percentile_cont(0.95) WITHIN GROUP (ORDER BY delay_ms)) AS high ${mine} AND delay_ms IS NOT NULL`, key,
    );
    if (d!.mid !== null) line('Swing delay', `${d!.mid} ms, one in twenty over ${d!.high} ms`);
    const [m] = await all(
      `SELECT sum(disconnects) AS drops, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY fps_median)) AS fps, round(min(fps_low)) AS low
       FROM player_matches WHERE ${group} AND main`, key,
    );
    line('Connection lost', `${n(m!.drops)} times`);
    if (m!.fps !== null) line('Picture', `${m!.fps} frames a second, ${m!.low} at the worst`);

    head('6. Controls');
    // Badminton aims by timing, so there the learned direction decides nothing.
    const lanes = g.game !== 'tennis' ? [] : await all(
      `SELECT lane, count(*) AS n, count(*) FILTER (WHERE lane = CASE WHEN x > ${LANE_EDGE} THEN 'right' WHEN x < -${LANE_EDGE} THEN 'left' ELSE 'middle' END) AS there
       FROM (SELECT lane, CASE team WHEN 0 THEN target_x ELSE -target_x END AS x ${mine} AND outcome = 'hit' AND NOT serve AND lane IS NOT NULL) a GROUP BY 1 ORDER BY 1`, key,
    );
    for (const r of lanes) line(`Aimed ${r.lane}, went there`, share(r.there, r.n));
    const [c] = await all(
      `SELECT count(*) FILTER (WHERE outcome = 'stray') AS stray, COALESCE(sum(early_swings), 0) AS early, count(DISTINCT (match_id, point_no)) AS points,
              count(*) FILTER (WHERE serve AND outcome <> 'hit') AS missed_serves, count(*) FILTER (WHERE serve) AS serves
       ${mine}`, key,
    );
    line('Swings at nothing', `${c!.stray} in ${c!.points} points, and ${c!.early} before the ball was near`);
    const [slow] = await all(`SELECT count(*) AS n, count(*) FILTER (WHERE outcome = 'none') AS unseen ${real} AND time_s > 0.8`, key);
    line('No swing, with time to', share(slow!.unseen, slow!.n));
    if (g.game === 'tennis') line('Serve swings off the toss', share(c!.missed_serves, c!.serves));

    head('7. Set-ups: chances, smashes and saves');
    for (const r of await all(`SELECT kind, count(*) AS n, count(*) FILTER (WHERE won) AS won ${mine} AND outcome = 'hit' AND kind IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`, key)) {
      line(`${title(r.kind === 'offBalance' ? 'off balance' : r.kind)}, point won`, share(r.won, r.n));
    }
    const [ch] = await all(`SELECT count(*) AS n, count(*) FILTER (WHERE won) AS won ${mine} AND faced_kind = 'offBalance'`, key);
    line('Chance, point won', share(ch!.won, ch!.n));
    const [b] = g.game !== 'badminton' ? [] : await all(`SELECT count(*) AS n, count(*) FILTER (WHERE shot = 'drop') AS drops ${mine} AND drop_button AND outcome = 'hit' AND NOT serve`, key);
    if (b) line('Drop button gave a drop', share(b.drops, b.n));
  }

  const ai = await all(
    `SELECT game, difficulty, rules_id, count(*) AS n, count(*) FILTER (WHERE outcome = 'hit') AS hit,
            round(sqrt(avg((ai->>'timing_ms')::float8 ^ 2))) AS spread,
            count(*) FILTER (WHERE faced_kind = 'drop') AS drops, count(*) FILTER (WHERE (ai->>'fooled')::boolean) AS fooled,
            count(*) FILTER (WHERE shot = 'smash') AS smashes
     FROM player_shots WHERE by_ai AND NOT serve AND ai IS NOT NULL AND match_id NOT IN (SELECT id FROM matches WHERE online) AND NOT (outcome = 'missed' AND won) GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  );
  if (ai.length) out.push('', '=== The AI, against everyone ===');
  for (const r of ai) {
    head(`${title(r.game)}, ${title(r.difficulty)}, settings ${r.rules_id}`);
    line('Balls returned', share(r.hit, r.n));
    line('Timing drawn', `${r.spread} ms`);
    line('Returns that were smashes', share(r.smashes, r.hit));
    if (r.game === 'badminton') line('Drops that fooled it', share(r.fooled, r.drops));
  }
  for (const computer of [bowlingComputer, archeryComputer, swordComputer, shellComputer]) await computer({ all, head, line }, (text) => { out.push('', `=== ${text} ===`); });
  const ways = await all(
    `SELECT line, count(DISTINCT match_id) AS n, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY delay_ms_median)) AS delay
     FROM match_players WHERE line IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1`,
  );
  const [own] = await all(
    `SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY host_ms_median)) AS mid, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY host_ms_high)) AS high FROM matches WHERE host_ms_median IS NOT NULL`,
  );
  if (ways.length || own!.mid !== null) out.push('', '=== By which way the phones came ===');
  for (const r of ways) line(title(r.line), `${r.n} ${n(r.n) === 1 ? 'match' : 'matches'}${r.delay === null ? '' : `, delay usually ${r.delay} ms`}`);
  if (own!.mid !== null) line('The computer to the server', ` usually ${own!.mid} ms, ${own!.high} ms at its slow moments`);
  return out.join('\n').trimStart();
}
