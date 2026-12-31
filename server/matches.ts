import { ACT, ARROW, MATCH, MOVE, PLAYER, POINT, RUN, SHOT, STRIKE, THROW, type Columns, type MatchHead, type SaveMatch } from '../src/shared/matchData.ts';
import type { Queryable } from './db.ts';

/** The match tables, made from the column lists in src/shared/matchData.ts, and how a match is written and removed. */

const SQL_TYPE: Record<string, string> = { int: 'integer', num: 'double precision', bool: 'boolean', word: 'text', text: 'text', json: 'jsonb' };

const columns = (cols: Columns): string => Object.entries(cols)
  .map(([name, type]) => `  ${name} ${SQL_TYPE[type.replace('?', '')]}${type.endsWith('?') ? '' : ' NOT NULL'}`)
  .join(',\n');
const names = (cols: Columns): string => Object.keys(cols).join(', ');
/** For ON CONFLICT DO UPDATE: every column takes the new value. */
const updates = (cols: Columns): string => Object.keys(cols).map((c) => `${c} = EXCLUDED.${c}`).join(', ');

export const MATCH_SCHEMA = `
ALTER TABLE players ADD COLUMN IF NOT EXISTS model text, ADD COLUMN IF NOT EXISTS android text, ADD COLUMN IF NOT EXISTS app_version text;
CREATE TABLE IF NOT EXISTS matches (
  id uuid PRIMARY KEY,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL,
  game_version text,
${columns(MATCH)}
);
ALTER TABLE matches ADD COLUMN IF NOT EXISTS screen_delay_ms double precision, ADD COLUMN IF NOT EXISTS online boolean, ADD COLUMN IF NOT EXISTS host_ms_median double precision, ADD COLUMN IF NOT EXISTS host_ms_high double precision;
CREATE INDEX IF NOT EXISTS matches_started ON matches (started_at);
CREATE TABLE IF NOT EXISTS match_players (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
  app_version text,
${columns(PLAYER)},
  PRIMARY KEY (match_id, slot),
  FOREIGN KEY (phone_id) REFERENCES players ON DELETE SET NULL
);
-- The phone's model stands here only on the public site, which knows no players; at home it is with the player.
ALTER TABLE match_players ADD COLUMN IF NOT EXISTS model text, ADD COLUMN IF NOT EXISTS total integer, ADD COLUMN IF NOT EXISTS seen_late_ms double precision, ADD COLUMN IF NOT EXISTS line text;
CREATE INDEX IF NOT EXISTS match_players_phone ON match_players (phone_id);
CREATE TABLE IF NOT EXISTS points (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(POINT)},
  PRIMARY KEY (match_id, no)
);
CREATE TABLE IF NOT EXISTS shots (
  match_id uuid NOT NULL,
  point_no integer NOT NULL,
${columns(SHOT)},
  PRIMARY KEY (match_id, point_no, no),
  FOREIGN KEY (match_id, point_no) REFERENCES points ON DELETE CASCADE
);
ALTER TABLE shots ADD COLUMN IF NOT EXISTS head_deg double precision, ADD COLUMN IF NOT EXISTS way_deg double precision, ADD COLUMN IF NOT EXISTS steer double precision;
-- No view may be made on this one with player_matches: an older version of the game drops and remakes that, which would then fail.
CREATE TABLE IF NOT EXISTS throws (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(THROW)},
  PRIMARY KEY (match_id, no)
);
-- The same goes for this one.
CREATE TABLE IF NOT EXISTS arrows (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(ARROW)},
  PRIMARY KEY (match_id, no)
);
ALTER TABLE arrows ADD COLUMN IF NOT EXISTS kind text, ADD COLUMN IF NOT EXISTS lull_ms double precision, ADD COLUMN IF NOT EXISTS gust_ms double precision, ADD COLUMN IF NOT EXISTS golden boolean;
-- And for this one.
CREATE TABLE IF NOT EXISTS strikes (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(STRIKE)},
  PRIMARY KEY (match_id, no)
);
ALTER TABLE strikes ADD COLUMN IF NOT EXISTS full_sword boolean, ADD COLUMN IF NOT EXISTS timely boolean;
-- And for this one, of the sports of quick moves.
CREATE TABLE IF NOT EXISTS moves (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(MOVE)},
  PRIMARY KEY (match_id, no)
);
-- And for these two: each shot and each thing used at a table, and how each run stands.
CREATE TABLE IF NOT EXISTS shells (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(ACT)},
  PRIMARY KEY (match_id, no)
);
CREATE TABLE IF NOT EXISTS shell_runs (
  match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
${columns(RUN)},
  PRIMARY KEY (match_id, slot)
);
-- Each player's side of each match. \`who\` tells two phones with one name apart; every keyboard player is 'keyboard'.
-- In solo 2v2 one phone has two slots: \`main\` is true for only one of them, for counting matches.
-- \`level\` is the AI level they played against, or 'people' when someone was on the other side;
-- a match with another screen is kept apart, as in 'normal online'.
DROP VIEW IF EXISTS player_shots;
DROP VIEW IF EXISTS player_matches;
CREATE VIEW player_matches AS
SELECT mp.match_id, mp.slot, mp.team, mp.kind AS player, CASE mp.kind WHEN 'phone' THEN COALESCE(mp.phone_id, 'removed') ELSE mp.kind END AS who,
       m.game, m.mode, m.length, m.difficulty, left(md5(m.rules::text), 6) AS rules_id, m.game_version, m.started_at, m.ended, m.winner,
       CASE WHEN EXISTS (SELECT 1 FROM match_players o WHERE o.match_id = mp.match_id AND o.team <> mp.team AND o.kind <> 'ai') THEN 'people' ELSE m.difficulty || CASE WHEN m.online THEN ' online' ELSE '' END END AS level,
       mp.disconnects, mp.felt, m.fps_median, m.fps_low, m.screen_delay_ms, m.mode <> 'solo2v2' OR mp.slot <> 1 AS main
FROM match_players mp JOIN matches m ON m.id = mp.match_id;
-- Every shot with its match, player and point, for the report and for your own questions. \`won\`: their side won the point.
CREATE VIEW player_shots AS
SELECT pm.who, pm.player, pm.team, pm.game, pm.mode, pm.level, pm.difficulty, pm.rules_id, pm.game_version, pm.started_at, pm.screen_delay_ms,
       p.winner_team = pm.team AS won, p.reason, p.last_slot, p.hits, s.*
FROM shots s
JOIN points p ON p.match_id = s.match_id AND p.no = s.point_no
JOIN player_matches pm ON pm.match_id = s.match_id AND pm.slot = s.slot;
`;

