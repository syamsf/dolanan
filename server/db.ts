import type { PoolConfig } from 'pg';
import type { AimProfile } from '../src/core/aim.ts';
import type { SaveMatch } from '../src/shared/matchData.ts';
import type { Device } from '../src/shared/protocol.ts';
import { MATCH_SCHEMA, writeMatch } from './matches.ts';

/**
 * The game's Postgres store: players by phone ID, each player's learned aim per game, every
 * calibration run, and every match (matches.ts). Only the relay uses it. All SQL here is fixed text with $n parameters.
 */

/** The published port in docker/compose.yaml (5432 is often taken by another local database). */
export const DEFAULT_DB_PORT = 55432;

/** KEY=VALUE lines of a .env file; blanks, comments and other lines are skipped. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

/** Pool settings for the container on this laptop, or with DB_HOST for the one beside this one; null when a user or password is missing. */
export function dbConfig(env: Record<string, string | undefined>, database?: string): PoolConfig | null {
  const user = env.POSTGRES_USER;
  const password = env.POSTGRES_PASSWORD;
  if (!user || !password) return null;
  const port = Number(env.DB_PORT) || (env.DB_HOST ? 5432 : DEFAULT_DB_PORT);
  // Fail fast when the container is not running, and give up on a stuck query (a paused container, a
  // lock held by an open psql session) well inside the host's 10 s wait, so no pool client is held for good.
  return {
    host: env.DB_HOST || '127.0.0.1', port, user, password, database: database ?? env.POSTGRES_DB ?? user,
    connectionTimeoutMillis: 2000, max: 4, query_timeout: 3000, statement_timeout: 3000, lock_timeout: 2000,
  };
}

/** Applied on first use; safe to run again. */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  phone_id   text PRIMARY KEY CHECK (phone_id ~ '^[A-Za-z0-9-]{1,64}$'),
  name       text NOT NULL CHECK (length(name) <= 32),
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS aim_profiles (
  phone_id   text NOT NULL REFERENCES players ON DELETE CASCADE,
  game       text NOT NULL,
  left_deg   double precision NOT NULL,
  middle_deg double precision NOT NULL,
  right_deg  double precision NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (phone_id, game)
);
CREATE TABLE IF NOT EXISTS calibration_runs (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone_id text REFERENCES players ON DELETE SET NULL,
  game     text NOT NULL,
  name     text NOT NULL,
  file     text,
  saved_at timestamptz NOT NULL DEFAULT now(),
  data     jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS calibration_runs_game_saved ON calibration_runs (game, saved_at);
-- One row per recorded swing, for analysis. Every array and cast is guarded, so one run with an
-- unexpected shape reads as nulls or no rows instead of making the whole view fail.
CREATE OR REPLACE VIEW calibration_swings AS
SELECT r.id AS run_id, r.game, r.phone_id, r.name, r.saved_at,
       st.ord AS step_no, st.step->>'id' AS step, sw.ord AS swing_no,
       sw.swing->>'side' AS side,
       CASE WHEN jsonb_typeof(sw.swing->'power') = 'number' THEN (sw.swing->>'power')::double precision END AS power,
       sw.swing->>'read' AS read,
       CASE WHEN jsonb_typeof(sw.swing->'ok') = 'boolean' THEN (sw.swing->>'ok')::boolean END AS ok,
       CASE WHEN jsonb_typeof(sw.swing->'point') = 'number' THEN (sw.swing->>'point')::double precision END AS point,
       CASE WHEN jsonb_typeof(sw.swing->'tip') = 'number' THEN (sw.swing->>'tip')::double precision END AS tip,
       sw.swing
FROM calibration_runs r
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.data->'steps') = 'array' THEN r.data->'steps' ELSE '[]'::jsonb END)
  WITH ORDINALITY AS st(step, ord)
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(st.step->'swings') = 'array' THEN st.step->'swings' ELSE '[]'::jsonb END)
  WITH ORDINALITY AS sw(swing, ord);
