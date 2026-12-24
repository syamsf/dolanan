import { WebSocket } from 'ws';

export interface Talk { ws: WebSocket; next(): Promise<any>; closed: Promise<number> }

/** Opens a connection; rejects with the status when it is refused. */
export function talk(url: string, headers: Record<string, string> = {}): Promise<Talk> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const queue: any[] = [];
    const waiters: ((v: any) => void)[] = [];
    const closed = new Promise<number>((r) => ws.on('close', r));
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      const w = waiters.shift();
      if (w) w(m); else queue.push(m);
    });
    ws.on('unexpected-response', (_req, res) => { reject(new Error(String(res.statusCode))); ws.terminate(); });
    ws.on('error', reject);
    ws.on('open', () => resolve({ ws, closed, next: () => (queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => waiters.push(r))) }));
  });
}