const SAVE_MATCH = `INSERT INTO matches (id, started_at, ended_at, game_version, ${names(MATCH)})
SELECT $1, now() - make_interval(secs => $4), now(), $3, ${names(MATCH)} FROM jsonb_populate_record(null::matches, $2::jsonb) r
ON CONFLICT (id) DO UPDATE SET ended_at = CASE matches.ended WHEN 'finished' THEN matches.ended_at ELSE now() END, ${updates(MATCH)}
RETURNING (xmax = 0) AS added`;
const SAVE_PLAYERS = `INSERT INTO match_players (match_id, app_version, model, ${names(PLAYER)})
SELECT $1, app_version, model, ${names(PLAYER)} FROM jsonb_populate_recordset(null::match_players, $2::jsonb)
ON CONFLICT (match_id, slot) DO UPDATE SET app_version = COALESCE(EXCLUDED.app_version, match_players.app_version), model = COALESCE(EXCLUDED.model, match_players.model), ${updates(PLAYER)}`;
const SAVE_SHOTS = `INSERT INTO shots (match_id, point_no, ${names(SHOT)})
SELECT $1, $2, ${names(SHOT)} FROM jsonb_populate_recordset(null::shots, $3::jsonb) ON CONFLICT DO NOTHING`;
const saveOne = (table: string, cols: Columns): string => `INSERT INTO ${table} (match_id, ${names(cols)})
SELECT $1, ${names(cols)} FROM jsonb_populate_record(null::${table}, $2::jsonb) ON CONFLICT DO NOTHING`;
const SAVE_STRIKES = `INSERT INTO strikes (match_id, ${names(STRIKE)})
SELECT $1, ${names(STRIKE)} FROM jsonb_populate_recordset(null::strikes, $2::jsonb) ON CONFLICT DO NOTHING`;
const SAVE_MOVES = `INSERT INTO moves (match_id, ${names(MOVE)})
SELECT $1, ${names(MOVE)} FROM jsonb_populate_recordset(null::moves, $2::jsonb) ON CONFLICT DO NOTHING`;
const SAVE_ACTS = `INSERT INTO shells (match_id, ${names(ACT)})
SELECT $1, ${names(ACT)} FROM jsonb_populate_recordset(null::shells, $2::jsonb) ON CONFLICT DO NOTHING`;
const SAVE_RUNS = `INSERT INTO shell_runs (match_id, ${names(RUN)})
SELECT $1, ${names(RUN)} FROM jsonb_populate_recordset(null::shell_runs, $2::jsonb) ON CONFLICT (match_id, slot) DO UPDATE SET ${updates(RUN)}`;
const SAVE_POINT = saveOne('points', POINT);
const SAVE_THROW = saveOne('throws', THROW);
const SAVE_ARROW = saveOne('arrows', ARROW);
const DROP_OLDEST = 'DELETE FROM matches WHERE id IN (SELECT id FROM matches ORDER BY started_at DESC, id OFFSET $1)';