${MATCH_SCHEMA}`;

/** A phone that joined the room. */
export interface SeenPhone { name: string; device?: Device; /** on the public site: which phone of the room it is, from 1 */ no?: number }

export interface Store {
  /** Applies the schema once (retried after a failure). */
  ready(): Promise<void>;
  /** Stores one calibration run (the file's JSON); false past the run cap. */
  saveRun(r: { game: string; phoneId: string | null; name: string; file: string | null; data: string }): Promise<boolean>;
  loadAim(game: string, phoneId: string): Promise<AimProfile | null>;
  /** Saves (or with null, drops) a player's aim; false when a new player would pass the player cap. */
  saveAim(game: string, phoneId: string, name: string, profile: AimProfile | null): Promise<boolean>;
  /** Stores a match as it stands and its new point, linking only the phones in `seen`. Safe to repeat. */
  saveMatch(m: SaveMatch, seen: ReadonlyMap<string, SeenPhone>, version: string | null): Promise<void>;
}

export type Queryable = Pick<import('pg').Pool, 'query'>;

/** Past `maxMatches` the oldest matches go. */
export const STORE_CAPS = { maxRuns: 5000, maxPlayers: 1000, maxMatches: 5000 };

export function pgStore(pool: Queryable, caps: typeof STORE_CAPS = STORE_CAPS): Store {
  let schema: Promise<void> | null = null;
  const ready = (): Promise<void> => {
    schema ??= pool.query(SCHEMA).then(() => undefined, (err: unknown) => { schema = null; throw err; });
    return schema;
  };
  const count = async (table: 'players' | 'calibration_runs'): Promise<number> =>
    (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;

  /** Adds or refreshes the player; false when a new one would pass the cap. */
  const upsertPlayer = async (phoneId: string, name: string): Promise<boolean> => {
    const known = await pool.query('UPDATE players SET name = $2, last_seen = now() WHERE phone_id = $1', [phoneId, name]);
    if (known.rowCount) return true;
    if ((await count('players')) >= caps.maxPlayers) return false;
    await pool.query('INSERT INTO players (phone_id, name) VALUES ($1, $2) ON CONFLICT (phone_id) DO UPDATE SET name = $2, last_seen = now()', [phoneId, name]);
    return true;
  };

  /** `m` with each phone that may be named written down as a player, and any other phone's ID left out. */
  const withPlayers = async (m: SaveMatch, seen: ReadonlyMap<string, SeenPhone>): Promise<SaveMatch> => {
    const players = [];
    for (const p of m.head.players) {
      const phone = p.phone_id === null ? undefined : seen.get(p.phone_id);
      const linked = phone !== undefined && (await upsertPlayer(p.phone_id!, phone.name));
      if (linked && phone.device) {
        const { model, android, app } = phone.device;
        await pool.query('UPDATE players SET model = $2, android = $3, app_version = $4 WHERE phone_id = $1', [p.phone_id, model, android, app]);
      }
      players.push({ ...p, phone_id: linked ? p.phone_id : null });
    }
    return { ...m, head: { ...m.head, players } };
  };

  return {
    ready,
    async saveMatch(m, seen, version) {
      await ready();
      const apps = new Map([...seen].map(([id, p]) => [id, p.device?.app ?? null]));
      await writeMatch(pool, await withPlayers(m, seen), version, (p) => ({ app: p.phone_id === null ? null : apps.get(p.phone_id) ?? null, model: null }), caps.maxMatches);
    },
    async saveRun({ game, phoneId, name, file, data }) {
      await ready();
      if ((await count('calibration_runs')) >= caps.maxRuns) return false;
      const linked = phoneId !== null && (await upsertPlayer(phoneId, name));
      await pool.query(
        'INSERT INTO calibration_runs (phone_id, game, name, file, data) VALUES ($1, $2, $3, $4, $5::jsonb)',
        [linked ? phoneId : null, game, name, file, data],
      );
      return true;
    },
    async loadAim(game, phoneId) {
      await ready();
      const r = await pool.query<{ left_deg: number; middle_deg: number; right_deg: number }>(
        'SELECT left_deg, middle_deg, right_deg FROM aim_profiles WHERE phone_id = $1 AND game = $2', [phoneId, game],
      );
      const row = r.rows[0];
      return row ? { left: row.left_deg, middle: row.middle_deg, right: row.right_deg } : null;
    },
    async saveAim(game, phoneId, name, profile) {
      await ready();
      if (profile === null) {
        await pool.query('DELETE FROM aim_profiles WHERE phone_id = $1 AND game = $2', [phoneId, game]);
        return true;
      }
      if (!(await upsertPlayer(phoneId, name))) return false;
      await pool.query(
        `INSERT INTO aim_profiles (phone_id, game, left_deg, middle_deg, right_deg) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (phone_id, game) DO UPDATE SET left_deg = $3, middle_deg = $4, right_deg = $5, updated_at = now()`,
        [phoneId, game, profile.left, profile.middle, profile.right],
      );
      return true;
    },
  };
}
