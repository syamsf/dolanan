import type { MatchRecord, SaveMatch } from '../src/shared/matchData.ts';
import type { Queryable, SeenPhone, Store } from './db.ts';
import { pgStore } from './db.ts';
import { writeMatch } from './matches.ts';

/** How the public site keeps matches: what was played and how, and nothing about who it was. The page leaves names out too, but whoever has the page can change it. */

const GAMES: ReadonlySet<string> = new Set(['tennis', 'badminton', 'bowling', 'archery', 'sword', 'shell']);
const LEVELS: ReadonlySet<string> = new Set(['easy', 'normal', 'hard']);
/** Points, games and rounds as the sports write them, with no other words. */
const SCORE = /^(?:[0-9 \u2013\u00b7:.,\/-]|\b(?:of|beaten|AD|A|B)\b)*$/;
const MODEL = /^[A-Za-z0-9 _.()+-]{1,40}$/;

const score = (s: string): string => (SCORE.test(s) ? s : '');

/** Numbers, yes and no, and single words of ours. A phone's ID has digits in it, and most names have a space or a friend to go with. */
function plain(v: unknown): unknown {
  if (typeof v === 'string') return /^[A-Za-z]{1,24}$/.test(v) ? v : '';
  if (Array.isArray(v)) return v.map(plain);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(k)).map(([k, x]) => [k, plain(x)]));
}

function plainRecord(r: MatchRecord): MatchRecord {
  if (!('point' in r)) return r; // numbers and single words only, by src/shared/matchData.ts
  return { point: { ...r.point, score_after: score(r.point.score_after) }, shots: r.shots.map((s) => ({ ...s, ai: plain(s.ai) })) };
}

/** Throws for a match of a sport or level that there is not: a report is made by those. */
export function withoutIdentity(m: SaveMatch): SaveMatch {
  const { head } = m;
  if (!GAMES.has(head.game) || !LEVELS.has(head.difficulty)) throw new Error('not a match of ours');
  return {
    id: m.id, age: m.age,
    head: {
      ...head, score: score(head.score), rules: plain(head.rules),
      players: head.players.map((p) => ({ ...p, name: p.kind === 'ai' ? 'AI' : `Player ${p.slot + 1}`, phone_id: null, aim: null })),
      ...(head.runs ? { runs: head.runs.map((r) => ({ ...r, charms: plain(r.charms), masks: plain(r.masks), bought: plain(r.bought) })) } : {}),
    },
    ...(m.record ? { record: plainRecord(m.record) } : {}),
  };
}

const fits = (s: string | undefined): string | null => (s !== undefined && MODEL.test(s) ? s : null);

/** Past `matches` the oldest go. */
export function siteStore(pool: Queryable, caps: { matches: number }): Store {
  const { ready } = pgStore(pool);
  return {
    ready,
    async saveMatch(m, seen, version) {
      const clean = withoutIdentity(m);
      await ready();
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
