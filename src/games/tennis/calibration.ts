import type { CalDemo, CalInput, CalRead, CalStep, Calibration } from '../../core/calibration.ts';
import { AIM } from './shot.ts';

const swing = (id: string, text: string, demo: CalDemo, count = 4): CalStep => ({ id, text, count, kind: 'swing', demo });
const demo = (motion: CalDemo['motion'], pace: CalDemo['pace'] = 'normal', side: CalDemo['side'] = 'fore', aim?: CalDemo['aim']): CalDemo =>
  ({ motion, side, pace, ...(aim ? { aim } : {}) });

const STEPS: CalStep[] = [
  swing('forehand', 'FOREHAND', demo('sidearm')),
  swing('backhand', 'BACKHAND', demo('sidearm', 'normal', 'back')),
  swing('lob', 'LOB swing', demo('underhand')),
  swing('slice', 'SLICE swing', demo('chop')),
  swing('topspin', 'TOPSPIN swing', demo('brush')),
  { id: 'serve', text: 'SERVE · toss then swing', count: 3, kind: 'serve', demo: demo('toss-serve') },
  swing('aim-left', 'Forehand aimed LEFT', demo('sidearm', 'hard', 'fore', 'left'), 5),
  swing('aim-middle', 'Forehand aimed MIDDLE', demo('sidearm', 'hard', 'fore', 'middle'), 5),
  swing('aim-right', 'Forehand aimed RIGHT', demo('sidearm', 'hard', 'fore', 'right'), 5),
];

function read(step: CalStep, input: CalInput): CalRead {
  switch (step.id) {
    case 'forehand': return { label: input.side, ok: input.side === 'fore' };
    case 'backhand': return { label: input.side, ok: input.side === 'back' };
    case 'serve': return input.toss ? { label: 'toss ✓', ok: true } : { label: 'no toss', ok: false };
  }
  if (step.id.startsWith('aim-')) {
    if (input.aim === undefined) return { label: 'timing', ok: false };
    const edge = AIM.fullDeg / 5;
    const label = input.aim < -edge ? 'left' : input.aim > edge ? 'right' : 'middle';
    return { label, ok: label === step.id.slice(4) };
  }
  const label = input.shot ?? '?';
  return { label, ok: label === step.id };
}

export const tennisCalibration: Calibration = { steps: STEPS, thresholds: { AIM }, read, aims: true };
