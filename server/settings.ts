import type { RelayAt } from './relayPass.ts';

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
  /** Once the database is this large no new match is taken: the disk is the whole server's. */
  dbMb: number;
  /** The UDP port of the helper by which screens in two homes find each other (stun.ts); null for none. */
  stun: number | null;
  /** The relay for lines that have no direct way (deploy/relay.yaml); null for none. */
  relay: RelayAt | null;
}

const USUAL = { SITE_ROOMS: 200, SITE_ROOMS_EACH: 5, SITE_CONNECTIONS: 2000, SITE_CONNECTIONS_EACH: 40, SITE_IDLE_MINUTES: 30, SITE_MATCHES: 50_000, SITE_DB_MB: 5000 } as const;
/** The game at home keeps its matches in `game`: nobody's from the site may get in there. */
const NOT_OURS = /^(game|postgres|template.*)$/;

const PORT = /^[1-9]\d{3,4}$/;
const isPort = (s: string): boolean => PORT.test(s) && Number(s) >= 1024 && Number(s) <= 65_535;
/** An address of the internet, not one of a home or of a server's inside. */
export const isPublic = (s: string): boolean => {
  const n = /^\d{1,3}(\.\d{1,3}){3}$/.test(s) ? s.split('.').map(Number) : [];
  return n.length === 4 && n.every((x) => x <= 255) && !/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|2(2[4-9]|[3-5]\d))\./.test(s);
};

/** `.env` at home may have the lines of the server in it too, for a deploy. Nobody could reach a helper or a relay there: only the web comes through a tunnel. */
export const atHome = (env: Record<string, string | undefined>): Record<string, string | undefined> => (env.SITE_LISTEN ? env : { ...env, SITE_STUN: '', SITE_RELAY: '' });

function relayAt(env: Record<string, string | undefined>): RelayAt | null {
  const { SITE_RELAY: port, SITE_RELAY_IP: ip = '', SITE_RELAY_SECRET: secret = '' } = env;
  if (!port) return null;
  if (!isPort(port)) throw new Error('SITE_RELAY has to be a UDP port from 1024 to 65535, usually 3479');
  if (!isPublic(ip)) throw new Error('SITE_RELAY_IP has to be the address of this server on the internet, such as 203.0.113.7');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(secret)) throw new Error('SITE_RELAY_SECRET has to be 16 to 64 letters, digits, - or _');
  return { ip, port: Number(port), secret };
}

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
  const open = env.SITE_OPEN === 'yes';
  // A visitor can write any header: one that nobody in front of the site writes over gives them a new address each time, and no limit holds.
  if (open && !env.SITE_ADDRESS_HEADER) throw new Error('SITE_OPEN needs SITE_ADDRESS_HEADER: the header in which whoever stands in front of the site says where a visitor comes from (Cloudflare: cf-connecting-ip), or none');
  const header = (env.SITE_ADDRESS_HEADER || 'cf-connecting-ip').toLowerCase();
  if (!/^[a-z0-9-]+$/.test(header)) throw new Error('SITE_ADDRESS_HEADER has to be the name of a header, or none');
  const stun = env.SITE_STUN || null;
  if (stun !== null && !isPort(stun)) throw new Error('SITE_STUN has to be a UDP port from 1024 to 65535, usually 3478');
  return {
    stun: stun === null ? null : Number(stun), relay: relayAt(env),
    open, pass, db, header: header === 'none' ? null : header,
    rooms: count('SITE_ROOMS'), roomsEach: count('SITE_ROOMS_EACH'), connections: count('SITE_CONNECTIONS'), connectionsEach: count('SITE_CONNECTIONS_EACH'),
    idleMinutes: count('SITE_IDLE_MINUTES'), matches: count('SITE_MATCHES'), dbMb: count('SITE_DB_MB'),
  };
}
