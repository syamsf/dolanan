/**
 * What is stored about a match. Each list names a table's columns and their types once: it checks what the
 * host sends, makes the tables (server/db.ts) and gives the row types. A `?` type may be null.
 */

type ColType = 'int' | 'num' | 'bool' | 'word' | 'text' | 'json';
export type Columns = Record<string, ColType | `${ColType}?`>;
interface Values { int: number; num: number; bool: boolean; word: string; text: string; json: unknown }
type Value<T> = T extends `${infer B extends ColType}?` ? Values[B] | null : T extends ColType ? Values[T] : never;
export type Row<C extends Columns> = { -readonly [K in keyof C]: Value<C[K]> };

/** After the mode of a match played the sport's other way (Game.special), so that reports keep it apart. */
export const SPECIAL = '-special';
/** ... and of one played its third way, a run. */
export const CHALLENGE = '-challenge';
/** ... and of one played with items beside another way (Game.special.plus). */
export const WITH_ITEMS = '-items';
/** ... and against one of the named opponents; whom, is among its rules. */
export const WITH_FOE = '-foe';

export const MATCH = {
  /** finished, or cut off (the page was closed) */
  ended: 'word', seconds: 'num', game: 'word', mode: 'word', length: 'int', difficulty: 'word', seed: 'num',
  score: 'text',
  /** a team, or a slot in a sport played each for themselves, where a finished match without one is a draw */
  winner: 'int?',
  /** the AI settings and tuning numbers in force */
  rules: 'json',
  paused_s: 'num', fps_median: 'num?', /** of the slowest 5% of frames */ fps_low: 'num?',
  /** the screen delay setting, already taken off every timing_ms; null in matches from before it */
  screen_delay_ms: 'num?',
  /** someone played at another screen; null in matches from before that */
  online: 'bool?',
  /** on the public site: how long the way of the computer that ran it took to the server and back, usually and in the worst tenth */
  host_ms_median: 'num?', host_ms_high: 'num?',
} as const satisfies Columns;

export const PLAYER = {
  slot: 'int', /** their slot, in a sport played each for themselves */ team: 'int', /** phone, keyboard or ai */ kind: 'word', phone_id: 'text?', name: 'text',
  /** the learned aim used, or null */
  aim: 'json?',
  delay_ms_median: 'num?', delay_ms_high: 'num?', disconnects: 'int', ai_took_over_s: 'num',
  /** easy, right, hard, or null when not answered */
  felt: 'word?',
  /** their own score, in a sport played each for themselves */
  total: 'int?',
  /** at another screen: how late they usually saw the match, already taken off every timing_ms */
  seen_late_ms: 'num?',
  /** on the public site: by which way their phone mostly came, direct, relay or server; null in matches from before that, and without a phone */
  line: 'word?',
} as const satisfies Columns;

export const POINT = {
  no: 'int', server_slot: 'int?', winner_team: 'int',
  /** in, out, net, doubleFault or dead */
  reason: 'word',
  last_slot: 'int?', hits: 'int', seconds: 'num', score_after: 'text',
} as const satisfies Columns;

/** One row per chance to hit, serve, or swing at nothing. */
export const SHOT = {
  no: 'int', slot: 'int', by_ai: 'bool', serve: 'bool', /** match time of the contact, s */ at_s: 'num',
  // what they faced
  faced: 'word?', faced_kind: 'word?', /** from the rival's hit to the contact */ time_s: 'num?', run_m: 'num?', height_m: 'num?',
  /** a smash warning was shown */
  warned: 'bool',
  // what they did
  /** hit, early, late, lag, missed (swung in time, did not reach it), none (no swing) or stray (nothing to hit) */
  outcome: 'word',
  /** negative is early */
  timing_ms: 'num?', power: 'num?', side: 'word?', tip_deg: 'num?', point_deg: 'num?', drop_button: 'bool', delay_ms: 'num?',
  /** compass headings, only good within a match: where the racket pointed and where its tip went */ head_deg: 'num?', way_deg: 'num?', /** what was made of them: -1 left to 1 right */ steer: 'num?',
  /** swings before the window, and after the one that counted */
  early_swings: 'int', extra_swings: 'int',
  // what came of it
  shot: 'word?', kind: 'word?', quality: 'word?', /** the direction the learned aim read */ lane: 'word?', target_x: 'num?', target_z: 'num?',
  /** returned, in (won the point), out, net, fault, let or dead */
  landed: 'word?',
  /** the AI's draws: planned timing, shot, fooled */
  ai: 'json?',
} as const satisfies Columns;