/**
 * Writes the match as it stands, then the new point and its shots, the new throw or arrow, or the strikes, or the shots and things, of a round, or the moves of a point. Not one transaction: each step can be
 * repeated, and the host sends a point again until every step has worked. `about`: what is known of a player's phone.
 */
export async function writeMatch(db: Queryable, m: SaveMatch, version: string | null, about: (p: MatchHead['players'][number]) => { app: string | null; model: string | null }, maxMatches: number): Promise<void> {
  const { players, runs, ...head } = m.head;
  const saved = await db.query<{ added: boolean }>(SAVE_MATCH, [m.id, JSON.stringify(head), version, m.age]);
  if (saved.rows[0]?.added) await db.query(DROP_OLDEST, [maxMatches]);
  const rows = players.map((p) => {
    const { app, model } = about(p);
    return { ...p, app_version: app, model };
  });
  await db.query(SAVE_PLAYERS, [m.id, JSON.stringify(rows)]);
  if (runs) await db.query(SAVE_RUNS, [m.id, JSON.stringify(runs)]);
  if (!m.record) return;
  if ('throw' in m.record) {
    await db.query(SAVE_THROW, [m.id, JSON.stringify(m.record.throw)]);
    return;
  }
  if ('arrow' in m.record) {
    await db.query(SAVE_ARROW, [m.id, JSON.stringify(m.record.arrow)]);
    return;
  }
  if ('strikes' in m.record) {
    await db.query(SAVE_STRIKES, [m.id, JSON.stringify(m.record.strikes)]);
    return;
  }
  if ('acts' in m.record) {
    await db.query(SAVE_ACTS, [m.id, JSON.stringify(m.record.acts)]);
    return;
  }
  if ('moves' in m.record) {
    await db.query(SAVE_MOVES, [m.id, JSON.stringify(m.record.moves)]);
    return;
  }
  await db.query(SAVE_POINT, [m.id, JSON.stringify(m.record.point)]);
  await db.query(SAVE_SHOTS, [m.id, m.record.point.no, JSON.stringify(m.record.shots)]);
}

/** What was removed for one phone. */
export interface Forgotten { matches: number; shared: number; runs: number; files: string[] }

/**
 * Removes a phone: its player, aim and calibration runs, and the matches where it was the only phone. A match
 * shared with another phone stays for that player, with this one's ID, name and aim taken out. `files` are the
 * calibration files still on disk. Null when the phone is not known.
 */
export async function forgetPhone(db: Queryable, phoneId: string): Promise<Forgotten | null> {
  if (!(await db.query('SELECT 1 FROM players WHERE phone_id = $1', [phoneId])).rowCount) return null;
  const alone = await db.query(
    `DELETE FROM matches m WHERE EXISTS (SELECT 1 FROM match_players p WHERE p.match_id = m.id AND p.phone_id = $1)
     AND NOT EXISTS (SELECT 1 FROM match_players p WHERE p.match_id = m.id AND p.kind = 'phone' AND p.phone_id IS DISTINCT FROM $1
                     AND NOT (p.phone_id IS NULL AND p.name = '(removed)'))`, [phoneId],
  );
  const shared = await db.query(
    "UPDATE match_players SET phone_id = NULL, name = '(removed)', aim = NULL, app_version = NULL WHERE phone_id = $1", [phoneId],
  );
  const runs = await db.query<{ file: string | null }>('DELETE FROM calibration_runs WHERE phone_id = $1 RETURNING file', [phoneId]);
  await db.query('DELETE FROM players WHERE phone_id = $1', [phoneId]);
  return {
    matches: alone.rowCount ?? 0, shared: shared.rowCount ?? 0, runs: runs.rowCount ?? 0,
    files: runs.rows.flatMap((r) => (r.file === null ? [] : [r.file])),
  };
}
