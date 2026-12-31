import { mk, type Clip } from '../render/person/athlete.ts';

const E = { focus: 0.6, smile: 0.1 };
/** With the ball before the chest. */
export const STAND = mk({ hy: -0.08, hbend: 0.14, cbend: 0.14, nbend: -0.14, focus: 0.3, smile: 0.3, rg: 0.15, lg: 0.15 }, [0.14, 1.16, -0.38], [-0.13, 1.16, -0.38]);
/** Knees, ball over the right brow, up on the toes; the wrist breaks at 0 and the hand stays there. */
export const SHOT: Clip = { stance: { R: [0.13, -0.06], L: [-0.14, 0.05], yaw: 0.08 }, keys: [[-0.64, STAND], [-0.42, mk({ hy: -0.27, hbend: 0.32, cbend: 0.24, nbend: -0.45, ...E, rex: 0.9, rey: -0.6, lex: -1, ley: -0.5, rg: 0.15, lg: 0.15 }, [0.15, 1.02, -0.34], [-0.1, 1.04, -0.36])],
  [-0.26, mk({ hy: -0.16, hbend: 0.18, cbend: 0.1, nbend: -0.42, ...E, rex: 0.8, rey: -0.9, rez: -0.1, lex: -1, ley: -0.4, rg: 0.12, lg: 0.12 }, [0.15, 1.52, -0.3], [-0.09, 1.5, -0.34])], [-0.12, mk({ hy: 0, hbend: 0.02, cbend: -0.08, nbend: -0.36, ...E, Rh: 0.4, Lh: 0.4, rex: 0.7, rey: -0.7, rez: -0.6, lex: -1, ley: -0.3, rg: 0.1, lg: 0.1 }, [0.14, 1.78, -0.18], [-0.09, 1.78, -0.24])],
  [0, mk({ hy: 0.03, hbend: -0.02, cbend: -0.06, nbend: -0.34, ...E, open: 0.2, Rh: 0.8, Lh: 0.8, rex: 0.6, rey: -0.6, rez: -0.6, lex: -1, ley: -0.3, rg: 0, lg: 0.1 }, [0.13, 2.03, -0.36], [-0.14, 1.84, -0.28])], [0.09, mk({ hy: 0.03, cbend: -0.04, nbend: -0.34, ...E, open: 0.3, Rh: 0.8, Lh: 0.8, rex: 0.6, rey: -0.6, rez: -0.4, lex: -1, ley: -0.4, rg: 0.35, lg: 0.15 }, [0.12, 2.0, -0.46], [-0.22, 1.66, -0.26])],
  [0.5, mk({ hy: -0.06, cbend: 0, nbend: -0.34, open: 0.2, rex: 0.6, rey: -0.6, lex: -1, ley: -0.5, rg: 0.45, lg: 0.2 }, [0.13, 1.9, -0.46], [-0.27, 1.3, -0.26])], [0.78, STAND]] };
/** To the rack on the right, and back with a ball at 0.24. */
export const PICK: Clip = { keys: [[0, STAND], [0.16, mk({ hy: -0.16, hbend: 0.26, cbend: 0.24, hyaw: -0.4, cyaw: -0.7, nyaw: -0.2, nbend: 0.2 }, [0.6, 0.98, -0.12], [0.34, 1.0, -0.32])], [0.24, mk({ hy: -0.16, hbend: 0.26, cbend: 0.24, hyaw: -0.4, cyaw: -0.7, nyaw: -0.2, nbend: 0.2, rg: 0.15, lg: 0.15 }, [0.6, 1.0, -0.14], [0.36, 1.0, -0.32])], [0.46, STAND]] };
