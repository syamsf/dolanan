import type { Part } from '../../../core/render/person/channels.ts';
import { clamp, mix, smooth } from '../../../core/render/person/clay.ts';
import { track } from '../../../core/render/person/track.ts';
import { TIMES } from '../match.ts';

/** Where the hips are when the run-up starts, as the ball goes, and at the end of the slide: m before the foul line. */
export const HIPS = { start: 3.3, release: 0.5, slide: 0.16 } as const;
/** The ball goes this long after the run-up starts, s. */
export const RELEASE = TIMES.run[0];
/** The whole throw, until the arm is up and the bowler has come to rest, s. */
export const THROW_SEC = 2.3;

/** The ball before the chest, on the right hand and with the left one beside it. */
export const HOLDING: Part = {
  rx: 0.14, ry: 1.09, rz: -0.23, rex: 0.6, rey: -1, rez: 0.45, rg: 0.35, lx: -0.055, ly: 1.15, lz: -0.27, lex: -0.7, ley: -0.8, lez: 0.4, lg: 0.22,
  cbend: 0.08, hbend: 0.03, hy: -0.03, nbend: -0.04, Rx: 0.11, Lx: -0.11, Rw: -0.05, Lw: 0.06,
};

/** What the body does in a throw; the feet and the swinging arm have their own times below. */
export const THROW = track({ ...HOLDING, smile: 0.2 }, [
  [0, { ...HOLDING, focus: 0.5, smile: 0.1, low: 0.2 }],
  [0.1, { hy: -0.03, cbend: 0.13, hyaw: 0, cyaw: 0, focus: 0.6, lx: -0.055, ly: 1.15, lz: -0.27 }],
  [0.24, { hy: -0.09 }],
  [0.45, { hy: -0.1, cbend: 0.24, hbend: 0.12, hyaw: -0.06, cyaw: -0.1, lx: -0.3, ly: 1.12, lz: -0.3, nbend: -0.16 }],
  [0.7, { hy: -0.14 }], // low enough for the longest step of the shortest legs
  // the ball is up behind: the chest open, the free arm out
  [0.84, { hy: -0.155, cbend: 0.48, hbend: 0.26, hyaw: -0.24, cyaw: -0.42, ctilt: -0.06, lx: -0.52, ly: 1.26, lz: -0.2, lex: -0.4, ley: -0.6, lez: 0.6, lg: 0.05, nbend: -0.38, nyaw: 0.36, focus: 0.8, smile: 0 }],
  [RELEASE, { hy: -0.4, cbend: 1.02, hbend: 0.52, hyaw: -0.05, cyaw: -0.02, ctilt: -0.3, htilt: -0.04, lx: -0.6, ly: 1.3, lz: 0.1, lg: 0, nbend: -0.58, nyaw: 0.02, focus: 0.8, open: 0.1, rg: 0.2 }],
  [1.35, { hy: -0.27, cbend: 0.56, hbend: 0.32, hyaw: 0.12, cyaw: 0.26, ctilt: -0.12, lx: -0.6, ly: 1.28, lz: 0.16, nbend: -0.46, nyaw: -0.2, rg: 0.12, focus: 0.3 }],
  [1.75, { hy: -0.225, cbend: 0.36, hbend: 0.2, hyaw: 0.14, cyaw: 0.3, ctilt: -0.08, lx: -0.58, ly: 1.24, lz: 0.1, nbend: -0.3, nyaw: -0.26, rg: 0.35, focus: 0, brow: 0.7, open: 0.15, smile: 0.3 }],
  [2.25, { hy: -0.215, cbend: 0.33, hbend: 0.18, ctilt: -0.07, lx: -0.56, ly: 1.22, lz: 0.08, nbend: -0.27, brow: 1, open: 0.2, smile: 0.35, hyaw: 0.14, cyaw: 0.28, nyaw: -0.25, rg: 0.4 }],
]);

