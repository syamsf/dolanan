import type { CalInput, CalRead, CalStep, Calibration } from '../../core/calibration.ts';
import { AIM } from './shot.ts';

const swing = (id: string, text: string, count = 4): CalStep => ({ id, text, count, kind: 'swing' });

const STEPS: CalStep[] = [
  swing('forehand', 'FOREHAND'),
  swing('backhand', 'BACKHAND'),
  swing('lob', 'LOB swing'),
  swing('slice', 'SLICE swing'),
  swing('topspin', 'TOPSPIN swing'),
  { id: 'serve', text: 'SERVE · toss then swing', count: 3, kind: 'serve' },
  swing('aim-left', 'Forehand aimed LEFT', 5),
  swing('aim-middle', 'Forehand aimed MIDDLE', 5),
  swing('aim-right', 'Forehand aimed RIGHT', 5),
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

export const tennisCalibration: Calibration = { steps: STEPS, thresholds: { AIM }, read };