/** One row per ball in a sport of throwing. */
export const THROW = {
  no: 'int', slot: 'int', by_ai: 'bool', /** from 1 */ frame: 'int', ball: 'int', /** the first ball at a full rack */ fresh: 'bool',
  /** match time of the count, s */ at_s: 'num',
  // the ball: where from the middle, + = right; the way the player had turned, and the way it went
  place_m: 'num', aimed_deg: 'num?', angle_deg: 'num', speed_kmh: 'num', /** from -1, to the right, to 1 */ curve: 'num', gutter: 'bool',
  // the pins before and after, ten 0s and 1s, the front one first
  stood: 'word', remained: 'word', felled: 'int',
  // as the phone measured it: the arm's speed, deg/s, the wrist's turn, + = left, and a compass heading
  dps: 'num?', twist_deg: 'num?', heading_deg: 'num?', delay_ms: 'num?',
} as const satisfies Columns;

/** One row per arrow in a sport with a bow. */
export const ARROW = {
  no: 'int', slot: 'int', by_ai: 'bool', /** from 1 */ target: 'int', arrow: 'int', /** match time of the count, s */ at_s: 'num',
  dist_m: 'num', moving: 'bool', /** + = to the right */ wind_ms: 'num',
  // the shot: + = right and up; the string from 0 to 1
  yaw_deg: 'num', pitch_deg: 'num', pull: 'num',
  /** from the target's middle, or the nearest balloon's, where it crossed its plane, also beside it, + = right and up; null when it did not, or hit a kite */
  off_x_m: 'num?', off_y_m: 'num?', /** as shot, also of a golden one, which counts double */ points: 'int', kite: 'bool',
  // still, slide, swing, hedge or balloons; the wind there at its weakest, and at the height of the gust then; the last of the match: all null in rows from before them
  kind: 'word?', lull_ms: 'num?', gust_ms: 'num?', golden: 'bool?',
  // as the phone measured it: upright or flat, how unsteady it was before the shot, how far lifting the finger moved it, and since the pull began
  hold: 'word?', shake_deg: 'num?', jerk_deg: 'num?', aim_s: 'num?', delay_ms: 'num?',
} as const satisfies Columns;

/** One row per swing or stab in a sport with a sword, also the computer's cuts. Lines in degrees from 0, level, over 90, upright, to 180, as whoever swung sees them. */
export const STRIKE = {
  no: 'int', slot: 'int', by_ai: 'bool', /** from 1 */ round: 'int', /** match time it was judged, and into the round, s */ at_s: 'num', clock_s: 'num',
  /** cut or stab */ kind: 'word', /** of a cut */ line_deg: 'num?', /** the other one's sword, null when that was no guard */ guard_deg: 'num?', /** between the two, 0 to 90 */ across_deg: 'num?',
  /** hit, counter, glance, blocked or clash */ came: 'word', /** 0 to 1 */ strength: 'num', push_m: 'num', /** the deck behind the other one before that */ edge_m: 'num',
  /** one of too many at once */ wild: 'bool',
  /** how late it came, or for the computer's the news of the other one's guard */ delay_ms: 'num?',
  /** With a sword filled by blocks, and blocked by a guard that got there at the last moment; null before 2026-12-26. */
  full_sword: 'bool?', timely: 'bool?',
} as const satisfies Columns;

/**
 * One row per move in a sport of quick moves (Game.moves): what somebody was asked for, what their hand did, how well timed it was and what came of it; also what
 * the computer did, and how each point ended (`what`: end, at whoever had the ball last). The words are in MOVE_WORDS, the names of the numbers in MOVE_MORE.
 */
export const MOVE = {
  no: 'int', slot: 'int', by_ai: 'bool', /** the point, round, hole, ball or shot of the match, from 1 */ part: 'int', /** match time, s */ at_s: 'num',
  /** what came at them */ faced: 'word?', /** the arrow they were shown */ asked: 'word?', /** which way they moved, null for a key and for none */ way: 'word?',
  /** the shot, or whatever they did */ what: 'word', came: 'word',
  /** negative is early; the way of the news and of the picture already taken off */ timing_ms: 'num?', /** 0 to 1 */ strength: 'num?', /** their side won the point; null where there are none */ won: 'bool?', delay_ms: 'num?',
  /** numbers that only that sport has */ more: 'json?',
} as const satisfies Columns;

