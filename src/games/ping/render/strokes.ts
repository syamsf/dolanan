import { mk, type Clip } from '../../../core/render/person/athlete.ts';

/** The movements at the table; how long each takes is in ../moves.ts. */

/** From the hand to where the bat meets the ball, m. */
export const BAT = 0.17;
const E = { focus: 0.7, open: 0.15, smile: 0.1 };
export const READY = mk({ rg: 0.95, hy: -0.15, hbend: 0.3, cbend: 0.22, nbend: -0.18, focus: 0.4, smile: 0.3, rex: 0.9, rey: -0.5, lex: -1, ley: -0.4 }, [0.2, 0.98, -0.44], [-0.27, 1.0, -0.38], [-0.35, 0.72, -0.5], [-0.2, 0.1, -1]);
/** Low behind the hip, up through the ball, and over to the other brow. */
const LOOP: Clip = { hand: 'R', tool: BAT, wait: -0.12, stance: { R: [0.24, 0.2], L: [-0.2, -0.16], yaw: -0.35 }, keys: [[-0.46, READY],
  [-0.28, mk({ rg: 0.95, hy: -0.22, hbend: 0.3, cbend: 0.24, hyaw: -0.45, cyaw: -0.85, ctilt: -0.12, ...E, rex: 0.9, rey: -0.4, rez: 0.7, lex: -1, ley: -0.5 }, [0.52, 0.82, 0.14], [-0.12, 1.08, -0.5], [0.55, -0.2, 0.78], [0.6, 0.2, -0.7])],
  [-0.12, mk({ rg: 0.95, hy: -0.24, hbend: 0.3, cbend: 0.24, hyaw: -0.36, cyaw: -0.72, ctilt: -0.12, ...E, rex: 0.9, rey: -0.4, rez: 0.7, lex: -1, ley: -0.5 }, [0.56, 0.78, 0.04], [-0.16, 1.08, -0.48], [0.75, -0.3, 0.55], [0.5, 0.1, -0.8])],
  [0, mk({ rg: 0.95, hy: -0.13, hbend: 0.24, cbend: 0.18, hyaw: 0.05, cyaw: 0.02, focus: 0.8, open: 0.3, rex: 0.7, rey: -0.7, rez: 0.5, lex: -1, ley: -0.5 }, [0.4, 1.0, -0.42], [-0.32, 1.06, -0.3], [0.62, 0.25, -0.72], [-0.1, -0.35, -1])],
  [0.09, mk({ rg: 0.95, hy: -0.06, hbend: 0.16, cbend: 0.1, hyaw: 0.24, cyaw: 0.42, focus: 0.7, open: 0.3, rex: 0.8, rey: -0.4, rez: 0.3, lex: -1, ley: -0.5 }, [0.14, 1.4, -0.5], [-0.38, 1.06, -0.14], [-0.15, 0.85, -0.5], [-0.6, -0.5, -0.6])],
  [0.2, mk({ rg: 0.95, hy: -0.06, hbend: 0.16, cbend: 0.1, hyaw: 0.3, cyaw: 0.56, rex: 0.9, rey: -0.1, rez: 0.2, lex: -1, ley: -0.5 }, [-0.08, 1.56, -0.34], [-0.38, 1.04, -0.1], [-0.65, 0.72, 0.1], [-0.7, -0.5, 0.2])], [0.44, READY]] };
