import { ITEMS } from '../src/games/shell/rules.ts';
import { CHALLENGE, FELT, LIMITS, SPECIAL, WITH_FOE, WITH_ITEMS, type MatchRecord, type SaveMatch } from '../src/shared/matchData.ts';
import type { Queryable, SeenPhone, Store } from './db.ts';
import { pgStore } from './db.ts';
import { writeMatch } from './matches.ts';

/** How the public site keeps matches: what was played and how, and nothing about who it was. The page leaves names out too, but whoever has the page can change it. */

const GAMES: ReadonlySet<string> = new Set(['tennis', 'badminton', 'bowling', 'archery', 'sword', 'shell', 'pickle', 'padel', 'ping', 'volley', 'basket', 'hoops', 'boxing', 'golf', 'gasing', 'kelereng', 'tambang', 'penalty', 'batting', 'sendok', 'pool']);
const LEVELS: ReadonlySet<string> = new Set(['easy', 'normal', 'hard']);
const MODEL = /^[A-Za-z0-9 _.()+-]{1,40}$/;

/** Scores as the sports write them: `A 2 - 1 B`, `21 \u2013 19`, `12 \u2013 9 \u2013 14`, `12 \u00b7 9 \u00b7 14 \u00b7 3`, `850`, `5 of 6 beaten`; and in a match `2-1 40-AD`. Anything else could be a message. */
const SCORE = /^(?:A \d{1,3} - \d{1,3} B|\d{1,6}(?: ?[\u2013\u00b7] ?\d{1,6}){0,3}|\d{1,2} of \d{1,2} beaten)$/;
const SCORE_AFTER = /^(?:\d{1,3}-\d{1,3} )?(?:\d{1,3}|AD)-(?:\d{1,3}|AD)$/;
const score = (s: string): string => (SCORE.test(s) || SCORE_AFTER.test(s) ? s : '');

/** Numbers, yes and no, and what our own settings are called. */
function plain(v: unknown): unknown {
  if (typeof v === 'string') return /^[a-z][A-Za-z]{0,23}$/.test(v) ? v : '';
  if (Array.isArray(v)) return v.map(plain);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => /^[a-z][A-Za-z0-9_]{0,23}$/.test(k)).map(([k, x]) => [k, plain(x)]));
}

const SHOTS = 'clear drive drop flat lift lob serve serveLong serveShort slice smash topspin';
const KINDS = 'smash drop save offBalance';
const POINT_ENDS = 'in out net doubleFault dead';
/** Every word there is, by the column it stands in. One that is new in a sport has to be added here, or it is stored as `other`. */
const WORDS = {
  match: { ended: 'finished cut', mode: ['solo', 'solo2v2', 'singles', 'doubles', 'friends'].flatMap((m) => [m, m + SPECIAL, m + CHALLENGE, m + WITH_ITEMS, m + WITH_FOE]).join(' ') },
  player: { kind: 'phone keyboard ai', felt: FELT.join(' '), line: 'direct relay server' },
  point: { reason: POINT_ENDS },
  shot: {
    faced: SHOTS, faced_kind: KINDS, outcome: 'hit early late lag missed none stray', side: 'fore back auto', shot: SHOTS, kind: KINDS, quality: 'perfect good weak',
    lane: 'left middle right', landed: `${POINT_ENDS} returned fault let`,
  },
  arrow: { kind: 'still slide swing hedge balloons', hold: 'upright flat' },
  strike: { kind: 'cut stab', came: 'hit counter glance blocked clash' },
  act: { what: ['shot mirrored leech burst bell', ...ITEMS].join(' '), sort: 'gold salt honey echo', how: 'phone touch keys alone doll carbon' },
} as const;

/** `row` with only words of ours in those columns. */
function ours<R extends object>(row: R, words: Record<string, string>): R {
  const out = { ...row } as Record<string, unknown>;
  for (const [col, known] of Object.entries(words)) if (out[col] !== null && !known.split(' ').includes(out[col] as string)) out[col] = 'other';
  return out as R;
}