/** Every word that may stand in MOVE. One that is new in a sport has to be added here: a match with another one is not taken. */
export const MOVE_WORDS = {
  faced: 'serve deep dink wide drop drive speed lob smash three corner tray feet pop top back side flat high spike ball straight hook upper body gold sight big magnet ghost bomb heavy again shaky tight low hold load heave open brace slide fast slow curve bad',
  asked: 'up down left right any',
  way: 'up down left right push',
  what: 'swing serve deep dink wide drop drive speed lob smash three corner tray feet pop top back side flat end jump spike receive set block shot dunk steal cross pass straight hook upper body lean guard clinch duck rise '
    + 'charm throw lunge special out last stroke iron wedge putter wood suit flick heave brace kick dive bat pitch carry field',
  came: 'perfect good weak early late soon low far spin kitchen missed none net out glass in stopped touched tried spike blocked line won slow fooled hit counter past struck '
    + 'heavy wide light nail rubber thorns feather magnet second anchor ember sight big ghost bomb again shaky gap burst stop cup water tee fairway green fringe rough bunker white wrong air black foul row head steal elephant person ant slid held goal saved post over single double triple home caught let looked drop pass',
} as const;
/** The numbers of `more`. Metres, seconds, degrees, or 0 to 1, and 1 for yes. */
export const MOVE_MORE = 'height side run hard net jump power need bend wind before after spin top drawn pots left wound well crack by pts gold hot three pressed dist hurt breath lean downs secs helped place turn x z shake jerk up step pump offX offY';

/** One row per shot and per thing used at a table, in the order in which they happened; only once a round is over does it leave the page. */
export const ACT = {
  no: 'int', slot: 'int', by_ai: 'bool', /** from 1 */ round: 'int', load: 'int', /** match time, s */ at_s: 'num', /** of a run, from 1 */ night: 'int?',
  /** shot, or the thing; mirrored, leech and burst: what a trap or a charm did for `slot` */ what: 'word', /** the slot it was for */ target: 'int?',
  // of a shot: what it was, and what was special about it; the chance that it would go well, by all that player could know; and whether they had seen the shell
  live: 'bool?', sort: 'word?', good_pct: 'num?', seen: 'bool?',
  /** lamps, of the target or, without one, of whoever did it */ lost: 'int', lit: 'int', /** shells in the gun before it */ left_in: 'int', points: 'int?',
  /** phone, touch, keys, alone (by itself) or doll; carbon: with a copy */ how: 'word', /** from picking it up to the end of the movement */ took_s: 'num?',
} as const satisfies Columns;

/** One row per player of a run, or of a match among friends with a stall: how it stands, written again after each round. */
export const RUN = {
  slot: 'int', /** nights won */ nights: 'int?', /** there now, or when it was lost */ points: 'int', /** taken home, lost, or null: not over */ kept: 'bool?',
  charms: 'json', masks: 'json?', /** by shots */ earned: 'int', spent: 'int', bought: 'json',
} as const satisfies Columns;

export type MatchHead = Row<typeof MATCH> & { players: Row<typeof PLAYER>[]; runs?: Row<typeof RUN>[] };
export type PointRow = Row<typeof POINT>;
export type ShotRow = Row<typeof SHOT>;
export type ThrowRow = Row<typeof THROW>;
export type ArrowRow = Row<typeof ARROW>;
export type StrikeRow = Row<typeof STRIKE>;
export type ActRow = Row<typeof ACT>;
export type MoveRow = Omit<Row<typeof MOVE>, 'more'> & { more: Record<string, number> | null };
export type RunRow = Row<typeof RUN>;
export interface PointRecord { point: PointRow; shots: ShotRow[] }
/** What a match is stored by: by the point, the throw, the arrow, a round's strikes, a round's shots and things or a point's moves, of which there is at least one. */
export type MatchRecord = PointRecord | { throw: ThrowRow } | { arrow: ArrowRow } | { strikes: StrikeRow[] } | { acts: ActRow[] } | { moves: MoveRow[] };
/** Its number in the match, from 1, or that of the first one in it; null for none. */
export const recordNo = (r: MatchRecord | undefined): number | null => (r === undefined ? null : ('throw' in r ? r.throw : 'arrow' in r ? r.arrow : 'strikes' in r ? r.strikes[0]! : 'acts' in r ? r.acts[0]! : 'moves' in r ? r.moves[0]! : r.point).no);

/** `id` is made by the host, `age` is how long ago the match began, s. Sending the same record again is harmless. */
export interface SaveMatch { id: string; age: number; head: MatchHead; record?: MatchRecord }

export const FELT = ['easy', 'right', 'hard'] as const;
export type Felt = (typeof FELT)[number];

const MAX_AGE_S = 30 * 24 * 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WORD = /^[A-Za-z0-9-]{1,24}$/;
/** A full record stays under the socket's largest message (MAX_CALIBRATION_BYTES * 2), which would otherwise be cut off. */
export const LIMITS = { text: 64, json: 8000, shots: 600, points: 400, strikes: 300, allStrikes: 5000 } as const;

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

