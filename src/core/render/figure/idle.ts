import type { Mood } from '../player.ts';
import { makePose, type Pose } from './pose.ts';

const CHEER = { rate: 6.6, hop: 0.2, calmSec: 2.4, least: 0.35 } as const;

/** Someone who stands with empty hands, for `time` s, and has been in the `mood` for `moodAge` s. `bob`: how high they hop, m. */
export function idle(time: number, mood: Mood | null, moodAge: number): { want: Pose; bob: number } {
  if (mood === 'cheer') {
    const beat = Math.abs(Math.sin(moodAge * CHEER.rate));
    return {
      bob: beat * CHEER.hop * Math.max(CHEER.least, 1 - moodAge / CHEER.calmSec),
      want: makePose({ yaw: Math.sin(moodAge * CHEER.rate) * 0.22, pitch: -0.12, drop: 0.1 * (1 - beat) }, [0.4, 1.8, -0.1], [0.12, 1, -0.12], [0, 0, -1], [-0.4, 1.78, -0.12]),
    };
  }
  if (mood === 'droop') {
    return { bob: 0, want: makePose({ yaw: Math.sin(moodAge * 1.8) * 0.1, pitch: 0.4, drop: 0.06 }, [0.33, 0.86, -0.2], [0.1, -0.9, -0.4], [1, 0, 0], [-0.32, 0.84, -0.2]) };
  }
  const breath = breathing(time);
  return { bob: 0, want: makePose({ yaw: Math.sin(time) * 0.05, pitch: 0, drop: 0.01 }, [0.33, 0.84 + breath, -0.03], [0, 1, 0], [0, 0, -1], [-0.33, 0.84 + breath, -0.03]) };
}

/** How far breathing lifts the hands, m. */
export const breathing = (time: number): number => Math.sin(time * 2.2) * 0.008;