const refused = (code: string): Error => Object.assign(new Error(`a match is not taken: ${code}`), { code });

function plainRecord(r: MatchRecord): MatchRecord {
  if ('throw' in r) {
    const pins = (s: string): string => (/^[01]{10}$/.test(s) ? s : 'other');
    return { throw: { ...r.throw, stood: pins(r.throw.stood), remained: pins(r.throw.remained) } };
  }
  if ('arrow' in r) return { arrow: ours(r.arrow, WORDS.arrow) };
  if ('strikes' in r) return { strikes: r.strikes.map((s) => ours(s, WORDS.strike)) };
  if ('acts' in r) return { acts: r.acts.map((a) => ours(a, WORDS.act)) };
  if ('moves' in r) return r; // only words of ours are taken at all (MOVE_WORDS)
  // Each number is stored once: without a bound there would be no end to them.
  if (r.shots.some((s) => s.no < 1 || s.no > LIMITS.shots)) throw refused('numbers');
  return { point: { ...ours(r.point, WORDS.point), score_after: score(r.point.score_after) }, shots: r.shots.map((s) => ({ ...ours(s, WORDS.shot), ai: plain(s.ai) })) };
}

/** What a changed page can still leave here are numbers, and words of small letters in a setting. Throws for a match of a sport or level that there is not: a report is made by those. */
export function withoutIdentity(m: SaveMatch): SaveMatch {
  const { head } = m;
  if (!GAMES.has(head.game) || !LEVELS.has(head.difficulty)) throw refused('sport');
  return {
    id: m.id, age: m.age,
    head: {
      ...ours(head, WORDS.match), score: score(head.score), rules: plain(head.rules),
      players: head.players.map((p) => ({ ...ours(p, WORDS.player), name: p.kind === 'ai' ? 'AI' : `Player ${p.slot + 1}`, phone_id: null, aim: null })),
      ...(head.runs ? { runs: head.runs.map((r) => ({ ...r, charms: plain(r.charms), masks: plain(r.masks), bought: plain(r.bought) })) } : {}),
    },
    ...(m.record ? { record: plainRecord(m.record) } : {}),
  };
}

const fits = (s: string | undefined): string | null => (s !== undefined && MODEL.test(s) ? s : null);

/** How often it is looked at how large the database is, ms. */
const LOOK_MS = 60_000;

/** Past `matches` the oldest go; past `mb` no new one is taken. */
export function siteStore(pool: Queryable, caps: { matches: number; mb: number }): Store {
  const { ready } = pgStore(pool);
  let looked = -Infinity;
  let full = false;
  const isFull = async (): Promise<boolean> => {
    if (Date.now() - looked < LOOK_MS) return full;
    looked = Date.now();
    full = Number((await pool.query<{ size: string }>('SELECT pg_database_size(current_database())::text AS size')).rows[0]!.size) > caps.mb * 1e6;
    return full;
  };
  return {
    ready,
    async saveMatch(m, seen, version) {
      const clean = withoutIdentity(m);
      await ready();
      if ((await isFull()) && !(await pool.query('SELECT 1 FROM matches WHERE id = $1', [m.id])).rowCount) throw refused('full');
      // The page names a phone by its number in the room; what kind it is that phone has said itself.
      const phones = new Map<string, SeenPhone>([...seen.values()].map((p) => [String(p.no), p]));
      const bySlot = new Map(m.head.players.map((p) => [p.slot, p.phone_id === null ? undefined : phones.get(p.phone_id)?.device]));
      await writeMatch(pool, clean, version, ({ slot }) => ({ app: fits(bySlot.get(slot)?.app), model: fits(bySlot.get(slot)?.model) }), caps.matches);
    },
    // Movements stay nowhere, and learned aim in the visitor's own browser.
    saveRun: async () => false,
    loadAim: async () => null,
    saveAim: async () => false,
  };
}
