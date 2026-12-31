import { mk, type Clip } from '../../../core/render/person/athlete.ts';

const E = { focus: 0.6 };
/** The string goes round the top. */
export const WINDS = mk({ hy: -0.06, hbend: 0.1, cbend: 0.24, nbend: 0.2, ...E, gy: -0.4, lg: 0.75, rg: 0.9, lex: -1, ley: -0.4, rex: 1, rey: -0.1 }, [0.06, 1.12, -0.36], [-0.06, 1.0, -0.36]);
/** Bent over the bowl. */
export const WATCH = mk({ hy: -0.14, hbend: 0.36, cbend: 0.26, nbend: 0.04, focus: 0.3, smile: 0.5, rg: 0.7, lg: 0.7, rex: 1, rey: 0.1, lex: -1, ley: 0.1 }, [0.22, 0.94, -0.12], [-0.22, 0.94, -0.12]);
/** Back over the shoulder, a step, and down over the bowl; the string snaps back. */
export const THROW: Clip = { stance: { R: [0.2, 0.28], L: [-0.18, -0.26], yaw: -0.4 }, keys: [[-0.5, WINDS], [-0.26, mk({ hy: -0.1, hbend: -0.02, cbend: -0.08, hyaw: -0.45, cyaw: -0.9, nyaw: 0.6, ...E, rg: 0.9, rex: 1, rey: 0.3, rez: 0.5 }, [0.46, 1.6, 0.22], [-0.24, 1.3, -0.44])], [-0.1, mk({ hy: -0.12, hbend: 0, cbend: -0.08, hyaw: -0.45, cyaw: -0.95, nyaw: 0.6, ...E, rg: 0.9, rex: 1, rey: 0.3, rez: 0.5 }, [0.48, 1.62, 0.26], [-0.24, 1.3, -0.44])],
  [0, mk({ hy: -0.2, hbend: 0.3, cbend: 0.3, hyaw: 0.1, cyaw: 0.2, ...E, open: 0.6, rg: 0.2, rex: 1, rey: 0 }, [0.16, 1.16, -0.66], [-0.36, 1.1, -0.1])], [0.12, mk({ hy: -0.26, hbend: 0.4, cbend: 0.42, hyaw: 0.25, cyaw: 0.5, ...E, open: 0.6, rg: 0.8, rex: 1, rey: 0 }, [-0.06, 0.86, -0.56], [-0.4, 1.1, 0.1])], [0.3, mk({ hy: -0.18, hbend: 0.3, cbend: 0.26, cyaw: 0.1, open: 0.4, rg: 0.9, rex: 1, rey: 0.2 }, [0.34, 1.12, -0.1], [-0.34, 1.06, -0.06])], [0.6, WATCH]] };
