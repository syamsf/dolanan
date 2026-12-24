/** Fewer than this many and a share says little. */
export const ENOUGH = 30;

export type Rec = Record<string, unknown>;
export const n = (v: unknown): number => Number(v ?? 0);

/** "62% (28 of 45)", or marked when there are too few to say. */
export function share(part: unknown, whole: unknown): string {
  const w = n(whole);
  if (w === 0) return 'none yet';
  return `${Math.round((100 * n(part)) / w)}% (${n(part)} of ${w}${w < ENOUGH ? ', too few to say' : ''})`;
}

export const title = (s: unknown): string => String(s).charAt(0).toUpperCase() + String(s).slice(1);

/** Where a report is written: a heading, or a label with its value. */
export interface Lines { all(sql: string, args?: unknown[]): Promise<Rec[]>; head(text: string): void; line(label: string, value: string): void }
