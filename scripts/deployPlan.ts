/** What `npm run deploy` is asked for, and what it sends of `.env`. */

/** Ends it with one sentence. */
export class Stop extends Error {}

type Env = Readonly<Record<string, string | undefined>>;
const WORDS = ['deploy', 'back', 'status', 'open', 'close', 'link', 'copy', 'restore', 'setup'] as const;
export interface Asked { what: (typeof WORDS)[number]; to: string; /** how long matches may go on, s */ wait: number; /** of `restore` */ file?: string }

const HELP = `npm run deploy              the newest version; matches that are on may finish, for 10 minutes at most
npm run deploy -- now       without waiting for them
npm run deploy -- back      the version before
npm run deploy -- status    how it is
npm run deploy -- open      anyone may start a game; close: only who has your link
npm run deploy -- link      your link
npm run deploy -- copy      a copy of the matches, brought here
npm run deploy -- restore <file>   puts one back
npm run deploy -- setup root@<address>   a fresh server; with BEHIND in .env, one that has other things on it`;

export function asked(args: readonly string[], env: Env): Asked {
  const now = args.at(-1) === 'now';
  const [what = 'deploy', address] = now ? args.slice(0, -1) : args;
  if (!(WORDS as readonly string[]).includes(what)) throw new Stop(HELP);
  if (what === 'setup' && !address) throw new Stop('Which server? npm run deploy -- setup root@<address>');
  if (what === 'restore' && !address) throw new Stop('Which copy? npm run deploy -- restore copies/<file>');
  const to = what === 'setup' ? address! : env.DEPLOY_TO;
  if (!to) throw new Stop('There is no DEPLOY_TO in .env: the server, such as DEPLOY_TO=dolanan@203.0.113.7');
  if (!/^[a-z_][a-z0-9_-]*@[A-Za-z0-9[][A-Za-z0-9.:\]-]*$/.test(to)) throw new Stop(`"${to}" is no address such as dolanan@203.0.113.7`);
  return { what: what as Asked['what'], to, wait: now || what === 'setup' ? 0 : Number(env.DEPLOY_WAIT ?? 600), ...(what === 'restore' ? { file: address! } : {}) };
}

const NAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/;
const NUMBERS = ['SITE_ROOMS', 'SITE_ROOMS_EACH', 'SITE_CONNECTIONS', 'SITE_CONNECTIONS_EACH', 'SITE_IDLE_MINUTES', 'SITE_MATCHES', 'SITE_DB_MB'];
const PART = '(?:0|[1-9]\\d?|1\\d\\d|2[0-4]\\d|25[0-5])';
/** The first three numbers of a private network: 10, 172.16 to 172.31, 192.168. */
const PRIVATE = new RegExp(`^(?:10\\.${PART}|172\\.(?:1[6-9]|2\\d|3[01])|192\\.168)\\.${PART}$`);

/** The lines of `.env` that the server gets. Passwords are its own, and whether it is open is said by a word of its own. */
export function siteEnv(env: Env): string {
  const names = (env.SITE_NAMES ?? '').split(',').map((n) => n.trim());
  if (!names.every((n) => NAME.test(n))) throw new Stop('SITE_NAMES in .env has to be the name of the site, such as play.example.com, or some with commas between them');
  const lines = [`SITE_NAMES=${names.join(', ')}`];
  for (const line of NUMBERS) {
    const said = env[line];
    if (!said) continue;
    if (!/^[1-9]\d{0,8}$/.test(said)) throw new Stop(`${line} has to be a whole number above 0`);
    lines.push(`${line}=${said}`);
  }
  if (env.SITE_STUN) {
    if (!/^[1-9]\d{3,4}$/.test(env.SITE_STUN) || Number(env.SITE_STUN) < 1024 || Number(env.SITE_STUN) > 65_535) throw new Stop('SITE_STUN has to be a UDP port from 1024 to 65535, usually 3478');
    lines.push(`SITE_STUN=${env.SITE_STUN}`);
  }
  if (env.BEHIND) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/.test(env.BEHIND) || ['host', 'none', 'bridge'].includes(env.BEHIND)) throw new Stop('BEHIND has to be the Docker network of the web server that stands in front, such as nginx-proxy-manager_default');
    lines.push(`BEHIND=${env.BEHIND}`);
  } else if (env.FRONT) {
    if (!PRIVATE.test(env.FRONT)) throw new Stop('FRONT has to be the first three numbers of a private network, such as 10.99.5');
    lines.push(`FRONT=${env.FRONT}`);
  }
  if (env.CADDY_EXTRA === 'local_certs') lines.push('CADDY_EXTRA=local_certs'); // for the practice server, which nobody would give a certificate
  return `${lines.join('\n')}\n`;
}