function fits(v: unknown, type: string): boolean {
  switch (type) {
    case 'int': return Number.isInteger(v) && Math.abs(v as number) < 2 ** 31;
    case 'num': return typeof v === 'number' && Number.isFinite(v);
    case 'bool': return typeof v === 'boolean';
    case 'word': return typeof v === 'string' && WORD.test(v);
    case 'text': return typeof v === 'string' && v.length <= LIMITS.text && !v.includes('\u0000');
    default: return v !== undefined && JSON.stringify(v).length <= LIMITS.json && !JSON.stringify(v).includes('\\u0000');
  }
}

/** `v` with only the listed columns, or null when one is missing or has the wrong type. */
function row<C extends Columns>(cols: C, v: unknown): Row<C> | null {
  if (!isObj(v)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, t] of Object.entries(cols)) {
    const x = v[k] ?? null;
    if (x === null ? !t.endsWith('?') : !fits(x, t.replace('?', ''))) return null;
    out[k] = x;
  }
  return out as Row<C>;
}

function rows<C extends Columns>(cols: C, v: unknown, max: number): Row<C>[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = v.map((r) => row(cols, r));
  return out.includes(null) ? null : (out as Row<C>[]);
}

const KNOWN = Object.entries(MOVE_WORDS).map(([col, words]) => [col, new Set(words.split(' '))] as const);
const NUMBERS: ReadonlySet<string> = new Set(MOVE_MORE.split(' '));
/** Only words and numbers of ours, so that nothing else can ever stand there. */
const ownWords = (r: Row<typeof MOVE>): boolean => KNOWN.every(([col, words]) => { const w = r[col as keyof typeof MOVE_WORDS]; return w === null || words.has(w); })
  && (r.more === null || (isObj(r.more) && Object.entries(r.more).every(([k, v]) => NUMBERS.has(k) && fits(v, 'num'))));

/** A host's match record, or null when anything in it is not as listed above. */
export function parseSaveMatch(m: Record<string, unknown>): SaveMatch | null {
  if (typeof m.id !== 'string' || !UUID.test(m.id) || !isObj(m.head)) return null;
  if (!fits(m.age, 'num') || (m.age as number) < 0 || (m.age as number) > MAX_AGE_S) return null;
  const age = m.age as number;
  const head = row(MATCH, m.head);
  const players = rows(PLAYER, m.head.players, 4);
  if (!head || !players) return null;
  const runs = m.head.runs === undefined ? undefined : rows(RUN, m.head.runs, 4);
  if (runs === null) return null;
  const full = { ...head, players, ...(runs ? { runs } : {}) };
  if (m.record === undefined) return { id: m.id, age, head: full };
  if (!isObj(m.record)) return null;
  const numbered = (r: { no: number } | null): boolean => r !== null && r.no >= 1 && r.no <= LIMITS.points;
  if (m.record.throw !== undefined) {
    const thrown = row(THROW, m.record.throw);
    return numbered(thrown) ? { id: m.id, age, head: full, record: { throw: thrown! } } : null;
  }
  if (m.record.arrow !== undefined) {
    const arrow = row(ARROW, m.record.arrow);
    return numbered(arrow) ? { id: m.id, age, head: full, record: { arrow: arrow! } } : null;
  }
  if (m.record.strikes !== undefined) {
    const strikes = rows(STRIKE, m.record.strikes, LIMITS.strikes);
    return strikes && strikes.length > 0 && strikes.every((s) => s.no >= 1 && s.no <= LIMITS.allStrikes) ? { id: m.id, age, head: full, record: { strikes } } : null;
  }
  if (m.record.acts !== undefined) {
    const acts = rows(ACT, m.record.acts, LIMITS.strikes);
    return acts && acts.length > 0 && acts.every((s) => s.no >= 1 && s.no <= LIMITS.allStrikes) ? { id: m.id, age, head: full, record: { acts } } : null;
  }
  if (m.record.moves !== undefined) {
    const moves = rows(MOVE, m.record.moves, LIMITS.strikes);
    return moves && moves.length > 0 && moves.every((s) => s.no >= 1 && s.no <= LIMITS.allStrikes && ownWords(s)) ? { id: m.id, age, head: full, record: { moves: moves as MoveRow[] } } : null;
  }
  const point = row(POINT, m.record.point);
  const shots = rows(SHOT, m.record.shots, LIMITS.shots);
  return point && shots && numbered(point) ? { id: m.id, age, head: full, record: { point, shots } } : null;
}
