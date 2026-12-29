import { spawn, spawnSync, type SpawnSyncReturns } from 'node:child_process';

/** A server that is reached by SSH. */
export interface Remote {
  /** Runs a script there and gives what it said. */
  run(script: string, o?: { input?: string | Buffer; sec?: number }): SpawnSyncReturns<string>;
  /** The same, with all it says shown here at once; the number it ended with. */
  show(script: string, input?: string): Promise<number>;
  /** Sends files there. */
  send(from: string[], to: string, ...options: string[]): boolean;
  fetch(from: string, to: string): boolean;
  readonly to: string;
}

/** `to`: `user@address`. `config`: an SSH configuration of its own (`ssh -F`), as for the practice server. */
export function remote(to: string, config = process.env.DEPLOY_SSH_CONFIG): Remote {
  // Never a password, and a server that is new here is written down; one whose key has changed is refused.
  const ssh = ['ssh', ...(config ? ['-F', config] : []), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=10', '-o', 'ServerAliveCountMax=3'];
  const rsync = (from: string[], end: string, options: string[]): boolean => spawnSync('rsync', ['-a', '--partial', ...options, '-e', ssh.join(' '), ...from, end], { stdio: ['ignore', 'inherit', 'inherit'] }).status === 0;
  return {
    to,
    run: (script, { input, sec = 60 } = {}) => spawnSync(ssh[0]!, [...ssh.slice(1), to, script], { encoding: 'utf8', input: input as string, timeout: sec * 1000, maxBuffer: 1 << 26 }),
    show: (script, input) => new Promise((done) => {
      const child = spawn(ssh[0]!, [...ssh.slice(1), to, script], { stdio: [input === undefined ? 'ignore' : 'pipe', 'inherit', 'inherit'] });
      child.on('exit', (n) => done(n ?? 1));
      child.stdin?.on('error', () => {}).end(input);
    }),
    send: (from, end, ...options) => rsync(from, `${to}:${end}`, options),
    fetch: (from, end) => rsync([`${to}:${from}`], end, []),
  };
}