/** The swinging arm's angle from hanging straight down, + forward, rad, at times into the throw, s. */
const ARC: readonly (readonly [at: number, angle: number])[] = [[0, 0.95], [0.28, 0.85], [0.55, 0], [0.86, -1.3], [RELEASE, 0.14], [1.32, 1.75], [1.6, 2.62], [THROW_SEC, 2.62]];
export function armAngle(t: number): number {
  const past = ARC.findIndex(([at]) => at >= t);
  const i = past < 0 ? ARC.length - 1 : Math.max(1, past);
  const [a, b] = [ARC[i - 1]!, ARC[i]!];
  const k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  // From rest to rest, except around the moment the ball goes: the arm gathers speed until then, and swings on through.
  return mix(a[1], b[1], b[0] === RELEASE ? k ** 1.65 : a[0] === RELEASE ? k * (1.12 - 0.12 * k) : smooth(0, 1, k));
}

/** The four steps: which foot, when it leaves and lands, s, and where, m. Right is foot 0. */
const STEPS: readonly { foot: 0 | 1; from: number; to: number; z: number; x: number }[] = [
  { foot: 0, from: 0.04, to: 0.3, z: 2.62, x: 0.1 },
  { foot: 1, from: 0.3, to: 0.55, z: 1.82, x: -0.09 },
  { foot: 0, from: 0.55, to: 0.8, z: 0.98, x: 0.05 },
  { foot: 1, from: 0.76, to: 1, z: 0.42, x: -0.02 },
];
interface Step { x: number; z: number; y: number; turn: number; heel: number }

/** `t` s into the throw: the hips' place, m before the line, and the feet from there. */
export function stepsAt(t: number): { z: number; feet: Record<'Rx' | 'Rz' | 'Ry' | 'Rw' | 'Rh' | 'Lx' | 'Lz' | 'Ly' | 'Lw' | 'Lh', number> } {
  const k = clamp(t / RELEASE, 0, 1);
  const z = mix(HIPS.start, HIPS.release, clamp((k - 0.04) / 0.96, 0, 1) ** 1.12) - HIPS.slide * smooth(RELEASE, RELEASE + 0.4, t);
  const [r, l] = [0.11, -0.11].map((x): Step => ({ x, z: HIPS.start, y: 0, turn: x > 0 ? -0.05 : 0.06, heel: 0 })) as [Step, Step];
  for (const s of STEPS) {
    const f = s.foot === 0 ? r : l;
    const q = clamp((t - s.from) / (s.to - s.from), 0, 1);
    if (q <= 0) continue;
    f.z = mix(f.z, s.z, smooth(0, 1, q));
    f.x = mix(f.x, s.x, q);
    f.y = q < 1 ? Math.sin(q * Math.PI) ** 0.8 * 0.085 : 0;
    // It leaves with the heel first and lands on it.
    f.heel = q >= 1 ? -0.32 * (1 - smooth(s.to, s.to + 0.09, t)) : q < 0.45 ? 0.55 * (1 - q / 0.45) : -0.32 * ((q - 0.45) / 0.55);
  }
  l.z = mix(l.z, 0.2, smooth(1, 1.34, t)); // the slide
  const trail = smooth(0.9, 1.3, t); // the right leg goes out behind the left, on its toe
  if (trail > 0) {
    r.z = mix(r.z, 1, trail);
    r.x = mix(r.x, -0.32, trail);
    r.y = mix(r.y, 0, trail) + Math.sin(trail * Math.PI) * 0.05;
    r.heel = mix(Math.max(0, r.heel), 0.95, trail);
    r.turn = mix(r.turn, -0.5, trail);
  }
  return { z, feet: { Rx: r.x, Rz: r.z - z, Ry: r.y, Rw: r.turn, Rh: r.heel, Lx: l.x, Lz: l.z - z, Ly: l.y, Lw: l.turn, Lh: l.heel } };
}
