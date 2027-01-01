import { BufferAttribute, BufferGeometry } from 'three';
import { WEARS, type Kit } from './cast.ts';
import { unpack } from './file.ts';

/** The build knows where they are; an outfit's files are asked for only when it is worn. */
const FILES: Record<Kit, () => Promise<{ default: Record<number, string> }>> = {
  archer: () => import('virtual:people/archer'),
  bowler: () => import('virtual:people/bowler'),
  fighter: () => import('virtual:people/fighter'),
  court: () => import('virtual:people/court'),
  boxer: () => import('virtual:people/boxer'),
};

/** A file that has not come by then never will: better to say so, and ask again. */
const PATIENCE_MS = 30_000;

const surfaces = new Map<string, BufferGeometry>();
const coming = new Map<Kit, Promise<void>>();

/** Gets the surfaces of everyone who can be met in that outfit, once. After a failure it can be asked again. */
export function loadPeople(kit: Kit, get: (address: string) => Promise<Response> = (at) => fetch(at, { signal: AbortSignal.timeout(PATIENCE_MS) })): Promise<void> {
  const already = coming.get(kit);
  if (already) return already;
  const all = FILES[kit]().then(({ default: at }) => Promise.all(WEARS[kit].map(async (slot) => {
    const answer = await get(at[slot]!);
    if (!answer.ok) throw new Error(`player ${slot} as ${kit}: ${answer.status}`);
    surfaces.set(`${kit} ${slot}`, geometryOf(await answer.arrayBuffer()));
  }))).then(() => {});
  coming.set(kit, all);
  all.catch(() => coming.delete(kit));
  return all;
}

/** The surface of that player in that outfit, if it has been loaded. It is kept, and used again by the next scene. */
export const surfaceOf = (slot: number, kit: Kit): BufferGeometry | null => surfaces.get(`${kit} ${slot}`) ?? null;

export function geometryOf(file: ArrayBuffer): BufferGeometry {
  const s = unpack(file);
  return new BufferGeometry()
    .setAttribute('position', new BufferAttribute(s.at, 3))
    .setAttribute('normal', new BufferAttribute(s.normal, 3))
    .setAttribute('part', new BufferAttribute(Float32Array.from(s.part), 1))
    .setAttribute('shut', new BufferAttribute(s.shut, 1, true))
    .setAttribute('skinIndex', new BufferAttribute(s.bones, 4))
    .setAttribute('skinWeight', new BufferAttribute(s.weights, 4, true))
    .setIndex(new BufferAttribute(s.index, 1));
}
