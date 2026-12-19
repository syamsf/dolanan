import type { ShotType } from '../shared/protocol.ts';

export type InputMode = 'motion' | 'touch';

export function chooseInputMode(o: {
  hasMotionApi: boolean;
  permission: 'granted' | 'denied' | 'not-needed' | 'error';
  sawSampleWithin1s: boolean;
}): InputMode {
  const permitted = o.permission === 'granted' || o.permission === 'not-needed';
  return o.hasMotionApi && permitted && o.sawSampleWithin1s ? 'motion' : 'touch';
}

export const TOUCH = { swipePx: 40, fastPxPerMs: 1.5 } as const;

/** Classify a touch gesture. dy is end minus start in px (negative = up). */
export function classifyTouch(dy: number, dtMs: number): ShotType {
  const dist = Math.abs(dy);
  if (dist < TOUCH.swipePx) return 'flat';
  if (dist / Math.max(1, dtMs) > TOUCH.fastPxPerMs) return 'topspin';
  return dy < 0 ? 'lob' : 'slice';
}