/** From the belly, the elbow stays and the wrist opens. */
const FLIP: Clip = { hand: 'R', tool: BAT, wait: -0.12, stance: { R: [0.2, -0.04], L: [-0.2, 0.05], yaw: 0.12 }, keys: [[-0.46, READY],
  [-0.28, mk({ rg: 0.95, hy: -0.2, hbend: 0.32, cbend: 0.24, hyaw: 0.2, cyaw: 0.34, ...E, rex: 1, rey: 0, rez: -0.3, lex: -1, ley: -0.5 }, [-0.04, 0.96, -0.3], [-0.34, 1.0, -0.2], [-0.8, 0.1, 0.4], [0.1, 0.4, -0.9])],
  [-0.12, mk({ rg: 0.95, hy: -0.21, hbend: 0.34, cbend: 0.26, hyaw: 0.2, cyaw: 0.36, ...E, rex: 1, rey: 0, rez: -0.3, lex: -1, ley: -0.5 }, [-0.06, 0.92, -0.32], [-0.36, 1.0, -0.18], [-0.85, -0.05, 0.45], [0.1, 0.5, -0.85])],
  [0, mk({ rg: 0.95, hy: -0.15, hbend: 0.28, cbend: 0.2, hyaw: 0.08, cyaw: 0.1, focus: 0.8, open: 0.3, rex: 1, rey: -0.1, lex: -1, ley: -0.5 }, [0.02, 1.02, -0.52], [-0.38, 1.0, -0.12], [-0.5, 0.45, -0.72], [0, -0.3, -1])],
  [0.09, mk({ rg: 0.95, hy: -0.1, hbend: 0.22, cbend: 0.14, cyaw: -0.12, rex: 1, rey: -0.4, lex: -1, ley: -0.5 }, [0.26, 1.28, -0.58], [-0.4, 1.02, -0.06], [0.35, 0.8, -0.5], [0.5, -0.4, -0.75])], [0.2, mk({ rg: 0.95, hy: -0.1, hbend: 0.22, cbend: 0.14, cyaw: -0.2, rex: 0.9, rey: -0.5 }, [0.38, 1.36, -0.44], [-0.4, 1.02, -0.06], [0.7, 0.7, -0.1], [0.6, -0.4, -0.5])], [0.42, READY]] };
/** From the shoulder down and under it, the bat open. */
const CHOP: Clip = { hand: 'R', tool: BAT, wait: -0.12, stance: { R: [0.2, 0.16], L: [-0.18, -0.22], yaw: -0.25 }, keys: [[-0.46, READY],
  [-0.28, mk({ rg: 0.95, hy: -0.1, hbend: 0.14, cbend: 0.1, hyaw: -0.3, cyaw: -0.5, ...E, rex: 1, rey: -0.2, rez: 0.4 }, [0.42, 1.5, -0.06], [-0.22, 1.12, -0.44], [0.25, 0.92, 0.2], [-0.2, 0.5, -0.9])],
  [-0.12, mk({ rg: 0.95, hy: -0.11, hbend: 0.16, cbend: 0.12, hyaw: -0.28, cyaw: -0.46, ...E, rex: 1, rey: -0.2, rez: 0.4 }, [0.43, 1.52, -0.04], [-0.24, 1.12, -0.42], [0.25, 0.92, 0.25], [-0.2, 0.5, -0.9])],
  [0, mk({ rg: 0.95, hy: -0.2, hbend: 0.32, cbend: 0.26, hyaw: -0.05, cyaw: -0.06, focus: 0.8, rex: 0.7, rey: -0.8 }, [0.34, 1.02, -0.5], [-0.34, 1.06, -0.24], [0.5, 0.15, -0.85], [0, 0.72, -0.7])],
  [0.1, mk({ rg: 0.95, hy: -0.26, hbend: 0.4, cbend: 0.34, cyaw: 0.12, rex: 0.6, rey: -0.8 }, [0.18, 0.82, -0.68], [-0.38, 1.02, -0.12], [0.15, 0, -1], [0, 0.95, -0.3])], [0.22, mk({ rg: 0.95, hy: -0.24, hbend: 0.36, cbend: 0.3, cyaw: 0.16, rex: 0.7, rey: -0.6 }, [0.06, 0.84, -0.6], [-0.38, 1.02, -0.12], [-0.2, 0.1, -0.95], [0, 0.95, -0.3])], [0.46, READY]] };
