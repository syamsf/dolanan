/** How the public site is run. Every line may be in `.env` or in the environment, which goes first. */
export interface SiteSettings {
  /** Anyone may start a game; else only who has the pass. */
  open: boolean;
  pass: string;
  /** The database for matches; null keeps nothing. */
  db: string | null;
  /** The header in which whoever passes visitors on says where they come from; null when they come by themselves. */
  header: string | null;
  rooms: number;
  /** For one internet address. */
  roomsEach: number;
  connections: number;
  connectionsEach: number;
  idleMinutes: number;
  /** Past so many the oldest go. */
  matches: number;
}

const USUAL = { SITE_ROOMS: 200, SITE_ROOMS_EACH: 5, SITE_CONNECTIONS: 2000, SITE_CONNECTIONS_EACH: 40, SITE_IDLE_MINUTES: 30, SITE_MATCHES: 50_000 } as const;
/** The game at home keeps its matches in `game`: nobody's from the site may get in there. */
const NOT_OURS = /^(game|postgres|template.*)$/;

/** Throws, with the name of the line, for what cannot be meant: a site that runs otherwise than its owner thinks is worse than one that does not start. */
export function siteSettings(env: Record<string, string | undefined>, pass: string): SiteSettings {
  const count = (line: keyof typeof USUAL): number => {
    const said = env[line];
    if (said === undefined || said === '') return USUAL[line];
    if (!/^[1-9]\d{0,8}$/.test(said)) throw new Error(`${line} has to be a whole number above 0`);
    return Number(said);
  };
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(pass)) throw new Error('SITE_PASS has to be 16 to 64 letters, digits, - or _. Take the line out and a new one is made.');
  const db = env.SITE_DB || null;
  if (db !== null && (!/^[a-z][a-z0-9_]{0,30}$/.test(db) || NOT_OURS.test(db))) throw new Error('SITE_DB has to be a name in small letters, and not that of the database at home');
  const header = (env.SITE_ADDRESS_HEADER || 'cf-connecting-ip').toLowerCase();
  if (!/^[a-z0-9-]+$/.test(header)) throw new Error('SITE_ADDRESS_HEADER has to be the name of a header, or none');
  return {
    open: env.SITE_OPEN === 'yes', pass, db, header: header === 'none' ? null : header,
    rooms: count('SITE_ROOMS'), roomsEach: count('SITE_ROOMS_EACH'), connections: count('SITE_CONNECTIONS'), connectionsEach: count('SITE_CONNECTIONS_EACH'),
    idleMinutes: count('SITE_IDLE_MINUTES'), matches: count('SITE_MATCHES'),
  };
}
