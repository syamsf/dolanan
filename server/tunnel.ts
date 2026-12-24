import { spawn } from 'node:child_process';

/** The address in what `cloudflared` prints; `api.` is where it asks for one. */
export function tunnelUrl(text: string): string | null {
  return /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(text)?.[0] ?? null;
}

/** Once it was told to stop it may take this long, ms. */
const STOP_MS = 2000;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/**
 * A free Cloudflare tunnel, with a new address each time, to `port` on this computer. `up` is said once, when the tunnel stands;
 * `end` at most once, and not after `stop`. The program never outlives this one.
 */
export function startTunnel(port: number, on: { up(url: string): void; end(why: 'missing' | 'failed' | 'ended'): void }, command: readonly string[] = ['cloudflared']): { stop(): void } {
  const child = spawn(command[0]!, [...command.slice(1), 'tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  let said = '';
  let up = false;
  let over = false;

  const kill = (): void => { child.kill('SIGKILL'); };
  // Ended by a signal, a program does not get to say goodbye: this one takes the tunnel along first.
  const bySignal = (signal: NodeJS.Signals): void => {
    kill();
    forget();
    if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
  };
  const forget = (): void => {
    process.off('exit', kill);
    for (const s of SIGNALS) process.off(s, bySignal);
  };
  process.on('exit', kill);
  for (const s of SIGNALS) process.on(s, bySignal);

  const end = (why: 'missing' | 'failed' | 'ended'): void => {
    forget();
    if (over) return;
    over = true;
    if (why === 'failed') console.warn(`[online] cloudflared: ${said.trim().split('\n').slice(-3).join('\n')}`);
    on.end(why);
  };
  child.on('error', (err: NodeJS.ErrnoException) => end(err.code === 'ENOENT' ? 'missing' : 'failed'));
  child.on('exit', () => end(up ? 'ended' : 'failed'));
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    if (up || over) return;
    said = (said + text).slice(-16_384);
    const url = tunnelUrl(said);
    if (!url || !/Registered tunnel connection/.test(said)) return;
    up = true;
    on.up(url);
  });
  return {
    stop(): void {
      over = true;
      child.kill('SIGTERM');
      setTimeout(kill, STOP_MS).unref();
    },
  };
}
