import { renameSync, writeFileSync } from 'node:fs';
import { parentPort } from 'node:worker_threads';
import { CAST, type Kit } from '../src/core/render/person/cast.ts';
import { pack } from '../src/core/render/person/file.ts';
import { modelPerson } from '../src/core/render/person/model.ts';

/** One of the workers of server/people.ts: makes the players it is told to, one after the other. */
parentPort!.on('message', async ({ slot, kit, file }: { slot: number; kit: Kit; file: string }) => {
  const made = pack(await modelPerson(CAST[slot]!, kit));
  const half = `${file}.${process.pid}-${slot}`; // another build may be making the same one
  writeFileSync(half, made);
  renameSync(half, file);
  parentPort!.postMessage(file);
});
