import type { CalInput, CalRead, CalStep, Calibration } from '../../core/calibration.ts';
import { HEIGHT, POWER, TIP, pickShot, type BShot } from './shots.ts';

const swing = (id: string, text: string, count = 4): CalStep => ({ id, text, count, kind: 'swing' });

const STEPS: CalStep[] = [
  swing('serve-short', 'Serve SOFT'),
  swing('serve-long', 'Serve HARD'),
  swing('overhead-hard', 'OVERHEAD · HARD'),
  swing('overhead-soft', 'OVERHEAD · SOFT'),
  swing('waist', 'WAIST · flat swing'),
  swing('underhand-hard', 'UNDERHAND · HARD'),
  swing('underhand-soft', 'UNDERHAND · SOFT'),
  swing('aim-left', 'Forehand aimed LEFT', 5),
  swing('aim-middle', 'Forehand aimed MIDDLE', 5),
  swing('aim-right', 'Forehand aimed RIGHT', 5),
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
  const label = pickShot(input.tip, input.power, HEIGHT.overhead);
  return { label, ok: label === want };
}

export const badmintonCalibration: Calibration = { steps: STEPS, thresholds: { TIP, POWER, HEIGHT }, read };