/** Across the body, round the outside of the ball. */
const HOOK: Clip = { ...LOOP, keys: LOOP.keys.map(([at, p], i) => [at, i === 4 ? mk({ rg: 0.95, hy: -0.12, hbend: 0.22, cbend: 0.18, hyaw: 0.28, cyaw: 0.6, rex: 0.9, rey: -0.5 }, [0.0, 1.16, -0.6], [-0.4, 1.06, -0.1], [-0.7, 0.35, -0.6], [-0.6, 0, -0.8]) : i === 5 ? mk({ rg: 0.95, hy: -0.1, hbend: 0.2, cbend: 0.16, hyaw: 0.36, cyaw: 0.86, rex: 1, rey: -0.2 }, [-0.26, 1.2, -0.42], [-0.4, 1.02, -0.04], [-0.95, 0.3, 0.1], [-0.2, 0, -1]) : p] as const) };
const SMASH: Clip = { hand: 'R', tool: BAT, wait: -0.12, stance: { R: [0.2, 0.26], L: [-0.18, -0.2], yaw: -0.5 }, keys: [[-0.5, READY],
  [-0.3, mk({ rg: 0.95, hy: -0.12, hbend: 0, cbend: -0.14, hyaw: -0.5, cyaw: -0.95, ctilt: -0.14, ...E, rex: 1, rey: 0.1, rez: 0.5, lex: -0.8, ley: -0.4 }, [0.46, 1.66, 0.22], [-0.12, 1.66, -0.46], [0.1, 0.85, 0.5], [-0.7, 0.3, -0.6])],
  [-0.12, mk({ rg: 0.95, hy: -0.13, hbend: -0.02, cbend: -0.16, hyaw: -0.48, cyaw: -0.95, ctilt: -0.14, ...E, rex: 1, rey: 0.1, rez: 0.5, lex: -0.8, ley: -0.4 }, [0.47, 1.68, 0.24], [-0.12, 1.68, -0.46], [0.15, 0.75, 0.65], [-0.7, 0.3, -0.6])],
  [0, mk({ rg: 0.95, hy: -0.03, hz: -0.06, hbend: 0.12, cbend: 0.16, hyaw: 0.1, cyaw: 0.12, focus: 0.9, open: 0.7, Rh: 0.5, rex: 0.9, rey: -0.2 }, [0.28, 1.52, -0.42], [-0.32, 1.2, -0.2], [0.2, 0.35, -0.9], [0, -0.35, -1])],
  [0.09, mk({ rg: 0.95, hy: -0.1, hz: -0.08, hbend: 0.3, cbend: 0.42, hyaw: 0.3, cyaw: 0.6, focus: 0.8, open: 0.6, Rh: 0.6, rex: 0.9, rey: -0.2 }, [0.02, 1.08, -0.68], [-0.38, 1.1, 0], [-0.3, -0.3, -0.9], [0, -0.9, 0.2])], [0.22, mk({ rg: 0.95, hy: -0.14, hbend: 0.32, cbend: 0.42, hyaw: 0.4, cyaw: 0.85, open: 0.4, rex: 0.9, rey: 0 }, [-0.24, 0.92, -0.46], [-0.4, 1.06, 0.1], [-0.8, -0.4, -0.3], [0.2, -0.8, 0.5])], [0.5, READY]] };
/** The ball lies on the open hand, goes up, and is brushed as it comes down. */
const SERVE: Clip = { hand: 'R', tool: BAT, stance: { R: [0.22, 0.24], L: [-0.18, -0.14], yaw: -0.45 }, keys: [[-0.72, mk({ rg: 0.95, lg: 0.05, hy: -0.14, hbend: 0.24, cbend: 0.24, hyaw: -0.3, cyaw: -0.3, ...E, lex: -0.9, ley: -0.8 }, [0.3, 1.02, -0.34], [-0.02, 1.0, -0.44], [0.3, 0.7, -0.3], [0, 0.6, -0.8])],
  [-0.44, mk({ rg: 0.95, lg: 0.05, hy: -0.12, hbend: 0.16, cbend: 0.1, hyaw: -0.35, cyaw: -0.5, nbend: -0.2, ...E, lex: -0.9, ley: -0.6 }, [0.46, 1.16, 0.02], [0, 1.34, -0.46], [0.5, 0.7, 0.3], [0, 0.6, -0.8])], [-0.14, mk({ rg: 0.95, lg: 0.1, hy: -0.18, hbend: 0.26, cbend: 0.22, hyaw: -0.35, cyaw: -0.62, ...E }, [0.52, 1.06, 0.06], [-0.18, 1.2, -0.42], [0.8, 0.2, 0.4], [0.2, 0.5, -0.8])],
  [0, mk({ rg: 0.95, hy: -0.2, hbend: 0.32, cbend: 0.28, hyaw: 0, cyaw: 0, focus: 0.8 }, [0.28, 1.0, -0.42], [-0.34, 1.06, -0.24], [0.5, 0.1, -0.85], [0, 0.3, -1])], [0.1, mk({ rg: 0.95, hy: -0.18, hbend: 0.28, cbend: 0.24, cyaw: 0.4 }, [-0.02, 1.02, -0.58], [-0.38, 1.04, -0.12], [-0.6, 0.1, -0.8], [0, 0.4, -0.9])], [0.4, READY]] };
export const STROKES: Readonly<Record<string, Clip>> = { loop: LOOP, flip: FLIP, chop: CHOP, hook: HOOK, smash: SMASH, serve: SERVE };
