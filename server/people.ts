import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { Plugin } from 'vite';
import { KITS, WEARS, type Kit } from '../src/core/render/person/cast.ts';

/** What a player's surface is made from. */
const SOURCES = ['clay', 'cast', 'bones', 'hair', 'model', 'file'].map((f) => `src/core/render/person/${f}.ts`);
const KEPT = 'node_modules/.cache/dolanan-people';
/** One made from other sources stays this long, for whoever still works with those. */
const OLD_MS = 24 * 3600 * 1000;
/** So many at once, and one processor is left alone. */
const AT_ONCE = 6;

type Make = (jobs: { slot: number; kit: Kit; file: string }[]) => Promise<void>;

/** Makes them in workers: each takes seconds. */
const inWorkers = (root: string): Make => async (jobs) => {
  const left = [...jobs];
  const one = (): Promise<void> => new Promise((done, fail) => {
    const w = new Worker(join(root, 'scripts/people-make.ts'), { execArgv: ['--no-warnings'] });
    const next = (): void => {
      const job = left.shift();
      if (job) w.postMessage(job);
      else void w.terminate().then(() => done());
    };
    w.on('message', next).on('error', fail);
    next();
  });
  await Promise.all(Array.from({ length: Math.min(jobs.length, AT_ONCE, Math.max(1, availableParallelism() - 1)) }, one));
};

/** The files of everyone who can be met in that outfit, by slot. What is not there yet is made. */
export async function peopleFiles(root: string, kit: Kit, make: Make = inWorkers(root)): Promise<Record<number, string>> {
  const dir = join(root, KEPT);
  const from = createHash('sha256');
  for (const f of SOURCES) from.update(readFileSync(join(root, f)));
  const mark = from.digest('hex').slice(0, 12);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) {
    const age = statSync(join(dir, f), { throwIfNoEntry: false });
    if (!f.includes(mark) && age && Date.now() - age.mtimeMs > OLD_MS) rmSync(join(dir, f), { force: true });
  }
  const files = Object.fromEntries(WEARS[kit].map((slot) => [slot, join(dir, `${kit}-${slot}-${mark}.bin`)]));
  const missing = WEARS[kit].filter((slot) => !existsSync(files[slot]!));
  if (missing.length) await make(missing.map((slot) => ({ slot, kit, file: files[slot]! })));
  return files;
}

const NAME = 'virtual:people/';
/** `import('virtual:people/archer')`: the addresses of the players' surfaces in that outfit, by slot. */
export function peoplePlugin(): Plugin {
  let root = process.cwd();
  /** One after the other, so that the outfits do not all ask for their own workers. */
  let turn: Promise<unknown> = Promise.resolve();
  return {
    name: 'dolanan-people',
    configResolved(c) { root = c.root; },
    resolveId(id) { return id.startsWith(NAME) ? `\0${id}` : null; },
    async load(id) {
      const kit = KITS.find((k) => id === `\0${NAME}${k}`);
      if (!kit) return null;
      for (const f of SOURCES) this.addWatchFile(join(root, f)); // made again when one of them is changed while working
      const mine = turn.catch(() => {}).then(() => peopleFiles(root, kit));
      turn = mine;
      const files = Object.entries(await mine);
      return [
        ...files.map(([slot, file]) => `import p${slot} from ${JSON.stringify(`${file.replaceAll('\\', '/')}?url`)};`),
        `export default { ${files.map(([slot]) => `${slot}: p${slot}`).join(', ')} };`,
      ].join('\n');
    },
  };
}
