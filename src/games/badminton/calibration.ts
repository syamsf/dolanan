import type { CalDemo, CalInput, CalRead, CalStep, Calibration } from '../../core/calibration.ts';
import { HEIGHT, POWER, TIP, shotFor, tipZone, type BShot } from './shots.ts';

const swing = (id: string, text: string, demo: CalDemo, count = 4): CalStep => ({ id, text, count, kind: 'swing', demo });
const fore = (motion: CalDemo['motion'], pace: CalDemo['pace'], aim?: CalDemo['aim']): CalDemo =>
  ({ motion, side: 'fore', pace, ...(aim ? { aim } : {}) });

const STEPS: CalStep[] = [
  swing('serve-short', 'Serve SOFT', fore('underhand', 'soft')),
  swing('serve-long', 'Serve HARD', fore('underhand', 'hard')),
  swing('overhead-hard', 'OVERHEAD · HARD', fore('overhead', 'hard')),
  swing('overhead-soft', 'OVERHEAD · SOFT', fore('overhead', 'soft')),
  swing('waist', 'WAIST · flat swing', fore('sidearm', 'normal')),
  swing('underhand-hard', 'UNDERHAND · HARD', fore('underhand', 'hard')),
  swing('underhand-soft', 'UNDERHAND · SOFT', fore('underhand', 'soft')),
  swing('aim-left', 'Forehand aimed LEFT', fore('sidearm', 'hard', 'left'), 5),
  swing('aim-middle', 'Forehand aimed MIDDLE', fore('sidearm', 'hard', 'middle'), 5),
  swing('aim-right', 'Forehand aimed RIGHT', fore('sidearm', 'hard', 'right'), 5),
];

const EXPECTED: Record<string, BShot> = {
  'serve-short': 'serveShort',
  'serve-long': 'serveLong',
  'overhead-hard': 'smash',
  'overhead-soft': 'clear',
  waist: 'drive',
  'underhand-hard': 'lift',
  'underhand-soft': 'drop',
};

function read(step: CalStep, input: CalInput): CalRead {
  if (step.id.startsWith('aim-')) return { label: 'recorded', ok: null };
  const want = EXPECTED[step.id];
  if (step.id.startsWith('serve-')) {
    const label: BShot = input.power < POWER.serveLong ? 'serveShort' : 'serveLong';
    return { label, ok: label === want };
  }
  if (input.tip === undefined) return { label: '?', ok: false };
  // The phone's own read: calibration has no shuttle, so the tip stands in for the height.
  const label = shotFor(tipZone(input.tip), input.power, HEIGHT.overhead);
  return { label, ok: label === want };
}

export const badmintonCalibration: Calibration = { steps: STEPS, thresholds: { TIP, POWER, HEIGHT }, read };
