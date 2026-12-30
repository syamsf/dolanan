import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

export interface Page {
  /** The value of an expression in the page, also of one that has to be waited for. */
  run<T>(js: string): Promise<T>;
  shot(file: string): Promise<void>;
  /** What the page has said on its console, and what went wrong in it. */
  readonly said: string[];
  /** Another tab of the same browser: it knows what this one has kept, but for what is of a tab's own. */
  tab(url: string): Promise<Page>;
  /** Only this tab, as someone would; the browser goes on. */
  leave(): Promise<void>;
  /** The whole browser. */
  close(): void;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** Google Chrome without a window, which draws with the processor: the graphics card is left to whoever uses the computer. `gpu`: with the card, for one page at a time, and look at its memory first. */
export async function openPage(url: string, { width = 640, height = 360, lang = 'en-US', agent = '', gpu = false, flags = [] as string[] } = {}): Promise<Page> {
  const home = mkdtempSync(join(tmpdir(), 'dolanan-chrome-'));
  const chrome = spawn('google-chrome', [
    '--headless=new', ...(gpu ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] : ['--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--mute-audio', '--no-first-run', `--lang=${lang}`, `--accept-lang=${lang}`,
    '--remote-debugging-port=0', `--user-data-dir=${home}`, `--window-size=${width},${height}`, ...(agent ? [`--user-agent=${agent}`] : []), ...flags, 'about:blank',
  ], { stdio: 'ignore' });
  const gone = new Promise<void>((r) => { chrome.once('exit', () => r()); });
  const close = (): void => {
    chrome.kill();
    void gone.then(() => sleep(300)).then(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  };
  try {
    let port = '';
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      try { port = readFileSync(join(home, 'DevToolsActivePort'), 'utf8').split('\n')[0]!; } catch { /* not there yet */ }
    }
    if (!port) throw new Error('Chrome did not start');
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as Tab[];
    return await attach(port, tabs.find((t) => t.type === 'page')!, url, close);
  } catch (err) {
    close();
    throw err;
  }
}

interface Tab { id: string; type: string; webSocketDebuggerUrl: string }

async function attach(port: string, own: Tab, url: string, close: () => void): Promise<Page> {
  const ws = new WebSocket(own.webSocketDebuggerUrl);
  await new Promise((done, fail) => { ws.once('open', done); ws.once('error', fail); });
  let n = 0;
  const open = new Map<number, (m: any) => void>();
  const said: string[] = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d.toString());
    if (m.id) return void (open.get(m.id)?.(m), open.delete(m.id));
    if (m.method === 'Runtime.consoleAPICalled') said.push(m.params.args.map((a: any) => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Runtime.exceptionThrown') said.push(`ERROR ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
  });
  const ask = (method: string, params: object = {}): Promise<any> => new Promise((done, fail) => {
    open.set(++n, (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await ask('Runtime.enable');
  await ask('Page.enable');
  await ask('Page.navigate', { url });
  return {
    said, close,
    async run(js) {
      const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(`in the page: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      return result.value;
    },
    tab: async (next) => attach(port, await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json() as Tab, next, close),
    async leave() { await fetch(`http://127.0.0.1:${port}/json/close/${own.id}`); },
    async shot(file) { writeFileSync(file, Buffer.from((await ask('Page.captureScreenshot', { format: 'png' })).data, 'base64')); },
  };
}
