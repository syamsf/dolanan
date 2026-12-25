import { BONES } from './bones.ts';

/** The surface of a person, one entry of each list for a point: 3 numbers for `at`, m, and `normal`; 4 for `bones` and `weights` (together 255). `part`: see PART in model.ts. `shut`: how open it is to the light, 255 in the open. */
export interface Shape {
  at: Float32Array; normal: Float32Array; part: Uint8Array; shut: Uint8Array; bones: Uint8Array; weights: Uint8Array; index: Uint16Array;
}

/** In front of a file: that it is one of ours, in this form, and how many points, corners and bones it has. */
const SIGN = 0x31504c44; // "DLP1"
const HEAD = 16;
/** Places are kept in steps of 1/20000 m, from -1 m. */
const FINE = 20_000;
const LEAST = -1;
const POINT = 6 + 3 + 1 + 1 + 4 + 4;

export function pack(s: Shape): Uint8Array {
  const [n, corners] = [s.part.length, s.index.length];
  const out = new Uint8Array(HEAD + n * POINT + corners * 2);
  const v = new DataView(out.buffer);
  [SIGN, n, corners, BONES.length].forEach((x, i) => v.setUint32(i * 4, x, true));
  let o = HEAD;
  for (const x of s.at) { v.setUint16(o, Math.round((x - LEAST) * FINE), true); o += 2; }
  for (const x of s.normal) { v.setInt8(o, Math.round(x * 127)); o += 1; }
  for (const list of [s.part, s.shut, s.bones, s.weights]) { out.set(list, o); o += list.length; }
  for (const x of s.index) { v.setUint16(o, x, true); o += 2; }
  return out;
}

export function unpack(file: ArrayBuffer): Shape {
  const v = new DataView(file);
  const [sign, n, corners, bones] = [0, 4, 8, 12].map((i) => (file.byteLength >= HEAD ? v.getUint32(i, true) : 0)) as [number, number, number, number];
  if (sign !== SIGN || bones !== BONES.length || file.byteLength !== HEAD + n * POINT + corners * 2) throw new Error('not a player, or not a whole one');
  let o = HEAD;
  const at = Float32Array.from({ length: n * 3 }, (_, i) => v.getUint16(o + i * 2, true) / FINE + LEAST);
  o += n * 6;
  const normal = Float32Array.from({ length: n * 3 }, (_, i) => v.getInt8(o + i) / 127);
  o += n * 3;
  const bytes = (count: number): Uint8Array => new Uint8Array(file.slice(o, (o += count)));
  const [part, shut, bone, weights] = [bytes(n), bytes(n), bytes(n * 4), bytes(n * 4)] as const;
  const index = Uint16Array.from({ length: corners }, (_, i) => v.getUint16(o + i * 2, true));
  return { at, normal, part, shut, bones: bone, weights, index };
}
